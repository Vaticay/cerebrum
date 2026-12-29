// Priority search queue — Pro members skip the line when the system is busy.
//
// Cloudflare Workers are stateless isolates, so there is no true in-process
// queue. This is a D1-backed concurrency semaphore: every /api/search run
// holds one slot for its lifetime. When all slots are taken, non-Pro
// requests get a 429 with Retry-After while Pro requests proceed.
//
// Numbers: MAX_CONCURRENT_SEARCHES total slots, of which PRO_RESERVED are
// held back for Pro. Standard users (anonymous/free/lite) may only occupy
// up to MAX - PRO_RESERVED.
//
// Honest limitation: the counter is approximate across edge colos (D1
// replication lag), same as the shared rate limiter. It is a priority
// signal, not a hard distributed lock. Slots self-heal: a crashed worker
// leaks its slot, but any acquire after 120s of silence resets the
// counter, so a leak can never wedge the system permanently.

export const MAX_CONCURRENT_SEARCHES = 20;
export const PRO_RESERVED_SLOTS = 4;
export const STALE_SLOT_MS = 120000;

/* `ledger` params in this module are the search handler's
 * subrequest ledger (optional; other callers pass nothing). Every
 * D1 execution here is a bound service call drawn from the same
 * platform allowance as fetches, so each is charged at its site. */
let tableReady = null;
export function ensureSlotTable(env, ledger = null) {
  if (!env || !env.DB) return Promise.resolve(false);
  if (!tableReady) {
    if (ledger) ledger.spendBinding("queue", 1);
    tableReady = env.DB.exec(
      "CREATE TABLE IF NOT EXISTS search_slots (" +
        "k TEXT PRIMARY KEY, " +
        "n INTEGER NOT NULL DEFAULT 0, " +
        "expires_at INTEGER NOT NULL DEFAULT 0)"
    ).then(
      () => true,
      (e) => { tableReady = null; throw e; }
    );
  }
  return tableReady;
}

/**
 * Try to take a search slot.
 * @returns {Promise<{allowed: boolean, priority: "pro"|"standard", active: number}>}
 * Fail-open: any DB problem allows the search (priority is a feature,
 * not a gate — it must never 500 a search).
 */
export async function acquireSearchSlot(env, isPro, ledger = null) {
  const fallback = { allowed: true, priority: isPro ? "pro" : "standard", active: 0 };
  try {
    if (!env || !env.DB) return fallback;
    const now = Date.now();
    /* Cold ensure folded into the acquire batch (2026-12-29,
     * overhead choke): ensure exec plus acquire was 2 of the 13
     * subrequests spent before retrieval on every cold isolate.
     * One db.batch carries the CREATE and the folded upsert as a
     * single platform call, statements in order. Warm isolates
     * keep the single prepared upsert below. Any batch failure
     * falls through to the ensure plus folded path, so behavior
     * never depends on the batch shape being available. */
    if (!tableReady && typeof env.DB.batch === "function") {
      try {
        if (ledger) ledger.spendBinding("queue", 1);
        const results = await env.DB.batch([
          env.DB.prepare(
            "CREATE TABLE IF NOT EXISTS search_slots (" +
              "k TEXT PRIMARY KEY, " +
              "n INTEGER NOT NULL DEFAULT 0, " +
              "expires_at INTEGER NOT NULL DEFAULT 0)"
          ),
          env.DB.prepare(
            "INSERT INTO search_slots (k, n, expires_at) VALUES ('active', 1, ?) " +
            "ON CONFLICT(k) DO UPDATE SET " +
            "n = (CASE WHEN search_slots.expires_at < ? THEN 0 ELSE search_slots.n END) + 1, " +
            "expires_at = excluded.expires_at " +
            "RETURNING n"
          ).bind(now, now - STALE_SLOT_MS),
        ]);
        const rows = results && results[1] && results[1].results;
        const activeCold = rows && rows[0] && typeof rows[0].n === "number" ? rows[0].n : null;
        if (activeCold !== null) {
          tableReady = Promise.resolve(true);
          const capCold = isPro ? MAX_CONCURRENT_SEARCHES : MAX_CONCURRENT_SEARCHES - PRO_RESERVED_SLOTS;
          if (activeCold > capCold) {
            try {
              if (ledger) ledger.spendBinding("queue", 1);
              await env.DB.prepare("UPDATE search_slots SET n = MAX(n - 1, 0) WHERE k = 'active'").run();
            } catch (cbErr) { console.error("[Cerebrum] searchPriority.js acquireSearchSlot: release on deny:", cbErr); }
            return { allowed: false, priority: isPro ? "pro" : "standard", active: activeCold };
          }
          return { allowed: true, priority: isPro ? "pro" : "standard", active: activeCold };
        }
      } catch (cbErr) { console.error("[Cerebrum] searchPriority.js acquireSearchSlot: cold batch acquire:", cbErr); }
    }
    await ensureSlotTable(env, ledger);
    // One statement instead of three (2026-10-14, overhead audit:
    // the acquire was a stale reset UPDATE, an increment upsert,
    // and a count SELECT — three of the probe's four "queue"
    // subrequests, the fourth being the release). The stale reset
    // folds into the upsert's conflict branch: a row whose
    // expires_at is older than the stale threshold counts from
    // zero before the increment, which is exactly what the reset
    // plus increment produced (expired row: 0 + 1 = 1 with a fresh
    // expiry; live row: n + 1; no row: the plain insert's 1), and
    // RETURNING reads the new count back in the same call. Any
    // failure of the folded statement falls back to the legacy
    // three statement sequence below, so the acquire's behavior
    // never depends on the fold being available.
    let active = null;
    try {
      if (ledger) ledger.spendBinding("queue", 1);
      const folded = await env.DB.prepare(
        "INSERT INTO search_slots (k, n, expires_at) VALUES ('active', 1, ?) " +
        "ON CONFLICT(k) DO UPDATE SET " +
        "n = (CASE WHEN search_slots.expires_at < ? THEN 0 ELSE search_slots.n END) + 1, " +
        "expires_at = excluded.expires_at " +
        "RETURNING n"
      ).bind(now, now - STALE_SLOT_MS).first();
      if (folded && typeof folded.n === "number") active = folded.n;
    } catch (cbErr) { console.error("[Cerebrum] searchPriority.js acquireSearchSlot: folded acquire:", cbErr); }
    if (active === null) {
      // Self-heal: no acquire in STALE_SLOT_MS means every holder crashed.
      try {
        if (ledger) ledger.spendBinding("queue", 1);
        await env.DB.prepare("UPDATE search_slots SET n = 0 WHERE k = 'active' AND expires_at < ?")
          .bind(now - STALE_SLOT_MS).run();
      } catch (cbErr) { console.error("[Cerebrum] searchPriority.js acquireSearchSlot: stale reset:", cbErr); }
      if (ledger) ledger.spendBinding("queue", 1);
      await env.DB.prepare(
        "INSERT INTO search_slots (k, n, expires_at) VALUES ('active', 1, ?) " +
        "ON CONFLICT(k) DO UPDATE SET n = n + 1, expires_at = ?"
      ).bind(now, now).run();
      if (ledger) ledger.spendBinding("queue", 1);
      const row = await env.DB.prepare("SELECT n FROM search_slots WHERE k = 'active'").first();
      active = (row && row.n) || 1;
    }
    const cap = isPro ? MAX_CONCURRENT_SEARCHES : MAX_CONCURRENT_SEARCHES - PRO_RESERVED_SLOTS;
    if (active > cap) {
      // Over capacity for this tier — give the slot back.
      try {
        if (ledger) ledger.spendBinding("queue", 1);
        await env.DB.prepare("UPDATE search_slots SET n = MAX(n - 1, 0) WHERE k = 'active'").run();
      } catch (cbErr) { console.error("[Cerebrum] searchPriority.js acquireSearchSlot: release on deny:", cbErr); }
      return { allowed: false, priority: isPro ? "pro" : "standard", active };
    }
    return { allowed: true, priority: isPro ? "pro" : "standard", active };
  } catch (cbErr) {
    console.error("[Cerebrum] searchPriority.js acquireSearchSlot:", cbErr);
    return fallback;
  }
}

/**
 * Acquire with a bounded in request wait (2026-12-29, Lane B).
 * A saturated queue used to answer busy at once and leave the
 * retry to the client. Slots free as searches finish, so the
 * request itself waits and reacquires twice before any busy
 * answer can ship. The wait is bounded and the denial after it
 * is the same honest 429 as before, never a silent pass.
 * acquire and sleep are injectable for tests.
 */
export async function acquireSearchSlotWithWait(env, isPro, ledger = null, opts = {}) {
  const acquire = typeof opts.acquire === "function"
    ? opts.acquire
    : () => acquireSearchSlot(env, isPro, ledger);
  const sleep = typeof opts.sleep === "function"
    ? opts.sleep
    : (ms) => new Promise((res) => setTimeout(res, ms));
  const waits = Array.isArray(opts.waitsMs) ? opts.waitsMs : [1500, 3000];
  let slot = await acquire();
  for (const waitMs of waits) {
    if (slot && slot.allowed) return slot;
    await sleep(waitMs);
    slot = await acquire();
  }
  return slot;
}

/** Release a held slot. Never throws. The release is post
 * assembly bookkeeping, so its charge rides the ledger's
 * bookkeeping lane when one is provided (2026-10-14, fifth panel,
 * Job 1: counted in the invocation total, never refused) — under
 * the wave five hard total cap the plain binding charge threw at
 * exactly the cap inside this function's own catch, before the
 * UPDATE ran, and the handler's finally block had already gated
 * the call itself on budget remaining, so capped runs leaked
 * their queue slot. Ledger shaped objects carrying only
 * spendBinding (test fakes) keep the old charge. The acquire
 * side charges above stay on the plain binding path: they are
 * mid pipeline spends the caps exist to bind. */
export async function releaseSearchSlot(env, ledger = null) {
  try {
    if (!env || !env.DB) return;
    if (ledger) {
      if (typeof ledger.spendBookkeeping === "function") ledger.spendBookkeeping("queue", 1);
      else if (typeof ledger.spendBinding === "function") ledger.spendBinding("queue", 1);
    }
    await env.DB.prepare("UPDATE search_slots SET n = MAX(n - 1, 0) WHERE k = 'active'").run();
  } catch (cbErr) {
    console.error("[Cerebrum] searchPriority.js releaseSearchSlot:", cbErr);
  }
}

// ── Denial observability ────────────────────────────────────────────────
// Daily counters of how often the queue actually denied a standard search.
// Exposed in the 429 body (denialsToday) and search _diag so the priority
// feature's real-world bite is measurable instead of assumed.

let denialTableReady = null;
export function ensureDenialTable(env, ledger = null) {
  if (!env || !env.DB) return Promise.resolve(false);
  if (!denialTableReady) {
    if (ledger) ledger.spendBinding("queue", 1);
    denialTableReady = env.DB.exec(
      "CREATE TABLE IF NOT EXISTS search_denials (" +
        "day TEXT PRIMARY KEY, " +
        "denials INTEGER NOT NULL DEFAULT 0)"
    ).then(
      () => true,
      (e) => { denialTableReady = null; throw e; }
    );
  }
  return denialTableReady;
}

function utcDay(ts) {
  return new Date(ts).toISOString().slice(0, 10);
}

/** Record one queue denial. Never throws. Returns today's denial count. */
export async function recordSlotDenial(env, ledger = null) {
  try {
    if (!env || !env.DB) return 0;
    await ensureDenialTable(env, ledger);
    const day = utcDay(Date.now());
    if (ledger) ledger.spendBinding("queue", 1);
    await env.DB.prepare(
      "INSERT INTO search_denials (day, denials) VALUES (?, 1) " +
      "ON CONFLICT(day) DO UPDATE SET denials = denials + 1"
    ).bind(day).run();
    if (ledger) ledger.spendBinding("queue", 1);
    const row = await env.DB.prepare("SELECT denials FROM search_denials WHERE day = ?").bind(day).first();
    denialStatsCache = null;
    return (row && row.denials) || 1;
  } catch (cbErr) {
    console.error("[Cerebrum] searchPriority.js recordSlotDenial:", cbErr);
    return 0;
  }
}

/* Diag only stats, cached per isolate for five minutes
 * (2026-12-29, overhead choke): every search paid a telemetry
 * subrequest after retrieval to stamp queue denials into _diag,
 * spending against synthesis and the tail for a number that moves
 * at most when a denial is recorded. A denial recorded on this
 * isolate clears the cache below, so the next read is fresh where
 * it changed. */
let denialStatsCache = null;
const DENIAL_STATS_CACHE_MS = 5 * 60 * 1000;

/** Today's + last-7-days denial counts. Never throws. */
export async function getDenialStats(env, ledger = null) {
  const fallback = { today: 0, last7d: 0 };
  try {
    if (!env || !env.DB) return fallback;
    if (denialStatsCache && Date.now() - denialStatsCache.at < DENIAL_STATS_CACHE_MS) {
      return { ...denialStatsCache.stats };
    }
    await ensureDenialTable(env, ledger);
    const weekAgo = utcDay(Date.now() - 6 * 86400000);
    if (ledger) ledger.spendBinding("telemetry", 1);
    const r = await env.DB.prepare(
      "SELECT day, denials FROM search_denials WHERE day >= ? ORDER BY day DESC"
    ).bind(weekAgo).all();
    const rows = (r && r.results) || [];
    const today = utcDay(Date.now());
    const stats = {
      today: (rows.find((x) => x.day === today) || { denials: 0 }).denials || 0,
      last7d: rows.reduce((s, x) => s + (x.denials || 0), 0),
    };
    denialStatsCache = { at: Date.now(), stats };
    return { ...stats };
  } catch (cbErr) {
    console.error("[Cerebrum] searchPriority.js getDenialStats:", cbErr);
    return fallback;
  }
}

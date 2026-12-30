// Pro API keys — minimal viable API access for Pro members.
//
// A Pro user can mint up to MAX_KEYS_PER_USER bearer keys (`cbk_…`) from
// Settings. Keys authenticate /api/search via `Authorization: Bearer cbk_…`
// and are treated as the owning user: the same AI gate, the same quota
// metering, the same pipeline. A key only works while its owner is Pro —
// downgrade or cancel and every key 403s until Pro is restored.
//
// API SCOPES (v1, documented intent): keys are single-scope — they can only
// call /api/search, as the key owner. They cannot touch account settings,
// billing, other users' data, or any write endpoint. If Cerebrum ever grows
// more API surfaces, new scopes would be minted per-key here (e.g. a
// `scopes` column) rather than widening existing keys. All-or-nothing is
// correct for v1 because /api/search is the entire API surface.
//
// Only the sha256 hash is stored. The raw key is shown exactly once, at
// creation. Revocation is a timestamp, not a delete, so audit history
// survives.
//
// Usage accounting: per-key daily call/error counters (api_key_usage)
// power the per-key dashboard in Settings. Aggregation is daily, not
// per-request, so the table stays tiny and contains no query content —
// only counts. Rows older than 90 days are fair game for retention
// sweeps (see functions/lib/retention.js).

import { randomToken, sha256Hex } from "./authHelpers.js";

export const API_KEY_PREFIX = "cbk_";
export const MAX_KEYS_PER_USER = 5;
export const API_KEY_RATE_LIMIT = 60; // requests
export const API_KEY_RATE_WINDOW_MS = 60000; // per minute

/* `ledger` params in this module are the search handler's
 * subrequest ledger (optional; other callers pass nothing). The two
 * ensure execs below each carry several DDL statements in ONE exec
 * call, which is one bound service call however many statements
 * the string holds. Every other D1 execution is charged at its
 * site. */
let tableReady = null;
export function ensureApiKeyTable(env, ledger = null) {
  if (!env || !env.DB) return Promise.resolve(false);
  if (!tableReady) {
    if (ledger) ledger.spendBinding("apikey", 1);
    tableReady = env.DB.exec(
      "CREATE TABLE IF NOT EXISTS api_keys (" +
        "id TEXT PRIMARY KEY, " +
        "user_id TEXT NOT NULL, " +
        "key_hash TEXT NOT NULL UNIQUE, " +
        "key_prefix TEXT NOT NULL, " +
        "name TEXT NOT NULL DEFAULT '', " +
        "created_at INTEGER NOT NULL, " +
        "last_used_at INTEGER, " +
        "revoked_at INTEGER" +
        "); " +
        "CREATE INDEX IF NOT EXISTS idx_api_keys_user ON api_keys(user_id); " +
        "CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);"
    ).then(
      () => true,
      (e) => { tableReady = null; throw e; }
    );
  }
  return tableReady;
}

function newKeyId() {
  // The credential itself has always been randomToken below; this id
  // is only the row handle the owner sees and revokes by, and every use
  // of it is scoped to the owner's own account, so its old Math.random
  // suffix was never a way in. It is still generated from the crypto
  // source now (2026-11-29): an identifier that looks like a credential
  // should not be predictable on principle, and randomToken was already
  // imported here.
  return "ak_" + randomToken(12);
}

/**
 * Mint a new API key for a Pro user. Returns the raw key exactly once —
 * callers must display it immediately because it is never stored.
 */
export async function createApiKey(env, userId, name) {
  await ensureApiKeyTable(env);
  const existing = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM api_keys WHERE user_id = ? AND revoked_at IS NULL"
  ).bind(userId).first();
  if ((existing && existing.n || 0) >= MAX_KEYS_PER_USER) {
    const err = new Error("key_limit");
    err.code = "key_limit";
    throw err;
  }
  const raw = API_KEY_PREFIX + randomToken(24);
  const keyHash = await sha256Hex(raw);
  const id = newKeyId();
  const now = Date.now();
  const cleanName = String(name || "").trim().slice(0, 60) || "Untitled key";
  /* The cap is enforced inside the insert (2026-12-30). The
     count above is the friendly early answer; two creates
     racing past it used to both land and leave the account
     over the cap. The conditional insert lets exactly the
     creates that fit land, and a create that fits nowhere
     reports the same key limit. */
  const inserted = await env.DB.prepare(
    "INSERT INTO api_keys (id, user_id, key_hash, key_prefix, name, created_at) " +
    "SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM api_keys WHERE user_id = ? AND revoked_at IS NULL) < ?"
  ).bind(id, userId, keyHash, raw.slice(0, 11), cleanName, now, userId, MAX_KEYS_PER_USER).run();
  if (!inserted || !inserted.meta || inserted.meta.changes === 0) {
    const err = new Error("key_limit");
    err.code = "key_limit";
    throw err;
  }
  return { id, key: raw, keyPrefix: raw.slice(0, 11), name: cleanName, createdAt: now };
}

export async function listApiKeys(env, userId) {
  await ensureApiKeyTable(env);
  const rows = await env.DB.prepare(
    "SELECT id, key_prefix AS keyPrefix, name, created_at AS createdAt, last_used_at AS lastUsedAt " +
    "FROM api_keys WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC"
  ).bind(userId).all();
  return (rows && rows.results) || [];
}

export async function revokeApiKey(env, userId, keyId) {
  await ensureApiKeyTable(env);
  const res = await env.DB.prepare(
    "UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL"
  ).bind(Date.now(), keyId, userId).run();
  return (res && res.meta && res.meta.changes || 0) > 0;
}

/**
 * Resolve `Authorization: Bearer cbk_…` to { keyId, userId }.
 * Returns null for missing/malformed/revoked keys. Touches last_used_at
 * on success (best-effort: a failed touch never fails auth).
 */
export async function resolveApiKey(request, env, ledger = null) {
  try {
    const authz = request.headers.get("Authorization") || "";
    const m = /^Bearer\s+(cbk_[A-Za-z0-9_-]{20,})$/i.exec(authz.trim());
    if (!m) return null;
    if (!env || !env.DB) return null;
    await ensureApiKeyTable(env, ledger);
    const keyHash = await sha256Hex(m[1]);
    if (ledger) ledger.spendBinding("apikey", 1);
    const row = await env.DB.prepare(
      "SELECT id, user_id AS userId FROM api_keys WHERE key_hash = ? AND revoked_at IS NULL"
    ).bind(keyHash).first();
    if (!row) return null;
    try {
      if (ledger) ledger.spendBinding("apikey", 1);
      await env.DB.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?")
        .bind(Date.now(), row.id).run();
    } catch (cbErr) { console.error("[Cerebrum] apiKeys.js resolveApiKey: last_used_at touch:", cbErr); }
    return { keyId: row.id, userId: row.userId };
  } catch (cbErr) {
    console.error("[Cerebrum] apiKeys.js resolveApiKey:", cbErr);
    return null;
  }
}

// ── Per-key usage dashboard ─────────────────────────────────────────────
// Daily aggregate counters per key: calls and errors (non-2xx / degraded
// pipeline outcomes). No query content is stored — counts only.

/* The bookkeeping funding lane (2026-10-20): recordApiKeyUsage is
 * post response bookkeeping fired from the search handler's finally
 * block, so its charges tally into the invocation total through the
 * ledger's bookkeeping lane (spendBookkeeping: counted, never
 * refused) when the ledger provides it. The plain binding charge
 * threw at exactly the cap, so capped runs wrote no usage row even
 * once the handler stopped gating the call on budget remaining.
 * Ledger shaped objects carrying only spendBinding (test fakes)
 * keep the old charge. Mirrors releaseSearchSlot in
 * functions/lib/searchPriority.js. */
function chargeUsage(ledger, n = 1) {
  if (!ledger) return;
  if (typeof ledger.spendBookkeeping === "function") ledger.spendBookkeeping("apikey", n);
  else if (typeof ledger.spendBinding === "function") ledger.spendBinding("apikey", n);
}

let usageTableReady = null;
export function ensureUsageTable(env, ledger = null) {
  if (!env || !env.DB) return Promise.resolve(false);
  if (!usageTableReady) {
    chargeUsage(ledger, 1);
    usageTableReady = env.DB.exec(
      "CREATE TABLE IF NOT EXISTS api_key_usage (" +
        "key_id TEXT NOT NULL, " +
        "day TEXT NOT NULL, " +
        "calls INTEGER NOT NULL DEFAULT 0, " +
        "errors INTEGER NOT NULL DEFAULT 0, " +
        "PRIMARY KEY (key_id, day)" +
        "); " +
        "CREATE INDEX IF NOT EXISTS idx_api_key_usage_day ON api_key_usage(day);"
    ).then(
      () => true,
      (e) => { usageTableReady = null; throw e; }
    );
  }
  return usageTableReady;
}

function utcDay(ts) {
  return new Date(ts).toISOString().slice(0, 10); // YYYY-MM-DD
}

/**
 * Record one API-key-authenticated request. Never throws — usage
 * accounting must never fail the request it measures. Callers should
 * run this via waitUntil so it never delays the response.
 */
export async function recordApiKeyUsage(env, keyId, isError, ledger = null) {
  try {
    if (!env || !env.DB || !keyId) return;
    await ensureUsageTable(env, ledger);
    const day = utcDay(Date.now());
    chargeUsage(ledger, 1);
    await env.DB.prepare(
      "INSERT INTO api_key_usage (key_id, day, calls, errors) VALUES (?, ?, 1, ?) " +
      "ON CONFLICT(key_id, day) DO UPDATE SET calls = calls + 1, errors = errors + ?"
    ).bind(keyId, day, isError ? 1 : 0, isError ? 1 : 0).run();
  } catch (cbErr) {
    console.error("[Cerebrum] apiKeys.js recordApiKeyUsage:", cbErr);
  }
}

/**
 * Per-key usage stats for one user's keys: totals plus a 7-day window.
 * Ownership is enforced by joining api_keys on user_id — a user can only
 * ever see their own keys' numbers.
 * Returns [{ id, name, keyPrefix, createdAt, lastUsedAt, totalCalls,
 * totalErrors, calls7d, errors7d, callsToday, daily: [{day, calls, errors}] }]
 */
export async function getApiKeyUsage(env, userId) {
  try {
    if (!env || !env.DB || !userId) return [];
    await ensureUsageTable(env);
    await ensureApiKeyTable(env);
    const weekAgo = utcDay(Date.now() - 6 * 86400000);
    const keys = await listApiKeys(env, userId);
    const out = [];
    for (const k of keys) {
      let total = null;
      let recent = [];
      try {
        total = await env.DB.prepare(
          "SELECT COALESCE(SUM(calls), 0) AS calls, COALESCE(SUM(errors), 0) AS errors " +
          "FROM api_key_usage WHERE key_id = ?"
        ).bind(k.id).first();
        const r = await env.DB.prepare(
          "SELECT day, calls, errors FROM api_key_usage WHERE key_id = ? AND day >= ? ORDER BY day DESC"
        ).bind(k.id, weekAgo).all();
        recent = (r && r.results) || [];
      } catch (cbErr) { console.error("[Cerebrum] apiKeys.js getApiKeyUsage:", cbErr); }
      const today = utcDay(Date.now());
      const todayRow = recent.find((x) => x.day === today);
      out.push({
        id: k.id,
        name: k.name,
        keyPrefix: k.keyPrefix,
        createdAt: k.createdAt,
        lastUsedAt: k.lastUsedAt,
        totalCalls: (total && total.calls) || 0,
        totalErrors: (total && total.errors) || 0,
        calls7d: recent.reduce((s, x) => s + (x.calls || 0), 0),
        errors7d: recent.reduce((s, x) => s + (x.errors || 0), 0),
        callsToday: (todayRow && todayRow.calls) || 0,
        daily: recent.map((x) => ({ day: x.day, calls: x.calls || 0, errors: x.errors || 0 })),
      });
    }
    return out;
  } catch (cbErr) {
    console.error("[Cerebrum] apiKeys.js getApiKeyUsage:", cbErr);
    return [];
  }
}

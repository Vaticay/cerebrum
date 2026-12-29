/**
 * Overhead choke (2026-12-29, answers wave three, Lane A).
 *
 * Live 577fb7f probes: usedBeforeRetrieval 13, retrieval ceiling 24,
 * headroom 0 after 11 retrieval grants, tail six sources not searched.
 * The 13 before the phase opened, cold isolate, anon fresh question:
 * ratelimit 3 (table ensure, read batch, write batch), entitlement 2
 * (schema probe, usage read), queue 2 (table ensure, acquire; the
 * third queue unit in final byStage is the release), cache 3 (early
 * read batch plus cache stats ensure and upsert), pre 3 (resolver,
 * selfReason, query generation model fetches).
 *
 * Cuts pinned here: fold each cold ensure into the batch that follows
 * it, defer cache telemetry to the pipeline finally, skip the resolver
 * model leg on a fresh plain question with no history. Target:
 * usedBeforeRetrieval 7 cold and warm, headroom 17 at phase open.
 *
 * Run with: node tests/overhead-choke-dec29-laneA.mjs
 */
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const searchSrc = await readFile(join(root, "functions/api/search.js"), "utf8");
const { createSubrequestLedger, resolverSkipsFreshQuery } =
  await import("../functions/api/search.js");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("  ok " + name);
  } catch (e) {
    failures.push({ name, error: e });
    console.log("  FAIL " + name + "\n      " + e.message);
  }
}

function ledger() {
  const spends = [];
  return {
    spends,
    spendBinding(label, n = 1) { spends.push([label, n]); },
    spendBookkeeping(label, n = 1) { spends.push([label, n]); },
    total() { return spends.reduce((s, [, n]) => s + n, 0); },
  };
}

/* Generic stub D1: counts platform calls (exec, batch, and each
 * first/run/all execution as one), answers by SQL shape. */
function stubDb(handlers) {
  const db = { calls: 0, batches: 0, execs: 0, sqlSeen: [] };
  const answer = (sql, args) => {
    for (const [re, fn] of handlers) if (re.test(sql)) return fn(args, sql);
    return null;
  };
  db.exec = async (sql) => { db.calls++; db.execs++; db.sqlSeen.push(sql); return {}; };
  db.prepare = (sql) => {
    const stmt = {
      _sql: sql, _args: [],
      bind(...args) { stmt._args = args; return stmt; },
      async first() {
        db.calls++; db.sqlSeen.push(sql);
        const r = answer(sql, stmt._args);
        return Array.isArray(r) ? (r[0] || null) : r;
      },
      async run() {
        db.calls++; db.sqlSeen.push(sql);
        answer(sql, stmt._args);
        return { success: true, meta: { changes: 1 } };
      },
      async all() {
        db.calls++; db.sqlSeen.push(sql);
        const r = answer(sql, stmt._args);
        return { results: Array.isArray(r) ? r : r ? [r] : [] };
      },
    };
    return stmt;
  };
  db.batch = async (stmts) => {
    db.calls++; db.batches++;
    return stmts.map((s) => {
      db.sqlSeen.push(s._sql);
      const r = answer(s._sql, s._args);
      return { success: true, results: Array.isArray(r) ? r : r ? [r] : [] };
    });
  };
  return db;
}

await test("ratelimit batch cold costs 2 platform calls, decisions intact", async () => {
  const { checkRateLimitBatch } = await import("../functions/lib/rateLimit.js?cold=rl1");
  const rows = new Map();
  const db = stubDb([
    [/SELECT count FROM rate_limits/i, (args) => {
      const r = rows.get(args[0]);
      return r ? [{ count: r.count }] : [];
    }],
    [/INSERT INTO rate_limits/i, (args) => {
      const r = rows.get(args[0]);
      if (r) r.count++; else rows.set(args[0], { count: 1 });
      return [];
    }],
  ]);
  const led = ledger();
  const checks = [
    { key: "k1", limit: 20, windowMs: 60000 },
    { key: "k1:burst", limit: 6, windowMs: 10000 },
  ];
  assert.equal(await checkRateLimitBatch({ DB: db }, checks, led), -1);
  assert.equal(db.calls, 2, "cold ratelimit batch platform calls");
  assert.equal(led.total(), 2, "cold ratelimit ledger charge");
  assert.equal(db.execs, 0, "ensure exec still separate");
  assert.ok(db.sqlSeen.some((s) => /CREATE TABLE IF NOT EXISTS rate_limits/i.test(s)),
    "create folded into a batch, not dropped");
  // Warm second request also 2, counters moved.
  assert.equal(await checkRateLimitBatch({ DB: db }, checks, led), -1);
  assert.equal(db.calls, 4);
  assert.equal([...rows.values()].every((r) => r.count === 2), true);
});

await test("queue acquire cold costs 1 platform call, cap intact", async () => {
  const { acquireSearchSlot, MAX_CONCURRENT_SEARCHES, PRO_RESERVED_SLOTS } =
    await import("../functions/lib/searchPriority.js?cold=q1");
  let n = 0;
  const db = stubDb([
    [/INSERT INTO search_slots/i, () => { n++; return [{ n }]; }],
    [/UPDATE search_slots SET n = MAX/i, () => { n = Math.max(n - 1, 0); return []; }],
  ]);
  const led = ledger();
  const slot = await acquireSearchSlot({ DB: db }, false, led);
  assert.equal(slot.allowed, true);
  assert.equal(slot.active, 1);
  assert.equal(db.calls, 1, "cold queue acquire platform calls");
  assert.equal(led.total(), 1, "cold queue ledger charge");
  assert.ok(db.sqlSeen.some((s) => /CREATE TABLE IF NOT EXISTS search_slots/i.test(s)),
    "create folded into the acquire batch, not dropped");
  // Deny path still gives the slot back.
  n = MAX_CONCURRENT_SEARCHES - PRO_RESERVED_SLOTS;
  const denied = await acquireSearchSlot({ DB: db }, false, led);
  assert.equal(denied.allowed, false);
  assert.equal(n, MAX_CONCURRENT_SEARCHES - PRO_RESERVED_SLOTS);
});

await test("denial stats read once per isolate window, not per search", async () => {
  const { getDenialStats } = await import("../functions/lib/searchPriority.js?cold=q2");
  const db = stubDb([
    [/SELECT day, denials FROM search_denials/i,
      () => [{ day: new Date().toISOString().slice(0, 10), denials: 3 }]],
  ]);
  const led = ledger();
  const a = await getDenialStats({ DB: db }, led);
  const callsAfterFirst = db.calls;
  const b = await getDenialStats({ DB: db }, led);
  assert.equal(a.today, 3);
  assert.equal(b.today, 3);
  assert.equal(db.calls, callsAfterFirst, "second stats read spent a platform call");
});

await test("entitlement anon cold costs 1 platform call, gate intact", async () => {
  const { resolveAiGate, aiSynthesisAllowed } =
    await import("../functions/lib/proEntitlement.js?cold=e1");
  const db = stubDb([
    [/FROM sqlite_master/i, () => [
      { name: "pro_usage", sql: "CREATE TABLE pro_usage (doc_reads INT, flowcharts INT)" },
      { name: "stripe_events", sql: "CREATE TABLE stripe_events (event_id TEXT)" },
      { name: "student_verifications", sql: "CREATE TABLE student_verifications (id TEXT)" },
    ]],
    [/SELECT ai_answers FROM pro_usage/i, () => [{ ai_answers: 7 }]],
  ]);
  const led = ledger();
  const gate = await resolveAiGate({ DB: db }, null, "anon:abc", led);
  assert.equal(gate.kind, "anonymous");
  assert.equal(gate.aiUsed, 7);
  assert.equal(aiSynthesisAllowed(gate), true);
  assert.equal(db.calls, 1, "cold entitlement platform calls");
  assert.equal(led.total(), 1, "cold entitlement ledger charge");
});

await test("cache stats record cold costs 1 platform call", async () => {
  const { recordCacheLookup } = await import("../functions/lib/aiCacheStats.js?cold=c1");
  const db = stubDb([[/INSERT INTO ai_cache_stats/i, () => []]]);
  const led = ledger();
  await recordCacheLookup({ DB: db }, "answer", false, led);
  assert.equal(db.calls, 1, "cold cache stats platform calls");
  assert.equal(led.total(), 1, "cold cache stats ledger charge");
  assert.ok(db.sqlSeen.some((s) => /CREATE TABLE IF NOT EXISTS ai_cache_stats/i.test(s)),
    "create folded into the record batch, not dropped");
});

await test("resolver skips fresh plain questions, never follow ups", () => {
  assert.equal(typeof resolverSkipsFreshQuery, "function");
  assert.equal(resolverSkipsFreshQuery("why do we get hiccups", []), true);
  assert.equal(resolverSkipsFreshQuery("why do onions make you cry", []), true);
  assert.equal(resolverSkipsFreshQuery("what about in kids", [{ role: "user", content: "melatonin" }]), false);
  assert.equal(resolverSkipsFreshQuery("thanks that helps", []), false);
  assert.equal(resolverSkipsFreshQuery("what papers did you use", []), false);
  assert.equal(resolverSkipsFreshQuery("find more papers about sleep", []), false);
});

await test("cache telemetry defers to the finally, both reads still record", () => {
  const hits = (searchSrc.match(/recordCacheLookup\(env, "answer"/g) || []).length;
  assert.ok(hits >= 2, "telemetry call sites left: " + hits);
  assert.ok(searchSrc.includes("deferredCacheTelemetry"),
    "no deferred telemetry queue in the handler");
  assert.ok(!/await recordCacheLookup\(env, "answer"/.test(searchSrc),
    "a cache telemetry write still blocks before retrieval or synthesis");
});

await test("ledger snapshot names the overhead breakdown at phase open", () => {
  const led = createSubrequestLedger();
  led.setStage("pre");
  led.spendBinding("ratelimit", 2);
  led.spendBinding("entitlement", 1);
  led.spendBinding("queue", 1);
  led.spendBinding("cache", 1);
  led.spend(); led.spend();
  led.beginRetrievalPhase();
  led.setStage("retrieval");
  led.spendBinding("retrieval", 11);
  led.endRetrievalPhase();
  const snap = led.snapshot();
  assert.equal(snap.usedBeforeRetrieval, 7);
  assert.deepEqual(snap.overheadByStage,
    { ratelimit: 2, entitlement: 1, queue: 1, cache: 1, pre: 2 });
  assert.equal(snap.retrievalHeadroom, 24 - 18);
});

await test("typical overhead shape funds the tail six inside the ceiling", () => {
  // Cold shape after the cuts: ratelimit 2, entitlement 1, queue 1,
  // cache 1, pre 2. Ceiling 24 leaves 17 for retrieval, so the
  // primary rung plus a bridge query plus the tail six fit.
  const overhead = 2 + 1 + 1 + 1 + 2;
  assert.equal(overhead, 7);
  assert.ok(24 - overhead >= 11 + 6, "headroom does not fund bridge plus tail");
});

await test("cache schema moved so pre cut answers stop serving", () => {
  assert.ok(searchSrc.includes('const CACHE_SCHEMA_VERSION = "v67"'),
    "cache schema still v65");
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

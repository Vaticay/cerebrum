/**
 * Budget and fanout scheduling (2026-12-29, Lane A).
 *
 * Evidence pinned here, from the Dec 23 probes and the spicy draw:
 * retrieval spent 11 against a 24 ceiling while five sources were
 * never searched, and on the spicy draw retrieval spent 3 of 24,
 * the retention sweep spent 12, total remaining was 14 of 50, yet
 * 11 sources were not searched and every fallback round trimmed.
 *
 * Causes this suite pins red first:
 * 1. The retention sweep fired 12 separate D1 executions inside the
 *    search invocation. One db.batch is one subrequest.
 * 2. Several fallback rounds were priced at SUBREQUEST_RUNG_COST
 *    (25) against an absolute retrieval ceiling of 24, so their
 *    room gate could never pass inside the allowance. They only
 *    ever ran under the cascade yield. Rounds must price at their
 *    real first unit cost and cap their unit count to headroom.
 * 3. planFanoutFunding funded first calls by count and ignored
 *    PubMed's essential efetch follow on, so a funded PubMed could
 *    still lose its records call to a tail first call, and the
 *    ledger then refused grants the plan had promised.
 * 4. The ledger snapshot named the absolute ceiling an allowance
 *    beside a phase tally, so 11 of 24 read as room remaining
 *    when overhead had already spent the difference. The snapshot
 *    must reconcile: used before retrieval plus retrieval spent
 *    plus headroom equals the ceiling.
 * 5. A focused bridge query must fund its carriers first, PubMed
 *    and Crossref ahead of the tail, inside the same allowance.
 *
 * Run with: node tests/budget-fanout-dec29-laneA.mjs
 */
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const searchSrc = await readFile(join(root, "functions/api/search.js"), "utf8");
const {
  createSubrequestLedger,
  planFanoutFunding,
  focusedPhraseBridgeQuery,
  SUBREQUEST_RETRIEVAL_ALLOWANCE,
  SUBREQUEST_CONCEPT_QUERY_COST,
  SUBREQUEST_TOPIC_RECALL_COST,
  SUBREQUEST_DECOMPOSITION_QUERY_COST,
  SUBREQUEST_REVIEW_LEG_COST,
  SUBREQUEST_SHIFTED_FORM_COST,
  SUBREQUEST_CLAUSE_MIN_COST,
  SUBREQUEST_SECONDARY_ORGANISM_MIN_COST,
  BRIDGE_FANOUT_PRIORITY_NAMES,
} = await import("../functions/api/search.js");
const { sweepExpiredData } = await import("../functions/lib/retention.js");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.log(`FAIL - ${name}: ${err.message}`);
  }
}

const ROSTER = ["europePMC", "pubmed", "openAlex", "crossref", "arxiv",
  "semanticScholar", "doaj", "biorxiv", "plos", "CORE", "BASE",
  "pmcFullText", "openAire", "preprints"];

await test("the retention sweep is one batched subrequest, not twelve", async () => {
  let batchCalls = 0;
  let batchSize = 0;
  let runs = 0;
  const stmt = (sql) => {
    const s = { sql, bind: () => s, run: async () => { runs++; return { meta: { changes: 1 } }; } };
    return s;
  };
  const env = { DB: {
    prepare: (sql) => stmt(sql),
    batch: async (arr) => {
      batchCalls++;
      batchSize = arr.length;
      return arr.map(() => ({ meta: { changes: 1 } }));
    },
  } };
  const ledger = createSubrequestLedger();
  const out = await sweepExpiredData(env, ledger);
  assert.equal(batchCalls, 1, "sweep must ride one db.batch");
  assert.equal(batchSize, 12, "all twelve statements still run");
  assert.equal(runs, 0, "no separate statement executions");
  assert.equal(ledger.used(), 1, "one platform subrequest charged");
  assert.equal(ledger.snapshot().byStage.sweep, 1);
  assert.equal(out.swept, 12);
  assert.deepEqual(out.failed, []);
});

await test("the sweep still falls back to single statements without batch", async () => {
  let runs = 0;
  const stmt = () => {
    const s = { bind: () => s, run: async () => { runs++; return { meta: { changes: 0 } }; } };
    return s;
  };
  const ledger = createSubrequestLedger();
  await sweepExpiredData({ DB: { prepare: () => stmt() } }, ledger);
  assert.equal(runs, 12);
  assert.equal(ledger.used(), 12);
});

await test("every fallback round prices below the ceiling it gates against", () => {
  for (const [name, cost] of [
    ["concept query", SUBREQUEST_CONCEPT_QUERY_COST],
    ["topic recall", SUBREQUEST_TOPIC_RECALL_COST],
    ["decomposition query", SUBREQUEST_DECOMPOSITION_QUERY_COST],
    ["review leg", SUBREQUEST_REVIEW_LEG_COST],
    ["shifted form", SUBREQUEST_SHIFTED_FORM_COST],
    ["clause minimum", SUBREQUEST_CLAUSE_MIN_COST],
    ["secondary organism minimum", SUBREQUEST_SECONDARY_ORGANISM_MIN_COST],
  ]) {
    assert.equal(typeof cost, "number", name + " cost is exported");
    assert.ok(cost > 0 && cost < SUBREQUEST_RETRIEVAL_ALLOWANCE,
      name + " priced " + cost + " against ceiling " + SUBREQUEST_RETRIEVAL_ALLOWANCE);
  }
  // No round gates on the rung price any more. That price exceeds
  // the ceiling, so the gate was a permanent trim.
  assert.ok(!/roomOrTrim\("[^"]+", SUBREQUEST_RUNG_COST\)/.test(searchSrc),
    "a fallback round still gates on SUBREQUEST_RUNG_COST");
  assert.ok(!searchSrc.includes("retrievalRoom(SUBREQUEST_RUNG_COST)"),
    "a fanout round still gates on SUBREQUEST_RUNG_COST");
});

await test("a tight draw with nine headroom can start the bridge bearing rounds", () => {
  const ledger = createSubrequestLedger();
  // Dec 23 shape: overhead spent 15 before the phase opened, so
  // nine grants remain under the ceiling of 24.
  for (let i = 0; i < 15; i++) ledger.spend();
  ledger.beginRetrievalPhase();
  try {
    assert.equal(ledger.retrievalHeadroom(), 9);
    assert.equal(ledger.retrievalRoom(SUBREQUEST_CONCEPT_QUERY_COST), true,
      "the concept round, which carries the bridge query, must start");
    assert.equal(ledger.retrievalRoom(SUBREQUEST_TOPIC_RECALL_COST), true);
    assert.equal(ledger.retrievalRoom(SUBREQUEST_REVIEW_LEG_COST), true);
  } finally {
    ledger.endRetrievalPhase();
  }
});

await test("fanout funding reserves PubMed efetch inside the headroom", () => {
  const plan = planFanoutFunding(ROSTER, 9, { prioritizeTrio: true });
  assert.ok(plan.funded.includes("pubmed"));
  assert.ok(plan.funded.includes("crossref"));
  assert.ok(plan.fundedCost <= 9, "funded cost " + plan.fundedCost + " exceeds headroom 9");
  // First calls plus the one essential efetch follow on.
  assert.equal(plan.fundedCost, plan.funded.length + 1);
  assert.deepEqual([...plan.funded, ...plan.notFunded].sort(), [...ROSTER].sort());
});

await test("bridge carriers fund first on a spicy class draw", () => {
  assert.deepEqual(BRIDGE_FANOUT_PRIORITY_NAMES.slice(0, 2), ["pubmed", "crossref"]);
  const bridge = focusedPhraseBridgeQuery("why does spicy food make my nose run", null);
  assert.ok(bridge && /gustatory rhinitis/.test(bridge),
    "spicy bridge query exists, got " + bridge);
  // Four grants of headroom: PubMed first call plus its efetch
  // reserve, Crossref, and Europe PMC. The tail is not searched
  // and says so, instead of stealing the efetch grant.
  const plan = planFanoutFunding(ROSTER, 4, { priorityNames: BRIDGE_FANOUT_PRIORITY_NAMES });
  assert.deepEqual(plan.funded, ["pubmed", "crossref", "europePMC"]);
  assert.equal(plan.fundedCost, 4);
  assert.ok(plan.notFunded.includes("CORE"));
});

await test("the ledger snapshot reconciles overhead, phase spend, and headroom", () => {
  const ledger = createSubrequestLedger();
  for (let i = 0; i < 15; i++) ledger.spendBinding("pre", 1);
  ledger.beginRetrievalPhase();
  for (let i = 0; i < 9; i++) ledger.spend();
  const snap = ledger.snapshot();
  ledger.endRetrievalPhase();
  assert.equal(snap.retrievalSpent, 9);
  assert.equal(snap.retrievalCeiling, SUBREQUEST_RETRIEVAL_ALLOWANCE);
  assert.equal(snap.usedBeforeRetrieval, 15);
  assert.equal(snap.retrievalHeadroom, 0);
  assert.equal(
    snap.usedBeforeRetrieval + snap.retrievalSpent + snap.retrievalHeadroom,
    snap.retrievalCeiling,
    "the snapshot must not read as room remaining when none is");
  assert.throws(() => {
    ledger.beginRetrievalPhase();
    try { ledger.spend(); } finally { ledger.endRetrievalPhase(); }
  }, /too many subrequests/i);
});

await test("the gather wires bridge priority and headroom caps (source pin)", () => {
  assert.ok(searchSrc.includes("focusedBridge,"),
    "fanout returns the focused bridge string to the runner");
  assert.ok(searchSrc.includes("BRIDGE_FANOUT_PRIORITY_NAMES"),
    "the runner prioritizes bridge carriers");
  assert.ok(searchSrc.includes("diag.bridgeQuery"),
    "the executed bridge query is recorded on the diag");
  assert.ok(searchSrc.includes("affordableConceptQueries"),
    "concept queries cap to headroom instead of trimming whole");
  assert.ok(searchSrc.includes("retrievalCeiling: ledger.retrievalAllowance()"),
    "the retrieval budget record names the ceiling as a ceiling");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);

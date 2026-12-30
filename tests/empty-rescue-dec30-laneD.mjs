/**
 * Lane D, search smart, Dec 30 2026. Live f3419e5 probes:
 * lead method question empty cited 0, retrieval stage timed
 * out. Dough shelf 7 gated to final 0, thin rescue skipped
 * retrieval budget spent at the late seat.
 * Empty rescue and seating only. Plain mismatched phrasings.
 * Run: node tests/empty-rescue-dec30-laneD.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}
const P = (title, abstract, extra = {}) => ({
  title, abstract, year: 2021, citations: 30, relevance: 80, score: 80,
  doi: "10.1000/" + title.toLowerCase().replace(/[^a-z0-9]+/g, ".").slice(0, 40),
  ...extra,
});

const DOUGH_QS = [
  "why does dough get bigger when you leave it sitting out",
  "how come bread dough puffs up on the counter",
  "what makes pizza dough rise while it rests",
];
const LEAD_QS = [
  "how do people tell if there is lead in their drinking water",
  "how can you check tap water for lead at home",
  "what test shows lead in drinking water",
];

await test("gated zero seats the rescue early, thin one keeps late order", () => {
  assert.equal(typeof S.thinShelfRescueEarlySeat, "function");
  for (const q of [...DOUGH_QS, ...LEAD_QS]) {
    const zero = S.thinShelfRescuePlan({
      query: q, citableCount: 0, gatheredCount: 66, shelfCount: 7,
    });
    assert.equal(zero.fire, true, q);
    assert.equal(S.thinShelfRescueEarlySeat(zero), true,
      q + " citable zero must seat before generic legs spend the slice");
    const one = S.thinShelfRescuePlan({
      query: q, citableCount: 1, gatheredCount: 20, shelfCount: 5,
    });
    if (!one.topic) {
      assert.equal(S.thinShelfRescueEarlySeat(one), false,
        q + " one citable non bridge keeps the late order");
    }
    const stands = S.thinShelfRescuePlan({
      query: q, citableCount: 3, gatheredCount: 20, shelfCount: 5,
      mechanismPapers: 3,
    });
    assert.equal(S.thinShelfRescueEarlySeat(stands), false, q);
  }
});

await test("second rung fires only after a fired first rung still under two", () => {
  assert.equal(typeof S.thinShelfRescueSecondRung, "function");
  assert.equal(S.thinShelfRescueSecondRung({
    firstFired: true, citableCount: 0, budgetLeft: true,
  }), true);
  assert.equal(S.thinShelfRescueSecondRung({
    firstFired: true, citableCount: 1, budgetLeft: true,
  }), true);
  assert.equal(S.thinShelfRescueSecondRung({
    firstFired: true, citableCount: 2, budgetLeft: true,
  }), false, "two citable seats the floor, no second spend");
  assert.equal(S.thinShelfRescueSecondRung({
    firstFired: false, citableCount: 0, budgetLeft: true,
  }), false, "a skipped first rung hit a wall a second rung cannot clear");
  assert.equal(S.thinShelfRescueSecondRung({
    firstFired: true, citableCount: 0, budgetLeft: false,
  }), false);
});

await test("handler carrier plan fires on empty shelf after timeout, partial priced", () => {
  assert.equal(typeof S.emptyCarrierRescuePlan, "function");
  const now = 100000;
  for (const q of LEAD_QS) {
    const plan = S.emptyCarrierRescuePlan({
      query: q, searchQuery: q, paperCount: 0, realPaperCount: 0,
      retrievalTimedOut: true, ledgerUsed: 25,
      yieldAllowance: S.SUBREQUEST_YIELD_ALLOWANCE,
      nowMs: now, rescueDeadlineMs: now + 6000,
    });
    assert.equal(plan.fire, true, q + " " + plan.reason);
    assert.ok(plan.query && /lead/.test(plan.query), q + " carrier " + plan.query);
    assert.ok(/water/.test(plan.query), q + " carrier keeps water " + plan.query);
    assert.equal(plan.sourceCount, 3, q + " yield room funds three carriers");
    assert.ok(plan.deadlineMs > now && plan.deadlineMs <= now + 3500, q);
    assert.equal(plan.targetCited, 2, q);
  }
  const oneSource = S.emptyCarrierRescuePlan({
    query: LEAD_QS[0], searchQuery: LEAD_QS[0], paperCount: 0,
    realPaperCount: 0, retrievalTimedOut: true, ledgerUsed: 28,
    yieldAllowance: S.SUBREQUEST_YIELD_ALLOWANCE,
    nowMs: now, rescueDeadlineMs: now + 6000,
  });
  assert.equal(oneSource.fire, true, "one funded carrier still runs");
  assert.equal(oneSource.sourceCount, 1);
  const noRoom = S.emptyCarrierRescuePlan({
    query: LEAD_QS[0], searchQuery: LEAD_QS[0], paperCount: 0,
    realPaperCount: 0, retrievalTimedOut: true, ledgerUsed: 29,
    yieldAllowance: S.SUBREQUEST_YIELD_ALLOWANCE,
    nowMs: now, rescueDeadlineMs: now + 6000,
  });
  assert.equal(noRoom.fire, false, "yield ceiling spent, synthesis stays funded");
  assert.equal(noRoom.sourceCount, 0);
});

await test("handler carrier plan stands down on a shelf that can answer", () => {
  const now = 100000;
  const base = {
    query: LEAD_QS[0], searchQuery: LEAD_QS[0],
    retrievalTimedOut: false, ledgerUsed: 10,
    yieldAllowance: S.SUBREQUEST_YIELD_ALLOWANCE,
    nowMs: now, rescueDeadlineMs: now + 6000,
  };
  assert.equal(S.emptyCarrierRescuePlan({
    ...base, paperCount: 7, realPaperCount: 7,
  }).fire, false, "dough shape is the gather rescue, not a handler re gather");
  assert.equal(S.emptyCarrierRescuePlan({
    ...base, paperCount: 2, realPaperCount: 2,
  }).fire, false);
  assert.equal(S.emptyCarrierRescuePlan({
    ...base, paperCount: 1, realPaperCount: 0,
  }).fire, true, "encyclopedia only is still empty of real papers");
  assert.equal(S.emptyCarrierRescuePlan({
    ...base, paperCount: 0, realPaperCount: 0, rescueDeadlineMs: now + 500,
  }).fire, false, "no writing window left behind the rung");
});

await test("follow up rescue searches and judges the resolved thread form", () => {
  const now = 100000;
  const plan = S.emptyCarrierRescuePlan({
    query: "what about for kids then",
    searchQuery: "melatonin dosage children sleep",
    threadDependent: true, isFollowupMode: true,
    paperCount: 0, realPaperCount: 0, retrievalTimedOut: false,
    ledgerUsed: 10, yieldAllowance: S.SUBREQUEST_YIELD_ALLOWANCE,
    nowMs: now, rescueDeadlineMs: now + 6000,
  });
  assert.equal(plan.fire, true, plan.reason);
  assert.match(plan.query, /melatonin/, "carrier carries the thread subject");
  assert.match(plan.query, /children|kids/, "carrier carries the population");
  assert.equal(plan.judgingQuery, "melatonin dosage children sleep",
    "admission judges the resolved form, never the fragment");
});

await test("carrier candidates seat at least two through late admission", () => {
  const candidates = [
    P("Lead in drinking water measured by inductively coupled plasma mass spectrometry",
      "Drinking water samples were tested for lead by inductively coupled plasma mass spectrometry. The method detected lead in tap water at low concentrations and compared home test kits against laboratory measurement."),
    P("Point of use tests for lead in tap water compared with laboratory analysis",
      "Household screening tests for lead in drinking water were compared with laboratory analysis of tap water. Sensitivity varied by test type and lead concentration in the water sample."),
    P("Lead paint removal in historic housing",
      "Workers removed lead paint from historic housing and measured dust on floors after renovation."),
  ];
  const admission = S.admitLatePapers([], candidates, LEAD_QS[0], null);
  assert.ok(admission.admitted.length >= 2,
    "admitted " + admission.admitted.map((p) => p.title).join(" | ")
    + " failures " + JSON.stringify(admission.failures));
});

await test("wiring: early seat, second rung carriers, handler carrier rung", () => {
  assert.match(src, /thinShelfRescueEarlySeat\(thinPlan\)/,
    "gather early seat reads the predicate");
  assert.match(src, /thinShelfRescueSecondRung\(/,
    "second rung decision is the tested predicate");
  assert.match(src, /secondRung/, "second rung outcome recorded");
  assert.match(src, /emptyCarrierRescuePlan\(\{/,
    "handler carrier plan is read at the empty shelf");
  assert.match(src, /diag\.emptyCarrierRescue|_diag\.emptyCarrierRescue/,
    "handler carrier outcome recorded on the diag");
  const mrg = src.indexOf("MINIMUM RESULTS GUARANTEE");
  const carrier = src.indexOf("const carrierPlan = emptyCarrierRescuePlan({");
  const llm = src.indexOf("LLM RESCUE: if mechanical search");
  assert.ok(mrg > 0 && carrier > mrg && llm > carrier,
    "carrier rung sits after the guarantee and before the model rescue");
  assert.match(src, /admitLatePapers\(gResult\.papers \|\| \[\], carrierCandidates, carrierPlan\.judgingQuery/,
    "carrier papers seat through late admission judged on the resolved form");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

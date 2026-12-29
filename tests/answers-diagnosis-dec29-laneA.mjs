/**
 * Lane A diagnosis, Dec 29 2026 second wave. Live probes on
 * 96c31fe: written 6 of 10, assembled eyes hiccups legs, empty
 * soda, onion and sky written admissions, ears written off
 * question, melatonin dosage follow up empty. The raw payloads
 * could not say which shipped rescue fired or stood down, and
 * two wiring defects hid inside that silence:
 *
 * Dosage: the follow up resolved to a melatonin dosage search
 * and gathered a 24 paper shelf, then the programmatic passes
 * judged that shelf against the raw fragment and emptied it.
 * The deep follow up branch fixed this shape in November; the
 * fresh branch a dosage fragment takes never got the same
 * judging query.
 *
 * Soda: the plain language second rung is the last rung on a
 * zero citable gate, and every earlier fallback arms the
 * cascade yield on that starved shape. The plain rung did
 * not, so it trimmed on a retrieval headroom of zero while
 * the invocation still held 18 unspent subrequests and no
 * synthesis could ever run on an empty citable set.
 *
 * Pins: one judging query rule, the plain rung yield, and a
 * rescue diagnostics field on the response that names what
 * fired, what stood down, and why, in counts and short
 * verdicts only.
 *
 * Run with: node tests/answers-diagnosis-dec29-laneA.mjs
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
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const dosePapers = [
  { title: "Optimizing the Time and Dose of Melatonin as a Sleep Promoting Drug",
    abstract: "Melatonin dose and timing for sleep onset insomnia were reviewed across randomized trials. Lower doses taken earlier improved sleep onset latency." },
  { title: "Efficacy of melatonin for sleep disturbance in primary insomnia",
    abstract: "Melatonin improved sleep onset and sleep quality in adults with primary insomnia in a randomized double blind trial." },
];

await test("dosage shape: a thread dependent fragment is judged against the resolved search", () => {
  assert.equal(typeof S.effectiveJudgingQuery, "function", "judging query rule missing");
  const judged = S.effectiveJudgingQuery({
    query: "how much should someone take then",
    searchQuery: "melatonin dosage for sleep onset insomnia",
    isFollowupMode: false,
    threadDependent: true,
  });
  assert.equal(judged, "melatonin dosage for sleep onset insomnia");
  const kept = S.programmaticValidationPasses(judged, dosePapers.map((p) => ({ ...p })), null);
  assert.equal(kept.length, 2, "resolved judging query still empties the dose shelf");
  const fragmentKept = S.programmaticValidationPasses(
    "how much should someone take then", dosePapers.map((p) => ({ ...p })), null);
  assert.equal(fragmentKept.length, 0, "specimen no longer reproduces the fragment emptying");
});

await test("judging query rule leaves fresh and follow up shapes as they were", () => {
  assert.equal(S.effectiveJudgingQuery({
    query: "why is the sky blue during the day",
    searchQuery: "why is the sky blue during the day",
    isFollowupMode: false, threadDependent: false,
  }), "why is the sky blue during the day");
  assert.equal(S.effectiveJudgingQuery({
    query: "what about in kids",
    searchQuery: "melatonin children sleep onset",
    isFollowupMode: true, threadDependent: true,
  }), "melatonin children sleep onset");
  assert.equal(S.effectiveJudgingQuery({
    query: "does creatine help strength",
    searchQuery: "creatine supplementation resistance training strength",
    isFollowupMode: false, threadDependent: false,
  }), "does creatine help strength",
  "a fresh question with a richer resolved form lost the user words as its standard");
});

await test("handler wires the judging query into passes, gate, and validator", () => {
  assert.match(src, /const judgingQuery = effectiveJudgingQuery\(/,
    "handler never derives the judging query");
  assert.match(src, /programmaticValidationPasses\(judgingQuery,/,
    "programmatic passes still judge the raw fragment");
  assert.match(src, /conceptGateContext\(papers, judgingQuery,/,
    "citation gate still judges the raw fragment");
  assert.match(src, /llmValidatePapers\(judgingQuery,/,
    "validator still judges the raw fragment");
});

await test("soda shape: the plain language rung arms the cascade yield on zero citable", () => {
  const plainAt = src.indexOf("PLAIN LANGUAGE SECOND RUNG");
  assert.ok(plainAt > 0, "plain rung block missing");
  const block = src.slice(plainAt, plainAt + 3200);
  assert.match(block, /beginCascadeYield\(/,
    "plain rung never arms the yield every earlier fallback arms on a starved shelf");
  assert.match(block, /endCascadeYield\(/,
    "plain rung yield is never closed after the round");
  assert.match(block, /yieldArmed/,
    "plain rung diag does not record whether the yield armed");
});

await test("rescue diagnostics name what fired, what stood down, and why", () => {
  assert.equal(typeof S.buildRescueDiagnostics, "function", "diagnostics builder missing");
  const soda = S.buildRescueDiagnostics({
    query: "why does soda fizz when you open the bottle",
    searchQuery: "why does soda fizz when you open the bottle",
    threadDependent: false,
    isFollowupMode: false,
    diag: {
      budgetTrims: ["concept-expanded-fallback", "plain-language-rescue"],
      plainLanguageRescue: { query: "soda fizz open bottle", skipped: "no subrequest room" },
      cascadeYield: null,
      bridgeQuery: null,
    },
    funnelStages: [
      { stage: "shelf", count: 9 },
      { stage: "programmaticPasses", count: 1 },
      { stage: "citationGate", count: 0, note: "citableBefore=0 gateAudit=built" },
      { stage: "evidenceSlice", count: 0 },
      { stage: "shipped", count: 0 },
    ],
    stageHealth: [
      { name: "synthesis", ok: false, skipReason: "no citable evidence", legs: 0 },
    ],
    synthesisMode: "none",
    responseKind: "no-results",
  });
  assert.equal(soda.bridgeTopic, "soda fizz");
  assert.equal(soda.plainWhy, true);
  assert.deepEqual(soda.constraints, []);
  assert.ok(soda.plainWhyDroppedConstraints.length >= 1,
    "literal drop outcome is not recorded");
  assert.equal(soda.plainRescue.skipped, "no subrequest room");
  assert.ok(soda.budgetTrims.includes("plain-language-rescue"));
  assert.equal(soda.gate.shelf, 9);
  assert.equal(soda.gate.afterPasses, 1);
  assert.equal(soda.gate.citable, 0);
  assert.equal(soda.synthesis.skipReason, "no citable evidence");
  assert.equal(soda.clientRetry, "accept-no-evidence",
    "diagnostics do not say the client accepts a no results payload as final");
});

await test("rescue diagnostics carry the pinned reason, dodge verdict, and final flip", () => {
  const legs = S.buildRescueDiagnostics({
    query: "why do my legs shake after a hard workout",
    searchQuery: "why do my legs shake after a hard workout",
    diag: { budgetTrims: ["concept-expanded-fallback"] },
    funnelStages: [
      { stage: "shelf", count: 7 },
      { stage: "programmaticPasses", count: 4 },
      { stage: "citationGate", count: 3 },
      { stage: "evidenceSlice", count: 3 },
    ],
    stageHealth: [{
      name: "synthesis", ok: false, skipReason: "answer had no citations",
      legs: 29, retryLegs: 22, budgetSkippedLegs: 21, parkedLegs: 1,
      citationDiag: {
        draftHadMarkers: false, markersAfterStrips: 0,
        retrySite1: "fired-failed", retrySite2: "already-attempted",
        pinnedRetry: "fired-failed",
        pinnedReason: "candidate did not cite two pinned papers that bind",
        msLeftAtFlip: 10021,
      },
    }, { name: "fact-check", ok: null, skipReason: "ran-no-countable" }],
    dodgeDiag: { applies: true, facetPapers: 3, taughtFacets: 0, admissionFirst: true, dodges: true, retryFired: false },
    finalFlipReason: null,
    minSupport: { citedBefore: 1, retried: false, reason: "budget", target: 2 },
    synthesisMode: "extractive",
    responseKind: "research",
  });
  assert.equal(legs.synthesis.pinnedRetry, "fired-failed");
  assert.match(legs.synthesis.pinnedReason, /two pinned papers/);
  assert.equal(legs.synthesis.budgetSkippedLegs, 21);
  assert.equal(legs.dodge.dodges, true);
  assert.equal(legs.minSupport.reason, "budget");
  assert.equal(legs.clientRetry, "retry-assembled");
});

await test("rescue diagnostics stay counts and verdicts, never error text", () => {
  const out = S.buildRescueDiagnostics({
    query: "why do onions make you cry when you cut them",
    searchQuery: "why do onions make you cry when you cut them",
    diag: {
      budgetTrims: ["concept-expanded-fallback", "x".repeat(500)],
      plainLanguageRescue: { query: "onions cry cut them", count: 4, citableAfter: 2, error: "HTTP 429 secret body" },
    },
    stageHealth: [{ name: "synthesis", ok: true, legs: 7,
      failedLegs: [{ model: "m", error: "HTTP 429 secret body" }] }],
    synthesisMode: "ai",
    responseKind: "research",
  });
  const text = JSON.stringify(out);
  assert.ok(!text.includes("secret body"), "provider error text rode into diagnostics");
  // Wave three Lane D: onion gained the bridge topic it
  // was missing, plainWhy reads true, and the glued
  // literal constraints drop with the drop on record.
  assert.equal(out.bridgeTopic, "onion cry", "onion bridge topic missing from diagnostics");
  assert.equal(out.plainWhy, true, "onion no longer reads as a plain why question");
  assert.equal(out.constraints.length, 0, "onion glued constraints still stand");
  assert.ok(out.plainWhyDroppedConstraints.length >= 1, "onion constraint drop vanished from the record");
  assert.equal(out.clientRetry, "accept-written");
  for (const trim of out.budgetTrims) assert.ok(trim.length <= 80, "unbounded trim string shipped");
});

await test("response ships the rescue field and the flip sites record their reasons", () => {
  assert.match(src, /_rescue: buildRescueDiagnostics\(/,
    "final response never ships rescue diagnostics");
  assert.match(src, /citationDiag\.pinnedReason = pinnedResult\.reason/,
    "pinned retry reason is still discarded by its caller");
  assert.match(src, /finalFlipReason = "the claim check removed the answer's only cited claim"/,
    "final cited floor flip records no reason a probe can read");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

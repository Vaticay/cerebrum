/**
 * Lane D, next wave Dec 22 2026. Single source answers.
 *
 * Night batch probesD, ten plain questions on production
 * e0b9636, bridges for five shapes shipped since in 8bc2eae.
 * Funnel death, instrumented from the payloads: cited depth
 * dies at three different places and only one of them is the
 * citation gate. q02 shelf 6 to constraint 1 and q03 shelf 8
 * to gate 1 are thin shelves, no second on point paper exists
 * to cite. q07 gate kept 3 including the exercise related
 * transient abdominal pain paper, synthesis cited 1 wrong
 * paper, and the minimum support retry stood down as
 * degraded because validation, not retrieval or synthesis,
 * had failed. q09 gate kept 18, slice 12, synthesis cited 2,
 * and the retry only ever fired at exactly 1 cited, below
 * the prompt floor of 3. q06 and q09 shipped an empty short
 * answer heading after citation stripping emptied the
 * section. q10 closed by blaming provider availability while
 * its stage record says the cited set did not engage the
 * subject and the answer was rebuilt.
 *
 * Pins: the depth retry plan (fire below the floor of 3 when
 * the pool holds the papers, validation failure alone does
 * not block, budget and time and retrieval failure do, a
 * one paper pool never fires), empty headed sections drop
 * at assembly, and the weak evidence closing names the
 * recorded reason for a subject rebuild and a claim check
 * degrade instead of blaming providers.
 * Run with: node tests/citation-depth-next-dec22.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const okHealth = [{ name: "retrieval", ok: true }, { name: "validation", ok: true }];
const plan = (over = {}) => S.citationDepthRetryPlan({
  citedBefore: 1, evidenceCount: 3, stageHealth: okHealth,
  ledgerRemaining: 20, msLeft: 20000, ...over,
});

await test("q07 shape: cited 1 of 3, validation failed, retry fires to floor 3", () => {
  const p = plan({ stageHealth: [{ name: "retrieval", ok: true }, { name: "validation", ok: false }] });
  assert.equal(p.fire, true, JSON.stringify(p));
  assert.equal(p.target, 3);
  assert.equal(p.acceptMin, 2);
});

await test("q09 shape: cited 2 of 12, retry fires to floor 3", () => {
  const p = plan({ citedBefore: 2, evidenceCount: 12 });
  assert.equal(p.fire, true, JSON.stringify(p));
  assert.equal(p.target, 3);
  assert.equal(p.acceptMin, 3);
});

await test("cited 3 of 12 already meets the floor, no retry", () => {
  const p = plan({ citedBefore: 3, evidenceCount: 12 });
  assert.equal(p.fire, false);
  assert.equal(p.reason, "already-depth");
});

await test("q02 shape: cited 1 of 1, thin pool cannot retry into a second source", () => {
  const p = plan({ citedBefore: 1, evidenceCount: 1 });
  assert.equal(p.fire, false);
  assert.equal(p.reason, "pool-thin");
  assert.equal(p.target, 1);
});

await test("cited 2 of 2 meets its pool floor, no retry", () => {
  const p = plan({ citedBefore: 2, evidenceCount: 2 });
  assert.equal(p.fire, false);
  assert.equal(p.target, 2);
});

await test("budget at the checker reserve blocks the retry and says so", () => {
  // Wave three Lane C: the tail reserve no longer blocks, the
  // race is capped at the legs above the checker seats. Only
  // a ledger with no leg above those seats stands down.
  const atTail = plan({ ledgerRemaining: S.SUBREQUEST_TAIL_RESERVE });
  assert.equal(atTail.fire, true, JSON.stringify(atTail));
  assert.equal(atTail.legCap, 1, "wave four: the final floor repair leg stands behind the checker");
  const p = plan({ ledgerRemaining: S.FACT_CHECK_SUBREQUEST_RESERVE + 1 });
  assert.equal(p.fire, false);
  assert.equal(p.reason, "budget");
});

await test("no time in the close window blocks the retry and says so", () => {
  // Wave three Lane C: msLeft prices the request clock, so a
  // close that leaves the checker window standing fires, and
  // only a request too spent for that close stands down.
  const roomy = plan({ msLeft: 11000 });
  assert.equal(roomy.fire, true, JSON.stringify(roomy));
  const p = plan({ msLeft: 7000 });
  assert.equal(p.fire, false);
  assert.equal(p.reason, "no-time");
});

await test("retrieval failure still blocks the retry as degraded", () => {
  const p = plan({ stageHealth: [{ name: "retrieval", ok: false }, { name: "validation", ok: true }] });
  assert.equal(p.fire, false);
  assert.equal(p.reason, "degraded");
});

await test("q06 shape: empty short answer heading drops, body stands", () => {
  const answer = "## The short answer\n\n## What the research shows\n\nEating customs are described [1].\n\n## How solid is this?\n\nLow confidence.";
  const out = S.dropEmptyAnswerSections(answer);
  assert.doesNotMatch(out, /The short answer/);
  assert.match(out, /What the research shows/);
  assert.match(out, /Eating customs are described \[1\]\./);
  assert.match(out, /How solid is this/);
});

await test("empty section at the end drops and nonempty sections keep their text", () => {
  const answer = "## The short answer\n\nIce traps air bubbles as it freezes [1].\n\n## What would change this (hypothetical)\n";
  const out = S.dropEmptyAnswerSections(answer);
  assert.match(out, /Ice traps air bubbles/);
  assert.doesNotMatch(out, /What would change this/);
});

await test("an answer of only empty headings stands unchanged, never emptied", () => {
  const answer = "## The short answer\n\n## What the research shows\n";
  assert.equal(S.dropEmptyAnswerSections(answer), answer);
});

const tangential = {
  title: "Tsetse fly gut symbiont population dynamics",
  journal: "J Insect Sci",
  year: "2020",
  abstract: "We found that tsetse fly gut symbiont density increased 3-fold after blood meals. Results showed significant variation across 41 sampled flies.",
  relevance: 38,
};

await test("q10 shape: subject rebuild closing names the rebuild, not providers", () => {
  const md = S.buildExtractiveSynthesis([tangential], [], {
    query: "does sleep deprivation impair memory",
    aiGateReason: "subject-rebuild",
  });
  assert.ok(md, "expected an answer");
  assert.doesNotMatch(md, /providers were temporarily unavailable/);
  assert.match(md, /did not engage/);
});

await test("claim check degrade closing names the check, not providers", () => {
  const md = S.buildExtractiveSynthesis([tangential], [], {
    query: "does sleep deprivation impair memory",
    aiGateReason: "claim-check-degrade",
  });
  assert.ok(md, "expected an answer");
  assert.doesNotMatch(md, /providers were temporarily unavailable/);
  assert.match(md, /claim check/);
});

await test("provider failure closing labels the assembled copy, no outage excuse", () => {
  const md = S.buildExtractiveSynthesis([tangential], [], {
    query: "does sleep deprivation impair memory",
    aiGateReason: null,
  });
  assert.ok(md, "expected an answer");
  assert.match(md, /assembled directly from the papers/);
  assert.doesNotMatch(md, /temporarily unavailable/);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Answer synthesis repair pins (2026-12-22, Lane A).
 *
 * Live before probes on production 1a7c361, plain everyday questions:
 *   houseplants clean air: extractive, synthesis skipReason
 *     "subrequest budget exhausted", 34 legs budget skipped, ledger
 *     used 50 of 50 before any synthesis leg fired. The concept
 *     expanded fallback fired 6 queries across 3 engines (18 fetches)
 *     under the cascade yield, which had no ceiling at all.
 *   stomach growl: synthesisMode none, structured query ANDed the
 *     phrase "have not eaten" and its alternates as a required rung.
 *   crack knuckles: synthesisMode none, structured query ANDed
 *     (lot OR lots) as a required rung.
 *
 * Pins:
 *   1. The cascade yield is bounded. It may pass the retrieval
 *      ceiling, but never spend the shares that fund authorization,
 *      the synthesis race, the post retrieval block, and the tail.
 *      A yield round that would cross that line is refused at the
 *      grant point, and synthesis still has its race funded after.
 *   2. Validation, an advisory stage, cannot spend into the
 *      authorization plus synthesis plus tail shares either.
 *   3. A negation anywhere in an expansion phrase, not only at its
 *      lead, keeps the phrase out of required AND rungs and out of
 *      validated expansion groups.
 *   4. Quantity and evaluative everyday words (lot, lots, bad) are
 *      closed class for the gate and the anchor race: they never
 *      hold a required rung or a central term slot.
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

// 1. Bounded cascade yield.
test("cascade yield stops before the synthesis shares", () => {
  const ledger = S.createSubrequestLedger(50);
  // Handler overhead plus the primary rung, up to the retrieval ceiling.
  for (let i = 0; i < S.SUBREQUEST_RETRIEVAL_ALLOWANCE; i++) ledger.spendBinding("pre", 1);
  ledger.beginRetrievalPhase();
  ledger.setRetrievalYield(true);
  let granted = 0;
  for (let i = 0; i < 18; i++) {
    try { ledger.spend(); granted++; } catch { /* refused grant */ }
  }
  ledger.setRetrievalYield(false);
  ledger.endRetrievalPhase();
  const mustRemain = S.SUBREQUEST_POST_RETRIEVAL_COST
    + S.SUBREQUEST_AUTHORIZE_COST
    + S.SUBREQUEST_SYNTHESIS_RACE_COST
    + S.SUBREQUEST_TAIL_RESERVE;
  assert.ok(granted > 0, "yield still funds a rescue round past the retrieval ceiling");
  assert.ok(ledger.remaining() >= mustRemain,
    `yield left ${ledger.remaining()} of 50, synthesis shares need ${mustRemain}`);
  assert.equal(ledger.used(), 50 - mustRemain,
    "yield grants stop exactly at the bounded ceiling");
});

test("yield ceiling export derives from the named shares", () => {
  assert.equal(S.SUBREQUEST_YIELD_ALLOWANCE,
    S.SUBREQUEST_RETRIEVAL_ALLOWANCE + S.SUBREQUEST_VALIDATION_ALLOWANCE);
});

// 2. Validation cannot eat the synthesis shares.
test("validation phase stops before authorization and synthesis shares", () => {
  const ledger = S.createSubrequestLedger(50);
  const mustRemain = S.SUBREQUEST_AUTHORIZE_COST
    + S.SUBREQUEST_SYNTHESIS_RACE_COST
    + S.SUBREQUEST_TAIL_RESERVE;
  for (let i = 0; i < 50 - mustRemain - 2; i++) ledger.spendBinding("pre", 1);
  ledger.beginValidationPhase();
  let granted = 0;
  for (let i = 0; i < S.SUBREQUEST_VALIDATION_ALLOWANCE; i++) {
    try { ledger.spend(); granted++; } catch { /* refused grant */ }
  }
  ledger.endValidationPhase();
  assert.equal(granted, 2, "only the headroom above the synthesis shares is granted");
  assert.ok(ledger.remaining() >= mustRemain,
    `validation left ${ledger.remaining()}, synthesis shares need ${mustRemain}`);
});

// 3. Internal negation.
test("negation inside a phrase is still an absence", () => {
  assert.equal(S.hasNegationLead("have not eaten"), true);
  assert.equal(S.hasNegationLead("stomach growl"), false);
  assert.equal(S.hasNegationLead("nitrogen fixation"), false);
  assert.equal(S.hasNegationLead("noncoding rna"), false);
});

test("validated expansion groups drop internal negation phrases", () => {
  const groups = S.validateExpansionGroups([
    { term: "stomach growl", alternates: ["borborygmus", "abdominal rumbling"] },
    { term: "have not eaten", alternates: ["have not eaten food", "fasting"] },
  ], "why does my stomach growl when I have not eaten for a while");
  const terms = (groups || []).map((g) => g.term);
  assert.ok(!terms.includes("have not eaten"), `groups kept ${JSON.stringify(terms)}`);
});

test("structured query never ANDs an internal negation phrase", () => {
  const dyn = new Map([
    ["stomach growl", new Set(["borborygmus", "abdominal rumbling"])],
    ["have not eaten", new Set(["have not eaten food", "fasting"])],
  ]);
  const q = S.buildStructuredQuery(
    "why does my stomach growl when I have not eaten for a while", dyn);
  assert.ok(!/have not eaten/.test(q), `structured query kept the absence rung: ${q}`);
  assert.ok(/borborygmus/.test(q), `structured query lost the topic rung: ${q}`);
});

// 4. Quantity and evaluative words hold no rung.
test("lot, lots and bad are gate function words", () => {
  for (const w of ["lot", "lots", "bad"]) {
    assert.equal(S.isGateFunctionWord(w), true, `${w} is not closed class`);
  }
  const central = S.centralContentTerms("is it bad for you to crack your knuckles a lot");
  assert.ok(!central.includes("lot") && !central.includes("bad"),
    `central terms kept junk: ${JSON.stringify(central)}`);
  assert.ok(central.includes("knuckles"), `central terms lost the subject: ${JSON.stringify(central)}`);
});

test("structured query never ANDs lot or lots", () => {
  const dyn = new Map([
    ["lot", new Set(["lots"])],
    ["knuckles", new Set(["knuckl"])],
  ]);
  const q = S.buildStructuredQuery("is it bad for you to crack your knuckles a lot", dyn);
  assert.ok(!/\blots?\b/.test(q), `structured query kept the quantity rung: ${q}`);
  assert.ok(/knuckles/.test(q), `structured query lost the subject rung: ${q}`);
});

console.log(`\nanswer-synthesis-dec22: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Derivation surface, The Broken Line (2026-11-24).
 *
 * Drives the surface fixture (src/derive/deriveFixture.js) through
 * the real step checker (functions/lib/stepcheck.mjs), the same
 * module the surface component calls in the page, and asserts the
 * states the surface renders from:
 *
 *   A. The planted problem: the break lands on the planted step
 *      (position 3), the slip is named as a sign flip, exactly one
 *      step flags, and the steps on both sides of the break hold,
 *      including the final line that follows from the broken line.
 *   B. The clean problem: no step flags.
 *   C. The claim cases: the contradicted claim comes back broken
 *      (the state the surface renders as a broken rule at the
 *      claim), with the contradicting sentence attached; the
 *      mentioning only claim comes back cannot check.
 *   D. A line outside the slice (a power) comes back cannot check,
 *      which the surface renders as a thinned, dashed rule, never
 *      as a break.
 *   E. Dispute: disputing the planted step returns it marked
 *      disputed with both readings in its history.
 *   F. No dash characters in any string the surface would show
 *      from these results, margin sentences included.
 *   G. Round two geometry: the offset the line steps out of true
 *      grows with the severity of the fault (sign flip smallest,
 *      then an arithmetic slip, a one sided change, a dropped
 *      term, and a contradicted claim furthest), and is zero for
 *      anything that holds.
 *   H. Round two memory: a step that was broken and is then fixed
 *      leaves a scar on the line, and the scar persists through
 *      later clean work.
 *   I. The mended example: steps above hold, step 4 breaks with a
 *      dropped term, and the line after it holds again.
 *   J. Round two voice: the margin sentence names the specific
 *      fault, in the exact words the surface renders.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { createStep, applyResult, checkSequence, checkClaimStep, disputeStep } = await import(
  join(root, "functions/lib/stepcheck.mjs")
);
const { plantedProblem, cleanProblem, mendedProblem, claimCases } = await import(join(root, "src/derive/deriveFixture.js"));
const { offsetForResult, faultSentence, nextScars, unverifiedAfterBreak } = await import(join(root, "src/derive/brokenLine.mjs"));

/* The claim test bank (panel wave, 2026-11-29). The citing
 * sentence sets the claim cases are checked against live here,
 * in the test, because a test bank is where canned evidence
 * belongs. The shipped fixture module carries none: in the
 * product, citing sentences come only from the statements
 * store through the stepcheck endpoint. */
const evidenceBank = {
  "sugar-raises": {
    status: "settled",
    counts: { supporting: 0, contradicting: 2, mentioning: 1 },
    items: [
      {
        sentence:
          "The meta analysis found no evidence that sugar affects the behavior or cognition of children, including activity levels.",
        stance: "contradicting",
        citing: { title: "A review of the sugar evidence", year: 2001, doi: "10.1000/fixture101" },
      },
      {
        sentence:
          "Across the double blind challenge studies, children given sugar were rated no more active than children given a placebo sweetener.",
        stance: "contradicting",
        citing: { title: "Diet and childhood activity reconsidered", year: 2008, doi: "10.1000/fixture102" },
      },
      {
        sentence: "Wolraich and colleagues reviewed sixteen placebo controlled studies of sugar and behavior.",
        stance: "mentioning",
        citing: { title: "Sucrose and behavior: a citation history", year: 2012, doi: "10.1000/fixture103" },
      },
    ],
  },
  "sugar-mention": {
    status: "settled",
    counts: { supporting: 0, contradicting: 0, mentioning: 2 },
    items: [
      {
        sentence: "Wolraich and colleagues reviewed sixteen placebo controlled studies of sugar and behavior.",
        stance: "mentioning",
        citing: { title: "Sucrose and behavior: a citation history", year: 2012, doi: "10.1000/fixture103" },
      },
      {
        sentence: "The 1995 meta analysis of sugar and behavior remains widely cited in nutrition teaching.",
        stance: "mentioning",
        citing: { title: "Teaching evidence appraisal with classic trials", year: 2019, doi: "10.1000/fixture104" },
      },
    ],
  },
};

const failures = [];
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push({ name, error: e }); console.log("FAIL " + name + "\n     " + String(e && e.message || e)); }
}

const shownStrings = [];
function collect(result) {
  if (!result) return;
  for (const key of ["reason", "rule"]) if (result[key]) shownStrings.push(String(result[key]));
  if (result.tutorCard) {
    shownStrings.push(result.tutorCard.question, result.tutorCard.why, result.tutorCard.nextMove);
  }
  if (result.state === "broken") shownStrings.push(faultSentence(result));
}

const toInputs = (problem) =>
  problem.steps.map((s, i) => createStep({ ...s, position: i + 1 }));

await test("planted problem breaks at the planted step, position 3", async () => {
  const out = checkSequence(toInputs(plantedProblem));
  out.results.forEach(collect);
  assert.equal(out.firstBrokenPosition, 3);
  const broken = out.results.filter((r) => r.state === "broken");
  assert.equal(broken.length, 1, "exactly one step may flag");
  assert.equal(out.results[2].state, "broken");
  assert.equal(out.results[2].errorKind, "sign flip");
  assert.ok(out.results[2].tutorCard, "the broken step carries a tutor card");
  assert.deepEqual(Object.keys(out.results[2].tutorCard), ["question", "why", "nextMove", "dispute"]);
});

await test("steps around the planted break hold, including the line after it", async () => {
  const out = checkSequence(toInputs(plantedProblem));
  assert.equal(out.results[0].state, "supported");
  assert.equal(out.results[0].rule, "starting line taken as given");
  assert.equal(out.results[1].state, "supported");
  assert.equal(out.results[3].state, "supported", "the final line follows from the broken line, so it holds");
});

await test("clean problem flags nothing", async () => {
  const out = checkSequence(toInputs(cleanProblem));
  out.results.forEach(collect);
  assert.equal(out.firstBrokenPosition, null);
  assert.ok(out.results.every((r) => r.state === "supported"));
});

await test("contradicted claim returns broken with the contradicting sentence attached", async () => {
  const c = claimCases.find((x) => x.id === "sugar-raises");
  const result = checkClaimStep(createStep({ ...c.step, position: 1 }), evidenceBank[c.id]);
  collect(result);
  assert.equal(result.state, "broken");
  assert.equal(result.counts.contradicting, 2);
  assert.equal(result.counts.supporting, 0);
  assert.ok(result.citingContext && result.citingContext.sentence, "the contradicting sentence is attached");
  assert.ok(result.tutorCard, "the broken claim carries a tutor card");
});

await test("mentioning only claim returns cannot check", async () => {
  const c = claimCases.find((x) => x.id === "sugar-mention");
  const result = checkClaimStep(createStep({ ...c.step, position: 1 }), evidenceBank[c.id]);
  collect(result);
  assert.equal(result.state, "cannot check");
});

await test("a line with a power returns cannot check, not a break", async () => {
  const out = checkSequence([
    createStep({ kind: "algebra line", statement: "x + 3 = 10", justification: "starting line", position: 1 }),
    createStep({ kind: "algebra line", statement: "x^2 + 3 = 10", justification: "squaring the variable", position: 2 }),
  ]);
  out.results.forEach(collect);
  assert.equal(out.results[1].state, "cannot check");
  assert.equal(out.firstBrokenPosition, null);
});

await test("disputing the planted step keeps both readings on record", async () => {
  const inputs = toInputs(plantedProblem);
  const out = checkSequence(inputs);
  const checked = applyResult(inputs[2], out.results[2]);
  const disputed = disputeStep(checked, "Marked correct at the surface.");
  assert.equal(disputed.state, "disputed");
  const actions = disputed.history.map((h) => h.action);
  assert.ok(actions.includes("check") && actions.includes("dispute"), "history holds the check and the dispute");
  const disputeEntry = disputed.history.find((h) => h.action === "dispute");
  assert.equal(disputeEntry.previousState, "broken");
});

await test("no dash characters in any string the surface would show", async () => {
  assert.ok(shownStrings.length > 15, "expected a real sample of shown strings, got " + shownStrings.length);
  for (const s of shownStrings) {
    assert.ok(!/[-‐-―−]/.test(s), "shown string contains a dash character: " + s);
  }
});

await test("offset grows with the severity of the fault", async () => {
  const signFlip = checkSequence(toInputs(plantedProblem)).results[2];
  assert.equal(offsetForResult(signFlip), 3, "a sign flip nudges the line least");

  const slip = checkSequence([
    createStep({ kind: "algebra line", statement: "x + 3 = 10", justification: "starting line", position: 1 }),
    createStep({ kind: "algebra line", statement: "x + 4 = 10", justification: "add one to the constant", position: 2 }),
  ]).results[1];
  assert.equal(slip.errorKind, "arithmetic slip");
  assert.equal(offsetForResult(slip), 5);

  const oneSide = checkSequence([
    createStep({ kind: "algebra line", statement: "x + 3 = 10", justification: "starting line", position: 1 }),
    createStep({ kind: "algebra line", statement: "2x + 6 = 10", justification: "double the left side", position: 2 }),
  ]).results[1];
  assert.equal(oneSide.errorKind, "one side only");
  assert.equal(offsetForResult(oneSide), 7);

  const dropped = checkSequence(toInputs(mendedProblem)).results[3];
  assert.equal(dropped.errorKind, "term dropped");
  assert.equal(offsetForResult(dropped), 9);

  const c = claimCases.find((x) => x.id === "sugar-raises");
  const claimResult = checkClaimStep(createStep({ ...c.step, position: 1 }), evidenceBank[c.id]);
  assert.equal(offsetForResult(claimResult), 12, "a contradicted claim throws the line furthest");

  const held = checkSequence(toInputs(cleanProblem)).results[1];
  assert.equal(offsetForResult(held), 0, "a step that holds does not move the line");
  assert.ok(3 < 5 && 5 < 7 && 7 < 9 && 9 < 12, "the ladder is strictly ordered");
});

await test("a mended step leaves a scar and the scar persists", async () => {
  const before = checkSequence(toInputs(plantedProblem));
  const brokenIdx = before.results.map((r, i) => (r.state === "broken" ? i : -1)).filter((i) => i >= 0);
  assert.deepEqual(brokenIdx, [2]);

  const fixed = plantedProblem.steps.map((s, i) => (i === 2 ? { ...s, statement: "4x = 26 - 6" } : s));
  const after = checkSequence(fixed.map((s, i) => createStep({ ...s, position: i + 1 })));
  assert.equal(after.results[2].state, "supported", "the fixed line now follows from the one above");
  assert.equal(
    after.results[3].state,
    "broken",
    "the last line was built on the slip, so the mend exposes it: it followed the broken line, not the fixed one"
  );

  const scars = nextScars([], brokenIdx, after.results);
  assert.deepEqual(scars, [2], "the mended transition joins the record");

  const later = checkSequence(toInputs(cleanProblem));
  assert.deepEqual(nextScars(scars, [], later.results), [2], "later clean work does not erase a scar");
  assert.deepEqual(nextScars(scars, [3], after.results), [2], "a transition still broken earns no scar");
});

await test("the mended example breaks at step 4 with a dropped term", async () => {
  const out = checkSequence(toInputs(mendedProblem));
  out.results.forEach(collect);
  assert.equal(out.firstBrokenPosition, 4);
  assert.equal(out.results[3].errorKind, "term dropped");
  assert.equal(out.results[0].state, "supported");
  assert.equal(out.results[1].state, "supported", "the scarred transition holds now: it was mended before this sitting");
  assert.equal(out.results[2].state, "supported");
  assert.equal(out.results[4].state, "supported", "the final line follows from the broken line, so it holds");
});

await test("margin sentences name the fault in the exact words the surface renders", async () => {
  const signFlip = checkSequence(toInputs(plantedProblem)).results[2];
  assert.equal(faultSentence(signFlip), "The constant 6 crossed the equals sign and kept its sign.");

  const dropped = checkSequence(toInputs(mendedProblem)).results[3];
  /* PIN UPDATED 2026-11-29 (checker words wave): the margin
     sentences were rewritten in plain words, steps for lines and
     citing papers for citing sentences. Intent intact: the
     sentence names the specific fault in the exact words the
     surface renders. */
  assert.equal(faultSentence(dropped), "The constant negative 10 is missing from this step.");

  const c = claimCases.find((x) => x.id === "sugar-raises");
  const claimResult = checkClaimStep(createStep({ ...c.step, position: 1 }), evidenceBank[c.id]);
  collect(claimResult);
  assert.equal(faultSentence(claimResult), "The citing papers go against this paper. That count does not compare the words of your claim with the paper.");

  const held = checkSequence(toInputs(cleanProblem)).results[1];
  assert.equal(faultSentence(held), "", "a step that holds gets no sentence");
});

await test("lines under a break read unverified, whatever their local check says", async () => {
  const out = checkSequence(toInputs(plantedProblem));
  const shown = unverifiedAfterBreak(out.results);
  assert.equal(shown[0].state, "supported");
  assert.equal(shown[1].state, "supported");
  assert.equal(shown[2].state, "broken", "the break itself keeps the checker's verdict");
  assert.equal(shown[3].state, "cannot check", "the line under the break is not presented as verified");
  assert.ok(/Step 3/.test(shown[3].reason) && /unverified/.test(shown[3].reason),
    "the reason names the break and the unverified state");
  const clean = unverifiedAfterBreak(checkSequence(toInputs(cleanProblem)).results);
  assert.ok(clean.every((s) => s.state === "supported"), "a clean working passes through untouched");
  const mendedShown = unverifiedAfterBreak(checkSequence(toInputs(mendedProblem)).results);
  assert.equal(mendedShown[4].state, "cannot check", "the line under the dropped term break is unverified too");
});

await test("the shipped fixture carries no canned evidence", async () => {
  for (const c of claimCases) {
    assert.ok(!("evidence" in c), "claim case " + c.id + " still carries an evidence set");
  }
  const src = readFileSync(join(root, "src/derive/deriveFixture.js"), "utf8");
  assert.ok(!src.includes("10.1000"), "fixture DOIs remain in the shipped fixture module");
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

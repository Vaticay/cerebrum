/**
 * Checker words wave tests (2026-11-29).
 *
 * The owner photographed the live checker and ruled the wording
 * itself bad: insider design language ("the rule in the margin
 * breaks at the first line that does not follow", "Read against
 * the sentences that cite its paper", "This working was placed
 * here to show the checker at work") that a first time user
 * cannot act on. This wave rewrote every sentence the checker
 * surface speaks, and the fault and reason sentences under it,
 * to the read aloud test: plain words a stranger understands on
 * one reading, steps for working, no design metaphors explaining
 * the product to its users.
 *
 * The pins here hold:
 *   The new guidance strings stand on the surface, and the
 *   insider strings are gone from it.
 *   The desk and the surface still speak the modes and the
 *   starts in the same words.
 *   Unwritten lines stay silent. An algebra line with nothing
 *   written in it comes back unchecked with no reason, a working
 *   with nothing written shows no verdicts at all, and a written
 *   step is read against the last written step above it, exactly
 *   as it was read before, gap or no gap.
 *
 * Source and unit tests against the real modules: no server, no
 * network. Run with: node tests/checker-words-nov29.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const { createStep, checkSequence } = await import(join(root, "functions/lib/stepcheck.mjs"));

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const surfaceSrc = read("src/derive/DerivationSurface.jsx");
const homeSrc = read("src/derive/DeriveHome.jsx");
const deskSrc = read("src/desk/TutorDesk.jsx");
const benchSrc = read("src/FieldNotesView.jsx");

await test("the algebra purpose line says what to do in plain words", () => {
  assert.ok(surfaceSrc.includes("Type your steps, one per line."),
    "the purpose line does not open with the action");
  assert.ok(surfaceSrc.includes("The first step that goes wrong is marked, and the reason sits right next to it."),
    "the purpose line does not say what the user sees at a break");
});

await test("the claim purpose line says what decides in plain words", () => {
  assert.ok(surfaceSrc.includes("Type a claim and the paper it came from."),
    "the claim purpose does not open with the action");
  assert.ok(surfaceSrc.includes("Other papers have cited that paper since, and what they say about it decides whether the claim holds up."),
    "the claim purpose does not say what decides");
});

await test("the starter note says it is an example and names the wrong step", () => {
  assert.ok(surfaceSrc.includes("This is an example, here so you can see how the checker works."),
    "the starter note does not say it is an example");
  assert.ok(surfaceSrc.includes("Step 3 is wrong on purpose."),
    "the starter note does not name the wrong step");
  assert.ok(surfaceSrc.includes("Change any step and the example becomes your own."),
    "the starter note does not say how it becomes theirs");
});

await test("the chain purpose and note speak plainly", () => {
  assert.ok(surfaceSrc.includes("One claim, and the steps built on it."),
    "the chain purpose kept the old wording");
  assert.ok(surfaceSrc.includes("Every step on it is yours to change, including the claim and its paper."),
    "the chain example note kept the old wording");
});

await test("the insider strings are gone from the surface", () => {
  for (const gone of [
    "rule in the margin",
    "Read against the sentences that cite its paper",
    "This working was placed here",
    "The citing sentences contradict",
    "The two lines are the form",
    "Start a blank working",
    "Start a claim chain",
  ]) {
    assert.ok(!surfaceSrc.includes(gone), "the surface still says: " + gone);
  }
});

await test("the modes and the starts agree between the desk, the surface, and the foot", () => {
  assert.ok(surfaceSrc.includes("Check a claim") && deskSrc.includes("Check a claim"),
    "the claim mode is not named the same on the surface and the desk");
  assert.ok(surfaceSrc.includes("Start blank steps") && homeSrc.includes("Start blank steps"),
    "the blank start is not named the same at the head and the foot");
  assert.ok(surfaceSrc.includes("Start from a claim") && homeSrc.includes("Start from a claim"),
    "the claim start is not named the same at the head and the foot");
});

await test("the Bench due cards speak plainly", () => {
  assert.ok(benchSrc.includes("These steps broke the last time they were checked."),
    "the Bench paragraph kept the old wording");
  assert.ok(benchSrc.includes("Open the steps to fix it"),
    "the Bench outcome button kept the old wording");
  assert.ok(!benchSrc.includes("Open the working"), "the Bench still says Open the working");
});

const alg = (statement, justification = "a reason for the move") =>
  createStep({ kind: "algebra line", statement, justification });

await test("a blank working shows no verdicts at all", () => {
  const out = checkSequence([alg(""), alg("")]);
  assert.equal(out.results.length, 2);
  for (const r of out.results) {
    assert.equal(r.state, "unchecked", "an unwritten line was judged: " + r.state);
    assert.equal(r.reason, "", "an unwritten line carries a reason: " + r.reason);
  }
  assert.equal(out.firstBrokenPosition, null);
});

await test("whitespace alone is unwritten and stays silent", () => {
  const out = checkSequence([alg("   ")]);
  assert.equal(out.results[0].state, "unchecked");
  assert.equal(out.results[0].reason, "");
});

await test("a written step after an empty one reads as the starting step", () => {
  const out = checkSequence([
    alg(""),
    alg("4x + 6 = 26", "Two of each side make the perimeter of 26."),
    alg("4x = 26 + 6", "Move the constant 6 across the equals sign."),
  ]);
  assert.equal(out.results[0].state, "unchecked", "the empty line spoke");
  assert.equal(out.results[1].state, "supported", "the first written step was not taken as the start");
  assert.ok(out.results[1].reason.includes("first step"), "the first written step does not read as the start");
  assert.equal(out.results[2].state, "broken", "the step after the start lost its reading");
  assert.equal(out.results[2].errorKind, "sign flip");
  assert.equal(out.firstBrokenPosition, 3);
});

await test("an empty line in the middle does not poison the step under it", () => {
  const out = checkSequence([
    alg("4x + 6 = 26", "Two of each side make the perimeter of 26."),
    alg(""),
    alg("4x = 26 - 6", "Move the constant 6 across the equals sign."),
  ]);
  assert.equal(out.results[1].state, "unchecked", "the empty line spoke");
  assert.equal(out.results[2].state, "supported",
    "the written step was not read against the last written step above it: " + out.results[2].reason);
});

await test("a trailing empty step stays silent under a break", () => {
  const out = checkSequence([
    alg("4x + 6 = 26", "Two of each side make the perimeter of 26."),
    alg("4x + 6 = 26", "Same again."),
    alg("4x = 26 + 6", "Move the constant 6 across the equals sign."),
    alg(""),
  ]);
  assert.equal(out.firstBrokenPosition, 3, "the written reading moved");
  assert.equal(out.results[3].state, "unchecked", "the trailing empty step spoke");
  assert.equal(out.results[3].reason, "");
});

console.log(`\nchecker-words-nov29: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

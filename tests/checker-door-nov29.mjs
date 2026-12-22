/**
 * Checker door wave tests (2026-11-29).
 *
 * Covers the gap this wave closed. The owner, phone in hand on
 * the live site, reported that the step checker had no icon and
 * no clear way to use it. Both halves were proven against the
 * shipped build before the fix: the sidebar's Work group named
 * the Step checker row with the icon name "scale", a case the
 * Icon family in src/designSystem.jsx never had, so the row
 * rendered an empty slot at every width while every sibling
 * destination carried a glyph; the palette's step checker
 * command and the desk's New work choices carried no mark
 * either; and the checker surface never named itself, opened on
 * a problem title, hid its starts at the foot of the page, and
 * showed a blank working as two empty borderless lines with
 * nothing saying what goes in them.
 *
 * The pins here hold the repair and its general form: the glyph
 * exists in the family, every door names it, every icon name
 * the sidebar names exists in the family (the class of bug, not
 * just this instance), the surface names itself at the head of
 * both workings, the starter offers its starts at the head in
 * the foot's own words, a blank working's first line says what
 * goes in it, and the claim form says its lines are the
 * reader's to write over.
 *
 * Source and unit tests against the real modules: no server, no
 * network. Run with: node tests/checker-door-nov29.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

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

const designSrc = read("src/designSystem.jsx");
const appSrc = read("src/CerebrumApp.jsx");
const deskSrc = read("src/desk/TutorDesk.jsx");
const surfaceSrc = read("src/derive/DerivationSurface.jsx");
const homeSrc = read("src/derive/DeriveHome.jsx");

/* The icon names the Icon family actually draws, read out of
 * its switch so the coverage pin below tracks the family as it
 * grows instead of a copied list. */
function iconCases(src) {
  const names = new Set();
  for (const m of src.matchAll(/case "([a-zA-Z0-9-]+)":/g)) names.add(m[1]);
  return names;
}

await test("the Icon family draws a stepcheck glyph", () => {
  assert.ok(iconCases(designSrc).has("stepcheck"), "no stepcheck case in the Icon switch");
  const glyph = designSrc.match(/case "stepcheck": return <svg \{\.\.\.common\}>(.*?)<\/svg>;/);
  assert.ok(glyph, "stepcheck case does not return an svg in the family shape");
  assert.ok(!/sparkle|star|zap/.test(glyph[1]), "the checker glyph borrows no AI sheen shapes");
});

await test("the sidebar Step checker row names the stepcheck glyph", () => {
  assert.ok(appSrc.includes('["derive", "Step checker", "stepcheck"]'),
    "the derive nav row does not name stepcheck");
  assert.ok(!appSrc.includes('"scale"]'), "the dead scale name is still in the nav");
});

await test("every icon the sidebar names exists in the Icon family", () => {
  const cases = iconCases(designSrc);
  const navBlock = appSrc.match(/const NAV_GROUPS = \[([\s\S]*?)\n  \];/);
  assert.ok(navBlock, "NAV_GROUPS not found");
  const named = new Set();
  for (const m of navBlock[1].matchAll(/\["[a-z]+", "[^"]+", "([a-zA-Z0-9-]+)"\]/g)) named.add(m[1]);
  assert.ok(named.size >= 8, "the nav names suspiciously few icons: " + [...named].join(","));
  for (const name of named) {
    if (name === "glyph") continue; // Nova's row carries her own approved glyph, not a family case.
    assert.ok(cases.has(name), `the sidebar names icon "${name}", which the Icon family does not draw`);
  }
});

await test("the command palette step checker command carries the glyph", () => {
  assert.ok(appSrc.includes('{ label: "Open the step checker", icon: "stepcheck"'),
    "the palette command names no icon");
});

await test("the desk New work choices carry the glyph and keep their words", () => {
  const newWork = deskSrc.match(/function NewWork[\s\S]*?\n\}/);
  assert.ok(newWork, "NewWork not found in TutorDesk.jsx");
  assert.equal((newWork[0].match(/Icon name="stepcheck"/g) || []).length, 2,
    "both New work choices carry the stepcheck glyph");
  /* PIN UPDATED 2026-11-29 (checker words wave): the claim mode
     was renamed from the fragment "Claim against a paper" to the
     action "Check a claim", on the surface and here together, so
     the desk's words still match the checker's mode names word
     for word. Intent intact: both choices carry the glyph and
     speak the surface's mode names. */
  assert.ok(newWork[0].includes("Algebra steps") && newWork[0].includes("Check a claim"),
    "the New work words changed");
});

await test("the checker surface names itself at the head of both workings", () => {
  assert.ok(surfaceSrc.includes('function CheckerEyebrow()'), "no CheckerEyebrow on the surface");
  assert.ok(surfaceSrc.includes('<span>Step checker</span>'), "the eyebrow does not say Step checker");
  assert.ok(surfaceSrc.includes('Icon name="stepcheck"'), "the eyebrow does not carry the glyph");
  assert.equal((surfaceSrc.match(/<CheckerEyebrow \/>/g) || []).length, 2,
    "the eyebrow renders on the derivation surface and the chain working");
});

await test("the starter working offers its starts at the head, in the foot's words", () => {
  assert.ok(surfaceSrc.includes("onStartBlank") && surfaceSrc.includes("onStartChain"),
    "the surface takes no start callbacks");
  const head = surfaceSrc.match(/className="dv-startrow"[\s\S]{0,600}/);
  /* PIN UPDATED 2026-11-29 (checker words wave): the starts were
     renamed in plain words, "Start blank steps" and "Start from
     a claim", in the head row and the foot together. Intent
     intact: both starts stand at the head in the foot's own
     words, wired through the same replace confirmation. */
  assert.ok(head && head[0].includes("Start blank steps") && head[0].includes("Start from a claim"),
    "the head start row does not offer both starts");
  assert.ok(homeSrc.includes("onStartBlank={() => startWorking(blankDerivation)}"),
    "DeriveHome does not pass the blank start through startWorking");
  assert.ok(homeSrc.includes("onStartChain={() => startWorking(chainSeedDerivation)}"),
    "DeriveHome does not pass the chain start through startWorking");
  assert.ok(homeSrc.includes("Start blank steps") && homeSrc.includes("Start from a claim"),
    "the foot links changed their words, so head and foot would disagree");
});

await test("a blank working's first line says what goes in it", () => {
  assert.ok(surfaceSrc.includes("isBlankWorking"), "the surface does not detect a blank working");
  /* PIN UPDATED 2026-11-29 (checker words wave): the invitation
     and the note were rewritten in plain words, steps for
     working. Intent intact: the first line says what goes in it
     and the note says the steps are the reader's. */
  assert.ok(surfaceSrc.includes('"Type a step, or paste your steps"'),
    "the first line carries no invitation");
  assert.ok(surfaceSrc.includes("Your steps are waiting. One per line."), /* Cleanup Dec 12. */
    "the blank working does not say its steps are waiting");
});

await test("the claim form says its lines are the reader's to write over", () => {
  /* PIN UPDATED 2026-11-29 (checker words wave): the form line
     was rewritten in plain words. Intent intact: one line above
     the form says its lines are the reader's to write over the
     example, and that what stands there is what gets checked. */
  assert.ok(surfaceSrc.includes("Example. Type yours over it."),
    "claim mode does not explain its form in one line");
  /* Pin updated next6 Dec 22: the second sentence repeated
     what the counts under the form say and cost a phone
     line. The write over line stands alone, and a Check
     this example button now runs the example as it stands. */
  assert.ok(surfaceSrc.includes("Type yours over it.") && surfaceSrc.includes("Check this example"),
    "claim mode does not tell the reader to write over the example");
});

console.log(`\nchecker-door-nov29: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

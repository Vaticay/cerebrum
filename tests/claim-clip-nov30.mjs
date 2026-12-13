/**
 * Claim clip fix tests (2026-12-03).
 *
 * Covers the gap this lane closed. At phone width the step
 * checker's claim mode showed the claim line and the DOI line
 * running wider than the column and cutting at the right edge,
 * proven from the rescore capture derive-claim-390.png and from
 * a live measurement on the shipped tree: the claim input was
 * 264px wide holding a value 410px wide, the DOI input 264px
 * wide holding a value 320px wide, while the page itself did
 * not overflow. The cause was the element, not the column:
 * both lines were single line inputs, and an input cannot wrap
 * its value, so a long claim or an unbroken DOI was cut at the
 * input's own edge, which sits a hair from the viewport edge.
 *
 * The pins here hold the repair and its general form: the claim
 * statement is a textarea that wraps like the algebra steps
 * already do, and every DOI field is a textarea that breaks its
 * long token anywhere inside the column instead of cutting it,
 * with Enter guarded so a newline can never land in a DOI. The
 * wording, the desktop layout, and every other surface are
 * untouched.
 *
 * Source tests against the real module: no server, no network.
 * Run with: node tests/claim-clip-nov30.mjs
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

const surfaceSrc = read("src/derive/DerivationSurface.jsx");

/* The claim form's two lines, read out of the claim mode block
 * so the pins below track the form as it stands instead of a
 * copied fragment. */
const claimMode = surfaceSrc.match(/\{mode === "claim" && \([\s\S]*?\n        \)\}\n      <\/div>/);
assert.ok(claimMode, "claim mode block not found in DerivationSurface.jsx");
const form = claimMode[0];

await test("the claim statement is a textarea that wraps, not a single line input", () => {
  assert.ok(/<textarea[\s\S]{0,400}aria-label="Your claim"/.test(form),
    "the claim statement is not a textarea");
  assert.ok(!/<input[\s\S]{0,400}aria-label="Your claim"/.test(form),
    "a single line input still holds the claim statement");
});

await test("the claim statement textarea sizes its rows from its length, like the algebra steps", () => {
  assert.ok(form.includes('rows={Math.max(1, Math.ceil((claimForm.statement || "").length / 60))}'),
    "the claim statement rows are not sized from its length");
});

await test("every DOI field is a textarea that breaks its long token anywhere", () => {
  const doiFields = [...surfaceSrc.matchAll(/<textarea[\s\S]{0,500}aria-label="Paper DOI"/g)];
  assert.equal(doiFields.length, 2, "expected two DOI textareas, found " + doiFields.length);
  for (const f of doiFields) {
    assert.ok(f[0].includes('overflowWrap: "anywhere"'),
      "a DOI textarea does not break its token anywhere");
  }
  assert.ok(!/<input[\s\S]{0,400}aria-label="Paper DOI"/.test(surfaceSrc),
    "a single line input still holds a DOI");
});

await test("Enter cannot land a newline in a DOI", () => {
  const guards = [...surfaceSrc.matchAll(/onKeyDown=\{\(e\) => \{ if \(e\.key === "Enter"\) e\.preventDefault\(\); \}\}/g)];
  assert.equal(guards.length, 2, "expected two DOI Enter guards, found " + guards.length);
});

await test("the fix touches no wording and no desktop rule", () => {
  assert.ok(surfaceSrc.includes("Type a claim and the paper it came from."),
    "the claim purpose line changed");
  assert.ok(surfaceSrc.includes("The claim and the paper start as an example."),
    "the claim form line changed");
  assert.ok(surfaceSrc.includes(".dv .dv-wrap{max-width:960px;margin:0 auto;padding:44px 32px 140px}"),
    "the desktop wrap rule changed");
  assert.ok(surfaceSrc.includes("@media (max-width:560px){\n  .dv .dv-wrap{padding:26px 16px 130px}"),
    "the phone wrap rule changed");
});

console.log(`\nclaim-clip-nov30: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

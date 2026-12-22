/**
 * The Nova line thing (2026-12-22).
 *
 * The owner said the line thing for Nova is still there. It was: every
 * Nova mount under 120px routed to a flat mark that is one dark circle
 * cut by one horizontal gold bar, and the nav, the mobile tab bar, and
 * the Desk rendered that same mark directly. That mark was drawn for
 * the retired drop form. The restored figure stands in its place at
 * speaker and header sizes, and the small chrome mark is her head,
 * gills, and gold glasses with no bar across it.
 *
 * Source pins in the style of the other dated suites. Rendered proof
 * is the local capture set named in the lane report.
 *
 * Run with: node tests/nova-line-dec22.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const glyphSrc = readFileSync(join(root, "src/NovaGlyph.jsx"), "utf8");
const riveSrc = readFileSync(join(root, "src/NovaRive.jsx"), "utf8");
const appSrc = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const deskSrc = readFileSync(join(root, "src/desk/TutorDesk.jsx"), "utf8");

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

await test("no gold bar geometry survives in the small Nova mark", () => {
  assert.ok(!glyphSrc.includes("M3.5 10.8"), "the old bar path is still drawn");
  assert.ok(!/d="M[\d.]+ [\d.]+ ?H[\d.]+"/.test(glyphSrc), "a horizontal bar path is still drawn");
  assert.ok(!glyphSrc.includes("#23262c"), "the dark circle body of the old mark is still drawn");
});

await test("the small chrome mark is her head, gills, and glasses", () => {
  assert.ok(glyphSrc.includes('data-nova-mark="head"'), "the mark does not name itself her head");
  assert.ok(glyphSrc.includes("#CC7A75"), "her skin tone is missing from the mark");
  assert.ok(glyphSrc.includes("#B06068"), "her gill tone is missing from the mark");
  assert.ok(glyphSrc.includes("#c89a3a"), "the register gold glasses are missing from the mark");
});

await test("no Nova mount routes to a line mark by size", () => {
  assert.ok(!riveSrc.includes("smallMark"), "the size routing to the flat mark is still in NovaCanvas");
  assert.ok(!riveSrc.includes("size < 120"), "the under 120 substitution threshold is still in NovaCanvas");
  assert.ok(!riveSrc.includes("<NovaGlyph"), "NovaCanvas still renders the flat mark instead of her figure");
  assert.ok(riveSrc.includes("<NovaFigure"), "NovaCanvas no longer renders her figure");
});

await test("chrome sites keep one mark and it is the head mark", () => {
  assert.ok(appSrc.includes("<NovaGlyph"), "the sidebar and mobile tab lost their Nova mark");
  assert.ok(appSrc.includes('{ key: "learn", label: "Nova", glyph: true }'), "the mobile Nova tab does not carry her head mark");
  assert.ok(deskSrc.includes("<NovaGlyph"), "the Desk lost its Nova mark");
});

await test("the loading light stays the approved gold light, not a line", () => {
  assert.ok(appSrc.includes("cb-dive-light"), "the Dive light is gone");
  assert.ok(appSrc.includes("cb-panel-light"), "the rework light is gone");
});

console.log(`\n    ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

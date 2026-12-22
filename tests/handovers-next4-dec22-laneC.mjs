import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Lane C next4 Dec 22 2026. Hand overs from next3 lane C, phone
   first, local renders. One primary thing per screen, visible
   words cut hard, Nova figure only where she is the speaker. */

/* Answer head at 390 carried Nova's figure at top right while
   she said nothing there, plus her glyph in the tab bar. The
   answer is a working surface. Ruling B: voice only there.
   She still rides the busy room and the error panel, where
   the lifecycle line is hers. */
await test("answer head carries no Nova figure", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(!src.includes('SearchNovaSlot kind="answer"'), "answer head still mounts her figure");
  assert.ok(src.includes('SearchNovaSlot kind="busy"'), "busy room lost her");
  assert.ok(src.includes('SearchNovaSlot kind="error"'), "error panel lost her");
});

/* Checker first screen at 390 was a wall before the work:
   title, two explainer lines, the garden story, an example
   note, two start buttons, mode tabs. Step 1 at y 494.
   The capability line goes and the example fact joins the
   purpose line. Next5 moved the starts from below the steps
   to under the mode tabs, after the below steps door proved
   unreachable on the first screen. */
await test("checker wall stays cut, starts under the modes", () => {
  const src = read("src/derive/DerivationSurface.jsx");
  assert.ok(!src.includes("It reads simple equations in one variable"), "capability explainer still stands before step 1");
  const modesAt = src.indexOf('className="dv-modes"');
  const startsAt = src.indexOf('className="dv-startrow"', modesAt);
  const stepsAt = src.indexOf('className="dv-steps"', modesAt);
  assert.ok(startsAt > modesAt && stepsAt > startsAt, "starts do not stand between the modes and the steps");
});

/* Desk first screen at 390 held three primaries and the
   example hint buttons sat at y 761, half under the tab bar.
   Phone spacing tightens so the example ends on the screen. */
await test("desk phone spacing pulls the example onto the screen", () => {
  const src = read("src/desk/TutorDesk.jsx");
  assert.ok(/@media \(max-width:600px\)\{[^}]*\.lrWrap\{padding:6[0-9]px/.test(src), "desk phone top padding still pushes the example under the tab bar");
});

/* Nova tab: the featured note repeated as the first bench
   notes card right below, same date, title, first sentence. */
await test("featured bench note does not repeat in the list", () => {
  const src = read("src/FieldNotesView.jsx");
  assert.ok(/entries\.filter\(\(entry\) => !onBench \|\| entry\.id !== onBench\.id\)/.test(src), "bench notes list still includes the featured note");
});

/* Settings guest at 390 said Settings in the shell bar, then
   Settings again as a display title, then Account the tab,
   then Account the section. */
await test("settings phone does not repeat its titles", () => {
  const src = read("src/settings.jsx");
  assert.ok(/\{!isMobile && \(\s*<div style=\{\{ display: "flex", alignItems: "center", gap: 14 \}\}>/.test(src), "big Settings title still repeats the shell bar on phone");
  assert.ok(!src.includes('<Section title="Account"'), "Account section title still repeats the Account tab");
});

/* Ask at 320: the greeting wrapped six lines beside her bust
   and the example chips fell below the fold. The greeting
   type scales with the phone width. Next5 stepped the clamp
   down again after the night greeting wrapped six lines. */
await test("ask greeting scales down on a narrow phone", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(/fontSize: isMobile \? "clamp\(21px/.test(src), "greeting still fixed at 30px on a 320 phone");
});

console.log(`\nhandovers-next4-dec22-laneC: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

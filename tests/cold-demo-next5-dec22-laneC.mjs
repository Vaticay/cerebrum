import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Lane C next5 Dec 22 2026. Cold demo hunter, phone 390 and 320
   first, local renders of the wtC tree with a mocked answer.
   The four next4 residuals plus what the cold path proved. */

/* Follow up: tapping a suggested question landed the reader at
   Compare and Next steps, the foot of the new answer, because
   the thread sticks to the document bottom. A new turn lands
   at its own head. */
await test("a new turn lands at its head, not the document foot", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(src.includes('data-cb-turn={ti}'), "turns carry no landing marker");
  assert.ok(/prevTurnCountRef/.test(src), "scroll effect cannot tell a new turn from a busy toggle");
  assert.ok(/querySelectorAll\("\[data-cb-turn\]"\)/.test(src), "scroll effect never finds the new turn head");
});

/* Checker residual: the two starts sat below four steps and
   the add row, y 1519 at 390. They stand under the mode tabs,
   before the steps, on one phone line. */
await test("checker starts stand before the steps", () => {
  const src = read("src/derive/DerivationSurface.jsx");
  const modes = src.indexOf('className="dv-modes"');
  const starts = src.indexOf('className="dv-startrow"', modes);
  const steps = src.indexOf('className="dv-steps"', modes);
  assert.ok(starts > 0 && steps > 0 && starts < steps, "starts still render after the steps");
  assert.ok(/@media \(max-width:560px\)[\s\S]*?\.dv \.dv-startrow\{[^}]*flex-wrap:nowrap/.test(src), "starts wrap to two phone rows");
});

/* Desk residual at 320: Show a hint at y 771, below the fold.
   The ask chips took two rows and the head ran at display
   size. At 380 and under the stack tightens and the chips
   hold one line at a size their words fit. */
await test("desk at 320 tightens to one chip line", () => {
  const src = read("src/desk/TutorDesk.jsx");
  const narrow = src.slice(src.indexOf("@media (max-width:380px)"));
  assert.ok(/\.lrHead\{font-size:31px/.test(narrow), "head still display size at 320");
  assert.ok(/\.lrAskRow\{flex-wrap:nowrap/.test(narrow), "ask chips still wrap to two rows at 320");
  assert.ok(/\.lrChip\{[^}]*font-size:12px/.test(narrow), "chip words do not fit one line at 320"); /* next8 lane D cut the labels so 12px fits */
});

/* Nova residual at 320: Examine it together at y 735, below
   the fold, her figure pinned at 184 and not shrunk. The
   phone stack tightens and the action stands before the
   teaser sentence instead of after it. */
await test("nova action stands before the teaser on the phone", () => {
  const src = read("src/FieldNotesView.jsx");
  const bench = src.slice(src.indexOf("onBench &&"));
  assert.ok(bench.indexOf("Examine it together") < bench.indexOf("onBench.body.split"), "action still waits under the teaser sentence");
  assert.ok(/phoneTop \? 30 : 42/.test(src), "bench title still full size on the phone");
  assert.ok(src.includes('size={phoneTop ? 184 : 264}'), "her figure size changed");
});

/* Settings residual: the tab strip ran off the right edge
   with no scroll hint. A solid chevron button at the edge
   said more sections sit past it and scrolled the strip.
   Pin updated next6 Dec 22: all six sections now stand on
   the phone in two rows of three, so nothing sits past an
   edge and no hint is needed. */
await test("settings tabs all stand on the phone", () => {
  const src = read("src/settings.jsx");
  assert.ok(/gridTemplateColumns: "repeat\(3, minmax\(0, 1fr\)\)"/.test(src), "phone tabs are not a three column grid");
  assert.ok(!src.includes('aria-label="More settings sections"'), "chevron still hides sections past the edge");
});

/* Ask at 320 after dark: the night greeting wrapped six
   lines beside her bust and pushed the composer to y 423,
   the second example chip under the tab bar. Her bust and
   the greeting type step down on the phone. */
await test("ask greeting fits the phone column", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(src.includes("size={isMobile ? 52 : 84}"), "ask bust still crowds the greeting column");
  assert.ok(src.includes('"clamp(21px, 6.2vw, 28px)"'), "greeting type still wraps six lines at 320");
});

/* Diagram Studio empty at 320: six lines of explanation
   repeated the start choices standing right below, and the
   last choice sat at the tab bar. The empty words say the
   one thing the choices do not. */
await test("diagram empty words do not repeat the start choices", () => {
  const src = read("src/flowcharts.jsx");
  assert.ok(!src.includes("using the start choices below"), "empty text still repeats the start choices");
  assert.ok(src.includes("Add a step and write what happens first."), "empty text lost its one instruction");
});

/* Library at 320: the three tabs squeezed to 75px tall with
   labels over three lines. Phone tabs set smaller and
   tighter so the rows lead. */
await test("library tabs fit the phone", () => {
  const src = read("src/CerebrumApp.jsx");
  const tabs = src.slice(src.indexOf('aria-label="Library sections"'), src.indexOf('aria-label="Library sections"') + 1600);
  assert.ok(/padding: isMobile \? "10px 8px" : "12px 16px"/.test(tabs), "library tabs still desktop padded on the phone");
  // Superseded next7 lane D Dec 22 2026: label size moved to CSS,
  // 12px at phone widths so the count stops orphaning.
  assert.ok(tabs.includes('className="cb-lib-tab-label"'), "library tab label lost its class");
  assert.ok(src.includes(".cb-lib-tab-label { font-size: 12px; }"), "library tab labels still full size on the phone");
});

console.log(`\ncold-demo-next5-dec22-laneC: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

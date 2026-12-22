import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Cold demo, late Dec 22. At 320 wide the Desk ask row forced its
   two chips and the send button onto one line at 12px. The chips
   shrank below their own words and overlapped. Next5 measured
   the row at 10.5px with a 38px send button: the words fit one
   line whole, and the example hint reaches the first screen.
   Chips still never shrink below their text. */
await test("desk ask chips fit one line whole on a narrow phone", () => {
  const src = read("src/desk/TutorDesk.jsx");
  const narrow = src.slice(src.indexOf("@media (max-width:380px)"));
  assert.ok(src.includes("@media (max-width:380px)"), "no narrow phone rule for the desk ask row");
  assert.ok(/\.lrAskRow\{[^}]*flex-wrap:nowrap/.test(narrow), "ask row wraps and pushes the example off screen at 320");
  assert.ok(/\.lrChip\{[^}]*flex:0 0 auto/.test(narrow), "chips can still shrink below their words");
  assert.ok(/\.lrChip\{[^}]*font-size:12px/.test(narrow), "chip words do not fit one line at 320"); /* next8 lane D cut the labels so 12px fits */
});

/* The empty Diagram Studio was reordered so steps and canvas lead
   and the start choices sit below them. Next5 cut the sentence
   naming those choices: they stand labelled right below, and
   repeating them pushed the last choice to the tab bar at 320. */
await test("empty diagram copy does not repeat the start choices", () => {
  const src = read("src/flowcharts.jsx");
  assert.ok(!src.includes("using the choices above"), "copy still points above the canvas");
  assert.ok(!src.includes("using the start choices below"), "copy repeats the labelled choices below");
});

/* Claim mode opens filled with the example. The claim, the DOI,
   and the reason are editable fields, but at rest they carried no
   mark of it, so the form read as a finished result. A hairline
   rule under each field is the affordance, in the surface's own
   rules not boxes language. The reason field was also only 24px
   tall, under a thumb. */
await test("checker fields show they can be typed in and fit a thumb", () => {
  const src = read("src/derive/DerivationSurface.jsx");
  assert.ok(/input\.dv-stmt\{[^}]*box-shadow:inset 0 -1px 0 var\(--edge\)/.test(src), "step fields carry no rest state rule");
  assert.ok(/textarea\.dv-stmt\{[^}]*box-shadow:inset 0 -1px 0 var\(--edge\)/.test(src), "claim field carries no rest state rule");
  assert.ok(/\.dv-just\{[^}]*min-height:36px/.test(src) || /dv-just\{[^}]*min-height:36px/.test(src), "reason field is still under thumb height");
});

console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

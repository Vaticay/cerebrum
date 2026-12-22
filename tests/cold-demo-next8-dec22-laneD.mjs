import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const derive = readFileSync(join(root, "src/derive/DerivationSurface.jsx"), "utf8");
const flow = readFileSync(join(root, "src/flowcharts.jsx"), "utf8");
const desk = readFileSync(join(root, "src/desk/TutorDesk.jsx"), "utf8");
const fixture = readFileSync(join(root, "src/desk/deskFixture.js"), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

await test("loaded diagram opens whole inside a 320 phone, not clipped at x327", () => {
  /* Next7 residual: bounds pad 48 around a 200 wide node drew a
     296 wide svg at zoom 1 inside a 258 wide panel at 320, so the
     right edge sat at x327 in a clipped, pannable frame. The phone
     pad shrinks and the opening zoom fits the frame width until
     the reader zooms by hand. */
  assert.ok(flow.includes("fcBounds(nodes, isMobile ? 16 : 48)"), "phone bounds still pad 48 a side");
  assert.ok(flow.includes("zoomTouchedRef"), "no hand zoom guard, auto fit would fight the reader");
  const fit = flow.slice(flow.indexOf("zoomTouchedRef"), flow.indexOf("const displayW"));
  assert.ok(fit.includes("canvasBoxRef.current"), "opening fit never measures the frame");
  assert.ok(fit.includes("Math.min(1, w / bounds.w)"), "opening zoom does not fit the frame width");
  assert.ok(flow.includes("zoomTouchedRef.current = false"), "a fresh load never refits");
  assert.ok(flow.includes("zoomTouchedRef.current = true"), "hand zoom never marks itself");
});

await test("chain checker margin stands over Remove on the phone", () => {
  assert.ok(derive.includes("dv-chain-row"), "chain row has no phone ordering scope");
  const phone = derive.slice(derive.indexOf("@media (max-width:700px)"), derive.indexOf("@media (max-width:560px)"));
  assert.ok(phone.includes(".dv-chain-row .dv-main{display:contents}"), "chain main does not release its children for ordering");
  const marginOrder = phone.match(/\.dv-chain-row \.dv-margin-meta\{[^}]*order:(\d)/);
  const toolsOrder = phone.match(/\.dv-chain-row \.dv-steptools\{[^}]*order:(\d)/);
  assert.ok(marginOrder && toolsOrder, "chain margin or tools order missing");
  assert.ok(Number(marginOrder[1]) < Number(toolsOrder[1]), "kind and Rests on still order under Remove");
  const noteOrder = phone.match(/\.dv-chain-row \.dv-main>\.dv-note\.dv-verdictnote\{[^}]*order:(\d)/);
  assert.ok(noteOrder && Number(noteOrder[1]) < Number(marginOrder[1]), "verdict note does not stand over the margin meta");
});

await test("hunter: loaded diagram picture stands over the Start choices", () => {
  /* At 320 the four Start buttons held 208px between the title
     and the canvas, so the picture the reader just loaded sat
     under the fold. Start waits under the main area once steps
     exist, and under it while empty too. */
  assert.ok(flow.includes("order: studioEmpty ? 3 : 2"), "Start group does not wait under the picture");
  assert.ok(flow.includes("order: studioEmpty ? 2 : 1"), "main area does not lead the Start group");
});

await test("hunter: desk chips stay readable at 320", () => {
  /* The chips shrank to 10.5px with 5px padding so long labels
     fit one line, and the words touched the pill edges. Shorter
     labels carry 12px instead. */
  const narrow = desk.slice(desk.indexOf("@media (max-width:380px)"));
  assert.ok(/\.lrChip\{[^}]*font-size:12px/.test(narrow), "chip words still shrink under readable at 320");
  assert.ok(desk.includes('label: "Check my steps"'), "shortcut label not cut");
  assert.ok(fixture.includes('label: "Library"'), "library chip label not cut");
});

console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

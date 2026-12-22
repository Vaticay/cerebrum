import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Lane C next6 Dec 22 2026. Cold demo hunter, phone 390 and
   320 first, local renders of the wtC tree with a mocked
   answer. Checker step 1 position and the settings tab
   strip were the named starting points. */

/* Claim mode dead end: the example claim sat filled in with
   no verdict and no way to run it. The only trigger was
   tapping the same example again below the fold, first
   example button at y 796 at 390 with the tab bar at 800.
   A check button stands under the form while the untouched
   example shows, and it marks the form touched, which is
   what starts the check. */
await test("claim example can be checked where it stands", () => {
  const src = read("src/derive/DerivationSurface.jsx");
  const btn = src.indexOf("Check this example");
  const examples = src.indexOf('className="dv-claims"');
  assert.ok(btn > 0 && btn < examples, "no check button before the examples list");
  const near = src.slice(Math.max(0, btn - 500), btn + 200);
  assert.ok(/claimReadsAsExample && !claimTouched/.test(near), "button shows outside the untouched example state");
  assert.ok(/setClaimTouched\(true\)/.test(near), "button never starts the check");
});

/* Claim words: the note under the tabs and the examples
   note each ran two to three lines saying what the form
   and the buttons already say. */
await test("claim notes say one thing each", () => {
  const src = read("src/derive/DerivationSurface.jsx");
  assert.ok(!src.includes("The count is about the paper, not your words."), "claim note still repeats itself");
  assert.ok(!src.includes("Two examples. Tap one to load it into the form above"), "examples note still explains the buttons at length");
  assert.ok(src.includes("Tap one to load it."), "examples note lost its one instruction");
});

/* Settings tab strip: 545px of tabs in a 354px window at
   390 and 284px at 320. Sound and motion cut mid word,
   Privacy and data and About past the edge behind a
   chevron. All six stand on the phone in two rows of
   three, nothing hidden, nothing to scroll. */
await test("settings tabs all stand on the phone", () => {
  const src = read("src/settings.jsx");
  assert.ok(/gridTemplateColumns: "repeat\(3, minmax\(0, 1fr\)\)"/.test(src), "phone tabs are not a three column grid");
  assert.ok(!src.includes('aria-label="More settings sections"'), "chevron still hides sections past the edge");
  assert.ok(!/tabStripMore/.test(src), "strip scroll state still drives the phone tabs");
});

/* Checker step 1 at y 413 at 390 and y 437 at 320. The
   purpose line ran two lines and the prompt already says
   work in steps, so the purpose keeps only the fact a
   stranger needs: step 3 is wrong on purpose. Phone
   margins above the steps tighten with it. */
await test("checker head gives step 1 its screen back", () => {
  const src = read("src/derive/DerivationSurface.jsx");
  assert.ok(src.includes('"Example. Step 3 is wrong on purpose."'), "purpose still runs two lines over the prompt");
  assert.ok(!src.includes("This example has step 3 wrong on purpose."), "old two line purpose still stands");
  const phone = src.slice(src.indexOf("@media (max-width:560px)"));
  assert.ok(/\.dv \.dv-modes\{gap:10px;margin-top:8px\}/.test(phone), "mode tabs still carry the old phone margin");
  assert.ok(/\.dv \.dv-steps\{[^}]*margin-top:10px/.test(phone), "steps still carry the old phone margin");
});

/* Ask at 320: the stage column padded 18px inside a
   container already padded, leaving a 244px composer whose
   tools row ran 5px past its own border, the Ask button
   crossing the field edge. The column takes the container
   padding only. */
await test("ask column is not padded twice on the phone", () => {
  const src = read("src/CerebrumApp.jsx");
  const col = src.slice(src.indexOf('className="cb-homeb-column"'), src.indexOf('className="cb-homeb-column"') + 400);
  assert.ok(/padding: isMobile \? "0" : "0 24px"/.test(col), "ask column still double padded on the phone");
});

/* Answer prose: a citation at a line end left its full
   stop orphaned at the start of the next line, glass [1]
   then a lone period. The mark and the punctuation after
   it travel together. */
await test("citation keeps its punctuation", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(src.includes("cb-cite-tail"), "citation and punctuation can still split across lines");
  assert.ok(/\.cb-cite-tail \{ white-space: nowrap; \}/.test(src), "cite tail has no nowrap rule");
});

/* Library downloads: two sentences of explanation over a
   third saying the same empty thing. */
await test("library empty downloads say it once", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(!src.includes("Nothing yet. Downloads and imports show up here."), "empty downloads still repeat the heading");
  assert.ok(src.includes(">Nothing yet.</p>"), "empty downloads lost their plain state");
});

console.log(`\ncold-demo-next6-dec22-laneC: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

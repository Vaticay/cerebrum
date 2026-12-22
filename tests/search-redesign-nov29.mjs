/**
 * Search page redesign (2026-11-29): the /ask surface brought into
 * the Door Register at the Desk and checker's finish, on the owner's
 * order that the search page gets the full redesign too.
 *
 * Pins:
 *  - The home stage composes as one way in: the plain line saying
 *    what the product does, the databases proof under it, the Try
 *    asking ruled list wired to fill the composer, and no docked
 *    composer (no auto top margin anywhere in the stage block).
 *  - The phone column carries side padding, so Nova's figure never
 *    touches the screen edge.
 *  - The composer field is squared and shadowless, its focus state
 *    is the register outline rather than the glow ring and lift,
 *    and on a phone the field wraps so the question takes its own
 *    row above the tools.
 *  - The question heads the answer in the editorial serif at title
 *    size, and the answer's own section heads speak the same voice.
 *  - The answer's furniture is squared: the section tray, the state
 *    card buttons, the Prose and Table switch, the follow up shell
 *    (with a real phone padding value), the sources rail controls,
 *    the discovery chips, and the watch button carry no radius.
 *  - The state card body, which carries the honest labels, sets at
 *    the body size.
 *
 * The filled send keys are the owner's correct fix of 2026-11-02
 * and are pinned by tests/register-gate.mjs; this suite does not
 * touch them.
 *
 * Run with: node tests/search-redesign-nov29.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSrc = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

/* The stage's column JSX exactly: from the column's opening tag to
   the thread workspace that follows the stage. Pin updated
   afternoon Dec 19: the dead sources dialog mount that used to
   close the stage was removed under laneD M4, so the slice now
   ends at the workspace marker instead. */
const homeStart = appSrc.indexOf('className="cb-homeb-column"');
const homeBlock = appSrc.slice(
  homeStart,
  appSrc.indexOf('className="cb-page-enter"', homeStart)
);

await test("the home stage carries no explainer lines under the greeting", () => {
  /* Cleanup Dec 12 2026: Dusty rejected the stacked sublines as
     clutter. The greeting and composer are the way in. */
  assert.ok(!homeBlock.includes("Ask anything. Get a real answer, with the papers under it."),
    "the plain line is back on the home stage");
  assert.ok(!homeBlock.includes("scholarly corpora, every claim linked."),
    "the corpora proof line is back on the home stage");
});

await test("the composer is not docked: no auto top margin in the home stage", () => {
  assert.ok(!homeBlock.includes('marginTop: "auto"'),
    "an auto top margin survives in the home stage; the dock is back");
});

await test("Try asking is a ruled list under the composer that fills the field", () => {
  /* Cleanup Dec 12: label cut, two chips only. */
  assert.ok(homeBlock.includes("stageInquiries.filter"), "the examples no longer render from stageInquiries");
  assert.ok(homeBlock.includes("setInput(ex.q)"), "a tap no longer fills the composer with the example");
  const composerAt = homeBlock.indexOf("<SignalComposer");
  const tryAt = homeBlock.indexOf("stageInquiries.filter");
  assert.ok(composerAt > 0 && tryAt > composerAt, "Try asking does not sit under the composer");
});

await test("the phone column carries side padding", () => {
  /* Pin updated next6 Dec 22: the column padded 18px inside
     a container already padded, leaving a 244px composer at
     320 whose Ask button crossed its own field border. The
     container padding is the side padding now, measured in
     the local render: her bust stands clear of the edge and
     the composer fits whole. */
  assert.ok(homeBlock.includes('padding: isMobile ? "0" : "0 24px"'),
    "the home column is padded twice on the phone again");
});

await test("the composer field is squared, shadowless, and outlined on focus", () => {
  const fieldAt = appSrc.indexOf(".cb-ask-field {");
  const field = appSrc.slice(fieldAt, fieldAt + 900);
  assert.ok(field.includes("border-radius: 18px;"), "the composer field lost its lit room radius");
  assert.ok(field.includes("box-shadow: none;"), "the composer field kept its shadow");
  const focusAt = appSrc.indexOf(".cb-ask-field:focus-within {");
  const focus = appSrc.slice(focusAt, focusAt + 320);
  assert.ok(focus.includes("outline: 2px solid"), "the composer focus state is not the register outline");
  assert.ok(!focus.includes("0 0 0 4px"), "the glow ring survives in the composer focus state");
  assert.ok(!focus.includes("translateY(-1px)"), "the focus lift survives in the composer focus state");
});

await test("on a phone the composer field wraps the tools under the question", () => {
  assert.ok(appSrc.includes(".cb-ask-field { flex-wrap: wrap; }"),
    "the phone wrap rule for the composer field is missing");
  assert.ok(appSrc.includes(".cb-ask-inputwrap { flex: 1 1 100%; }"),
    "the question wrap no longer takes the full first row on a phone");
});

await test("the question heads the answer in the editorial serif at title size", () => {
  const at = appSrc.indexOf(".cb-query-text {");
  const rule = appSrc.slice(at, at + 260);
  assert.ok(rule.includes("font-family: var(--cb-serif);"), "the question is not set in the editorial serif");
  assert.ok(rule.includes("font-size: 34px;"), "the question is not at title size");
});

await test("the answer's section heads speak the serif voice", () => {
  const at = appSrc.indexOf(".cb-sect-label {");
  const rule = appSrc.slice(at, at + 700);
  assert.ok(rule.includes("font-family: var(--cb-serif);"), "the section heads are not set in the editorial serif");
});

await test("the section tray is squared and shadowless", () => {
  const at = appSrc.indexOf('className="cb-ar-tray"');
  const tray = appSrc.slice(at, at + 260);
  assert.ok(tray.includes("borderRadius: 17"), "the tray lost its lit room radius");
  assert.ok(tray.includes('boxShadow: "none"'), "the tray kept its shadow");
});

await test("the state card body sets at the body size and its buttons are squared", () => {
  const at = appSrc.indexOf("function AnswerStateCard(");
  const card = appSrc.slice(at, at + 3200);
  assert.ok(card.includes("fontSize: FONT_SIZES.body"), "the state card body is below the body size");
  assert.ok(card.includes("borderRadius: 0,"), "the state card buttons kept their radius");
});

await test("the follow up shell is squared with a real phone padding", () => {
  const at = appSrc.indexOf("followShell: {");
  const shell = appSrc.slice(at, at + 460);
  assert.ok(shell.includes("borderRadius: 0"), "the follow up shell kept its radius");
  assert.ok(shell.includes('boxShadow: "none"'), "the follow up shell kept its shadow");
  assert.ok(!shell.includes('"none" :'), "the follow up shell still carries the padding string no browser honors");
});

await test("the Prose and Table switch is squared", () => {
  const at = appSrc.indexOf('aria-label="Answer view"');
  const sw = appSrc.slice(at, at + 260);
  assert.ok(sw.includes("borderRadius: 0"), "the view switch kept its pill radius");
});

await test("the sources rail controls are squared", () => {
  const filterAt = appSrc.indexOf("srcFilterInput: {");
  assert.ok(appSrc.slice(filterAt, filterAt + 320).includes("borderRadius: 0"),
    "the source filter input kept its radius");
  const tabsAt = appSrc.indexOf("sortTabs: {");
  assert.ok(appSrc.slice(tabsAt, tabsAt + 240).includes("borderRadius: 0"),
    "the sort tab bar kept its radius");
});

await test("the discovery chips and the watch button are squared", () => {
  const chipsAt = appSrc.indexOf("DiscoveryChips(");
  const chips = appSrc.slice(chipsAt, chipsAt + 4200);
  assert.ok(!chips.includes("borderRadius: RADIUS.viewport"), "a discovery chip kept its pill radius");
  assert.ok(appSrc.includes('padding: "8px 15px", borderRadius: 0, cursor: state === "saving"'),
    "the watch button is not squared");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

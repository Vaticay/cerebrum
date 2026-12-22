import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Lane C next3 Dec 22 2026. Cold demo hunter, phone 390 and 320
   first, local renders of the wtC tree with a mocked answer.
   One primary thing per screen, words cut hard. */

/* Nova tab at 390: the archive apology ran three times before
   the first action. Examine it together sat at y 811, under the
   tab bar. The stale fact is said once, short, and the action
   reaches the first screen. */
await test("bench says the archive fact once and short", async () => {
  const { benchOpeningLines } = await import(join(root, "src/bench.js"));
  const lines = benchOpeningLines({ firstVisit: true, savedCount: 1, onBench: { title: "The night shift files the day", dateLabel: "Nov 8, 2026" }, onBenchWhy: "archive", onBenchAgeDays: 44 });
  const archive = lines.filter((l) => /archive|not written|no new/i.test(l));
  assert.equal(archive.length, 1, `archive lines: ${archive.join(" / ")}`);
  assert.ok(archive[0].length <= 80, `archive line still a paragraph: ${archive[0]}`);
  const view = read("src/FieldNotesView.jsx");
  assert.ok(!view.includes("No new bench note since"), "featured note repeats the archive apology");
  assert.ok(!view.includes("No new note since. These are her notebook"), "notes list repeats the archive apology a third time");
});

/* Guest taps Inbox, sign in sheet opens, then taps Library or
   Settings in the tab bar that still shows under the sheet.
   The view changed and the Inbox sheet stayed on top of it,
   still saying Inbox needs an account over Settings. */
await test("navigation closes the sign in sheet", () => {
  const src = read("src/CerebrumApp.jsx");
  const start = src.indexOf("function dispatchSidebarNavigate(key)");
  const dispatch = src.slice(start, src.indexOf("/* Broken Line wave one", start));
  assert.ok(/setAuthOpen\(false\)/.test(dispatch), "dispatch never closes the auth sheet");
  assert.ok(dispatch.indexOf("setAuthOpen(false)") < dispatch.indexOf("switch (key)"), "auth sheet closes after the destination switch, so gated views cannot reopen it");
});

/* Ask at 390 and 320: the composer placeholder was the first
   example chip word for word, so the same question stood twice
   on one screen. The placeholder pool holds other questions. */
await test("ask placeholder never repeats a chip", () => {
  const src = read("src/CerebrumApp.jsx");
  const pool = src.slice(src.indexOf("const stagePlaceholderQs"), src.indexOf("const stagePlaceholderQs") + 700);
  assert.ok(!/stageInquiries\.map/.test(pool), "placeholder pool is still the chip list itself");
  assert.ok(/FIRST_RUN_QUESTIONS\.slice\(3\)|ASK_MODE_EXAMPLES\[askMode\][^\n]*slice\(3\)/.test(pool), "placeholder pool does not draw from past the chips");
});

/* Diagram Studio empty at 390: Add your first step in the canvas,
   then a second panel with dead Undo and Redo and a second
   Add step. One way in. The steps panel waits for a step. */
await test("empty diagram has one add control", () => {
  const src = read("src/flowcharts.jsx");
  assert.ok(/\{!studioEmpty && \(\s*<div className=\{dsPanelD2\} style=\{\{ order: 2/.test(src), "steps panel still renders while the diagram is empty");
});

/* Checker on a phone: the shell bar said Cerebrum, not where
   the stranger is. Desk said Cerebrum too. */
await test("shell bar names the checker and the desk", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(/derive: "Checker"/.test(src), "checker missing from shell titles");
  assert.ok(/desk: "Home"/.test(src), "desk missing from shell titles");
});

/* Library with one saved answer at 390: tabs, search, sort, and
   a kind filter all stood before the one row. Search and sort
   wait until there is something to search or sort. */
await test("small library leads with its rows", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(/saved\.length \+ history\.length > 3 && \(/.test(src), "search and sort still render for a one row library");
});

console.log(`\ncold-demo-next3-dec22-laneC: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

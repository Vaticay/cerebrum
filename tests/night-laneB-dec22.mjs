import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }
const DASH = /[-–—]/;
const bench = await import(join(root, "src/bench.js"));
const fn = await import(join(root, "src/fieldNotes.js"));
const entries = fn.fieldNoteEntries();
const DEC22 = new Date(2026, 11, 22, 12, 0, 0).getTime();

/* Lane D hand over 1: the newest bench note is Nov 8, 2026. On
   Dec 22 a stranger met it as the current sitting, 44 days old,
   teaching facts with no papers under them. The bench now dates
   itself plainly: an old note is archive, and the notes are her
   notebook observations, not answers. */
await test("a 44 day old newest note reads as archive, not the current sitting", () => {
  const f = bench.benchFacts({ saved: [], history: [], readIds: [], reviewState: {}, entries, lastVisitMs: 0, nowMs: DEC22 });
  assert.equal(f.newestNoteAgeDays, 44, "newest note age is not the real 44 days");
  assert.equal(f.notesStale, true, "stale notes are not flagged stale");
  assert.equal(f.onBenchAgeDays, 44, "the note on the bench carries no age");
  const lines = bench.benchOpeningLines(f);
  const text = lines.join(" ");
  assert.ok(/archive/i.test(text), "her opening never says archive: " + text);
  assert.ok(text.includes("Nov 8, 2026"), "her opening drops the note date");
  assert.ok(!text.includes("On the bench:"), "a stale note is still presented as the current sitting");
  for (const line of lines) assert.ok(!DASH.test(line), "opening line carries a dash: " + line);
});

await test("a fresh note still goes on the bench in the present tense", () => {
  const fresh = [{ ...entries[0], date: "2026-12-21", dateLabel: "Dec 21, 2026" }];
  const f = bench.benchFacts({ saved: [], history: [], readIds: [], reviewState: {}, entries: fresh, lastVisitMs: 0, nowMs: DEC22 });
  assert.equal(f.notesStale, false, "a one day old note is flagged stale");
  const text = bench.benchOpeningLines(f).join(" ");
  assert.ok(text.includes("On the bench:"), "a fresh note lost the bench line: " + text);
  assert.ok(!/archive/i.test(text), "a fresh note is called archive");
});

await test("a due review of an old note is still a sitting happening now", () => {
  const target = entries[3];
  const reviewState = { [target.id]: { step: 0, dueAt: DEC22 - 1000, attempts: 1, lastCorrect: false } };
  const f = bench.benchFacts({ saved: [], history: [], readIds: [target.id], reviewState, entries, lastVisitMs: DEC22 - 86400000, nowMs: DEC22 });
  assert.equal(f.onBenchWhy, "review");
  const text = bench.benchOpeningLines(f).join(" ");
  assert.ok(text.includes("On the bench again:"), "the due review lost its present tense line: " + text);
});

await test("the bench surface dates the archive and says no papers sit under the notes", () => {
  const view = read("src/FieldNotesView.jsx");
  assert.ok(view.includes("FROM THE ARCHIVE"), "the specimen eyebrow never says archive");
  assert.ok(view.includes("No papers sit under them"), "the notes still teach with no word about missing papers");
  assert.ok(view.includes("notebook observations"), "the notes are not framed as observations");
  assert.ok(view.includes("not answers"), "the notes are not separated from answers");
  assert.ok(!view.includes('background: i === 0 ? "#1e1a14"'), "the newest card is highlighted as current whatever its age");
});

/* Lane D hand over 2: the follow up composer sat about four
   screens down the answer at 390, y 3546 in an 844 viewport, not
   sticky. On a phone it now docks above the tab bar for the whole
   thread, opaque, on the named sticky layer, and the two floating
   buttons that shared that strip lift clear of it. */
await test("the follow up composer docks above the tab bar on a phone", () => {
  const app = read("src/CerebrumApp.jsx");
  const at = app.indexOf("followShell: {");
  const shell = app.slice(at, at + 700);
  assert.ok(/position: isMobile \? "sticky"/.test(shell), "the composer shell is not sticky on a phone");
  assert.ok(shell.includes('bottom: isMobile ? "calc(45px + env(safe-area-inset-bottom, 0px))"'), "the docked composer does not sit just above the measured tab bar");
  assert.ok(/zIndex: isMobile \? Z\.sticky/.test(shell), "the docked composer is not on the named sticky layer");
  assert.ok(shell.includes("background: P.surface"), "the docked composer lost its opaque ground");
});

await test("the floating buttons lift clear of the docked composer", () => {
  const app = read("src/CerebrumApp.jsx");
  const srcBtn = app.slice(app.indexOf("...S.mobSrcBtn,"), app.indexOf("...S.mobSrcBtn,") + 500);
  assert.ok(srcBtn.includes("125px"), "the Sources button still sits on the docked composer");
  assert.ok(app.includes('calc(125px + env(safe-area-inset-bottom, 0px))'), "no lifted offset clears the composer top");
  assert.ok(app.includes('calc(88px + env(safe-area-inset-bottom, 0px))'), "the ordinary 88px offset is gone for screens with no composer");
});

await test("asking a follow up on a phone focuses the docked field without a page jump", () => {
  const app = read("src/CerebrumApp.jsx");
  const at = app.indexOf("onFollowUp={() =>");
  const handler = app.slice(at, at + 700);
  assert.ok(handler.includes("isMobile"), "the follow up jump does not know the composer is docked on a phone");
  assert.ok(handler.includes("preventScroll: true"), "the docked field is not focused in place");
  assert.ok(handler.includes('input[data-cb-followup="true"]'), "the follow up jump lost its field");
});

/* Lane D hand over 5: at 390 the menu hid its Yours section.
   Inbox and Settings sat below the nav scroll fold, so the menu
   read as if Sign in followed Nova directly. The phone drawer
   tightens its brand, section labels, and footer so the whole
   menu fits an 844 tall phone with no scroll. */
await test("the phone menu fits its Yours section without scrolling", () => {
  const app = read("src/CerebrumApp.jsx");
  assert.ok(app.includes('padding: isMobile ? "10px 24px 4px"'), "the drawer brand still spends desktop padding on a phone");
  assert.ok(app.includes('padding: isMobile ? "6px 12px 0"'), "section labels still spend desktop padding on a phone");
  assert.ok(app.includes('padding: isMobile ? "2px 12px calc(10px + env(safe-area-inset-bottom, 0px))"'), "the drawer footer still spends desktop padding on a phone");
});

console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

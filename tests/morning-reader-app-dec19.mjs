/**
 * Morning wave Dec 19 2026, Lane B pins: Reader app half defects from
 * the Dec 18 Reader hunt (H2 H3 H4 M1 M2 M3 M6 M7 M8 M10 M11 L1 L3
 * L4 L5). Source shape pins for the JSX surface, real logic for the
 * pure helpers extracted from the file and evaluated here.
 *
 * Run with: node tests/morning-reader-app-dec19.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const start = app.indexOf("async function extractPdfText");
const end = app.indexOf("function NotebookMode");
const reader = app.slice(start, app.indexOf("\nfunction ", end + 30) > 0 ? app.length : app.length);
// NotebookMode body only, for shape pins that must not match elsewhere.
const nbStart = app.indexOf("function NotebookMode");
const nb = app.slice(nbStart, app.indexOf("\nfunction makeStyles", nbStart));

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}
function has(hay, needle, msg) {
  assert.ok(hay.includes(needle), msg || `missing: ${needle}`);
}
function lacks(hay, needle, msg) {
  assert.ok(!hay.includes(needle), msg || `still present: ${needle}`);
}
// Pull one pure helper out of the JSX file and run it for real.
function extractFn(name) {
  const i = app.indexOf(`function ${name}(`);
  assert.ok(i >= 0, `helper ${name} not found`);
  let depth = 0;
  let j = app.indexOf("{", i);
  const bodyStart = j;
  for (; j < app.length; j++) {
    if (app[j] === "{") depth++;
    else if (app[j] === "}") { depth--; if (depth === 0) break; }
  }
  const src = app.slice(i, j + 1);
  return eval(`(${src.replace(`function ${name}`, "function")})`);
}

// H2: reopening through upload, sample, or paste restores the shelf entry.
test("H2 openDocument looks up the shelf by fingerprint when no saved entry is passed", () => {
  has(nb, "lookupSavedDoc", "no shelf lookup helper in openDocument path");
  has(nb, "if (!saved && t.trim())", "lookup is not gated on a missing saved entry");
});
test("H2 lookup also finds a stored cut entry by its stored text", () => {
  has(nb, "storedShortened && d.text === trimmed", "cut entry scan missing");
});

// H3: editing moves one entry; eviction note visible while open.
test("H3 save tracks the shelf fingerprint and supersedes the old entry on edit", () => {
  has(nb, "shelfFpRef", "no shelf fingerprint tracking");
  has(nb, "store.deleted[oldFp]", "old entry is not tombstoned when the edit moves it");
});
test("H3 eviction note renders outside the closed shelf block", () => {
  const noteAt = nb.indexOf("{evictedNote && (");
  assert.ok(noteAt > 0, "evicted note render missing");
  const shelfCond = nb.indexOf("recentDocs.length > 0 && (");
  assert.ok(noteAt > shelfCond, "evicted note still only inside the shelf block");
  lacks(nb, "{!hasDoc && recentDocs.length > 0 && (", "shelf still hidden while a document is open");
});

// H4: scroll only save, storage close or refresh, no resurrection.
test("H4 scroll only save keeps the stored stamp and content", () => {
  has(nb, "lastContentSigRef", "no content signature tracking");
  has(nb, "scrollOnly", "no scroll only save path");
});
test("H4 storage event closes a document deleted elsewhere", () => {
  has(nb, "removed elsewhere", "storage handler does not name the deletion close");
  has(nb, "store.deleted", "storage handler does not read tombstones");
});
test("H4 storage event refreshes an unchanged open document saved elsewhere", () => {
  has(nb, "refreshFromStore", "no refresh path in storage handler");
});

// M1: leaving mid run parks the finished result in the shelf store.
test("M1 finished runs park into the shelf store under their fingerprint", () => {
  has(nb, "parkDocResult", "no park helper");
  has(nb, "mountedRef", "no mounted tracking for leaving Documents");
});
test("M1 extraction finishing after leaving parks the document", () => {
  has(nb, "parkExtractedDoc", "extraction has no park path");
});

// M2: generation guards.
test("M2 manual edits and new file choices bump the file generation", () => {
  has(nb, "fileGenRef.current += 1", "file generation never bumps");
  has(nb, "docBGenRef", "document B has no own generation");
  has(nb, "handleDocumentEdit", "manual edit handler missing");
});
test("M2 resolveIdentifier carries a token guard", () => {
  has(nb, "identGenRef", "identifier resolving has no token");
});
test("M2 useIdentAsDocument routes through openDocument", () => {
  const i = nb.indexOf("const useIdentAsDocument");
  const body = nb.slice(i, i + 700);
  has(body, "openDocument(", "useIdentAsDocument bypasses openDocument");
  lacks(body, "setDocumentText(", "useIdentAsDocument still sets text directly");
});

// M3: file inputs reset.
test("M3 both file inputs clear their value after taking the file", () => {
  const resets = nb.split('e.target.value = ""').length - 1;
  assert.ok(resets >= 2, `only ${resets} file input resets`);
});

// M6 app half: cut text keying and document B cut named.
test("M6 save keys an unchanged cut document under its shelf fingerprint", () => {
  has(nb, "cutLoadedTextRef", "no cut loaded text tracking");
  has(nb, "shelfFp: fp", "entry does not record its shelf fingerprint");
});
test("M6 document B cut is flagged and named", () => {
  has(nb, "docBShortened", "document B cut flag missing");
  has(nb, "of document B", "document B cut is not named on screen");
});

// M7: one shared length gate, extraction bound.
test("M7 one shared length gate serves analyze, ask, and compare", () => {
  const uses = nb.split("docLengthGate(").length - 1;
  assert.ok(uses >= 3, `docLengthGate used ${uses} times, want at least 3 call sites`);
});
test("M7 extraction text is bounded with plain words", () => {
  has(app, "DOC_EXTRACT_MAX_TEXT", "no extraction bound constant");
  has(nb, "too long to open here", "extraction bound has no plain words");
});
test("M7 docLengthGate logic", () => {
  globalThis.DOCMODE_MAX_TEXT = 200000;
  const gate = extractFn("docLengthGate");
  assert.equal(gate("short", "analyze"), "");
  const msg = gate("x".repeat(200001), "ask about");
  assert.ok(msg.includes("200,000"), msg);
  assert.ok(!/[-–—]/.test(msg), `dash in gate copy: ${msg}`);
});

// M8 app half: empty answer becomes an error entry.
test("M8 empty answer becomes an error entry, never Working forever", () => {
  has(nb, "That answer did not finish", "empty answer retries then plain final words");
  has(nb, "h.streaming ?", "render does not check streaming before Working");
  has(nb, "No answer was saved for this question", "legacy empty entry plain record");
});

// M10: compact shelf row and close while open, past eight reachable.
test("M10 close control and shelf row show while a document is open", () => {
  has(nb, "Close document", "no close control while open");
});
test("M10 shelf entries past eight are reachable", () => {
  lacks(nb, "recentDocs.slice(0, 8)", "shelf still sliced to eight");
  has(nb, "recentDocs.map(", "shelf does not render every entry");
});

// M11: finished work saves under its source fingerprint; Inspect keeps
// the streaming question.
test("M11 edited mid run results park under the source fingerprint", () => {
  has(nb, "documentTextRef.current !== srcText", "no edited mid run park check");
});
test("M11 Inspect keeps the streaming question entry", () => {
  has(nb, "filter((h) => h.streaming)", "analyze still clears the streaming question");
  has(nb, "x.streaming ? entry : x", "final answer does not map onto the streaming entry");
});

// L1 render half: heading hashes not printed.
test("L1 heading hashes are blanked in the Read view, offsets kept", () => {
  has(nb, "headingDisplayText(seg.text)", "Read view still prints raw heading text");
  const fn = extractFn("headingDisplayText");
  assert.equal(fn("## Methods"), "   Methods");
  assert.equal(fn("Methods"), "Methods");
  assert.equal(fn("## Methods").length, "## Methods".length);
});

// L3: rename, blank rename, qaQuery, view saved, scroll timer guard.
test("L3 rename survives small edits and clears only when first lines change", () => {
  has(nb, "docFirstLines", "no first lines comparison");
  const fn = extractFn("docFirstLines");
  assert.equal(fn("Title\nSubtitle\n\nBody one"), fn("Title\nSubtitle\n\nBody one edited"));
  assert.notEqual(fn("Title\nSubtitle\n\nBody"), fn("Other\nSubtitle\n\nBody"));
});
test("L3 blank rename resets to the guessed title", () => {
  has(nb, "setCustomTitle(v && v.trim() ? v.trim().slice(0, 120) : null)", "blank rename does not reset");
});
test("L3 qaQuery clears on open and the view is saved", () => {
  has(nb, 'setQaQuery("");', "qaQuery not cleared on open");
  has(nb, "sourceView,", "view not saved with the entry");
  has(nb, 'saved.sourceView === "read"', "saved view not restored");
});
test("L3 scroll restore timer is generation guarded", () => {
  has(nb, "scrollGen", "scroll timer has no generation guard");
});

// L4: two file errors lose hyphens.
test("L4 file error messages carry no hyphens", () => {
  lacks(nb, "password-protected", "password hyphen still present");
  lacks(nb, "image-only", "image hyphen still present");
  has(nb, "password protected", "password words missing");
  has(nb, "image only", "image words missing");
});

// L5: Find offsets and the thirty question limit named.
test("L5 find offsets stay correct after length changing lowercase", () => {
  const fn = extractFn("findDocMatches");
  const text = "İİ target here target";
  const { matches } = fn(text, "target");
  assert.equal(matches.length, 2);
  assert.equal(text.slice(matches[0], matches[0] + 6), "target");
  assert.equal(text.slice(matches[1], matches[1] + 6), "target");
  const capped = fn("a ".repeat(600), "a");
  assert.equal(capped.matches.length, 500);
  assert.equal(capped.capped, true);
});
test("L5 thirty question keeping limit is named on screen", () => {
  has(nb, "most recent 30 questions are kept", "question limit not named");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

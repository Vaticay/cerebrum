/**
 * Afternoon wave Dec 15 2026, lane A pins. Morning residual: typing
 * past maxLength stopped silently, and a huge single paste into a
 * chain or claim textarea was cut by maxLength with no note, because
 * the cut happens before onChange can see the extra text. The cut is
 * now caught on the way in, at paste and beforeinput, and the field
 * shows a plain note naming the limit, in the same register as the
 * step paste cut note from the morning wave. Caps are unchanged.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const surfaceSrc = readFileSync(join(root, "src/derive/DerivationSurface.jsx"), "utf8");

const failures = [];
let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push(name); console.log("FAIL " + name + "\n     " + String(e && e.message || e)); }
}

const noDash = (text) => assert.ok(!/[-‐-―]/.test(text), "dash in copy: " + text);

/* Pull the two pure helpers out of the surface and run them, so the
 * overflow math is proven, not just pinned as text. */
function extractFn(name) {
  const m = surfaceSrc.match(new RegExp("function " + name + "\\([^)]*\\) \\{[\\s\\S]*?\\n\\}"));
  assert.ok(m, name + " exists in DerivationSurface.jsx");
  return new Function(m[0] + "\nreturn " + name + ";")();
}

test("caps are unchanged and fields still carry maxLength", () => {
  assert.ok(surfaceSrc.includes("const STATEMENT_CAP = 4000;"));
  assert.ok(surfaceSrc.includes("const DOI_CAP = 300;"));
  const maxLengths = surfaceSrc.match(/maxLength=\{(STATEMENT_CAP|DOI_CAP)\}/g) || [];
  assert.ok(maxLengths.length >= 6, "maxLength count " + maxLengths.length);
});

test("the cut note names the limit in plain words with no dashes", () => {
  const cutNoteText = extractFn("cutNoteText");
  assert.equal(
    cutNoteText(4000),
    "That text was longer than 4000 characters, so only the first 4000 were kept."
  );
  assert.equal(
    cutNoteText(300),
    "That text was longer than 300 characters, so only the first 300 were kept."
  );
  noDash(cutNoteText(4000));
  noDash(cutNoteText(300));
});

test("a huge paste into an empty claim or chain field counts as a cut", () => {
  const inputExceedsCap = extractFn("inputExceedsCap");
  assert.equal(inputExceedsCap("", "x".repeat(5000), 4000, 0, 0), true);
  assert.equal(inputExceedsCap("", "x".repeat(400), 300, 0, 0), true);
});

test("typing one more character at the cap counts as a cut", () => {
  const inputExceedsCap = extractFn("inputExceedsCap");
  assert.equal(inputExceedsCap("x".repeat(4000), "y", 4000, 4000, 4000), true);
  assert.equal(inputExceedsCap("x".repeat(300), "y", 300, 300, 300), true);
});

test("input that fits, fills exactly, or replaces a selection is not a cut", () => {
  const inputExceedsCap = extractFn("inputExceedsCap");
  assert.equal(inputExceedsCap("short", " text", 4000, 5, 5), false);
  assert.equal(inputExceedsCap("x".repeat(3999), "y", 4000, 3999, 3999), false);
  assert.equal(inputExceedsCap("x".repeat(4000), "y", 4000, 10, 11), false);
  assert.equal(inputExceedsCap("x".repeat(4000), "", 4000, 4000, 4000), false);
});

test("paste and typing are both watched on the way in", () => {
  assert.ok(surfaceSrc.includes("onPaste:"), "paste handler in cutHandlers");
  assert.ok(surfaceSrc.includes("onBeforeInput:"), "beforeinput handler in cutHandlers");
  assert.ok(surfaceSrc.includes("clipboardData"), "paste reads the clipboard text");
});

test("all four claim and chain fields carry the cut watch", () => {
  const watches = surfaceSrc.match(/\{\.\.\.cutHandlers\(/g) || [];
  assert.equal(watches.length, 4, "cutHandlers spread count " + watches.length);
  assert.ok(surfaceSrc.includes("cutHandlers(s.statement, STATEMENT_CAP"), "chain statement");
  assert.ok(surfaceSrc.includes("cutHandlers(s.source ? s.source.doi : \"\", DOI_CAP"), "chain DOI");
  assert.ok(surfaceSrc.includes("cutHandlers(claimForm.statement, STATEMENT_CAP"), "claim statement");
  assert.ok(surfaceSrc.includes("cutHandlers(claimForm.doi, DOI_CAP"), "claim DOI");
});

test("the note renders by the field in chain mode and in claim mode", () => {
  assert.ok(surfaceSrc.includes("cutNotes[i + \":statement\"]"), "chain statement note");
  assert.ok(surfaceSrc.includes("cutNotes[i + \":doi\"]"), "chain DOI note");
  assert.ok(surfaceSrc.includes("claimCutNotes.statement"), "claim statement note");
  assert.ok(surfaceSrc.includes("claimCutNotes.doi"), "claim DOI note");
  assert.ok(surfaceSrc.includes(">Limit</span>"), "note tag");
});

test("the note clears once the field drops back under its cap", () => {
  assert.ok(surfaceSrc.includes("clearCutNote(i + \":statement\")"), "chain statement clears");
  assert.ok(surfaceSrc.includes("clearCutNote(claimIdx + \":doi\")"), "chain DOI clears");
  assert.ok(surfaceSrc.includes("capped.length < cap"), "claim fields clear under cap");
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

/**
 * Afternoon wave Dec 15 2026, lane B pins: Clear everything must
 * empty the in memory composer draft so the next keystroke cannot
 * rewrite the cleared storage key, and the citation import must
 * refuse oversized or unreadable files plainly before any preview
 * or partial apply.
 *
 * Run with: node tests/afternoon-app-dec15.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSrc = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const settingsSrc = readFileSync(join(root, "src/settings.jsx"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

function declChunks(src, names) {
  const ast = parse(src, { sourceType: "module", plugins: ["jsx"] });
  const chunks = [];
  for (const name of names) {
    let found = null;
    for (const node of ast.program.body) {
      const decl = node.type === "ExportNamedDeclaration" ? node.declaration : node;
      if (!decl) continue;
      if (decl.type === "FunctionDeclaration" && decl.id && decl.id.name === name) { found = decl; break; }
      if (decl.type === "VariableDeclaration" && decl.declarations.some((d) => d.id && d.id.name === name)) { found = decl; break; }
    }
    assert.ok(found, `${name} must be declared at top level`);
    chunks.push(src.slice(found.start, found.end));
  }
  return chunks.join("\n");
}
function runInVm(code, exportNames) {
  const js = transformSync(code + `\n;globalThis.__x = { ${exportNames.join(", ")} };`, { loader: "jsx" }).code;
  const context = vm.createContext({});
  vm.runInContext(js, context);
  return context.__x;
}
const helpers = () => runInVm(
  declChunks(appSrc, ["CITATION_IMPORT_MAX_BYTES", "citationImportSizeRefusal", "citationImportMalformedRefusal", "composerDraftClearedElsewhere"]),
  ["CITATION_IMPORT_MAX_BYTES", "citationImportSizeRefusal", "citationImportMalformedRefusal", "composerDraftClearedElsewhere"],
);

/* ── Task 1: the cleared composer draft stays cleared ───────────── */

await test("settings Clear everything is the only settings call to setSessions, with an empty list", () => {
  const calls = settingsSrc.match(/setSessions\(/g) || [];
  assert.equal(calls.length, 1, `expected exactly one setSessions call in settings.jsx, found ${calls.length}`);
  assert.match(settingsSrc, /setSessions\(\[\]\); setSaved\(\[\]\); setHistory\(\[\]\);/,
    "the clear handler no longer empties sessions first");
  assert.match(settingsSrc, /"cb_composer_draft_v1"/, "clear no longer removes the draft key");
});

await test("the app passes settings a sessions setter that empties the composer draft on clear", () => {
  assert.match(appSrc, /const setSessionsFromSettings = \(v\) => \{ setSessions\(v\); if \(Array\.isArray\(v\) && v\.length === 0\) setInput\(""\); \};/,
    "no wrapper empties the in memory draft when settings clears");
  assert.match(appSrc, /setSessions: setSessionsFromSettings,/,
    "SettingsView does not receive the wrapping setter");
});

await test("a draft cleared in another tab empties this tab composer too", () => {
  const { composerDraftClearedElsewhere } = helpers();
  assert.equal(composerDraftClearedElsewhere({ key: "cb_composer_draft_v1", newValue: null }), true);
  assert.equal(composerDraftClearedElsewhere({ key: null, newValue: null }), true, "a full storage clear counts");
  assert.equal(composerDraftClearedElsewhere({ key: "cb_composer_draft_v1", newValue: "new draft" }), false);
  assert.equal(composerDraftClearedElsewhere({ key: "cb_history", newValue: null }), false);
  assert.equal(composerDraftClearedElsewhere(null), false);
  assert.match(appSrc, /window\.addEventListener\("storage", onComposerDraftStorage\)/,
    "no storage listener is wired for the composer draft");
  assert.match(appSrc, /if \(composerDraftClearedElsewhere\(ev\)\) setInput\(""\);/,
    "the storage listener does not empty the composer");
});

await test("clear then next keystroke writes only the new text, never the old draft", () => {
  /* Simulate the shipped sequence: draft held in state and storage,
     settings clear removes the key and calls the wrapped setter,
     the persist effect runs on the emptied input, then one new
     keystroke persists. */
  const store = new Map([["cb_composer_draft_v1", "old unsent question"]]);
  let input = "old unsent question";
  const persist = () => {
    if (input) store.set("cb_composer_draft_v1", input);
    else store.delete("cb_composer_draft_v1");
  };
  const setInput = (v) => { input = v; persist(); };
  const setSessionsFromSettings = (v) => { if (Array.isArray(v) && v.length === 0) setInput(""); };
  store.delete("cb_composer_draft_v1"); // clearWorkspaceLocalRecords
  setSessionsFromSettings([]);
  assert.equal(input, "", "the composer still shows the cleared draft");
  setInput("n"); // next keystroke
  assert.equal(store.get("cb_composer_draft_v1"), "n", "the old draft came back into storage");
});

/* ── Task 2: citation import size cap and honest preview ────────── */

await test("the citation import size cap is sane and its refusal copy is plain", () => {
  const { CITATION_IMPORT_MAX_BYTES, citationImportSizeRefusal } = helpers();
  assert.ok(CITATION_IMPORT_MAX_BYTES >= 1024 * 1024, "cap is too small for a real library export");
  assert.ok(CITATION_IMPORT_MAX_BYTES <= 25 * 1024 * 1024, "cap is too large to protect the parser");
  assert.equal(citationImportSizeRefusal(0), null);
  assert.equal(citationImportSizeRefusal(CITATION_IMPORT_MAX_BYTES), null);
  const refusal = citationImportSizeRefusal(CITATION_IMPORT_MAX_BYTES + 1);
  assert.ok(typeof refusal === "string" && refusal.length > 0, "oversized files get no refusal");
  assert.match(refusal, /Nothing was imported\./, "refusal does not say nothing was imported");
  assert.doesNotMatch(refusal, /[-‐-―]/, "refusal copy carries a dash character");
  assert.equal(citationImportSizeRefusal(undefined), null, "a missing size must not refuse a readable file");
});

await test("size is checked before the file is read, and the read text is checked too", () => {
  const handler = appSrc.slice(appSrc.indexOf("const f = e.target.files?.[0];"));
  const sizeCheck = handler.indexOf("citationImportSizeRefusal(f.size)");
  const read = handler.indexOf("await f.text()");
  assert.ok(sizeCheck !== -1, "the chosen file size is never checked");
  assert.ok(read !== -1 && sizeCheck < read, "the file is read before its size is checked");
  assert.match(handler, /citationImportSizeRefusal\(text\.length\)/,
    "the read text length is never checked against the cap");
});

await test("a file with no readable papers is refused before preview, nothing half applies", () => {
  assert.match(appSrc, /if \(!result \|\| !Array\.isArray\(result\.papers\) \|\| result\.papers\.length === 0\) \{/,
    "an empty or malformed parse still reaches the preview");
  assert.match(appSrc, /toast\("No papers could be read from that file\. Nothing was imported\.", \{ tone: "error" \}\);/,
    "the zero paper refusal copy is missing");
  const handler = appSrc.slice(appSrc.indexOf("const f = e.target.files?.[0];"));
  assert.ok(handler.indexOf("result.papers.length === 0") < handler.indexOf("setImportPreview(result)"),
    "preview is set before the zero paper check");
});

await test("a crafted unbalanced BibTeX file is refused before the quadratic parse", () => {
  const { citationImportMalformedRefusal } = helpers();
  const crafted = "@article{k, title={x}\n".repeat(500);
  const refusal = citationImportMalformedRefusal(crafted);
  assert.ok(typeof refusal === "string" && refusal.includes("Nothing was imported."),
    "unbalanced entries are not refused");
  assert.doesNotMatch(refusal, /[-\u2010-\u2015]/, "refusal copy carries a dash character");
  const legit = "@article{k, title={A study (part 1) of {DNA}}, author={Doe, J}, year={2020}}\n".repeat(50);
  assert.equal(citationImportMalformedRefusal(legit), null, "a balanced library export is refused");
  const oneBroken = legit + "@article{last, title={Missing its close}\n";
  assert.equal(citationImportMalformedRefusal(oneBroken), null,
    "one broken entry at the end must still reach the parser, which skips it");
  const ris = "TY  - JOUR\nTI  - A title (with a stray paren\nER  - \n".repeat(50);
  assert.equal(citationImportMalformedRefusal(ris), null, "RIS text is judged by BibTeX brace rules");
  assert.match(appSrc, /citationImportMalformedRefusal\(text\)/,
    "the handler never runs the malformed check");
  const handler = appSrc.slice(appSrc.indexOf("const f = e.target.files?.[0];"));
  assert.ok(handler.indexOf("citationImportMalformedRefusal(text)") < handler.indexOf("mod.importCitations(text)"),
    "the parser runs before the malformed check");
});

await test("busy state always resets and a failed confirm says nothing was imported", () => {
  const modal = appSrc.slice(appSrc.indexOf("{/* Citation import modal"));
  assert.equal((modal.match(/\} finally \{/g) || []).length >= 2, true,
    "the import handlers do not reset busy state in a finally block");
  assert.match(modal, /toast\("Import failed\. Nothing was imported\. Try again\.", \{ tone: "error" \}\);/,
    "a failed confirm does not say nothing was imported");
  assert.match(modal, /const \{ merged, added \} = mod\.mergeCitationPapers\(saved, selected\);\s*setSaved\(merged\);/,
    "the merge no longer applies as one state write");
});

await test("preview surfaces the entry cap note and duplicate imports say so plainly", () => {
  assert.match(appSrc, /importPreview\.errors\.find\(\(e\) => e\.includes\("Only the first"\)\) \|\| importPreview\.errors\[0\]/,
    "the preview can hide the entry cap note behind another error");
  assert.match(appSrc, /Those papers are already in your library\. Nothing new was imported\./,
    "importing only duplicates still claims success");
});

await test("no dash characters in the new import copy", () => {
  for (const copy of [
    "No papers could be read from that file. Nothing was imported.",
    "Import failed. Nothing was imported. Try again.",
    "Those papers are already in your library. Nothing new was imported.",
  ]) assert.doesNotMatch(copy, /[-‐-―]/);
  assert.ok(appSrc.includes("Nothing was imported."), "new copy is not in the app");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

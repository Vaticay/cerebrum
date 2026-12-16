/**
 * Evening wave Dec 15 2026, lane G pins (integration residuals).
 *
 * Lane A residual: RIS authors import in canonical First Last shape,
 * and the older import test expects that shape.
 * Lane C residual: settings Clear everything clears the document
 * shelf through clearDocStore, never removeItem, and a false return
 * joins the failure copy. The copy names documents as cleared, not
 * kept, because that is what the button now does.
 * Lane B residual: production away lines cannot carry a nonstring
 * title to React, whichever stored record the title came from.
 *
 * Run with: node tests/evening-integration-dec15.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const settingsSrc = readFileSync(join(root, "src/settings.jsx"), "utf8");
const importTestSrc = readFileSync(join(root, "tests/import-citations.mjs"), "utf8");
const { parseRIS } = await import(join(root, "src/importCitations.js"));
const away = await import(join(root, "src/desk/awayChanges.js"));
const docReader = await import(join(root, "src/docReader.js"));

let passed = 0;
let failed = 0;
const t = (name, fnc) => {
  try { fnc(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}: ${e.message}`); }
};

/* Settings helpers are extracted the way the afternoon settings pins
   extract them, since settings.jsx is a component module. */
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
    assert.ok(found, `${name} must be declared at top level in settings.jsx`);
    chunks.push(src.slice(found.start, found.end));
  }
  return chunks.join("\n");
}
function settingsHelpers() {
  const names = ["WORKSPACE_INBOX_DRAFTS_KEY", "WORKSPACE_INBOX_OUTBOX_KEY", "WORKSPACE_LEARN_KEYS",
    "WORKSPACE_BENCH_KEYS", "WORKSPACE_DERIVE_KEY", "WORKSPACE_AWAY_KEY",
    "clearWorkspaceDocuments", "clearEverythingFailureCopy"];
  const code = declChunks(settingsSrc, names);
  const js = transformSync(code + "\n;globalThis.__x = { clearWorkspaceDocuments, clearEverythingFailureCopy };",
    { loader: "jsx" }).code;
  const context = vm.createContext({ clearDocStore: () => true, DOCMODE_STORE_KEY: "cb_docmode_docs_v1" });
  vm.runInContext(js, context);
  return context.__x;
}
const region = (src, from, to) => {
  const a = src.indexOf(from);
  assert.ok(a > -1, `region start missing: ${from}`);
  const b = src.indexOf(to, a);
  assert.ok(b > a, `region end missing: ${to}`);
  return src.slice(a, b);
};
const plain = (v) => JSON.parse(JSON.stringify(v));

/* 1. Canonical author shape, module and the older pin file. */
t("RIS authors import as First Last per person", () => {
  const { papers, errors } = parseRIS(
    "TY  - JOUR\nAU  - Jiang, F.\nAU  - Doudna, J. A.\nTI  - A paper\nER  -\n\n" +
    "TY  - BOOK\nA1  - Doe, Jane\nT1  - A book\nER  - ");
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(papers[0].authors, "F. Jiang, J. A. Doudna");
  assert.equal(papers[1].authors, "Jane Doe");
});
t("the import citations pin file expects the canonical shape", () => {
  assert.ok(importTestSrc.includes('papers[0].authors, "F. Jiang, J. A. Doudna"'),
    "stale shredded expectation still in tests/import-citations.mjs");
  assert.ok(importTestSrc.includes('papers[1].authors, "Jane Doe"'),
    "stale shredded expectation still in tests/import-citations.mjs");
  assert.ok(!importTestSrc.includes('"Jiang, F., Doudna, J. A."'));
  assert.ok(!importTestSrc.includes('papers[1].authors, "Doe, Jane"'));
});

/* 2. Clear everything and the document shelf. */
t("the document clear reports its key only when the clear fails", () => {
  const { clearWorkspaceDocuments } = settingsHelpers();
  assert.deepEqual(plain(clearWorkspaceDocuments(() => true)), []);
  assert.deepEqual(plain(clearWorkspaceDocuments(() => false)), ["cb_docmode_docs_v1"]);
  assert.deepEqual(plain(clearWorkspaceDocuments(() => { throw new Error("refused"); })),
    ["cb_docmode_docs_v1"]);
});
t("a failed document clear is named in the failure copy, with no dashes", () => {
  const { clearEverythingFailureCopy } = settingsHelpers();
  const copy = clearEverythingFailureCopy(["cb_docmode_docs_v1"]);
  assert.ok(copy && copy.includes("your documents"), `copy does not name documents: ${copy}`);
  assert.ok(!copy.startsWith("Cleared. Your library"), "failure copy claims a full clear");
  assert.ok(!/[-‐-―]/.test(copy), `dash in failure copy: ${copy}`);
  const both = clearEverythingFailureCopy(["cb_docmode_docs_v1", "cerebrum-bench-sessions"]);
  assert.ok(both.includes("your documents") && both.includes("Bench"), both);
  assert.equal(clearEverythingFailureCopy([]), null);
});
t("settings wires clearDocStore into Clear everything, never removeItem on the shelf key", () => {
  assert.ok(/import \{[^}]*clearDocStore[^}]*\} from "\.\/docReader\.js"/.test(settingsSrc),
    "settings does not import clearDocStore from docReader");
  const body = region(settingsSrc, '<Dialog label="Clear all data"', ">Clear everything<");
  assert.ok(body.includes("clearWorkspaceDocuments()"),
    "the Clear everything handler never clears the document shelf");
  assert.ok(body.includes("clearEverythingFailureCopy(failed)"),
    "the handler does not fold failures into the failure copy");
  assert.ok(!settingsSrc.includes('removeItem("cb_docmode_docs_v1")') &&
    !settingsSrc.includes("removeItem(DOCMODE_STORE_KEY)"),
    "the shelf key is removed directly, so a stale tab save would resurrect it");
});
t("the clear copy names documents as cleared, not kept", () => {
  const body = region(settingsSrc, '<Dialog label="Clear all data"', ">Clear everything<");
  assert.ok(body.includes("documents you opened in this browser"),
    "the dialog does not name documents in what it clears");
  assert.ok(!body.includes("documents, and this device"),
    "the dialog still promises documents are kept");
  const footer = region(settingsSrc, '<Section title="Erase"', "</Section>");
  assert.ok(footer.includes("documents you opened in this browser"),
    "the Erase footer does not name documents in what it clears");
  assert.ok(!footer.includes("documents, and device encryption keys are kept"),
    "the Erase footer still promises documents are kept");
  for (const line of [
    "documents you opened in this browser",
  ]) assert.ok(!/[-‐-―]/.test(line), `dash in copy: ${line}`);
});
t("clearDocStore empties the shelf and a stale save cannot resurrect it", () => {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
  try {
    const stale = { docs: { fp1: { title: "Kept paper", text: "words", updatedAt: 1000 } }, lastOpened: "fp1" };
    assert.equal(docReader.saveDocStore(stale), true);
    assert.equal(docReader.clearDocStore(), true);
    assert.deepEqual(Object.keys(docReader.loadDocStore().docs), []);
    assert.equal(docReader.saveDocStore(stale), true);
    assert.deepEqual(Object.keys(docReader.loadDocStore().docs), [],
      "a stale tab save brought the cleared document back");
  } finally {
    delete globalThis.localStorage;
  }
});

/* 3. Away line titles. */
const retraction = (over) => ({
  id: 1, doi: "10.1234/abc", kind: "retraction", afterState: "retracted",
  changedAt: Date.UTC(2026, 11, 1, 12),
  detail: { namedBy: ["PubPeer"] },
  ...over,
});
const claimBroken = (over) => ({
  id: 2, doi: "10.1234/abc", kind: "claim_state", afterState: "broken",
  changedAt: Date.UTC(2026, 11, 1, 12),
  detail: { afterCounts: { supporting: 0, contradicting: 2, mentioning: 0 } },
  ...over,
});
t("a saved paper with a nonstring title cannot put an object on the line", () => {
  for (const bad of [{ x: 1 }, ["Bad"], 42, null, undefined, "   "]) {
    const lines = away.buildAwayLines([retraction({})],
      { saved: [{ doi: "10.1234/abc", title: bad }] }, []);
    assert.equal(lines.length, 1, String(bad));
    assert.equal(typeof lines[0].title, "string", `title is not a string for ${JSON.stringify(bad)}`);
    assert.equal(lines[0].title, "Held work");
    assert.ok(!lines[0].material.includes("[object Object]"), lines[0].material);
    assert.ok(lines[0].material.includes("the paper under this work"), lines[0].material);
  }
});
t("a working and its claim paper with nonstring titles fall back in words", () => {
  const doc = {
    title: { x: 1 },
    steps: [{ id: "s1", statement: "Sugar raises activity.", source: { doi: "10.1234/abc", title: ["Bad"] } }],
  };
  const lines = away.buildAwayLines([claimBroken({})], { doc, saved: [] }, []);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].title, "Your working");
  assert.ok(!lines[0].material.includes("[object Object]"), lines[0].material);
  const retracted = away.buildAwayLines([retraction({})], { doc, saved: [] }, []);
  assert.equal(retracted[0].title, "Your working");
  assert.ok(retracted[0].material.includes("the paper under this work"), retracted[0].material);
});
t("a readable saved title still leads when the working title is corrupt", () => {
  const doc = {
    title: 42,
    steps: [{ id: "s1", statement: "A claim.", source: { doi: "10.1234/abc", title: null } }],
  };
  const lines = away.buildAwayLines([claimBroken({})],
    { doc, saved: [{ doi: "10.1234/abc", title: "  Real paper  " }] }, []);
  assert.equal(lines[0].title, "Your working");
  const savedOnly = away.buildAwayLines([retraction({})],
    { saved: [{ doi: "10.1234/abc", title: "  Real paper  " }] }, []);
  assert.equal(savedOnly[0].title, "Real paper");
  assert.ok(savedOnly[0].material.includes("Real paper"), savedOnly[0].material);
});
t("a nonstring claim statement is not quoted as object text", () => {
  const doc = {
    title: "My working",
    steps: [{ id: "s1", statement: { x: 1 }, source: { doi: "10.1234/abc", title: "Real paper" } }],
  };
  const lines = away.buildAwayLines([claimBroken({})], { doc, saved: [] }, []);
  assert.equal(lines[0].title, "My working");
  assert.ok(!lines[0].material.includes("[object Object]"), lines[0].material);
  assert.ok(lines[0].material.includes("2 contradicting, 0 supporting"), lines[0].material);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);

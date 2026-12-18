/* Afternoon wave Dec 18 2026, lane B: client history identity.
 *
 * H2 vault investigations lost their id on reopen, so one delete wiped
 *    every vault entry. The payload now carries id, kept and
 *    lastOpened, unlock falls back to the row id for old payloads, and
 *    ledger identity actions refuse an undefined id.
 * H3 guest history and saved papers vanished silently when signing
 *    into an account that already held work. A fresh sign in now
 *    merges guest work into the account list with an empty base.
 * M1 history merge identity was title plus ts plus first question, so
 *    a rename on one side and a follow up on the other duplicated the
 *    investigation. Identity is the first turn id now, with the old
 *    content key as fallback for entries that carry no turn id.
 * L2 the ledger accession hashed the churning row id. It hashes the
 *    first turn id now, and dates from the first turn.
 *
 * The vault payload, unlock rebuild and accession memo are extracted
 * from the real src/CerebrumApp.jsx and run. The merge helper is the
 * real src/librarySync.js. handleAuthed wiring and the ledger guards
 * live in JSX, so those are pinned by source shape.
 *
 * Run with: node tests/afternoon-history-identity-dec18.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { parse } from "@babel/parser";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSrc = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");
const { mergeLibraryLists, libraryItemKey } = await import(join(root, "src/librarySync.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

/* Pull one named const declarator out of the app source, wherever it
   sits inside the component, and return its source text. */
const ast = parse(appSrc, { sourceType: "module", plugins: ["jsx"] });
function declaratorSource(name) {
  let found = null;
  const walk = (node) => {
    if (!node || typeof node !== "object" || found) return;
    if (node.type === "VariableDeclarator" && node.id && node.id.name === name && node.init) {
      found = appSrc.slice(node.init.start, node.init.end);
      return;
    }
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object" && v.type) walk(v);
    }
  };
  walk(ast.program);
  assert.ok(found, `${name} not found in src/CerebrumApp.jsx`);
  return found;
}
const evalWith = (src, scope) => {
  const names = Object.keys(scope);
  return new Function(...names, `return (${src});`)(...names.map((n) => scope[n]));
};

/* ── M1: merge identity is the first turn id ─────────────────────── */

await test("M1 history key ignores title and ts when a first turn id exists", () => {
  const a = libraryItemKey("history", { id: "row1", title: "Coffee", ts: 100, turns: [{ id: 42, q: "Does coffee help?" }] });
  const b = libraryItemKey("history", { id: "row9", title: "Coffee renamed", ts: 999, turns: [{ id: 42, q: "Does coffee help?" }, { id: 43, q: "More?" }] });
  assert.equal(a, b);
  const c = libraryItemKey("history", { id: "row2", title: "Coffee", ts: 100, turns: [{ id: 77, q: "Does coffee help?" }] });
  assert.notEqual(a, c, "a different first turn is a different investigation");
});

await test("M1 rename on one side and follow up on the other merge to one copy", () => {
  const base = [{ id: "hist_1", title: "Coffee", ts: 100, turns: [{ id: 42, q: "Does coffee help?" }] }];
  const local = [{ id: "hist_1", title: "Coffee", ts: 200, turns: [{ id: 42, q: "Does coffee help?" }, { id: 43, q: "And sleep?" }] }];
  const server = [{ id: "hist_9", title: "Coffee renamed", ts: 100, turns: [{ id: 42, q: "Does coffee help?" }] }];
  const merged = mergeLibraryLists("history", base, local, server);
  assert.equal(merged.length, 1, `expected one investigation, got ${merged.length}`);
  assert.equal(merged[0].turns.length, 2, "the local follow up survives");
});

await test("M1 both sides adding follow ups merge to one copy, not two", () => {
  const base = [{ id: "hist_1", title: "Coffee", ts: 100, turns: [{ id: 42, q: "Does coffee help?" }] }];
  const local = [{ id: "hist_1", title: "Coffee", ts: 200, turns: [{ id: 42, q: "Does coffee help?" }, { id: 43, q: "Local follow up?" }] }];
  const server = [{ id: "hist_9", title: "Coffee", ts: 300, turns: [{ id: 42, q: "Does coffee help?" }, { id: 44, q: "Server follow up?" }] }];
  const merged = mergeLibraryLists("history", base, local, server);
  assert.equal(merged.length, 1, `expected one investigation, got ${merged.length}`);
});

await test("M1 entries with no first turn id keep the old content key", () => {
  const a = libraryItemKey("history", { title: "Coffee", ts: 100, turns: [{ q: "Does coffee help?" }] });
  const b = libraryItemKey("history", { id: "row9", title: " coffee ", ts: 100, turns: [{ q: "Does coffee help?" }] });
  assert.equal(a, b);
  const noTurns = libraryItemKey("history", { title: "Coffee", ts: 100, turns: [] });
  assert.ok(noTurns, "an entry with no turns still keys");
  const base = [{ id: "hist_1", title: "Coffee", ts: 100, turns: [{ q: "Does coffee help?" }] }];
  const local = [{ id: "hist_1", title: "Coffee", ts: 100, turns: [{ q: "Does coffee help?" }] }];
  const server = [{ id: "hist_9", title: "Coffee", ts: 100, turns: [{ q: "Does coffee help?" }] }];
  assert.equal(mergeLibraryLists("history", base, local, server).length, 1);
});

/* ── H3: guest work merges into a nonempty account ───────────────── */

await test("H3 empty base merge keeps guest and account history, deduped by first turn", () => {
  const guest = [
    { id: "h42", title: "Guest ask", ts: 200, turns: [{ id: 42, q: "Guest question?" }] },
    { id: "h7", title: "Shared", ts: 150, turns: [{ id: 7, q: "Shared question?" }] },
  ];
  const account = [
    { id: "hist_9", title: "Shared", ts: 100, turns: [{ id: 7, q: "Shared question?" }] },
    { id: "hist_8", title: "Account ask", ts: 90, turns: [{ id: 8, q: "Account question?" }] },
  ];
  const merged = mergeLibraryLists("history", [], guest, account);
  assert.deepEqual(merged.map((h) => h.title).sort(), ["Account ask", "Guest ask", "Shared"]);
});

await test("H3 empty base merge keeps guest and account saved papers, deduped", () => {
  const guest = [{ title: "Guest paper", doi: "10.1/guest" }, { title: "Shared paper", doi: "10.1/shared" }];
  const account = [{ title: "Shared paper", doi: "10.1/shared" }, { title: "Account paper", doi: "10.1/account" }];
  const merged = mergeLibraryLists("saved", [], guest, account);
  assert.deepEqual(merged.map((p) => p.title).sort(), ["Account paper", "Guest paper", "Shared paper"]);
});

await test("H3 handleAuthed merges guest work on a fresh sign in instead of replacing it", () => {
  const start = appSrc.indexOf("async function handleAuthed");
  const end = appSrc.indexOf("// Restores an existing session on load.");
  assert.ok(start > 0 && end > start, "handleAuthed region not found");
  const region = appSrc.slice(start, end);
  assert.match(region, /mergeLibraryLists\("history", \[\], history, mapped\)/,
    "guest history is not merged into the account list with an empty base");
  assert.match(region, /mergeLibraryLists\("saved", \[\],/,
    "guest saved papers are not merged into the account list with an empty base");
  assert.match(region, /checkImport && serverHist\.length > 0 && history\.length > 0/,
    "the history merge must run only on a fresh sign in, never on session restore");
  assert.match(region, /checkImport && serverSaved\.length > 0 && saved\.length > 0/,
    "the saved merge must run only on a fresh sign in, never on session restore");
  /* The base snapshot stays the account list, so the debounced push
     sees the merged list as a change and uploads it against the
     account revision instead of treating it as already synced. */
  assert.match(region, /libraryBaseRef\.current\.history\.items = mapped/);
  assert.match(region, /libraryBaseRef\.current\.saved\.items = mapped/);
});

/* ── H2: vault payload and unlock rebuild carry identity ─────────── */

const zkInvPayload = evalWith(declaratorSource("zkInvPayload"), {});
await test("H2 vault payload carries id, kept and lastOpened", () => {
  const payload = zkInvPayload({
    id: "h42", zkId: "inv_9", zkRev: 3, title: "Coffee", ts: 100,
    turns: [{ id: 42, q: "Does coffee help?" }], allSources: [],
    templatePlan: null, kept: true, lastOpened: 555,
  });
  assert.equal(payload.id, "h42");
  assert.equal(payload.kept, true);
  assert.equal(payload.lastOpened, 555);
  assert.equal(payload.zkId, undefined, "vault bookkeeping stays out of the payload");
});

function runApplyVaultItems(rows) {
  const out = {};
  const scope = {
    zkRevRef: { current: new Map() },
    zkLastPushedIds: { current: null },
    zkFpRef: { current: new Map() },
    zkFingerprint: (row) => JSON.stringify(row.payload),
    zkPaperPayload: (s) => s,
    zkInvPayload,
    setSaved: (v) => { out.saved = v; },
    setHistory: (v) => { out.history = v; },
    setCollections: (v) => { out.collections = v; },
    toast: () => {},
  };
  const applyVaultItems = evalWith(declaratorSource("applyVaultItems"), scope);
  applyVaultItems(null, rows, []);
  return out;
}

await test("H2 unlock restores the payload id and heals old payloads from the row id", () => {
  const out = runApplyVaultItems([
    { id: "inv_a", kind: "investigation", rev: 1, payload: { id: "h42", title: "New shape", ts: 100, turns: [{ id: 42, q: "Q?" }], allSources: [], kept: true, lastOpened: 555 } },
    { id: "inv_b", kind: "investigation", rev: 1, payload: { title: "Old shape", ts: 90, turns: [{ id: 7, q: "Q2?" }], allSources: [] } },
    { id: "inv_c", kind: "investigation", rev: 1, payload: { title: "Old shape two", ts: 80, turns: [{ id: 8, q: "Q3?" }], allSources: [] } },
  ]);
  assert.equal(out.history.length, 3);
  assert.equal(out.history[0].id, "h42", "payload id wins");
  assert.equal(out.history[0].kept, true);
  assert.equal(out.history[0].lastOpened, 555);
  assert.equal(out.history[1].id, "inv_b", "a payload with no id falls back to the row id");
  assert.equal(out.history[2].id, "inv_c");
  /* The delete that used to wipe the vault list now removes one. */
  const afterDelete = out.history.filter((x) => x.id !== out.history[1].id);
  assert.equal(afterDelete.length, 2);
});

await test("H2 ledger identity actions refuse an undefined id", () => {
  assert.ok(!appSrc.includes("onClick={() => { setHistory((prev) => prev.filter((x) => x.id !== h.id))"),
    "an unguarded delete filter still matches every undefined id");
  assert.match(appSrc, /h\.id == null \? prev : prev\.filter\(\(x\) => x\.id !== h\.id\)/,
    "ledger delete is not guarded against an undefined id");
  assert.match(appSrc, /if \(v && h\.id != null && !refuseHistoryChange\(\)\) setHistory\(\(prev\) => prev\.map\(\(x\) => x\.id === h\.id/,
    "ledger rename is not guarded against an undefined id");
  assert.match(appSrc, /entry\.id == null \? prev : prev\.map\(\(x\) => x\.id === entry\.id/,
    "open lastOpened stamp is not guarded against an undefined id");
  assert.match(appSrc, /if \(h\.id == null \|\| refuseHistoryChange\(\)\) return;/,
    "library remove is not guarded against an undefined id");
});

/* ── L2: accession keyed on the first turn id ────────────────────── */

await test("L2 accession survives row id churn, rename and a follow up ts bump", () => {
  const day = new Date(2026, 11, 1, 12, 0, 0).getTime();
  const history = [
    { id: "hist_1", title: "Coffee", ts: day, turns: [{ id: 42, ts: day, q: "Does coffee help?" }] },
    { id: "hist_99", title: "Coffee renamed", ts: day + 86400000 * 3, turns: [{ id: 42, ts: day, q: "Does coffee help?" }, { id: 43, q: "More?" }] },
    { id: "hist_2", title: "Tea", ts: day, turns: [{ id: 77, ts: day, q: "Does tea help?" }] },
    { title: "No id at all", ts: day, turns: [{ id: 88, ts: day, q: "Orphan?" }] },
  ];
  const accessionById = evalWith(declaratorSource("accessionById"), {
    useMemo: (fn) => fn(),
    history,
  });
  assert.ok(accessionById.get("hist_1"), "accession missing");
  assert.equal(accessionById.get("hist_1"), accessionById.get("hist_99"),
    "the same first turn must carry the same accession across a sync round trip");
  assert.notEqual(accessionById.get("hist_1"), accessionById.get("hist_2"));
  assert.ok(!accessionById.has(undefined), "an entry with no id must not claim the undefined key");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

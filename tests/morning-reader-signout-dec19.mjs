/**
 * Morning wave Dec 19 2026, Lane C: Reader hunt item H1.
 *
 * Sign out and account deletion left the whole document shelf in
 * this browser, and opening Documents handed the next person the
 * last document with its summary, questions, and marks. Both paths
 * must clear the shelf through clearDocStore, which tombstones
 * every document, and a refused clear must be named in a toast the
 * way Clear everything names it. The Settings copy must tell the
 * truth: documents on this browser are removed, Nova progress
 * stays on this browser.
 *
 * Guest ruling pinned here: the shelf carries no owner, so sign
 * out clears the whole shelf, including documents first opened as
 * a guest before signing in. Documents opened as a guest and never
 * followed by a sign in are untouched, because sign out is the
 * only trigger and a guest has no session to end.
 *
 * Source shape for the JSX paths, real docReader store functions
 * against a stub localStorage for the clear itself.
 *
 * Run with: node tests/morning-reader-signout-dec19.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSrc = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const settingsSrc = readFileSync(join(root, "src/settings.jsx"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push(name); console.log("FAIL " + name + "\n     " + String((e && e.message) || e)); }
}
const noDashes = (s) => !/[-–—]/.test(s);

function sliceBetween(src, startNeedle, endNeedle) {
  const start = src.indexOf(startNeedle);
  assert.notEqual(start, -1, "missing start: " + startNeedle);
  const end = src.indexOf(endNeedle, start);
  assert.notEqual(end, -1, "missing end after " + startNeedle + ": " + endNeedle);
  return src.slice(start, end);
}
const signOutBody = sliceBetween(appSrc, "async function signOut() {", "// Deletion is real");
const deletedBody = sliceBetween(appSrc, "function onAccountDeleted() {", "// The composer draft survives");

function documentToast(body) {
  const m = body.match(/toast\("([^"]*documents[^"]*)", \{ tone: "error" \}\)/);
  assert.ok(m, "no error toast naming the documents");
  return m[1];
}

await test("H1: CerebrumApp imports clearDocStore from docReader", () => {
  const imp = sliceBetween(appSrc, "import {", '} from "./docReader.js";');
  assert.ok(/\bclearDocStore\b/.test(imp), "clearDocStore is not imported");
});

for (const [label, body] of [["signOut", signOutBody], ["onAccountDeleted", deletedBody]]) {
  await test("H1: " + label + " clears the shelf through clearDocStore, never removeItem", () => {
    assert.ok(body.includes("clearDocStore()"), label + " never calls clearDocStore");
    assert.ok(!body.includes("cb_docmode_docs_v1"), label + " touches the shelf key directly");
    assert.ok(!/removeItem\(DOCMODE_STORE_KEY\)/.test(body), label + " removes the shelf key instead of tombstoning");
  });

  await test("H1: " + label + " names a refused clear in an error toast, no dashes", () => {
    const copy = documentToast(body);
    assert.ok(/would not remove your documents/.test(copy), "toast does not name the refused removal: " + copy);
    assert.ok(/still here/.test(copy), "toast does not say the documents are still here: " + copy);
    assert.ok(noDashes(copy), "toast copy carries a dash character: " + copy);
    assert.ok(/if \(!clearDocStore\(\)\)/.test(body) || /clearDocStore\(\) === false/.test(body),
      label + " does not check the boolean clear result");
  });
}

await test("H1: signOut clears after landing on search, past the Reader unmount flush", () => {
  const viewAt = signOutBody.indexOf('setView("search")');
  const clearAt = signOutBody.indexOf("clearDocStore()");
  assert.notEqual(viewAt, -1, "signOut no longer lands on search");
  assert.notEqual(clearAt, -1, "signOut never clears the shelf");
  assert.ok(clearAt > viewAt, "shelf clears before the Reader unmounts, so its flush can save the open document back");
  const between = signOutBody.slice(viewAt, clearAt);
  assert.ok(/await new Promise/.test(between) && /setTimeout/.test(between),
    "no tick wait between landing on search and clearing, so the unmount flush can land after the clear");
});

await test("H1: signOut comment states the guest ruling in plain words", () => {
  assert.ok(/guest/i.test(signOutBody), "signOut never mentions guest documents");
  assert.ok(/whole\s+shelf/i.test(signOutBody), "signOut does not say the whole shelf goes");
});

await test("H1: every sign out and deletion path funnels through the two cleared functions", () => {
  const srcFiles = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (/\.(js|jsx)$/.test(entry.name)) srcFiles.push(p);
    }
  };
  walk(join(root, "src"));
  let logoutCalls = 0;
  let deleteCalls = 0;
  for (const file of srcFiles) {
    const src = readFileSync(file, "utf8");
    logoutCalls += src.split('apiAuth("logout"').length - 1;
    deleteCalls += src.split('apiAuth("delete-account"').length - 1;
  }
  assert.equal(logoutCalls, 1, "a second logout call exists outside signOut");
  assert.equal(deleteCalls, 1, "a second delete account call exists outside Settings");
  assert.ok(settingsSrc.includes("onAccountDeleted(); close();"),
    "Settings deletion no longer runs onAccountDeleted");
  assert.ok(appSrc.includes("onSignOut={signOut}"), "a sign out control is not wired to signOut");
  assert.ok(appSrc.includes("onSignOut: signOut"), "Settings sign out is not wired to signOut");
});

await test("H1: Settings sign out copy says documents are removed and Nova progress stays, no dashes", () => {
  const m = settingsSrc.match(/<Row label="Sign out" desc="([^"]*)"/);
  assert.ok(m, "sign out row desc not found");
  assert.ok(/documents on this browser are removed/.test(m[1]),
    "sign out desc does not say documents are removed: " + m[1]);
  assert.ok(/Nova progress stays on this browser/.test(m[1]),
    "sign out desc does not say Nova progress stays: " + m[1]);
  assert.ok(noDashes(m[1]), "sign out desc carries a dash character: " + m[1]);
});

await test("H1: deletion dialog says documents are removed and Nova progress stays, no dashes", () => {
  const dialog = sliceBetween(settingsSrc, '<Dialog label="Delete account"', "Keep my account");
  const paras = [...dialog.matchAll(/<p[^>]*>\s*([\s\S]*?)\s*<\/p>/g)].map((m) => m[1].replace(/\s+/g, " "));
  const first = paras[0] || "";
  assert.ok(/documents you opened in this browser are removed/.test(first),
    "deletion dialog does not say documents are removed: " + first);
  assert.ok(/Nova progress lives in this browser/.test(first) && /stays in this browser/.test(first),
    "deletion dialog does not say Nova progress stays: " + first);
  assert.ok(noDashes(first), "deletion dialog copy carries a dash character: " + first);
});

// Real store behaviour: the clear both paths now call.
const { clearDocStore, loadDocStore, saveDocStore, DOCMODE_STORE_KEY } =
  await import(join(root, "src/docReader.js"));

function stubStorage(seed, refuseWrites) {
  const map = new Map(Object.entries(seed || {}));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { if (refuseWrites) throw new Error("refused"); map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

await test("H1 real: clearDocStore empties the shelf, drops lastOpened, and tombstones", () => {
  const shelf = {
    docs: { abc123: { title: "Draft", text: "secret draft", updatedAt: 1000 } },
    lastOpened: "abc123",
  };
  globalThis.localStorage = stubStorage({ [DOCMODE_STORE_KEY]: JSON.stringify(shelf) });
  assert.equal(clearDocStore(), true);
  const after = loadDocStore();
  assert.deepEqual(after.docs, {});
  assert.equal(after.lastOpened, null);
  assert.ok(after.deleted && after.deleted.abc123 >= 1000, "no tombstone for the cleared document");
  // A stale tab saving its pre clear snapshot cannot bring it back.
  saveDocStore(shelf);
  assert.deepEqual(loadDocStore().docs, {}, "stale save resurrected the cleared document");
});

await test("H1 real: a refused clear returns false so the toast can name it", () => {
  const shelf = { docs: { abc123: { title: "Draft", text: "secret draft", updatedAt: 1000 } }, lastOpened: "abc123" };
  globalThis.localStorage = stubStorage({ [DOCMODE_STORE_KEY]: JSON.stringify(shelf) }, true);
  assert.equal(clearDocStore(), false);
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

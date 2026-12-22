/**
 * Evening wave Dec 19 2026, Lane D: afternoon hunt item L4.
 *
 * Checker work lives only in this browser under the derive store
 * key. Sign out and account deletion cleared documents and named
 * them, and named Nova progress staying, but the checker working
 * stayed unnamed, so the next person on a shared device found the
 * last account holder steps, claim, and broken record. A working
 * is user writing, so it follows the documents rule: both paths
 * clear it through the same helper Clear everything uses, both
 * copy spots name the checker steps before it happens, and a
 * refused clear is named in a toast. Nova progress stays exactly
 * as it was.
 *
 * Claim form storage check, done before writing this suite: claim
 * mode keeps its form in component state only and writes no
 * storage key. A chain claim lives inside the derive store, so
 * clearing that store clears it. The one other checker family
 * record is the desk example dispute flag, which the helper
 * already clears beside the working.
 *
 * Source shape pins are labeled static. The clear helper is
 * extracted from settings.jsx and run for real, and the derive
 * store loader is imported for real.
 *
 * Run with: node tests/evening-signout-dec19.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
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

function checkerToast(body) {
  const m = body.match(/toast\("([^"]*step checker steps[^"]*)", \{ tone: "error" \}\)/);
  assert.ok(m, "no error toast naming the step checker steps");
  return m[1];
}

await test("L4 static: CerebrumApp imports the checker clear helper from settings", () => {
  assert.ok(/import \{[^}]*\bclearWorkspaceDeriveState\b[^}]*\} from "\.\/settings\.jsx";/.test(appSrc),
    "clearWorkspaceDeriveState is not imported from settings.jsx");
});

await test("L4 static: the helper is called only from sign out and account deletion", () => {
  const calls = appSrc.split("clearWorkspaceDeriveState").length - 1;
  assert.equal(calls, 3, "expected one import plus two calls, found " + calls + " mentions");
  assert.ok(signOutBody.includes("clearWorkspaceDeriveState()"), "signOut never clears the checker store");
  assert.ok(deletedBody.includes("clearWorkspaceDeriveState()"), "onAccountDeleted never clears the checker store");
});

for (const [label, body] of [["signOut", signOutBody], ["onAccountDeleted", deletedBody]]) {
  await test("L4 static: " + label + " checks the clear result and names a refusal, no dashes", () => {
    assert.ok(/clearWorkspaceDeriveState\(\)\.length/.test(body),
      label + " does not check which keys the browser refused to remove");
    const copy = checkerToast(body);
    assert.ok(/would not remove your step checker steps/.test(copy),
      "toast does not name the refused removal: " + copy);
    assert.ok(/still here/.test(copy), "toast does not say the steps are still here: " + copy);
    assert.ok(noDashes(copy), "toast copy carries a dash character: " + copy);
  });

  await test("L4 static: " + label + " leaves Nova and Bench progress alone", () => {
    assert.ok(!body.includes("clearWorkspaceBenchState"), label + " clears Bench progress");
    assert.ok(!/cerebrum-learn|novaegg|learn2/.test(body), label + " touches a Nova progress key");
  });
}

await test("L4 static: signOut clears the checker after landing on search, past the unmount tick", () => {
  const viewAt = signOutBody.indexOf('setView("search")');
  const tickAt = signOutBody.indexOf("await new Promise");
  const clearAt = signOutBody.indexOf("clearWorkspaceDeriveState()");
  assert.notEqual(viewAt, -1, "signOut no longer lands on search");
  assert.notEqual(clearAt, -1, "signOut never clears the checker store");
  assert.ok(clearAt > viewAt, "checker clears before the checker view unmounts");
  assert.ok(tickAt > viewAt && clearAt > tickAt,
    "no tick wait between landing on search and clearing the checker");
});

await test("L4 static: both paths state the checker rule in plain words beside the clear", () => {
  for (const [label, body] of [["signOut", signOutBody], ["onAccountDeleted", deletedBody]]) {
    assert.ok(/step checker/i.test(body), label + " never mentions the step checker");
    assert.ok(/user writing|steps the reader wrote|their own steps/i.test(body),
      label + " does not say why the working follows the documents rule");
  }
  assert.ok(/guest/i.test(signOutBody) && /whole store/i.test(signOutBody),
    "signOut does not say the whole unowned store goes, guest workings included");
});

await test("L4 static: Settings sign out copy names checker steps removed and Nova staying, no dashes", () => {
  const m = settingsSrc.match(/<Row label="Sign out" desc="([^"]*)"/);
  assert.ok(m, "sign out row desc not found");
  assert.ok(/documents on this browser are removed/.test(m[1]),
    "sign out desc lost the documents wording: " + m[1]);
  assert.ok(/steps in the step checker on this browser are removed/.test(m[1]),
    "sign out desc does not say checker steps are removed: " + m[1]);
  assert.ok(/no copy on our servers/.test(m[1]),
    "sign out desc does not warn there is no server copy to bring back: " + m[1]);
  assert.ok(/Nova progress stays on this browser/.test(m[1]),
    "sign out desc does not say Nova progress stays: " + m[1]);
  assert.ok(noDashes(m[1]), "sign out desc carries a dash character: " + m[1]);
});

await test("L4 static: deletion dialog names checker steps removed and Nova staying, no dashes", () => {
  const dialog = sliceBetween(settingsSrc, '<Dialog label="Delete account"', "Keep my account");
  const paras = [...dialog.matchAll(/<p[^>]*>\s*([\s\S]*?)\s*<\/p>/g)].map((m) => m[1].replace(/\s+/g, " "));
  const first = paras[0] || "";
  assert.ok(/documents you opened in this browser are removed/.test(first),
    "deletion dialog lost the documents wording: " + first);
  assert.ok(/steps in the step checker are removed from this browser/.test(first),
    "deletion dialog does not say checker steps are removed: " + first);
  assert.ok(/live only in this browser/.test(first),
    "deletion dialog does not say the steps live only in this browser: " + first);
  assert.ok(/Nova progress lives in this browser/.test(first) && /stays in this browser/.test(first),
    "deletion dialog does not say Nova progress stays: " + first);
  assert.ok(noDashes(first), "deletion dialog copy carries a dash character: " + first);
});

await test("L4 static: no claim form storage key exists to clear", () => {
  const surface = readFileSync(join(root, "src/derive/DerivationSurface.jsx"), "utf8");
  assert.ok(!surface.includes("localStorage"), "the checker surface writes storage directly now");
  const deriveFiles = readdirSync(join(root, "src/derive")).filter((f) => /\.(js|jsx)$/.test(f));
  const keys = new Set();
  for (const f of deriveFiles) {
    const src = readFileSync(join(root, "src/derive", f), "utf8");
    for (const m of src.matchAll(/"(cerebrum-[a-z0-9-]+)"/g)) keys.add(m[1]);
  }
  assert.deepEqual([...keys].sort(), ["cerebrum-derive-v1"],
    "derive folder names storage keys beyond the one store: " + [...keys].join(", "));
});

/* Extracted real logic: the helper both paths call, lifted from
   settings.jsx the way the afternoon settings suite lifts it. */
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
    assert.ok(found, name + " must be declared at top level in settings.jsx");
    chunks.push(src.slice(found.start, found.end));
  }
  return chunks.join("\n");
}
const helperCode = declChunks(settingsSrc, ["WORKSPACE_DERIVE_KEY", "clearWorkspaceDeriveState"]);
const helperJs = transformSync(helperCode + "\n;globalThis.__x = { clearWorkspaceDeriveState };", { loader: "jsx" }).code;
const helperCtx = vm.createContext({});
vm.runInContext(helperJs, helperCtx);
const clearWorkspaceDeriveState = helperCtx.__x.clearWorkspaceDeriveState;
const plain = (v) => JSON.parse(JSON.stringify(v));

function stubStorage(seed, refuseKeys) {
  const map = new Map(Object.entries(seed || {}));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => {
      if (refuseKeys && refuseKeys.has(k)) throw new Error("storage refused");
      map.delete(k);
    },
  };
}

await test("L4 extracted: the helper clears the working and the desk dispute flag, nothing else", () => {
  const store = stubStorage({
    "cerebrum-derive-v1": JSON.stringify({ doc: { steps: [{ statement: "x + 1 = 3" }] }, ladder: {} }),
    "cerebrum-desk-example-disputed": "1",
    "cerebrum-learn2-xp": "kept",
    "cb_saved": "kept",
  });
  assert.deepEqual(plain(clearWorkspaceDeriveState(store)), []);
  assert.equal(store.getItem("cerebrum-derive-v1"), null, "the working survived the clear");
  assert.equal(store.getItem("cerebrum-desk-example-disputed"), null, "the dispute flag survived the clear");
  assert.equal(store.getItem("cerebrum-learn2-xp"), "kept", "Nova progress was touched");
  assert.equal(store.getItem("cb_saved"), "kept", "an unrelated key was touched");
});

await test("L4 extracted: a refused removal is reported and the other key still clears", () => {
  const store = stubStorage(
    { "cerebrum-derive-v1": "x", "cerebrum-desk-example-disputed": "1" },
    new Set(["cerebrum-derive-v1"])
  );
  assert.deepEqual(plain(clearWorkspaceDeriveState(store)), ["cerebrum-derive-v1"]);
  assert.equal(store.getItem("cerebrum-desk-example-disputed"), null,
    "the clear stopped at the first refusal");
});

const { loadDeriveStore, DERIVE_STORE_KEY } = await import(join(root, "src/derive/deriveStore.js"));

await test("L4 real: after the clear the derive loader finds no working and no ladder", () => {
  const working = {
    doc: { id: "w1", title: "Mine", form: "algebra", steps: [{ id: "s1", kind: "algebra line", statement: "x + 1 = 3", justification: "" }] },
    ladder: { s1: { statement: "x + 1 = 3", rung: 1, dueAt: 123 } },
  };
  const store = stubStorage({ [DERIVE_STORE_KEY]: JSON.stringify(working) });
  globalThis.localStorage = store;
  assert.ok(loadDeriveStore().doc, "seed working did not load, so the clear proves nothing");
  assert.deepEqual(plain(clearWorkspaceDeriveState(store)), []);
  const after = loadDeriveStore();
  assert.equal(after.doc, null, "a working is still readable after the clear");
  assert.deepEqual(after.ladder, {}, "ladder records are still readable after the clear");
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

/**
 * Afternoon wave Dec 15 2026, lane E pins: Private Vault disable and
 * finish migration data safety, workspace import empty section clears,
 * malformed section honesty with count caps, Clear everything failure
 * honesty. Hunter items 1, 2, 10, 11 and the item 27 removeItem item.
 *
 * Run with: node tests/afternoon-settings-dec15.mjs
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
function runInVm(code, extras, exportNames) {
  const js = transformSync(code + `\n;globalThis.__x = { ${exportNames.join(", ")} };`, { loader: "jsx" }).code;
  const context = vm.createContext({ ...extras });
  vm.runInContext(js, context);
  return context.__x;
}
function makeStorage(failRemoveKeys) {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => {
      if (failRemoveKeys && failRemoveKeys.has(k)) throw new Error("storage refused");
      map.delete(k);
    },
  };
}
const plain = (v) => JSON.parse(JSON.stringify(v));
const region = (src, from, to) => {
  const a = src.indexOf(from);
  assert.ok(a > -1, `region start missing: ${from}`);
  const b = src.indexOf(to, a);
  assert.ok(b > a, `region end missing: ${to}`);
  return src.slice(a, b);
};

const storage = makeStorage(null);
const SETTINGS_NAMES = ["WORKSPACE_INBOX_DRAFTS_KEY", "WORKSPACE_INBOX_OUTBOX_KEY", "WORKSPACE_LEARN_KEYS",
  "WORKSPACE_BENCH_KEYS", "WORKSPACE_DERIVE_KEY", "WORKSPACE_AWAY_KEY", "workspaceIsPlainObject",
  "workspaceReadJSON", "readWorkspaceDeriveState", "workspaceCheckedDois", "readWorkspaceAwayState", "buildWorkspaceDocument",
  "planWorkspacePreferences", "planWorkspaceBenchState", "planWorkspaceDeriveState", "planWorkspaceAwayState",
  "planWorkspaceImport", "applyWorkspaceBenchState", "applyWorkspaceDeriveState", "applyWorkspaceAwayState",
  "applyWorkspaceStorageSections", "clearWorkspaceBenchState", "clearWorkspaceDeriveState",
  "clearWorkspaceAwayState", "clearWorkspaceLocalRecords"];
let clearCopyFn = null;
try { declChunks(settingsSrc, ["clearEverythingFailureCopy"]); clearCopyFn = "clearEverythingFailureCopy"; } catch { /* red until it exists */ }
const ws = runInVm(
  declChunks(settingsSrc, clearCopyFn ? [...SETTINGS_NAMES, clearCopyFn] : SETTINGS_NAMES),
  {
    localStorage: storage,
    READING_PROFILE_KEYS: ["dyslexia", "lowvision", "migraine", "focus"],
    applyCortexImport: () => ({ ok: true }),
  },
  clearCopyFn ? [...SETTINGS_NAMES.filter((n) => !n.startsWith("WORKSPACE_")), clearCopyFn]
    : SETTINGS_NAMES.filter((n) => !n.startsWith("WORKSPACE_"))
);
const {
  readWorkspaceDeriveState, readWorkspaceAwayState, buildWorkspaceDocument, planWorkspaceImport,
  applyWorkspaceStorageSections, clearWorkspaceBenchState, clearWorkspaceDeriveState,
  clearWorkspaceAwayState, clearWorkspaceLocalRecords,
} = ws;
const clearEverythingFailureCopy = ws.clearEverythingFailureCopy || null;

/* 1. Vault disable order and failure copy (component handler, pinned
   by source the way the export suite pins handlers). */
await test("disable writes plaintext back before dropping the vault, and failure copy says the vault stayed on", () => {
  const body = region(settingsSrc, "const doDisable = async () => {", "const doResumeReadable");
  const writeAt = body.indexOf("await writePlaintextLibrary()");
  const dropAt = body.indexOf("session.dropAll()");
  assert.ok(writeAt > -1 && dropAt > -1, "disable handler lost its writeback or its drop");
  assert.ok(writeAt < dropAt, "the encrypted vault is dropped before the plaintext writeback lands");
  assert.ok(body.includes("Private Vault is still on."), "writeback failure copy does not say the vault stayed on");
  assert.ok(body.includes("encrypted copy was kept"), "writeback failure copy does not say the encrypted copy was kept");
  assert.ok(!body.includes("Your saved items are untouched"), "stale untouched claim still in the disable path");
});

/* 2. Finish migration pending flag and the unlock empty swap guard. */
await test("finish migration failure restores the pending flag", () => {
  const body = region(settingsSrc, "const doFinishMigration = async () => {", "const doRotate");
  const catchAt = body.lastIndexOf("} catch (e) {");
  assert.ok(catchAt > -1, "finish handler has no catch");
  assert.ok(body.slice(catchAt).includes("vaultCtl.setMigPending(true)"),
    "finish failure leaves the pending flag cleared, so the Finish row vanishes");
});

await test("unlock never swaps a nonempty local library for an empty vault without asking", () => {
  const body = region(settingsSrc, "const doUnlock = async () => {", "const writePlaintextLibrary");
  assert.ok(!body.includes("(pulled.items || []).length === 0 && vaultCtl.migPending"),
    "the empty vault guard still depends on the pending flag alone");
  assert.ok(body.includes("window.confirm"), "unlock has no explicit confirmation before an empty swap");
  assert.ok(/saved.*length|history.*length|collections.*length/.test(body),
    "unlock does not look at what this browser still holds");
});

/* 3. Empty checker and away sections clear the target. */
await test("an export with no checker working and no away record carries explicit empty sections that clear on import", () => {
  storage.map.clear();
  const doc = buildWorkspaceDocument({
    version: "test", exported: "2026-12-15T00:00:00.000Z",
    saved: [], history: [], collections: [], diagrams: [], profile: {},
    inbox: { drafts: {}, outbox: {} }, nova: null, bench: null,
    derive: readWorkspaceDeriveState(), away: readWorkspaceAwayState(), preferences: {},
  });
  assert.deepEqual(plain(doc.derive), { doc: null, ladder: {}, claimForm: null }, "empty checker state exports as no section");
  assert.deepEqual(plain(doc.away), { lastVisitMs: 0, seenIds: [] }, "empty away state exports as no section");
  const plan = planWorkspaceImport(plain(doc));
  assert.equal(plan.ok, true, "the empty export does not plan");
  assert.ok("derive" in plan && "away" in plan, "empty sections plan as absent, so old work resurrects");
  storage.setItem("cerebrum-derive-v1", JSON.stringify({ doc: { id: "old", steps: [{ statement: "x" }] }, ladder: { k: { rung: 1 } } }));
  storage.setItem("cerebrum-away-v1", JSON.stringify({ lastVisitMs: 999, seenIds: [1, 2] }));
  const applied = applyWorkspaceStorageSections(plan, null, storage);
  assert.equal(applied.ok, true);
  assert.deepEqual(JSON.parse(storage.getItem("cerebrum-derive-v1")), { doc: null, ladder: {}, claimForm: null },
    "the old checker working survived an empty import");
  assert.deepEqual(JSON.parse(storage.getItem("cerebrum-away-v1")), { lastVisitMs: 0, seenIds: [] },
    "the old away record survived an empty import");
});

await test("a file carrying empty checker and away sections plans both as clears", () => {
  for (const file of [
    { derive: {}, away: {} },
    { derive: { doc: null, ladder: {} }, away: { lastVisitMs: 0, seenIds: [] } },
  ]) {
    const plan = planWorkspaceImport(file);
    assert.equal(plan.ok, true, `empty sections refused: ${JSON.stringify(file)}`);
    assert.deepEqual(plain(plan.derive), { doc: null, ladder: {} }, "an old file with no claim form field plans no opinion on the form");
    assert.deepEqual(plain(plan.away), { lastVisitMs: 0, seenIds: [] });
  }
});

/* 4. Malformed sections refuse or are reported, counts are capped. */
await test("a present but malformed section refuses the whole file instead of dropping silently", () => {
  const hunter = { saved: "corrupted", history: [{ title: "Kept" }], derive: { doc: { steps: "no" } }, bench: "no" };
  assert.equal(planWorkspaceImport(hunter).ok, false, "the hunter file still plans ok");
  const cases = [
    { saved: "x", history: [] }, { history: {}, saved: [] }, { collections: "x", saved: [] },
    { diagrams: 3, saved: [] }, { profile: "x", saved: [] }, { inbox: "x", saved: [] },
    { nova: "x", saved: [] }, { bench: "no", saved: [] }, { preferences: "x", saved: [] },
    { derive: { doc: { steps: "no" }, ladder: {} }, saved: [] },
    { derive: { doc: null, ladder: "no" }, saved: [] },
    { away: { lastVisitMs: "soon", seenIds: [] }, saved: [] },
    { away: { seenIds: [1] }, saved: [] },
  ];
  for (const file of cases) {
    const plan = planWorkspaceImport(file);
    assert.equal(plan.ok, false, `malformed section planned ok: ${JSON.stringify(file).slice(0, 80)}`);
    assert.match(plan.error, /Nothing was imported\./);
    assert.ok(!/[-‐-―]/.test(plan.error), `dash in refusal copy: ${plan.error}`);
  }
});

await test("oversized sections cannot plan ok", () => {
  const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
  assert.equal(planWorkspaceImport({ saved: many(200000, () => ({ title: "x" })) }).ok, false,
    "200000 saved entries still plan ok");
  assert.equal(planWorkspaceImport({ history: many(200000, () => ({ title: "x" })) }).ok, false);
  assert.equal(planWorkspaceImport({ collections: many(20000, (i) => ({ id: i, name: "c" })) }).ok, false);
  assert.equal(planWorkspaceImport({ diagrams: many(20000, (i) => ({ id: i, title: "d", nodes: [] })) }).ok, false);
  assert.equal(planWorkspaceImport({ saved: [{ title: "x".repeat(1000000) }] }).ok, false,
    "a 1MB title still plans ok");
  assert.equal(planWorkspaceImport({ bench: { read: many(200000, (i) => "e" + i) }, saved: [] }).ok, false,
    "an oversized Bench field still plans ok");
  assert.equal(planWorkspaceImport({ away: { lastVisitMs: 5, seenIds: many(200000, (i) => i) }, saved: [] }).ok, false,
    "an oversized away section still plans ok");
});

await test("malformed subfields that are skipped are reported on the plan, and the toast names them", () => {
  const plan = planWorkspaceImport({
    history: [],
    bench: { sessions: [1, 2], reviews: { e1: { step: 0 } } },
    inbox: { drafts: "no", outbox: {} },
    preferences: { fontSize: "huge", muted: "1" },
  });
  assert.equal(plan.ok, true, "a file with readable stores plus bad subfields should still import the readable part");
  assert.ok(Array.isArray(plan.skipped) && plan.skipped.length >= 3,
    `skipped subfields are not reported: ${JSON.stringify(plan.skipped)}`);
  const said = plan.skipped.join(" ").toLowerCase();
  assert.ok(said.includes("bench"), "skipped Bench part not named");
  assert.ok(said.includes("inbox"), "skipped inbox part not named");
  assert.ok(said.includes("preference"), "skipped preference not named");
  const imp = region(settingsSrc, 'label="Import workspace"', "</Section>");
  assert.ok(imp.includes("plan.skipped"), "the import toast never reads the skipped list");
  assert.ok(imp.includes("left as they were"), "the import toast does not say skipped parts were left as they were");
});

await test("a genuine full export still plans clean with nothing skipped", () => {
  const plan = planWorkspaceImport({
    version: "test", exported: "2026-12-15T00:00:00.000Z",
    saved: [{ id: "p1", title: "A paper", authors: "Doe", year: 2024 }],
    history: [{ id: "h1", title: "A question", turns: [{ q: "why" }], allSources: [{ title: "A paper" }] }],
    collections: [{ id: "c1", name: "Reading", paperKeys: ["p1"] }],
    diagrams: [{ id: "d1", title: "Map", nodes: [{ id: "n1" }], edges: [] }],
    profile: { name: "Dusty", handle: "dusty", interests: ["science"] },
    inbox: { drafts: { t1: "a draft" }, outbox: { t2: [{ clientMsgId: "c1", text: "queued" }] } },
    nova: null,
    bench: { sessions: {}, lastVisit: "", read: [], reviews: {}, days: [] },
    derive: { doc: null, ladder: {} },
    away: { lastVisitMs: 0, seenIds: [] },
    preferences: { muted: "1", fontSize: "large", paletteName: "door", ttsVoice: "" },
  });
  assert.equal(plan.ok, true, `a genuine export was refused: ${plan.error || ""}`);
  assert.ok(!plan.skipped || plan.skipped.length === 0,
    `a genuine export reports skipped parts: ${JSON.stringify(plan.skipped)}`);
});

/* 5. Clear everything failure honesty. */
await test("clear helpers report the keys this browser would not remove", () => {
  const failing = makeStorage(new Set(["cerebrum-bench-sessions", "cerebrum-derive-v1", "cb_inbox_drafts_v1"]));
  for (const k of ["cerebrum-bench-sessions", "cerebrum-bench-lastvisit", "cerebrum-fieldnotes-read",
    "cerebrum-fieldnotes-reviews", "cerebrum-fieldnotes-days", "cerebrum-derive-v1",
    "cerebrum-desk-example-disputed", "cerebrum-away-v1", "cb_inbox_drafts_v1", "cb_inbox_outbox_v1"]) {
    failing.setItem(k, "x");
  }
  assert.deepEqual(plain(clearWorkspaceBenchState(failing)), ["cerebrum-bench-sessions"]);
  assert.deepEqual(plain(clearWorkspaceDeriveState(failing)), ["cerebrum-derive-v1"]);
  assert.deepEqual(plain(clearWorkspaceAwayState(failing)), []);
  assert.ok(plain(clearWorkspaceLocalRecords(failing)).includes("cb_inbox_drafts_v1"));
  assert.equal(failing.getItem("cerebrum-bench-lastvisit"), null, "the clear stopped at the first failure");
});

await test("the failure copy names what could not be cleared, and success keeps the old toast", () => {
  assert.equal(typeof clearEverythingFailureCopy, "function", "no failure copy builder exists");
  assert.equal(clearEverythingFailureCopy([]), null);
  const copy = clearEverythingFailureCopy(["cerebrum-bench-sessions", "cerebrum-derive-v1", "cb_inbox_drafts_v1"]);
  assert.ok(copy && copy.includes("Bench"), `copy does not name the Bench: ${copy}`);
  assert.ok(copy.includes("step checker"), `copy does not name the step checker: ${copy}`);
  assert.ok(copy.includes("inbox"), `copy does not name the inbox drafts: ${copy}`);
  assert.ok(!copy.startsWith("Cleared. Your library"), "failure copy still claims a full clear");
  assert.ok(!/[-‐-―]/.test(copy), `dash in failure copy: ${copy}`);
  const body = region(settingsSrc, '<Dialog label="Clear all data"', ">Clear everything<");
  assert.ok(body.includes("clearEverythingFailureCopy("), "the clear handler never asks for failure copy");
  assert.ok(body.includes('toast("Cleared. Your library, history and Bench are empty.")') ||
    body.includes('"Cleared. Your library, history and Bench are empty."'),
    "the success toast changed");
  assert.ok(body.includes("if (failureCopy) toast(failureCopy"),
    "the Cleared toast still fires unconditionally");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

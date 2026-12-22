/**
 * Morning wave Dec 15 2026, lane C pins: workspace import atomicity
 * and honest refusal copy, Clear everything local records, import
 * file size limit, reader error, validate before confirm.
 *
 * Run with: node tests/morning-import-dec15.mjs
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
const learnSrc = readFileSync(join(root, "src/LearnView.jsx"), "utf8");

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
function makeStorage(failOnValue) {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (failOnValue && String(v).includes(failOnValue)) throw new Error("quota");
      map.set(k, String(v));
    },
    removeItem: (k) => { map.delete(k); },
  };
}

const LEARN_NAMES = ["COURSES_KEY", "CLAIMS_KEY", "PROFILE_KEY", "SOUND_KEY", "BUILTIN_PROGRESS_KEY",
  "cortexIsPlainObject", "cortexEmptyProfile", "cortexEmptyBuiltinProgress", "cortexImportFailure", "applyCortexImport"];
const SETTINGS_NAMES = ["WORKSPACE_INBOX_DRAFTS_KEY", "WORKSPACE_INBOX_OUTBOX_KEY", "WORKSPACE_LEARN_KEYS",
  "WORKSPACE_BENCH_KEYS", "WORKSPACE_DERIVE_KEY", "WORKSPACE_AWAY_KEY", "workspaceIsPlainObject",
  "planWorkspacePreferences", "planWorkspaceBenchState", "planWorkspaceDeriveState", "workspaceCheckedDois", "planWorkspaceAwayState",
  "planWorkspaceImport", "applyWorkspaceBenchState", "applyWorkspaceDeriveState", "applyWorkspaceAwayState",
  "WORKSPACE_IMPORT_MAX_BYTES", "applyWorkspaceStorageSections", "clearWorkspaceLocalRecords"];
const ws = runInVm(
  declChunks(learnSrc, LEARN_NAMES) + "\n" + declChunks(settingsSrc, SETTINGS_NAMES),
  { READING_PROFILE_KEYS: ["dyslexia", "lowvision", "migraine", "focus"] },
  ["planWorkspaceImport", "applyWorkspaceStorageSections", "clearWorkspaceLocalRecords", "WORKSPACE_IMPORT_MAX_BYTES"]
);
const { planWorkspaceImport, applyWorkspaceStorageSections, clearWorkspaceLocalRecords } = ws;

const NOVA_STATE = { courses: [{ id: "newcourse" }], claims: {}, profile: { xp: 9 }, builtinProgress: { lessons: {} }, sound: false };
function seedPrior(storage) {
  storage.setItem("cb_inbox_drafts_v1", JSON.stringify({ t1: "old draft" }));
  storage.setItem("cerebrum-learn2-courses", JSON.stringify([{ id: "oldcourse" }]));
  storage.setItem("cerebrum-bench-sessions", JSON.stringify({ old: { step: 1 } }));
  storage.setItem("cerebrum-derive-v1", JSON.stringify({ doc: null, ladder: {} }));
}
function planWithBench() {
  const plan = planWorkspaceImport({
    saved: [{ title: "New paper" }],
    inbox: { drafts: { t2: "new draft" } },
    bench: { sessions: { NEWBENCH: { step: 2 } } },
  });
  assert.equal(plan.ok, true);
  return plan;
}

await test("a Bench refusal rolls back inbox and Nova writes, so nothing changed is true", () => {
  const storage = makeStorage("NEWBENCH");
  seedPrior(storage);
  const before = new Map(storage.map);
  const applied = applyWorkspaceStorageSections(planWithBench(), NOVA_STATE, storage);
  assert.equal(applied.ok, false);
  assert.match(applied.error, /untouched|Nothing was imported/);
  assert.deepEqual(storage.map, before, "a storage key changed despite the refusal");
});

await test("an inbox write failure refuses the import instead of logging and succeeding", () => {
  const storage = makeStorage("new draft");
  seedPrior(storage);
  const before = new Map(storage.map);
  const applied = applyWorkspaceStorageSections(planWithBench(), null, storage);
  assert.equal(applied.ok, false);
  assert.equal(applied.error, "Part of that file could not be saved in this browser. Nothing was imported.");
  assert.deepEqual(storage.map, before);
});

await test("a clean storage apply writes every section", () => {
  const storage = makeStorage(null);
  seedPrior(storage);
  const applied = applyWorkspaceStorageSections(planWithBench(), NOVA_STATE, storage);
  assert.equal(applied.ok, true);
  assert.equal(JSON.parse(storage.getItem("cb_inbox_drafts_v1")).t2, "new draft");
  assert.equal(JSON.parse(storage.getItem("cerebrum-learn2-courses"))[0].id, "newcourse");
  assert.ok(JSON.parse(storage.getItem("cerebrum-bench-sessions")).NEWBENCH);
});

await test("a file with only an empty profile or bogus preferences refuses", () => {
  assert.equal(planWorkspaceImport({ profile: {} }).ok, false);
  assert.equal(planWorkspaceImport({ preferences: { bogus: 1 } }).ok, false);
  assert.equal(planWorkspaceImport({ saved: [] }).ok, true, "an empty library replace is a real change");
  assert.equal(planWorkspaceImport({ profile: { name: "Dusty" } }).ok, true);
});

await test("Clear everything local records removes drafts, composer draft and the Learn record only", () => {
  const storage = makeStorage(null);
  const gone = ["cb_inbox_drafts_v1", "cb_inbox_outbox_v1", "cb_composer_draft_v1",
    "cerebrum-learn2-courses", "cerebrum-learn2-claims", "cerebrum-learn2-profile",
    "cerebrum-learn2-progress", "cerebrum-learn2-sound", "cerebrum-learn-xp"];
  for (const k of gone) storage.setItem(k, "x");
  storage.setItem("cb_flowcharts", "[]");
  storage.setItem("cb_profile", "{}");
  clearWorkspaceLocalRecords(storage);
  for (const k of gone) assert.equal(storage.getItem(k), null, `${k} survived`);
  assert.equal(storage.getItem("cb_flowcharts"), "[]", "diagrams sync to the account and stay");
  assert.equal(storage.getItem("cb_profile"), "{}", "profile syncs to the account and stays");
});

await test("handler validates before confirm, checks size, handles read errors, setters last", () => {
  const imp = settingsSrc.slice(settingsSrc.indexOf('label="Import workspace"'));
  const body = imp.slice(0, imp.indexOf("</Section>"));
  assert.ok(body.indexOf("file.size > WORKSPACE_IMPORT_MAX_BYTES") > -1, "no size check");
  assert.ok(body.includes("reader.onerror"), "no reader error handler");
  assert.ok(body.indexOf("planWorkspaceImport(data)") < body.indexOf("window.confirm"), "confirm before validation");
  assert.ok(body.indexOf("applyWorkspaceStorageSections(plan, novaState, localStorage)") > -1);
  assert.ok(body.indexOf("applyWorkspaceStorageSections") < body.indexOf("setSaved(plan.saved)"), "setters before storage apply");
  assert.ok(ws.WORKSPACE_IMPORT_MAX_BYTES > 0);
});

await test("clear dialog names what goes, what stays, and confirms with a toast", () => {
  const a = settingsSrc.indexOf('<Dialog label="Clear all data"');
  const body = settingsSrc.slice(a, settingsSrc.indexOf(">Clear everything<", a));
  assert.ok(body.includes("inbox drafts, unsent question draft, and old Nova learning record"));
  assert.ok(body.includes("collections, diagrams, your profile, and this device"));
  assert.ok(body.includes("clearWorkspaceLocalRecords(localStorage)"));
  assert.ok(body.includes('toast("Cleared. Your library, history and Bench are empty.")'));
});

await test("new user visible copy carries no dash characters", () => {
  const copy = [
    "That file is too large to import here. Nothing was imported.",
    "That file could not be read. Nothing was imported.",
    "Part of that file could not be saved in this browser. Nothing was imported.",
    "Cleared. Your library, history and Bench are empty.",
  ];
  for (const line of copy) {
    assert.ok(settingsSrc.includes(line), `copy missing: ${line}`);
    assert.ok(!/[-‐-―]/.test(line), `dash in copy: ${line}`);
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Afternoon wave Dec 16 2026, lane C pins: workspace import
 * validators (bench numeric fields, inbox outbox, saved authorsFull
 * and summary), Excel authors through citationAuthorNames, Clear
 * everything Nova keys and honest export coverage copy, settings
 * search index entries. Lane G items 4, 9, 10.
 *
 * Run with: node tests/afternoon-settings-dec16.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";
import { buildPapersWorkbook } from "../src/exportExcel.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const settingsSrc = readFileSync(join(root, "src/settings.jsx"), "utf8");
const excelSrc = readFileSync(join(root, "src/exportExcel.js"), "utf8");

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
const plain = (v) => JSON.parse(JSON.stringify(v));

const NAMES = ["WORKSPACE_INBOX_DRAFTS_KEY", "WORKSPACE_INBOX_OUTBOX_KEY", "WORKSPACE_LEARN_KEYS",
  "WORKSPACE_BENCH_KEYS", "WORKSPACE_DERIVE_KEY", "WORKSPACE_AWAY_KEY", "workspaceIsPlainObject",
  "workspaceReadJSON", "buildWorkspaceDocument", "planWorkspacePreferences", "planWorkspaceBenchState",
  "planWorkspaceDeriveState", "workspaceCheckedDois", "planWorkspaceAwayState", "planWorkspaceImport",
  "clearWorkspaceLocalRecords", "clearEverythingFailureCopy"];
const ws = runInVm(declChunks(settingsSrc, NAMES), {
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  READING_PROFILE_KEYS: ["dyslexia", "lowvision", "migraine", "focus"],
}, ["planWorkspaceBenchState", "planWorkspaceImport", "buildWorkspaceDocument",
  "clearWorkspaceLocalRecords", "clearEverythingFailureCopy"]);
const { planWorkspaceBenchState, planWorkspaceImport, buildWorkspaceDocument,
  clearWorkspaceLocalRecords, clearEverythingFailureCopy } = ws;

/* Item 4, bench numeric fields. */
await test("a review with non numeric step, attempts, or dueAt never enters the plan", () => {
  assert.equal(planWorkspaceBenchState({ reviews: { e1: { step: "x", attempts: "y", dueAt: [] } } }), null);
  const plan = planWorkspaceImport({ saved: [], bench: { reviews: { e1: { step: "x", attempts: "y", dueAt: [] } } } });
  assert.equal(plan.ok, true);
  assert.ok(!plan.bench || !plan.bench.reviews, "bad reviews installed");
  assert.ok((plan.skipped || []).join(" ").includes("Bench reviews"), `skipped does not name reviews: ${JSON.stringify(plan.skipped)}`);
});

await test("a session with non numeric stamps or a non boolean correct never enters the plan", () => {
  assert.equal(planWorkspaceBenchState({ sessions: { e1: { answeredAt: "soon", correct: "yes" } } }), null);
  assert.equal(planWorkspaceBenchState({ sessions: { e1: { openedAt: -5 } } }), null);
  assert.equal(planWorkspaceBenchState({ reviews: { e1: { step: 1, attempts: 1, dueAt: 10, lastCorrect: "yes" } } }), null);
});

await test("genuine bench records plan unchanged, numeric strings normalize, partial reviews get scheduler zeros", () => {
  const bench = {
    sessions: { e1: { openedAt: 1730000000000, answeredAt: 1730000060000, correct: true, updatedAt: 1730000060000 } },
    reviews: { e1: { step: 1, dueAt: 1730259260000, attempts: 1, lastCorrect: true } },
  };
  assert.deepEqual(plain(planWorkspaceBenchState(bench)), bench);
  assert.deepEqual(
    plain(planWorkspaceBenchState({ reviews: { e1: { step: "2", attempts: "3", dueAt: "1730259260000" } } })),
    { reviews: { e1: { step: 2, attempts: 3, dueAt: 1730259260000 } } });
  const partial = plain(planWorkspaceBenchState({ reviews: { e1: { step: 0 } } }));
  assert.deepEqual(partial, { reviews: { e1: { step: 0, attempts: 0, dueAt: 0 } } });
  const rec = partial.reviews.e1;
  assert.ok(Number.isFinite(rec.step + 1) && Number.isFinite(rec.attempts + 1), "scheduler arithmetic still produces NaN");
});

/* Item 4, inbox outbox. */
await test("outbox entries the inbox loader would drop are skipped and named, never announced as imported", () => {
  for (const entry of [
    { body: "hello" },
    { clientMsgId: "c1", text: 123 },
    { clientMsgId: "", text: "hello" },
    { clientMsgId: "c1", text: "" },
    { clientMsgId: "c1", text: "hello", encrypted: true },
  ]) {
    const plan = planWorkspaceImport({ saved: [], inbox: { outbox: { t1: [entry] } } });
    assert.equal(plan.ok, true);
    assert.ok(!plan.inbox || !plan.inbox.outbox, `bad outbox entry installed: ${JSON.stringify(entry)}`);
    assert.ok((plan.skipped || []).join(" ").includes("inbox outbox"), "skipped does not name the outbox");
  }
  const dup = planWorkspaceImport({ saved: [], inbox: { outbox: { t1: [
    { clientMsgId: "c1", text: "one" }, { clientMsgId: "c1", text: "two" },
  ] } } });
  assert.ok(!dup.inbox || !dup.inbox.outbox, "duplicate clientMsgId entries installed");
});

await test("a genuine outbox plans clean, including an attachment with empty text", () => {
  const outbox = { t1: [
    { clientMsgId: "c1", text: "queued reply", attachment: null, state: "failed", createdAt: 1730000000000 },
    { clientMsgId: "c2", text: "", attachment: { kind: "paper", title: "A paper" } },
  ] };
  const plan = planWorkspaceImport({ inbox: { drafts: { t1: "a draft" }, outbox } });
  assert.equal(plan.ok, true, plan.error || "");
  assert.deepEqual(plain(plan.inbox.outbox), outbox);
  assert.ok(!plan.skipped || plan.skipped.length === 0, `genuine outbox reports skipped: ${JSON.stringify(plan.skipped)}`);
});

/* Item 4, saved authorsFull and summary. */
await test("saved papers with object authorsFull or summary refuse the file", () => {
  assert.equal(planWorkspaceImport({ saved: [{ title: "T", authorsFull: { a: 1 } }] }).ok, false);
  assert.equal(planWorkspaceImport({ saved: [{ title: "T", summary: { x: 1 } }] }).ok, false);
  assert.equal(planWorkspaceImport({ saved: [{ title: "T", summary: [{ x: 1 }] }] }).ok, false);
  assert.equal(planWorkspaceImport({ saved: [{ title: "T", authorsFull: ["Jane Doe", 7] }] }).ok, false);
});

await test("saved papers with string or string list authorsFull and summary plan clean", () => {
  const plan = planWorkspaceImport({ saved: [
    { title: "T", authorsFull: "Jane Doe, John Smith", summary: "A summary." },
    { title: "U", authorsFull: ["Jane Doe", "John Smith"], summary: ["One.", "Two."] },
    { title: "V" },
  ] });
  assert.equal(plan.ok, true, plan.error || "");
  assert.equal(plan.saved.length, 3);
});

/* Item 4, Excel authors cell. */
await test("the Excel authors cell repairs shredded names and never prints an object", async () => {
  assert.ok(excelSrc.includes('from "./citationExport.js"'), "exportExcel does not import the citation author reader");
  const cell = async (paper) => {
    const { workbook } = await buildPapersWorkbook([paper], {});
    return workbook.worksheets[0].getCell("C6").value;
  };
  assert.equal(await cell({ title: "T", authorsFull: "Doe, Jane, Smith, John" }), "Jane Doe, John Smith");
  assert.equal(await cell({ title: "T", authorsFull: { a: 1 }, authors: "Jane Doe" }), "Jane Doe");
  assert.equal(await cell({ title: "T", authorsFull: { a: 1 } }), "");
  assert.equal(await cell({ title: "T", authors: "Dong J et al." }), "Dong J");
  assert.equal(await cell({ title: "T", authors: ["Hsu, P. D.", "Lander, E. S.", "Zhang, F."] }),
    "Hsu, P. D., Lander, E. S., Zhang, F.");
  assert.equal(await cell({ title: "T", authorsFull: "Jane Doe, John Smith", authors: "Doe J et al." }),
    "Jane Doe, John Smith");
});

/* Item 9, Clear everything and export coverage. */
await test("Clear everything removes the three Nova memory keys and failure copy names them", () => {
  const removed = [];
  const store = { getItem: () => null, removeItem: (k) => removed.push(k) };
  assert.deepEqual(plain(clearWorkspaceLocalRecords(store)), []);
  for (const key of ["cerebrum-learn2-quirks", "cerebrum-learn2-seentips", "cerebrum-nova-tour-v2"]) {
    assert.ok(removed.includes(key), `clear leaves ${key} standing`);
  }
  const copy = clearEverythingFailureCopy(["cerebrum-learn2-quirks"]);
  assert.ok(copy && copy.includes("what Nova remembers about your visits"), `failure copy does not name Nova memory: ${copy}`);
  assert.ok(!/[-‐-―]/.test(copy), `dash in failure copy: ${copy}`);
  assert.ok(settingsSrc.includes("What Nova remembers about your visits goes too."),
    "the clear dialog does not say Nova memory goes");
});

await test("the Workspace footer names what the file carries and what it does not", () => {
  assert.ok(!settingsSrc.includes("Everything, as JSON"), "the Everything footer is still standing");
  assert.ok(!settingsSrc.includes("Download all your data as JSON"), "the export row still claims all data");
  const footerAt = settingsSrc.indexOf('<Section title="Workspace" footer="');
  assert.ok(footerAt > -1, "Workspace section footer missing");
  const footer = settingsSrc.slice(footerAt, settingsSrc.indexOf('">', footerAt));
  for (const named of ["library", "history", "collections", "diagrams", "profile",
    "inbox drafts", "Nova progress", "Bench", "step checker", "preferences",
    "Documents you opened", "watched topics", "not in the file"]) {
    assert.ok(footer.includes(named), `footer does not name ${named}: ${footer}`);
  }
  assert.ok(!/[-‐-―]/.test(footer), `dash in Workspace footer: ${footer}`);
  const doc = buildWorkspaceDocument({});
  for (const key of ["saved", "history", "collections", "diagrams", "profile", "inbox",
    "nova", "bench", "derive", "away", "preferences"]) {
    assert.ok(key in doc, `workspace document lost its ${key} section`);
  }
});

/* Item 10, settings search index. */
await test("every settings search entry matches a row, a search key, a section, or the voice highlight", () => {
  const idxBlock = settingsSrc.slice(settingsSrc.indexOf("const SETTINGS_INDEX"),
    settingsSrc.indexOf("const searchHits"));
  const entries = [...idxBlock.matchAll(/\[\s*"([^"]+)",\s*"([^"]+)",\s*"([^"]*)"\]/g)]
    .map((m) => ({ label: m[1], tab: m[2], keywords: m[3] }));
  assert.equal(entries.length, 42, `expected 42 index entries, got ${entries.length}`);
  assert.ok(!entries.some((e) => e.label === "Watched topics list"), "the duplicate Watched topics list entry is still standing");
  const watched = entries.find((e) => e.label === "Watched topics");
  assert.ok(watched && watched.keywords.includes("watchlist") && watched.keywords.includes("unwatch"),
    "the surviving Watched topics entry lost the duplicate entry keywords");
  const rowLabels = new Set([...settingsSrc.matchAll(/label="([^"]+)"/g)].map((m) => m[1]));
  const searchKeys = new Set([...settingsSrc.matchAll(/searchKey="([^"]+)"/g)].map((m) => m[1]));
  const sectionTitles = new Set([...settingsSrc.matchAll(/<Section\s+(?:[^>]*?\s)?title="([^"]+)"/g)].map((m) => m[1]));
  const highlightKeys = new Set([...settingsSrc.matchAll(/highlight === "([^"]+)"/g)].map((m) => m[1]));
  for (const e of entries) {
    assert.ok(rowLabels.has(e.label) || searchKeys.has(e.label)
      || sectionTitles.has(e.label) || highlightKeys.has(e.label),
      `search entry "${e.label}" matches nothing on its tab`);
  }
  assert.ok(highlightKeys.has("Text to speech"), "the voice picker has no search highlight");
  const voiceAt = settingsSrc.indexOf('highlight === "Text to speech"');
  const pickerAt = settingsSrc.indexOf("<TtsVoiceSetting", voiceAt);
  assert.ok(voiceAt > -1 && pickerAt > voiceAt && pickerAt - voiceAt < 800,
    "the Text to speech highlight does not wrap the voice picker");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Diagram studio five highs, afternoon Dec 22 2026, Lane A.
 * Source hunt: cerebrum evening Dec 19 lane E items 1 to 5, plus
 * mediums that fit the same files. Pure helpers run for real, the
 * data endpoint runs against in memory SQLite, and component wiring
 * is pinned by source shape where behavior lives inside React.
 * Run with: node tests/diagram-highs-dec22.mjs
 */

import { strict as assert } from "node:assert";
import fs from "node:fs";
import vm from "node:vm";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}

const fc = await import(join(root, "src/fcLabel.js"));
const {
  fcChartNeedsConversion, fcExtractSteps, fcLabelFromSentence,
  fcSplitSentences, fcStepsFromChart, fcBuildChain, fcWrapBounded,
} = fc;
const appSrc = fs.readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const studioSrc = fs.readFileSync(join(root, "src/flowcharts.jsx"), "utf8");
const dataSrc = fs.readFileSync(join(root, "functions/api/data.js"), "utf8");
const proSrc = fs.readFileSync(join(root, "functions/api/pro/index.js"), "utf8");

function extract(file, names, contextExtra = {}) {
  const src = fs.readFileSync(join(root, file), "utf8");
  const ast = parse(src, { sourceType: "module", plugins: ["jsx"] });
  const parts = [];
  for (const node of ast.program.body) {
    if (node.type === "FunctionDeclaration" && names.includes(node.id.name)) {
      parts.push(src.slice(node.start, node.end));
    }
    if (node.type === "VariableDeclaration") {
      for (const decl of node.declarations) {
        if (decl.id && names.includes(decl.id.name)) parts.push(src.slice(node.start, node.end));
      }
    }
  }
  const js = transformSync(parts.join("\n"), { loader: "js" }).code;
  const context = vm.createContext({ ...contextExtra });
  vm.runInContext(js, context);
  return context;
}

// High 1. Deleted on another device stays deleted on restore, while a
// browser only copy the account never held survives a restore.
for (const file of ["src/CerebrumApp.jsx", "src/flowcharts.jsx"]) {
  await test(`high1 ${file} restore drops known deleted, keeps unknown local`, () => {
    const { mergeFlowcharts } = extract(file, ["mergeFlowcharts"]);
    const local = [
      { id: "gone", title: "Deleted elsewhere", updatedAt: 300, nodes: [], edges: [] },
      { id: "browseronly", title: "Quota skipped here", updatedAt: 200, nodes: [], edges: [] },
      { id: "kept", title: "Stale local", updatedAt: 100, nodes: [], edges: [] },
    ];
    const server = [{ id: "kept", title: "Account copy", updatedAt: 400, nodes: [], edges: [] }];
    const restored = mergeFlowcharts(server, local, { restore: true, accountIds: ["gone", "kept"] });
    assert.deepEqual([...restored.map((c) => c.id)], ["kept", "browseronly"]);
    assert.equal(restored[0].title, "Account copy");
    const fresh = mergeFlowcharts(server, local, { restore: false, accountIds: ["gone", "kept"] });
    assert.deepEqual([...fresh.map((c) => c.id)], ["kept", "gone", "browseronly"], "fresh sign in still merges guest work");
  });
  await test(`medium17 ${file} merge cleans corrupt and duplicate records`, () => {
    const { mergeFlowcharts } = extract(file, ["mergeFlowcharts"]);
    const out = mergeFlowcharts(
      [null, { id: "a", title: "Newer", updatedAt: 200 }, { id: "a", title: "Older dupe", updatedAt: 100 }, { id: "b", title: { bad: 1 }, updatedAt: 50 }],
      [null, { title: "No id", updatedAt: 999 }, { id: "c", title: "Local", updatedAt: 10 }],
    );
    assert.deepEqual([...out.map((c) => c.id)], ["a", "b", "c"]);
    assert.equal(out[0].title, "Newer");
    assert.equal(typeof out[1].title, "string");
  });
}
await test("high1 handleAuthed splits restore from fresh sign in and keeps the account id marker", () => {
  assert.ok(appSrc.includes("cb_flowcharts_account_ids"), "account id marker key missing");
  assert.ok(appSrc.includes("restore: !checkImport"), "restore flag does not follow checkImport");
  assert.ok(appSrc.includes("accountIds"), "known account ids do not reach the merge");
});

// High 2. Separate chains, stray boxes, middle terminals need conversion.
const node = (id, type = "process") => ({ id, type, label: id, x: 0, y: 0 });
await test("high2 separate chains flag conversion", () => {
  const chart = {
    nodes: [node("a"), node("b"), node("c"), node("d")],
    edges: [{ from: "a", to: "b" }, { from: "c", to: "d" }],
  };
  assert.equal(fcChartNeedsConversion(chart), true);
});
await test("high2 isolated boxes flag conversion, one box does not", () => {
  assert.equal(fcChartNeedsConversion({ nodes: [node("a"), node("b")], edges: [] }), true);
  assert.equal(fcChartNeedsConversion({ nodes: [node("a")], edges: [] }), false);
  assert.equal(fcChartNeedsConversion({ nodes: [], edges: [] }), false);
});
await test("high2 middle Start or End flags conversion, terminal chain does not", () => {
  const middleStart = {
    nodes: [node("a"), node("s", "start"), node("b")],
    edges: [{ from: "a", to: "s" }, { from: "s", to: "b" }],
  };
  assert.equal(fcChartNeedsConversion(middleStart), true);
  const middleEnd = {
    nodes: [node("a"), node("e", "end"), node("b")],
    edges: [{ from: "a", to: "e" }, { from: "e", to: "b" }],
  };
  assert.equal(fcChartNeedsConversion(middleEnd), true);
  const normal = {
    nodes: [node("s", "start"), node("a"), node("b"), node("e", "end")],
    edges: [{ from: "s", to: "a" }, { from: "a", to: "b" }, { from: "b", to: "e" }],
  };
  assert.equal(fcChartNeedsConversion(normal), false);
});

// Mediums in fcLabel.
await test("medium6 sequence draft keeps a decimal dose whole", () => {
  const steps = fcExtractSteps("First, the dose was 2.5 milligrams daily. Then, symptoms eased over a week. Finally, the dose stopped for good.");
  assert.ok(steps.length >= 2, JSON.stringify(steps));
  assert.ok(steps[0].text.includes("2.5 milligrams"), steps[0].text);
});
await test("medium8 a reference list is not drafted as steps", () => {
  const text = "The drug blocks the receptor and lowers pressure over time.\n\nReferences\n1. Smith J. A paper about receptors.\n2. Doe A. Another paper about pressure.\n3. Lee K. A third paper about dosing.";
  const steps = fcExtractSteps(text);
  assert.ok(!steps.some((s) => /Smith|Doe|Lee/.test(s.text)), JSON.stringify(steps));
});
await test("medium9 a hedged lead keeps its hedge", () => {
  const label = fcLabelFromSentence("The data suggest that creatine raises strength in young men.");
  assert.ok(/suggest/i.test(label), label);
  assert.ok(label.includes("young men"), label);
  const label2 = fcLabelFromSentence("These findings indicate that the drug lowers pressure.");
  assert.ok(/indicate/i.test(label2), label2);
});
await test("medium10 sentence splitter survives abbreviations", () => {
  const sents = fcSplitSentences("Doses, e.g. 5 mg daily, lowered pressure over time. Fig. 2 shows the same pattern clearly.");
  assert.equal(sents.length, 2, JSON.stringify(sents));
  assert.ok(sents[0].text.includes("e.g. 5 mg"), sents[0].text);
});
await test("medium11 reversed range keeps endpoints only, year bracket stays text", () => {
  const steps = fcExtractSteps("- Pressure fell after treatment [3-1].\n- The cohort enrolled in [2024] at two sites [2].", 7, 4);
  assert.deepEqual([...steps[0].cites].sort(), [1, 3], JSON.stringify(steps[0]));
  assert.ok(steps[1].text.includes("[2024]"), steps[1].text);
  assert.deepEqual(steps[1].cites, [2]);
});
await test("medium11 every cite rides the step through load and build", () => {
  const chart = {
    nodes: [{ id: "a", type: "evidence", label: "Claim", detail: "", sourceIdx: 1, cites: [2, 1] }],
    edges: [],
    sources: [{ title: "Paper one" }, { title: "Paper two" }],
  };
  const steps = fcStepsFromChart(chart);
  assert.deepEqual(steps[0].cites, [2, 1]);
  const makeNode = (type, x, y, label, extra = {}) => ({ id: "tmp", type, x, y, w: 200, h: 92, label, ...extra });
  const built = fcBuildChain(steps, "down", makeNode, chart.sources);
  assert.deepEqual(built.nodes[0].cites, [2, 1]);
});
await test("medium12 evidence needs a real paper record behind the index", () => {
  for (const sources of [[null], [{}], [{ title: "  " }], ["paper"]]) {
    const steps = fcStepsFromChart({
      nodes: [{ id: "a", type: "evidence", label: "Claim", sourceIdx: 0 }],
      edges: [], sources,
    });
    assert.equal(steps[0].type, "process", JSON.stringify(sources));
  }
  const ok = fcStepsFromChart({
    nodes: [{ id: "a", type: "evidence", label: "Claim", sourceIdx: 0 }],
    edges: [], sources: [{ doi: "10.1/x" }],
  });
  assert.equal(ok[0].type, "evidence");
});

// Studio helpers for blank labels, outline, badges, source lines.
const studio = extract("src/flowcharts.jsx", [
  "FC_NODE_TYPES", "fcSeq", "fcId", "fcNewNode", "fcEsc", "fcBounds",
  "FC_EXPORT_COLORS", "fcNodeSvg", "fcSvgString", "fcToMarkdown",
  "fcPorts", "fcEdgeGeom",
], { fcWrapBounded });
await test("medium7 a blank step stays blank, no invented word", () => {
  const built = fcBuildChain([
    { id: "s1", label: "", type: "process", detail: "", sourceIdx: undefined },
    { id: "s2", label: "Real step", type: "evidence", detail: "", sourceIdx: 0 },
    { id: "s3", label: "", type: "evidence", detail: "", sourceIdx: 0 },
  ], "down", studio.fcNewNode, [{ title: "Paper" }]);
  assert.equal(built.nodes[0].label, "");
  assert.equal(built.nodes[2].label, "");
});
await test("medium16 outline walks a cycle component beside a chain", () => {
  const nodes = [
    { id: "a", type: "process", label: "Alpha" },
    { id: "b", type: "process", label: "Beta" },
    { id: "c", type: "process", label: "Gamma" },
    { id: "d", type: "process", label: "Delta" },
  ];
  const edges = [
    { from: "a", to: "b", label: "" },
    { from: "c", to: "d", label: "" },
    { from: "d", to: "c", label: "" },
  ];
  const out = studio.fcToMarkdown(nodes, edges, "Map");
  for (const word of ["Alpha", "Beta", "Gamma", "Delta"]) assert.ok(out.includes(word), `${word} missing:\n${out}`);
});
await test("medium16 svg badges number steps, not Start", () => {
  const nodes = [
    { id: "s", type: "start", label: "Start", x: 0, y: 0, w: 148, h: 58 },
    { id: "a", type: "process", label: "Alpha", x: 0, y: 100, w: 200, h: 92 },
    { id: "b", type: "process", label: "Beta", x: 0, y: 260, w: 200, h: 92 },
  ];
  const svg = studio.fcSvgString(nodes, [{ from: "s", to: "a" }, { from: "a", to: "b" }], "Map");
  assert.ok(svg.includes(">1</text>"), svg.slice(0, 400));
  assert.ok(!svg.includes(">3</text>"), "badge counted the Start box");
});
await test("medium12 text outline names the paper behind evidence", () => {
  const nodes = [{ id: "a", type: "evidence", label: "Claim", sourceIdx: 0, detail: "Full sentence here." }];
  const out = studio.fcToMarkdown(nodes, [], "Map", [{ title: "A real paper", doi: "10.1234/abc" }]);
  assert.ok(out.includes("A real paper"), out);
  assert.ok(out.includes("10.1234/abc"), out);
  assert.ok(out.includes("Full sentence here."), out);
});
await test("medium22 outline indent stays bounded on a long chain", () => {
  const nodes = Array.from({ length: 2000 }, (_, i) => ({ id: `n${i}`, type: "process", label: `Step ${i}` }));
  const edges = Array.from({ length: 1999 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}`, label: "" }));
  const out = studio.fcToMarkdown(nodes, edges, "Long");
  assert.ok(out.includes("Step 1999"));
  assert.ok(out.length < 200000, `outline blew up to ${out.length}`);
});

// High 3, 4, 5 client wiring.
await test("high3 save and background sync read the skipped count and ids", () => {
  const saveStart = appSrc.indexOf("const saveDiagramRecord");
  const save = appSrc.slice(saveStart, appSrc.indexOf("const handleSidebarCloseMobile", saveStart));
  assert.ok(save.includes("skippedIds"), "save path ignores skippedIds");
  assert.ok(save.includes("quotaSkipped"), "save path ignores quotaSkipped");
  assert.ok(!save.includes("flowchart-allow"), "save still spends quota through the old door");
  const syncStart = appSrc.indexOf("const flowchartsSyncTimer");
  const sync = appSrc.slice(syncStart, appSrc.indexOf("// Pushes name/username", syncStart));
  assert.ok(sync.includes("skipped"), "background sync ignores skipped");
  assert.ok(sync.includes("not saved to your account"), "background sync has no plain skipped toast");
  assert.ok(studioSrc.includes("maxLength={2000}"), "detail field has no length cap");
});
await test("high4 flowchart allow door only peeks, the write meters", () => {
  const start = proSrc.indexOf("async function handleFlowchartAllow");
  const seg = proSrc.slice(start, proSrc.indexOf("// ── POST: list-lifetime", start));
  assert.ok(!seg.includes("consumeFlowchart"), "allow door still consumes");
  assert.ok(seg.includes("getFlowchartCount"), "allow door does not read the count");
  assert.ok(dataSrc.includes("user_flowchart_known_ids"), "server keeps no known id ledger");
  assert.ok(dataSrc.includes("quotaSkipped"), "server does not report quota skips");
});
await test("high5 loads, reset, and undo wait while a save is in flight", () => {
  const guardStart = studioSrc.indexOf("const guardLoad");
  const guard = studioSrc.slice(guardStart, studioSrc.indexOf("const guardRef", guardStart));
  assert.ok(guard.includes("saveInFlightRef"), "load guard ignores the save flight");
  const loadStart = studioSrc.indexOf("const doLoadSteps");
  const load = studioSrc.slice(loadStart, studioSrc.indexOf("const guardLoad", loadStart));
  assert.ok(load.includes("saveInFlightRef"), "load path itself is not blocked during save");
  const undoStart = studioSrc.indexOf("const undo =");
  const undo = studioSrc.slice(undoStart, studioSrc.indexOf("const applySteps", undoStart));
  assert.ok(undo.includes("saveInFlightRef"), "undo can retarget a save in flight");
});
await test("medium13 read only export is blocked with a plain reason", () => {
  const start = studioSrc.indexOf("const guardExport");
  const seg = studioSrc.slice(start, studioSrc.indexOf("const doExportSVG", start));
  assert.ok(seg.includes("readOnly"), "export guard ignores read only");
});
await test("medium14 zoom and fit report the scale actually drawn", () => {
  assert.ok(!studioSrc.includes("Math.max(Math.round(bounds.w * zoom), 640)"), "640 floor still overrides zoom");
  assert.ok(studioSrc.includes("displayScale"), "percent readout does not use drawn scale");
});
await test("medium10 sentence picker disables sentences with no honest label", () => {
  assert.ok(studioSrc.includes("fcLabelFromSentence(sent.text)"), "picker does not check label honesty");
  assert.ok(studioSrc.includes("cannot be shortened honestly"), "picker gives no reason");
});
await test("medium18 sync signature sees content, not only ids and stamps", () => {
  const { flowchartListSig } = extract("src/CerebrumApp.jsx", ["flowchartListSig"]);
  const a = [{ id: "x", title: "Old", updatedAt: 5, nodes: [{ id: "n", label: "One" }], edges: [], sources: [] }];
  const b = [{ id: "x", title: "New", updatedAt: 5, nodes: [{ id: "n", label: "Two" }], edges: [], sources: [] }];
  assert.notEqual(flowchartListSig(a), flowchartListSig(b));
  assert.equal(flowchartListSig(a), flowchartListSig(JSON.parse(JSON.stringify(a))));
});

// Server: quota bound to the write, skipped honesty, corrupt lists.
{
  const { DatabaseSync } = await import("node:sqlite");
  const { createHash } = await import("node:crypto");
  const { onRequest } = await import(join(root, "functions/api/data.js"));
  const sqlite = new DatabaseSync(":memory:");
  const wrapStmt = (sql) => {
    let vals = [];
    const stmt = {
      bind: (...v) => { vals = v; return stmt; },
      first: async () => { const r = sqlite.prepare(sql).get(...vals); return r === undefined ? null : r; },
      all: async () => ({ results: sqlite.prepare(sql).all(...vals) }),
      run: async () => { const info = sqlite.prepare(sql).run(...vals); return { success: true, meta: { changes: Number(info.changes || 0) } }; },
    };
    return stmt;
  };
  const db = {
    prepare: (sql) => wrapStmt(sql),
    exec: async (sql) => { sqlite.exec(sql); return { results: [] }; },
    batch: async (stmts) => { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
  };
  const env = { DB: db };
  sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, email_lower TEXT, username TEXT, name TEXT, affiliation TEXT, show_affiliation INTEGER, discoverable INTEGER, plan TEXT, pro_source TEXT, pro_interval TEXT, stripe_customer_id TEXT, created_at INTEGER)");
  sqlite.exec("CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT, created_at INTEGER, expires_at INTEGER)");
  const hash = (s) => createHash("sha256").update(s).digest("hex");
  const now = Date.now();
  const tokens = {};
  for (const [id, plan] of [["usr_free", null], ["usr_pro", "pro"], ["usr_other", null], ["usr_big", "pro"]]) {
    sqlite.prepare("INSERT INTO users (id, email, email_lower, username, name, show_affiliation, plan) VALUES (?, ?, ?, ?, ?, 1, ?)")
      .run(id, `${id}@example.com`, `${id}@example.com`, id, id, plan);
    tokens[id] = `token-${id}`;
    sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
      .run(hash(tokens[id]), id, now, now + 3600000);
  }
  const call = async (uid, method, path, body) => {
    const headers = { Cookie: "cb_sess=" + tokens[uid] };
    if (method === "POST") { headers["Content-Type"] = "application/json"; headers.Origin = "https://askcerebrum.org"; }
    const req = new Request("https://askcerebrum.org/api/data" + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined,
    });
    const res = await onRequest({ request: req, env, waitUntil: () => {} });
    return { status: res.status, json: await res.json() };
  };
  const chart = (id, extra = {}) => ({
    id, title: `Chart ${id}`, nodes: [{ id: "n1", type: "process", label: "Step" }],
    edges: [], sources: [], direction: "down", updatedAt: now, ...extra,
  });
  const push = (uid, items, baseRevision) =>
    call(uid, "POST", "", { resource: "flowcharts", action: "replace-all", items, baseRevision });
  const usage = (uid) => {
    try {
      const row = sqlite.prepare("SELECT flowcharts FROM pro_usage WHERE user_id = ?").get(uid);
      return row ? row.flowcharts : 0;
    } catch { return 0; }
  };
  const heldIds = (uid) => sqlite.prepare("SELECT id FROM user_flowcharts WHERE user_id = ? ORDER BY id").all(uid).map((r) => r.id);

  await test("high4 free push of three new ids writes one and meters one", async () => {
    const save = await push("usr_free", [chart("c1"), chart("c2"), chart("c3")], 0);
    assert.equal(save.status, 200, JSON.stringify(save.json));
    assert.equal(save.json.count, 1, JSON.stringify(save.json));
    assert.equal(save.json.skipped, 2);
    assert.equal(save.json.quotaSkipped, 2);
    assert.deepEqual([...save.json.skippedIds].sort(), ["c2", "c3"]);
    assert.deepEqual(heldIds("usr_free"), ["c1"]);
    assert.equal(usage("usr_free"), 1);
  });
  await test("high4 resaving a held diagram never meters again", async () => {
    const save = await push("usr_free", [chart("c1", { title: "Edited" })], 1);
    assert.equal(save.json.count, 1, JSON.stringify(save.json));
    assert.equal(save.json.skipped, 0);
    assert.equal(usage("usr_free"), 1);
  });
  await test("high4 delete then undo of the same id never meters again", async () => {
    const del = await push("usr_free", [], 2);
    assert.equal(del.json.count, 0);
    const undo = await push("usr_free", [chart("c1")], 3);
    assert.equal(undo.json.count, 1, JSON.stringify(undo.json));
    assert.equal(usage("usr_free"), 1);
  });
  await test("high4 an imported id the account never held meters at the cap", async () => {
    const save = await push("usr_free", [chart("c1"), chart("imported9")], 4);
    assert.equal(save.json.count, 1, JSON.stringify(save.json));
    assert.equal(save.json.quotaSkipped, 1);
    assert.deepEqual(heldIds("usr_free"), ["c1"]);
    assert.equal(usage("usr_free"), 1);
  });
  await test("high4 a conflict push meters nothing and writes nothing", async () => {
    const save = await push("usr_free", [chart("brandnew")], 0);
    assert.equal(save.status, 409, JSON.stringify(save.json));
    assert.deepEqual(heldIds("usr_free"), ["c1"]);
    assert.equal(usage("usr_free"), 1);
  });
  await test("high3 oversize chart is skipped by id and meters nothing", async () => {
    const big = chart("toobig", { sources: [{ title: "x".repeat(260000) }] });
    const save = await push("usr_big", [big, chart("fits")], 0);
    assert.equal(save.json.count, 1, JSON.stringify(save.json).slice(0, 200));
    assert.equal(save.json.skipped, 1);
    assert.deepEqual(save.json.skippedIds, ["toobig"]);
    assert.equal(usage("usr_big"), 1, "only the written chart counts");
  });
  await test("high4 pro push writes all and records real usage", async () => {
    const save = await push("usr_pro", [chart("p1"), chart("p2"), chart("p3")], 0);
    assert.equal(save.json.count, 3, JSON.stringify(save.json));
    assert.equal(save.json.skipped, 0);
    assert.equal(usage("usr_pro"), 3);
  });
  await test("medium17 duplicate and foreign ids skip instead of failing the batch", async () => {
    const save = await push("usr_other", [chart("c1"), chart("own1"), chart("own1")], 0);
    assert.equal(save.status, 200, JSON.stringify(save.json));
    assert.equal(save.json.count, 1, JSON.stringify(save.json));
    assert.equal(save.json.skipped, 2);
    assert.deepEqual(heldIds("usr_other"), ["own1"]);
    assert.deepEqual(heldIds("usr_free"), ["c1"], "foreign row was stolen or deleted");
    assert.equal(usage("usr_other"), 1, "foreign and duplicate ids metered nothing");
  });
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

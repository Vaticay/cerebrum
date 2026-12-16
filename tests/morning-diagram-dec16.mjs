/**
 * Morning Dec 16 Lane A pins: diagram studio scope, corrupt charts,
 * outline export, evidence grounding, and the fcLabel low family.
 * Lane E items 3, 8, 20, 21 plus citation ranges, long word wrap,
 * and NaN SVG geometry.
 *
 * Pure helpers run against the real src/fcLabel.js. The JSX export
 * helpers are extracted verbatim from src/flowcharts.jsx and run in
 * a vm, the same pattern diagram-grounding.mjs uses for merges.
 * Run with: node tests/morning-diagram-dec16.mjs
 */

import { strict as assert } from "node:assert";
import fs from "node:fs";
import vm from "node:vm";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fc = await import(join(root, "src/fcLabel.js"));
const {
  fcCompressStep, fcLabelFromSentence, fcExtractSteps, fcSplitSentences,
  fcWrapBounded, fcStepFromNode, fcStepsFromChart, fcChartNeedsConversion,
  fcBuildChain,
} = fc;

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
function group(name) { console.log(`\n${name}`); }

/* Extract named top level functions and consts from flowcharts.jsx. */
function extractStudio(names) {
  const src = fs.readFileSync(join(root, "src/flowcharts.jsx"), "utf8");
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
  const context = vm.createContext({ fcWrapBounded });
  vm.runInContext(js, context);
  return context;
}
const studio = extractStudio([
  "fcEsc", "fcBounds", "FC_EXPORT_COLORS", "fcNodeSvg", "fcSvgString",
  "fcToMarkdown", "fcPorts", "fcEdgeGeom", "fcOneLine", "fcSafeNum",
  "fcSafeSvgNode",
]);
const studioSrc = fs.readFileSync(join(root, "src/flowcharts.jsx"), "utf8");

// ── Item 3: labels must not delete scope ─────────────────────────────
group("Item 3 scope is incompressible, unsafe returns empty");

await test("parenthetical population scope is never deleted", () => {
  const s = "Creatine supplementation increases muscle strength (in young men).";
  const out = fcCompressStep(s);
  assert.ok(out === "" || out.includes("young men"), `scope deleted: ${out}`);
  assert.equal(fcLabelFromSentence(s), "Creatine supplementation increases muscle strength (in young men)");
});

await test("short parenthetical scope survives whole", () => {
  assert.equal(fcCompressStep("Drug lowers pressure (in children)."), "Drug lowers pressure (in children)");
});

await test("trailing adjunct scope is never deleted to fit", () => {
  const s = "The compound kills cancer cells in cell culture dishes over several days of exposure.";
  const out = fcCompressStep(s);
  assert.ok(out === "" || out.includes("cell culture"), `scope deleted: ${out}`);
  assert.ok(fcLabelFromSentence(s).includes("cell culture"), "hand picked label lost scope");
  const t = "Treatment lowered blood pressure in patients with severe kidney disease during the trial period.";
  const out2 = fcCompressStep(t);
  assert.ok(out2 === "" || out2.includes("kidney disease"), `scope deleted: ${out2}`);
});

await test("unsafe sentence returns empty from fcLabelFromSentence, no raw cut", () => {
  const long = "The treatment improved the primary outcome measure across the whole study population over the full follow up period, while the effect was absent in children under twelve years of age in every site.";
  assert.equal(fcLabelFromSentence(long), "");
  assert.equal(fcLabelFromSentence("The drug did not lower mortality in older adults."), "");
});

await test("incompressible sentence past the label limit is skipped, not cut", () => {
  const long = "The drug may lower blood pressure in some patients with resistant hypertension who also have chronic kidney disease and a long history of poor response to every standard treatment tried before enrollment in the study.";
  assert.ok(long.length > 120);
  assert.equal(fcLabelFromSentence(long), "");
});

await test("plain sentences still compress and definitional asides still drop", () => {
  assert.equal(fcCompressStep("The study found that metformin lowers blood glucose."), "Metformin lowers blood glucose");
  assert.equal(fcCompressStep("Metformin (a biguanide) lowers hepatic glucose output."), "Metformin lowers hepatic glucose output");
});

// ── Item 8: corrupt charts flag conversion, fields coerce ────────────
group("Item 8 corrupt charts");

const node = (id, extra = {}) => ({ id, type: "process", label: String(id), x: 0, y: 0, ...extra });

await test("cycle flags conversion", () => {
  const chart = { nodes: [node("a"), node("b")], edges: [{ from: "a", to: "b" }, { from: "b", to: "a" }] };
  assert.equal(fcChartNeedsConversion(chart), true);
});

await test("self loop flags conversion", () => {
  const chart = { nodes: [node("a")], edges: [{ from: "a", to: "a" }] };
  assert.equal(fcChartNeedsConversion(chart), true);
});

await test("duplicate node ids flag conversion", () => {
  const chart = { nodes: [node("a"), node("a")], edges: [] };
  assert.equal(fcChartNeedsConversion(chart), true);
});

await test("dangling edge flags conversion", () => {
  const chart = { nodes: [node("a")], edges: [{ from: "a", to: "missing" }] };
  assert.equal(fcChartNeedsConversion(chart), true);
  const chart2 = { nodes: [node("a")], edges: [{ from: "missing", to: "a" }] };
  assert.equal(fcChartNeedsConversion(chart2), true);
});

await test("simple chain still opens normally", () => {
  const chart = { nodes: [node("a"), node("b")], edges: [{ from: "a", to: "b", label: "" }] };
  assert.equal(fcChartNeedsConversion(chart), false);
});

await test("label and detail coerce to strings, objects become empty", () => {
  const step = fcStepFromNode({ id: "x", label: { bad: 1 }, detail: ["no"], type: "process" });
  assert.equal(step.label, "");
  assert.equal(step.detail, "");
  const step2 = fcStepFromNode({ id: "y", label: 42, detail: true, type: "process" });
  assert.equal(step2.label, "42");
  assert.equal(step2.detail, "true");
});

await test("sourceIdx keeps only nonnegative integers", () => {
  for (const bad of [1.5, NaN, -1, Infinity, "0", null]) {
    assert.equal(fcStepFromNode({ id: "x", label: "L", sourceIdx: bad }).sourceIdx, undefined, `kept ${bad}`);
  }
  assert.equal(fcStepFromNode({ id: "x", label: "L", sourceIdx: 0 }).sourceIdx, 0);
  assert.equal(fcStepFromNode({ id: "x", label: "L", sourceIdx: 3 }).sourceIdx, 3);
});

// ── Item 20: outline export ──────────────────────────────────────────
group("Item 20 outline export");

await test("long chain outline does not overflow the stack", () => {
  const nodes = Array.from({ length: 5000 }, (_, i) => ({ id: `n${i}`, type: "process", label: `Step ${i}` }));
  const edges = Array.from({ length: 4999 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}`, label: "" }));
  const out = studio.fcToMarkdown(nodes, edges, "Long");
  assert.ok(out.includes("Step 4999"), "last step missing from outline");
});

await test("newlines stripped from title, label, and edge label", () => {
  const nodes = [
    { id: "a", type: "process", label: "First\n# Fake heading" },
    { id: "b", type: "process", label: "Second\r\nline" },
  ];
  const edges = [{ from: "a", to: "b", label: "yes\n# Also fake" }];
  const out = studio.fcToMarkdown(nodes, edges, "Real title\n# Second title");
  const headings = out.split("\n").filter((ln) => ln.startsWith("# "));
  assert.deepEqual(headings, ["# Real title # Second title"]);
  assert.ok(!out.split("\n").some((ln) => ln.startsWith("# Fake")), "label injected a heading");
  assert.ok(out.includes("First # Fake heading"), "label words should survive on one line");
});

// ── Item 21: evidence needs a paper, ids dedupe ──────────────────────
group("Item 21 evidence grounding and id dedupe");

const makeNode = (type, x, y, label, extra = {}) => ({ id: "tmp", type, x, y, w: 200, h: 92, label, ...extra });

await test("evidence with no source coerces to process in the chain", () => {
  const { nodes } = fcBuildChain([
    { id: "s1", label: "Claim", type: "evidence", detail: "", sourceIdx: undefined },
  ], "down", makeNode, []);
  assert.equal(nodes[0].type, "process");
});

await test("evidence whose sourceIdx does not resolve coerces to process", () => {
  const { nodes } = fcBuildChain([
    { id: "s1", label: "Claim", type: "evidence", detail: "", sourceIdx: 5 },
    { id: "s2", label: "Grounded", type: "evidence", detail: "", sourceIdx: 0 },
  ], "down", makeNode, [{ title: "Paper" }]);
  assert.equal(nodes[0].type, "process");
  assert.equal(nodes[1].type, "evidence");
  assert.equal(nodes[1].sourceIdx, 0);
});

await test("duplicate step ids build distinct nodes with no self edge", () => {
  const { nodes, edges } = fcBuildChain([
    { id: "dup", label: "One", type: "evidence", detail: "", sourceIdx: undefined },
    { id: "dup", label: "Two", type: "evidence", detail: "", sourceIdx: undefined },
  ], "down", makeNode, []);
  assert.notEqual(nodes[0].id, nodes[1].id);
  assert.equal(edges.length, 1);
  assert.notEqual(edges[0].from, edges[0].to);
  assert.equal(nodes[0].type, "process");
  assert.equal(nodes[1].type, "process");
});

await test("duplicate node ids dedupe on load and both steps survive", () => {
  const chart = {
    nodes: [node("a", { label: "First copy" }), node("a", { label: "Second copy" })],
    edges: [],
    sources: [],
  };
  const steps = fcStepsFromChart(chart);
  assert.equal(steps.length, 2);
  assert.notEqual(steps[0].id, steps[1].id);
  assert.deepEqual(steps.map((s) => s.label).sort(), ["First copy", "Second copy"]);
});

await test("evidence step loads as process when its paper is not in the chart sources", () => {
  const chart = {
    nodes: [node("a", { type: "evidence", label: "Claim", sourceIdx: 2 })],
    edges: [],
    sources: [{ title: "Only paper" }],
  };
  const steps = fcStepsFromChart(chart);
  assert.equal(steps[0].type, "process");
  const ok = fcStepsFromChart({ ...chart, nodes: [node("a", { type: "evidence", label: "Claim", sourceIdx: 0 })] });
  assert.equal(ok[0].type, "evidence");
});

await test("studio cannot mark a sourceless step as paper backed", () => {
  assert.ok(studioSrc.includes("disabled={!stepSource}"), "evidence option is not disabled without a source");
  assert.ok(studioSrc.includes("dsBuild(steps, direction, activeSources)"), "chain build does not receive active sources");
});

// ── Low family ───────────────────────────────────────────────────────
group("Low family ranges, wrap, SVG geometry");

await test("citation ranges parse in extraction", () => {
  const steps = fcExtractSteps("- Metformin lowers glucose [1-3].\n- Insulin rises [2, 4-5].");
  assert.deepEqual(steps[0].cites, [1, 2, 3]);
  assert.deepEqual(steps[1].cites, [2, 4, 5]);
  assert.ok(!steps[0].text.includes("["), "range text leaked into step");
});

await test("citation ranges parse in split sentences, huge ranges stay bounded", () => {
  const sents = fcSplitSentences("Yields rose over ten days [1–3].");
  assert.deepEqual(sents[0].cites, [1, 2, 3]);
  const huge = fcExtractSteps("- A very long claim about glucose control [1-9999].");
  assert.ok(huge[0].cites.length <= 100, `range expanded to ${huge[0].cites.length}`);
});

await test("long single word wraps inside the budget", () => {
  const lines = fcWrapBounded("x".repeat(100), 24, 10);
  assert.ok(lines.length > 1, "long word stayed one line");
  assert.ok(lines.every((ln) => ln.length <= 24), `line over budget: ${lines.map((l) => l.length)}`);
  const bounded = fcWrapBounded("x".repeat(100), 24, 2);
  assert.ok(bounded.length <= 2 && bounded.every((ln) => ln.length <= 24));
});

await test("corrupt geometry produces no NaN in exported SVG", () => {
  const nodes = [
    { id: "a", type: "process", label: "One", x: "bad", y: NaN, w: undefined, h: null },
    { id: "b", type: "evidence", label: { bad: 1 }, x: 10, y: 200, w: -5, h: Infinity },
  ];
  const edges = [{ from: "a", to: "b", label: "go" }];
  const svg = studio.fcSvgString(nodes, edges, "Title");
  assert.ok(!svg.includes("NaN"), `NaN in SVG: ${svg.slice(0, 200)}`);
  assert.ok(!svg.includes("Infinity"), "Infinity in SVG");
  assert.ok(svg.includes('width="'), "svg width missing");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

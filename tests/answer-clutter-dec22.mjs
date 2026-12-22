import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }
const between = (a, b) => { const i = app.indexOf(a); assert.ok(i >= 0, `missing ${a}`); const j = app.indexOf(b, i); assert.ok(j > i, `missing ${b}`); return app.slice(i, j); };

await test("phone head keeps one count line before the answer", () => {
  const head = between('className="cb-query-meta"', 'className="cb-answer-wrap"');
  assert.ok(!head.includes("sources answered") && !head.includes("source${dbOutcomes.length"), "query meta still repeats sources answered");
  assert.ok(head.includes("<VerdictReadout"), "the one stance count line is gone"); assert.ok(between("function VerdictReadout", "function isYesNoQuestion").includes("return <KeyFigures"), "VerdictReadout is not the one count line");
  assert.ok(!head.includes("<ConsensusMeter"), "meter still stacks before the answer");
  assert.ok(!head.includes("<AnswerDiagnostics"), "diagnostics still stack before the answer");
});
await test("toolbar label does not repeat the cited count", () => {
  // Superseded next7 lane D Dec 22 2026: the readout label row is
  // gone whole, reading time rides the meta line, so no label can
  // repeat the cited count over the actions.
  assert.ok(!app.includes('className="cb-readout-label"'), "lone readout label row is back");
  const meta = between('className="cb-query-meta"', 'className="cb-answer-wrap"');
  assert.ok(meta.includes("min read"), "reading time left the meta line");
});
await test("diagnostics and meter sit below the answer body", () => {
  const body = app.indexOf('className="cb-answer-body"');
  const diag = app.indexOf("<AnswerDiagnostics t={t}");
  const meter = app.indexOf("<ConsensusMeter t={t}");
  assert.ok(diag > body, "diagnostics render before the answer body");
  assert.ok(meter > body, "meter renders before the answer body");
});
await test("duplicate source cards and provenance line are gone", () => {
  assert.ok(!app.includes("AnswerSourcesPanel"), "duplicate source cards remain");
  assert.ok(!app.includes("ProvenanceColophon"), "duplicate provenance line remains");
  assert.ok(!app.includes("The papers under this"), "duplicate source card heading remains");
});
await test("connection failure needs every source to truly not respond", () => {
  assert.ok(app.includes('databaseOutcomeLabel(x) === "no response"'), "connFailed does not check outcome labels");
  assert.ok(!app.includes("dbOutcomes.every((x) => !x.ok)"), "connFailed still treats not searched as no response");
});
await test("diagnostics issue count counts only real problems once", () => {
  assert.ok(app.includes("const issueCount = missingDidNotRespond.length + failedStages.length"), "issue count still counts limits or double counts degraded");
  assert.ok(!app.includes("missing.length + failedStages.length + (t.degraded ? 1 : 0)"), "old issue count remains");
});
await test("weak and name counts split cited from further reading", () => {
  const weak = between("if (weak || nameSearch) {", "const sc = stanceCountsFor(t);");
  assert.ok(weak.includes("citedOnlyTotal"), "weak branch does not print cited count");
  assert.ok(weak.includes("further reading"), "weak branch does not print further reading");
  assert.ok(!weak.includes("{total} paper"), "weak branch still merges the counts");
});
await test("flashpoints stack on a phone", () => {
  assert.ok(app.includes('gridTemplateColumns: isMobile ? "1fr" : "1fr auto 1fr"'), "flashpoint grid never stacks");
});
await test("copy listen and export use the wording on screen", () => {
  assert.ok(app.includes("answerPlainText(tierText || t.answer)"), "copy still uses original wording");
  assert.ok(app.includes("<AnswerPlayer text={tierText || t.answer}"), "listen still uses original wording");
  assert.ok(app.includes("exportAnswerToPDF(tierText || t.answer"), "export still uses original wording");
  assert.ok(app.includes("does not send the simpler wording"), "share does not say what it sends");
});
await test("one reading level control, not two", () => {
  const row = between("Reading level control", "Pro quota nudge");
  assert.equal((row.match(/onClick=\{doSimplify\}/g) || []).length, 1, "two simplify controls remain");
  assert.ok(row.includes("Make it simpler"), "plain action words are gone");
});
await test("still open section is labelled by what the cards are", () => {
  assert.ok(!app.includes('label: "Open questions"'), "rail still promises open questions");
  assert.ok(app.includes('label: "What is still open"'), "rail label missing");
  assert.ok(app.includes("What is still open · {cards.length}"), "section heading missing");
});
await test("error panel holds one state at a time", () => {
  const panel = between("function SearchErrorPanel", "AgentTrace retired");
  assert.ok(panel.includes('"Waiting on you"'), "waiting state missing");
  assert.ok(panel.includes('errorKind === "offline"'), "offline is not treated as waiting");
  assert.ok(panel.includes("waiting && actions.includes(\"retry\")"), "retry button still shows while work runs behind the panel");
});
await test("evidence rail why line carries one label", () => {
  assert.ok(!app.includes("`Cited for the claim: ${citedClaim}`"), "why line still repeats its label");
  assert.ok(app.includes("Why this paper is here: "), "why label gone entirely");
});
await test("impact estimate lives in diagnostics, not the byline", () => {
  const byline = between("{done && (\n          <div style={{ ...S.byline", "Trust release");
  assert.ok(!byline.includes("fmtImpactEnergy"), "impact still crowds the byline");
  const diag = between("function AnswerDiagnostics", "function EvidenceRail");
  assert.ok(diag.includes("fmtImpactEnergy(t.impact)"), "impact missing from diagnostics");
  assert.ok(diag.includes("estimate"), "impact method note missing");
});
await test("phone toolbar is one row and stance line does not repeat counts", () => {
  assert.ok(!app.includes(".cb-controls { flex-direction: column"), "phone toolbar still stacks full width");
  assert.ok(app.includes("parts.length > 0"), "stance line still repeats cited counts beside the query meta");
});
console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

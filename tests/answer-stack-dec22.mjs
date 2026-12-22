import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }
const between = (a, b) => { const i = app.indexOf(a); assert.ok(i >= 0, `missing ${a}`); const j = app.indexOf(b, i); assert.ok(j > i, `missing ${b}`); return app.slice(i, j); };

await test("evidence map folds to one row and drops its explainer", () => {
  const map = between("function EvidenceMap", "function EvidenceBand");
  assert.ok(map.includes("<AnswerFold"), "evidence map still renders open");
  assert.ok(map.includes("Evidence map · ${rows.length} key claim"), "fold summary lost the claim count");
  assert.ok(!map.includes("Read from the answer's own citations"), "map explainer sentence remains");
  assert.ok(map.includes("claimRowsFromAnswer"), "claim rows are gone, not folded");
});
await test("sources lead the stack, map sits below the evidence band", () => {
  const band = app.indexOf("<EvidenceBand t={t}");
  const map = app.indexOf("<EvidenceMap t={t}");
  assert.ok(band > 0 && map > band, "evidence map still stacks before the sources");
});
await test("evidence band counts print once, on the tabs", () => {
  const band = between("function EvidenceBand", "PASS 2 — ANSWER DIAGNOSTICS");
  assert.ok(band.includes('eyebrow="Evidence"'), "band eyebrow still repeats the counts");
  assert.ok(band.includes("Bibliography · {partitionSources(sources).cited.length} cited"), "cited count left the tab");
  assert.ok(band.includes("further reading"), "further reading count left the tab");
  assert.ok(band.includes("videos.length > 0 || videosPending"), "empty videos tab still shows");
});
await test("bibliography controls earn their rows", () => {
  const bib = between("function Bibliography", "function BibEntry");
  assert.ok(!bib.includes("Hide bibliography"), "hide bibliography row remains");
  assert.ok(bib.includes("sources.length > 8"), "filter and order rows show for three papers");
  assert.ok(bib.includes("Show all ${sources.length} sources"), "further reading fold is gone");
  assert.ok(bib.includes("Copy references"), "copy references is gone");
});
await test("bibliography rows stop repeating themselves", () => {
  const row = between("function BibEntry", "Moved to src/designSystem.jsx: S_toolbarBtnBase");
  assert.ok(!row.includes("Cited in this answer"), "every row still wears the cited pill");
  assert.ok(row.includes("Further reading: not cited above"), "further reading label is gone");
  assert.ok(row.includes('rawDomain.startsWith("doi.org/")'), "doi link still prints twice");
});
await test("fact check absence folds with its state named, flagged stays open", () => {
  const fc = between("{done && (\n        <div ref={fcSectionRef}", "The stance ledger replaces");
  assert.ok(fc.includes("<AnswerFold"), "fact check absence still renders as a full card");
  assert.ok(fc.includes("Fact check · check did not run"), "fold summary does not name the state");
  assert.ok(fc.includes("Fact check · check failed"), "failed state is not named on the fold");
  assert.ok(fc.includes("<FactCheck fc={t.factCheck}"), "real fact check results are gone");
  assert.ok(!fc.includes("tray>"), "fact check still sits in a tray");
});
await test("disagreement sentence prints once and quiet states fold", () => {
  assert.equal((app.match(/No disagreement verdict was shipped for this answer\./g) || []).length, 1, "duplicate disagreement sentence remains in code");
  const dis = between("Where the literature disagrees", "Flashpoints · {t.literatureConflicts.length}");
  assert.ok(dis.includes("<AnswerFold"), "quiet disagreement state still renders open");
  assert.ok(dis.includes("Where the literature disagrees · no verdict shipped"), "fold summary does not name the state");
  assert.ok(app.includes("<StanceLedger turn={t}"), "stance ledger is gone");
});
await test("compare drops its title, explainer, and empty shell", () => {
  const cmp = between("function EvidenceSection", "function SprocketRow");
  assert.ok(!cmp.includes("The receipts, in one place"), "compare title remains");
  assert.ok(!cmp.includes("Compare them as a table"), "compare explainer remains");
  assert.ok(!cmp.includes("Nothing to compare"), "empty compare shell remains");
  assert.ok(cmp.includes('"table", "Table"') && cmp.includes('"network", "Network"') && cmp.includes('"arc", "Arc"'), "compare tools are gone");
});
await test("meter and record stop explaining themselves", () => {
  const meter = between("function ConsensusMeter", "Nova on the search surface");
  assert.ok(!meter.includes("The bar is weighted by study type"), "meter explainer remains");
  assert.ok(meter.includes("How the studies lean"), "stance meter is gone");
  const rec = between("function SearchRecordPanel", "function RecordComparison");
  assert.ok(rec.includes("record ? null : sentence"), "coverage sentence still stacks above the record fold");
  assert.ok(rec.includes("Search record"), "search record fold is gone");
});
await test("default constraints blurb stands down, active filter still named", () => {
  const filt = between("function EvidenceFilter", "SignalComposer: the query line");
  assert.ok(filt.includes("(!hideBlurb && (open || !isDefault))"), "default tier paragraph still prints under the follow up");
  assert.ok(filt.includes("Add constraints"), "constraints toggle is gone");
});
await test("jump rail opens the fold it lands on", () => {
  const jump = between("const jumpToSection", "const scrollCompare");
  assert.ok(jump.includes("querySelector(\"details\")"), "rail lands on a closed fold");
  assert.ok(jump.includes("setAttribute(\"open\""), "rail does not open the fold");
});
await test("honesty surfaces stay reachable below the answer", () => {
  for (const s of ["<AnswerDiagnostics t={t}", "<ConsensusMeter t={t}", "<SearchRecordPanel t={t}", "<EvidenceBand t={t}", "<EvidenceMap t={t}", "eyebrow=\"Next steps\"", "WatchTopicButton"]) {
    assert.ok(app.includes(s), `${s} vanished`);
  }
});
console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

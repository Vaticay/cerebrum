import { strict as assert } from "node:assert";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const derive = readFileSync(join(root, "src/derive/DerivationSurface.jsx"), "utf8");
const flow = readFileSync(join(root, "src/flowcharts.jsx"), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

await test("diagram seeds from library history when session is empty", async () => {
  assert.ok(existsSync(join(root, "src/latestAnswer.js")), "latestAnswer helper missing");
  const { latestLibraryAnswer, latestSessionAnswer } = await import(join(root, "src/latestAnswer.js"));
  const hist = [
    { title: "Newest", turns: [{ q: "why fog", answer: "  " }, { q: "why back", answer: "Droplets form again.", sources: [{ title: "P1" }] }] },
    { title: "Older", turns: [{ q: "old q", answer: "Old answer.", sources: [] }] },
  ];
  assert.deepEqual(latestLibraryAnswer(hist), { title: "why back", answerText: "Droplets form again.", sources: [{ title: "P1" }] });
  assert.equal(latestLibraryAnswer([]), null);
  assert.equal(latestLibraryAnswer([{ turns: [{ q: "x", answer: "" }] }]), null);
  assert.equal(latestLibraryAnswer([{ title: "T", allSources: [{ title: "A" }], turns: [{ q: "q", answer: "Ans." }] }]).sources[0].title, "A");
  assert.equal(latestSessionAnswer([{ q: "a", answer: "One." }, { q: "b", answer: "" }]).answerText, "One.");
  assert.ok(app.includes("latestSessionAnswer(turns) || latestLibraryAnswer(history)"), "studio caller does not fall back to history");
});

await test("checker step reason stands over Remove on the phone", () => {
  assert.ok(derive.includes("dv-algebra-row"), "algebra row has no phone ordering scope");
  const phone = derive.slice(derive.indexOf("@media (max-width:700px)"), derive.indexOf("@media (max-width:560px)"));
  assert.ok(phone.includes(".dv-algebra-row .dv-main{display:contents}"), "main does not release its children for ordering");
  const marginOrder = phone.match(/\.dv-algebra-row \.dv-margin-meta\{[^}]*order:(\d)/);
  const toolsOrder = phone.match(/\.dv-algebra-row \.dv-steptools\{[^}]*order:(\d)/);
  assert.ok(marginOrder && toolsOrder, "reason or tools order missing");
  assert.ok(Number(marginOrder[1]) < Number(toolsOrder[1]), "reason still orders under Remove");
});

await test("answer head spends no lone row on reading time", () => {
  const meta = app.slice(app.indexOf('className="cb-query-meta"'), app.indexOf('className="cb-answer-wrap"'));
  assert.ok(meta.includes("min read"), "reading time is not in the meta line");
  assert.ok(!app.includes('className="cb-readout-label"'), "lone readout label row remains");
  const bar = app.slice(app.indexOf('role="toolbar" aria-label="Answer actions"') - 600, app.indexOf('role="toolbar" aria-label="Answer actions"'));
  assert.ok(bar.includes("marginBottom: 12"), "toolbar row spacing not tightened");
});


await test("hunter: diagram canvas panel cannot outgrow a 320 phone", () => {
  const panel = flow.slice(flow.indexOf("Main area"), flow.indexOf("Fit whole diagram"));
  assert.ok(panel.includes('maxWidth: isMobile ? "100%"'), "canvas panel has no width cap");
  assert.ok(panel.includes('boxSizing: "border-box"'), "canvas panel padding adds past the screen");
});

await test("hunter: answer actions and meta hold one row at 320", () => {
  assert.ok(app.includes("@media (max-width: 380px)"), "no small phone head rule");
  const small = app.slice(app.indexOf("@media (max-width: 380px)"));
  assert.ok(small.includes(".cb-ctlbtn { padding: 0 7px; }"), "action padding not tightened at 320");
  assert.ok(app.includes('className="cb-meta-fact"'), "meta facts can split from their dot");
  assert.ok(app.includes(".cb-meta-fact { white-space: nowrap; }"), "meta fact can wrap mid fact");
});

await test("hunter: library tab count never orphans under its label", () => {
  assert.ok(app.includes('className="cb-lib-tab-label"'), "tab label has no wrap guard");
  assert.ok(app.includes(".cb-lib-tab-label { overflow-wrap: anywhere; }") || app.includes("cb-lib-tab-count"), "count can orphan");
});

console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Lane A, answers wave eight finish, Dec 30 2026. Live 4ea1efc
 * eyes single source, shelf 6 citable 1, rescue query skipped
 * retrieval budget spent. Plain mismatched phrasings, several
 * per shape, never the papers words in the question.
 * Run: node tests/eyes-depth-dec30-laneA.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}
const P = (title, abstract, extra = {}) => ({
  title, abstract, year: 2020, citations: 40, relevance: 80, score: 80, ...extra,
});

const EYES_QS = [
  "why do my eyes water when wind blows in my face",
  "why do my eyes run in cold air",
  "why does cold air make my eyes water",
  "how come tears stream down my face when the wind hits",
  "why do my eyes get watery on a windy day",
  "my eyes tear up every time i go out in the cold, why",
  "how come my eyes start watering when its windy",
  "what makes my eyes water in cold weather",
  "why do my eyes run like a tap in the wind",
  "why do my eyes water when i ride my bike",
];

const airCurrents = P("Ambient Air Currents Activate Corneal Nerves During Ocular Desiccation in Rats",
  "Ambient air currents cooled and dried the ocular surface. Corneal nerve endings fired as tear evaporation rose, and trigeminal afferent activity increased during ocular desiccation, driving reflex lacrimation.",
  { relevance: 58, score: 58 });
const reflex = P("Reflex tearing and lacrimation in response to ocular surface drying",
  "Ocular surface drying increased tear evaporation. Corneal sensory fibres triggered reflex tearing and lacrimal gland secretion, restoring the tear film.");
const evaporation = P("Tear evaporation and tear film breakup under moving air",
  "Moving air raised tear evaporation and shortened tear film breakup time. Lacrimation increased as the ocular surface dried.");
const digest = P("TFOS DEWS III: Digest",
  "A digest summarizing interdisciplinary research in dry eye disease since the TFOS DEWS II reports. Seven topics include epidemiology, pathophysiology, tear film, pain and sensation, and clinical trial design.",
  { relevance: 55, score: 55 });
const graft = P("Chronic ocular graft-versus-host disease: Immune injury, fibrosis, and ocular surface management",
  "Graft versus host disease injures the ocular surface. Management covers immunosuppression and fibrosis.",
  { relevance: 65, score: 65 });
const shelf = [digest, graft, airCurrents, reflex, evaporation];

await test("plain mismatched eyes phrasings resolve the wind tearing topic", () => {
  for (const q of EYES_QS) {
    assert.equal(S.bridgeMechanismTopic(q), "eyes water wind", q);
    assert.ok(S.bridgeMechanismSteps(q), q + " steps scaffold");
    assert.match(S.bridgeMechanismSteps(q), /evaporat/i, q);
    assert.match(S.bridgeMechanismSteps(q), /reflex tearing/i, q);
  }
});

await test("onion and sad crying phrasings do not steal the eyes topic", () => {
  assert.equal(S.bridgeMechanismTopic("why do onions make you cry when you cut them"), "onion cry");
  assert.equal(S.bridgeMechanismTopic("why does chopping an onion make my eyes sting"), "onion cry");
  assert.notEqual(S.bridgeMechanismTopic("why do tears stream down my face when i cry at sad films"),
    "eyes water wind");
  assert.notEqual(S.bridgeMechanismTopic("why do my eyes run when i have a cold and sneeze all day"),
    "eyes water wind");
});

await test("thin plan fires mechanism rescue for every phrasing at citable one", () => {
  for (const q of EYES_QS) {
    const plan = S.thinShelfRescuePlan({
      query: q, citableCount: 1, gatheredCount: 40, shelfCount: 6, mechanismPapers: 1,
    });
    assert.equal(plan.fire, true, q);
    assert.equal(plan.topic, "eyes water wind", q);
    assert.match(plan.query, /reflex tearing|lacrimation/i, q + " " + plan.query);
    assert.match(plan.query, /corneal|trigeminal/i, q);
    assert.match(plan.query, /evaporat|desiccat|air current/i, q);
    // Depth seat also fires when citable stands but mechanism is thin.
    const deep = S.thinShelfRescuePlan({
      query: q, citableCount: 5, gatheredCount: 40, shelfCount: 6, mechanismPapers: 1,
    });
    assert.equal(deep.fire, true, q + " mechanism under two");
    const stands = S.thinShelfRescuePlan({
      query: q, citableCount: 5, gatheredCount: 40, shelfCount: 6, mechanismPapers: 2,
    });
    assert.equal(stands.fire, false, q + " two mechanism papers stand");
  }
});

await test("gate seats at least two citable mechanism papers per phrasing", () => {
  for (const q of EYES_QS) {
    const ctx = S.conceptGateContext(shelf, q, null);
    const citableMech = shelf.filter((p, i) =>
      S.paperIsCitable(p, i + 1, ctx) && S.bridgeMechanismIsMechanismPaper(p, q));
    assert.ok(citableMech.length >= 2,
      q + " citable mechanism " + citableMech.length + " of " + shelf.length);
    assert.equal(S.bridgeMechanismIsMechanismPaper(digest, q), false, q + " digest off");
    assert.equal(S.bridgeMechanismIsMechanismPaper(graft, q), false, q + " graft off");
  }
});

await test("shelf ordering leads two mechanism papers over digest tail", () => {
  for (const q of EYES_QS) {
    const ordered = S.orderShelfForBridgeMechanism(
      [digest, graft], [digest, graft, airCurrents, reflex, evaporation], q);
    const lead = ordered.slice(0, 2);
    assert.ok(lead.every((p) => S.bridgeMechanismIsMechanismPaper(p, q)),
      q + " lead " + lead.map((p) => p.title).join(" | "));
  }
});

await test("wiring: rescue seat funded before ladder continuation and floor legs", () => {
  const rescueCall = src.indexOf("await runThinShelfRescue(true);");
  assert.ok(rescueCall > 0, "funded rescue call site present");
  const ladder = src.indexOf("while (\n      citableCount < SHELF_FLOOR_MINIMUM");
  assert.ok(ladder > 0, "ladder continuation present");
  assert.ok(rescueCall < ladder,
    "rescue runs before ladder continuation spends the slice");
  for (const leg of ["review-leg", "citation-ordered-leg", "shifted-requery"]) {
    const at = src.indexOf('roomOrTrim("' + leg + '"');
    assert.ok(at > rescueCall, leg + " after funded rescue seat");
  }
  // Once guard: a fired rescue never re searches the same query,
  // an unfired plan can still fire after the floor legs.
  assert.match(src, /thinRescueAttempted/, "once guard present");
  assert.match(src, /thinShelfRescueSourceCount\(headroomNow\)/,
    "partial pricing kept");
  assert.match(src, /skipped: "retrieval budget spent"/,
    "honest skip diag kept");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

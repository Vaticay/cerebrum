/**
 * Lane B, Dec 30 2026. Live f3419e5 probe: "why does dough
 * get bigger when you leave it sitting out" returned empty,
 * mode none, cited 0. Gathered 66, deduped 64, shelf 7,
 * finalList 0, relevanceGatedOut 6. The shelf was leaves and
 * dough fortification papers, so the gate was right to refuse
 * them. The failure sat upstream: no bridge joined the plain
 * words to yeast fermentation, carbon dioxide and proofing,
 * the scene words leave and sitting became central concepts
 * and expansion targets, and retrieval searched leaves and
 * sitting position instead of the mechanism. These pins use
 * plain mismatched language only, several phrasings, with
 * mechanism papers written in field words and the live off
 * topic shelf shapes as controls.
 * Run: node tests/dough-rise-dec30-laneB.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const P = (title, abstract, citations = 40) => ({
  title, abstract, year: 2019, citations,
});

const QUESTIONS = [
  "why does dough get bigger when you leave it sitting out",
  "why does bread dough rise on the counter",
  "what makes dough puff up while it sits",
  "how come my dough doubles in size sitting there",
  "why does dough expand as it rests",
  "why does dough rise when you leave it alone",
];

const MECH = P(
  "Gas production and dough expansion during yeast fermentation of wheat dough",
  "Saccharomyces cerevisiae ferments sugars in wheat dough and releases carbon dioxide. Gas cells expand as carbon dioxide diffuses into them, the gluten network stretches and retains the gas, and dough volume increases during proofing. Leavening rate depends on yeast activity and temperature.");
const MECH2 = P(
  "Carbon dioxide retention in bread dough: gluten network and gas cell stability during proofing",
  "During proofing, yeast fermentation produces carbon dioxide in bread dough. Expanding gas bubbles inflate the dough while the gluten matrix resists rupture and retains gas, so loaf volume rises before baking.");
/* Mechanism teaching with no curated group wording: gas
 * bubbles, gluten network and volume only. The gate must not
 * empty a shelf holding this paper on a scene word count. */
const MECH_PLAIN = P(
  "Gas bubbles and the gluten network in wheat dough",
  "Gas bubbles grow inside the dough while the gluten network stretches around them and holds the gas in. The trapped gas pushes the dough outward and its volume increases as it rests, until the network can stretch no further.");
const OFF = [
  P("Unlocking the Potential Use of Protein From Pumpkin and Spinach Leaves for Dough Fortification: A Comprehensive Investigation Into Dough Rheology and Nutritional Benefits",
    "Protein from pumpkin and spinach leaves was added to dough. Dough rheology, water absorption and nutritional benefits were measured in fortified dough samples."),
  P("Frozen Bread Dough Properties Modified by Thermostable Ice Structuring Proteins Extract from Chinese Privet Leaves",
    "Frozen bread dough was stored and thawed. Ice structuring proteins from privet leaves changed frozen dough properties and bread shelf life after storage."),
  P("High Throughput Field Phenotyping of Leaves, Leaf Sheaths, Culms and Ears of Spring Barley Cultivars at Anthesis and Dough Ripeness",
    "Spring barley leaves and ears were phenotyped in the field at anthesis and dough ripeness. Leaf sheath and culm traits predicted yield."),
  P("Local food processing and associated hygienic quality in greater Lome, Togo: Traditional cooked corn based dough akpan wrapped in species leaves",
    "Traditional cooked corn dough akpan wrapped in leaves was sampled for hygienic quality. Microbial counts in the cooked dough are reported."),
];

await test("every plain phrasing resolves the dough rise bridge and plain why", () => {
  for (const q of QUESTIONS) {
    assert.equal(S.bridgeMechanismTopic(q), "dough rise", q);
    assert.equal(S.isPlainWhyQuestion(q), true, q);
  }
});

await test("scene words stop binding as literal constraints", () => {
  for (const q of QUESTIONS) {
    const a = S.analyzeQuery(q);
    const phrases = (a.constraints || []).map((c) => c.phrase);
    assert.ok(!phrases.some((p) => /leave|sitting|counter/.test(p)),
      q + " constraints " + JSON.stringify(phrases));
  }
});

await test("retrieval words carry the mechanism, not leaves or sitting position", () => {
  for (const q of QUESTIONS) {
    const focused = S.focusedPhraseBridgeQuery(q, null) || "";
    const structured = S.buildStructuredQuery(q, null) || "";
    const rescue = S.zeroCitableRescueQuery(q, null) || "";
    const joined = focused + " | " + structured + " | " + rescue;
    assert.ok(/yeast fermentation|carbon dioxide|leavening/.test(joined),
      q + " -> " + joined);
    assert.ok(!/sitting position|leaves dough/.test(joined.toLowerCase()),
      q + " -> " + joined);
    assert.ok(!/\b(leave|sitting|sits|counter|rests|alone)\b/.test(focused),
      q + " focused " + focused);
    assert.ok(!/AND (leave|sitting|counter|rests|alone)\b/.test(structured),
      q + " structured " + structured);
    const expansionTerms = S.expansionCentralConcepts(q).map((c) => c.term);
    assert.ok(!expansionTerms.some((t) =>
      ["leave", "sitting", "sits", "counter", "alone", "rests"].includes(t)),
      q + " expansion " + JSON.stringify(expansionTerms));
  }
});

await test("thin shelf rescue speaks field words", () => {
  const plan = S.thinShelfRescuePlan({
    query: QUESTIONS[0], citableCount: 0, shelfCount: 7, gatheredCount: 66,
  });
  assert.equal(plan.fire, true);
  assert.ok(/yeast fermentation/.test(plan.query), plan.query);
  assert.ok(/carbon dioxide/.test(plan.query), plan.query);
});

await test("gate admits mechanism papers on every phrasing, at least two", () => {
  for (const q of QUESTIONS) {
    const std = S.citationGateStandard(q, null);
    const clears = [MECH, MECH2].filter((p) => S.paperClearsCitationGate(p, std));
    assert.equal(clears.length, 2, q + " cleared " + clears.length);
  }
});

await test("gate still refuses the live off topic shelf shapes", () => {
  for (const q of QUESTIONS) {
    const std = S.citationGateStandard(q, null);
    for (const p of OFF) {
      assert.equal(S.paperClearsCitationGate(p, std), false,
        q + " admitted " + p.title);
    }
  }
});

await test("gate does not empty a shelf holding a mechanism paper in plain field words", () => {
  for (const q of QUESTIONS) {
    const std = S.citationGateStandard(q, null);
    assert.ok(S.bridgeMechanismFacets(MECH_PLAIN, q) >= 2,
      q + " facets " + S.bridgeMechanismFacets(MECH_PLAIN, q));
    assert.equal(S.paperClearsCitationGate(MECH_PLAIN, std), true, q);
  }
});

await test("fermentation papers carry mechanism engagement", () => {
  assert.ok(S.paperMechanismTier(MECH) >= 1, "tier " + S.paperMechanismTier(MECH));
  assert.ok(S.paperMechanismTier(MECH2) >= 1, "tier " + S.paperMechanismTier(MECH2));
});

await test("controls: other rise and dough questions stay out", () => {
  assert.equal(S.bridgeMechanismTopic("why do prices rise every year"), null);
  assert.equal(S.bridgeMechanismTopic("why does dough need kneading"), null);
  assert.equal(S.bridgeMechanismTopic("why is the sky blue"), "sky blue");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

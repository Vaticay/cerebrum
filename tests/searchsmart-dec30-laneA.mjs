/**
 * Search smart lane A, Dec 30: lead in drinking water method
 * question returned empty on live f3419e5. Retrieval stage timed
 * out at 6771 ms, mode none, cited 0.
 *
 * Diagnosis pinned here:
 * 1. The method lane core dropped every short subject word
 *    (lead, water, tap) as boost reliant, so the lane query was
 *    generic assay words with no subject at all.
 * 2. Presence method papers (detection, testing, sampling,
 *    analysis titles) earned method tier 0, so even seated
 *    papers could not lead a method shelf.
 * 3. Model concept expansion waited a flat 6500 ms inside a
 *    6000 ms retrieval slice, before the method lane. The lane
 *    then never ran, or the ladder fired after the slice and
 *    two sequential 1200 ms reasks ran past the stage grace,
 *    so the stage race discarded the whole pool.
 *
 * Unit tests against the real exports, no network.
 * Run with: node tests/searchsmart-dec30-laneA.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const searchSrc = readFileSync(join(root, "functions/api/search.js"), "utf8");
const m = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}
function group(name) { console.log(`\n${name}`); }

function lookupFor(q) {
  const surf = m.canonicalQueryForms(q).surface;
  const cov = m.resolveExpansionCoverage(surf, []);
  const dyn = m.buildDynLookup(cov.fallbackGroups);
  m.attachMeasurementVocabulary(q, dyn);
  return dyn;
}

const LEAD_PHRASINGS = [
  "how do people tell if there is lead in their drinking water",
  "how can you check if your tap water has lead in it",
  "what test shows whether lead is in drinking water",
  "how would someone know if their water has lead",
  "how is lead in drinking water measured",
  "how do you test water for lead at home",
];

group("Group 1: plain method phrasings seat a subject core");
for (const q of LEAD_PHRASINGS) {
  await test(`core and leg carry lead and water: ${q}`, () => {
    assert.equal(m.detectMeasurementIntent(q), true, "not a method question");
    const dyn = lookupFor(q);
    const core = m.methodLaneCoreTerms(q, dyn);
    assert.ok(core.includes("lead"), `core loses lead: ${JSON.stringify(core)}`);
    assert.ok(core.includes("water"), `core loses water: ${JSON.stringify(core)}`);
    const leg = m.methodLegQuery(q, "assay determination measurement method", dyn);
    assert.ok(/\blead\b/.test(leg), `leg loses lead: ${leg}`);
    assert.ok(/\bwater\b/.test(leg), `leg loses water: ${leg}`);
    assert.ok(
      /\b(?:detection|testing|sampling|analysis)\b/.test(leg),
      `leg carries no presence method vocabulary: ${leg}`
    );
  });
}
await test("the stated drinking water phrase survives whole", () => {
  const q = LEAD_PHRASINGS[0];
  const core = m.methodLaneCoreTerms(q, lookupFor(q));
  assert.ok(core.includes("drinking"), `core loses drinking: ${JSON.stringify(core)}`);
});
await test("other presence topics seat the same way, no lead special case", () => {
  const cases = [
    ["how can you tell if there is arsenic in well water", "arsenic", "water"],
    ["how do people check for radon in their house", "radon", "house"],
    ["what test tells if milk has bacteria in it", "milk", "bacteria"],
  ];
  for (const [q, a, b] of cases) {
    assert.equal(m.detectMeasurementIntent(q), true, `not method: ${q}`);
    const dyn = lookupFor(q);
    const core = m.methodLaneCoreTerms(q, dyn);
    assert.ok(core.includes(a), `core loses ${a}: ${q} ${JSON.stringify(core)}`);
    assert.ok(core.includes(b), `core loses ${b}: ${q} ${JSON.stringify(core)}`);
    const leg = m.methodLegQuery(q, "assay determination measurement method", dyn);
    assert.ok(/\b(?:detection|testing|sampling|analysis)\b/.test(leg), `leg vocabulary: ${leg}`);
  }
});
await test("framing words never seat as the core subject", () => {
  for (const q of LEAD_PHRASINGS) {
    const core = m.methodLaneCoreTerms(q, lookupFor(q));
    for (const bad of ["people", "someone", "know", "shows", "tell", "tells"]) {
      assert.ok(!core.includes(bad), `core seats framing word ${bad}: ${q}`);
    }
  }
});

group("Group 2: presence method papers earn a method tier");
await test("detection, testing, sampling, and analysis titles are tier 2", () => {
  for (const title of [
    "Lead testing in drinking water",
    "Detection of lead in drinking water by sampling and analysis",
    "Sampling for lead in drinking water",
    "Analysis of lead in tap water",
    "A method for detecting arsenic in well water",
  ]) {
    assert.equal(m.paperMethodTier({ title, abstract: "" }), 2, `tier 0: ${title}`);
  }
});
await test("a value reporting paper stays tier 0", () => {
  assert.equal(
    m.paperMethodTier({
      title: "Lead levels in drinking water and child health outcomes",
      abstract: "We report lead levels across three cities and their health outcomes.",
    }),
    0
  );
});

group("Group 3: MNP controls unchanged");
await test("MNP2 core and leg are byte identical", () => {
  const q = "in the lab, how do people tell how much work that fungus chemical is doing";
  const dyn = m.buildDynLookup([
    { term: "lab", alternates: ["laboratory", "labs"] },
    { term: "fungus", alternates: ["mushroom", "yeast", "mycelium", "basidiomycete", "ascomycete"] },
    { term: "chemical", alternates: ["chemical reagent", "compound", "substance", "agent", "molecule"] },
    { term: "doing", alternates: ["performing", "conducting", "executing", "carrying out", "implementing"] },
  ]);
  m.attachMeasurementVocabulary(q, dyn);
  assert.deepEqual(m.methodLaneCoreTerms(q, dyn),
    ["fungus", "mushroom", "yeast", "mycelium", "basidiomycete"]);
  assert.equal(m.methodLegQuery(q, "lab fungus doing assay determination measurement method", dyn),
    "fungus mushroom yeast mycelium basidiomycete assay determination measurement");
});
await test("MNP1 subject phrase leg is byte identical", () => {
  const q = "how can the activity of manganese peroxidase be measured";
  const dyn = lookupFor(q);
  assert.equal(m.methodLegQuery(q, "activity manganese peroxidase measured assay determination measurement method", dyn),
    "manganese peroxidase determination assay activity measurement");
});
await test("the empty core question still falls back to the lane query", () => {
  assert.deepEqual(m.methodLaneCoreTerms("how does it work", null), []);
  assert.equal(
    m.methodLegQuery("how does it work", "how does it work assay determination measurement method", null),
    "how does it work assay determination measurement method");
});
await test("mechanism controls carry no measurement intent", () => {
  assert.equal(m.detectMeasurementIntent("how does crispr cas9 actually cut dna"), false);
  assert.equal(m.detectMeasurementIntent("how do bees make honey"), false);
});

group("Group 4: expansion wait fits inside the retrieval slice");
await test("conceptExpansionWaitMs reserves retrieval time", () => {
  assert.equal(typeof m.conceptExpansionWaitMs, "function", "helper missing");
  const t0 = 1000000;
  const wait = m.conceptExpansionWaitMs(t0 + 6000, t0 + 200);
  assert.ok(wait > 0 && wait <= 2300, `wait ${wait} leaves no retrieval room`);
  assert.equal(m.conceptExpansionWaitMs(null, t0), 6500, "no deadline keeps the historic wait");
  assert.equal(m.conceptExpansionWaitMs(t0 + 12000, t0 + 200), 6500, "wide slice keeps the historic wait");
  assert.equal(m.conceptExpansionWaitMs(t0 + 6000, t0 + 5900), 0, "spent slice waits zero");
});
await test("llmConceptGroups honors a short wait and still takes a fast answer", async () => {
  const started = Date.now();
  const slow = await m.llmConceptGroups(
    "lead drinking water", {},
    () => new Promise((r) => setTimeout(() => r("[]"), 2000)),
    null, { waitMs: 50 });
  assert.deepEqual(slow, []);
  assert.ok(Date.now() - started < 600, `slow expansion held the gather ${Date.now() - started} ms`);
  const fast = await m.llmConceptGroups(
    "does zorblaxin affect quixotase activity", {},
    async () => JSON.stringify([{ term: "zorblaxin", alternates: ["zorb extract", "zorblaxin metabolite"] }]),
    null, { waitMs: 2000 });
  assert.equal(fast.length, 1, "fast expansion answer was dropped");
});
await test("the gather passes the slice bounded wait", () => {
  assert.ok(searchSrc.includes("conceptExpansionWaitMs(_retrievalDeadlineMs, Date.now())"),
    "gather does not bound the expansion wait by the slice");
});

group("Group 5: reasks and advisory work fit the stage grace");
await test("retrievalReaskDeadlineMs caps inside the grace", () => {
  assert.equal(typeof m.retrievalReaskDeadlineMs, "function", "helper missing");
  const t0 = 1000000;
  const cap = m.retrievalReaskDeadlineMs(t0 + 6000, t0 + 6000);
  assert.ok(cap > t0 + 6000 && cap <= t0 + 6750, `reask cap ${cap - t0} past the grace`);
  assert.ok(m.retrievalReaskDeadlineMs(t0 + 6000, t0 + 6900) <= t0 + 6900,
    "a spent grace still grants a reask window");
  assert.equal(m.retrievalReaskDeadlineMs(null, t0), t0 + 1200,
    "no deadline keeps the historic reask window");
});
await test("both reask sites share one capped window per fanout", () => {
  const uses = searchSrc.split("retrievalReaskDeadlineMs(_retrievalDeadlineMs, Date.now())").length - 1;
  assert.ok(uses >= 2, `only ${uses} reask sites use the cap`);
  assert.ok(searchSrc.includes("reaskSpent"), "no shared one reask guard");
});
await test("the ladder does not fire after the slice when the lane holds papers", () => {
  assert.ok(searchSrc.includes("ladder-rung-slice-spent"),
    "no slice spent ladder trim");
});
await test("the advisory rerank yields when the slice is spent", () => {
  assert.ok(searchSrc.includes("sliceLeftForRerank"),
    "rerank gate does not read the retrieval slice");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

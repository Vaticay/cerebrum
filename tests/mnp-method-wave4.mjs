/**
 * MNP method question wave four, scope C: expansion and lane query.
 *
 * The defect (live build e1570ff, wave three diagnosis): the plain
 * wording MNP2 question ("in the lab, how do people tell how much
 * work that fungus chemical is doing") retrieved no on topic method
 * papers at all. The expansion proposed no method vocabulary: the
 * model leg asks for alternates only for concepts already present,
 * and its instruments door is the only route by which method words
 * could enter, and on the MNP2 draw the model proposed no
 * instruments list. The deterministic fallback has no measurement
 * intent input and no method vocabulary table, so it cannot mint
 * the words either. The lane query then carried the generic core
 * terms lab, fungus, doing beside the method vocabulary, and the
 * Crossref method leg fell back to that same generic string
 * because the question names no multi word subject phrase.
 *
 * The fix has three parts, each pinned below:
 *   1. the method vocabulary (activity, assay, determination,
 *      measurement, method) attaches to the question's own
 *      measurement intent term in the gather's dynLookup only,
 *      method words first so they survive the boolean's seven
 *      member cap. The groups array is deliberately never
 *      touched: diag llmExpanded is built from the groups, and
 *      the citation gate reads its lookup from that record, so
 *      the gate keeps the shipped expansion and its discipline
 *      exactly. The split is measured, not assumed: a standard
 *      built from the attached lookup would admit a tier 0
 *      fungus activity paper and a lab only method paper, both
 *      of which the shipped gate refuses, while the gate
 *      benefit the design first claimed is redundant, since a
 *      fungus method paper already clears through the rescue.
 *      The relevance scorer reads the gather's lookup, so the
 *      attachment still carries the quality floor benefit the
 *      fungal method papers need: the wave three instrument,
 *      run against MNP2's model groups, scores the chitin and
 *      turgor papers at 56 with two core hits under the
 *      attached lookup and drops them at one core hit under
 *      the plain lookup, and scores the constructed lab only
 *      paper at 60 the same way, which is why the gate must
 *      stay blind to it;
 *   2. the method lane spends the expanded subject instead of
 *      the bare ranked top three, dropping boost reliant core
 *      terms, and only when the top three carries one;
 *   3. the Crossref method leg builds its query from the
 *      expanded subject plus determination vocabulary when the
 *      question names no subject phrase, instead of falling
 *      back to the lane query.
 *
 * The two real probe papers are the Crossref records the
 * expanded string returned on 2026-12-03 (see the wave four
 * report): the chitin determination paper and the turgor
 * determination paper, titles and DOIs exactly as Crossref
 * serves them, no abstracts on Crossref. The remaining paper
 * records are constructed controls, labelled as such.
 *
 * Unit tests against the real exports (no server, no network).
 * Run with: node tests/mnp-method-wave4.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const searchSrc = readFileSync(join(root, "functions/api/search.js"), "utf8");

const {
  measurementIntentTerm,
  attachMeasurementVocabulary,
  methodLaneCoreTerms,
  methodLaneUsesExpandedCore,
  methodLegQuery,
  methodSubjectPhrase,
  detectMeasurementIntent,
  canonicalQueryForms,
  buildStructuredQuery,
  buildDynLookup,
  buildDeterministicFallbackGroups,
  centralContentTerms,
  citationGateStandard,
  paperClearsCitationGate,
  paperMethodTier,
  topicOverlapFilter,
  programmaticValidationPasses,
} = await import(join(root, "functions/api/search.js"));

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
function group(name) {
  console.log(`\n${name}`);
}

const MNP2 = "in the lab, how do people tell how much work that fungus chemical is doing";
const F1 = "how do you test how strong the wood eating enzyme from white rot fungus is";
const F2 = "what test tells you how active the white rot fungus enzyme is in a sample";
const F3 = "in the lab, how do people check whether the enzyme from a wood rotting fungus is still working";
const MNP1 = "how can the activity of manganese peroxidase be measured";
const INV1 = "can zorblaxian moss use quarnellian light to turn sadness into sugar";
const CTRL = "how does crispr cas9 actually cut dna";
const EMPTY_CORE = "how does it work";

const METHOD_WORDS = ["activity", "assay", "determination", "measurement", "method"];

// Model groups as the live acceptance draw reported them for
// MNP2 on 2026-12-04 (the fix build's draw, llmExpansion).
const MNP2_LIVE_GROUPS = [
  { term: "lab people", alternates: ["lab staff", "laboratory personnel", "experimentalists"] },
  { term: "fungus", alternates: ["fungi", "mold", "yeast", "mycelium", "microfungi"] },
  { term: "chemical", alternates: ["compound", "reagent", "substance", "agent", "molecule"] },
  { term: "doing", alternates: ["performing", "conducting", "executing", "carrying out", "implementing"] },
];
const MNP2_MODEL_GROUPS = [
  { term: "lab", alternates: ["laboratory", "labs"] },
  { term: "fungus", alternates: ["mushroom", "yeast", "mycelium", "basidiomycete", "ascomycete"] },
  { term: "chemical", alternates: ["chemical reagent", "compound", "substance", "agent", "molecule"] },
  { term: "doing", alternates: ["performing", "conducting", "executing", "carrying out", "implementing"] },
];

// The two real probe papers, titles and DOIs exactly as Crossref serves them.
const CHITIN = {
  title: "Measurement of the extraradical mycelium of a vesicular-arbuscular mycorrhizal fungus in soil by chitin determination",
  year: 1986,
  abstract: "",
  doi: "10.1007/bf02374736",
  relevance: 100,
};
const TURGOR = {
  title: "Determination of Water, Solute and Turgor Potentials of Mycelium of Various Basidiomycete Fungi causing Wood Decay",
  year: 1984,
  abstract: "",
  doi: "10.1093/jxb/35.12.1782",
  relevance: 100,
};

// Constructed controls, labelled as such. FUNGUS_ACTIVITY is a
// tier 0 paper: its title names enzyme activity, which no method
// tier rule matches, and its abstract states no activity was
// measured and no assay was performed. It engages fungus in its
// title and doing only through the attached vocabulary, so a
// standard built from the attached lookup admits it while the
// shipped gate refuses it. LAB_ONLY_SHORT is a tier 2 method
// paper engaging lab and doing only, no fungus and no chemical,
// so the same split applies: admitted on the attached standard,
// refused by the shipped gate.
const FUNGUS_ACTIVITY = {
  title: "Fungus growth and enzyme activity in soil",
  year: 2019,
  abstract:
    "We tracked fungus growth and enzyme activity across the season. " +
    "Samples were collected each month.",
  doi: "",
  relevance: 100,
};
const LAB_ONLY_SHORT = {
  title: "A lab assay for measuring enzyme activity in blood samples",
  year: 2018,
  abstract: "We describe a lab assay for measuring enzyme activity in blood samples.",
  doi: "",
  relevance: 100,
};

function copyGroups(groups) {
  return JSON.parse(JSON.stringify(groups));
}
function attachedLookup(question, groups) {
  const copy = copyGroups(groups);
  const dyn = buildDynLookup(copy);
  attachMeasurementVocabulary(question, dyn);
  return { groups: copy, dyn };
}
function fallbackLookup(question) {
  const groups = buildDeterministicFallbackGroups(question, centralContentTerms(question));
  return { groups, dyn: buildDynLookup(groups) };
}
function rungFor(booleanQuery, head) {
  for (const part of String(booleanQuery || "").split(" AND ")) {
    const t = part.trim();
    if (t.startsWith("(" + head + " ") || t === "(" + head + ")") return t;
  }
  return null;
}
function rungCarries(rung, words) {
  if (!rung) return false;
  return words.every((w) => rung.includes(w));
}

// ═══════════════════════════════════════════════════════════════
group("Group 1: the intent term helper");

await test("MNP2 intent term is doing", () => {
  assert.equal(measurementIntentTerm(MNP2), "doing", "MNP2 intent term is not doing");
});
await test("F1 and F2 intent term is test", () => {
  assert.equal(measurementIntentTerm(F1), "test", "F1 intent term is not test");
  assert.equal(measurementIntentTerm(F2), "test", "F2 intent term is not test");
});
await test("F3 intent term is check", () => {
  assert.equal(measurementIntentTerm(F3), "check", "F3 intent term is not check");
});
await test("MNP1 intent term is measured", () => {
  assert.equal(measurementIntentTerm(MNP1), "measured", "MNP1 intent term is not measured");
});
await test("the invented guard and the mechanism control have no intent term", () => {
  assert.equal(measurementIntentTerm(INV1), null, "the invented guard returns an intent term");
  assert.equal(measurementIntentTerm(CTRL), null, "the mechanism control returns an intent term");
});
await test("the asking verbs tell and know never become the intent term", () => {
  assert.equal(measurementIntentTerm("how do people tell how much work the enzyme is doing"), "doing", "tell became the intent term");
  assert.equal(measurementIntentTerm("how do you know if the enzyme is working"), "working", "know became the intent term");
});
await test("the canonical surface form strips the intent wording, so the attach gates on the raw query", () => {
  // Regression pin (live acceptance draw 2026-12-03): the first
  // shipped build gated the attachment on the canonical surface
  // form, which for MNP2 is only the bare content terms, so the
  // intent resolver returned false and the attachment never ran
  // live, while the lane, gated on the raw query, fired. The
  // gather must gate the attachment on the raw query, the same
  // input methodShape reads.
  assert.equal(canonicalQueryForms(MNP2).surface, "lab people fungus chemical doing", "the MNP2 surface form is not the bare content terms");
  assert.equal(detectMeasurementIntent(canonicalQueryForms(MNP2).surface), false, "the surface form carries measurement intent");
  assert.equal(detectMeasurementIntent(MNP2), true, "the raw MNP2 question carries no measurement intent");
  assert.ok(searchSrc.includes("if (detectMeasurementIntent(rawQuery)) {"), "the attachment does not gate on the raw query");
  assert.ok(searchSrc.includes("attachMeasurementVocabulary(rawQuery, dynLookup);"), "the attachment does not read the raw query");
});

// ═══════════════════════════════════════════════════════════════
group("Group 2: the attachment lands on the intent term, lookup only");

await test("MNP2 attachment returns doing and puts the method words first in the lookup set", () => {
  const { dyn } = attachedLookup(MNP2, MNP2_MODEL_GROUPS);
  const set = [...(dyn.get("doing") || [])];
  assert.deepEqual(set.slice(0, 6), ["doing", ...METHOD_WORDS], "the lookup set does not carry the method words first");
  assert.ok(set.includes("performing"), "the model alternates are lost after the attachment");
});
await test("the attachment never touches the groups array the diag records", () => {
  const { groups } = attachedLookup(MNP2, MNP2_MODEL_GROUPS);
  const doing = groups.find((g) => g.term === "doing");
  assert.ok(doing, "the doing group is gone after the attachment");
  assert.deepEqual(doing.alternates, ["performing", "conducting", "executing", "carrying out", "implementing"], "the recorded groups gained method words");
});
await test("the attachment mints a lookup set when the intent term has none", () => {
  const groups = [{ term: "fungus", alternates: ["mushroom"] }];
  const dyn = buildDynLookup(groups);
  assert.equal(attachMeasurementVocabulary(MNP2, dyn), "doing", "the attachment returns nothing for a setless intent term");
  assert.ok(!groups.find((g) => g.term === "doing"), "a doing group was minted");
  assert.ok(dyn.get("doing") && [...dyn.get("doing")].includes("assay"), "the lookup carries no minted doing set");
  assert.deepEqual([...dyn.get("doing")].slice(0, 6), ["doing", ...METHOD_WORDS], "the minted set does not carry the method words first");
});
await test("the invented guard and the mechanism control attach nothing", () => {
  const { dyn } = fallbackLookup(INV1);
  assert.equal(attachMeasurementVocabulary(INV1, dyn), null, "the invented guard attaches a term");
  assert.equal(attachMeasurementVocabulary(CTRL, dyn), null, "the mechanism control attaches a term");
  const before = buildStructuredQuery(INV1, dyn);
  attachMeasurementVocabulary(INV1, dyn);
  assert.equal(buildStructuredQuery(INV1, dyn), before, "the invented guard boolean changed after the attachment");
});

// ═══════════════════════════════════════════════════════════════
group("Group 3: the doing rung carries the method vocabulary");

await test("MNP2 doing rung renders all five method words inside the cap", () => {
  const { dyn } = attachedLookup(MNP2, MNP2_MODEL_GROUPS);
  const booleanQuery = buildStructuredQuery(MNP2, dyn);
  const rung = rungFor(booleanQuery, "doing");
  assert.ok(rung, "the MNP2 boolean carries no doing rung");
  assert.ok(rungCarries(rung, METHOD_WORDS), `the doing rung lacks method words: ${rung}`);
});
await test("a seated test rung renders all five method words", () => {
  const q = "how do you test enzyme activity in the lab";
  const { dyn } = attachedLookup(q, buildDeterministicFallbackGroups(q, centralContentTerms(q)));
  const rung = rungFor(buildStructuredQuery(q, dyn), "test");
  assert.ok(rung, "the constructed question carries no test rung");
  assert.ok(rungCarries(rung, METHOD_WORDS), `the test rung lacks method words: ${rung}`);
});
await test("a seated check rung renders all five method words", () => {
  const q = "how do you check enzyme activity in a sample";
  const { dyn } = attachedLookup(q, buildDeterministicFallbackGroups(q, centralContentTerms(q)));
  const rung = rungFor(buildStructuredQuery(q, dyn), "check");
  assert.ok(rung, "the constructed question carries no check rung");
  assert.ok(rungCarries(rung, METHOD_WORDS), `the check rung lacks method words: ${rung}`);
});
await test("F1 and F3 attachments land on the test and check sets the lane and boolean read", () => {
  const f1 = attachedLookup(F1, buildDeterministicFallbackGroups(F1, centralContentTerms(F1)));
  assert.ok([...(f1.dyn.get("test") || [])].includes("assay"), "the F1 test set carries no assay");
  const f3 = attachedLookup(F3, buildDeterministicFallbackGroups(F3, centralContentTerms(F3)));
  assert.ok([...(f3.dyn.get("check") || [])].includes("assay"), "the F3 check set carries no assay");
});

// ═══════════════════════════════════════════════════════════════
group("Group 4: the lane core spends the expanded subject");

await test("MNP2 lane core is the fungus alternates alone", () => {
  const { dyn } = attachedLookup(MNP2, MNP2_MODEL_GROUPS);
  assert.deepEqual(
    methodLaneCoreTerms(MNP2, dyn),
    ["fungus", "mushroom", "yeast", "mycelium", "basidiomycete"],
    "the MNP2 lane core is not the fungus alternates"
  );
});
await test("the lane core drops boost reliant terms and spends alternates", () => {
  const { dyn } = attachedLookup(F1, buildDeterministicFallbackGroups(F1, centralContentTerms(F1)));
  const core = methodLaneCoreTerms(F1, dyn);
  assert.ok(!core.includes("test"), "the lane core spends the boost reliant intent term");
  assert.ok(!core.includes("white"), "the lane core spends the boost reliant white");
  assert.ok(core.includes("enzyme"), "the lane core loses the enzyme concept");
  assert.ok(core.includes("fungus"), "the lane core loses the fungus concept");
});
await test("F3 lane core spends enzyme, fungus, and rotting", () => {
  const { dyn } = attachedLookup(F3, buildDeterministicFallbackGroups(F3, centralContentTerms(F3)));
  const core = methodLaneCoreTerms(F3, dyn);
  assert.ok(core.includes("enzyme"), "the F3 lane core loses enzyme");
  assert.ok(core.includes("fungus"), "the F3 lane core loses fungus");
  assert.ok(core.includes("rotting"), "the F3 lane core loses rotting");
  assert.ok(!core.includes("check"), "the F3 lane core spends the intent term");
  assert.ok(!core.includes("lab"), "the F3 lane core spends the boost reliant lab");
  assert.ok(!core.includes("wood"), "the F3 lane core spends the boost reliant wood");
});
await test("the expanded core applies only when the ranked top three is poisoned", () => {
  assert.equal(methodLaneUsesExpandedCore(["lab", "fungus", "doing"]), true, "the poisoned MNP2 top three does not trigger the expanded core");
  assert.equal(methodLaneUsesExpandedCore(["activity", "manganese", "peroxidase"]), false, "the clean MNP1 top three triggers the expanded core");
  assert.equal(methodLaneUsesExpandedCore([]), false, "an empty top three triggers the expanded core");
});

// ═══════════════════════════════════════════════════════════════
group("Group 5: the method leg query");

await test("MNP2 method leg is the probed expanded string", () => {
  const { dyn } = attachedLookup(MNP2, MNP2_MODEL_GROUPS);
  assert.equal(
    methodLegQuery(MNP2, "lab fungus doing assay determination measurement method", dyn),
    "fungus mushroom yeast mycelium basidiomycete assay determination measurement",
    "the MNP2 method leg is not the probed string"
  );
});
await test("F3 method leg spends the expanded subject, not the lane query", () => {
  const { dyn } = attachedLookup(F3, buildDeterministicFallbackGroups(F3, centralContentTerms(F3)));
  assert.equal(
    methodLegQuery(F3, "lab check wood assay determination measurement method", dyn),
    "enzyme enzymes enzymatic oxidase oxidases fungus rotting assay determination measurement",
    "the F3 method leg is not the expanded subject string"
  );
});
await test("the subject phrase path is exactly as shipped", () => {
  const { dyn } = attachedLookup(MNP1, buildDeterministicFallbackGroups(MNP1, centralContentTerms(MNP1)));
  assert.equal(
    methodLegQuery(MNP1, "activity manganese peroxidase measured assay determination measurement method", dyn),
    "manganese peroxidase determination assay activity measurement",
    "the MNP1 method leg changed"
  );
  const f1 = attachedLookup(F1, buildDeterministicFallbackGroups(F1, centralContentTerms(F1)));
  assert.equal(
    methodLegQuery(F1, "test strong wood assay determination measurement method", f1.dyn),
    "white rot determination assay activity measurement",
    "the F1 method leg changed"
  );
});
await test("the method leg falls back to the lane query when the expanded core is empty", () => {
  assert.deepEqual(methodLaneCoreTerms(EMPTY_CORE, null), [], "the empty core question spends a core");
  assert.equal(
    methodLegQuery(EMPTY_CORE, "how does it work assay determination measurement method", null),
    "how does it work assay determination measurement method",
    "the method leg does not fall back to the lane query"
  );
});

// ═══════════════════════════════════════════════════════════════
group("Group 6: the gate keeps the shipped lookup");

await test("the two real probe papers are tier 2 method papers", () => {
  assert.equal(paperMethodTier(CHITIN), 2, "the chitin paper earns no tier 2");
  assert.equal(paperMethodTier(TURGOR), 2, "the turgor paper earns no tier 2");
});
await test("the two real probe papers clear the MNP2 gate on the lookup the gate reads", () => {
  const plain = buildDynLookup(copyGroups(MNP2_MODEL_GROUPS));
  const std = citationGateStandard(MNP2, plain);
  assert.equal(std.measurementIntent, true, "the MNP2 standard carries no measurement intent");
  assert.equal(paperClearsCitationGate(CHITIN, std), true, "the chitin paper does not clear the MNP2 gate");
  assert.equal(paperClearsCitationGate(TURGOR, std), true, "the turgor paper does not clear the MNP2 gate");
});
await test("the tier 0 fungus activity paper is tier 0 and the shipped gate refuses it", () => {
  assert.equal(paperMethodTier(FUNGUS_ACTIVITY), 0, "the constructed fungus activity paper earns a method tier");
  const plain = buildDynLookup(copyGroups(MNP2_MODEL_GROUPS));
  const plainStd = citationGateStandard(MNP2, plain);
  assert.equal(paperClearsCitationGate(FUNGUS_ACTIVITY, plainStd), false, "the shipped gate admits the tier 0 fungus activity paper");
  const { dyn } = attachedLookup(MNP2, MNP2_MODEL_GROUPS);
  const attachedStd = citationGateStandard(MNP2, dyn);
  assert.equal(paperClearsCitationGate(FUNGUS_ACTIVITY, attachedStd), true, "the attached standard does not admit the tier 0 fungus activity paper");
});
await test("the rescue guard still blocks a method paper engaging only lab or only doing", () => {
  assert.equal(paperMethodTier(LAB_ONLY_SHORT), 2, "the constructed lab only paper earns no tier 2");
  const plain = buildDynLookup(copyGroups(MNP2_MODEL_GROUPS));
  const plainStd = citationGateStandard(MNP2, plain);
  assert.equal(paperClearsCitationGate(LAB_ONLY_SHORT, plainStd), false, "the shipped gate admits a method paper engaging only lab");
  const { dyn } = attachedLookup(MNP2, MNP2_MODEL_GROUPS);
  const attachedStd = citationGateStandard(MNP2, dyn);
  assert.equal(paperClearsCitationGate(LAB_ONLY_SHORT, attachedStd), true, "the attached standard does not admit the lab only paper");
});

// ═══════════════════════════════════════════════════════════════
group("Group 7: controls unchanged");

await test("MNP1 control: the structured query still carries manganese peroxidase plus activity plus measured", () => {
  const { dyn } = attachedLookup(MNP1, buildDeterministicFallbackGroups(MNP1, centralContentTerms(MNP1)));
  const booleanQuery = buildStructuredQuery(MNP1, dyn);
  assert.ok(booleanQuery.includes('"manganese peroxidase"'), `the MNP1 boolean lost manganese peroxidase: ${booleanQuery}`);
  assert.ok(booleanQuery.includes("activity"), `the MNP1 boolean lost activity: ${booleanQuery}`);
  assert.ok(booleanQuery.includes("measured"), `the MNP1 boolean lost measured: ${booleanQuery}`);
});
await test("MNP1 control: the subject phrase and method leg are unchanged", () => {
  assert.equal(methodSubjectPhrase(MNP1), "manganese peroxidase", "the MNP1 subject phrase changed");
  assert.equal(measurementIntentTerm(MNP1), "measured", "the MNP1 intent term changed");
});
await test("INV1 control: no measurement intent and no attachment", () => {
  assert.equal(detectMeasurementIntent(INV1), false, "the invented guard carries measurement intent");
  assert.equal(methodSubjectPhrase(INV1), null, "the invented guard names a subject phrase");
  assert.equal(measurementIntentTerm(INV1), null, "the invented guard returns an intent term");
});

// Group 8. The validation filter counts the method vocabulary
// on a measurement question (2026-12-04, follow up to the
// gather attachment). The chitin paper died at the filter in
// the live acceptance draw touching only the fungus group; with
// the vocabulary counted as a doing touch it touches two groups
// and reaches the gate it already clears.
await test("Group 8: the validation filter counts the method vocabulary", () => {
  const dyn = buildDynLookup(JSON.parse(JSON.stringify(MNP2_LIVE_GROUPS)));
  assert.equal(topicOverlapFilter(MNP2, [CHITIN], dyn).length, 1, "chitin survives topicOverlapFilter on MNP2");
  assert.equal(topicOverlapFilter(MNP2, [TURGOR], dyn).length, 1, "turgor survives topicOverlapFilter on MNP2");
  assert.equal(programmaticValidationPasses(MNP2, [CHITIN], dyn).length, 1, "chitin survives the full validation passes on MNP2");
  assert.equal(programmaticValidationPasses(MNP2, [TURGOR], dyn).length, 1, "turgor survives the full validation passes on MNP2");
  assert.equal(topicOverlapFilter(CTRL, [CHITIN], dyn).length, 0, "on a mechanism question the chitin paper gains no doing touch");
  const plain = buildDynLookup(JSON.parse(JSON.stringify(MNP2_LIVE_GROUPS)));
  const std = citationGateStandard(MNP2, plain);
  assert.equal(paperClearsCitationGate(LAB_ONLY_SHORT, std), false, "the gate still refuses the lab only paper; the filter admits, the gate decides");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

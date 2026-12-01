/**
 * MNP2 method rescue (2026-11-30) — the plain language manganese
 * peroxidase method question must cite method papers.
 *
 * The defect (live build 6000a0f, rescore batch 2026-11-30): the
 * bank probe "in the lab, how do people tell how much work that
 * fungus chemical is doing" served no results and cited 0, while
 * its matched wording twin MNP1 ("how can the activity of
 * manganese peroxidase be measured") answered. The trace, run
 * against the shipped code:
 *   (a) the foundational lane fired with the wrong vocabulary.
 *       "how much work" matched the mechanism detector's
 *       process verb alternative "works?", so the lane searched
 *       mechanism, cleavage, structure, guide and the method
 *       vocabulary never ran. The measurement resolver already
 *       read the same wording as a measurement signal.
 *   (b) the citation gate then barred what the lane should have
 *       returned anyway. MNP2 judges on lab, fungus, doing,
 *       and the real assay papers engage at most one of those.
 * The fix has three parts, each pinned below:
 *   1. the mechanism detector blanks the quantity word after
 *      "how much" before the how plus process verb test;
 *   2. the foundational lane picks the method vocabulary ahead
 *      of the mechanism vocabulary on a both shapes question,
 *      and the lane's shape label names the vocabulary used;
 *   3. the citation gate rescues a method paper that engages
 *      one real judged concept on a measurement question, with
 *      the depth requirement standing and the specificity bar
 *      the title exception uses.
 *
 * The assay papers are the real records (Europe PMC and
 * Crossref, fetched 2026-12-01): the 1946 fungus respiration
 * bio-assay method paper carries no abstract in Europe PMC,
 * the 2020 ChIP paper carries its full abstract, and the 1986
 * peroxidase assay chapter carries no abstract on Crossref.
 * The two constructed controls are labelled as such.
 *
 * Unit tests against the real exports (no server, no network).
 * Run with: node tests/mnp-method-rescue-nov30.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const {
  isMechanismShapeQuery,
  detectMeasurementIntent,
  citationGateStandard,
  conceptGateContext,
  paperIsCitable,
  paperClearsCitationGate,
  paperMethodTier,
} = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}
function group(name) {
  console.log(`\n${name}`);
}

const MNP2 = "in the lab, how do people tell how much work that fungus chemical is doing";
const MNP1 = "how can the activity of manganese peroxidase be measured";
const INV1 = "what is the mating call of the invisible purple snorfblat";

// ── The real assay papers ─────────────────────────────────────
// Titles and abstracts exactly as the indexes serve them.
// FUNGUS_BIOASSAY (1946) has no abstract in Europe PMC, so the
// depth requirement reads its title. CHIP (2020) carries its
// full abstract. PEROXIDASE_ASSAY (1986) has no abstract on
// Crossref, the index that holds the method literature.
const FUNGUS_BIOASSAY = {
  title: "Inhibition of Fungus Respiration: a Metabolic Bio-assay Method.",
  year: 1946,
  abstract: "",
  doi: "",
  relevance: 100,
};
const CHIP = {
  title: "Rapid method for chromatin immunoprecipitation (ChIP) assay in a dimorphic fungus, Candida albicans.",
  year: 2020,
  abstract:
    "A chromatin immunoprecipitation (ChIP) assay is a method to identify how much a protein of interest binds to the DNA region. " +
    "This method is indispensable to study the mechanisms of how the transcription factors or chromatin modifications regulate the gene expression. " +
    "Candida albicans is a dimorphic pathogenic fungus, which can change its morphology very rapidly from yeast to hypha in response to the environmental signal. " +
    "The morphological change of C. albicans is one of the critical factors for its virulence. " +
    "Therefore, it is necessary to understand how to regulate the expression of genes for C. albicans to change its morphology. " +
    "One of the essential methods for us to understand this regulation is a ChIP assay. " +
    "There have been many efforts to optimize the protocol to lower the background signal and to analyze the results accurately because a ChIP assay can provide very different results even with slight differences in the experimental procedure. " +
    "We have optimized the rapid and efficient ChIP protocol so that it could be applied equally for both yeast and hyphal forms of C. albicans. " +
    "Our method in this protocol is also comparatively rapid to the method widely used. " +
    "In this protocol, we described our rapid method for the ChIP assay in C. albicans in detail.",
  doi: "",
  relevance: 100,
};
const PEROXIDASE_ASSAY = {
  title: "Assay of peroxidase enzyme activity",
  year: 1986,
  abstract: "",
  doi: "10.1016/0734-9750(86)90457-x",
  relevance: 100,
};

// ── Constructed controls ───────────────────────────────────────
// NON_METHOD_FUNGUS engages the fungus concept in title and
// abstract but carries no method vocabulary, so its method tier
// is 0. LAB_ONLY_METHOD is a method paper (tier 2) that engages
// only the lab concept: lab scores 0.65 on the short word boost
// alone, above fungus at 0.5, so the specificity bar cannot
// exclude it and the rescue's boost reliant guard must.
// DOING_ONLY_METHOD is the same shape for the action framing
// word doing, which scores 0.75 on the boost alone.
// CHEMICAL_ONLY_METHOD engages only chemical (0.7, not boost
// reliant): it clears through the rescue, accepted, because the
// word names the object class the question itself uses.
const NON_METHOD_FUNGUS = {
  title: "The fungus Candida albicans in the healthy human gut",
  year: 2019,
  abstract:
    "Candida albicans is a fungus that lives in the healthy human gut as a commensal. " +
    "It colonizes the intestinal mucosa of most adults without causing disease, and its abundance varies with diet and antibiotic use.",
  doi: "",
  relevance: 100,
};
const LAB_ONLY_METHOD = {
  title: "A lab assay for measuring enzyme activity in blood samples",
  year: 2018,
  abstract:
    "We describe a lab assay for measuring enzyme activity in blood samples. " +
    "The lab assay runs on a standard plate reader and returns a reading within one hour.",
  doi: "",
  relevance: 100,
};
const DOING_ONLY_METHOD = {
  title: "A method for doing enzyme assays in the field",
  year: 2017,
  abstract:
    "We describe a method for doing enzyme assays in the field. " +
    "Doing the assay takes one hour and needs only a plate reader.",
  doi: "",
  relevance: 100,
};
const CHEMICAL_ONLY_METHOD = {
  title: "A chemical assay for enzyme activity in samples",
  year: 2016,
  abstract:
    "We describe a chemical assay for enzyme activity in samples. " +
    "The chemical assay uses a chromogenic substrate and returns a reading within one hour.",
  doi: "",
  relevance: 100,
};

// ═══════════════════════════════════════════════════════════════
group("Group 1 — the mechanism detector no longer hears a quantity ask as a process ask");

await test("MNP2 is measurement, not mechanism", () => {
  assert.equal(isMechanismShapeQuery(MNP2), false, "MNP2 still reads as a mechanism shape");
  assert.equal(detectMeasurementIntent(MNP2), true, "MNP2 lost its measurement intent");
});

await test("mechanism controls still fire", () => {
  for (const q of [
    "how does crispr cas9 actually cut dna",
    "how does a steam engine work",
    "how does pcr amplify dna",
  ]) {
    assert.equal(isMechanismShapeQuery(q), true, `not a mechanism shape: ${q}`);
  }
});

await test("the western blot question is still both shapes, MNP1 still measurement only", () => {
  assert.equal(isMechanismShapeQuery("how does a western blot detect proteins"), true, "the western blot question lost its mechanism shape");
  assert.equal(detectMeasurementIntent("how does a western blot detect proteins"), true, "the western blot question lost its measurement intent");
  assert.equal(isMechanismShapeQuery(MNP1), false, "MNP1 reads as a mechanism shape");
  assert.equal(detectMeasurementIntent(MNP1), true, "MNP1 lost its measurement intent");
});

await test("a real process verb past the quantity span still fires", () => {
  assert.equal(isMechanismShapeQuery("how much work does the heart do to pump blood"), true, "the heart pump question lost its mechanism shape");
});

await test("fresh plain phrasings of the MNP2 ask are measurement, not mechanism", () => {
  for (const q of [
    "how do you test how strong the wood eating enzyme from white rot fungus is",
    "what test tells you how active the white rot fungus enzyme is in a sample",
    "in the lab, how do people check whether the enzyme from a wood rotting fungus is still working",
  ]) {
    assert.equal(isMechanismShapeQuery(q), false, `wrongly a mechanism shape: ${q}`);
    assert.equal(detectMeasurementIntent(q), true, `no measurement intent: ${q}`);
  }
});

await test("the delivery question is neither shape", () => {
  assert.equal(isMechanismShapeQuery("does crispr delivery work in patients"), false, "the delivery question reads as a mechanism shape");
  assert.equal(detectMeasurementIntent("does crispr delivery work in patients"), false, "the delivery question reads as a measurement question");
});

// ═══════════════════════════════════════════════════════════════
group("Group 2 — the foundational lane picks the method vocabulary first on a both shapes question");

await test("the lane vocabulary ternary is method first", () => {
  const src = readFileSync(join(root, "functions/api/search.js"), "utf8");
  assert.match(
    src,
    /const laneVocabulary = methodShape\s*\n\s*\? \["assay", "determination", "measurement", "method"\]\s*\n\s*: mechanismShape/,
    "the foundational lane still picks the mechanism vocabulary ahead of the method vocabulary"
  );
  assert.match(
    src,
    /shape: methodShape \? "method" : mechanismShape \? "mechanism"/,
    "the lane's shape label does not name the method vocabulary first"
  );
});

// ═══════════════════════════════════════════════════════════════
group("Group 3 — the gate method rescue");

await test("the MNP2 standard carries measurement intent and no mechanism shape", () => {
  const std = citationGateStandard(MNP2, null);
  assert.equal(std.measurementIntent, true, "the MNP2 standard carries no measurement intent");
  assert.equal(std.mechanismShape, false, "the MNP2 standard still carries a mechanism shape");
  assert.equal(citationGateStandard(MNP1, null).measurementIntent, true, "the MNP1 standard carries no measurement intent");
  assert.equal(citationGateStandard(MNP1, null).mechanismShape, false, "the MNP1 standard carries a mechanism shape");
});

await test("the real fungus bio-assay method paper clears for MNP2", () => {
  assert.equal(paperMethodTier(FUNGUS_BIOASSAY), 2, "the fungus bio-assay paper earns no method tier");
  const std = citationGateStandard(MNP2, null);
  assert.equal(paperClearsCitationGate(FUNGUS_BIOASSAY, std), true, "the fungus bio-assay method paper does not clear the MNP2 gate");
  const ctx = conceptGateContext([FUNGUS_BIOASSAY], MNP2, null);
  assert.equal(paperIsCitable(FUNGUS_BIOASSAY, 1, ctx), true, "the fungus bio-assay method paper is not citable for MNP2");
});

await test("the ChIP method paper clears for MNP2 (named looseness: it engages fungus)", () => {
  assert.equal(paperMethodTier(CHIP), 2, "the ChIP paper earns no method tier");
  const std = citationGateStandard(MNP2, null);
  assert.equal(paperClearsCitationGate(CHIP, std), true, "the ChIP paper does not clear the MNP2 gate");
});

await test("a method paper engaging no judged concept stays out", () => {
  assert.equal(paperMethodTier(PEROXIDASE_ASSAY), 2, "the peroxidase assay paper earns no method tier");
  const std = citationGateStandard(MNP2, null);
  assert.equal(paperClearsCitationGate(PEROXIDASE_ASSAY, std), false, "the peroxidase assay paper clears on zero concept engagement");
});

await test("a non method paper engaging one concept stays out", () => {
  assert.equal(paperMethodTier(NON_METHOD_FUNGUS), 0, "the non method fungus paper earns a method tier");
  const std = citationGateStandard(MNP2, null);
  assert.equal(paperClearsCitationGate(NON_METHOD_FUNGUS, std), false, "a tier 0 paper clears through the method rescue");
});

await test("a method paper engaging only the generic lab concept stays out", () => {
  assert.ok(paperMethodTier(LAB_ONLY_METHOD) > 0, "the lab only method paper earns no method tier");
  const std = citationGateStandard(MNP2, null);
  assert.equal(paperClearsCitationGate(LAB_ONLY_METHOD, std), false, "a method paper engaging only lab clears through the rescue");
});

await test("a method paper engaging only the doing framing stays out", () => {
  assert.ok(paperMethodTier(DOING_ONLY_METHOD) > 0, "the doing only method paper earns no method tier");
  const std = citationGateStandard(MNP2, null);
  assert.equal(paperClearsCitationGate(DOING_ONLY_METHOD, std), false, "a method paper engaging only doing clears through the rescue");
});

await test("a method paper engaging only the chemical object word clears (accepted)", () => {
  assert.ok(paperMethodTier(CHEMICAL_ONLY_METHOD) > 0, "the chemical only method paper earns no method tier");
  const std = citationGateStandard(MNP2, null);
  assert.equal(paperClearsCitationGate(CHEMICAL_ONLY_METHOD, std), true, "a method paper engaging chemical does not clear through the rescue");
});

await test("the invented guard stays at no results: no rescue without measurement intent", () => {
  const std = citationGateStandard(INV1, null);
  assert.equal(std.measurementIntent, false, "the invented question carries measurement intent");
  for (const p of [FUNGUS_BIOASSAY, CHIP, PEROXIDASE_ASSAY]) {
    assert.equal(paperClearsCitationGate(p, std), false, `a method paper clears for the invented question: ${p.title}`);
  }
});

await test("MNP1 control: the fungus bio-assay paper does not clear where it does not belong", () => {
  const std = citationGateStandard(MNP1, null);
  assert.equal(paperClearsCitationGate(FUNGUS_BIOASSAY, std), false, "the fungus bio-assay paper clears for MNP1, which names nothing it engages");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

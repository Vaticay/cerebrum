/**
 * Sugar cited set proofs (2026-11-29).
 *
 * The defect, proven live before any code changed: for the
 * plain phrasings of "does sugar make kids hyper", the
 * written answer cited the association reviews around the
 * question and never the synthesis that answers it. Fifteen
 * draws against production (five plain phrasings, three
 * rounds each): 12 written, 3 extractive, 30 cited papers,
 * 3 of them ADHD titled. The Wolraich 1995 meta analysis
 * reached the visible shelf in one draw and was cited in
 * none. The instrumented funnel of that draw shows the
 * paper surviving every stage through programmaticPasses
 * (position 5 of 9) and absent from citationGate onward:
 * the synthesis leg was never shown it. The drop is the
 * citation standard's typed gate set, not the leg's pick.
 * The meta analysis titles its outcome "behavior or
 * cognition"; the hyperactivity concept's gate set is its
 * own three words because "behavior" is typed related (the
 * beverage papers use it for consumption behaviour and
 * planned behaviour theory, and the Nov 16 suite pins their
 * refusal). So the standard counted one judged concept of
 * two and refused the field's own summary of the evidence.
 *
 * The fix is the synthesis reading inside
 * paperClearsCitationGate: a paper of the systematic class
 * (isSystematicOrSurveyPaper) that engages the subject
 * concept in its title through the gate set, and engages a
 * judged concept in its abstract through the gate set, may
 * satisfy a remaining judged concept through that concept's
 * full widening group, related members included. Nothing
 * else moves: the gate set accounting is untouched (the
 * meta analysis still counts one concept of two under
 * centralConceptHits), the topical floor stands, and every
 * primary paper verdict stands, including a primary paper
 * carrying the meta analysis's own title words.
 *
 * Specimens: the Wolraich 1995 record carries its real
 * abstract, read from Europe PMC core (PMID 7474248). The
 * boundary specimens are constructed and labeled as such.
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const {
  citationGateStandard, gateJudgedConcepts, paperClearsCitationGate,
  paperIsCitable, conceptGateContext, centralConceptHits,
  isSystematicOrSurveyPaper,
} = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("  PASS", name);
  } catch (e) {
    failures.push(name + ": " + String(e && e.message || e).split("\n").slice(0, 3).join(" | "));
    console.log("  FAIL", name, "-", String(e && e.message || e).split("\n")[0]);
  }
}
function group(label) { console.log("\n== " + label); }

const PHRASINGS = [
  "does sugar make kids hyper",
  "can sugar make my kid hyperactive",
  "does eating sugar make children hyperactive",
];

const WOLRAICH_ABSTRACT = [
  "Objective: To examine the effects of sugar on the behavior or cognition of children by using meta-analytic techniques on reported studies.",
  "Data sources: Studies were identified through a literature search of the MEDLINE and PsychINFO databases and the authors' files using sugar, sucrose, and attention deficit disorder as the search terms.",
  "Study selection: Studies were required to (1) intervene by having the subjects consume a known quantity of sugar, (2) use a placebo (artificial sweetener) condition (3) blind the subjects, parents, and research staff to the conditions; and (4) report statistics that could be used to compute the dependent measures effect sizes.",
  "Data extraction: Variables included publication year, study setting, subject type and number, gender, age, sugar and placebo type and dose, prior dietary condition, measurement construct, means and SDs for the sugar and placebo conditions, and direction of effect.",
  "Data synthesis: Sixteen reports met the inclusion criteria for a total of 23 within-subject design studies. The weighted mean effect size and related statistics for each of the 14 measurement constructs revealed that although the range for these means was from -0.14 for direct observations and up to +0.30 for academic tests, the 95% confidence interval for all 14 mean effect sizes included 0.",
  "Conclusion: The meta-analytic synthesis of the studies to date found that sugar does not affect the behavior or cognitive performance of children. The strong belief of parents may be due to expectancy and common association.",
].join(" ");

const WOLRAICH_95 = {
  title: "The effect of sugar on behavior or cognition in children. A meta-analysis.",
  abstract: WOLRAICH_ABSTRACT,
  authors: "Wolraich ML, Lindgren SD, Stumbo PJ, Stegink LD, Appelbaum MI, Kiritsy MC",
  journal: "JAMA",
  year: 1995,
  doi: "10.1001/jama.1995.03530200053037",
};

group("The answering synthesis now clears, on every plain phrasing");

for (const q of PHRASINGS) {
  await test("meta analysis clears the standard: " + q, () => {
    const std = citationGateStandard(q, null);
    assert.equal(isSystematicOrSurveyPaper(WOLRAICH_95), true);
    assert.equal(paperClearsCitationGate(WOLRAICH_95, std), true);
  });
  await test("meta analysis is citable at the live draw's score: " + q, () => {
    const ctx = conceptGateContext([WOLRAICH_95], q, null);
    // The live draw of 2026-11-29 carried the paper at
    // blended relevance 63 with no topical score stamped.
    assert.equal(paperIsCitable({ ...WOLRAICH_95, relevance: 63 }, 1, ctx), true);
  });
}

group("The gate set accounting itself did not move");

await test("the meta analysis still counts one judged concept of two", () => {
  const std = citationGateStandard(PHRASINGS[0], null);
  const judged = gateJudgedConcepts(std);
  const h = centralConceptHits(WOLRAICH_95, judged);
  assert.equal(h.total, 1);
});

group("The reading is bounded to the synthesis class");

await test("a primary paper with the same title words is still refused", () => {
  // Constructed specimen: the meta analysis's own title over
  // a single trial report's abstract. Same outcome words,
  // different class: the typed split still refuses it. (The
  // abstract is written as one trial's report; reusing the
  // meta analysis's own abstract here would reclass the
  // specimen, because the class ladder reads the abstract's
  // own synthesis vocabulary.)
  const trial = {
    title: "The effect of sugar on behavior or cognition in children. A randomized trial.",
    abstract: "We randomized 48 children to sucrose or placebo drinks in a double blind crossover. Parents and teachers rated behavior and cognition after each challenge. Ratings did not differ between the two conditions.",
  };
  const std = citationGateStandard(PHRASINGS[0], null);
  assert.equal(isSystematicOrSurveyPaper(trial), false);
  assert.equal(paperClearsCitationGate(trial, std), false);
});

await test("a synthesis that never names the subject in its title is still refused", () => {
  // Constructed specimen: systematic class, outcome in the
  // title, subject only in the abstract.
  const p = {
    title: "Behavioral outcomes in childhood. A systematic review.",
    abstract: "We pooled trials of sugar intake in children and measured behavior after each challenge.",
  };
  const std = citationGateStandard(PHRASINGS[0], null);
  assert.equal(isSystematicOrSurveyPaper(p), true);
  assert.equal(paperClearsCitationGate(p, std), false);
});

await test("a synthesis whose abstract engages nothing through the gate set is still refused", () => {
  // Constructed specimen: systematic class and subject in
  // the title, but the abstract carries neither the subject
  // nor the outcome in any judged concept's own words.
  const p = {
    title: "The effect of sugar on behavior or cognition in children. A meta-analysis.",
    abstract: "We pooled the available double blind reports. The pooled estimate across every measured outcome was null, and no subgroup differed.",
  };
  const std = citationGateStandard(PHRASINGS[0], null);
  assert.equal(isSystematicOrSurveyPaper(p), true);
  assert.equal(paperClearsCitationGate(p, std), false);
});

console.log("\nsearch-sugar-citedset-nov29: " + passed + " passed, " + failures.length + " failed");
if (failures.length) {
  for (const f of failures) console.log("  FAILED:", f);
  process.exitCode = 1;
}

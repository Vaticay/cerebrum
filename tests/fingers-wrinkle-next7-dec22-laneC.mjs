/**
 * Lane 3, next7 Dec 22 2026. Fingers wrinkle admission dodge.
 * Live probe3 on 1558b68: ai, cited 3, short answer opened
 * with the retrieved source materials do not detail, then
 * named vasoconstriction after the admission. Mechanism
 * papers were seated and cited, so the dodge verdict and
 * the dodge retry both had work to do and neither cured
 * the serve. No retry legs stand in the probe stage record.
 *
 * Run with: node tests/fingers-wrinkle-next7-dec22-laneC.mjs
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
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const wrap = (short, body) =>
  "## The short answer\n\n" + short + "\n\n## What the research shows\n\n" + body +
  "\n\n## How solid is this?\n\nThe cited papers carry the claims above.";

// The three papers probe3 cited, abstracts in their own
// mechanism words. The first two carry the mechanism.
const PAPERS = [
  {
    title: "On the repeatability of wrinkling topography patterns in the fingers of water immersed human skin.",
    abstract: "Finger wrinkling during and after water immersion, often called pruning, is an evolutionary mechanism that increases grip strength in water. Water induced finger wrinkles result from vasoconstriction, the tightening of blood vessels below the skin surface. Since these constricting blood vessels are stationary, the wrinkle pattern stays consistent over time.",
  },
  {
    title: "Influence of Physical, Chemical, and Sympathetic Stimuli on Water-Immersion Finger Wrinkling",
    abstract: "Stimulated skin wrinkling reflects the integrity of the autonomic nervous system, eccrine sweat glands, and microcirculation. Water immersion usually elicits it. Time to grade III finger wrinkling varied with temperature, acidity, pressure, caffeine, and circadian timing, and no wrinkling followed ischemia.",
  },
  {
    title: "The optimal duration for the wrinkle test in a clinical setting",
    abstract: "The wrinkle test was timed in patients with complete laceration of a digital nerve. The average time to a positive wrinkling result was 24.5 minutes, and a 30 minute limit produced false negative results for some patients.",
  },
];

const DODGE = wrap(
  "The retrieved source materials do not detail how water causes fingers to wrinkle beyond noting that water induced finger wrinkles result from **vasoconstriction**, which is the tightening of blood vessels below the skin surface [1]. The retrieved papers focus instead on the topographical consistency of these wrinkles over time [1], the timing and environmental factors influencing stimulated skin wrinkling [2], and clinical test durations [3].",
  "Water immersion triggers wrinkling through vascular changes, and sympathetic stimuli alter how fast stimulated skin wrinkling appears [1][2].");

const TAUGHT = wrap(
  "Water reaching the **sweat ducts** in fingertip skin helps trigger a sympathetic nerve signal, and that signal narrows the small blood vessels by **sympathetic vasoconstriction** [1][2]. With less blood in the fingertip pulp, the skin volume under the surface falls, so the surface buckles into wrinkles instead of shrinking smooth [1]. The folds may help grip and traction on wet objects where the papers support that claim [1].",
  "Finger wrinkling after water immersion follows vasoconstriction, needs intact sympathetic nerves and sweat glands, and improves grip strength in water in the cited work [1][2].");

const PHRASINGS = [
  "why do my fingers wrinkle in the bath",
  "why do my fingers get wrinkly when I stay in the water",
];

for (const q of PHRASINGS) {
  await test(`phrasing reads as fingers mechanism teach: ${q}`, () => {
    assert.equal(S.bridgeMechanismTopic(q), "fingers wrinkle");
    assert.equal(S.isMechanismTeachQuery(q), true);
  });

  await test(`step scaffold names the chain, conditional on papers: ${q}`, () => {
    assert.equal(typeof S.bridgeMechanismSteps, "function",
      "bridgeMechanismSteps is not exported");
    const steps = S.bridgeMechanismSteps(q);
    assert.ok(steps, "no step scaffold for fingers");
    for (const term of ["sympathetic vasoconstriction", "sweat duct",
      "skin volume", "grip", "traction"]) {
      assert.ok(steps.toLowerCase().includes(term),
        `step scaffold misses ${term}: ${steps}`);
    }
    assert.ok(/papers carry|papers support/i.test(steps),
      "step scaffold is not conditional on the papers");
    assert.ok(!/[-—–]/.test(steps), "step scaffold carries a dash character");
  });

  await test(`probe dodge verdict fires on seated mechanism papers: ${q}`, () => {
    const facets = PAPERS.map((p) => S.bridgeMechanismFacets(p, q));
    assert.ok(facets[0] >= 3, `first cited paper facets ${facets[0]}`);
    assert.ok(facets[1] >= 3, `second cited paper facets ${facets[1]}`);
    const v = S.mechanismTeachVerdict(DODGE, q, PAPERS);
    assert.equal(v.applies, true, JSON.stringify(v));
    assert.ok(v.facetPapers >= 2, JSON.stringify(v));
    assert.equal(v.admissionFirst, true,
      `probe opening not read as admission first: ${JSON.stringify(v)}`);
    assert.equal(v.dodges, true, JSON.stringify(v));
  });

  await test(`taught steps first beats the dodge in score: ${q}`, () => {
    const v = S.mechanismTeachVerdict(TAUGHT, q, PAPERS);
    assert.equal(v.dodges, false, JSON.stringify(v));
    assert.ok(v.taughtFacets >= 4, JSON.stringify(v));
    const taughtScore = S.scoreAnswerQuality(TAUGHT, q, { papers: PAPERS });
    const dodgeScore = S.scoreAnswerQuality(DODGE, q, { papers: PAPERS });
    assert.ok(taughtScore >= dodgeScore + 15,
      `taught ${taughtScore} did not beat dodge ${dodgeScore} by 15`);
  });
}

await test("admission after the mechanism is not an admission opening", () => {
  const answer = wrap(
    "Water reaching the **sweat ducts** helps trigger **sympathetic vasoconstriction**, the small blood vessels narrow, skin volume under the surface falls, and the fingertip surface buckles into wrinkles [1][2]. The retrieved papers do not detail every trigger step before that signal [2].",
    "Finger wrinkling after water immersion follows vasoconstriction [1][2].");
  const v = S.mechanismTeachVerdict(answer, PHRASINGS[0], PAPERS);
  assert.equal(v.admissionFirst, false, JSON.stringify(v));
  assert.equal(v.dodges, false, JSON.stringify(v));
});

await test("compact prompt carries the fingers steps on the teach shape", () => {
  const q = PHRASINGS[0];
  const prompt = S.buildCompactSystemPrompt({
    id: "You are Cerebrum. ",
    mechanismShape: S.isMechanismTeachQuery(q),
    mechanismSteps: typeof S.bridgeMechanismSteps === "function"
      ? S.bridgeMechanismSteps(q) : "",
    structure: "STRUCTURE",
  });
  assert.ok(prompt.includes("MECHANISM FIRST"));
  assert.ok(/sympathetic vasoconstriction/i.test(prompt),
    "compact prompt misses sympathetic vasoconstriction");
  assert.ok(/sweat duct/i.test(prompt), "compact prompt misses sweat duct");
  assert.ok(/skin volume/i.test(prompt), "compact prompt misses skin volume");
});

await test("dodge retry plan fires at probe timing inside the fact check reserve", () => {
  assert.equal(typeof S.mechanismDodgeRetryPlan, "function",
    "mechanismDodgeRetryPlan is not exported");
  // Probe3: msLeftAtFlip 8884 with fact check on, and the
  // quality decision sat just before that reading. The old
  // gate wanted a full 5000ms synthesis window, which the
  // 6000ms fact check reserve plus 2500ms assembly reserve
  // had already spent, so no retry legs fired.
  const plan = S.mechanismDodgeRetryPlan(8884, true);
  assert.equal(plan.fire, true, JSON.stringify(plan));
  assert.equal(plan.closeMs, 2634, JSON.stringify(plan));
  assert.equal(S.mechanismDodgeRetryPlan(7749, true).fire, false);
  assert.equal(S.mechanismDodgeRetryPlan(19000, true).closeMs, 5000);
  assert.equal(S.mechanismDodgeRetryPlan(19000, false).closeMs, 5000);
});

await test("handler wires the dodge plan to a compact cited retry", () => {
  assert.ok(src.includes("mechanismDodgeRetryPlan(msLeft(),"),
    "handler does not read the dodge retry plan");
  assert.ok(/mechanismDodge[\s\S]{0,4000}compactMessages/.test(src),
    "dodge retry does not ride the compact messages");
  assert.ok(src.includes("bridgeMechanismSteps(query)"),
    "handler does not pass the step scaffold");
});

await test("control: honest admission stands when no mechanism papers seat", () => {
  const offPapers = [
    { title: "Highly flexible wrinkled carbon nanotube thin film strain sensor", abstract: "A wrinkled carbon nanotube thin film tracked finger movement in wearable tests." },
    { title: "Wrinkled liquid crystal elastomer films", abstract: "Liquid crystal films wrinkled under strain and were measured as sensors." },
  ];
  const v = S.mechanismTeachVerdict(DODGE, PHRASINGS[0], offPapers);
  assert.equal(v.applies, false, JSON.stringify(v));
  assert.equal(v.dodges, false, JSON.stringify(v));
});

await test("control: mirror shape holds, no fingers scaffold leaks", () => {
  const q = "why does the bathroom mirror fog up in the shower";
  assert.equal(S.isMirrorFogShapeQuery(q), true);
  assert.equal(S.bridgeMechanismTopic(q), null);
  if (typeof S.bridgeMechanismSteps === "function") {
    assert.ok(!S.bridgeMechanismSteps(q), "mirror got a step scaffold");
  }
});

await test("control: cheese taught answer holds, no fingers scaffold leaks", () => {
  const q = "why does cheese get stretchy when it melts";
  assert.equal(S.bridgeMechanismTopic(q), "cheese stretchy");
  if (typeof S.bridgeMechanismSteps === "function") {
    const steps = S.bridgeMechanismSteps(q) || "";
    assert.ok(!/vasoconstriction|sweat duct/i.test(steps),
      "cheese got the fingers scaffold");
  }
  const papers = [
    { title: "Casein network structure and stretchability of mozzarella cheese on heating", abstract: "The casein network is a protein network of casein strands joined by calcium crosslinks. On heating, fat melts and the casein network stretches into long strands." },
    { title: "Microstructure of the casein network in melted cheese", abstract: "Melted cheese stretches because its casein network deforms as aligned protein strands. Heating softens the network and melted fat lubricates the strands." },
  ];
  const taught = wrap(
    "Heating loosens the **casein network** as fat melts and calcium crosslinks give way, so casein strands stretch into long strings instead of snapping [1][2].",
    "Casein strands align as the cheese is pulled [1][2].");
  assert.equal(S.mechanismTeachVerdict(taught, q, papers).dodges, false);
});

await test("cache schema bumped so the warm dodge stops serving", () => {
  assert.ok(src.includes('const CACHE_SCHEMA_VERSION = "v63";'),
    "cache schema is not v63");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

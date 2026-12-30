/**
 * Lane A, answers wave six Dec 30 2026. Base live ad01f2d.
 * Specimens from wave five probes after: legs onion sky written
 * 10 of 10 with cited at least two 7 of 10. All three single
 * source draws share one trace: dodge retry fired, depth retry
 * stood down on budget, pinned retry null. Plain mismatched
 * questions only, several per topic. Multiple sources is the
 * bar. Free fleet only, no new legs priced.
 *
 * Run with: node tests/single-source-dec30-laneA.mjs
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
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const paper = (title, abstract) => ({ title, journal: "J", year: 2021, abstract });

const LEGS_QUESTIONS = [
  "why do my legs shake so bad after i work out hard",
  "my quads wobble after leg day why does that happen",
  "arms tremble after lifting heavy why",
];
const ONION_QUESTIONS = [
  "why do i cry when i cut up an onion",
  "chopping onions makes my eyes sting why",
  "slicing onions makes me tear up what is going on",
];
const SKY_QUESTIONS = [
  "why is the sky blue during the day",
  "why does the sky look blue instead of clear",
  "daytime sky blue why not purple",
];

// Seat wall: the dodge retry was the one post winner retry that
// did not reserve the depth seat, and the depth seat itself was
// priced one unit short. Depth needs checker three, metering
// one, repair one and one leg standing after the dodge race,
// six units. The old pricing left four, so legs onion and sky
// all read minSupport reason budget with pinned null.
await test("depth seat: dodge retry leaves a funded depth leg standing", () => {
  for (const q of [...LEGS_QUESTIONS, ...ONION_QUESTIONS, ...SKY_QUESTIONS]) {
    assert.ok(S.bridgeMechanismTopic(q), "plain phrasing lost its topic: " + q);
  }
  const allowance = S.waveLegAllowance(10, 9, {
    keepTailReserve: true, factCheckOn: true, draftInHand: true,
    reserveDepthSeat: true, reserveRepairSeat: true,
  });
  assert.ok(10 - allowance >= 6,
    "post winner retry can spend down to " + (10 - allowance)
    + " remaining, depth needs 6 standing");
  const plan = S.citationDepthRetryPlan({
    citedBefore: 1, evidenceCount: 7, stageHealth: [],
    ledgerRemaining: 10 - allowance, msLeft: 12000, factCheckOn: true,
  });
  assert.equal(plan.fire, true,
    "depth retry still starved after a seat reserving retry: " + JSON.stringify(plan));
  assert.ok(plan.legCap >= 1, "depth race capped at zero legs");
  const dodgeSite = src.slice(src.indexOf("const r = dodgeRetryFires"),
    src.indexOf("const r = dodgeRetryFires") + 700);
  assert.ok(dodgeSite.includes("reserveDepthSeat: true"),
    "dodge retry site does not reserve the depth seat");
});

// Onion wall: the final list held the same lachrymatory paper
// twice at positions one and two, then the crystal structure.
// Shown plan and pin both seated the duplicate, so a second
// distinct source was never in the prompt the depth race read,
// and citing both numbers would have faked depth.
const onionShelf = () => [
  paper("Dissecting the Stereocontrolled Conversion of Short-Lived Sulfenic Acid by Lachrymatory Factor Synthase",
    "Lachrymatory factor synthase converts sulfenic acid into propanethial s oxide, the volatile lachrymatory factor released when onion cells rupture."),
  paper("Dissecting the Stereocontrolled Conversion of Short-Lived Sulfenic Acid by Lachrymatory Factor Synthase",
    "Lachrymatory factor synthase converts sulfenic acid into propanethial s oxide, the volatile lachrymatory factor released when onion cells rupture."),
  paper("Enzyme That Makes You Cry Crystal Structure of Lachrymatory Factor Synthase from Allium cepa",
    "The crystal structure shows lachrymatory factor synthase making propanethial s oxide from sulfenic acid in cut onion tissue."),
  paper("Corneal trigeminal endings and reflex tearing after irritant exposure",
    "Volatile irritants reach corneal trigeminal endings on the ocular surface and reflex tearing flushes the irritant away through lacrimal gland secretion."),
];

await test("onion duplicate: shown plan seats distinct papers, not the same paper twice", () => {
  const shelf = onionShelf();
  const plan = S.compactShownPlan(shelf);
  assert.ok(!plan.indices.includes(2),
    "duplicate paper seated in the shown set: " + JSON.stringify(plan.indices));
  assert.ok(plan.indices.includes(1) && plan.indices.includes(4),
    "distinct mechanism papers behind the duplicate never shown: "
    + JSON.stringify(plan.indices));
});

await test("onion duplicate: pin fill reaches a real second paper", () => {
  for (const q of ONION_QUESTIONS) {
    const pinned = S.pinnedShelfIndices(onionShelf(), q);
    assert.ok(!pinned.includes(2),
      "duplicate paper pinned for " + q + ": " + JSON.stringify(pinned));
    assert.ok(pinned.length >= 2 && pinned.includes(1),
      "pin stuck under two distinct papers for " + q + ": " + JSON.stringify(pinned));
  }
  // Guard: a weak off class market paper still never pins.
  const weak = [
    paper("Lachrymatory factor synthase in cut onion",
      "Lachrymatory factor synthase converts sulfenic acid into propanethial s oxide when onion cells rupture."),
    paper("Onion price volatility in urban markets",
      "Household demand and retail margins move onion prices through the season."),
  ];
  assert.deepEqual(S.pinnedShelfIndices(weak, ONION_QUESTIONS[0]), [1],
    "weak market paper pinned as a second source");
});

await test("distinct cited: citing the same paper under two numbers is one source", () => {
  const shelf = onionShelf();
  assert.equal(typeof S.distinctCitedPaperCount, "function",
    "no paper aware distinct cited count");
  assert.equal(S.distinctCitedPaperCount("Gas forms [1]. Gas escapes [2].", shelf), 1,
    "duplicate indices counted as two sources");
  assert.equal(S.distinctCitedPaperCount("Gas forms [1]. Tears flush it [4].", shelf), 2,
    "two distinct papers not counted as two sources");
});

// Sky wall: the shelf behind the one Rayleigh cross section
// paper was plasma glow discharge, atmospheric density and
// remote sensing papers. Rayleigh in the title seated them as
// mechanism papers, so the shown set and the pin read deep
// while only one paper could honestly carry the sky answer.
await test("sky shelf: Rayleigh application titles read off class", () => {
  const applications = [
    "Validation of gas temperature measurements in an atmospheric air glow discharge using Rayleigh scattering",
    "Non thermal features of atmospheric pressure argon and helium microwave induced plasmas observed by Rayleigh scattering",
    "Low atmospheric density measurement based on Rayleigh scattering of an ultraviolet laser",
    "Multiscale Radiometric Stability Analysis of Water Bodies in Multispectral Remote Sensing Imagery",
    "Laser scattering on an atmospheric pressure plasma jet disentangling Rayleigh Raman and Thomson scattering",
  ];
  for (const q of SKY_QUESTIONS) {
    for (const title of applications) {
      const p = paper(title, "Rayleigh scattering measurements are reported for the instrument.");
      assert.ok(S.bridgeMechanismOffClass(p, q),
        "application title not off class for " + q + ": " + title);
      assert.equal(S.bridgeMechanismIsMechanismPaper(p, q), false,
        "application title seated as mechanism paper: " + title);
    }
    const mechanism = paper("Experimental determination of Rayleigh scattering cross sections at 408 nm",
      "Short blue wavelengths are scattered far more strongly than red light by air molecules, following the inverse fourth power of wavelength.");
    assert.equal(S.bridgeMechanismOffClass(mechanism, q), null,
      "real scattering paper read off class for " + q);
    assert.equal(S.bridgeMechanismIsMechanismPaper(mechanism, q), true,
      "real scattering paper not a mechanism paper for " + q);
  }
});

// Legs wall: behind the mental fatigue tremor paper sat gait,
// sports nutrition, mechanomyography monitoring, fibromyalgia
// and cancer fatigue titles. Muscle fatigue words seated them
// as mechanism papers for why legs shake after a workout.
await test("legs shelf: adjacent fatigue titles read off class", () => {
  const adjacent = [
    "Effects of muscle fatigue on gait characteristics under single and dual task conditions",
    "Delaying task failure in high intensity exercise a Pi afferent effort framework for targeted sports nutrition",
    "Mechanomyography versus Electromyography in monitoring the muscular fatigue",
    "Central motor control failure in fibromyalgia a surface electromyography study",
    "Myoelectrical Manifestation of Fatigue Less Prominent in Patients with Cancer Related Fatigue",
  ];
  for (const q of LEGS_QUESTIONS) {
    for (const title of adjacent) {
      const p = paper(title, "Muscle fatigue and tremor measures are reported.");
      assert.ok(S.bridgeMechanismOffClass(p, q),
        "adjacent title not off class for " + q + ": " + title);
      assert.equal(S.bridgeMechanismIsMechanismPaper(p, q), false,
        "adjacent title seated as mechanism paper: " + title);
    }
    const mechanism = paper("Effect of mental fatigue on induced tremor in human knee extensors",
      "Fatiguing contractions raised physiological tremor and reduced force steadiness as motor units fired more synchronously.");
    assert.equal(S.bridgeMechanismOffClass(mechanism, q), null,
      "real tremor paper read off class for " + q);
  }
});

// Depth prompt wall: shown count four read deep enough, so the
// depth retry reraced the compact prompt whose shown set held
// one mechanism paper and three adjacent titles, asking for
// three citations from papers that cannot carry the answer.
// Shown deep but mechanism thin switches to the pinned prompt,
// which pins on class papers deeper in the shelf.
await test("depth prompt: shown deep but mechanism thin switches to pinned papers", () => {
  const shelf = [
    paper("Effect of mental fatigue on induced tremor in human knee extensors",
      "Fatiguing contractions raised physiological tremor and reduced force steadiness as motor units fired more synchronously."),
    paper("Effects of muscle fatigue on gait characteristics",
      "Muscle fatigue changed gait timing in young and older adults."),
    paper("A framework for targeted sports nutrition",
      "Inorganic phosphate and metabolites are discussed for exercise nutrition."),
    paper("Mechanomyography in monitoring the muscular fatigue",
      "Sensors monitor muscular fatigue signals during contractions."),
    paper("Central and peripheral determinants of fatigue in acute hypoxia",
      "Neuromuscular fatigue reduced motor unit discharge rates and force steadiness as metabolites accumulated in fatigued muscle."),
    paper("Motor unit recruitment and discharge synchronization during fatiguing contractions",
      "Larger motor units are recruited and discharge synchronization rises, force fluctuations grow and physiological tremor is amplified."),
  ];
  const compact = [
    { role: "system", content: "compact system" },
    { role: "user", content: "[1] tremor [2] gait [3] nutrition [4] monitoring" },
  ];
  const msgs = S.buildDepthRetryMessages({
    compactMessages: compact, shownCount: 4, shownIndices: [1, 2, 3, 4],
    target: 3, query: LEGS_QUESTIONS[0], searchQuery: LEGS_QUESTIONS[0],
    papers: shelf,
  });
  const joined = msgs.map((m) => m.content).join("\n");
  assert.ok(joined.includes("[5]") || joined.includes("[6]"),
    "depth retry never reaches the mechanism papers behind the shown set");
  assert.match(joined, /at least two different papers/i,
    "depth retry prompt does not force a second paper");
  // Guard: a shown set holding two mechanism papers keeps the
  // compact path and its three source ask.
  const toastShelf = [
    paper("Bread crust browning chemistry",
      "Heat drives the Maillard reaction between amino acids and sugars in the crust. Brown pigments form as the surface dries."),
    paper("Maillard reaction in baked foods",
      "The Maillard reaction needs amino acids, reducing sugars and high surface temperature."),
    paper("Crust color and baking temperature",
      "Crust color deepens with oven temperature. Brown pigments form faster as the surface dries."),
  ];
  const same = S.buildDepthRetryMessages({
    compactMessages: compact, shownCount: 3, shownIndices: [1, 2, 3],
    target: 3, query: "why does bread turn brown in the toaster",
    searchQuery: "why does bread turn brown in the toaster",
    papers: toastShelf,
  });
  assert.match(same.map((m) => m.content).join("\n"), /Cite at least 3 different sources/,
    "depth retry lost the compact path over a mechanism deep shown set");
  const depthSite = src.slice(src.indexOf("const retryMsgs = buildDepthRetryMessages"),
    src.indexOf("const retryMsgs = buildDepthRetryMessages") + 500);
  assert.ok(depthSite.includes("shownIndices"),
    "handler does not pass the shown indices to the depth prompt builder");
});

// Race wall: a fast draft citing the duplicate under two
// numbers read deep cited and closed the race on the short
// grace ahead of a draft citing two distinct papers.
await test("race shallow hold: duplicate citations do not close the race deep", async () => {
  const shelf = onionShelf();
  const fast = Promise.resolve({
    answer: "## The short answer\n\n**Lachrymatory factor synthase** converts sulfenic acid into propanethial s oxide [1]. The volatile gas escapes the cut onion [2].",
    model: "fast-duplicate",
  });
  const deeper = new Promise((res) => setTimeout(() => res({
    answer: "## The short answer\n\n**Lachrymatory factor synthase** converts sulfenic acid into propanethial s oxide [1]. The volatile irritant reaches corneal trigeminal endings and reflex tearing flushes it away [4].",
    model: "deeper-distinct",
  }), 900));
  const winner = await S.raceBest([fast, deeper], ONION_QUESTIONS[0], 200, 3,
    { papers: shelf });
  assert.equal(winner.model, "deeper-distinct",
    "duplicate citing draft closed the race as deep cited");
});

// Dodge prompt wall: the dodge race that fired on all three
// draws asked for mechanism steps and landed one cited paper.
// It now asks for two different papers in the same breath, so
// the race that spends the seats can land depth itself.
await test("dodge prompt: the mechanism retry asks for two different papers", () => {
  const dodgeBlock = src.slice(src.indexOf("mechanismFramingRetryLine(mechanismVerdict)"),
    src.indexOf("mechanismFramingRetryLine(mechanismVerdict)") + 900);
  assert.match(dodgeBlock, /at least two different papers/i,
    "dodge retry prompt never asks for a second paper");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

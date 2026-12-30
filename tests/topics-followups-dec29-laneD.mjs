/**
 * Lane D, answers wave three, Dec 29 2026. Live 577fb7f:
 * legs assembled, hiccups and onion empty, melatonin
 * assembled cited 8, kids follow up empty, dosage written
 * cited 1, ears and sky written but off question.
 * Pins use plain mismatched phrasings, several per topic,
 * plus guards that must not fire.
 * Run: node tests/topics-followups-dec29-laneD.mjs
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

const ONION_QS = [
  "why do onions make you cry when you cut them",
  "why does chopping an onion make my eyes sting",
  "how come slicing onions makes my eyes water",
  "why are my eyes watering after cutting up an onion",
];
const SKY_QS = [
  "why is the sky blue during the day",
  "how come the sky looks blue in daytime",
  "why does the sky appear blue when the sun is up",
  "what makes the daytime sky blue",
];
const HICCUP_QS = [
  "why do i get hiccups after eating too fast",
  "why does eating quickly give me the hiccups",
  "how come i start hiccuping when i gulp my food",
];
const LEG_QS = [
  "why do my legs shake after a hard workout",
  "why do my legs wobble after a tough run",
  "how come my muscles tremble after lifting heavy",
];

await test("onion and sky are bridge topics on mismatched phrasings", () => {
  for (const q of ONION_QS) assert.equal(S.bridgeMechanismTopic(q), "onion cry", q);
  for (const q of SKY_QS) assert.equal(S.bridgeMechanismTopic(q), "sky blue", q);
});

await test("bridge topic guards do not claim other literatures", () => {
  assert.notEqual(S.bridgeMechanismTopic("why do my eyes water when wind blows in my face"), "onion cry");
  assert.notEqual(S.bridgeMechanismTopic("why is the sky orange at sunset"), "sky blue");
  assert.notEqual(S.bridgeMechanismTopic("how much onion should i put in a stew"), "onion cry");
  assert.notEqual(S.bridgeMechanismTopic("why do blue sky policies cut air pollution in cities"), "sky blue");
});

await test("plain why reads onion and sky shapes, research shapes stand", () => {
  for (const q of [...ONION_QS, ...SKY_QS]) assert.equal(S.isPlainWhyQuestion(q), true, q);
  assert.equal(S.isPlainWhyQuestion("why did the council decide to close the library"), false);
  assert.equal(S.isPlainWhyQuestion("why does metformin lower glucose in adults over 65"), false);
  const a = S.analyzeQuery(ONION_QS[0]);
  assert.deepEqual(a.constraints, [], "glued onion constraints dropped");
  const b = S.analyzeQuery(SKY_QS[0]);
  assert.deepEqual(b.constraints, [], "glued sky constraint dropped");
});

const onionMech = P("Lachrymatory factor release from cut onion tissue",
  "Cutting onion tissue ruptures cells and mixes alliinase with sulfur precursors. Syn propanethial s oxide, a volatile lachrymatory factor, reaches corneal trigeminal endings. Reflex tearing and lacrimation flush the irritant from the ocular surface.");
const onionMech2 = P("Syn propanethial s oxide and reflex tearing in humans",
  "The onion lachrymator forms when enzymes meet substrates in damaged cells. Lachrymatory volatiles stimulate corneal sensory fibres, the lacrimal gland secretes, and tear production dilutes the irritant.");
const onionOff = P("Onion price volatility and household demand in urban markets",
  "Onion prices and household demand were modelled across urban markets. Cutting transport costs changed retail margins and consumption.");
const skyMech = P("Why the sky is blue: Rayleigh scattering of sunlight",
  "Air molecules scatter short blue wavelengths far more strongly than red light, Rayleigh scattering scaling with the inverse fourth power of wavelength. Scattered blue light reaches the eye from every direction, while ozone absorption in the Chappuis band trims the orange part of the spectrum.");
const skyMech2 = P("Atmospheric scattering and the colour of the daytime sky",
  "Molecular scattering of sunlight by air, described by Rayleigh theory, preferentially redirects blue light. The scattered radiance makes the clear daytime sky appear blue away from the sun.");
const skyOff = P("Blue sky defense battle: policy driven particulate reductions in China",
  "Policy driven reductions in particulate matter under a blue sky action plan lowered surface ozone. Clear blue sky conditions may promote outdoor activity and cardiovascular health.");

await test("onion and sky shelf order seats mechanism, drops off class", () => {
  for (const q of ONION_QS) {
    const ordered = S.orderShelfForBridgeMechanism([onionOff, onionMech, onionMech2], [onionOff, onionMech, onionMech2], q);
    // Wave four title first ordering: either mechanism paper
    // may lead, the syn propanethial tearing title names two
    // facets, the off class paper still leaves.
    assert.ok([onionMech, onionMech2].includes(ordered[0]), q);
    assert.ok(!ordered.includes(onionOff), q);
    assert.ok(S.bridgeMechanismFacets(onionMech, q) >= 3, q);
  }
  for (const q of SKY_QS) {
    const ordered = S.orderShelfForBridgeMechanism([skyOff, skyMech, skyMech2], [skyOff, skyMech, skyMech2], q);
    assert.equal(ordered[0], skyMech, q);
    assert.ok(!ordered.includes(skyOff), q);
    assert.ok(S.bridgeMechanismFacets(skyMech, q) >= 3, q);
  }
});

await test("mechanism shelf rescue pulls stranded facet papers in", () => {
  assert.equal(typeof S.rescueMechanismShelfPapers, "function");
  const hiccupMech = P("Hiccup in adults: an overview",
    "Singultus is an involuntary diaphragm contraction followed by glottis closure. Gastric distension and swallowed air stimulate vagus and phrenic afferents, the brainstem reflex arc fires, and the diaphragm spasms.");
  const hiccupMech2 = P("Hiccup: mystery, nature and treatment",
    "The hiccup reflex arc runs through vagus and phrenic nerves to the medulla. Stomach stretching after a large meal is a common trigger, and sudden diaphragm contraction with glottis closure makes the sound.");
  const casePaper = P("Tramadol induced persistent singultus: a case report",
    "A patient developed persistent hiccups after tramadol. Treatment stopped the drug and symptoms resolved.", { score: 30 });
  const shelf = [casePaper, P("Case reports presentations", "A collection of case reports on many conditions.", { score: 25 })];
  for (const q of HICCUP_QS) {
    const out = S.rescueMechanismShelfPapers(shelf, [...shelf, hiccupMech, hiccupMech2], q, 6);
    assert.ok(out.some((x) => x.title === hiccupMech.title), q);
    assert.ok(out.some((x) => x.title === hiccupMech2.title), q);
  }
  const legMech = P("Motor unit synchronization as a measure of localized muscle fatigue",
    "Fatigued muscle shows changed motor unit discharge and synchronization. Force steadiness falls, tremor amplitude rises, and metabolite accumulation alters calcium handling during recovery.");
  const legMech2 = P("Acoustic myography: a noninvasive monitor of motor unit fatigue",
    "Neuromuscular fatigue changes motor unit firing rates as larger units are recruited. Muscle tremor and shaking increase while force steadiness declines after exhaustive exercise.");
  const legOff = P("Restless legs syndrome and sleep quality in pregnancy",
    "Restless legs symptoms at night were surveyed in pregnancy. Sleep quality scores fell as symptoms rose.", { score: 28 });
  for (const q of LEG_QS) {
    const out = S.rescueMechanismShelfPapers([legOff], [legOff, legMech, legMech2], q, 6);
    assert.ok(out.some((x) => x.title === legMech.title), q);
    assert.ok(!out.includes(legOff), q);
  }
  // Guard: a research question with no bridge topic is untouched.
  const plain = [casePaper];
  assert.deepEqual(
    S.rescueMechanismShelfPapers(plain, [...plain, hiccupMech],
      "what dose of tramadol treats postoperative pain in adults", 6), plain);
});

await test("kids follow up shelf judged on resolved thread form at every gate", () => {
  const judging = S.effectiveJudgingQuery({
    query: "what about in kids", searchQuery: "melatonin sleep onset children",
    threadDependent: true,
  });
  assert.equal(judging, "melatonin sleep onset children");
  const kidsPapers = [
    P("Melatonin for sleep onset in children: a randomized trial",
      "Children given melatonin fell asleep faster. Sleep onset latency fell against placebo in children with insomnia.", { relevance: 90, score: 90 }),
    P("Melatonin and sleep in adolescents and children: a review",
      "Melatonin shortened sleep onset in children and adolescents across trials. Safety in children was monitored and adverse events were mild.", { relevance: 88, score: 88 }),
  ];
  const ctx = S.conceptGateContext(kidsPapers, judging, null);
  for (const [i, p] of kidsPapers.entries()) {
    assert.equal(S.paperIsCitable(p, i + 1, ctx), true, p.title);
  }
  // The choke point and its sibling judging sites read the
  // resolved form, never the raw fragment.
  assert.ok(!src.includes("conceptGateContext(evidencePapers, query,"),
    "choke point must not judge the raw fragment");
  assert.ok(!src.includes("orderCitedSliceByCoverage(citablePapers, query,"),
    "shelf order must not judge the raw fragment");
  assert.ok(!src.includes("pruneExtractiveEvidence(evidencePapers, query,"),
    "extractive prune must not judge the raw fragment");
});

await test("pinned retry prompt carries thread substance and dose safety", () => {
  const papers = [
    P("Optimizing the time and dose of melatonin for sleep onset",
      "Trials studied melatonin doses from 1 mg to 5 mg. Dose and timing changed sleep onset, with 4 mg peaking in meta regression."),
    P("Melatonin dose response and safety in adults",
      "Dose response was measured across 2 mg and 4 mg groups. Adverse events rose at the highest studied dose."),
  ];
  const msgs = S.buildPinnedSynthesisRetryMessages({
    query: "how much should someone take then",
    searchQuery: "melatonin dosage for sleep onset",
    papers,
  });
  const text = msgs.map((m) => m.content).join("\n");
  assert.ok(/melatonin dosage for sleep onset/i.test(text), "resolved substance in prompt");
  assert.ok(/Dose safety:/.test(text), "dose safety line rides pinned prompt");
  assert.ok(/at least two/i.test(text), "two source cite rule");
  assert.ok(!/how much (you|they) should take/i.test(text.replace("how much should someone take then", "")),
    "no personal directive added");
});

await test("ears partial admission reads as dodge, taught mechanism does not", () => {
  const q = "why do my ears pop on a plane";
  const papers = [
    P("Middle ear pressure and eustachian tube function",
      "The eustachian tube opens on swallowing and equalizes middle ear pressure against cabin pressure changes at altitude. Failure to equalize causes barotrauma and eardrum pain."),
    P("Direct measurement of middle ear pressure through the eustachian tube",
      "Middle ear pressure tracked ambient pressure when the eustachian tube opened. Tympanic membrane displacement followed pressure equalization."),
  ];
  const dodge = "## The short answer\n\nThe cited evidence points to no, but it does not settle the question on its own.\n\n## What the research shows\n\nEustachian tube function governs middle ear pressure [1][2].";
  const v = S.mechanismTeachVerdict(dodge, q, papers);
  assert.equal(v.applies, true);
  assert.equal(v.admissionFirst, true, "points to no opening is a partial admission");
  assert.equal(v.dodges, true);
  const taught = "## The short answer\n\nCabin pressure falls as the plane climbs, so air in the middle ear pushes on the eardrum until the eustachian tube opens and equalizes pressure, and that opening is the pop [1][2].\n\n## What the research shows\n\nSwallowing opens the tube [1].";
  const v2 = S.mechanismTeachVerdict(taught, q, papers);
  assert.equal(v2.admissionFirst, false);
  assert.equal(v2.dodges, false);
});

await test("sky off question admission partial flips, taught sky stands", () => {
  const admission = "## What the research shows\n\nThe retrieved papers do not explain why the sky is blue during the day. Policy driven blue sky plans cut particulates [1].";
  assert.equal(S.admissionAnswerVerdict(admission, SKY_QS[0]).admits, true);
  const taught = "## The short answer\n\nAir molecules scatter blue sunlight far more than red, Rayleigh scattering, so scattered blue light reaches your eye from every direction [1][2]. The retrieved papers do not settle every detail of horizon colour.";
  assert.equal(S.admissionAnswerVerdict(taught, SKY_QS[0]).admits, false);
});

await test("dosage final floor plan cites two when papers exist", () => {
  assert.equal(typeof S.doseDepthRescuePlan, "function");
  const plan = S.doseDepthRescuePlan({
    query: "how much should someone take then",
    searchQuery: "melatonin dosage for sleep onset",
    citedCount: 1, evidenceCount: 12, pinnedAttempted: false,
  });
  assert.equal(plan.fire, true);
  assert.equal(plan.acceptMin, 2);
  assert.equal(S.doseDepthRescuePlan({
    query: "how much should someone take then",
    searchQuery: "melatonin dosage for sleep onset",
    citedCount: 2, evidenceCount: 12, pinnedAttempted: false,
  }).fire, false);
  assert.equal(S.doseDepthRescuePlan({
    query: "why is the sky blue during the day", searchQuery: "",
    citedCount: 1, evidenceCount: 12, pinnedAttempted: false,
  }).fire, false);
  assert.equal(S.doseDepthRescuePlan({
    query: "what dose of melatonin", searchQuery: "",
    citedCount: 1, evidenceCount: 1, pinnedAttempted: false,
  }).fire, false);
});

await test("cache schema bumped past v66", () => {
  assert.ok(src.includes('const CACHE_SCHEMA_VERSION = "v68"'));
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

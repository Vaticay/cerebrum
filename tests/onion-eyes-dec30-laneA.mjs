/**
 * Lane A, answers wave five, Dec 30 2026. Live fd07bc9 probes:
 * onion assembled cited 1, shelf 6, finalList 1, synthesis
 * spent 10, lachrymatory papers present, synthesis failed.
 * Eyes written admission, dry eye digest, single source,
 * shelf 11, finalList 7, cited 1, mechanism not taught.
 * Plain mismatched phrasings, several per topic.
 * Run: node tests/onion-eyes-dec30-laneA.mjs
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
  "what makes your eyes tear up when you cut up an onion",
];
const EYES_QS = [
  "why do my eyes water when wind blows in my face",
  "how come my eyes tear up in the wind",
  "why does wind make my eyes water outside",
  "what makes eyes water when the wind hits them",
];

const crystal = P("Enzyme That Makes You Cry-Crystal Structure of Lachrymatory Factor Synthase from Allium cepa",
  "This defense mechanism involves formation of a volatile lachrymatory factor, (Z)-propanethial S-oxide, that causes familiar eye irritation associated with onion chopping. Lachrymatory factor synthase converts a sulfenic acid substrate through proton transfer. These findings reconcile chemical information regarding thioaldehyde S-oxide formation and close a gap in understanding of the mechanism responsible for lachrymatory factor production in the onion.",
  { relevance: 75, score: 75 });

await test("onion pinned repair can pin the sole facet strong paper", () => {
  for (const q of ONION_QS) {
    assert.equal(S.bridgeMechanismTopic(q), "onion cry", q);
    assert.deepEqual(S.pinnedShelfIndices([crystal], q), [1],
      q + " sole crystal structure paper must pin, off class is ordering not exclusion");
    const msgs = S.buildPinnedSynthesisRetryMessages({ query: q, searchQuery: q, papers: [crystal] });
    assert.match(msgs[1].content, /\[1\]/, q);
    assert.match(msgs[1].content, /lachrymatory/i, q);
  }
});

await test("onion pinned fill does not seat weak off class papers over mechanism", () => {
  const tear = P("Lachrymatory factor and reflex tearing after onion cutting",
    "Cutting ruptures onion cells, alliinase meets sulfur precursors, and syn propanethial s oxide escapes. The volatile reaches corneal trigeminal endings and reflex tearing flushes the irritant.");
  const market = P("Onion price volatility in urban markets",
    "Retail margins and household demand moved onion prices across urban markets this season.");
  for (const q of ONION_QS) {
    const pinned = S.pinnedShelfIndices([tear, crystal, market], q);
    assert.equal(pinned[0], 1, q + " mechanism leads pin");
    assert.ok(!pinned.includes(3), q + " market paper never pins");
  }
});

await test("onion mechanism papers survive topic overlap passes in field words", () => {
  const papers = [
    crystal,
    P("Syn propanethial S oxide and corneal trigeminal activation",
      "The volatile lachrymator reached corneal trigeminal endings. Reflex tearing and lacrimal gland secretion flushed the ocular surface."),
    P("Alliinase and isoalliin in cut Allium tissue",
      "Cell rupture brought alliinase to cysteine sulfoxide sulfur precursors. Sulfenic acid formed, then lachrymatory factor synthase made propanethial s oxide."),
    P("Onion cultivar storage losses under fungicide treatment",
      "Cultivar choice changed storage losses. Fungicide timing changed bulb rot in stored onions."),
  ];
  for (const q of ONION_QS) {
    const kept = S.programmaticValidationPasses(q, papers.map((p) => ({ ...p })), null);
    const titles = kept.map((p) => p.title);
    assert.ok(titles.some((t) => /propanethial/i.test(t)), q + " trigeminal paper kept: " + titles.join(" | "));
    assert.ok(titles.some((t) => /Alliinase/i.test(t)), q + " alliinase paper kept: " + titles.join(" | "));
    assert.ok(!titles.some((t) => /cultivar/i.test(t)), q + " cultivar paper dropped");
  }
});

await test("compact prompt shows at least two papers even when first abstract is huge", () => {
  const huge = P("First paper", "mechanism ".repeat(900));
  const second = P("Second paper", "reflex tearing flushes the irritant. ".repeat(20));
  const third = P("Third paper", "corneal trigeminal endings fire. ".repeat(20));
  const plan = S.compactShownPlan([huge, second, third]);
  assert.ok(plan.shownCount >= 2, "shown " + plan.shownCount);
  assert.ok(plan.abstractCaps.length >= 2);
  assert.ok(plan.abstractCaps[0] < 9000, "first abstract capped so second seats");
  const total = plan.abstractCaps.reduce((a, b) => a + b, 0);
  assert.ok(total <= 5200, "caps fit compact budget, got " + total);
  assert.equal(S.compactShownPlan([huge]).shownCount, 1);
  assert.equal(S.compactShownPlan([]).shownCount, 0);
});

const digest = P("TFOS DEWS III: Digest",
  "A digest summarizing interdisciplinary research in dry eye disease since the TFOS DEWS II reports. Seven topics include sex gender and hormones, epidemiology, pathophysiology, tear film, pain and sensation, iatrogenic dry eye, and clinical trial design. Sex and gender differences influence the ocular surface.",
  { relevance: 55, score: 55 });
const airCurrents = P("Ambient Air Currents Activate Corneal Nerves During Ocular Desiccation in Rats: Simultaneous Recordings of Neural Activity and Corneal Temperature",
  "Ambient air currents cooled and dried the ocular surface. Corneal nerve endings fired as tear evaporation rose, and trigeminal afferent activity increased during ocular desiccation, driving reflex lacrimation.",
  { relevance: 58, score: 58 });
const ionChannels = P("Current and Developing Therapeutics for Dry Eye Disease: Targeting Ion Channels",
  "Therapeutics for dry eye disease target ion channels. Clinical trials of secretagogues are reviewed for patient management.",
  { relevance: 45, score: 45 });
const graft = P("Chronic ocular graft-versus-host disease: Immune injury, fibrosis, and ocular surface management",
  "Graft versus host disease injures the ocular surface. Management covers immunosuppression and fibrosis.",
  { relevance: 65, score: 65 });
const limbal = P("Ocular Surface Inflammation as a Driver of Cornea Limbal Stem Cell Deficiency: Mechanisms and Implications",
  "Inflammation drives limbal stem cell deficiency. Tear film instability follows stem cell loss.",
  { relevance: 53, score: 53 });

await test("eyes mechanism paper reads as mechanism, digest reads off class", () => {
  for (const q of EYES_QS) {
    assert.equal(S.bridgeMechanismTopic(q), "eyes water wind", q);
    assert.ok(S.bridgeMechanismFacets(airCurrents, q) >= 3,
      q + " air currents facets " + S.bridgeMechanismFacets(airCurrents, q));
    assert.equal(S.bridgeMechanismIsMechanismPaper(airCurrents, q), true, q);
    assert.equal(S.bridgeMechanismIsMechanismPaper(digest, q), false, q + " digest not mechanism");
    assert.ok(S.bridgeMechanismOffClass(digest, q), q + " digest off class");
    assert.ok(S.bridgeMechanismOffClass(ionChannels, q), q + " therapeutics off class");
    assert.ok(S.bridgeMechanismSteps(q), q + " steps scaffold present");
    assert.match(S.bridgeMechanismSteps(q), /evaporat|desiccat|dries/i, q);
    assert.match(S.bridgeMechanismSteps(q), /trigeminal|corneal/i, q);
    assert.match(S.bridgeMechanismSteps(q), /reflex tearing|lacrimation/i, q);
  }
});

await test("eyes shelf leads mechanism over digest and off class tail", () => {
  for (const q of EYES_QS) {
    const shelf = [digest, ionChannels, graft, limbal];
    const ordered = S.orderShelfForBridgeMechanism(shelf,
      [digest, ionChannels, graft, limbal, airCurrents], q);
    assert.equal(ordered[0], airCurrents, q + " corneal nerves paper leads");
    assert.ok(!ordered.includes(digest) || ordered.indexOf(digest) > 0,
      q + " digest does not lead");
  }
});

await test("eyes admission draft dodges when mechanism paper is on shelf", () => {
  const admission = "## The short answer\n\nOne retrieved study is the only source cited for this answer, and no second retrieved source addresses this question. The retrieved papers do not provide specific data on the mechanism of dry eye disease, as the only source is a high level summary digest [1].\n\n## What the research shows\n\nThe digest outlines tear film topics [1].";
  for (const q of EYES_QS) {
    const verdict = S.mechanismTeachVerdict(admission, q, [digest, airCurrents]);
    assert.equal(verdict.applies, true, q + " facetPapers " + verdict.facetPapers);
    assert.equal(verdict.dodges, true, q);
  }
  const taught = "## The short answer\n\nWind dries the tear film faster, corneal trigeminal endings sense the drying, and reflex tearing adds protective tears [2].\n\n## What the research shows\n\nAir currents activated corneal nerves during ocular desiccation [2].";
  for (const q of EYES_QS) {
    assert.equal(S.mechanismTeachVerdict(taught, q, [digest, airCurrents]).dodges, false, q);
  }
});

await test("eyes thin shelf rescue speaks mechanism words and prices partial room", () => {
  for (const q of EYES_QS) {
    const plan = S.thinShelfRescuePlan({
      query: q, citableCount: 7, gatheredCount: 75, shelfCount: 11, mechanismPapers: 0,
    });
    assert.equal(plan.fire, true, q);
    assert.match(plan.query, /reflex tearing|lacrimation/i, q + " " + plan.query);
    assert.match(plan.query, /corneal|trigeminal/i, q);
    assert.match(plan.query, /evaporat|desiccat|air current|wind/i, q);
    assert.doesNotMatch(plan.query, /dry eye disease digest/i, q);
  }
  assert.equal(S.thinShelfRescueSourceCount(0), 0);
  assert.equal(S.thinShelfRescueSourceCount(1), 1, "one headroom unit runs one source, not zero");
  assert.equal(S.thinShelfRescueSourceCount(2), 2);
  assert.equal(S.thinShelfRescueSourceCount(9), 3);
  assert.equal(S.thinShelfRescueSourceCount(null), 3);
});

await test("wiring: late pinned site admits one paper shelf, rescue runs priced sources", () => {
  assert.doesNotMatch(src, /evidencePapers\.length >= 2 && !pinnedRescueAttempted/,
    "late pinned site still requires two papers");
  assert.match(src, /thinShelfRescueSourceCount\(headroomNow\)/,
    "rescue pricing not wired to partial source count");
  assert.match(src, /compactShownPlan\(evidencePapers, \{/,
    "compact plan not wired");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

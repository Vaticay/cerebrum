/**
 * Lane C, answers wave nine Dec 30 2026. Kids opening drift.
 * The live kids follow up wrote, cited two, read the thread,
 * and still opened on gut microbiota and light schedules in
 * children, with melatonin nowhere in the short answer. The
 * population shelf promoted papers that matched children and
 * sleep while missing the subject, the prompt told synthesis
 * to lead with that population, and no verdict read a
 * confident opening on an adjacent topic. The fix orders an
 * explicit population shelf by subject first, seats and pins
 * subject papers, names the opening contract in the prompt,
 * and retries or scores down a drift opening only where a
 * subject paper on the shelf supports the finding.
 *
 * Run with: node tests/kids-opening-dec30-laneC.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");
const runSrc = readFileSync(join(root, "tests/run"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const P = (title, abstract) => ({ title, abstract });
const gutChild = P(
  "Gut Microbiota and Sleep Disorders with a Special Focus on the Pediatric Population",
  "Sleep, circadian rhythms, and the gut microbiota form a network in children. "
  + "The microbiota gut brain axis links gut microbes with sleep disturbances "
  + "during pediatric development, and melatonin is one signal in that network.");
const lightChild = P(
  "External light schedules can induce nighttime sleep disruptions in young children",
  "A homeostatic circadian light model shows external light schedules can "
  + "influence nighttime waking in young children.");
const melatoninChild = P(
  "Melatonin for sleep onset in children with insomnia: a randomised trial",
  "Children given melatonin fell asleep faster than children given placebo. "
  + "Sleep latency shortened by about thirty minutes.");
const melatoninReview = P(
  "Melatonin, sleep, and circadian rhythms: a systematic review",
  "Melatonin shortened sleep onset latency across trials and shifted circadian "
  + "timing. Total sleep time changed less.");
const melatoninAdult = P(
  "Melatonin and sleep onset in adults: a review",
  "In adults, melatonin shortened the time to fall asleep across trials.");
const shelf = [gutChild, lightChild, melatoninReview, melatoninAdult, melatoninChild];

/* Plain mismatched follow ups, each with the resolved form
 * the handler judges a thread turn against. The raw words
 * avoid the paper words on purpose. */
const FOLLOWUPS = [
  ["what about in kids",
    "melatonin supplementation sleep latency circadian rhythm pediatric children"],
  ["does it help little ones nod off",
    "melatonin sleep onset children bedtime"],
  ["how about for my daughter at bedtime",
    "melatonin children fall asleep faster"],
  ["is that sleepy hormone ok for a seven year old",
    "melatonin pediatric sleep latency"],
  ["what about young ones who cannot drop off",
    "melatonin supplementation children sleep onset"],
];

const wrap = (short) =>
  "## The short answer with the mechanism in plain words and citations\n\n"
  + short
  + "\n\n## What the papers show with the supporting detail, cited the same way\n\n"
  + "Supporting detail sits here with citations [1][2].";

const DRIFT = wrap(
  "Sleep, circadian rhythms, and the gut microbiota form an interdependent "
  + "network in children [1]. External light schedules interact with "
  + "circadian mechanisms to cause nighttime waking in young children [2].");
const TAUGHT = wrap(
  "Melatonin helps many children fall asleep faster, shortening sleep onset "
  + "by about thirty minutes in the child trial [5], and reviews find the "
  + "same direction for sleep latency [3]. Long term safety in children is "
  + "reported thinly, so that part stays open.");
const NEGATIVE = wrap(
  "Melatonin did not shorten sleep onset in children in these papers, and "
  + "bedtime resistance did not change [5][3].");
const HONEST_GAP = wrap(
  "These papers do not cover melatonin in children, so that point cannot "
  + "be checked from them. Sleep in children still follows circadian "
  + "timing in the papers here [1].");

await test("subject anchor reads the resolved follow up, not the population", () => {
  assert.equal(typeof S.populationSubjectAnchor, "function");
  for (const [, resolved] of FOLLOWUPS) {
    assert.equal(S.populationSubjectAnchor(resolved), "melatonin", resolved);
  }
  assert.equal(S.populationSubjectAnchor("does sugar make kids hyper"), "sugar");
  assert.equal(S.populationSubjectAnchor("gut bacteria and sleep in kids"), "gut");
  assert.equal(S.populationSubjectAnchor("what about in kids"), "");
});

await test("kids shelf leads subject in population, then subject, drift last", () => {
  for (const [raw, resolved] of FOLLOWUPS) {
    const out = S.orderShelfForPopulation(shelf, shelf, "child",
      { pullIn: true, queryText: raw + " " + resolved });
    assert.equal(out[0], melatoninChild, raw + " lead " + out[0].title);
    assert.equal(out[1], melatoninReview, raw + " second " + out[1].title);
    assert.ok(out.indexOf(gutChild) > out.indexOf(melatoninReview),
      raw + " gut drift still ahead of the subject review");
    assert.ok(out.indexOf(lightChild) > out.indexOf(melatoninReview),
      raw + " light drift still ahead of the subject review");
    assert.equal(out[out.length - 1], melatoninAdult,
      raw + " adult paper jumped the kids shelf");
  }
});

await test("subject pool paper pulls in over population only drift", () => {
  const driftShelf = [gutChild, lightChild,
    P("Sleep duration and school performance in children",
      "Longer sleep tracked better school performance in children."),
    P("Bedtime routines and sleep quality in pediatric patients",
      "Regular bedtime routines tracked better sleep quality in children.")];
  const out = S.orderShelfForPopulation(driftShelf,
    [...driftShelf, melatoninReview, melatoninChild], "child",
    { pullIn: true, queryText: FOLLOWUPS[0].join(" ") });
  assert.ok(out.includes(melatoninChild), "child subject paper never pulled in");
  assert.ok(out.includes(melatoninReview), "general subject paper never pulled in");
  assert.equal(out[0], melatoninChild);
  assert.equal(out.length, driftShelf.length, "shelf grew on pull in");
});

await test("no subject paper on shelf keeps the population order whole", () => {
  const driftShelf = [gutChild, lightChild];
  const out = S.orderShelfForPopulation(driftShelf, driftShelf, "child",
    { pullIn: true, queryText: FOLLOWUPS[0].join(" ") });
  assert.deepEqual(out, driftShelf);
  const general = S.orderShelfForPopulation(shelf, shelf, "none",
    { pullIn: true, queryText: "melatonin sleep" });
  assert.notEqual(general[0], melatoninChild,
    "child paper leads a general ask");
});

await test("shown and pinned seats hold subject papers over drift", () => {
  const plan = S.compactShownPlan(shelf,
    { populationKey: "child", queryText: FOLLOWUPS[0].join(" ") });
  assert.ok(plan.indices.includes(5),
    "child subject paper not shown: " + plan.indices);
  assert.ok(plan.indices.includes(3),
    "subject review not shown: " + plan.indices);
  const pinned = S.pinnedShelfIndices(shelf, FOLLOWUPS[0][0], FOLLOWUPS[0][1]);
  assert.ok(pinned.includes(5), "child subject paper not pinned: " + pinned);
  assert.ok(pinned.includes(3), "subject review not pinned: " + pinned);
  assert.ok(!pinned.includes(4), "adult paper pinned over subject: " + pinned);
  const pinnedText = S.buildPinnedSynthesisRetryMessages({
    query: FOLLOWUPS[0][0], searchQuery: FOLLOWUPS[0][1], papers: shelf,
  }).map((m) => m.content).join("\n");
  assert.ok(pinnedText.indexOf("Melatonin for sleep onset in children")
    < pinnedText.indexOf("Gut Microbiota"),
    "pinned prompt presents drift before the subject finding paper");
  assert.ok(pinnedText.indexOf("Melatonin, sleep, and circadian")
    < pinnedText.indexOf("External light"),
    "pinned prompt presents light drift before the subject review");
});

await test("drift opening dodges on every plain follow up phrasing", () => {
  assert.equal(typeof S.openingDriftVerdict, "function");
  for (const [, resolved] of FOLLOWUPS) {
    const v = S.openingDriftVerdict(DRIFT, resolved, shelf);
    assert.equal(v.anchor, "melatonin", resolved);
    assert.ok(v.supportedPapers >= 1, resolved + " support " + v.supportedPapers);
    assert.equal(v.driftFirst, true, resolved);
    assert.equal(v.dodges, true, resolved);
  }
});

await test("finding first, negative finding, and honest gap stand", () => {
  for (const [, resolved] of FOLLOWUPS) {
    assert.equal(S.openingDriftVerdict(TAUGHT, resolved, shelf).dodges, false, resolved);
    assert.equal(S.openingDriftVerdict(NEGATIVE, resolved, shelf).dodges, false, resolved);
  }
  const offShelf = [gutChild, lightChild];
  const gap = S.openingDriftVerdict(HONEST_GAP, FOLLOWUPS[0][1], offShelf);
  assert.equal(gap.supportedPapers, 0);
  assert.equal(gap.dodges, false, "honest gap over a drift shelf dodged");
  const driftOff = S.openingDriftVerdict(DRIFT, FOLLOWUPS[0][1], offShelf);
  assert.equal(driftOff.dodges, false,
    "drift over a shelf with no subject paper must stand, nothing to teach from");
});

await test("population missing from the opening sentences dodges too", () => {
  const generalFirst = wrap(
    "Melatonin shortens sleep onset latency across trials [3]. "
    + "Circadian timing shifts with evening use [3].");
  const v = S.openingDriftVerdict(generalFirst, FOLLOWUPS[0][1], shelf);
  assert.equal(v.dodges, true, "general opening never reaches children");
  const reachesKids = wrap(
    "Melatonin shortens sleep onset latency across trials [3]. "
    + "In children the trial gain was about thirty minutes [5].");
  assert.equal(S.openingDriftVerdict(reachesKids, FOLLOWUPS[0][1], shelf).dodges,
    false, "subject first and children second stands");
});

await test("race score pays for the drift opening", () => {
  const drift = S.scoreAnswerQuality(DRIFT, FOLLOWUPS[0][1], { papers: shelf });
  const taught = S.scoreAnswerQuality(TAUGHT, FOLLOWUPS[0][1], { papers: shelf });
  assert.ok(taught > drift, `taught ${taught} drift ${drift}`);
});

await test("prompt line orders subject population finding first, no dash", () => {
  for (const [raw, resolved] of FOLLOWUPS) {
    const line = S.populationPromptLine(
      { key: "child", label: "children", source: "current" }, raw, resolved);
    assert.match(line, /first sentence/i, raw);
    assert.match(line, /melatonin/i, raw);
    assert.match(line, /children/i, raw);
    assert.match(line, /background|adjacent/i, raw);
    assert.ok(!/[-‐-―]/.test(line), "prompt line carries a dash: " + line);
  }
});

await test("retry line names the drift and orders the finding first, no dash", () => {
  assert.equal(typeof S.openingDriftRetryLine, "function");
  const line = S.openingDriftRetryLine(
    S.openingDriftVerdict(DRIFT, FOLLOWUPS[0][1], shelf));
  assert.match(line, /adjacent|drift/i);
  assert.match(line, /first sentence/i);
  assert.match(line, /melatonin/i);
  assert.match(line, /children/i);
  assert.ok(!/[-‐-―]/.test(line), "retry line carries a dash: " + line);
});

await test("handler retry, acceptance, and diagnostics read the drift verdict", () => {
  assert.match(src, /openingDriftVerdict\(answer, judgingQuery, evidencePapers\)/);
  assert.match(src, /openingDriftVerdict\(retryProcessed, judgingQuery, evidencePapers\)/);
  assert.match(src, /openingDriftRetryLine\(/);
  const diag = S.buildRescueDiagnostics({
    query: FOLLOWUPS[0][0], searchQuery: FOLLOWUPS[0][1],
    dodgeDiag: { applies: false, facetPapers: 0, taughtFacets: 0,
      admissionFirst: false, paperFramed: 0, paperFraming: false,
      admissionTail: false, framingDrift: false, dodges: true,
      retryFired: true, admissionOpening: false, supportedPapers: 2,
      openingDrift: true },
  });
  assert.equal(diag.dodge.openingDrift, true);
});

await test("suite is registered exactly once before the ui render suite", () => {
  const name = '"kids-opening-dec30-laneC.mjs"';
  assert.equal(runSrc.split(name).length - 1, 1, "registration count");
  assert.ok(runSrc.indexOf(name) < runSrc.indexOf('"ui-render.cjs"'),
    "suite registered after ui render");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

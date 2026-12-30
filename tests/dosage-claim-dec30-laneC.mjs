/**
 * Lane C, answers wave ten, Dec 30 2026. Base 6895f85.
 * Live dosage follow up written, cited 2, claims 0, amounts
 * 2 mg, 5 mg, 10 mg, no general adult range. Cited papers
 * were a tuberous sclerosis complex dosage trial and a
 * prolonged release insomnia study in older adults. The
 * checker trace read gemini excluded, mistral parked,
 * workers parked, openrouter parked. Synthesis wave two
 * had fired mistral open-mistral-nemo, the exact checker
 * leg, met HTTP 429, and parked it before the claim check.
 * Kids follow up, where synthesis never fired that leg,
 * landed claims 2 through the mistral checker.
 * Plain mismatched follow ups, several per shape, plus guards.
 * Run: node tests/dosage-claim-dec30-laneC.mjs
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
  title, abstract, year: 2024, citations: 40, relevance: 85, score: 85, ...extra,
});

/* Live cited shape one: a named rare condition dosage trial
 * printing 5 mg and 10 mg. The condition stood in no drift
 * list, so the amounts read as general dose evidence. */
const tuberous = P(
  "Effect of Melatonin Dosage on Sleep Disorder in Tuberous Sclerosis Complex",
  "Children with tuberous sclerosis complex and sleep disorder received oral "
  + "melatonin 5 mg and 10 mg in a randomised crossover trial. No dose "
  + "dependent difference stood between the two amounts.");
/* Live cited shape two: prolonged release 2 mg in older
 * adults with primary insomnia. Real adult evidence, one
 * formulation, one age band, no general range. */
const prolongedOlder = P(
  "Prolonged-release melatonin for insomnia: an open-label long-term study of efficacy, safety, and withdrawal",
  "Adults aged 55 years and older with primary insomnia took prolonged "
  + "release melatonin 2 mg nightly. Safety and withdrawal were followed "
  + "over the long term.");
/* The paper the answer needed: a general adult range with
 * amounts and safety in the abstract. */
const generalAdult = P(
  "Melatonin dose range and safety in healthy adults with sleep onset problems",
  "In healthy adults, trials studied melatonin doses from 0.5 mg to 5 mg "
  + "taken before bed. Higher amounts did not reliably add benefit, and "
  + "morning grogginess and headache were the common adverse effects.");
const sleepDisordersReview = P(
  "Melatonin dosage for sleep disorders: a systematic review",
  "Across sleep disorders in adults, studied melatonin doses ran from "
  + "1 mg to 6 mg in the evening, with safety reporting for headache "
  + "and next day sleepiness.");
const syndromeTrial = P(
  "Melatonin dose in patients with Smith Magenis syndrome",
  "Patients with the syndrome received melatonin 3 mg to 6 mg at night "
  + "and sleep improved.");
const filler = (n) => P(
  `Melatonin and sleep quality in adults, review ${n}`,
  "In adults, melatonin improved sleep quality and sleep onset latency "
  + "across trials. Safety reporting was sparse. ".repeat(4));
const ASK = "how much should someone take then melatonin dosage adults milligram dose range safety";

await test("plain follow up phrasings read as a dose ask", () => {
  for (const q of [
    "how much should someone take then",
    "how much is normal",
    "how much is a normal amount",
    "whats a normal amount to take",
    "what is a typical amount",
    "how much should i be taking",
    "is 5 mg too much",
    "is 10 milligrams a lot",
    "how many should i take",
    "what amount do grown ups take",
  ]) {
    assert.ok(S.doseSafetyLineFor(q, ""), `dose shape: ${q}`);
    const form = S.doseSearchForm(q, "melatonin fall asleep faster", "none");
    assert.match(form, /adults/, `adult form: ${q}`);
    assert.match(form, /milligram/, `milligram form: ${q}`);
    assert.match(form, /dose range/, `range form: ${q}`);
  }
});

await test("plain non dose phrasings stay out", () => {
  for (const q of [
    "how much sleep do i need",
    "how much does it cost",
    "how much faster do people fall asleep",
    "is it safe for kids",
  ]) {
    assert.equal(S.doseSafetyLineFor(q, ""), "", `not a dose ask: ${q}`);
  }
});

await test("a named condition dosage trial is drift on a general ask", () => {
  assert.equal(S.doseBearingPaper(tuberous, ASK), false,
    "tuberous sclerosis amounts are not the general answer");
  assert.equal(S.doseBearingPaper(syndromeTrial, ASK), false,
    "syndrome amounts are not the general answer");
  assert.ok(S.dosePaperScore(tuberous, ASK) < S.dosePaperScore(generalAdult, ASK),
    "general adult range outscores the condition trial");
});

await test("naming the condition keeps its trial", () => {
  assert.equal(S.doseBearingPaper(tuberous,
    "melatonin dosage tuberous sclerosis complex"), true,
    "the named condition trial is the paper asked for");
});

await test("sleep disorder wording alone is not condition drift", () => {
  assert.equal(S.doseBearingPaper(sleepDisordersReview, ASK), true,
    "a sleep disorders review is general dose evidence");
  assert.equal(S.doseBearingPaper(generalAdult, ASK), true);
  assert.equal(S.doseBearingPaper(P(
    "Melatonin dose in patients with chronic insomnia",
    "Patients with chronic insomnia received melatonin 2 mg to 4 mg "
    + "nightly and safety was followed."), ASK), true,
    "chronic insomnia patients are the general indication");
  assert.equal(S.doseBearingPaper(prolongedOlder, ASK), true,
    "older adult insomnia evidence still bears a dose");
});

await test("general adult range leads the dose shelf", () => {
  const shelf = [tuberous, prolongedOlder, filler(1), filler(2)];
  const ordered = S.orderShelfForPopulation(shelf, [generalAdult], "none",
    { dose: true, queryText: ASK, pullIn: true });
  assert.ok(ordered.includes(generalAdult),
    "the general adult range paper pulls in over drift");
  assert.equal(ordered[0], generalAdult, "and leads the shelf");
  assert.ok(ordered.indexOf(tuberous) > ordered.indexOf(prolongedOlder),
    "condition drift sits behind adult evidence");
});

await test("healthy adult range evidence outscores one formulation one age band", () => {
  assert.ok(S.dosePaperScore(generalAdult, ASK)
    > S.dosePaperScore(prolongedOlder, ASK),
    "general adult range wording earns its seat");
});

await test("checker leg is held out of follow up synthesis races", () => {
  assert.equal(typeof S.checkerLegHeldForClaimCheck, "function");
  assert.equal(S.checkerLegHeldForClaimCheck("mistral:open-mistral-nemo",
    { factCheckOn: true, isFollowupMode: true }), true,
    "the mistral checker leg is reserved on a follow up");
  assert.equal(S.checkerLegHeldForClaimCheck("mistral:open-mistral-nemo",
    { factCheckOn: true, isFollowupMode: false }), false,
    "a fresh ask keeps its full roster");
  assert.equal(S.checkerLegHeldForClaimCheck("mistral:open-mistral-nemo",
    { factCheckOn: false, isFollowupMode: true }), false,
    "no claim check, no reserve");
  assert.equal(S.checkerLegHeldForClaimCheck("mistral:mistral-small-latest",
    { factCheckOn: true, isFollowupMode: true }), false,
    "the synthesis mistral leg still races");
  assert.equal(S.checkerLegHeldForClaimCheck("gemini:gemini-3.5-flash-lite",
    { factCheckOn: true, isFollowupMode: true }), false,
    "the wave two winner shape still races");
});

await test("retry roster drops the held checker leg, keeps the rest", () => {
  const held = S.plannedRetryLabels({
    providerIds: ["gemini", "mistral", "nvidia", "pollinations"],
    cfBound: true, freshLegs: true, holdCheckerLeg: true,
  });
  assert.ok(!held.includes("mistral:open-mistral-nemo"),
    "nemo held for the claim check");
  assert.ok(held.includes("mistral:mistral-small-latest"),
    "mistral synthesis seat stands");
  assert.ok(held.includes("gemini:gemini-3.5-flash-lite"),
    "fresh gemini seat stands");
  const open = S.plannedRetryLabels({
    providerIds: ["gemini", "mistral"], freshLegs: true,
  });
  assert.ok(open.includes("mistral:open-mistral-nemo"),
    "no hold asked, roster unchanged");
});

await test("wave two and retry races wire the hold, rescue keeps the leg", () => {
  assert.match(src, /compatLegDescriptors\(2, "w2"[\s\S]{0,400}holdCheckerLeg/,
    "wave two descriptors carry the hold");
  assert.match(src, /plannedRetryLabels\(\{[\s\S]{0,300}holdCheckerLeg/,
    "retry roster carries the hold");
  assert.match(src, /compatLegDescriptors\(5, "w2", rescueMsgs/,
    "the no draft rescue still seats every leg");
});

await test("cache bumped for the wave", () => {
  assert.ok(src.includes('const CACHE_SCHEMA_VERSION = "v73"'),
    "cache v73");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

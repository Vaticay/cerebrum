/**
 * Lane D, answers wave five, Dec 30 2026. Base fd07bc9.
 * Live specimens: dosage written cited 2 but led with a
 * multiple sclerosis 3 mg trial and a children audit, no
 * general adult dose. Legs partial, smartphone fatigue
 * sensing cited beside the Pi framework. Toast single
 * source, brewer yeast browning cited, Maillard rescue
 * brought nothing and facet papers read zero.
 * Plain mismatched phrasings, several per shape, plus guards.
 * Run: node tests/dosage-legs-toast-dec30-laneD.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const T = await import(join(root, "functions/lib/threadContext.js"));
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

const MEL = [
  { role: "user", content: "does melatonin help people fall asleep faster" },
  { role: "assistant", content: "Melatonin can shorten the time to fall asleep a little [1]." },
];
const MEL_KIDS = [
  ...MEL,
  { role: "user", content: "what about in kids" },
  { role: "assistant", content: "In children the sleep onset gain is about half an hour [1]." },
];

/* Live shelf shapes, titles verbatim from the wave four probe. */
const msPaper = P(
  "12-week melatonin supplementation improved dynamic postural stability and walking performance in persons living with multiple sclerosis: A randomized controlled trial.",
  "Persons living with multiple sclerosis took 3 mg melatonin nightly for 12 weeks. Walking performance and dynamic postural stability improved.");
const childAudit = P(
  "Quality of melatonin use in children and adolescents: findings from a UK clinical audit.",
  "A clinical audit of melatonin prescribing for children and adolescents up to 18 years examined doses prescribed and monitoring.");
const adultRange = P(
  "Melatonin dosage and safety for insomnia in adults: a systematic review",
  "In adults with insomnia, trials studied melatonin doses from 0.5 mg to 5 mg taken before bed. Higher doses did not reliably add benefit and morning grogginess and headache were the common adverse effects.");
const adultGuideline = P(
  "Clinical practice guideline for melatonin use in adult sleep onset insomnia",
  "The guideline reviews randomized trials in adults. Studied doses were commonly 1 mg to 3 mg in the evening, with safety data on next day sleepiness.");
const generalSleep = P(
  "Effect of Melatonin on the Sleep Quality: A Systematic Review",
  "Melatonin improved sleep quality and sleep onset latency across randomized trials of insomnia.");
const childDose = P(
  "Melatonin dose and sleep onset in children with chronic insomnia",
  "Children aged 6 to 12 received 1 mg to 3 mg melatonin or placebo. Sleep onset was earlier on melatonin and adverse effects were mild.");

await test("general dose shelf leads adult dose range, disease and child audit last", () => {
  const shelf = [msPaper, childAudit, generalSleep, adultRange, adultGuideline];
  for (const ask of [
    "how much should someone take then",
    "so what amount do people actually use",
    "how many milligrams is normal then",
    "what dose were they giving in those studies",
  ]) {
    const out = S.orderShelfForPopulation(shelf, shelf, "none",
      { pullIn: true, dose: true, queryText: ask + " melatonin fall asleep dosage" });
    assert.ok([adultRange, adultGuideline].includes(out[0]),
      ask + " leads adult range, got " + out[0].title);
    assert.ok([adultRange, adultGuideline].includes(out[1]),
      ask + " second adult range, got " + out[1].title);
    assert.equal(out[out.length - 1], childAudit, ask + " child audit last");
    assert.ok(out.indexOf(msPaper) >= 3, ask + " disease trial does not lead");
  }
});

await test("dose pull in displaces disease and audit papers for adult range pool papers", () => {
  const shelf = [msPaper, childAudit, generalSleep];
  const pool = [...shelf, adultRange, adultGuideline];
  const out = S.orderShelfForPopulation(shelf, pool, "none",
    { pullIn: true, dose: true, queryText: "how much melatonin should someone take dosage" });
  assert.equal(out.length, 3);
  assert.ok(out.includes(adultRange) && out.includes(adultGuideline),
    "adult range papers pulled in: " + out.map((p) => p.title).join(" | "));
  assert.ok(!out.includes(childAudit), "child audit yields its slot");
});

await test("kids dose shelf leads child dose range, adult range yields", () => {
  const shelf = [adultRange, msPaper, generalSleep];
  const pool = [...shelf, childDose];
  const out = S.orderShelfForPopulation(shelf, pool, "child",
    { pullIn: true, dose: true, queryText: "how much melatonin for kids dosage children" });
  assert.equal(out[0], childDose, "child dose paper leads: " + out.map((p) => p.title).join(" | "));
});

await test("disease named in the ask keeps its trial eligible to lead", () => {
  const out = S.orderShelfForPopulation([adultRange, msPaper], [adultRange, msPaper], "none",
    { pullIn: true, dose: true, queryText: "how much melatonin for multiple sclerosis dosage" });
  assert.ok(S.dosePaperScore(msPaper, "multiple sclerosis dosage")
    > S.dosePaperScore(msPaper, "melatonin dosage"),
    "named condition is not demoted as drift");
  assert.ok(out.includes(msPaper));
});

await test("non dose general shelf order is unchanged by dose scoring", () => {
  const shelf = [generalSleep, msPaper, childAudit];
  const out = S.orderShelfForPopulation(shelf, shelf, "none", { pullIn: true });
  assert.equal(out[0], generalSleep);
  assert.equal(out[out.length - 1], childAudit);
});

await test("thread population carriage: kids carry, adult override, general reset", () => {
  for (const ask of ["how much should someone take then", "so what amount is normal",
    "how many milligrams then", "and the dose for them"]) {
    const tc = T.resolveThreadContext(ask, MEL_KIDS);
    assert.equal(tc.population?.key, "child", ask + " " + JSON.stringify(tc.population));
    assert.match(tc.searchQuery, /children/i, ask + " " + tc.searchQuery);
    assert.match(tc.searchQuery, /dose range|safety/i, ask + " dose angle " + tc.searchQuery);
  }
  const adult = T.resolveThreadContext("and how much for a grown adult", MEL_KIDS);
  assert.equal(adult.population?.key, "adult");
  for (const ask of ["ok back to regular people, how much", "in general how much then",
    "what about everyone else, what amount"]) {
    const tc = T.resolveThreadContext(ask, MEL_KIDS);
    assert.equal(tc.population?.key, "none", ask + " resets " + JSON.stringify(tc.population));
    assert.match(tc.searchQuery, /adults/i, ask + " general adult retrieval " + tc.searchQuery);
  }
  const general = T.resolveThreadContext("how much should someone take then", MEL);
  assert.equal(general.population?.key, "none");
  assert.match(general.searchQuery, /adults/i, "general dose retrieval names adults " + general.searchQuery);
  assert.match(general.searchQuery, /dose range|safety/i, general.searchQuery);
  assert.match(general.searchQuery, /melatonin/i, general.searchQuery);
});

await test("dose safety line demands range, population, safety, no directive", () => {
  for (const ask of ["how much should someone take then", "what amount do adults use",
    "how many milligrams is normal"]) {
    const line = S.doseSafetyLineFor(ask, "melatonin dosage adults");
    assert.match(line, /range/i, ask);
    assert.match(line, /disease|condition/i, ask + " disease trial is not the general answer");
    assert.match(line, /safety|adverse|side effect/i, ask);
    assert.match(line, /do not tell/i, ask);
    const pop = S.populationPromptLine({ key: "none", source: "none" }, ask, "melatonin dosage");
    assert.match(pop, /adult/i, ask);
    assert.match(pop, /disease|condition|audit/i, ask + " drift named");
    assert.match(pop, /cannot check|do not cover/i, ask);
  }
});

const legsAsks = [
  "why do my legs shake after a hard workout",
  "why are my legs wobbly after leg day",
  "how come my muscles tremble after exercise",
  "why do my quads shake after squats",
];
const phonePaper = P("MyoMonitor: Evaluating muscle fatigue with commodity smartphones.",
  "Surface acoustic signals from a smartphone sonar detect muscle fatigue and tremor related changes in tissue stiffness during exercise.");
const piPaper = P("Delaying task failure in high-intensity exercise: a Pi-afferent-effort framework for targeted sports nutrition.",
  "Inorganic phosphate impairs crossbridge function, calcium sensitivity, and excitation contraction coupling. Group III and IV afferents signal metabolic stress and raise effort.");
const motorPaper = P("Motor unit discharge and force steadiness during fatiguing contractions",
  "As muscle fatigue develops, motor unit firing rates fall, larger motor units are recruited, and discharge becomes more synchronized. Force fluctuations grow and physiological tremor is amplified.");

await test("legs mechanism: motor unit paper seats, smartphone sensing is off class", () => {
  for (const ask of legsAsks) {
    assert.equal(S.bridgeMechanismTopic(ask), "legs shake workout", ask);
    assert.equal(S.bridgeMechanismIsMechanismPaper(motorPaper, ask), true, ask + " motor unit");
    assert.equal(S.bridgeMechanismIsMechanismPaper(piPaper, ask), true, ask + " Pi framework");
    assert.equal(S.bridgeMechanismIsMechanismPaper(phonePaper, ask), false, ask + " smartphone off class");
    const steps = S.bridgeMechanismSteps(ask) || "";
    assert.match(steps, /motor unit/i, ask + " steps name motor units");
    assert.match(steps, /tremor|shake/i, ask + " steps land on shaking");
  }
  const plan = S.thinShelfRescuePlan({ query: legsAsks[0], citableCount: 4, mechanismPapers: 1 });
  assert.equal(plan.fire, true);
  assert.match(plan.query, /motor unit/i, "rescue speaks motor unit words " + plan.query);
  assert.match(plan.query, /tremor|force steadiness/i, plan.query);
});

const toastAsks = [
  "why does bread turn brown in the toaster",
  "how come toast goes brown when it heats up",
  "why does my bread get brown and crispy toasted",
  "what makes toast brown instead of just hot bread",
];
const yeastPaper = P("Impact of new ingredients obtained from brewer's spent yeast on bread characteristics.",
  "Beta glucan rich and protein extracts from brewer spent yeast favoured browning of bread crust in fortified loaves.");
const inulinPaper = P("Effect of Freezing Wheat Dough Enriched with Calcium Salts with/without Inulin on Bread Quality.",
  "Inulin contributed to depreciation of bread quality during frozen dough storage.");
const maillardPaper = P("Maillard browning in bread crust: amino acids, reducing sugars and melanoidin formation",
  "As the crust surface dries and heats past the boiling point of water, amino groups react with reducing sugars in nonenzymatic Maillard browning. Brown melanoidin pigments form and crust colour deepens with time and temperature.");

await test("toast mechanism: Maillard paper seats, ingredient and storage papers off class", () => {
  for (const ask of toastAsks) {
    assert.equal(S.bridgeMechanismTopic(ask), "toast brown", ask);
    assert.equal(S.bridgeMechanismIsMechanismPaper(maillardPaper, ask), true, ask + " Maillard");
    assert.equal(S.bridgeMechanismIsMechanismPaper(yeastPaper, ask), false, ask + " yeast ingredient off class");
    assert.equal(S.bridgeMechanismIsMechanismPaper(inulinPaper, ask), false, ask + " storage off class");
    const steps = S.bridgeMechanismSteps(ask) || "";
    assert.match(steps, /melanoidin/i, ask);
    assert.match(steps, /amino/i, ask);
    assert.match(steps, /caramel/i, ask + " caramelization placed, not led with");
  }
  const plan = S.thinShelfRescuePlan({ query: toastAsks[0], citableCount: 2, mechanismPapers: 0 });
  assert.equal(plan.fire, true);
  assert.match(plan.query, /maillard/i, plan.query);
  assert.ok(plan.query.split(/\s+/).length <= 6,
    "rescue query stays short enough for engines to answer, got " + plan.query);
});

await test("handler wires dose shelf scoring and cache moves", () => {
  assert.match(src, /orderShelfForPopulation\(evidencePapers, papers,[\s\S]{0,300}dose:/);
  assert.match(src, /orderShelfForPopulation\(evidencePapers, citedPool,[\s\S]{0,300}dose:/);
  assert.ok(src.includes('const CACHE_SCHEMA_VERSION = "v69"'), "cache v69");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

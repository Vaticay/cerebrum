/**
 * Lane D, answers wave seven, Dec 30 2026. Base de6be98.
 * Live residuals: kids follow up extractive cited 8 claims
 * 15 with the thread read, dosage written cited 3 with only
 * a 6 mg multiple sclerosis amount and no general adult
 * range, legs and soda citable 0, sky extractive.
 * Plain mismatched phrasings, several per topic, plus
 * guards. Run: node tests/kids-dosage-shelf-dec30-laneD.mjs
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
  title, abstract, year: 2024, citations: 40, relevance: 88, score: 88, ...extra,
});

const MEL = [
  { role: "user", content: "does melatonin help people fall asleep faster" },
  { role: "assistant",
    content: "Melatonin can shorten the time to fall asleep a little [1]. ".repeat(20),
    sources: Array.from({ length: 6 }, (_, i) => ({
      title: "Melatonin and sleep onset in adults, systematic review " + i })) },
];

await test("kids population reads plain family and age phrasings", () => {
  for (const ask of ["what about in kids", "is it safe for my daughter",
    "what about for my son", "how about a seven year old",
    "what about my 8 year old", "is it ok for little ones"]) {
    const tc = T.resolveThreadContext(ask, MEL);
    assert.ok(tc.dependent, ask + " not dependent: " + tc.reason);
    assert.equal(tc.population.key, "child", ask + " population " + tc.population.key);
    assert.ok(/children|kids/.test(tc.searchQuery),
      ask + " search form names children: " + tc.searchQuery);
  }
  for (const [ask, key] of [["what about grandma", "older"],
    ["what about my grandpa", "older"],
    ["safe while breastfeeding", "pregnant"],
    ["what about a 15 year old", "teen"],
    ["what about a 70 year old", "older"]]) {
    const tc = T.resolveThreadContext(ask, MEL);
    assert.ok(tc.dependent, ask + " not dependent: " + tc.reason);
    assert.equal(tc.population.key, key, ask + " population " + tc.population.key);
  }
});

await test("follow up prompt carries the thread once, inside the clamp", () => {
  const tc = T.resolveThreadContext("what about in kids", MEL);
  const block = T.threadPromptBlock(tc, "what about in kids");
  assert.ok(!/Standalone form/.test(block),
    "thread block repeats the standalone form beside the same lines");
  assert.ok(block.length < 1900, "thread block chars " + block.length);
  assert.equal(typeof S.compactHistoryBlock, "function", "compactHistoryBlock missing");
  const dependent = S.compactHistoryBlock(block + "\n\n", MEL, true);
  assert.ok(!/Recent conversation/.test(dependent),
    "dependent turn duplicates the recent conversation beside the thread block");
  const fresh = S.compactHistoryBlock("", MEL, false);
  assert.ok(/Recent conversation/.test(fresh),
    "non dependent turn lost its recent conversation");
  assert.match(src, /compactHistoryBlock\(threadBlock, historyTurns, threadContext\.dependent\)/,
    "handler does not build compact history through the helper");
  assert.match(src, /budget: threadContext\.dependent \? 3000/,
    "handler does not shrink the shown budget on a dependent turn");
});

const adultReview = P("Melatonin for insomnia in adults: a systematic review",
  "In adults with insomnia, melatonin shortened the time to fall asleep a little. "
  + "Safety reporting covered headache and next day sleepiness, and adverse effects were mild.");
const generalReview = P("Melatonin and sleep onset: a review of the evidence",
  "Melatonin shortened sleep onset latency across trials. "
  + "Safety reporting covered headache and morning grogginess.");
const generalReview2 = P("Melatonin timing and sleep onset latency, evidence summary",
  "Evening melatonin shifted sleep onset earlier in the trials reviewed. "
  + "Adverse effects were mostly headache and sleepiness.");
const generalRange = P("Melatonin dose and safety for sleep onset problems",
  "Trials in people with sleep onset problems studied melatonin doses from 0.5 mg to 5 mg "
  + "taken before bed. Higher doses did not reliably add benefit, and morning grogginess "
  + "and headache were the common adverse effects.");
const msTrial = P("Melatonin supplementation improved walking performance in persons living with multiple sclerosis",
  "Persons living with multiple sclerosis took 6 mg melatonin nightly for 12 weeks. "
  + "Walking performance improved.");
const migraineTrial = P("Melatonin for migraine prevention: a randomized trial",
  "Patients with migraine took 3 mg melatonin nightly. Headache days fell "
  + "and adverse effects were mild.");
const olderRange = P("Melatonin dose and safety in older adults with insomnia",
  "Older adults received melatonin doses from 0.5 mg to 5 mg before bed. "
  + "Morning grogginess and headache were the common adverse effects.");
const childAudit = P("Quality of melatonin use in children and adolescents: findings from a UK clinical audit",
  "A clinical audit of melatonin prescribing for children and adolescents examined doses "
  + "prescribed, commonly 2 mg to 6 mg, and monitoring.");
const childPaper = (n) => P("Melatonin and sleep onset in children, trial " + n,
  "Children aged 6 to 12 fell asleep earlier on melatonin than placebo. "
  + "Adverse effects were mild and sleep onset gain was about half an hour.");
const longAdult = (n) => P("Melatonin and sleep onset in adults, review " + n,
  "In adults, melatonin shortened sleep onset latency across the trials reviewed here. "
  + "Safety reporting covered headache, morning grogginess and next day sleepiness. ".repeat(16));

await test("shown plan budget shrinks abstracts before it shrinks sources", () => {
  const shelf = [longAdult(1), longAdult(2), longAdult(3), longAdult(4), longAdult(5)];
  const plan = S.compactShownPlan(shelf, { budget: 3000 });
  assert.ok(plan.shownCount >= 3, "shown count " + plan.shownCount);
  assert.ok(plan.abstractCap <= 900, "abstract cap " + plan.abstractCap);
  const cost = plan.indices.reduce((sum, idx) =>
    sum + Math.min(shelf[idx - 1].abstract.length, plan.abstractCap)
    + shelf[idx - 1].title.length + 120, 0);
  assert.ok(cost <= 3300, "shown cost " + cost + " busts the follow up budget");
  const plain = S.compactShownPlan(shelf);
  assert.equal(plain.abstractCap, 1400, "default shown plan changed");
});

await test("kids shown and pinned seats hold child papers", () => {
  const shelf = [adultReview, longAdult(6), generalReview, generalReview2,
    childPaper(1), childPaper(2)];
  const plan = S.compactShownPlan(shelf, { populationKey: "child" });
  const shownChild = plan.indices.filter((idx) => idx >= 5).length;
  assert.ok(shownChild >= 2,
    "kids shown set holds " + shownChild + " child papers: " + plan.indices);
  const pinned = S.pinnedShelfIndices(shelf, "what about in kids",
    "what about in kids melatonin fall asleep faster children");
  assert.ok(pinned.filter((idx) => idx >= 5).length >= 2,
    "kids pin holds no child papers: " + pinned);
  const plain = S.compactShownPlan(shelf);
  assert.deepEqual(plain.indices, [1, 2, 3, 4], "no population shown plan changed");
});

await test("condition trial amounts are drift on a general dose ask", () => {
  for (const ask of ["how much melatonin dosage adults",
    "what amount do people use at night melatonin dosage",
    "how many milligrams is normal melatonin dosage"]) {
    assert.ok(!S.doseBearingPaper(migraineTrial, ask),
      ask + " migraine amount read as the general dose");
    assert.ok(S.doseBearingPaper(generalRange, ask), ask + " general range lost");
  }
  assert.ok(S.doseBearingPaper(migraineTrial,
    "how much melatonin for migraine dosage"),
    "named migraine ask lost its trial");
  const shelf = [adultReview, generalReview, migraineTrial, childAudit];
  const out = S.orderShelfForPopulation(shelf, shelf, "none",
    { pullIn: true, dose: true, queryText: "how much melatonin dosage adults" });
  assert.notEqual(out[0], migraineTrial, "migraine trial leads the general dose shelf");
});

await test("older adult range seats ahead of drift amounts, behind general", () => {
  const shelf = [adultReview, generalReview, msTrial, childAudit];
  const out = S.orderShelfForPopulation(shelf, [...shelf, olderRange], "none",
    { pullIn: true, dose: true,
      queryText: "how much melatonin dosage adults milligram dose range safety" });
  assert.ok(out.includes(olderRange), "older range never pulled in");
  assert.ok(out.indexOf(olderRange) < out.indexOf(msTrial),
    "older range behind the multiple sclerosis amount: "
    + out.map((p) => p.title.slice(0, 40)).join(" | "));
  assert.ok(out.indexOf(adultReview) < out.indexOf(olderRange),
    "older range jumped the general adult review");
  const shownShelf = [adultReview, generalReview, generalReview2, longAdult(7), olderRange];
  const plan = S.compactShownPlan(shownShelf,
    { dose: true, queryText: "how much melatonin dosage adults", populationKey: "none" });
  assert.ok(plan.indices.includes(5),
    "older range not shown when no general range stands: " + plan.indices);
});

await test("drift amounts yield shown and pinned seats to general papers", () => {
  const shelf = [adultReview, generalReview, msTrial, childAudit,
    generalReview2, longAdult(8)];
  const plan = S.compactShownPlan(shelf,
    { dose: true, queryText: "how much melatonin dosage adults", populationKey: "none" });
  assert.ok(!plan.indices.includes(3) && !plan.indices.includes(4),
    "drift amounts keep shown seats: " + plan.indices);
  assert.ok(plan.indices.includes(5), "general paper not seated: " + plan.indices);
  const pinned = S.pinnedShelfIndices(shelf, "how much should someone take then",
    "how much melatonin dosage adults milligram dose range safety");
  assert.ok(!pinned.includes(3) && !pinned.includes(4),
    "drift amounts keep pinned seats: " + pinned);
  const thin = S.compactShownPlan([adultReview, msTrial],
    { dose: true, queryText: "how much melatonin dosage adults", populationKey: "none" });
  assert.deepEqual(thin.indices, [1, 2], "thin shelf lost its only papers");
});

const sodaPapers = [
  P("Carbon dioxide bubble nucleation in carbonated beverages",
    "Carbonated drinks hold dissolved carbon dioxide under pressure in the sealed bottle. "
    + "Opening the bottle drops the pressure, carbon dioxide solubility falls, the liquid "
    + "becomes supersaturated, and bubbles nucleate and rise as the gas escapes in the fizz."),
  P("Bubble formation and growth in carbonated soft drinks",
    "In a carbonated drink, dissolved gas stays in solution while pressure holds. "
    + "A pressure release makes the liquid supersaturated, bubbles form at nucleation "
    + "sites, grow, and rise, and the drink loses its fizz."),
  P("Degassing kinetics of sparkling beverages after opening",
    "After opening, dissolved carbon dioxide leaves the beverage. Solubility falls "
    + "as pressure drops, bubble nucleation speeds the loss, and the drink goes flat."),
];
const legsPapers = [
  P("Motor unit discharge and physiological tremor during muscle fatigue",
    "Fatiguing contractions raise inorganic phosphate and other metabolites. Motor unit "
    + "discharge becomes more synchronized, larger motor units are recruited, force "
    + "steadiness falls, and physiological tremor is amplified into visible shaking."),
  P("Neuromuscular fatigue and force fluctuations after fatiguing exercise",
    "After fatiguing exercise, excitation contraction coupling weakens and calcium "
    + "handling slows. Firing rates change, force fluctuations grow, and tremor in "
    + "the fatigued muscle increases during recovery."),
  P("Enhanced physiological tremor after fatiguing contractions",
    "Muscle fatigue enhanced physiological tremor in the exercised limb. Metabolite "
    + "accumulation and motor unit recruitment changes tracked the tremor amplitude."),
];
const skyPapers = [
  P("Why the sky is blue: Rayleigh scattering of sunlight by air molecules",
    "Sunlight entering air is scattered by air molecules. Rayleigh scattering acts far "
    + "more strongly on short blue wavelengths than on red, scattered blue light reaches "
    + "the eye from every direction, and the daytime sky is blue."),
  P("Molecular scattering and the colour of the sky",
    "The colour of the sky follows from molecular scattering of sunlight. Short "
    + "wavelengths scatter with the inverse fourth power of wavelength, so blue light "
    + "dominates the scattered light an observer sees."),
  P("Rayleigh scattering cross sections for air",
    "Rayleigh scattering cross sections were measured for air. The scattering rises "
    + "steeply toward short blue wavelengths."),
];

await test("bridge topics read mismatched soda legs sky phrasings, citable", () => {
  const cases = [
    ["soda fizz", sodaPapers, ["why does soda fizz when you open the bottle",
      "why does pop bubble up when you crack it open",
      "what makes a soda go fizzy when the cap comes off",
      "why do fizzy drinks bubble when you open them"]],
    ["legs shake workout", legsPapers, ["why do my legs shake after a workout",
      "why are my thighs trembling after squats",
      "why do my muscles quiver after lifting heavy",
      "why do my legs feel shaky after the gym"]],
    ["sky blue", skyPapers, ["why is the sky blue",
      "how come the sky looks blue in the daytime",
      "what makes the sky blue on a clear day",
      "why do we see blue when we look up at the sky"]],
  ];
  for (const [topic, papers, asks] of cases) {
    for (const ask of asks) {
      assert.equal(S.bridgeMechanismTopic(ask), topic, ask + " topic");
      const survivors = S.programmaticValidationPasses(ask, papers, null);
      assert.ok(survivors.length >= 2, ask + " passes kept " + survivors.length);
      const ctx = S.conceptGateContext(papers, ask, null);
      const citable = papers.filter((p, i) => S.paperIsCitable(p, i + 1, ctx));
      assert.ok(citable.length >= 2, ask + " citable " + citable.length);
      const mech = papers.filter((p) => S.bridgeMechanismIsMechanismPaper(p, ask));
      assert.ok(mech.length >= 2, ask + " mechanism papers " + mech.length);
      const thin = S.thinShelfRescuePlan({ query: ask, citableCount: 0, mechanismPapers: 0 });
      assert.ok(thin.fire && thin.query, ask + " thin rescue stands down");
    }
  }
  const sodaThin = S.thinShelfRescuePlan({
    query: "why does soda fizz when you open the bottle",
    citableCount: 0, mechanismPapers: 0 });
  assert.match(sodaThin.query, /carbon dioxide/, "soda rescue query: " + sodaThin.query);
  assert.match(sodaThin.query, /nucleation|solubility/, "soda rescue query: " + sodaThin.query);
});

await test("guards: neighbouring questions keep their own reading", () => {
  assert.equal(S.bridgeMechanismTopic("is soda bad for my teeth"), null);
  assert.equal(S.bridgeMechanismTopic("why does bubble gum pop"), null);
  assert.equal(S.bridgeMechanismTopic("why is the ocean blue"), null);
  assert.equal(S.bridgeMechanismTopic("why does the sky turn orange at sunset"), null);
  const fresh = T.resolveThreadContext("how much melatonin should an adult take", []);
  assert.equal(fresh.population.key, "adult");
  const doseLine = S.doseSafetyLineFor("how much should someone take then",
    "melatonin dosage adults milligram dose range safety");
  assert.match(doseLine, /never invent a dose/i);
  assert.ok(!/[-‐-―]/.test(doseLine), "dose line carries a dash");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

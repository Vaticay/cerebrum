/**
 * Lane C, answers wave six, Dec 30 2026. Base ad01f2d.
 * Live residual: dosage follow up written, cited one adult
 * insomnia review, no milligram range, honest admission but
 * no general adult dose number. The review led on adult
 * population tier alone while carrying no amount, retrieval
 * never said milligram, and the shown plan could leave the
 * dose bearing paper unseen. Plain mismatched phrasings,
 * several per shape, plus guards.
 * Run: node tests/dosage-range-dec30-laneC.mjs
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

/* Live shape: adult insomnia review, safety words, no amount
 * anywhere in the abstract. */
const insomniaReview = P(
  "Melatonin for insomnia in adults: a systematic review",
  "In adults with insomnia, melatonin shortened the time to fall asleep a little. "
  + "Safety reporting covered headache and next day sleepiness, and adverse effects were mild.");
const generalRange = P(
  "Melatonin dose and safety for sleep onset problems",
  "Trials in people with sleep onset problems studied melatonin doses from 0.5 mg to 5 mg "
  + "taken before bed. Higher doses did not reliably add benefit, and morning grogginess "
  + "and headache were the common adverse effects.");
const spelledRange = P(
  "How much melatonin was used in sleep trials",
  "Studied amounts ran from one milligram to five milligrams in the evening, "
  + "with safety checks for morning sleepiness.");
const msTrial = P(
  "12-week melatonin supplementation improved walking performance in persons living with multiple sclerosis: A randomized controlled trial.",
  "Persons living with multiple sclerosis took 3 mg melatonin nightly for 12 weeks. Walking performance improved.");
const childAudit = P(
  "Quality of melatonin use in children and adolescents: findings from a UK clinical audit.",
  "A clinical audit of melatonin prescribing for children and adolescents examined doses "
  + "prescribed, commonly 2 mg to 6 mg, and monitoring.");
const childDose = P(
  "Melatonin dose and sleep onset in children with chronic insomnia",
  "Children aged 6 to 12 received 1 mg to 3 mg melatonin or placebo. "
  + "Sleep onset was earlier on melatonin and adverse effects were mild.");
const filler = (n) => P(
  `Melatonin and sleep quality in adults, review ${n}`,
  "In adults, melatonin improved sleep quality and sleep onset latency across trials. "
  + "Safety reporting was sparse. ".repeat(6));

const MEL = [
  { role: "user", content: "does melatonin help people fall asleep faster" },
  { role: "assistant", content: "Melatonin can shorten the time to fall asleep a little [1]." },
];
const MEL_KIDS = [
  ...MEL,
  { role: "user", content: "what about in kids" },
  { role: "assistant", content: "In children the sleep onset gain is about half an hour [1]." },
];

await test("amount score reads the abstract, range over single over none", () => {
  assert.ok(S.doseAmountScore(generalRange) > S.doseAmountScore(msTrial),
    "range beats single amount");
  assert.ok(S.doseAmountScore(msTrial) > 0, "single mg amount counts");
  assert.equal(S.doseAmountScore(insomniaReview), 0, "no amount scores zero");
  assert.ok(S.doseAmountScore(spelledRange) > 0, "spelled milligrams count");
  const titleOnly = P("Melatonin 5 mg for insomnia in adults",
    "In adults, melatonin shortened sleep onset. Safety reporting covered headache.");
  assert.equal(S.doseAmountScore(titleOnly), 0,
    "title amount alone is not abstract evidence");
  assert.ok(S.dosePaperScore(generalRange, "melatonin dosage")
    > S.dosePaperScore(insomniaReview, "melatonin dosage"),
    "dose bearing paper outscores the amount free adult review");
});

await test("general dose shelf leads the dose bearing paper, not the amount free review", () => {
  const shelf = [insomniaReview, msTrial, childAudit, generalRange];
  for (const ask of [
    "how much should someone take then",
    "so what amount do people actually use",
    "how many milligrams is normal then",
    "what dose were they giving in those studies",
  ]) {
    const out = S.orderShelfForPopulation(shelf, shelf, "none",
      { pullIn: true, dose: true, queryText: ask + " melatonin fall asleep dosage" });
    assert.equal(out[0], generalRange, ask + " leads dose range, got " + out[0].title);
    assert.equal(out[out.length - 1], childAudit, ask + " children audit last");
    assert.ok(out.indexOf(msTrial) > out.indexOf(insomniaReview),
      ask + " disease trial behind the general review");
  }
});

await test("dose pull in seats a dose bearing pool paper over amount free shelf papers", () => {
  const shelf = [insomniaReview, filler(1), filler(2)];
  const pool = [...shelf, generalRange, msTrial, childAudit];
  const out = S.orderShelfForPopulation(shelf, pool, "none",
    { pullIn: true, dose: true, queryText: "how much melatonin should someone take dosage" });
  assert.equal(out.length, 3, "shelf size never grows");
  assert.equal(out[0], generalRange, "dose bearing paper pulled in and leads");
  assert.ok(!out.includes(msTrial) && !out.includes(childAudit),
    "disease trial and children audit are not the pull in");
});

await test("kids dose shelf still leads child dose paper over adult range", () => {
  const shelf = [generalRange, insomniaReview, filler(3)];
  const pool = [...shelf, childDose];
  const out = S.orderShelfForPopulation(shelf, pool, "child",
    { pullIn: true, dose: true, queryText: "how much melatonin for kids dosage children" });
  assert.equal(out[0], childDose, "child dose paper leads: " + out.map((p) => p.title).join(" | "));
});

await test("shown plan must include the dose bearing paper on a dose ask", () => {
  const shelf = [insomniaReview, filler(1), filler(2), filler(3), generalRange, msTrial];
  const plan = S.compactShownPlan(shelf,
    { dose: true, queryText: "how much melatonin dosage adults", populationKey: "none" });
  assert.ok(plan.indices.includes(5),
    "dose bearing paper shown: " + JSON.stringify(plan.indices));
  assert.ok(plan.shownCount <= 4, "shown count stays inside the compact budget shape");
  assert.ok(plan.indices.includes(1), "leading review still shown for mechanism and safety");
  const plain = S.compactShownPlan(shelf);
  assert.ok(!plain.indices.includes(5), "non dose shown plan unchanged");
  const already = S.compactShownPlan([generalRange, insomniaReview, filler(1), filler(2), filler(3)],
    { dose: true, queryText: "melatonin dosage", populationKey: "none" });
  assert.deepEqual(already.indices, [1, 2, 3, 4], "dose paper already shown, plan unchanged");
});

await test("shown plan dose seat respects the asked population", () => {
  const shelf = [filler(1), filler(2), filler(3), filler(4), generalRange, childDose];
  const kids = S.compactShownPlan(shelf,
    { dose: true, queryText: "how much melatonin for kids dosage children", populationKey: "child" });
  assert.ok(kids.indices.includes(6),
    "child dose paper shown for kids: " + JSON.stringify(kids.indices));
  const general = S.compactShownPlan(
    [filler(1), filler(2), filler(3), filler(4), childAudit, msTrial],
    { dose: true, queryText: "how much melatonin dosage adults", populationKey: "none" });
  assert.ok(!general.indices.includes(5) && !general.indices.includes(6),
    "no general dose paper means no forced disease or audit seat: "
    + JSON.stringify(general.indices));
});

await test("dose amount sentence survives abstract caps in pinned prompt", () => {
  const longRange = P("Melatonin dose and safety for sleep onset problems",
    "Sleep onset latency was measured across many trials with varied designs and "
    + "populations and reporting quality. ".repeat(14)
    + "Studied doses ran from 0.5 mg to 5 mg before bed, with morning grogginess "
    + "the common adverse effect.");
  assert.match(S.doseAmountExcerpt(longRange), /0\.5 mg to 5 mg/,
    "excerpt carries the amount sentence");
  assert.equal(S.doseAmountExcerpt(insomniaReview), "", "no amount, no excerpt");
  const msgs = S.buildPinnedSynthesisRetryMessages({
    query: "how much should someone take then",
    searchQuery: "how much melatonin should someone take to fall asleep dosage adults milligram dose range safety",
    papers: [insomniaReview, filler(1), filler(2), filler(3), longRange],
  });
  const text = msgs.map((m) => m.content).join("\n");
  assert.match(text, /0\.5 mg to 5 mg/, "pinned prompt shows the studied range");
  assert.match(text, /Dose safety:/, "pinned prompt carries the dose safety line");
});

await test("retrieval form says adults milligram dose range safety", () => {
  for (const ask of [
    "how much melatonin should someone take to fall asleep",
    "what amount do people use at night",
    "how many milligrams is normal",
    "what dose were they giving in those studies",
  ]) {
    const form = S.doseSearchForm(ask, ask, "none");
    for (const word of ["adults", "milligram", "dose range", "safety"]) {
      assert.ok(form.toLowerCase().includes(word), ask + " form carries " + word + ": " + form);
    }
  }
  const kids = S.doseSearchForm("how much melatonin for kids",
    "how much melatonin for kids dosage children", "child");
  assert.ok(kids.toLowerCase().includes("milligram"), "kids form says milligram: " + kids);
  assert.ok(!/\badults\b/i.test(kids), "kids form gains no adult word: " + kids);
  const again = S.doseSearchForm("how much melatonin",
    "how much melatonin dosage adults milligram dose range safety", "none");
  assert.equal(again, "how much melatonin dosage adults milligram dose range safety",
    "form is stable when the words already stand");
});

await test("follow up thread dose forms carry milligram and the population", () => {
  for (const ask of [
    "how much should someone take then",
    "so what amount is normal",
    "how many milligrams then",
    "and the dose for them",
  ]) {
    const tc = T.resolveThreadContext(ask, MEL);
    assert.equal(tc.population?.key, "none", ask + " stays general");
    for (const word of ["melatonin", "adults", "milligram", "dose range", "safety"]) {
      assert.ok(tc.searchQuery.toLowerCase().includes(word),
        ask + " searched form carries " + word + ": " + tc.searchQuery);
    }
    const kids = T.resolveThreadContext(ask, MEL_KIDS);
    assert.equal(kids.population?.key, "child", ask + " kids carry");
    assert.ok(kids.searchQuery.toLowerCase().includes("milligram"),
      ask + " kids form says milligram: " + kids.searchQuery);
    assert.ok(!/\badults\b/i.test(kids.searchQuery),
      ask + " kids form gains no adult word: " + kids.searchQuery);
  }
});

await test("prompt demands cited studied range, safety, no invented number", () => {
  for (const ask of ["how much should someone take then", "what amount do adults use",
    "how many milligrams is normal"]) {
    const line = S.doseSafetyLineFor(ask, "melatonin dosage adults milligram dose range safety");
    assert.match(line, /studied dose range/i, ask);
    assert.match(line, /every (milligram|amount|number)/i, ask + " every number cited");
    assert.match(line, /never (invent|state|give)[^.]*from memory|no amount from memory/i,
      ask + " no invented dose");
    assert.match(line, /safety|adverse/i, ask);
    assert.match(line, /do not tell/i, ask + " no personal directive");
    assert.ok(!/[-‐-―]/.test(line), ask + " dose line carries a dash: " + line);
    const pop = S.populationPromptLine({ key: "none", source: "none" }, ask, "melatonin dosage");
    assert.match(pop, /general adult/i, ask);
    assert.match(pop, /disease|condition/i, ask + " disease trial named as drift");
    assert.match(pop, /audit/i, ask + " children audit named as drift");
    assert.ok(!/[-‐-―]/.test(pop), ask + " population line carries a dash: " + pop);
  }
});

await test("guards: non dose order unchanged, named disease stays eligible", () => {
  const shelf = [insomniaReview, generalRange, childAudit];
  const out = S.orderShelfForPopulation(shelf, shelf, "none", { pullIn: true });
  assert.equal(out[0], insomniaReview, "non dose shelf keeps population order");
  assert.ok(S.doseBearingPaper(msTrial, "how much melatonin for multiple sclerosis dosage"),
    "named condition trial is dose bearing for that ask");
  assert.ok(!S.doseBearingPaper(msTrial, "how much melatonin dosage adults"),
    "unnamed disease trial is not the general dose paper");
  assert.ok(!S.doseBearingPaper(childAudit, "how much melatonin dosage adults"),
    "children audit is not the general dose paper");
  assert.ok(S.doseBearingPaper(generalRange, "how much melatonin dosage adults"),
    "general range paper is dose bearing");
  assert.ok(!S.doseBearingPaper(insomniaReview, "how much melatonin dosage adults"),
    "amount free review is not dose bearing");
});

await test("wiring: shown plan call passes dose shape, cache bumped", () => {
  assert.match(src, /compactShownPlan\(evidencePapers,\s*\{[^}]*dose:/s,
    "handler passes the dose shape into the shown plan");
  assert.ok(src.includes('const CACHE_SCHEMA_VERSION = "v73"'), "cache v71");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

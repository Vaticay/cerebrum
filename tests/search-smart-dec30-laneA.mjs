/* Lane A search smart, functionality wave Dec 30.
 * Proven defects probed on 6895f85 with plain mismatched phrasings,
 * several phrasings per topic, outside the answers10 residuals.
 * Run: node tests/search-smart-dec30-laneA.mjs
 */
import { strict as assert } from "node:assert";
import * as S from "../functions/api/search.js";

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log("  ok " + name); }
  catch (e) { failures.push(name); console.log("  FAIL " + name + "\n      " + e.message); }
}

/* 1. Small talk routing steals science questions that open with a
 * feeling or an opinion ask and then ask why or how. */
test("feeling opener plus science question is not small talk", () => {
  for (const q of [
    "im tired all the time even after sleeping all night why",
    "im anxious why does anxiety make my heart race",
    "im stressed how does stress raise blood pressure",
    "im bored why does time feel slower when bored",
    "im happy why does exercise lift mood",
    "do you like how vaccines train the immune system",
    "whats your favorite evidence that leaves change color in fall",
  ]) assert.equal(S.isConversationalQuery(q), false, q);
});
test("pure small talk stays small talk", () => {
  for (const q of [
    "im tired today", "im stressed about work", "do you like science",
    "whats your favorite animal", "how are you", "thanks", "tell me a joke",
  ]) assert.equal(S.isConversationalQuery(q), true, q);
});

/* 2. Follow up search form keeps the replaced scope and drops short
 * subject words. */
test("follow up population switch drops the old population", () => {
  const form = S.followupSearchForm("what about in kids", "does caffeine keep adults awake");
  assert.ok(/\bkids\b/.test(form), form);
  assert.ok(!/\badults\b/.test(form), form);
  assert.ok(/\bcaffeine\b/.test(form), form);
});
test("follow up season switch drops the old season", () => {
  const form = S.followupSearchForm("and in winter", "why do leaves change color in fall");
  assert.ok(!/\bfall\b/.test(form), form);
  assert.ok(/\bleaves\b/.test(form), form);
});
test("follow up keeps a short subject word from the previous question", () => {
  const form = S.followupSearchForm("why", "why does ice float");
  assert.ok(/\bice\b/.test(form), form);
  assert.ok(/\bfloat\b/.test(form), form);
  const tea = S.followupSearchForm("how much", "does tea keep you awake");
  assert.ok(/\btea\b/.test(tea), tea);
});
test("follow up with too keeps the old scope", () => {
  const form = S.followupSearchForm("does it work for dogs too", "does melatonin help people sleep");
  assert.ok(/\bpeople\b/.test(form), form);
  assert.ok(/\bdogs\b/.test(form), form);
});
test("follow up does not duplicate a multiword organism word", () => {
  const form = S.followupSearchForm("and pregnant women", "is vitamin d safe for adults");
  assert.equal((form.match(/\bvitamin\b/g) || []).length, 1, form);
  assert.ok(!/\badults\b/.test(form), form);
});

/* 3. Lemmatizer mangles plain plurals into non words or wrong senses,
 * and the cleaned form is what retrieval searches. */
test("cleaned query keeps real word forms", () => {
  const cases = [
    ["why do leaves change color", "leaf"],
    ["how many species of bees are there", "species"],
    ["why do wolves hunt in packs", "wolf"],
    ["how do flies land upside down", "fly"],
    ["what do boxes of cells show", "box"],
    ["how do lenses bend light", "lens"],
    ["why do gases expand when heated", "gas"],
    ["homo sapiens brain size", "sapiens"],
    ["how do hypotheses get tested", "hypothesis"],
    ["why do tomatoes ripen", "tomato"],
  ];
  for (const [q, want] of cases) {
    const cleaned = S.canonicalQueryForms(q).cleaned;
    assert.ok(new RegExp("\\b" + want + "\\b").test(cleaned), q + " cleaned to " + cleaned);
  }
});
test("cleaned query still strips plain plurals", () => {
  assert.ok(/\bbaby\b/.test(S.canonicalQueryForms("why do babies sleep so much").cleaned));
  assert.ok(/\bbutterfly\b/.test(S.canonicalQueryForms("how do butterflies migrate").cleaned));
  assert.ok(/\bclass\b/.test(S.canonicalQueryForms("classes of drugs").cleaned));
});

/* 4. Population constraint slots miss plain population words, and a
 * topic word read as an organism pollutes the population slot. */
test("plain population words land in the population slot", () => {
  const cases = [
    ["does running help kids under 12 sleep better", "kids"],
    ["does creatine help teenage girls build muscle", "teenage girls"],
    ["does coffee help seniors stay alert", "seniors"],
    ["does walking help toddlers sleep", "toddlers"],
    ["does exercise help older people balance", "older people"],
    ["does screen time hurt teens sleep", "teens"],
    ["is vitamin d safe for pregnant women", "pregnant women"],
  ];
  for (const [q, want] of cases) {
    const slots = S.parseQuestionConstraints(q);
    assert.ok(slots.population.includes(want), q + " gave " + JSON.stringify(slots));
  }
});
test("topic words do not pollute the population slot", () => {
  assert.ok(!S.parseQuestionConstraints("is vitamin d safe for pregnant women").population.includes("vitamin d"));
  assert.ok(!S.parseQuestionConstraints("does caffeine affect boys in puberty").population.includes("coffee"));
});

/* 5. Method questions in plain words miss the measurement intent, so
 * method papers never get their lane. */
test("plain method phrasings read as measurement", () => {
  for (const q of [
    "how can you tell how old a tree is",
    "how do scientists know how hot the sun is",
    "how do they count fish in a lake",
    "how do scientists date old bones",
    "how do you know if a mushroom is poisonous",
    "how can i tell if bread dough has risen enough",
    "how do they figure out what dinosaurs ate",
    "how do doctors tell if a bone is broken",
    "how can you tell if water has lead in it",
    "how do scientists track wolves in winter",
  ]) {
    assert.equal(S.detectMeasurementIntent(q), true, q);
    assert.equal(S.classifyQuestionType(q).type, "methods", q);
  }
});
test("mechanism questions stay mechanism, not measurement", () => {
  for (const q of [
    "why does bread rise",
    "how do bees make honey",
    "how do vaccines train the immune system",
    "why do leaves change color in fall",
    "how does a steam engine work",
  ]) assert.equal(S.detectMeasurementIntent(q), false, q);
});

/* 6. Species italics and abbreviation expansion gaps in shipped text. */
test("known species in answer text get italics", () => {
  const out = S.italicizeScientificTerms(
    "Homo sapiens and Ambystoma mexicanum differ. Escherichia coli too.", "axolotl");
  assert.ok(out.includes("_Homo sapiens_"), out);
  assert.ok(out.includes("_Ambystoma mexicanum_"), out);
  assert.ok(out.includes("_Escherichia coli_"), out);
});
test("common abbreviations expand on first use in excerpts", () => {
  const out = S.expandExcerptAbbreviations(
    "DNA damage rose and DNA repair followed. PCR confirmed it.", new Set());
  assert.ok(out.includes("deoxyribonucleic acid (DNA)"), out);
  assert.ok((out.match(/deoxyribonucleic acid/g) || []).length === 1, out);
  assert.ok(out.includes("polymerase chain reaction (PCR)"), out);
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

/**
 * Lane C, answers wave four, Dec 29 2026. Base 4f87e57.
 * Live specimens: melatonin assembled cited 8, kids assembled
 * cited 8 thread read, dosage written cited 2 drifted to a
 * pediatric population with claim tiers failed.
 * Plain mismatched phrasings, several per shape, plus guards.
 * Run: node tests/claim-tiers-dosage-dec29-laneC.mjs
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
  title, abstract, year: 2021, citations: 40, relevance: 85, score: 85, ...extra,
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
const DOSE_ASKS = [
  "how much should someone take then",
  "so what amount do people actually use",
  "how many milligrams is normal then",
  "what dose were they giving in those studies",
];

await test("population carries from the kids turn into a dose fragment", () => {
  for (const ask of DOSE_ASKS) {
    const tc = T.resolveThreadContext(ask, MEL_KIDS);
    assert.equal(tc.dependent, true, ask);
    assert.equal(tc.population?.key, "child", ask + " population " + JSON.stringify(tc.population));
    assert.equal(tc.population?.source, "thread", ask);
    assert.match(tc.searchQuery, /children|kids/i, ask + " search " + tc.searchQuery);
    assert.match(tc.searchQuery, /melatonin/i, ask + " topic kept " + tc.searchQuery);
    assert.match(tc.searchQuery, /dosage|dose|milligram/i, ask + " dose angle kept " + tc.searchQuery);
    assert.match(tc.standaloneQuestion, /children|kids/i, ask);
    const block = T.threadPromptBlock(tc, ask);
    assert.match(block, /children/i, ask + " prompt block");
    assert.match(block, /cannot check|do not cover/i, ask + " honest gap line");
    assert.match(block, /do not tell/i, ask + " no directive");
  }
});

await test("population overrides and guards", () => {
  const adult = T.resolveThreadContext("and how much for a grown adult", MEL_KIDS);
  assert.equal(adult.population?.key, "adult");
  assert.equal(adult.population?.source, "current");
  const teens = T.resolveThreadContext("what about teenagers, how much", MEL);
  assert.equal(teens.population?.key, "teen");
  const older = T.resolveThreadContext("does the amount change for older people", MEL);
  assert.equal(older.population?.key, "older");
  const none = T.populationConstraintFor("how much should someone take then", MEL);
  assert.equal(none.key, "none", "someone alone names no population");
  const freshKids = T.populationConstraintFor("does melatonin help my kid fall asleep", []);
  assert.equal(freshKids.key, "child");
  const freshAdult = T.populationConstraintFor("how much melatonin do adults usually take", []);
  assert.equal(freshAdult.key, "adult");
});

const childPaper = P("Melatonin for sleep onset insomnia in children aged 6 to 12",
  "Children aged 6 to 12 with sleep onset insomnia took melatonin or placebo. Sleep onset was 29 minutes earlier on melatonin.");
const autismChildPaper = P("Therapies on sleep in children with autism spectrum disorder",
  "Children with autism spectrum disorder received melatonin, physical activity, or behavioral therapy. Melatonin improved sleep disturbance scores.");
const adultPaper = P("Effect of melatonin on sleep quality in adults, a systematic review",
  "Adults over 18 years took oral melatonin in randomized trials. Sleep quality and sleep onset improved against placebo.");
const adultDosePaper = P("Low dose melatonin and sleep onset in healthy adults",
  "Healthy adults received 0.5 mg or 3 mg melatonin before bedtime. The lower dose shifted sleep onset with less morning grogginess.");
const generalPaper = P("Melatonin and circadian timing of sleep onset",
  "Melatonin rises with darkness and signals night to the circadian clock. Timed melatonin can shift sleep onset earlier.");

await test("paper population classes read title first", () => {
  assert.equal(S.paperPopulationClass(childPaper), "child");
  assert.equal(S.paperPopulationClass(autismChildPaper), "child");
  assert.equal(S.paperPopulationClass(adultPaper), "adult");
  assert.equal(S.paperPopulationClass(adultDosePaper), "adult");
  assert.equal(S.paperPopulationClass(generalPaper), "general");
});

await test("general and adult dose shelves lead adult and general, child last", () => {
  const shelf = [autismChildPaper, childPaper, generalPaper];
  const pool = [...shelf, adultPaper, adultDosePaper];
  for (const key of ["none", "adult"]) {
    const out = S.orderShelfForPopulation(shelf, pool, key, { pullIn: true });
    assert.equal(out.length, shelf.length, key);
    assert.ok(!out.slice(0, 2).includes(autismChildPaper), key + " child autism paper does not lead");
    assert.ok(out.includes(adultPaper) || out.includes(adultDosePaper), key + " adult paper pulled in");
    assert.ok(out.every((paper) => S.paperPopulationClass(paper) !== "child"),
      key + " child papers yield slots to adult pool papers");
  }
});

await test("kids shelf leads child papers and pulls them in over adult tail", () => {
  const shelf = [adultPaper, generalPaper, adultDosePaper];
  const pool = [...shelf, childPaper, autismChildPaper];
  const out = S.orderShelfForPopulation(shelf, pool, "child", { pullIn: true });
  assert.equal(S.paperPopulationClass(out[0]), "child");
  assert.ok(out.includes(childPaper) || out.includes(autismChildPaper));
  assert.ok(out.every((paper) => S.paperPopulationClass(paper) !== "adult"),
    "adult papers yield slots to child pool papers");
});

await test("population ordering without pull in only reorders", () => {
  const shelf = [autismChildPaper, adultPaper, generalPaper];
  const out = S.orderShelfForPopulation(shelf, [...shelf, adultDosePaper], "none", { pullIn: false });
  assert.deepEqual(new Set(out), new Set(shelf));
  assert.equal(out[0], adultPaper);
});

await test("dose prompt line names population, mechanism, cannot check", () => {
  const general = S.populationPromptLine({ key: "none", source: "none" },
    "how much should someone take then", "melatonin dosage sleep");
  assert.match(general, /no population|general/i);
  assert.match(general, /child/i);
  assert.match(general, /cannot check|do not cover/i);
  assert.match(general, /mechanism|how it works/i);
  const kids = S.populationPromptLine({ key: "child", source: "thread" },
    "how much should someone take then", "melatonin dosage children");
  assert.match(kids, /children/i);
  assert.match(kids, /adult/i);
  assert.match(kids, /cannot check|do not cover/i);
  const quiet = S.populationPromptLine({ key: "none", source: "none" },
    "why is the sky blue", "sky blue");
  assert.equal(quiet, "", "no population line on a plain mechanism ask");
});

await test("pinned prompt carries population and dose safety", () => {
  const msgs = S.buildPinnedSynthesisRetryMessages({
    query: "how much should someone take then",
    searchQuery: "how much should someone take then melatonin dosage children",
    papers: [childPaper, generalPaper],
  });
  const text = msgs.map((m) => m.content).join("\n");
  assert.match(text, /children/i);
  assert.match(text, /Dose safety/i);
  assert.match(text, /at least two/i);
});

await test("claim tiers keep a real rest window and a smaller job", () => {
  assert.equal(S.FACT_CHECK_REST_WINDOW_MS, 2500);
  assert.equal(S.factCheckRaceTierCapMs(6000, true), 3500);
  assert.equal(S.factCheckRaceTierCapMs(6000, false), S.FACT_CHECK_TIER_CAP_MS);
  assert.equal(S.FACT_CHECK_MAX_CLAIMS, 4);
  assert.match(src, /at most four entries/i);
});

await test("checker source block finds the dose sentence past the head slice", () => {
  const filler = "Sleep was measured with diaries and actigraphy over two weeks. ".repeat(16);
  const paper = P("Melatonin dose and sleep onset in adults",
    filler + "Adults who took 0.5 mg melatonin fell asleep 18 minutes earlier than placebo. Morning grogginess rose at 3 mg.");
  const block = S.buildFactCheckSourceBlock([paper], [1],
    [{ sentence: "Adults who took 0.5 mg melatonin fell asleep earlier [1].", citations: [1] }]);
  assert.match(block, /0\.5 mg melatonin fell asleep 18 minutes earlier/);
  assert.ok(block.length < 1100, "block stays bounded, got " + block.length);
  const headOnly = S.buildFactCheckSourceBlock([generalPaper], [1]);
  assert.match(headOnly, /circadian clock/);
});

await test("post checker depth rescue fires on any shape at one cited", () => {
  const plan = S.claimDepthRescuePlan({ citedCount: 1, evidenceCount: 8, pinnedAttempted: false });
  assert.equal(plan.fire, true);
  assert.equal(plan.acceptMin, 2);
  assert.equal(S.claimDepthRescuePlan({ citedCount: 2, evidenceCount: 8, pinnedAttempted: false }).fire, false);
  assert.equal(S.claimDepthRescuePlan({ citedCount: 1, evidenceCount: 1, pinnedAttempted: false }).fire, false);
  assert.equal(S.claimDepthRescuePlan({ citedCount: 1, evidenceCount: 8, pinnedAttempted: true }).fire, false);
  assert.match(src, /claimDepthRescuePlan\(\{/);
  assert.ok(!/DOSE DEPTH RESCUE[\s\S]{0,400}!isFollowupMode/.test(src),
    "depth rescue is not gated out of followup mode, where the dose turn lives");
});

await test("handler wires population into shelf, prompt, and resolver audit", () => {
  assert.match(src, /orderShelfForPopulation\(evidencePapers/);
  assert.match(src, /populationPromptLine\(/);
  assert.match(src, /populationConstraintFor\(query/);
  assert.match(src, /populationRead\.source === "thread" && !threadContext\.dependent/);
  assert.match(src, /CACHE_SCHEMA_VERSION = "v67"/);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

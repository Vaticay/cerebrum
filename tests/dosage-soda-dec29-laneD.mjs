/**
 * Lane D, Dec 29 2026. Live 96c31fe specimens:
 * melatonin then kids written cited 3, then how much should
 * someone take then resolved right to melatonin dosage for
 * sleep onset insomnia, gathered 28, shelf 24, programmatic
 * passes 24 to 0, cited 0. Soda fizz gathered 22, shelf 9,
 * passes 9 to 1, gate 1 to 0, every fallback trimmed,
 * answered 6, not searched 6, cited 0.
 *
 * Pins: a thread dependent turn is judged against the
 * resolved form it searched, whatever branch served it, for
 * several substances and dose phrasings in plain words; the
 * dose safety line rides synthesis; a zero citable shelf
 * arms the cascade yield for one rescue round in field
 * words, for everyday drink and food mechanism questions
 * generally, not one soda phrase.
 *
 * Run with: node tests/dosage-soda-dec29-laneD.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");
const { resolveThreadContext, threadPromptBlock } = await import(
  join(root, "functions/lib/threadContext.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const dosePapers = (substance, use, unit) => [
  { title: `Optimizing the time and dose of ${substance} for ${use}: a systematic review`,
    journal: "Sleep Med Rev", year: 2023, relevance: 92, score: 92,
    abstract: `Trials studied ${substance} doses from 1 ${unit} to 5 ${unit} for ${use}. Dose and timing changed the outcome, and lower doses carried fewer adverse effects. The review compares studied doses by age group.`.repeat(3) },
  { title: `${substance} dose response and safety in adults and children`,
    journal: "Clin Pharmacol", year: 2022, relevance: 88, score: 88,
    abstract: `Dose response for ${substance} in ${use} was measured across 2 ${unit} and 4 ${unit} groups. Safety monitoring covered children and adults separately, with adverse events rising at the highest studied dose.`.repeat(3) },
  { title: `Guidance on ${substance} use and dosage selection`,
    journal: "Guideline J", year: 2024, relevance: 85, score: 85,
    abstract: `Guidance on ${substance} dosage for ${use} names the doses studied in trials, the timing studied, and where evidence in children is thin.`.repeat(3) },
];

await test("dosage follow up judged on resolved form, several substances and phrasings", () => {
  assert.equal(typeof S.effectiveJudgingQuery, "function", "effectiveJudgingQuery missing");
  const cases = [
    ["does melatonin help kids fall asleep faster", "how much should someone take then",
      "melatonin dosage for sleep onset insomnia", "melatonin", "sleep onset insomnia", "mg"],
    ["does magnesium help with sleep", "what dose do people usually use",
      "magnesium dose sleep adults", "magnesium", "sleep", "mg"],
    ["does creatine help build muscle", "how many grams a day is normal",
      "creatine dose muscle grams daily", "creatine", "muscle", "g"],
    ["does vitamin d help bones", "should a kid take the same amount",
      "vitamin d dose children bones", "vitamin d", "bones", "mcg"],
  ];
  for (const [prev, q, resolved, substance, use, unit] of cases) {
    const thread = resolveThreadContext(q, [
      { role: "user", content: prev },
      { role: "assistant", content: `Papers on ${substance} and ${use}.`, sources: [] },
    ]);
    assert.ok(thread.dependent, `${q} after ${prev} not read as thread dependent`);
    const judging = S.effectiveJudgingQuery({ query: q, searchQuery: resolved, threadDependent: thread.dependent });
    assert.equal(judging, resolved, `${q} judged on the fragment, not the resolved form`);
    const papers = dosePapers(substance, use, unit);
    const survivors = S.programmaticValidationPasses(judging, papers, null);
    assert.ok(survivors.length >= 2,
      `${substance}: passes kept ${survivors.length} of ${papers.length} dose papers`);
    const ctx = S.conceptGateContext(survivors, judging, null);
    const citable = survivors.filter((p, i) => S.paperIsCitable(p, i + 1, ctx));
    assert.ok(citable.length >= 2, `${substance}: only ${citable.length} citable dose papers`);
  }
});

await test("fresh question keeps its own words as the judging form", () => {
  const q = "why does soda fizz when you open the bottle";
  assert.equal(S.effectiveJudgingQuery({ query: q, searchQuery: q, threadDependent: false }), q);
  const q2 = "how much melatonin should an adult take for sleep";
  assert.equal(S.effectiveJudgingQuery({ query: q2, searchQuery: q2, threadDependent: false }), q2);
});

await test("handler wires the judging form into passes and gate", () => {
  assert.ok(src.includes("effectiveJudgingQuery({ query, searchQuery"),
    "handler never builds the judging form");
  assert.ok(src.includes("programmaticValidationPasses(judgingQuery, papers"),
    "passes still judge the raw fragment");
  assert.ok(src.includes("conceptGateContext(papers, judgingQuery"),
    "citation gate still judges the raw fragment");
});

await test("dose safety line stays on thread and standalone dose synthesis", () => {
  assert.equal(typeof S.doseSafetyLineFor, "function", "doseSafetyLineFor missing");
  for (const q of ["how much should someone take then", "what dose do people usually use",
    "how many milligrams is normal for a kid", "how much melatonin should an adult take"]) {
    const line = S.doseSafetyLineFor(q);
    assert.ok(line && /studied/.test(line) && /do not tell/i.test(line),
      `no dose safety line for: ${q}`);
    assert.ok(!/[-‐-―]/.test(line), "dose safety line carries a dash");
  }
  assert.equal(S.doseSafetyLineFor("why does soda fizz when you open the bottle"), "");
  assert.equal(S.doseSafetyLineFor("how much does a blue whale weigh"), "");
  const thread = resolveThreadContext("how much should someone take then", [
    { role: "user", content: "does melatonin help kids fall asleep faster" },
    { role: "assistant", content: "Melatonin shortens sleep onset in children.", sources: [] },
  ]);
  assert.ok(/Dose safety/.test(threadPromptBlock(thread, "how much should someone take then")),
    "thread dose safety line gone");
  assert.ok(src.includes("doseSafetyLineFor(query"), "synthesis prompt never carries the line");
  const msgs = S.buildPinnedSynthesisRetryMessages({
    query: "how much should someone take then",
    papers: dosePapers("melatonin", "sleep onset insomnia", "mg"),
  });
  assert.ok(/do not tell/i.test(msgs.map((m) => m.content).join("\n")),
    "pinned retry lost the dose safety line");
});

const mechPapers = [
  { title: "Carbon dioxide bubble nucleation in carbonated beverages",
    journal: "J Food Sci", year: 2021, relevance: 90, score: 90,
    abstract: "Carbonated drinks hold dissolved carbon dioxide under pressure. Opening the bottle drops the pressure, carbon dioxide solubility falls, the liquid becomes supersaturated, and bubbles nucleate and rise as fizz. Gas escapes until the drink goes flat.".repeat(3) },
  { title: "Carbon dioxide diffusion and bubble growth in champagne wines",
    journal: "J Phys Chem", year: 2020, relevance: 86, score: 86,
    abstract: "Dissolved carbon dioxide escapes from champagne after opening. Pressure release lowers solubility, bubbles form on the glass, grow, and rise through the wine.".repeat(3) },
];

await test("zero citable rescue query speaks field words, everyday drink and food shapes", () => {
  assert.equal(typeof S.zeroCitableRescueQuery, "function", "zeroCitableRescueQuery missing");
  const soda = S.zeroCitableRescueQuery("why does soda fizz when you open the bottle", null);
  assert.ok(/carbon dioxide/.test(soda), `soda rescue query has no field words: ${soda}`);
  assert.ok(soda.split(/\s+/).length <= 8, `soda rescue query too long: ${soda}`);
  // Fresh phrasings with model expansion groups, the general
  // everyday shape: asker words in, field words out.
  const dyn = S.buildDynLookup([
    { term: "soda", alternates: ["carbonated beverage", "soft drink"], _liveModel: true },
    { term: "flat", alternates: ["degassing", "carbon dioxide loss"], _liveModel: true },
    { term: "bread", alternates: ["dough", "wheat flour dough"], _liveModel: true },
    { term: "rise", alternates: ["leavening", "carbon dioxide production"], _liveModel: true },
    { term: "egg", alternates: ["egg white", "albumen"], _liveModel: true },
    { term: "white", alternates: ["protein denaturation", "opaque"], _liveModel: true },
  ]);
  const flat = S.zeroCitableRescueQuery("why does soda go flat after you open it", dyn);
  assert.ok(/carbonated beverage|degassing|carbon dioxide/.test(flat),
    `flat soda rescue stayed in asker words: ${flat}`);
  const bread = S.zeroCitableRescueQuery("why does bread rise in the oven", dyn);
  assert.ok(/leavening|dough|carbon dioxide/.test(bread),
    `bread rescue stayed in asker words: ${bread}`);
  const egg = S.zeroCitableRescueQuery("why does egg white turn white in the pan", dyn);
  assert.ok(/albumen|denaturation|egg white/.test(egg),
    `egg rescue stayed in asker words: ${egg}`);
  // No bridge and no groups: plain everyday words, still a rung.
  const plain = S.zeroCitableRescueQuery("why does soup steam on a cold day", null);
  assert.ok(plain.includes("soup") && plain.includes("steam"), `plain rescue lost the words: ${plain}`);
});

await test("mechanism papers seat and cite on the soda shape once retrieved", () => {
  const q = "why does soda fizz when you open the bottle";
  const survivors = S.programmaticValidationPasses(q, mechPapers, null);
  assert.equal(survivors.length, 2, "passes dropped mechanism papers");
  const ctx = S.conceptGateContext(survivors, q, null);
  assert.ok(survivors.every((p, i) => S.paperIsCitable(p, i + 1, ctx)),
    "gate refused mechanism papers");
});

await test("zero citable rescue arms the cascade yield instead of trimming whole", () => {
  const block = src.slice(src.indexOf("PLAIN LANGUAGE SECOND RUNG"));
  const rescue = block.slice(0, block.indexOf("retrieval budget record"));
  assert.ok(/zeroCitableRescueQuery\(rawQuery/.test(rescue),
    "rescue rung does not build the field word query");
  assert.ok(/beginCascadeYield\(/.test(rescue),
    "rescue rung never arms the cascade yield on a zero citable shelf");
  assert.ok(/diag\.plainLanguageRescue = \{ query: plainQ, count:/.test(rescue)
    || /plainLanguageRescue/.test(rescue), "rescue outcome not recorded");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

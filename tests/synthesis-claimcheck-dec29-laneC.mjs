/**
 * Lane C, Dec 29 2026. Live 96c31fe probes in
 * cerebrum-answers-dec29/probes-after.
 *
 * Eyes and hiccups: a written draft cited one paper, the claim
 * check removed that only cited claim, and the run degraded to
 * assembled with no rescue after the removal. The pinned retry
 * only ran on a zero marker draft before the check, and it
 * refused a one paper shelf outright.
 * Legs: the citation retry on the compact prompt spent the
 * ledger first, then the pinned retry raced a roster trimmed
 * to budget skips. Dead legs with HTTP 404 and 402 also stayed
 * seated for retries seconds later.
 * Ears: the claim check tiers all failed and the stage record
 * shipped no tier detail, because publicStageHealth drops the
 * tiers field the stage builds. The race seats also took both
 * Gemini keys before an independent bucket.
 * Onion and sky: the answer admitted the papers do not answer
 * the question and still shipped as a written research answer.
 * Soda: the plain language second rung outcome never reaches
 * the payload, so firing or standing down is unprovable.
 *
 * Run with: node tests/synthesis-claimcheck-dec29-laneC.mjs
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
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const eyePaper = [{
  title: "Correlation between corneal sensitivity and quantity of reflex tearing",
  journal: "Vet Ophthalmol", year: 2020, relevance: 50,
  abstract: "Corneal sensitivity drives reflex tearing. Stimulation of corneal trigeminal nerve endings triggers tear production through a reflex arc, and stronger corneal stimulation produced a greater quantity of reflex tearing in the animals studied. ".repeat(4),
}];
const hiccupPapers = [
  { title: "Repeated gastric distension alters food intake in rats", journal: "Am J Physiol", year: 2019, relevance: 43,
    abstract: "Gastric distension activates vagal afferent signals from the stomach. Repeated distension changed food intake and neuroendocrine profiles, showing the stomach wall stretch signal reaches central circuits. ".repeat(4) },
  { title: "Intragastric volume and gastroesophageal reflux mechanisms", journal: "Gut", year: 2018, relevance: 27,
    abstract: "Intragastric volume raises pressure in the stomach and alters reflux mechanisms. Gastric distension by volume triggered transient relaxations through vagal pathways. ".repeat(4) },
];

await test("eyes shape: one paper shelf can pin, one bound citation ships scoped", () => {
  const plan = S.planPinnedSynthesisRetry({ evidenceCount: 1, msLeftMs: 12000, factCheckOn: true });
  assert.equal(plan.fire, true, "one paper shelf stands down: " + JSON.stringify(plan));
  const draft = "## The short answer\n\nWind stimulates corneal trigeminal nerve endings, and that reflex arc triggers tear production, so the eyes water [1].";
  assert.equal(S.pinnedRetryAcceptable(draft, eyePaper, [1]), true,
    "single bound pinned citation refused on a one paper shelf");
  const msgs = S.buildPinnedSynthesisRetryMessages({
    query: "why do my eyes water when wind blows in my face", papers: eyePaper });
  const all = msgs.map((m) => m.content).join("\n");
  assert.ok(!/at least (two|2)/i.test(all),
    "pinned prompt demands two papers from a one paper shelf");
});

await test("control: two paper shelf still needs two pinned citations", () => {
  const one = "## The short answer\n\nGastric distension activates vagal afferent signals from the stomach [1].";
  assert.equal(S.pinnedRetryAcceptable(one, hiccupPapers, [1, 2]), false,
    "one citation accepted while a second pinned paper stood on the shelf");
  const two = one + " Intragastric volume raises stomach pressure and triggers vagal pathways [2].";
  assert.equal(S.pinnedRetryAcceptable(two, hiccupPapers, [1, 2]), true,
    "two bound pinned citations refused");
});

await test("legs shape: HTTP 404 and 402 legs leave the retry roster", () => {
  const labels = ["nvidia:meta/llama-3.3-70b-instruct", "pollinations:openai-fast", "groq:openai/gpt-oss-120b"];
  const attempts = [
    { model: labels[0], ok: false, error: labels[0] + ": HTTP 404 provider returned error" },
    { model: labels[1], ok: false, error: labels[1] + ": HTTP 402 free limit reached" },
  ];
  assert.deepEqual(S.excludeDeadRetryLabels(labels, attempts), ["groq:openai/gpt-oss-120b"]);
});

await test("handler wiring: pinned retry runs before the citation retry on an uncited draft", () => {
  const block = src.indexOf("CITATION QUALITY CHECK");
  const pinnedFirst = src.indexOf("pinnedFirst", block);
  const citationSite = src.indexOf("runCitationRetry()", block);
  assert.ok(pinnedFirst > block, "no pinned first attempt in the citation block");
  assert.ok(pinnedFirst < citationSite,
    "compact prompt citation retry still spends the ledger before the pinned prompt");
});

await test("handler wiring: thin cited draft and final cited floor both get the pinned rescue", () => {
  assert.ok(src.includes("thinCitedPinnedRescue"),
    "a draft citing one paper never gets the pinned rescue before the claim check");
  const floor = src.indexOf("FINAL CITED FLOOR");
  const rescue = src.indexOf("finalFloorPinnedRescue", floor);
  const degrade = src.indexOf("degradeAnswerToExtractiveOrNoEvidence(", floor);
  assert.ok(rescue > floor && rescue < degrade,
    "claim check removal still degrades with no rescue attempt first");
});

await test("ears shape: claim check race seats span buckets before second keys", () => {
  assert.equal(typeof S.factCheckRacePlan, "function", "race plan helper missing");
  const eligible = ["gemini", "gemini2", "mistral", "openrouter", "workers-ai"];
  assert.deepEqual(S.factCheckRacePlan(eligible, 3), ["gemini", "mistral"],
    "tight ledger seats both Gemini keys and leaves mistral to a spent stage");
  assert.deepEqual(S.factCheckRacePlan(eligible, 9), ["gemini", "mistral", "openrouter"],
    "roomy ledger race does not span three buckets");
});

await test("ears shape: fact check tier detail and second rung outcome ship in stage health", () => {
  const shipped = S.publicStageHealth([
    { name: "retrieval", ok: true, ms: 10, plainLanguageRescue: { query: "soda fizz open bottle", skipped: "no subrequest room" } },
    { name: "fact-check", ok: null, ms: 4765, skipReason: "tiers-failed", tiers: "gemini timeout; mistral http-429" },
  ]);
  assert.equal(shipped[1].tiers, "gemini timeout; mistral http-429",
    "tier detail built by the stage is dropped at serialization");
  assert.deepEqual(shipped[0].plainLanguageRescue,
    { query: "soda fizz open bottle", skipped: "no subrequest room" },
    "second rung outcome is dropped at serialization");
  assert.ok(src.includes("plainLanguageRescue = gResult._diag.plainLanguageRescue")
    || src.includes("plainLanguageRescue: gResult._diag.plainLanguageRescue"),
    "retrieval stage never carries the second rung outcome");
});

await test("onion and sky shape: admission answers do not count as written", () => {
  assert.equal(typeof S.admissionAnswerVerdict, "function", "admission verdict missing");
  const onion = "## What the research shows\n\nThe first paper isolates a cryptochrome gene and does not mention onion chemistry or tear production [1]. The second paper does not provide physiological data on why onions cause tearing [2]. Thus, the retrieved literature contains no findings related to the chemical basis of onion induced crying.";
  assert.equal(S.admissionAnswerVerdict(onion, "why do onions make you cry when you cut them").admits, true,
    "onion admission reads as a written answer");
  const sky = "## The short answer\n\nOne retrieved study is the only source cited for this answer, and no second retrieved source addresses this question.\n\nI could not find a paper in the retrieved set that explains why the sky is blue during the day.\n\n## What the research shows\n\nNone of them investigate the optical physics of daylight. The Beijing blue day analysis defines a blue day by clear sky and visibility [1].";
  assert.equal(S.admissionAnswerVerdict(sky, "why is the sky blue").admits, true,
    "sky admission reads as a written answer");
  assert.ok(src.includes("admissionAnswerFallback"),
    "admission verdict is not wired to the ship gate");
});

await test("control: mechanism taught after a scope line still counts written", () => {
  const popcorn = "## The short answer\n\nOne retrieved study is the only source cited for this answer, and no second retrieved source addresses this question.\n\nI could not find one in the papers retrieved here. That is not proof that none exists.\n\n## What the research shows\n\nWhen a kernel is heated, moisture becomes steam confined by the pericarp. Pressure rises until the pericarp ruptures and the starch expands [1].";
  assert.equal(S.admissionAnswerVerdict(popcorn, "why does popcorn pop").admits, false,
    "popcorn mechanism answer flipped by its scope line");
  const melatonin = "## The short answer\n\nThe papers retrieved here do not provide evidence that melatonin shortens sleep onset latency in children [1][2].";
  assert.equal(S.admissionAnswerVerdict(melatonin, "does melatonin help kids fall asleep").admits, false,
    "negative finding on a non mechanism question flipped as admission");
});

console.log(`\nsynthesis-claimcheck-dec29-laneC: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Lane 3, second next wave Dec 22 2026. q07 stitch synthesis
 * shipped extractive cited 3 with on point ETAP papers in hand:
 * stageHealth synthesis legs 7, failed pollinations 413,
 * mistral 429, gemini timeout 3000, Workers AI timeout 3000,
 * parked 2, one uncited draft the only success, citationDiag
 * draftHadMarkers false, retrySite1 fired failed, msLeftAtFlip
 * 5373.
 *
 * Root shape pinned here: an uncited draft closed races as if
 * it were a winner (first success starts the grace, uncited
 * finishers count toward maxFinishers, and the citation retry
 * accepted its race winner only after the race had already
 * closed on an uncited draft), and the citation retry roster
 * reraced the legs that had just failed instantly while
 * omitting the nvidia bucket and every fresh wave 2 model.
 *
 * Run with: node tests/citation-retry-next2-dec22.mjs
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
const delay = (ms, v) => new Promise((r) => setTimeout(() => r(v), ms));

const etapPapers = [
  { title: "Epidemiology of exercise related transient abdominal pain at the Sydney City to Surf community run", abstract: "Exercise related transient abdominal pain was reported by runners. The nutritional content of the pre event meal did not influence the experience of ETAP. The most commonly reported sites of the pain were the right and left lumbar regions of the abdomen." },
  { title: "Characteristics and etiology of exercise related transient abdominal pain", abstract: "A questionnaire was administered to 965 regular sporting participants. Exercise related transient abdominal pain is commonly referred to as stitch." },
  { title: "Exercise related transient abdominal pain (ETAP)", abstract: "It is especially prevalent in activities that involve repetitive torso movement with the torso in an extended position, such as running and horse riding." },
];
const uncited = {
  model: "fast-uncited",
  answer: "## The short answer\n\nA stitch is a sharp pain under the ribs when you run after eating. Blood flow shifts to digestion and the diaphragm gets irritated, so waiting after a big meal usually helps. Slowing down and breathing out on the opposite foot can ease it.",
};
const cited = {
  model: "slow-cited",
  answer: "## The short answer\n\nThe pain is exercise related transient abdominal pain, commonly called stitch [2][3]. It is especially prevalent in activities with repetitive torso movement in an extended position, such as running [3]. The nutritional content of the pre event meal did not influence the experience of ETAP in runners [1].",
};
const q = "Why do I get a sharp stitch in my side if I run right after eating a big meal?";

await test("q07 shape: uncited fast draft does not close the wave before a cited leg lands", async () => {
  const winner = await S.raceBest(
    [delay(10, uncited), delay(300, cited)],
    q, 50, 3, { papers: etapPapers }
  );
  assert.equal(winner.model, "slow-cited", "uncited draft closed the race on the short grace");
});

await test("three uncited finishers do not trip maxFinishers ahead of a cited leg", async () => {
  const winner = await S.raceBest(
    [
      delay(10, { ...uncited, model: "u1" }),
      delay(20, { ...uncited, model: "u2" }),
      delay(30, { ...uncited, model: "u3" }),
      delay(250, cited),
    ],
    q, 5000, 3, { papers: etapPapers }
  );
  assert.equal(winner.model, "slow-cited", "uncited finishers closed the race at maxFinishers");
});

await test("citation retry race: uncited finisher never closes a requireCitations race", async () => {
  const winner = await S.raceBest(
    [delay(10, uncited), delay(400, cited)],
    q, 50, 3, { papers: etapPapers, requireCitations: true }
  );
  assert.equal(winner.model, "slow-cited", "retry race closed on the uncited draft it exists to replace");
});

await test("control: every leg uncited still returns the best uncited draft as fallback", async () => {
  const winner = await S.raceBest(
    [delay(10, uncited), delay(20, { ...uncited, model: "u2", answer: uncited.answer + " Rest helps too." })],
    q, 50, 3, { papers: etapPapers, requireCitations: true }
  );
  assert.ok(winner && !/\[\d+\]/.test(winner.answer), "all uncited race must still hand back a draft");
});

await test("control: no evidence mode keeps the plain grace semantics", async () => {
  const winner = await S.raceBest([delay(10, uncited), delay(300, cited)], q, 50, 3, {});
  assert.equal(winner.model, "fast-uncited", "non evidence race changed its grace behaviour");
});

await test("retry roster includes the nvidia bucket and fresh wave 2 seats for the citation retry", () => {
  assert.equal(typeof S.plannedRetryLabels, "function", "plannedRetryLabels is not exported");
  const labels = S.plannedRetryLabels({
    providerIds: ["groq", "gemini", "mistral", "nvidia", "pollinations"],
    token: true, cfBound: true, freshLegs: true,
  });
  assert.ok(labels.includes("nvidia:meta/llama-3.3-70b-instruct"), "nvidia wave 1 seat missing: " + labels.join(","));
  assert.ok(labels.includes("nvidia:qwen/qwen2.5-7b-instruct"), "nvidia fresh seat missing");
  assert.ok(!labels.some((l) => l.startsWith("groq:")), "groq seat present, Groq closed: " + labels.join(","));
  assert.ok(labels.includes("gemini:gemini-3.5-flash-lite"), "gemini fresh seat missing");
  assert.ok(labels.includes("mistral:open-mistral-nemo"), "mistral fresh seat missing");
  assert.equal(new Set(labels).size, labels.length, "duplicate retry labels");
});

await test("q07 dead legs: instant 413 and 429 legs leave the retry roster, timeouts stay", () => {
  assert.equal(typeof S.excludeDeadRetryLabels, "function", "excludeDeadRetryLabels is not exported");
  const labels = S.plannedRetryLabels({
    providerIds: ["groq", "gemini", "mistral", "nvidia", "pollinations"],
    token: true, cfBound: true, freshLegs: true,
  });
  const attempts = [
    { wave: 1, model: "pollinations:openai-fast", ok: false, ms: 177, error: "pollinations:openai-fast: HTTP 413 . payload too large" },
    { wave: 1, model: "mistral:mistral-small-latest", ok: false, ms: 184, error: "mistral:mistral-small-latest: HTTP 429 . rate limit exceeded" },
    { wave: 1, model: "gemini:gemini-3.8-flash", ok: false, ms: 3000, error: "gemini:gemini-3.8-flash: timed out" },
    { wave: 1, model: "@cf/openai/gpt-oss-20b", ok: false, ms: 3000, error: "@cf/openai/gpt-oss-20b: timed out" },
    { wave: 1, model: "groq:openai/gpt-oss-120b", ok: false, ms: 0, parked: true, error: "parked (daily rate limit cap)" },
  ];
  const kept = S.excludeDeadRetryLabels(labels, attempts);
  assert.ok(!kept.includes("pollinations:openai-fast"), "413 leg reraced on the same sized prompt");
  assert.ok(!kept.includes("mistral:mistral-small-latest"), "429 leg reraced seconds later");
  assert.ok(kept.includes("mistral:open-mistral-nemo"), "fresh mistral seat dropped with the dead one");
  assert.ok(kept.includes("gemini:gemini-3.8-flash"), "timeout leg dropped though a longer close can land it");
  assert.ok(kept.includes("nvidia:meta/llama-3.3-70b-instruct"), "live bucket seat missing after dead leg trim");
});

await test("citation retry prompt tells the model to drop unsupported claims instead of writing them uncited", () => {
  const msgs = S.buildCitationRetryMessages([
    { role: "system", content: "sys" },
    { role: "user", content: "Sources and question" },
  ]);
  const tail = msgs[msgs.length - 1].content;
  assert.match(tail, /drop/i, "retry prompt never says to drop unsupported claims");
  assert.match(tail, /\[1\]/, "retry prompt lost the marker instruction");
});

await test("handler wiring: citation retry races fresh legs under requireCitations, retry race reads the attempt trail", () => {
  assert.ok(src.includes("plannedRetryRace(retryMsgs2, maxTokens, 12000, \"citation\", [], closeMs, { requireCitations: true, freshLegs: true, reserveRepairSeat: true })"),
    "citation retry does not race fresh legs under requireCitations");
  assert.ok(src.includes("excludeDeadRetryLabels(roster, aiAttempts)"),
    "plannedRetryRace does not trim dead legs from this request's trail");
  assert.ok(src.includes("plannedRetryLabels({"),
    "plannedRetryRace does not build its roster from the shared builder");
});

console.log(`\ncitation-retry-next2-dec22: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

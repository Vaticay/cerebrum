/**
 * Lane D, answers wave nine, Dec 30 2026. Live 9cfa964.
 * Specimen: melatonin dose followup, how much should someone
 * take then. Resolver read the thread right and searched
 * melatonin dosage effectiveness sleep latency adults dose
 * range safety milligram. Shelf cited four, claims seven, no
 * general adult amount paper among them. Synthesis raced
 * three pinned legs only, gemini daily cap, mistral rate
 * limit, pollinations free limit, two legs budget skipped,
 * then shipped assembled. Waves one to three and the rescue
 * never fired inside their windows, and the delayed rescue
 * and final sweep planners read numeric waves only, so the
 * pinned failures were invisible to both and no fresh bucket
 * ever got a turn. An earlier draw wrote the answer with
 * milligram amounts, so the failure is variance, not shape.
 * Plain mismatched phrasings, several per shape, plus guards.
 * Run: node tests/dosage-written-dec30-laneD.mjs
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
const T0 = 1700000000000;

/* The live attempt trail, labels and classes verbatim in shape.
 * Two planner stamps stand for the legs the cap never seated. */
const pinnedTrail = () => ([
  { wave: 1, ok: false, summary: "synthesis-deadline: wave 1 not fired" },
  { wave: "pinned", model: "gemini:gemini-3.8-flash", ok: false, ms: 105,
    error: "gemini:gemini-3.8-flash: HTTP 429 . quota [daily quota cap] [rate limit]" },
  { wave: "pinned", model: "mistral:mistral-small-latest", ok: false, ms: 297,
    error: "mistral:mistral-small-latest: HTTP 429 . Rate limit exceeded" },
  { wave: "pinned", model: "pollinations:openai-fast", ok: false, ms: 588,
    error: "pollinations:openai-fast: HTTP 402 . FREE_LIMIT" },
  { wave: "pinned", model: "@cf/openai/gpt-oss-20b", ok: false, ms: 0,
    budgetSkipped: true, plannedSkip: true, error: "subrequest budget exhausted" },
  { wave: "pinned", model: "nvidia:meta/llama-3.3-70b-instruct", ok: false, ms: 0,
    budgetSkipped: true, plannedSkip: true, error: "subrequest budget exhausted" },
]);
const roster = [
  "gemini:gemini-3.8-flash", "@cf/openai/gpt-oss-20b",
  "mistral:mistral-small-latest", "nvidia:meta/llama-3.3-70b-instruct",
  "pollinations:openai-fast", "mistral:open-mistral-nemo",
  "@cf/openai/gpt-oss-120b", S.OR_LAST_MODEL,
];

await test("pinned rate limits earn a delayed or sweep turn on fresh buckets", () => {
  S.resetLegHealth();
  /* Park the legs that limited, the way raceEntry recorded them. */
  S.recordLegOutcome("gemini:gemini-3.8-flash", false,
    "gemini:gemini-3.8-flash: HTTP 429 . quota [daily quota cap]", T0);
  S.recordLegOutcome("mistral:mistral-small-latest", false,
    "mistral:mistral-small-latest: HTTP 429 . Rate limit exceeded", T0);
  S.recordLegOutcome("pollinations:openai-fast", false,
    "pollinations:openai-fast: HTTP 402 . FREE_LIMIT", T0);
  const delayed = S.planDelayedRescue(pinnedTrail(), {
    rosterLabels: roster, preferredLabel: "gemini:gemini-3.8-flash",
    nowMs: T0 + 1000, requestDeadlineMs: T0 + 25000, wavesNeverFired: false,
  });
  const sweep = S.planFinalSweep(pinnedTrail(), {
    rosterLabels: roster, preferredLabel: "gemini:gemini-3.8-flash",
    nowMs: T0 + 1000, requestDeadlineMs: T0 + 25000, wavesNeverFired: false,
  });
  assert.notEqual(delayed.reason, "no leg failures recorded",
    "delayed planner cannot see pinned failures");
  assert.notEqual(sweep.reason, "no leg failures recorded",
    "sweep planner cannot see pinned failures");
  const plan = delayed.action === "wait" ? delayed : sweep;
  assert.ok(plan.action === "wait" || plan.action === "fire",
    "no later rung fires after the pinned race limited: "
    + JSON.stringify({ delayed, sweep }));
  for (const dead of ["gemini:gemini-3.8-flash", "pollinations:openai-fast"]) {
    assert.ok(!plan.chosen.includes(dead), dead + " reseats after its cap");
  }
  assert.ok(plan.chosen.some((l) => l.startsWith("@cf/")
    || l.startsWith("nvidia:") || l === "mistral:open-mistral-nemo"
    || l.endsWith(":free")),
    "chosen legs hold no fresh bucket: " + plan.chosen.join(", "));
  assert.ok(!plan.chosen.some((l) => l.startsWith("groq")),
    "closed Groq route seats");
  const orAt = plan.chosen.findIndex((l) => l.endsWith(":free"));
  if (orAt >= 0) {
    assert.equal(orAt, plan.chosen.length - 1,
      "OpenRouter is not the last leg: " + plan.chosen.join(", "));
  }
  S.resetLegHealth();
});

await test("planner stamps never disqualify the fresh legs they skipped", () => {
  S.resetLegHealth();
  const sweep = S.planFinalSweep(pinnedTrail(), {
    rosterLabels: roster, preferredLabel: null,
    nowMs: T0, requestDeadlineMs: T0 + 25000, wavesNeverFired: false,
  });
  assert.equal(sweep.action, "fire", JSON.stringify(sweep));
  assert.ok(sweep.chosen.includes("@cf/openai/gpt-oss-20b")
    || sweep.chosen.includes("nvidia:meta/llama-3.3-70b-instruct"),
    "budget skipped fresh legs stay out of the sweep: "
    + sweep.chosen.join(", "));
  S.resetLegHealth();
});

await test("guards: no failures still skips, daily caps alone still skip delayed", () => {
  S.resetLegHealth();
  const none = S.planDelayedRescue([], {
    rosterLabels: roster, nowMs: T0, requestDeadlineMs: T0 + 25000,
  });
  assert.equal(none.action, "skip");
  assert.equal(none.reason, "no leg failures recorded");
  const dailyOnly = [{
    wave: "pinned", model: "gemini:gemini-3.8-flash", ok: false, ms: 90,
    error: "gemini:gemini-3.8-flash: HTTP 429 . quota [daily quota cap]",
  }];
  const delayed = S.planDelayedRescue(dailyOnly, {
    rosterLabels: roster, nowMs: T0, requestDeadlineMs: T0 + 25000,
  });
  assert.equal(delayed.action, "skip", JSON.stringify(delayed));
  assert.equal(delayed.reason, "daily caps only");
  S.resetLegHealth();
});

const MEL = [
  { role: "user", content: "does melatonin help people fall asleep faster" },
  { role: "assistant", content: "Melatonin can shorten the time to fall asleep a little [1]." },
];
const doseAsks = [
  "how much should someone take then",
  "so what amount do people actually use",
  "how many milligrams is normal then",
  "and what do grown ups usually take",
];

await test("dose form drops the prior efficacy angle, keeps dose range safety", () => {
  for (const ask of doseAsks) {
    const form = S.doseSearchForm(ask,
      "melatonin dosage effectiveness sleep latency adults dose range safety",
      "none");
    assert.ok(!/\beffectiveness\b/i.test(form),
      ask + " still searches effectiveness: " + form);
    assert.ok(!/\blatency\b/i.test(form),
      ask + " still searches latency: " + form);
    for (const word of ["melatonin", "dosage", "sleep", "adults",
      "milligram", "dose range", "safety"]) {
      assert.ok(form.toLowerCase().includes(word),
        ask + " form lost " + word + ": " + form);
    }
  }
  /* Words the person named stand. A latency ask keeps latency. */
  const named = S.doseSearchForm(
    "how much melatonin for sleep latency",
    "melatonin dosage sleep latency adults", "none");
  assert.match(named, /latency/i, "named latency dropped: " + named);
  /* Non dose forms stand whole. */
  const plain = S.doseSearchForm("why is the sky blue",
    "sky blue effectiveness latency", "none");
  assert.equal(plain, "sky blue effectiveness latency");
});

await test("thread read: dose fragment resolves to melatonin, general adult", () => {
  for (const ask of doseAsks) {
    const tc = T.resolveThreadContext(ask, MEL);
    assert.equal(tc.dependent, true, ask + " not dependent");
    assert.match(tc.searchQuery, /melatonin/i, ask + " " + tc.searchQuery);
    assert.ok(["none", "adult"].includes(tc.population?.key),
      ask + " population " + tc.population?.key);
    const form = S.doseSearchForm(ask, tc.searchQuery, tc.population?.key);
    assert.match(form, /adults/i, ask + " general adult form: " + form);
    assert.match(form, /milligram/i, ask + " milligram form: " + form);
  }
});

const adultRange = P(
  "Melatonin dosage and safety for insomnia in adults: a systematic review",
  "In adults with insomnia, trials studied melatonin doses from 0.5 mg to 5 mg taken before bed. Higher doses did not reliably add benefit and morning grogginess and headache were the common adverse effects. Melatonin signals darkness and stabilizes circadian rhythm timing.");
const adultGuideline = P(
  "Clinical practice guideline for melatonin use in adult sleep onset insomnia",
  "The guideline reviews randomized trials in adults. Studied doses were commonly 1 mg to 3 mg in the evening, with safety data on next day sleepiness.");
const agedAudit = P(
  "Prevalence of Benzodiazepine, Z-Drug and Melatonin Use in Australian Residential Aged Care Facilities: A Systematic Review and Meta-Analysis.",
  "Benzodiazepine prevalence was 35% across 24 studies of aged care residents. Melatonin use was recorded in residential aged care facilities.");
const childPaper = P(
  "Interventions for Disrupted Sleep Patterns and Insomnia in Pediatric and Adolescent Populations Diagnosed with ASD",
  "Healthcare professionals may contemplate melatonin in paediatric patients and adolescents, commencing with a conservative dosage after behavioural interventions.");

await test("pinned prompt seats the adult range and carries the safety line", () => {
  const papers = [agedAudit, childPaper, adultGuideline, adultRange];
  for (const ask of doseAsks) {
    const form = S.doseSearchForm(ask,
      "melatonin dosage sleep adults dose range safety", "none");
    const pinned = S.pinnedShelfIndices(papers, ask, form);
    assert.ok(pinned.includes(3) || pinned.includes(4),
      ask + " adult range paper not pinned: " + pinned.join(","));
    const msgs = S.buildPinnedSynthesisRetryMessages({
      query: ask, searchQuery: form, papers,
    });
    const text = msgs.map((m) => m.content).join("\n");
    assert.match(text, /0\.5 mg to 5 mg|1 mg to 3 mg/,
      ask + " pinned prompt hides the studied range");
    assert.match(text, /do not tell/i, ask + " safety line missing");
    assert.match(text, /general adult|general adults/i,
      ask + " population line missing");
    assert.match(text, /safety or adverse/i, ask + " safety ask missing");
    assert.ok(text.includes(ask), ask + " asked as line missing");
    assert.ok(!/\bGroq\b/.test(text), ask + " prompt names the closed route");
  }
});

await test("handler wires pinned failures into both later planners", () => {
  assert.match(src, /planDelayedRescue\(aiAttempts/);
  assert.match(src, /planFinalSweep\(aiAttempts/);
  assert.ok(!src.includes('typeof a.wave === "number" && typeof a.model === "string" && a.ok === false && !a.parked'),
    "a planner still reads numeric waves only");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

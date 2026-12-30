/**
 * Lane A, answers wave seven Dec 30 2026. Base live de6be98.
 * Specimens from answers6 probes-after: extractive ears eyes
 * legs sky soda kids, synthesis spent 5 to 12, kids remaining
 * 7 unused with 13 parked stamps. Gemini answered HTTP 400
 * contents errors on eyes legs onion popcorn sky toast and
 * refired inside legs (wave 1 then citation) and sky (wave 6
 * then wave 7) because the class was other and other never
 * parks and no retry roster trimmed it. Pollinations answered
 * HTTP 503 on melatonin dose wave 1 and refired in pinned.
 * Adapter errors keep only 100 body chars, so daily cap and
 * restriction wording past the cut never reached the
 * classifier and a daily capped leg parked for a minute.
 * failedLegs slices at 12 with no class counts, so a probe
 * cannot tell raced failures from parked and budget stamps.
 *
 * Run with: node tests/synthesis-leg-traces-dec30-laneA.mjs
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

const T0 = 1700000000000;
const GEMINI_400 = "gemini:gemini-3.8-flash: HTTP 400 . [{\n  \"error\": {\n    \"code\": 400,\n    \"message\": \"* GenerateContentRequest.contents: ";
const POLLINATIONS_503 = "pollinations:openai-fast: HTTP 503 . {\"status\":503,\"success\":false,\"error\":{\"code\":\"SERVICE_UNAVAILABLE\",\"message\":\"The ";

await test("classify: every probe failure shape gets its own class, none falls to other by accident", () => {
  assert.equal(S.classifyLegFailure("mistral:mistral-small-latest: HTTP 429 . Rate limit exceeded"), "rate-limit");
  assert.equal(S.classifyLegFailure("x: HTTP 429 . quota exceeded per day"), "daily-cap");
  assert.equal(S.classifyLegFailure("x:free: HTTP 403 . only available on the paid tier"), "model-restricted");
  assert.equal(S.classifyLegFailure("x:free: HTTP 404 . This model is unavailable for free"), "model-gone");
  assert.equal(S.classifyLegFailure("pollinations:openai-fast: HTTP 402 . FREE_LIMIT"), "free-limit");
  assert.equal(S.classifyLegFailure("@cf/openai/gpt-oss-20b: timed out"), "timeout");
  assert.equal(S.classifyLegFailure("groq:openai/gpt-oss-20b: response too short (0 chars)"), "too-short");
  assert.equal(S.classifyLegFailure(GEMINI_400), "request-rejected",
    "gemini 400 contents still classifies other, so it never parks and refires");
  assert.equal(S.classifyLegFailure(POLLINATIONS_503), "server-error",
    "pollinations 503 still classifies other");
  assert.equal(S.classifyLegFailure("x: HTTP 401 . bad key"), "other",
    "an auth failure must not park like a dead model");
});

await test("park: a 400 leg cools down briefly, a healthy leg is never parked for hours on it", () => {
  S.resetLegHealth();
  S.recordLegOutcome("gemini:gemini-3.8-flash", false, GEMINI_400, T0);
  const park = S.legParkInfo("gemini:gemini-3.8-flash", T0 + 1000);
  assert.ok(park, "400 leg not parked, so wave 7 refires it seconds after wave 6");
  assert.equal(park.parkClass, "request-rejected");
  assert.ok(park.untilMs - T0 <= 5 * 60 * 1000,
    "400 park is hours scale, parking a leg the next prompt may fit");
  assert.equal(S.legParkInfo("gemini:gemini-3.8-flash", T0 + 5 * 60 * 1000 + 1), null);
  S.recordLegOutcome("gemini:gemini-3.8-flash", true, null, T0 + 2000);
  assert.equal(S.legParkInfo("gemini:gemini-3.8-flash", T0 + 2001), null, "success does not clear the park");
  S.recordLegOutcome("pollinations:openai-fast", false, POLLINATIONS_503, T0);
  assert.equal(S.legParkInfo("pollinations:openai-fast", T0 + 1000), null,
    "one 503 parks a leg that may recover inside the request window");
  S.resetLegHealth();
});

await test("retry rosters: 400 and 503 legs leave same request retries, final sweep keeps 503 only", () => {
  const attempts = [
    { wave: 1, model: "gemini:gemini-3.8-flash", ok: false, error: GEMINI_400 },
    { wave: 1, model: "pollinations:openai-fast", ok: false, error: POLLINATIONS_503 },
    { wave: 1, model: "mistral:open-mistral-nemo", ok: false, error: "mistral:open-mistral-nemo: timed out" },
  ];
  const roster = ["gemini:gemini-3.8-flash", "pollinations:openai-fast", "mistral:open-mistral-nemo", "groq:openai/gpt-oss-20b"];
  assert.deepEqual(S.excludeDeadRetryLabels(roster, attempts),
    ["mistral:open-mistral-nemo", "groq:openai/gpt-oss-20b"],
    "citation retry reseats the 400 or 503 leg that just failed");
  S.resetLegHealth();
  const sweep = S.planFinalSweep(attempts, { nowMs: T0, requestDeadlineMs: T0 + 60000, rosterLabels: roster });
  assert.equal(sweep.action, "fire");
  assert.ok(!sweep.chosen.includes("gemini:gemini-3.8-flash"),
    "final sweep reseats the 400 leg: " + JSON.stringify(sweep.chosen));
  assert.ok(src.includes("HTTP (?:400|402|404|429|503)"),
    "pinned shelf roster still reseats 400 and 503 legs");
  S.resetLegHealth();
});

await test("error text: class wording past the 100 char cut survives as fixed tokens, raw body does not", () => {
  assert.equal(typeof S.providerLegErrorText, "function", "no shared provider error builder");
  const dailyBody = JSON.stringify({ error: { code: 429, message: "You exceeded your current quota, please check your plan and billing details. " + "x".repeat(200) + " quota exceeded for metric generate requests per day, limit 20" } });
  const daily = S.providerLegErrorText("gemini:gemini-3.8-flash", 429, dailyBody);
  assert.equal(S.classifyLegFailure(daily), "daily-cap",
    "daily wording past the cut still reads as a minute rate limit: " + daily);
  assert.ok(!daily.includes("x".repeat(50)), "raw body past the cut shipped in the error text");
  const restrictedBody = "y".repeat(200) + " this model is only available on the paid tier";
  assert.equal(S.classifyLegFailure(S.providerLegErrorText("x:free", 403, restrictedBody)), "model-restricted");
  const goneBody = "z".repeat(200) + " This model is unavailable for free";
  assert.equal(S.classifyLegFailure(S.providerLegErrorText("x:free", 404, goneBody)), "model-gone");
  const freeBody = "w".repeat(200) + " FREE_LIMIT";
  assert.equal(S.classifyLegFailure(S.providerLegErrorText("pollinations:openai-fast", 402, freeBody)), "free-limit");
  assert.ok((src.match(/providerLegErrorText\(/g) || []).length >= 4,
    "an adapter still truncates its own error body");
});

await test("trace summary: raced, parked, budget and class counts add up past the failedLegs slice", () => {
  assert.equal(typeof S.synthesisLegTraceSummary, "function", "no leg trace summary builder");
  const attempts = [
    { wave: 1, model: "a", ok: true, ms: 10 },
    { wave: 1, model: "b", ok: false, ms: 5, error: "b: HTTP 429 . Rate limit exceeded" },
    { wave: 1, model: "c", ok: false, ms: 5, error: GEMINI_400 },
    { wave: "pinned", model: "d", ok: false, ms: 5, error: POLLINATIONS_503 },
    { wave: 2, model: "e", ok: false, ms: 0, parked: true, error: "parked (rate limit cooldown)" },
    { wave: 2, model: "f", ok: false, ms: 0, budgetSkipped: true, plannedSkip: true, error: "subrequest budget exhausted" },
    { wave: 2, model: "g", ok: false, ms: 5, budgetSkipped: true, error: "Too many subrequests by single Worker invocation" },
    { wave: 3, summary: "not a leg" },
  ];
  const sum = S.synthesisLegTraceSummary(attempts);
  assert.equal(sum.legs, 7);
  assert.equal(sum.raced, 5, "parked and planner stamps counted as raced");
  assert.equal(sum.ok, 1);
  assert.equal(sum.failed, 4);
  assert.equal(sum.parked, 1);
  assert.equal(sum.budgetSkipped, 1);
  assert.equal(sum.byClass["rate-limit"], 1);
  assert.equal(sum.byClass["request-rejected"], 1);
  assert.equal(sum.byClass["server-error"], 1);
  assert.equal(sum.byClass["subrequest-budget"], 1);
  assert.ok(!JSON.stringify(sum).includes("GenerateContentRequest"),
    "summary carries raw provider error text");
});

await test("response surfaces: summary rides stage health, rescue and ledger, counts only", () => {
  const sum = S.synthesisLegTraceSummary([
    { wave: 1, model: "b", ok: false, ms: 5, error: "b: HTTP 429 . Rate limit exceeded" },
  ]);
  const shipped = S.publicStageHealth([{
    name: "synthesis", ok: false, ms: 10, skipReason: "all legs failed",
    winner: null, winnerMs: null, legs: 1, failedLegs: [], legTrace: sum,
  }]);
  assert.deepEqual(shipped[0].legTrace, sum, "public stage health drops the leg trace summary");
  const ledger = { snapshot: () => ({ used: 40, limit: 50, remaining: 10, byStage: { synthesis: 5 } }) };
  const view = S.publicLedgerSnapshot(ledger, sum);
  assert.deepEqual(view.legTrace, sum, "response ledger drops the leg trace summary");
  assert.equal(S.publicLedgerSnapshot(ledger).legTrace, undefined,
    "ledger without a trace fabricates one");
  assert.ok(src.includes("legTrace: synthesisLegTraceSummary(aiAttempts)"),
    "synthesis record does not build the summary from the attempt trail");
  assert.ok(src.includes("publicLedgerSnapshot(ledger, synthesisLegTraceSummary(aiAttempts))"),
    "main response ledger does not carry the summary");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

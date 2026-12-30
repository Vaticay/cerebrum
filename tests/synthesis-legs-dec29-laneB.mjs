/**
 * Lane B, answers wave four Dec 29 2026. Base live 4f87e57.
 * Specimens from answers3 probes-after: popcorn sky spicy toast
 * assembled with citable shelves, synthesis legs failed or
 * uncited, budget skipped legs 8 to 10, parked legs; ears draft
 * no citations, pinned stood down with 6250 ms left; melatonin
 * and kids assembled cited 8 after the claim check removed the
 * only cited claim. Free fleet only, keys parked. Every factual
 * claim cited, an uncited draft never serves as written.
 *
 * Run with: node tests/synthesis-legs-dec29-laneB.mjs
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
const OR_404 = "nvidia/nemotron-3-super-120b-a12b:free: HTTP 404 . {\"error\":{\"message\":\"This model is unavailable for free. The paid ver";
const OR_404B = "nvidia/nemotron-3-ultra-550b-a55b:free: HTTP 404 . {\"error\":{\"message\":\"Provider returned error\",\"code\":404,\"metadata\":{";
const FREE_LIMIT = "pollinations:openai-fast: HTTP 402 . {\"status\":402,\"success\":false,\"error\":{\"code\":\"FREE_LIMIT\",\"message\":\"Free limit re";
const TOO_SHORT = "@cf/openai/gpt-oss-20b: @cf/openai/gpt-oss-20b: response too short";
const TIMEOUT = "@cf/openai/gpt-oss-20b: @cf/openai/gpt-oss-20b: timed out";

await test("provider weather: model gone, free limit and too short classify apart from other", () => {
  assert.equal(S.classifyLegFailure(OR_404), "model-gone");
  assert.equal(S.classifyLegFailure(OR_404B), "model-gone");
  assert.equal(S.classifyLegFailure("groq:meta-llama/llama-3.3-70b-versatile: HTTP 404 . model not found"), "model-gone");
  assert.equal(S.classifyLegFailure(FREE_LIMIT), "free-limit");
  assert.equal(S.classifyLegFailure(TOO_SHORT), "too-short");
  assert.equal(S.classifyLegFailure("some model: HTTP 503 . provider unavailable"), "server-error",
    "a server error must not park like a gone model (class named wave seven Lane A, park still none)");
});

await test("provider weather: dead legs park instead of refiring every wave and request", () => {
  S.resetLegHealth();
  S.recordLegOutcome("nvidia/nemotron-3-super-120b-a12b:free", false, OR_404, T0);
  const gone = S.legParkInfo("nvidia/nemotron-3-super-120b-a12b:free", T0 + 1000);
  assert.ok(gone, "404 model gone leg not parked");
  assert.equal(gone.parkClass, "model-gone");
  assert.ok(gone.untilMs - T0 >= 2 * 60 * 60 * 1000, "model gone park is not hours scale");

  S.recordLegOutcome("pollinations:openai-fast", false, FREE_LIMIT, T0);
  const free = S.legParkInfo("pollinations:openai-fast", T0 + 61000);
  assert.ok(free, "free limit leg refires after the minute park while its pool is empty");
  assert.equal(free.parkClass, "free-limit");
  assert.equal(S.legParkInfo("pollinations:openai-fast", T0 + S.LEG_PARK_FREE_LIMIT_MS + 1), null,
    "free limit park outlives its window");

  S.recordLegOutcome("@cf/openai/gpt-oss-20b", false, TIMEOUT, T0);
  assert.equal(S.legParkInfo("@cf/openai/gpt-oss-20b", T0 + 1), null, "one timeout parks alone");
  S.recordLegOutcome("@cf/openai/gpt-oss-20b", false, TOO_SHORT, T0 + 3000);
  const cf = S.legParkInfo("@cf/openai/gpt-oss-20b", T0 + 3001);
  assert.ok(cf, "timeout then too short does not park, so the leg refires in rescue and pinned");
  assert.equal(cf.parkClass, "too-short");
  S.recordLegOutcome("@cf/openai/gpt-oss-20b", true, null, T0 + 4000);
  assert.equal(S.legParkInfo("@cf/openai/gpt-oss-20b", T0 + 4001), null, "success does not clear the park");
  S.resetLegHealth();
});

await test("cascade: delayed rescue and final sweep never seat a model gone leg", () => {
  S.resetLegHealth();
  const attempts = [
    { wave: 1, model: "nvidia/nemotron-3-super-120b-a12b:free", ok: false, error: OR_404 },
    { wave: 1, model: "groq:openai/gpt-oss-120b", ok: false, error: "groq:openai/gpt-oss-120b: HTTP 429 . Rate limit reached" },
  ];
  const roster = ["nvidia/nemotron-3-super-120b-a12b:free", "groq:openai/gpt-oss-120b", "mistral:mistral-small-latest"];
  const sweep = S.planFinalSweep(attempts, { nowMs: T0, requestDeadlineMs: T0 + 19000, rosterLabels: roster });
  assert.equal(sweep.action, "fire");
  assert.ok(!sweep.chosen.includes("nvidia/nemotron-3-super-120b-a12b:free"),
    "final sweep reseats the gone model: " + JSON.stringify(sweep.chosen));
  assert.deepEqual(
    S.excludeDeadRetryLabels(roster.concat(["@cf/openai/gpt-oss-20b"]),
      attempts.concat([{ wave: 1, model: "@cf/openai/gpt-oss-20b", ok: false, error: TOO_SHORT }])),
    ["mistral:mistral-small-latest"],
    "same prompt retry reseats dead or too short legs");
  S.resetLegHealth();
});

await test("ears and kids shape: pinned repair prices assembly only, not a checker with nothing to check", () => {
  const ears = S.planPinnedSynthesisRetry({ evidenceCount: 12, msLeftMs: 6250, factCheckOn: true });
  assert.equal(ears.fire, true, "ears pinned still stands down at 6250 ms: " + JSON.stringify(ears));
  assert.equal(ears.closeMs, 3750);
  const kids = S.planPinnedSynthesisRetry({ evidenceCount: 12, msLeftMs: 6645, factCheckOn: true });
  assert.equal(kids.fire, true, "kids pinned still stands down at 6645 ms");
  assert.equal(kids.closeMs, 4145);
  assert.equal(S.planPinnedSynthesisRetry({ evidenceCount: 12, msLeftMs: 4000, factCheckOn: true }).fire, true);
  assert.equal(S.planPinnedSynthesisRetry({ evidenceCount: 12, msLeftMs: 3999, factCheckOn: true }).fire, false,
    "pinned fires without a real close plus assembly reserve");
  assert.equal(S.citationRetryGateOpen(6250, true), true,
    "uncited draft citation repair still protects the checker reserve");
  assert.equal(S.citationRetryGateOpen(3999, true), false);
  assert.equal(S.retryCloseWindowMs(11000, true), 4750,
    "a cited draft retry stopped protecting the checker window");
});

await test("budget pricing: one repair leg survives waves, depth and checker seats", () => {
  assert.equal(S.waveLegAllowance(12, 9, { keepTailReserve: true, factCheckOn: true, reserveRepairSeat: true }), 8,
    "main wave can spend the repair leg");
  assert.equal(S.waveLegAllowance(10, 9, { keepTailReserve: true, factCheckOn: true, draftInHand: true, reserveRepairSeat: true }), 6,
    "draft in hand retry can spend the repair leg");
  assert.equal(S.factCheckRescueAllowance(10, true, { reserveRepairSeat: true }), 6,
    "rescue wave can spend the repair leg");
  const depth = S.citationDepthRetryPlan({
    citedBefore: 2, evidenceCount: 11,
    stageHealth: [{ name: "retrieval", ok: true }],
    ledgerRemaining: 6, msLeft: 20000, factCheckOn: true,
  });
  assert.equal(depth.fire, true);
  assert.equal(depth.legCap, 1, "depth race spends the final floor repair leg: " + JSON.stringify(depth));
  assert.equal(S.factCheckRaceSeats(4, 5, { reserveRepairSeat: true }), 2,
    "checker race seats spend the repair leg");
  assert.equal(S.factCheckRaceSeats(5, 5, { reserveRepairSeat: true }), 3);
  assert.ok(src.includes("reserveRepairSeat: true"), "no synthesis site reserves the repair seat");
  assert.ok(src.includes("PARKED LEGS DO NOT EAT SEATS"),
    "a parked descriptor can still burn an allowance seat a live leg needs");
  assert.ok(src.includes("ledgerReserveUnits"), "checker tiers can still spend the reserved repair unit");
});

await test("marker binding: a nonbinding marker does not close the race ahead of a binding cited draft", async () => {
  const papers = [
    { title: "Eustachian tube function during air travel",
      abstract: "Cabin pressure falls as the plane climbs. The eustachian tube opens when a person swallows or yawns, and air moves between the middle ear and the throat until pressure on both sides of the eardrum matches." },
    { title: "Middle ear pressure equalization in flight",
      abstract: "Middle ear pressure tracks ambient pressure only when the eustachian tube opens. Swallowing and yawning open the tube. A sudden opening equalizes the pressure and the eardrum snaps back, which the person hears as a pop." },
  ];
  const fast = Promise.resolve({ answer: "## The short answer\n\nPhotosynthesis in deep ocean algae fixes carbon through light harvesting pigments [1].", model: "fast" });
  const binding = new Promise((res) => setTimeout(() => res({
    answer: "## The short answer\n\nCabin pressure falls as the plane climbs, and the eustachian tube opens when a person swallows or yawns so air moves between the middle ear and the throat until pressure matches [1]. A sudden opening equalizes the pressure and the eardrum snaps back, which the person hears as a pop [2].",
    model: "binding",
  }), 80));
  const winner = await S.raceBest([fast, binding], "why do my ears pop on a plane", 10, 3, { papers });
  assert.equal(winner.model, "binding",
    "nonbinding marker closed the race: " + JSON.stringify(winner));
});

await test("cascade ordering: pinned small prompt races after wave two, before bulletproof and waits", () => {
  const wave2 = src.indexOf("wave2Calls");
  const earlyPinned = src.indexOf("EARLY PINNED SHELF RACE");
  assert.ok(src.includes("The pinned prompt asks for no bold key terms"),
    "early pinned legs can die on a bold bar the pinned prompt never asked for");
  const bulletproof = src.indexOf("bulletproofLegs = fireWaveLegs");
  const delayed = src.indexOf("DELAYED RESCUE (2026-10-13");
  assert.ok(wave2 > 0 && earlyPinned > wave2, "early pinned race missing or before wave two");
  assert.ok(earlyPinned < bulletproof, "pinned still races after the bulletproof repeat wave");
  assert.ok(earlyPinned < delayed, "pinned still races after the delayed wait");
  const declared = src.indexOf("let pinnedRescueAttempted = false;");
  assert.ok(declared > 0 && declared < earlyPinned,
    "pinned attempted flag is declared after the early race, so later rungs can refire it");
  for (const call of ["raceBest(bulletproofLegs", "raceBest(rescueLegs", "raceBest(delayedLegs", "raceBest(sweepLegs"]) {
    const at = src.indexOf(call);
    assert.ok(at > 0 && src.slice(at, at + 220).includes("papers: evidencePapers"),
      call + " races without papers, so an uncited draft can close it");
  }
});

await test("prompt size and citation forcing: compact prompt shrinks, every factual sentence carries a marker", () => {
  assert.ok(src.includes("Math.max(2400, Math.min(4800, Math.floor(Number(opts.budget))))"), "compact evidence budget still 7000 chars of abstracts");
  assert.ok(src.includes("indices.length >= 4"), "compact prompt still shows five complete abstracts");
  assert.ok(/clampMessages\(\s*\[[\s\S]{0,400}?\],\s*12000\s*\)/.test(src),
    "compact prompt clamp still 16000 chars");
  assert.ok(src.includes("Every factual sentence ends with its citation marker"),
    "compact prompt does not force a marker on every factual sentence");
  const msgs = S.buildPinnedSynthesisRetryMessages({
    query: "why do my ears pop on a plane",
    papers: [
      { title: "Eustachian tube function", journal: "J", year: 2020, abstract: "Cabin pressure falls. ".repeat(30) },
      { title: "Middle ear pressure", journal: "J", year: 2021, abstract: "Swallowing opens the tube. ".repeat(30) },
    ],
  });
  assert.match(msgs[0].content, /every factual sentence/i,
    "pinned prompt does not force a marker on every factual sentence");
  const total = msgs.reduce((n, m) => n + String(m.content).length, 0);
  assert.ok(total < 6000, "pinned prompt grew past the small prompt shape: " + total);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

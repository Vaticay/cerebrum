/**
 * Lane C, answers wave five, Dec 30 2026. Base fd07bc9.
 * Live specimens from wave four probes after: hiccups written
 * cited one, claim check budget spent, ledger 50 of 50,
 * validation spent 5, synthesis 12. Melatonin written cited
 * two, claim check tiers failed, fact check spent 2,
 * validation spent 5, ledger 50 of 50. Both winners came from
 * the early pinned race. Plain asks: why do I get hiccups
 * when I eat fast, does melatonin help people fall asleep
 * faster, why does spicy food make my nose run.
 * Run: node tests/claim-reserve-dec30-laneC.mjs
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
  // Each fixture is its own draw in a fresh isolate: checker
  // caps now park legs across stages (wave eight Lane D), so
  // one fixture's 429 must not park the next fixture's tiers.
  S.resetLegHealth();
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}

const hiccupPaper = {
  title: "Hiccup reflex arc and phrenic nerve discharge",
  abstract: "Gastric distension can trigger the hiccup reflex through vagal afferents. The reflex arc drives sudden phrenic nerve discharge and diaphragm contraction, then abrupt glottic closure makes the sound.",
};
const hiccupAnswer = "## The short answer\n\nEating fast can stretch the stomach and set off a reflex that makes the diaphragm contract suddenly, then the airway closes and makes the hiccup sound [1].";
const verdict = JSON.stringify({ claims: [{
  sentence_index: 1, source_index: 1,
  quote: "sudden phrenic nerve discharge and diaphragm contraction",
  status: "supported", justification: "The abstract states the reflex step.",
}] });

function fakeLedger(remaining) {
  const labels = [];
  return {
    labels,
    remaining: () => remaining,
    spend: () => { remaining--; labels.push("fact-check"); },
    spendBinding: (label) => { remaining--; labels.push(label); },
  };
}

async function runChecker({ remaining, reserve = 1, fetchImpl, envExtra = {} }) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  try {
    const ledger = fakeLedger(remaining);
    const trace = [];
    const claims = await S.deepFactCheck(hiccupAnswer, [hiccupPaper],
      { GEMINI_KEY: "k", GROQ_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k", ...envExtra },
      ledger, trace, Date.now() + 6000,
      { synthesisModel: "gemini:gemini-3.5-flash-lite", ledgerReserveUnits: reserve });
    return { claims, trace, ledger };
  } finally { globalThis.fetch = realFetch; }
}

const http429 = async () => new Response("rate limited", { status: 429 });
const okVerdict = async () => new Response(JSON.stringify({
  choices: [{ message: { content: verdict } }],
}), { status: 200, headers: { "content-type": "application/json" } });

await test("hiccups shape: pinned race keeps checker seats and repair standing", () => {
  assert.equal(typeof S.pinnedSynthesisLegCap, "function", "pinned leg cap helper missing");
  assert.equal(S.pinnedSynthesisLegCap(0, true), 0);
  assert.equal(S.pinnedSynthesisLegCap(1, true), 1, "one unit left still buys the answer leg");
  assert.equal(S.pinnedSynthesisLegCap(4, true), 1, "four units buy one leg and keep three checker seats");
  assert.equal(S.pinnedSynthesisLegCap(5, true), 1, "five units keep three seats and the repair seat");
  assert.equal(S.pinnedSynthesisLegCap(6, true), 2);
  assert.equal(S.pinnedSynthesisLegCap(8, true), 4);
  assert.equal(S.pinnedSynthesisLegCap(20, true), 4);
  assert.equal(S.pinnedSynthesisLegCap(3, false), 3, "check off keeps the old spend");
  assert.match(src, /earlyPinnedLegCap = pinnedSynthesisLegCap\(/,
    "early pinned race still prices its own cap");
  assert.match(src, /legCap == null \? pinnedSynthesisLegCap\(/,
    "default pinned sites still spend the whole tail");
});

await test("every synthesis spender that can ship a draft reserves the repair seat", () => {
  assert.match(src, /wave1Calls = fireWaveLegs\(\[[\s\S]{0,2600}\], \{ reserveRepairSeat: true \}\);/,
    "wave one leaves no repair seat");
  assert.match(src, /wave2Calls = !wave2WindowViable \? \[\] : fireWaveLegs\(\[[\s\S]{0,1800}\], \{ reserveRepairSeat: true \}\);/,
    "wave two leaves no repair seat");
  assert.match(src, /plannedRetryRace\(retryMsgs2, maxTokens, 12000, "citation", \[\], closeMs, \{ requireCitations: true, freshLegs: true, reserveRepairSeat: true \}\)/,
    "citation retry leaves no repair seat");
  assert.match(src, /plannedRetryRace\(retryMsgs, maxTokens, 12000, "depth"[\s\S]{0,220}reserveRepairSeat: true/,
    "depth retry leaves no repair seat");
  assert.equal(S.postWinnerAccountingAffordable(7, true, { reserveRepairSeat: true }), false,
    "accounting spends the repair seat at seven remaining");
  assert.equal(S.postWinnerAccountingAffordable(8, true, { reserveRepairSeat: true }), true);
  assert.match(src, /postWinnerAccountingAffordable\(ledger\.remaining\(\), !!settings\.factCheck, \{ reserveRepairSeat: true \}\)/,
    "handler accounting does not reserve the repair seat");
});

await test("melatonin shape: validation second net yields checker seats before synthesis", () => {
  assert.equal(typeof S.retractionRoundFits, "function", "retraction fits helper missing");
  assert.equal(S.retractionRoundFits(20, 5, true), 2,
    "retraction round spends units the checker seats need");
  assert.equal(S.retractionRoundFits(23, 5, true), 5);
  assert.equal(S.retractionRoundFits(20, 5, false), 5, "check off keeps the old round");
  assert.equal(S.retractionRoundFits(20, 2, true), 2, "phase allowance still binds");
  assert.match(src, /flagRetractions\(evidencePapers, 8, ledger, \{ factCheckOn: !!settings\.factCheck \}\)/,
    "handler does not tell the retraction round the check is on");
});

await test("claim seats never promise more legs than usable units", () => {
  assert.equal(S.factCheckRaceSeats(5, 5, { reserveRepairSeat: true }), 3);
  assert.equal(S.factCheckRaceSeats(4, 5, { reserveRepairSeat: true }), 2);
  assert.equal(S.factCheckRaceSeats(3, 5, { reserveRepairSeat: true }), 2);
  assert.equal(S.factCheckRaceSeats(2, 5, { reserveRepairSeat: true }), 1,
    "two units with a repair seat behind them seat two race legs and leave no rest tier");
  assert.equal(S.factCheckRaceSeats(1, 5, { reserveRepairSeat: true }), 0);
  assert.equal(S.factCheckRaceSeats(2, 5), 2, "no repair seat keeps the old two seats");
});

await test("melatonin shape: rest tier spends the repair unit when no verdict landed", async () => {
  const { claims, trace, ledger } = await runChecker({
    remaining: 3,
    fetchImpl: async (url) => (String(url).includes("openrouter") ? okVerdict() : http429()),
    envExtra: { AI: { run: async () => ({ response: verdict }) } },
  });
  assert.ok(claims && claims.length === 1,
    "rest tier never fired: " + JSON.stringify(trace));
  assert.equal(claims.checkTier, "workers-ai", "OpenRouter last leg, Workers answers first");
  assert.equal(ledger.remaining(), 1, "OpenRouter last leg unspent behind Workers verdict");
});

await test("spicy shape: two units seat one race leg and one rest leg", async () => {
  const { claims, trace } = await runChecker({
    remaining: 2,
    fetchImpl: async (url) => (String(url).includes("mistral") ? okVerdict() : http429()),
  });
  assert.ok(claims && claims.length === 1,
    "rest leg never got its chance: " + JSON.stringify(trace));
  assert.equal(claims.checkTier, "mistral");
});

await test("four units: rest tiers land in order, repair yields only to the last chance", async () => {
  const landed = await runChecker({
    remaining: 4,
    fetchImpl: async (url) => (String(url).includes("openrouter") ? okVerdict() : http429()),
    envExtra: { AI: { run: async () => ({ response: verdict }) } },
  });
  assert.ok(landed.claims && landed.claims.length === 1,
    "no verdict: " + JSON.stringify(landed.trace));
  assert.equal(landed.claims.checkTier, "workers-ai", "OpenRouter last leg, Workers answers first");
  assert.equal(landed.ledger.remaining(), 2, "repair seat spent behind a landed check");
  const lastChance = await runChecker({
    remaining: 4,
    fetchImpl: http429,
    envExtra: { AI: { run: async () => ({ response: verdict }) } },
  });
  assert.ok(lastChance.claims && lastChance.claims.length === 1,
    "workers last chance never fired: " + JSON.stringify(lastChance.trace));
  assert.equal(lastChance.claims.checkTier, "workers-ai");
  assert.equal(lastChance.ledger.remaining(), 2, "Workers verdict leaves OpenRouter and repair units unspent");
  assert.deepEqual(lastChance.ledger.labels,
    ["fact-check", "fact-check"],
    "workers checker spend splits the ledger tally under another label");
});

await test("long synthesis: checker window and rest window stay real", () => {
  const deadline = 100000;
  const late = S.factCheckStageWindow(deadline + 20000, deadline);
  assert.equal(late.admit, true, "late written answer loses its checker window");
  assert.equal(late.deadlineMs - (deadline + 20000), S.FACT_CHECK_RESERVE_MS);
  assert.equal(S.factCheckRaceTierCapMs(6000, true), 3500);
  assert.equal(S.FACT_CHECK_REST_WINDOW_MS, 2500);
  assert.equal(S.FACT_CHECK_MAX_CLAIMS, 4);
});

await test("honest checked counts: terms names are not checked claims", () => {
  assert.equal(typeof S.factCheckCheckedClaimCount, "function", "checked claim count helper missing");
  const terms = { mode: "terms", claims: [
    { claim: "MT1", status: "unsupported" },
    { claim: "MT2", status: "unsupported" },
  ] };
  assert.equal(S.factCheckCheckedClaimCount(terms), 0,
    "name presence marks count as checked claims");
  const deep = { mode: "claims", claims: [
    { claim: "a", status: "supported" },
    { claim: "b", status: "thin", kind: "unattributed" },
    { claim: "c", status: "unsupported", kind: "stripped" },
  ] };
  assert.equal(S.factCheckCheckedClaimCount(deep), 1);
  const trace = { mode: "extractive", claims: [
    { claim: "a", status: "traced" },
    { claim: "b", status: "traced" },
  ] };
  assert.equal(S.factCheckCheckedClaimCount(trace), 2);
  assert.match(src, /const factCheckStageCountable = factCheckResult\s*\n?\s*\? factCheckCheckedClaimCount\(factCheckResult\)/,
    "stage outcome still counts terms marks as verdicts");
});

console.log(`\nclaim-reserve-dec30-laneC: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

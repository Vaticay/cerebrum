import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");
const S = await import(join(root, "functions/api/search.js"));
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Lane C, next9 Dec 22 2026. Claim check rate.
   Next8 batch: written 8, real claim check 2, terms fallback 2,
   budget spent 3, tiers failed 1. The terms pair spent exactly
   one fact check unit in 52 and 80 ms: groq 429, then mistral
   and workers budget. Next9 live probes on 77b5e35: written 6,
   claim check 5, tiers failed 1, the foot answer where gemini
   wrote it and was excluded, groq and openrouter 429, mistral
   timed out at the 5500 ms cap and ate the stage, workers and
   fallback budget.
   Root in code: fireWaveLegs allowance was
   max(remaining minus tail, min(waveCost, remaining)), whose
   selection is min(waveCost, remaining) on every draw, so the
   tail reserve never bound one leg. Wave 1 spends 7 of a
   remaining 12, wave 2 spends the last 5, the checker gate
   reads ledger zero. The three unit checker reserve bound
   only the rescue waves. Post winner accounting then charges
   up to 4 more gated at remaining over 5, leaving 2. */

const PAPER = {
  title: "Honey and cough in children",
  abstract: "Honey reduced cough frequency in children in a randomized trial. Parents reported better sleep after honey.",
};
const ANSWER = "Honey reduced cough frequency in children [1]. Parents reported better sleep after honey [1].";
const VERDICT = { claims: [{
  sentence_index: 1, source_index: 1,
  quote: "Honey reduced cough frequency in children",
  status: "supported", justification: "The abstract states it directly.",
}] };
function chatRes(obj) {
  return new Response(JSON.stringify({ choices: [{ message: { content: typeof obj === "string" ? obj : JSON.stringify(obj) } }] }),
    { status: 200, headers: { "Content-Type": "application/json" } });
}

await test("wave allowance keeps the checker reserve on the next8 draw shape", () => {
  assert.equal(typeof S.waveLegAllowance, "function", "waveLegAllowance is not exported");
  // Remaining 12, wave 1 cost 7: wave 1 fires whole, 5 remain.
  assert.equal(S.waveLegAllowance(12, 7, { keepTailReserve: true, factCheckOn: true }), 7);
  // Remaining 5, wave 2 cost 12: two legs fire, three units stay
  // for the checker race and its rest tier. The old allowance
  // selected 5 and the checker gate read budget spent.
  assert.equal(S.waveLegAllowance(5, 12, { keepTailReserve: true, factCheckOn: true }), 2);
  // Remaining 14, retry cost 9 with a draft in hand: six legs,
  // checker reserve intact.
  assert.equal(S.waveLegAllowance(14, 9, { keepTailReserve: true, factCheckOn: true, draftInHand: true }), 9);
  assert.equal(S.waveLegAllowance(10, 9, { keepTailReserve: true, factCheckOn: true, draftInHand: true }), 7);
  // Draft in hand and only the reserve left: the retry stands
  // down and the draft ships checked instead of unchecked.
  assert.equal(S.waveLegAllowance(3, 9, { keepTailReserve: true, factCheckOn: true, draftInHand: true }), 0);
  // No draft and a starved arrival: one leg still fires, the
  // answer keeps priority over checking an answer that does
  // not exist yet, exactly the rescue allowance shape.
  assert.equal(S.waveLegAllowance(3, 9, { keepTailReserve: true, factCheckOn: true }), 1);
  assert.equal(S.waveLegAllowance(1, 9, { keepTailReserve: true, factCheckOn: true }), 1);
  assert.equal(S.waveLegAllowance(0, 9, { keepTailReserve: true, factCheckOn: true }), 0);
  // Fact check off: selection is unchanged from today, the
  // whole wave fires while budget remains.
  assert.equal(S.waveLegAllowance(5, 12, { keepTailReserve: true, factCheckOn: false }), 5);
  assert.equal(S.waveLegAllowance(12, 7, { keepTailReserve: true, factCheckOn: false }), 7);
  // Rescue shape, no tail kept: unchanged.
  assert.equal(S.waveLegAllowance(5, 12, { keepTailReserve: false, factCheckOn: true }), 5);
});

await test("fireWaveLegs and the retry race read the one allowance", () => {
  assert.ok(src.includes("waveLegAllowance(remaining, waveCost"),
    "fireWaveLegs does not plan through waveLegAllowance");
  assert.ok(/plannedRetryRace[\s\S]{0,4000}draftInHand: true/.test(src),
    "the retry race does not declare its draft in hand");
});

await test("post winner accounting leaves the checker reserve standing", () => {
  assert.equal(typeof S.postWinnerAccountingAffordable, "function",
    "postWinnerAccountingAffordable is not exported");
  // The block charges up to 4. At remaining 6 the old gate
  // fired and left 2, one short of the checker reserve.
  assert.equal(S.postWinnerAccountingAffordable(6, true), false);
  assert.equal(S.postWinnerAccountingAffordable(7, true), true);
  assert.equal(S.postWinnerAccountingAffordable(6, false), true);
  assert.equal(S.postWinnerAccountingAffordable(5, false), false);
  // Wave five Lane C: the handler also reserves the final
  // floor repair seat behind the checker seats.
  assert.equal(S.postWinnerAccountingAffordable(7, true, { reserveRepairSeat: true }), false);
  assert.equal(S.postWinnerAccountingAffordable(8, true, { reserveRepairSeat: true }), true);
  assert.ok(src.includes("postWinnerAccountingAffordable(ledger.remaining(), !!settings.factCheck, { reserveRepairSeat: true })"),
    "the accounting block does not read the gate");
});

await test("a tight ledger races two checker seats and keeps one unit for the rest tier", async () => {
  assert.equal(typeof S.factCheckRaceSeats, "function", "factCheckRaceSeats is not exported");
  assert.equal(S.factCheckRaceSeats(3, 5), 2);
  assert.equal(S.factCheckRaceSeats(4, 5), 3);
  assert.equal(S.factCheckRaceSeats(null, 5), 3);
  assert.equal(S.factCheckRaceSeats(3, 1), 1);
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    const u = String(url); calls.push(u);
    if (u.includes("generativelanguage")) return chatRes(VERDICT);
    return new Response("limited", { status: 429 });
  };
  try {
    let remaining = 3;
    const ledger = {
      remaining: () => remaining,
      spend: () => { remaining--; },
      spendBinding: () => { remaining--; },
    };
    const trace = [];
    const claims = await S.deepFactCheck(ANSWER, [PAPER],
      { GEMINI_KEY: "k", GROQ_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k" },
      ledger, trace, Date.now() + 6000, {});
    assert.ok(claims && claims.length === 1, "no verdict landed: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "gemini");
    assert.ok(remaining >= 1,
      "the race spent the last unit on a third seat and left nothing for the rest tier, calls " + calls.length);
  } finally { globalThis.fetch = realFetch; }
});

await test("a race tier cap leaves a rest window instead of eating the stage", () => {
  assert.equal(typeof S.factCheckRaceTierCapMs, "function", "factCheckRaceTierCapMs is not exported");
  assert.equal(S.FACT_CHECK_REST_WINDOW_MS, 2500);
  // Stage left 6000 with rest tiers behind the race: the race
  // tier caps at 3500, above every landed verdict in the
  // traces, and the rest tier keeps 2500, a real chance
  // instead of the named timeout 1500 bought on dosage.
  assert.equal(S.factCheckRaceTierCapMs(6000, true), 3500);
  // No rest tier: the one tier keeps the full cap.
  assert.equal(S.factCheckRaceTierCapMs(6000, false), S.FACT_CHECK_TIER_CAP_MS);
  // A short stage never caps a tier under a real chance.
  assert.ok(S.factCheckRaceTierCapMs(3000, true) >= 2500);
  assert.equal(S.factCheckRaceTierCapMs(Infinity, true), S.FACT_CHECK_TIER_CAP_MS);
});

await test("parser reads alias shapes a real tier returns", () => {
  const topArray = S.parseDeepFactCheckJSON(JSON.stringify([{
    sentence_index: 1, source_index: 1, quote: "Honey reduced cough frequency",
    status: "supported", reason: "Stated in the abstract.",
  }]));
  assert.ok(topArray && topArray.length === 1, "top level array dropped");
  const verdicts = S.parseDeepFactCheckJSON(JSON.stringify({ verdicts: [{
    sentence_index: 1, source_index: 1, evidence: "Honey reduced cough frequency",
    status: "partly", note: "Related but indirect.",
  }] }));
  assert.ok(verdicts && verdicts.length === 1, "verdicts key dropped");
  assert.equal(verdicts[0].status, "thin");
  assert.equal(verdicts[0].quote, "Honey reduced cough frequency");
  const noJustification = S.parseDeepFactCheckJSON(JSON.stringify({ claims: [{
    sentence_index: 1, source_index: 1, quote: "Honey reduced cough frequency",
    status: "unsupported",
  }] }));
  assert.ok(noJustification && noJustification.length === 1,
    "a verdict with status, quote and indices died for a missing justification");
  // Garbage still reads as no check, never a dressed verdict.
  assert.equal(S.parseDeepFactCheckJSON("no json here"), null);
  assert.equal(S.parseDeepFactCheckJSON(JSON.stringify({ claims: [{ status: "maybe" }] })), null);
});

await test("an unparseable tier names its reply shape in the trace", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => chatRes("{\"summary\": \"looks fine overall\"}");
  try {
    const trace = [];
    const claims = await S.deepFactCheck(ANSWER, [PAPER],
      { GEMINI_KEY: "k" }, null, trace, Date.now() + 6000, {});
    assert.equal(claims, null, "an unparseable reply was dressed as a verdict");
    const entry = trace.find((t) => t.tier === "gemini");
    assert.ok(entry && entry.outcome === "unparseable", "gemini outcome not traced: " + JSON.stringify(trace));
    assert.ok(/summary/.test(entry.detail || ""),
      "the trace does not name the reply shape: " + JSON.stringify(entry));
  } finally { globalThis.fetch = realFetch; }
});

await test("the checker prompt bounds its own output", () => {
  assert.ok(/at most four entries/i.test(src),
    "the prompt does not cap entries, compound clauses can multiply generation past the token cap");
});

await test("honest did not run stays and the cache schema moved", () => {
  assert.ok(src.includes("The claim check did not run"),
    "the did not run statement left the panel copy");
  assert.ok(src.includes('const CACHE_SCHEMA_VERSION = "v69"'),
    "cache schema did not move, warm unchecked panels keep serving");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

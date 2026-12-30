/**
 * Lane B, answers wave eight, Dec 30 2026. Base 4ea1efc.
 * Wave seven after draw: written 10 of 10, claim claims
 * present 7 of 10, missing legs spicy toast, melatonin
 * claims 0, dosage claims 1. Probe traces, probes-after:
 * legs mistral http-429, workers-ai unparseable reply empty,
 * openrouter and fallback http-429. Spicy gemini timeout
 * 3500, workers-ai timeout 3500, openrouter pair http-429.
 * Toast mistral http-429, workers-ai timeout 3500,
 * openrouter pair http-429. Melatonin mistral unparseable
 * reply 1315 chars not whole JSON, workers-ai timeout.
 * Dosage gemini timeout 3500, workers-ai unparseable reply
 * empty, openrouter pair http-429. Winner exclusion removes
 * gemini or mistral every draw, so one real seat races at a
 * 3500 cap while the rest window stands for openrouter
 * tiers that answer 429 in tens of ms, and the last unit
 * buys the gated fallback instead of a second chance for
 * the tier that nearly landed.
 * Run: node tests/claim-landing8-dec30-laneB.mjs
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
  // Fresh isolate per fixture: checker caps park legs now (wave eight Lane D).
  S.resetLegHealth();
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}

function fakeLedger(remaining) {
  return {
    remaining: () => remaining,
    spend: () => { remaining--; },
    spendBinding: () => { remaining--; },
  };
}
const verdictBody = (claims) => new Response(JSON.stringify({
  choices: [{ message: { content: JSON.stringify({ claims }) } }],
}), { status: 200, headers: { "content-type": "application/json" } });
const http429 = async () => new Response("rate limited", { status: 429 });

const legsPaper = {
  title: "Restless legs and dopamine",
  abstract: "Restless legs symptoms worsen in the evening at rest. Dopamine signaling in the spinal cord modulates the urge to move the legs.",
};
const legsAnswer = "## The short answer\n\n"
  + "The urge to move builds while the legs sit still in the evening [1]. "
  + "Dopamine signaling in the spinal cord helps set how strong that urge feels [1]. "
  + "Moving the legs eases the feeling for a while [1]. "
  + "Symptoms often return once the legs rest again [1].";
const legsVerdict = JSON.stringify({ claims: [{
  sentence_index: 1, source_index: 1,
  quote: "Restless legs symptoms worsen in the evening at rest",
  status: "supported", justification: "The abstract states the evening pattern.",
}] });

await test("melatonin shape: torn and prose wrapped verdicts still extract", () => {
  const torn = "Here is the check you asked for:\n"
    + '{"claims": [{"sentence_index": 1, "source_index": 1, '
    + '"quote": "melatonin shortened sleep onset", "status": "supported", '
    + '"justification": "The abstract states the result.",}, '
    + '{"sentence_index": 2, "source_index": 1, "quote": "effects on total sleep';
  const claims = S.parseDeepFactCheckJSON(torn);
  assert.ok(claims && claims.length === 1,
    "complete verdict ahead of the torn tail was lost: " + JSON.stringify(claims));
  assert.equal(claims[0].status, "supported");
  const noListKey = '[{"sentence_index": 1, "source_index": 2, "quote": "a b c", '
    + '"status": "thin", "justification": "Adjacent only."}] trailing words';
  const claims2 = S.parseDeepFactCheckJSON(noListKey);
  assert.ok(claims2 && claims2.length === 1, "array reply with trailing words lost");
  const objectShape = { claims: [{
    sentence_index: 1, source_index: 1, quote: "a b c",
    status: "supported", justification: "Stated.",
  }] };
  const claims3 = S.parseDeepFactCheckJSON(objectShape);
  assert.ok(claims3 && claims3.length === 1,
    "workers object response read as reply empty");
  assert.equal(S.parseDeepFactCheckJSON("no verdicts here at all"), null,
    "prose with no verdict object extracted a claim");
  assert.equal(S.parseDeepFactCheckJSON('{"note": "supported"}'), null,
    "an object with no verdict fields extracted a claim");
});

await test("eyes shape: quote verbatim in the cited paper rebinds a wrong source index", () => {
  const papers = [
    { title: "Tear glands", abstract: "Yawning squeezes the tear glands and tears spread across the eye." },
    { title: "Drainage", abstract: "Drainage through the tear ducts slows while the jaw is open." },
  ];
  const answer = "## The short answer\n\n"
    + "Yawning squeezes the glands that make tears, so extra tears spill over [1]. "
    + "Drainage slows while the jaw stays open, so tears pool instead [2].";
  const wrongIndex = [{
    claim: "Yawning squeezes the glands that make tears, so extra tears spill over [1].",
    status: "supported", sourceIndex: 2,
    quote: "Yawning squeezes the tear glands",
    justification: "The abstract states the squeeze.",
  }];
  const attributed = S.attributeDeepFactCheckClaims(wrongIndex, answer, papers);
  assert.equal(attributed[0].unattributed, false,
    "verdict bound to the wrong index stayed unattributed although its quote stands verbatim in the cited paper");
  assert.equal(attributed[0].sourceIndex, 1, "rebind did not name the cited paper");
  const uncitedQuote = [{
    claim: "Yawning squeezes the glands that make tears, so extra tears spill over [1].",
    status: "supported", sourceIndex: 2,
    quote: "Drainage through the tear ducts slows",
    justification: "The other abstract states drainage.",
  }];
  const stillOut = S.attributeDeepFactCheckClaims(uncitedQuote, answer, papers);
  assert.equal(stillOut[0].unattributed, true,
    "quote from an uncited paper manufactured attribution");
  const refusal = [{
    claim: "Yawning squeezes the glands that make tears, so extra tears spill over [1].",
    status: "unsupported", sourceIndex: 2, quote: "",
    justification: "Nothing in the source states this.",
  }];
  const refusalOut = S.attributeDeepFactCheckClaims(refusal, answer, papers);
  assert.equal(refusalOut[0].unattributed, true,
    "a quoteless refusal was rebound without evidence");
});

await test("spicy shape: race cap does not reserve a rest window for openrouter only rest tiers", async () => {
  assert.equal(typeof S.factCheckRaceCapMs, "function", "race cap helper missing");
  assert.equal(S.factCheckRaceCapMs(6000, ["openrouter-fallback"]), 5000,
    "openrouter only rest still cuts the race seats to the rest window");
  assert.equal(S.factCheckRaceCapMs(6000, ["workers-ai", "openrouter"]), 3500,
    "a real rest tier lost its window");
  assert.equal(S.factCheckRaceTierCapMs(6000, true), 3500, "pinned rest window moved");
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes("openrouter")) return http429();
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 3800);
      opts.signal.addEventListener("abort", () => {
        clearTimeout(timer);
        const err = new Error("The operation was aborted");
        err.name = "AbortError";
        reject(err);
      });
    });
    return verdictBody([{
      sentence_index: 1, source_index: 1,
      quote: "Restless legs symptoms worsen in the evening at rest",
      status: "supported", justification: "The abstract states the pattern.",
    }]);
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(legsAnswer, [legsPaper],
      { GEMINI_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k",
        AI: { run: () => new Promise(() => {}) } },
      fakeLedger(4), trace, Date.now() + 6000,
      { synthesisModel: "mistral:open-mistral-nemo", ledgerReserveUnits: 1, hedgeMs: 60000 });
    assert.ok(claims && claims.length === 1,
      "slow gemini verdict died at the race cap while the rest window stood for a 429 tier: "
      + JSON.stringify(trace));
    assert.equal(claims.checkTier, "gemini");
  } finally { globalThis.fetch = realFetch; }
});

await test("legs shape: empty workers reply gets a compact retry seat before the gated fallback", async () => {
  const realFetch = globalThis.fetch;
  let openRouterCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes("openrouter")) { openRouterCalls++; return http429(); }
    return http429();
  };
  const workerPrompts = [];
  let workerCalls = 0;
  try {
    const trace = [];
    const ledger = fakeLedger(4);
    const claims = await S.deepFactCheck(legsAnswer, [legsPaper],
      { GEMINI_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k",
        AI: { run: async (model, opts) => {
          workerCalls++;
          workerPrompts.push(opts.messages.map((m) => m.content).join("\n"));
          return { response: workerCalls === 1 ? "" : legsVerdict };
        } } },
      ledger, trace, Date.now() + 6000,
      { synthesisModel: "gemini:gemini-3.5-flash-lite", ledgerReserveUnits: 1 });
    assert.ok(claims && claims.length === 1,
      "no verdict landed: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "workers-ai");
    assert.equal(workerCalls, 2, "workers tier never got its second chance");
    assert.equal(openRouterCalls, 1,
      "the gated fallback spent the last unit ahead of the retry seat");
    const retryInventory = (workerPrompts[1].split("SOURCES")[0].match(/^\[\d+\] /gm) || []);
    assert.ok(retryInventory.length <= 2,
      "retry job was not compact: " + retryInventory.length + " claims");
    assert.ok(trace.some((t) => t.tier === "workers-ai-retry" && t.outcome === "ok"),
      "retry seat left no trace entry: " + JSON.stringify(trace));
  } finally { globalThis.fetch = realFetch; }
});

await test("melatonin shape: unparseable mistral reply retries compact and lands", async () => {
  const realFetch = globalThis.fetch;
  let mistralCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes("mistral")) {
      mistralCalls++;
      if (mistralCalls === 1) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: "I checked the claims and most look fine overall." } }],
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return verdictBody([{
        sentence_index: 1, source_index: 1,
        quote: "Restless legs symptoms worsen in the evening at rest",
        status: "supported", justification: "The abstract states the pattern.",
      }]);
    }
    return http429();
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(legsAnswer, [legsPaper],
      { GEMINI_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k",
        AI: { run: async () => ({ response: "" }) } },
      fakeLedger(4), trace, Date.now() + 6000,
      { synthesisModel: "gemini:gemini-3.5-flash-lite", ledgerReserveUnits: 1 });
    assert.ok(claims && claims.length === 1,
      "no verdict landed: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "mistral");
    assert.equal(mistralCalls, 2, "mistral never retried");
  } finally { globalThis.fetch = realFetch; }
});

await test("toast shape: gated fallback still fires when no retry candidate stands", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const model = JSON.parse(opts.body).model;
    if (String(model).includes("gemma-4-26b")) {
      return verdictBody([{
        sentence_index: 1, source_index: 1,
        quote: "Restless legs symptoms worsen in the evening at rest",
        status: "supported", justification: "The abstract states the pattern.",
      }]);
    }
    return http429();
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(legsAnswer, [legsPaper],
      { OPENROUTER_KEY: "k" }, fakeLedger(4), trace, Date.now() + 6000,
      { ledgerReserveUnits: 1 });
    assert.ok(claims && claims.length === 1,
      "fallback verdict lost: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "openrouter-fallback");
  } finally { globalThis.fetch = realFetch; }
});

await test("seats and honest counts stay pinned", () => {
  assert.equal(S.FACT_CHECK_MAX_CLAIMS, 4);
  assert.equal(S.FACT_CHECK_REST_WINDOW_MS, 2500);
  assert.equal(S.factCheckRaceSeats(4, 5, { reserveRepairSeat: true }), 2);
  assert.match(src, /ledgerReserveUnits: \(!pinnedRescueAttempted \|\| earlyPinnedWon\)/,
    "handler repair reserve wiring moved");
});

console.log(`\nclaim-landing8-dec30-laneB: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

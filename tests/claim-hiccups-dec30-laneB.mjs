/**
 * Lane B, answers wave nine, Dec 30 2026. Live 9cfa964:
 * written 10 of 10, cited at least two 9, claim present 9,
 * hiccups claim 0. Wave eight after probe, hiccups: winner
 * gemini so gemini excluded, mistral parked, openrouter and
 * its fallback parked, workers ai the only eligible tier.
 * It timed out at exactly 5000 ms, the race cap holding a
 * 1000 ms slice back for rest tiers that do not stand, and
 * the compact retry seat needs 1200 ms left to fire, so the
 * slice bought nothing and no second chance ever ran. Onion
 * the same draw read the identical trace. Plain mismatched
 * phrasings throughout.
 * Run: node tests/claim-hiccups-dec30-laneB.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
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

const hiccupPaper = {
  title: "Hiccup reflex pathways",
  abstract: "Eating quickly distends the stomach and irritates vagal pathways. The reflex arc then drives sudden diaphragm contractions and glottis closure.",
};
const hiccupAnswer = "## The short answer\n\n"
  + "Eating too fast stretches your stomach and irritates the nerves running past it [1]. "
  + "That irritation sets off a reflex that makes your diaphragm jerk [1]. "
  + "Your throat snaps shut right after the jerk, which makes the hic sound [1]. "
  + "It usually settles once the irritation calms down [1].";
const hiccupVerdict = JSON.stringify({ claims: [{
  sentence_index: 1, source_index: 1,
  quote: "Eating quickly distends the stomach and irritates vagal pathways",
  status: "supported", justification: "The abstract states the trigger.",
}] });

await test("race cap: no rest tier standing reserves a real retry window, not a dead slice", () => {
  assert.equal(typeof S.factCheckRaceCapMs, "function", "race cap helper missing");
  assert.ok(S.FACT_CHECK_RETRY_WINDOW_MS > 1200,
    "retry window does not clear the retry seat firing gate: " + S.FACT_CHECK_RETRY_WINDOW_MS);
  assert.equal(S.factCheckRaceCapMs(6000, []), 6000 - S.FACT_CHECK_RETRY_WINDOW_MS,
    "sole seat still capped at the dead 1000 ms slice");
  assert.ok(S.factCheckRaceCapMs(6000, []) >= 4200,
    "sole seat cap cut into the landed workers shape, stage 4056 on toast");
  assert.equal(S.factCheckRaceCapMs(6000, ["openrouter-fallback"]), 5000,
    "openrouter only rest pin from wave eight moved");
  assert.equal(S.factCheckRaceCapMs(6000, ["workers-ai", "openrouter"]), 3500,
    "a real rest tier lost its window");
  assert.equal(S.factCheckRaceCapMs(6000, [], { retryFunded: false }),
    S.FACT_CHECK_TIER_CAP_MS,
    "a retry the ledger cannot fund still taxed the only seat");
});

await test("hiccups shape: sole workers seat times out and the compact retry lands", async () => {
  const prompts = [];
  let calls = 0;
  const trace = [];
  const t0 = Date.now();
  const claims = await S.deepFactCheck(hiccupAnswer, [hiccupPaper],
    { GEMINI_KEY: "k",
      AI: { run: async (model, opts) => {
        calls++;
        prompts.push(opts.messages.map((m) => m.content).join("\n"));
        if (calls === 1) return new Promise(() => {});
        return { response: hiccupVerdict };
      } } },
    fakeLedger(4), trace, Date.now() + 6000,
    { synthesisModel: "gemini:gemini-3.5-flash-lite", ledgerReserveUnits: 1 });
  assert.ok(claims && claims.length === 1,
    "no verdict landed on the sole seat shape: " + JSON.stringify(trace));
  assert.equal(claims.checkTier, "workers-ai");
  assert.equal(calls, 2, "the compact retry never fired after the timeout");
  assert.ok(Date.now() - t0 < 6000, "retry landed outside the stage window");
  const retryInventory = (prompts[1].split("SOURCES")[0].match(/^\[\d+\] /gm) || []);
  assert.ok(retryInventory.length <= 2,
    "retry job was not compact: " + retryInventory.length + " claims");
  assert.match(prompts[1], /at most 15 words/,
    "compact retry still asks for full length quotes inside a short window");
  assert.ok(trace.some((t) => t.tier === "workers-ai" && t.outcome === "timeout"),
    "first timeout left the trace: " + JSON.stringify(trace));
  assert.ok(trace.some((t) => t.tier === "workers-ai-retry" && t.outcome === "ok"),
    "retry seat left no trace entry: " + JSON.stringify(trace));
});

await test("onion shape: sole mistral seat retry fires past the park its own timeout earned", async () => {
  const onionPaper = {
    title: "Onion tear chemistry",
    abstract: "Cutting onion cells mixes enzymes with sulfur compounds. The reaction releases a gas that reaches the eyes and triggers tears.",
  };
  const onionAnswer = "## The short answer\n\n"
    + "Chopping breaks the onion cells open and mixes things that were kept apart [1]. "
    + "That mix makes a gas that drifts up into your eyes [1]. "
    + "Your eyes water to wash the sting away [1]. "
    + "A sharper knife crushes fewer cells, so less gas gets made [1].";
  // One earlier timeout in this isolate: the checker timeout
  // is the second in a row and parks the leg, and the retry
  // seat exists for exactly that tier.
  S.recordLegOutcome("mistral:open-mistral-nemo", false,
    new Error("mistral:open-mistral-nemo: timed out"));
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url, opts) => {
    calls++;
    if (calls === 1) {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 30000);
        opts.signal.addEventListener("abort", () => {
          clearTimeout(timer);
          const err = new Error("The operation was aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    }
    return verdictBody([{
      sentence_index: 1, source_index: 1,
      quote: "Cutting onion cells mixes enzymes with sulfur compounds",
      status: "supported", justification: "The abstract states the mix.",
    }]);
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(onionAnswer, [onionPaper],
      { GEMINI_KEY: "k", MISTRAL_KEY: "k" },
      fakeLedger(4), trace, Date.now() + 6000,
      { synthesisModel: "gemini:gemini-3.5-flash-lite", ledgerReserveUnits: 1 });
    assert.ok(claims && claims.length === 1,
      "retry met the park its own first attempt earned: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "mistral");
    assert.equal(calls, 2, "mistral never got its compact second chance");
    assert.ok(trace.some((t) => t.tier === "mistral-retry" && t.outcome === "ok"),
      "retry seat left no trace entry: " + JSON.stringify(trace));
  } finally { globalThis.fetch = realFetch; }
});

await test("pins stay pinned", () => {
  assert.equal(S.FACT_CHECK_MAX_CLAIMS, 4);
  assert.equal(S.FACT_CHECK_REST_WINDOW_MS, 2500);
  assert.equal(S.FACT_CHECK_TIER_CAP_MS, 5500);
  assert.equal(S.factCheckRaceTierCapMs(6000, true), 3500);
});

console.log(`\nclaim-hiccups-dec30-laneB: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Lane B, answers wave six, Dec 30 2026. Base ad01f2d.
 * Wave five after draw: written 10 of 10, claim claims
 * present 5 of 10, missing eyes hiccups popcorn toast, and
 * the kids follow up cited two with claims 0. Plain asks:
 * why do my eyes water when I yawn, why do I get hiccups
 * when I eat fast, why does popcorn pop, why does bread
 * turn brown in the toaster, does melatonin help kids fall
 * asleep.
 * Run: node tests/claim-landing-dec30-laneB.mjs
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

await test("toast shape: central claim leads the inventory even when cited in place", () => {
  const answer = [
    "Bread is mostly starch and water held in a baked crumb [1].",
    "The surface dries first once the slice heats up [1].",
    "Sugars sit in the crust from the flour itself [2].",
    "Proteins from the flour sit beside those sugars [2].",
    "",
    "## The short answer",
    "",
    "Heat drives reactions between sugars and proteins in the dry crust, and those reactions make the brown color and toasted flavor [2].",
  ].join("\n");
  const inventory = S.buildClaimCheckInventory(answer);
  assert.ok(inventory.length >= 5, "inventory lost cited sentences");
  assert.equal(inventory[0].central, true,
    "central claim is not first, so the four claim cap can cut it: "
    + JSON.stringify(inventory.map((e) => [e.index, e.central])));
  assert.match(inventory[0].sentence, /brown color/);
  assert.deepEqual(inventory.map((e) => e.index),
    inventory.map((_, i) => i + 1), "indices not renumbered after the move");
});

await test("popcorn shape: a marker after the period still binds its sentence", () => {
  const answer = "## The short answer\n\n"
    + "Water inside the kernel turns to steam and pressure builds until the hull bursts. [1] "
    + "The starchy inside then puffs out and sets as it cools [2].";
  const inventory = S.buildClaimCheckInventory(answer);
  const first = inventory.find((e) => /pressure builds/.test(e.sentence));
  assert.ok(first, "first mechanism sentence missing: " + JSON.stringify(inventory));
  assert.deepEqual(first.citations, [1],
    "marker after the period left the claim uncited and unchecked");
});

await test("eyes shape: prompt claims renumber from one and map back", async () => {
  const paper = {
    title: "Tear production during yawning",
    abstract: "Yawning squeezes the tear glands and tears spread across the eye surface. Drainage through the tear ducts slows while the jaw is open.",
  };
  const answer = "## The short answer\n\n"
    + "Yawning squeezes the glands that make tears, so extra tears spill over the eye.\n\n"
    + "## What the research shows\n\n"
    + "The squeeze pushes tears across the surface of the eye [1]. "
    + "Drainage slows while the jaw stays open, so tears pool instead of leaving [1].";
  const prompts = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    prompts.push(JSON.parse(opts.body).messages.map((m) => m.content).join("\n"));
    return verdictBody([{
      sentence_index: 1, source_index: 1,
      quote: "Yawning squeezes the tear glands",
      status: "supported", justification: "The abstract states the squeeze.",
    }]);
  };
  try {
    const inventory = S.buildClaimCheckInventory(answer);
    assert.equal(inventory[0].central, true);
    assert.deepEqual(inventory[0].citations, [], "fixture central claim should be uncited");
    const trace = [];
    const claims = await S.deepFactCheck(answer, [paper],
      { GEMINI_KEY: "k" }, fakeLedger(5), trace, Date.now() + 6000,
      { inventory, synthesisModel: "groq:openai/gpt-oss-120b", ledgerReserveUnits: 1 });
    assert.ok(claims && claims.length === 1,
      "verdict on prompt claim one did not land: " + JSON.stringify(trace));
    assert.match(prompts[0], /CLAIM INVENTORY[\s\S]*\[1\] The squeeze pushes tears/,
      "prompt inventory does not renumber cited claims from one");
    assert.match(claims[0].claim, /squeeze pushes tears/);
    assert.equal(claims[0].answerSentenceIndex, inventory[1].index,
      "prompt position was not mapped back to the inventory index");
  } finally { globalThis.fetch = realFetch; }
});

await test("kids follow up shape: uncheckable citations do not spend the claim cap", async () => {
  const paper = {
    title: "Melatonin and sleep onset in children",
    abstract: "Melatonin shortened the time children took to fall asleep in the trials reviewed. Effects on total sleep time were smaller and less consistent.",
  };
  const answer = "## The short answer\n\n"
    + "Earlier papers described the hormone signal in detail [7]. "
    + "The dose timing in those papers varied a lot [8]. "
    + "Parents in one report noticed earlier bedtimes [7]. "
    + "The safety follow up in that report was short [8]. "
    + "Melatonin shortened the time children took to fall asleep in the trials [1].";
  const prompts = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    prompts.push(JSON.parse(opts.body).messages.map((m) => m.content).join("\n"));
    return verdictBody([{
      sentence_index: 1, source_index: 1,
      quote: "Melatonin shortened the time children took to fall asleep",
      status: "supported", justification: "The abstract states the result.",
    }]);
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(answer, [paper],
      { GEMINI_KEY: "k" }, fakeLedger(5), trace, Date.now() + 6000,
      { synthesisModel: "groq:openai/gpt-oss-120b", ledgerReserveUnits: 1 });
    assert.ok(claims && claims.length === 1,
      "no verdict landed: " + JSON.stringify(trace));
    assert.match(prompts[0], /\[1\] Melatonin shortened the time children/,
      "claims citing papers outside the shelf spent the four claim cap");
    assert.match(claims[0].claim, /Melatonin shortened/);
  } finally { globalThis.fetch = realFetch; }
});

await test("hiccups shape: quote punctuation and case do not unbind a verdict", () => {
  const paper = {
    title: "Hiccup reflex",
    abstract: "Gastric distension can trigger the body’s hiccup reflex through vagal afferents — a sudden phrenic discharge follows.",
  };
  assert.equal(S.quoteIsVerbatimInAbstract(
    "gastric distension can trigger the body's hiccup reflex", paper), true,
    "case and apostrophe shape unbound a verbatim quote");
  assert.equal(S.quoteIsVerbatimInAbstract(
    "vagal afferents - a sudden phrenic discharge", paper), true,
    "dash shape unbound a verbatim quote");
  assert.equal(S.quoteIsVerbatimInAbstract(
    "gastric distension cures the hiccup reflex", paper), false,
    "a changed word passed the quote test");
  assert.equal(S.quoteIsVerbatimInAbstract(
    "a sudden phrenic discharge ... gastric distension", paper), false,
    "reordered fragments passed the quote test");
});

await test("depth shape: a rest tier hedges into a slow race, repair seat stands", async () => {
  const paper = {
    title: "Popcorn popping",
    abstract: "Steam pressure builds inside the kernel until the hull ruptures. The starch expands and sets into the white flake.",
  };
  const answer = "## The short answer\n\n"
    + "Steam pressure builds inside the kernel until the hull bursts open [1]. "
    + "The starch then expands and sets into the white flake [1].";
  const verdict = JSON.stringify({ claims: [{
    sentence_index: 1, source_index: 1,
    quote: "Steam pressure builds inside the kernel",
    status: "supported", justification: "The abstract states the pressure step.",
  }] });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => new Promise((_, reject) => {
    const signal = opts && opts.signal;
    if (signal) signal.addEventListener("abort", () => {
      const err = new Error("The operation was aborted");
      err.name = "AbortError";
      reject(err);
    });
  });
  try {
    const ledger = fakeLedger(4);
    const trace = [];
    const claims = await S.deepFactCheck(answer, [paper],
      { GEMINI_KEY: "k", GROQ_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k",
        AI: { run: async () => ({ response: verdict }) } },
      ledger, trace, Date.now() + 2500,
      { synthesisModel: "gemini:gemini-3.5-flash-lite", ledgerReserveUnits: 1, hedgeMs: 30 });
    assert.ok(claims && claims.length === 1,
      "rest tier never got a real window behind the slow race: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "workers-ai");
    assert.ok(ledger.remaining() >= 1, "hedge spent the repair seat, remaining " + ledger.remaining());
  } finally { globalThis.fetch = realFetch; }
});

await test("seats and honest counts stay pinned", () => {
  assert.equal(S.FACT_CHECK_MAX_CLAIMS, 4);
  assert.equal(S.FACT_CHECK_REST_WINDOW_MS, 2500);
  assert.equal(S.factCheckRaceTierCapMs(6000, true), 3500);
  assert.equal(S.factCheckRaceSeats(4, 5, { reserveRepairSeat: true }), 2);
  const depth = S.citationDepthRetryPlan({
    citedBefore: 2, evidenceCount: 11,
    stageHealth: [{ name: "retrieval", ok: true }],
    ledgerRemaining: 8, msLeft: 20000, factCheckOn: true,
  });
  assert.equal(depth.fire, true);
  assert.equal(8 - depth.legCap, 5, "depth race leaves fewer than five checker units");
  assert.equal(S.factCheckCheckedClaimCount({
    mode: "terms", claims: [{ claim: "MT1", status: "unsupported" }],
  }), 0, "terms names count as checked claims");
  assert.match(src, /ledgerReserveUnits: \(!pinnedRescueAttempted \|\| earlyPinnedWon\)/,
    "handler repair reserve wiring moved");
});

console.log(`\nclaim-landing-dec30-laneB: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

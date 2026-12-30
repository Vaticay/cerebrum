/**
 * Lane D, answers wave eight Dec 30 2026. Base live 4ea1efc,
 * written 10 of 10. Wave seven legTrace still read daily cap,
 * rate limit, free limit and timeout on most draws, kids
 * server error, soda timeout parked. The synthesis waves park
 * dead legs, but the cascade stopped at the synthesis door:
 * the claim check tiers never read or wrote leg health, so a
 * Gemini or Mistral leg capped in synthesis refired seconds
 * later as a checker and an OpenRouter daily cap met its own
 * gated fallback in the same pool. Auxiliary stages honored
 * only long parks, so a rate limit or free limit park earned
 * in one stage refired in the next. The follow up resolver
 * retried its Gemini leg 1.5 seconds after a 429 and recorded
 * nothing. The evidence brief and the vision leg fired with
 * no park check at all.
 * Run: node tests/fleet-parking-cascade-dec30-laneD.mjs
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

const T0 = Date.now();
function fakeLedger(remaining) {
  return {
    remaining: () => remaining,
    spend: () => { remaining--; },
    spendBinding: () => { remaining--; },
  };
}
const paper = {
  title: "Soda bubbles and pressure",
  abstract: "Dissolved carbon dioxide leaves a soda as bubbles when the cap opens and the pressure over the drink falls.",
};
const answer = "## The short answer\n\n"
  + "Dissolved carbon dioxide leaves the soda as bubbles when the cap opens [1].";
const verdictBody = () => new Response(JSON.stringify({
  choices: [{ message: { content: JSON.stringify({ claims: [{
    sentence_index: 1, source_index: 1,
    quote: "Dissolved carbon dioxide leaves a soda as bubbles",
    status: "supported", justification: "The abstract states the mechanism.",
  }] }) } }],
}), { status: 200, headers: { "content-type": "application/json" } });
const httpBody = (status, body) => new Response(body, { status });

await test("aux cascade: every park class skips the next stage, not only long parks", () => {
  const cases = [
    ["gemini:gemini-3.5-flash-lite", { via: "gemini", model: "gemini-3.5-flash-lite" },
      "gemini:gemini-3.5-flash-lite: HTTP 429 . Rate limit exceeded", "rate-limit"],
    ["pollinations:openai-fast", { via: "pollinations", model: "openai-fast" },
      "pollinations:openai-fast: HTTP 402 . FREE_LIMIT", "free-limit"],
    ["mistral:open-mistral-nemo", { via: "mistral", model: "open-mistral-nemo" },
      "mistral:open-mistral-nemo: HTTP 429 . quota exceeded per day", "daily-cap"],
    ["gemini:gemini-3.8-flash", { via: "gemini", model: "gemini-3.8-flash" },
      "gemini:gemini-3.8-flash: HTTP 400 . contents rejected", "request-rejected"],
  ];
  for (const [label, leg, error, cls] of cases) {
    S.resetLegHealth();
    S.recordLegOutcome(label, false, error, T0);
    assert.equal(S.legParkInfo(label, T0 + 1000).parkClass, cls);
    assert.equal(S.auxLegParked(leg), true,
      cls + " park earned in one stage refires in the next auxiliary stage");
  }
  S.resetLegHealth();
  S.recordLegOutcome("@cf/openai/gpt-oss-20b", false, "@cf/openai/gpt-oss-20b: timed out", T0);
  S.recordLegOutcome("@cf/openai/gpt-oss-20b", false, "@cf/openai/gpt-oss-20b: timed out", T0 + 1);
  assert.equal(S.auxLegParked({ via: "workers-ai", cf: true, model: "@cf/openai/gpt-oss-20b" }), true,
    "repeated timeout park refires in an auxiliary stage");
  S.resetLegHealth();
  assert.equal(S.auxLegParked({ via: "gemini", model: "gemini-3.5-flash-lite" }), false,
    "a healthy leg reads parked");
});

await test("aux cascade: a capped first leg hands the stage to the next free leg", async () => {
  S.resetLegHealth();
  S.recordLegOutcome("gemini:gemini-3.5-flash-lite", false,
    "gemini:gemini-3.5-flash-lite: HTTP 429 . Rate limit exceeded", T0);
  const fired = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    fired.push(String(url));
    return new Response(JSON.stringify({
      choices: [{ message: { content: "expanded wording" } }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const legs = S.geminiThenOpenRouterLegs("gemini-key", "or-key");
    assert.deepEqual(legs.map((l) => l.via), ["gemini", "openrouter"],
      "auxiliary order is not Gemini first and OpenRouter last");
    assert.ok(legs.every((l) => l.via !== "groq"), "a Groq leg seats in an auxiliary stage");
    const txt = await S.auxChatText(legs, [{ role: "user", content: "why does soda fizz" }], 100, 1000, fakeLedger(5));
    assert.equal(txt, "expanded wording");
    assert.deepEqual(fired, ["https://openrouter.ai/api/v1/chat/completions"],
      "the rate limited Gemini leg refired instead of handing off: " + JSON.stringify(fired));
  } finally { globalThis.fetch = realFetch; S.resetLegHealth(); }
});

await test("claim cascade: legs capped in synthesis never refire as checkers", async () => {
  S.resetLegHealth();
  S.recordLegOutcome("gemini:gemini-3.5-flash-lite", false,
    "gemini:gemini-3.5-flash-lite: HTTP 429 . quota exceeded per day", T0);
  S.recordLegOutcome("mistral:open-mistral-nemo", false,
    "mistral:open-mistral-nemo: HTTP 429 . Rate limit exceeded", T0);
  const fired = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { fired.push(String(url)); return verdictBody(); };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(answer, [paper],
      { GEMINI_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k",
        AI: { run: async () => ({ response: JSON.stringify({ claims: [{
          sentence_index: 1, source_index: 1,
          quote: "Dissolved carbon dioxide leaves a soda as bubbles",
          status: "supported", justification: "The abstract states the mechanism.",
        }] }) }) } },
      fakeLedger(8), trace, Date.now() + 6000,
      { synthesisModel: "nvidia:meta/llama-3.3-70b-instruct", ledgerReserveUnits: 1 });
    assert.ok(claims && claims.length === 1, "no verdict landed: " + JSON.stringify(trace));
    assert.ok(!fired.some((u) => u.includes("generativelanguage")),
      "daily capped Gemini refired as a checker: " + JSON.stringify(fired));
    assert.ok(!fired.some((u) => u.includes("mistral")),
      "rate limited Mistral refired as a checker: " + JSON.stringify(fired));
    const parked = trace.filter((t) => t.outcome === "parked").map((t) => t.tier);
    assert.ok(parked.includes("gemini") && parked.includes("mistral"),
      "claim trace does not name the parked tiers honestly: " + JSON.stringify(trace));
  } finally { globalThis.fetch = realFetch; S.resetLegHealth(); }
});

await test("claim cascade: a checker cap parks the leg and its shared pool", async () => {
  S.resetLegHealth();
  const fired = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const model = JSON.parse(opts.body).model;
    fired.push(model);
    return httpBody(429, JSON.stringify({ error: {
      message: "Rate limit exceeded. " + "x".repeat(160) + " free models per day limit reached",
    } }));
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(answer, [paper],
      { OPENROUTER_KEY: "k" }, fakeLedger(8), trace, Date.now() + 6000,
      { synthesisModel: "nvidia:meta/llama-3.3-70b-instruct", ledgerReserveUnits: 0 });
    assert.equal(claims, null, "a capped pool produced a verdict");
    assert.equal(fired.length, 1,
      "the gated OpenRouter fallback refired into the daily capped pool: " + JSON.stringify(fired));
    assert.ok(S.bucketParkInfo("google/gemma-4-26b-a4b-it:free"),
      "the checker daily cap did not park the shared OpenRouter bucket for synthesis");
    assert.ok(trace.some((t) => t.tier === "openrouter-fallback" && t.outcome === "parked"),
      "fallback skip is not traced as parked: " + JSON.stringify(trace));
  } finally { globalThis.fetch = realFetch; S.resetLegHealth(); }
});

await test("claim order: independent free buckets race before OpenRouter last", async () => {
  S.resetLegHealth();
  const fired = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    fired.push(String(url));
    if (String(url).includes("openrouter")) return verdictBody();
    return httpBody(503, "service unavailable");
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(answer, [paper],
      { GEMINI_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k",
        AI: { run: async () => { throw new Error("timed out"); } } },
      fakeLedger(10), trace, Date.now() + 8000,
      { synthesisModel: "nvidia:meta/llama-3.3-70b-instruct", ledgerReserveUnits: 0 });
    assert.ok(claims && claims.length === 1, "no verdict landed: " + JSON.stringify(trace));
    const orAt = fired.findIndex((u) => u.includes("openrouter"));
    assert.ok(orAt > 0, "OpenRouter fired first in the claim cascade: " + JSON.stringify(fired));
    assert.equal(orAt, fired.length - 1,
      "a free bucket fired after OpenRouter: " + JSON.stringify(fired));
  } finally { globalThis.fetch = realFetch; S.resetLegHealth(); }
});

await test("repair roster: capped legs leave, OpenRouter and Groq never seat", () => {
  const labels = S.plannedRetryLabels({
    providerIds: ["gemini", "gemini2", "mistral", "nvidia", "pollinations", "groq", "groq2"],
    token: true, cfBound: true, freshLegs: true,
  });
  assert.ok(!labels.some((l) => l.startsWith("groq")), "Groq seats in a repair roster");
  assert.ok(!labels.some((l) => l.endsWith(":free")), "OpenRouter seats in a repair roster");
  const attempts = [
    { wave: 1, model: "gemini:gemini-3.8-flash", ok: false, error: "gemini:gemini-3.8-flash: HTTP 429 . quota per day [daily quota cap]" },
    { wave: 1, model: "pollinations:openai-fast", ok: false, error: "pollinations:openai-fast: HTTP 402 . FREE_LIMIT" },
    { wave: 1, model: "mistral:mistral-small-latest", ok: false, error: "mistral:mistral-small-latest: HTTP 429 . Rate limit exceeded" },
  ];
  const kept = S.excludeDeadRetryLabels(labels, attempts);
  for (const dead of attempts.map((a) => a.model)) {
    assert.ok(!kept.includes(dead), dead + " reseats in repair after its cap");
  }
  assert.ok(kept.length >= 3, "repair roster has no remaining free legs: " + JSON.stringify(kept));
});

await test("resolver, brief and vision: no stage refires a parked leg", () => {
  const resolver = src.slice(src.indexOf("async function llmResolveQuery"),
    src.indexOf("function buildConversationContext"));
  assert.ok(!resolver.includes("setTimeout(r, 1500)"),
    "resolver still retries the same Gemini leg 1.5 seconds after a 429");
  assert.ok(resolver.includes("auxLegParked") && resolver.includes("recordLegOutcome"),
    "resolver legs neither read nor write leg health");
  const vision = src.slice(src.indexOf("async function describeImage"),
    src.indexOf("preservation audit for resolved_query"));
  assert.ok(vision.includes("bucketParkInfo") && vision.includes("recordLegOutcome"),
    "vision leg fires into a parked OpenRouter pool and records nothing");
  const brief = src.slice(src.indexOf("const extractQuickCall"),
    src.indexOf("const startBrief"));
  assert.ok(brief.includes("legParkInfo") && brief.includes("recordLegOutcome"),
    "evidence brief refires a leg synthesis just capped");
  assert.ok(src.includes('p.id !== "groq" && p.id !== "groq2"'),
    "Groq activation filter is gone");
});

await test("trace counts: parked stamps never read as raced failures", () => {
  const sum = S.synthesisLegTraceSummary([
    { wave: 1, model: "gemini:gemini-3.8-flash", ok: false, ms: 40, error: "gemini:gemini-3.8-flash: HTTP 429 . quota per day" },
    { wave: 5, model: "gemini:gemini-3.8-flash", ok: false, ms: 0, parked: true, error: "parked (daily rate limit cap)" },
    { wave: "pinned", model: "gemini:gemini-3.8-flash", ok: false, ms: 0, parked: true, error: "parked (daily rate limit cap)" },
    { wave: 3, model: "google/gemma-4-26b-a4b-it:free", ok: false, ms: 0, parked: true, bucketParked: true, error: "parked (daily rate limit cap (shared provider bucket))" },
  ]);
  assert.equal(sum.raced, 1, "parked stamps counted as raced legs");
  assert.equal(sum.failed, 1);
  assert.equal(sum.parked, 3);
  assert.equal(sum.byClass["daily-cap"], 1,
    "one capped leg counted as several daily cap failures");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

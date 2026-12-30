/**
 * Lane C, answers wave seven Dec 30 2026. Base de6be98.
 * OpenRouter free pool is 50 a day, last resort only. Groq route
 * closed Nov 29. Audit found OpenRouter racing wave 1 and wave 2,
 * Groq rows leading the compat roster, a paid OpenRouter model in
 * simplify, and retired document models refiring unparked.
 * Run: node tests/openrouter-last-leg-dec30-laneC.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const D = await import(join(root, "functions/api/document.js"));
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");
const docSrc = readFileSync(join(root, "functions/api/document.js"), "utf8");
const simplifySrc = readFileSync(join(root, "functions/api/simplify.js"), "utf8");
const convSrc = readFileSync(join(root, "functions/lib/conversation.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}
const T0 = 1700000000000;
const slice = (from, to) => {
  const a = src.indexOf(from);
  assert.ok(a >= 0, "missing marker " + from);
  const b = to ? src.indexOf(to, a + from.length) : src.length;
  assert.ok(b > a, "missing end marker " + to);
  return src.slice(a, b);
};

await test("free suffix only: helper, roster, and every OpenRouter call site guard", () => {
  assert.equal(typeof S.isOpenRouterFreeModel, "function", "isOpenRouterFreeModel not exported");
  assert.equal(S.isOpenRouterFreeModel("google/gemma-4-31b-it:free"), true);
  assert.equal(S.isOpenRouterFreeModel("google/gemini-2.5-flash"), false, "paid model passes suffix check");
  assert.equal(S.isOpenRouterFreeModel("google/gemini-2.5-flash:free "), false, "trailing space passes");
  assert.equal(S.isOpenRouterFreeModel(""), false);
  assert.ok(Array.isArray(S.OR_FREE_MODELS) && S.OR_FREE_MODELS.length > 0, "OR_FREE_MODELS not exported");
  for (const m of S.OR_FREE_MODELS) assert.ok(S.isOpenRouterFreeModel(m), "non free roster model " + m);
  assert.ok(!simplifySrc.includes('"google/gemini-2.5-flash"'), "simplify still calls a paid OpenRouter model");
  assert.ok(simplifySrc.includes(":free"), "simplify has no free model");
  assert.ok(convSrc.includes("endsWith(':free')") || convSrc.includes('endsWith(":free")'),
    "conversation env model override can name a paid model");
  assert.ok(!convSrc.includes("api.groq.com"), "conversation still fires the closed Groq route");
  const callOR = slice("const callORInner = async", "Commit 86 . MORE PROVIDERS");
  assert.ok(callOR.indexOf("isOpenRouterFreeModel(model)") >= 0
    && callOR.indexOf("isOpenRouterFreeModel(model)") < callOR.indexOf("fetch("),
    "synthesis callOR fetches before the free suffix check");
  assert.ok(docSrc.includes('endsWith(":free")') || docSrc.includes("endsWith(':free')"),
    "document callOR has no free suffix check");
});

await test("groq closed: retry roster never seats groq or OpenRouter", () => {
  const labels = S.plannedRetryLabels({
    providerIds: ["groq", "groq2", "gemini", "gemini2", "mistral", "nvidia", "pollinations"],
    token: true, cfBound: true, freshLegs: true,
  });
  assert.ok(!labels.some((l) => l.startsWith("groq")), "groq seated in retry: " + labels.join(","));
  assert.ok(!labels.some((l) => l.endsWith(":free")), "OpenRouter seated in repair retry: " + labels.join(","));
  assert.equal(labels[0], "gemini:gemini-3.8-flash", "retry does not lead with Gemini: " + labels.join(","));
  assert.ok(labels.indexOf("pollinations:openai-fast") > labels.indexOf("mistral:mistral-small-latest"),
    "pollinations seats ahead of mistral");
  assert.equal(new Set(labels).size, labels.length, "duplicate retry labels");
});

await test("synthesis order: no OpenRouter or Groq in waves 1 and 2, one last leg in bulletproof and rescue", () => {
  const providers = slice("const PROVIDERS = [", "const activeProviders");
  assert.ok(!/^\s*\{ id: "groq"/m.test(providers), "groq provider row still active");
  assert.ok(!/^\s*\{ id: "groq2"/m.test(providers), "groq2 provider row still active");
  const active = slice("const activeProviders = PROVIDERS.filter", "const callCompat =");
  assert.ok(active.includes('"groq"') && active.includes('"groq2"'),
    "activeProviders has no closed Groq defense if a row returns");
  const wave1 = slice("const wave1Calls = fireWaveLegs([", "const w1Grace");
  assert.ok(!wave1.includes("callOR"), "wave 1 still burns the OpenRouter pool");
  assert.ok(wave1.includes("compatLegDescriptors(1"), "wave 1 lost compat legs");
  assert.ok(wave1.includes("CF_WAVE1"), "wave 1 lost Workers AI");
  const wave2 = slice("const wave2Calls = !wave2WindowViable", "if (wave2Calls.length > 0)");
  assert.ok(!wave2.includes("callOR"), "wave 2 still burns the OpenRouter pool");
  const bullet = slice("const bulletproofLegs = fireWaveLegs([", "const w3Grace");
  assert.equal((bullet.match(/callOR\(/g) || []).length, 1, "bulletproof races more than one OpenRouter leg");
  assert.ok(bullet.indexOf("compatLegDescriptors(3") < bullet.indexOf("callOR("), "OpenRouter ahead of compat in bulletproof");
  assert.ok(bullet.indexOf("workers-ai") < bullet.indexOf("callOR("), "OpenRouter ahead of Workers AI in bulletproof");
  assert.ok(!bullet.includes("isProSearch ? [OR_FREE_MODELS[2]"), "pro bulletproof still races two OpenRouter names");
  const rescue = slice("const rescueDescriptors = !rescueViable", "const rescuePlan = planWaveLegs");
  assert.ok(!rescue.includes("groq"), "rescue still seats Groq");
  assert.equal((rescue.match(/callOR\(/g) || []).length, 1, "rescue races more than one OpenRouter leg");
  assert.ok(rescue.indexOf("CF_WAVE1[0]") < rescue.indexOf("callOR("), "OpenRouter ahead of Workers AI in rescue");
  const roster = slice("const rescueRosterLabels =", "const rescuePreferredLabel");
  assert.ok(roster.indexOf("activeProviders.flatMap") < roster.indexOf("OR_FREE_MODELS"),
    "delayed roster lists OpenRouter before compat");
  assert.ok(!roster.includes("OR_FREE_MODELS.map"), "delayed roster seats the whole OpenRouter catalog");
  assert.ok(!src.includes('preferredLabel: activeProviders.some((p) => p.id === "groq")'),
    "delayed or sweep still prefers Groq");
});

await test("aux order: validation, concept and fact check put OpenRouter last and never fire Groq", () => {
  const concept = slice("export async function defaultConceptGroupCall", "export async function llmConceptGroups");
  assert.ok(!concept.includes("api.groq.com"), "concept expansion still fires Groq");
  assert.ok(concept.indexOf('via: "gemini"') >= 0
    && concept.indexOf('via: "gemini"') < concept.indexOf('via: "openrouter"'),
    "concept expansion leads with OpenRouter");
  const validation = slice("export async function defaultValidationCall", "export function finalizeValidationHealth");
  assert.ok(!validation.includes("api.groq.com"), "validation still fires Groq");
  assert.ok(validation.indexOf('via: "gemini"') < validation.indexOf('via: "openrouter"'),
    "validation leads with OpenRouter and burns the pool before synthesis");
  assert.ok(validation.indexOf('via: "workers-ai"') < validation.indexOf('via: "openrouter"'),
    "validation puts OpenRouter ahead of Workers AI");
  const resolver = slice("async function llmResolveQuery", "function buildConversationContext");
  assert.ok(!resolver.includes("api.groq.com"), "resolver still fires Groq");
  assert.ok(resolver.indexOf('"gemini"') < resolver.indexOf('"openrouter"'),
    "resolver leads with OpenRouter");
  const fireOrder = src.match(/const fireOrder = \[([^\]]+)\]/);
  assert.ok(fireOrder, "fact check fireOrder missing");
  assert.ok(!fireOrder[1].includes('"groq"'), "fact check still seats Groq");
  assert.ok(fireOrder[1].indexOf('"workers-ai"') < fireOrder[1].indexOf('"openrouter"'),
    "fact check puts OpenRouter ahead of Workers AI");
});

await test("aux behavior: Gemini answers first and OpenRouter never fetches", async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  S.resetLegHealth();
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return { ok: true, json: async () => ({ choices: [{ message: { content: "gemini text" } }] }) };
  };
  try {
    const legs = S.geminiThenOpenRouterLegs("gemini-test-key", "openrouter-test-key");
    assert.deepEqual(legs.map((l) => l.via), ["gemini", "openrouter"]);
    assert.equal(await S.auxChatText(legs, [{ role: "user", content: "q" }], 100, 1000), "gemini text");
    assert.equal(calls.length, 1, "OpenRouter fetched after Gemini answered");
    assert.ok(calls[0].includes("generativelanguage.googleapis.com"));
    calls.length = 0;
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      if (String(url).includes("generativelanguage")) {
        return { ok: false, status: 429, text: async () => "rate limit" };
      }
      return { ok: true, json: async () => ({ choices: [{ message: { content: "openrouter text" } }] }) };
    };
    assert.equal(await S.auxChatText(legs, [{ role: "user", content: "q" }], 100, 1000), "openrouter text");
    assert.equal(calls.length, 2, "OpenRouter did not answer as the last leg");
    assert.ok(calls[1].includes("openrouter.ai"));
  } finally {
    globalThis.fetch = realFetch;
    S.resetLegHealth();
  }
});

await test("dead free models park and do not refire in aux, delayed or sweep seats", () => {
  S.resetLegHealth();
  const gone = "google/gemma-4-31b-it:free: HTTP 404 . {\"error\":{\"message\":\"This model is unavailable for free\"}}";
  S.recordLegOutcome("google/gemma-4-31b-it:free", false, gone, Date.now());
  assert.equal(S.auxLegParked({ via: "openrouter", model: "google/gemma-4-31b-it:free" }), true,
    "aux leg refires a model gone leg the store already parked");
  const attempts = [
    { wave: 1, model: "gemini:gemini-3.8-flash", ok: false, error: "gemini:gemini-3.8-flash: HTTP 503 . unavailable" },
    { wave: 3, model: "google/gemma-4-26b-a4b-it:free", ok: false, error: "google/gemma-4-26b-a4b-it:free: HTTP 404 . unavailable for free" },
  ];
  const roster = ["gemini:gemini-3.8-flash", "mistral:mistral-small-latest",
    "@cf/openai/gpt-oss-20b", "pollinations:openai-fast", "google/gemma-4-26b-a4b-it:free"];
  const sweep = S.planFinalSweep(attempts, { nowMs: T0, requestDeadlineMs: T0 + 19000, rosterLabels: roster });
  assert.equal(sweep.action, "fire");
  assert.ok(!sweep.chosen.some((l) => l.endsWith(":free")),
    "sweep seats OpenRouter ahead of live buckets or reseats the gone model: " + sweep.chosen.join(","));
  S.resetLegHealth();
  const daily = "google/gemma-4-26b-a4b-it:free: HTTP 429 . per-day free limit";
  S.recordLegOutcome("google/gemma-4-26b-a4b-it:free", false, daily, T0);
  assert.ok(S.bucketParkInfo("google/gemma-4-31b-it:free", T0 + 1000),
    "daily cap does not park the shared OpenRouter bucket");
  S.resetLegHealth();
});

await test("document fleet: retired names out, gone models park, one OpenRouter name races", () => {
  for (const dead of ["gemini-2.0-flash-exp", "deepseek-chat-v3-0324", "qwen-2.5-72b", "llama-3.3-70b-instruct:free"]) {
    assert.ok(!docSrc.includes(dead), "document roster still names retired model " + dead);
  }
  assert.equal(D.classifyDocLegFailure(new Error("m:free: HTTP 404 . unavailable for free")), "model-gone");
  assert.equal(D.classifyDocLegFailure(new Error("m:free: HTTP 403 . only available on another plan")), "model-restricted");
  const rosterStart = docSrc.indexOf("const CHUNK_PROVIDERS");
  const roster = docSrc.slice(rosterStart, docSrc.indexOf("export const DOC_LEG_PARK_DAILY_CAP_MS", rosterStart));
  assert.equal((roster.match(/:free"/g) || []).length, 2,
    "document races a catalog of same bucket names: " + roster);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

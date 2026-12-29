import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");
const S = await import(join(root, "functions/api/search.js"));
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Lane D, next5 Dec 22 2026. Fact check live verification on
   983a3b4. Probes in probesD: written answers arrived with the
   stage admitted and ledger held, and every tier still failed.
   Traces: gemini excluded when it wrote the answer, workers ai
   timeout, openrouter http 429 on both validate models. The
   parent q03 trace adds gemini timeout at its fraction cap.
   Fraction arithmetic cut gemini to 1500 ms of the 6000 ms
   stage (counting the unconfigured second key as a tier) and
   workers ai to about 2000 ms, for a prompt carrying the whole
   answer, every cited claim, verbatim quotes, and two sentence
   justifications at 1400 tokens. */

const PAPER = {
  title: "Honey and cough in children",
  abstract: "Honey reduced cough frequency in children in a randomized trial. Parents reported better sleep after honey.",
};
const ANSWER = "Honey reduced cough frequency in children [1]. Parents reported better sleep after honey [1].";
const VERDICT = { claims: [{
  claim: "Honey reduced cough frequency in children",
  sentence_index: 1, source_index: 1,
  quote: "Honey reduced cough frequency in children",
  status: "supported", justification: "The abstract states it directly.",
}] };
function chatRes(obj) {
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(obj) } }] }),
    { status: 200, headers: { "Content-Type": "application/json" } });
}

await test("a tier gets its own real cap inside the stage, not a fraction of it", () => {
  assert.equal(S.factCheckTierBudgetMs(6000, 4, 3000), 3000,
    "gemini still cut to a fraction of the stage");
  assert.equal(S.factCheckTierBudgetMs(6000, 3, 3500), 3500,
    "workers ai still cut to a fraction of the stage");
  assert.equal(S.factCheckTierBudgetMs(2000, 3, 3500), 2000,
    "a tier may not outlive the stage deadline");
  assert.equal(S.factCheckTierBudgetMs(6000, 1, 4000), 4000);
  assert.equal(S.factCheckTierBudgetMs(null, 4, 3000), 3000);
});

await test("a checker verdict arriving at 2.6 seconds lands inside the 6 second stage", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, 2600);
      if (opts && opts.signal) opts.signal.addEventListener("abort", () => {
        clearTimeout(t);
        const e = new Error("The operation was aborted"); e.name = "AbortError"; reject(e);
      });
    });
    return chatRes(VERDICT);
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(ANSWER, [PAPER],
      { GEMINI_KEY: "k" }, null, trace, Date.now() + 6000, {});
    assert.ok(claims && claims.length === 1,
      "a 2.6s verdict died at the fraction cap: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "gemini");
  } finally { globalThis.fetch = realFetch; }
});

await test("when gemini wrote the answer a groq tier checks it on its own pool", async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url: String(url), body: JSON.parse(opts.body) });
    return chatRes(VERDICT);
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(ANSWER, [PAPER],
      { GEMINI_KEY: "k", GROQ_KEY: "k", OPENROUTER_KEY: "k" },
      null, trace, Date.now() + 6000,
      { synthesisModel: "gemini:gemini-3.5-flash-lite" });
    assert.ok(claims && claims.length === 1, "no tier landed: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "groq", "the groq tier did not land the check");
    assert.ok(calls[0].url.includes("api.groq.com"), "first checker fetch was not groq: " + calls[0].url);
    assert.equal(calls[0].body.model, "openai/gpt-oss-20b");
    assert.ok(trace.some((t) => t.tier === "gemini" && t.outcome === "excluded"),
      "gemini exclusion not traced");
    assert.ok(trace.some((t) => t.tier === "groq" && t.outcome === "ok"),
      "groq ok not traced: " + JSON.stringify(trace));
  } finally { globalThis.fetch = realFetch; }
});

await test("a groq written answer is never checked by the groq family", async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => { calls.push(String(url)); return chatRes(VERDICT); };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(ANSWER, [PAPER],
      { GROQ_KEY: "k", OPENROUTER_KEY: "k" },
      null, trace, Date.now() + 6000,
      { synthesisModel: "groq:openai/gpt-oss-120b" });
    assert.ok(claims && claims.length === 1, "no tier landed: " + JSON.stringify(trace));
    assert.ok(!calls.some((u) => u.includes("api.groq.com")),
      "the excluded groq tier fired");
    assert.ok(trace.some((t) => t.tier === "groq" && t.outcome === "excluded"),
      "groq exclusion not traced: " + JSON.stringify(trace));
  } finally { globalThis.fetch = realFetch; }
});

await test("the checker prompt verdicts at most four cited claims and says so in counts", async () => {
  const many = Array.from({ length: 10 }, (_, i) =>
    `Finding number ${i + 1} about honey and cough was reported clearly [1].`).join(" ");
  const realFetch = globalThis.fetch;
  let prompt = "";
  globalThis.fetch = async (url, opts) => {
    prompt = JSON.parse(opts.body).messages.map((m) => m.content).join("\n");
    return chatRes(VERDICT);
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(many, [PAPER],
      { GEMINI_KEY: "k" }, null, trace, Date.now() + 6000, {});
    assert.ok(claims, "no verdict landed: " + JSON.stringify(trace));
    const inventoryLines = prompt.split("\n").filter((l) => /^\[\d+\] Finding number/.test(l));
    assert.ok(inventoryLines.length <= 4,
      "prompt still carries every claim: " + inventoryLines.length);
    assert.ok(inventoryLines.length >= 1, "prompt carries no claims");
    assert.equal(claims.inventoryTotal, 10,
      "inventory total must stay the full count so checked of total stays honest");
  } finally { globalThis.fetch = realFetch; }
});

await test("checker output ask is small enough to finish inside a tier cap", () => {
  assert.ok(!/max_tokens: 1400/.test(src), "checker still asks for 1400 tokens");
  assert.ok(!/two sentences at most/.test(src),
    "prompt still demands two sentence justifications per claim");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

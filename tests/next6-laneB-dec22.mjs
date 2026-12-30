import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");
const S = await import(join(root, "functions/api/search.js"));
let passed = 0; const failures = [];
// Fresh isolate per fixture: checker caps park legs now (wave eight Lane D).
async function test(name, fn) { S.resetLegHealth(); try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Lane B, next6 Dec 22 2026. Fact check actually running live.
   Parent probes after the next5 ship (61aca40) still read claim
   check did not run, tiers failed, stage 6000 ms and 3565 ms.
   This lane probes are in probesB beside the report. The wall
   in code: tiers ran one after another inside one 6000 ms
   window, each capped at 3000 to 4000 ms, so one slow tier ate
   half the window and the tiers behind it got leftovers or a
   spent ledger. The checker also had no tier on the Mistral
   bucket synthesis already uses, the prompt carried the whole
   answer on top of the claim inventory and the cited abstracts,
   and the output repeated every claim back. */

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
  return new Response(JSON.stringify({ choices: [{ message: { content: typeof obj === "string" ? obj : JSON.stringify(obj) } }] }),
    { status: 200, headers: { "Content-Type": "application/json" } });
}
function hangUntilAbort(opts) {
  return new Promise((_, reject) => {
    if (opts && opts.signal) opts.signal.addEventListener("abort", () => {
      const e = new Error("The operation was aborted"); e.name = "AbortError"; reject(e);
    });
  });
}

await test("a slow first tier does not block the next independent tier", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes("generativelanguage")) return hangUntilAbort(opts);
    if (u.includes("api.groq.com")) {
      await new Promise((r) => setTimeout(r, 300));
      return chatRes(VERDICT);
    }
    return new Response("limited", { status: 429 });
  };
  try {
    const trace = [];
    const t0 = Date.now();
    const claims = await S.deepFactCheck(ANSWER, [PAPER],
      { GEMINI_KEY: "k", GROQ_KEY: "k", OPENROUTER_KEY: "k" },
      null, trace, Date.now() + 6000, {});
    const elapsed = Date.now() - t0;
    assert.ok(claims && claims.length === 1, "no tier landed: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "groq");
    assert.ok(elapsed < 2500,
      "the check waited on the slow first tier for " + elapsed + " ms instead of racing the next bucket");
    assert.ok(trace.some((t) => t.tier === "groq" && t.outcome === "ok"),
      "groq ok not traced: " + JSON.stringify(trace));
  } finally { globalThis.fetch = realFetch; }
});

await test("a verdict slower than the old 3 second cap still lands inside the stage", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, 4200);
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
      "a 4.2s verdict died at a cap below proven synthesis latency: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "gemini");
  } finally { globalThis.fetch = realFetch; }
});

await test("the mistral bucket synthesis uses can check when gemini is capped and groq wrote it", async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    calls.push({ url: u, body: JSON.parse(opts.body) });
    if (u.includes("generativelanguage")) return new Response("limited", { status: 429 });
    if (u.includes("api.mistral.ai")) return chatRes(VERDICT);
    return new Response("limited", { status: 429 });
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(ANSWER, [PAPER],
      { GEMINI_KEY: "k", GROQ_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k" },
      null, trace, Date.now() + 6000,
      { synthesisModel: "groq:openai/gpt-oss-120b" });
    assert.ok(claims && claims.length === 1, "no tier landed: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "mistral", "the mistral tier did not land the check");
    const mistralCall = calls.find((c) => c.url.includes("api.mistral.ai"));
    assert.ok(mistralCall, "mistral was never called: " + JSON.stringify(calls.map((c) => c.url)));
    assert.equal(mistralCall.body.model, "open-mistral-nemo");
    assert.ok(!calls.some((c) => c.url.includes("api.groq.com")), "the excluded groq tier fired");
  } finally { globalThis.fetch = realFetch; }
});

await test("real reply shapes parse: string indices, no claim repeat, truncated tail, content parts", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ message: { content: [
      { type: "text", text: "{\"claims\":[{\"sentence_index\":\"1\",\"source_index\":\"[1]\",\"quote\":\"Honey reduced cough frequency in children\",\"status\":\"Supported\",\"justification\":\"The abstract states it directly.\"},{\"sentence_index\":2,\"source_index\":1,\"quote\":\"Parents reported better sleep\",\"status\":\"supported\",\"justification\":\"Stated.\"},{\"sentence_index\":2,\"sta" },
    ] } }],
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const trace = [];
    const claims = await S.deepFactCheck(ANSWER, [PAPER],
      { GEMINI_KEY: "k" }, null, trace, Date.now() + 6000, {});
    assert.ok(claims && claims.length >= 1,
      "a real shaped reply did not parse: " + JSON.stringify(trace));
    assert.equal(claims[0].sourceIndex, 1, "string source index was not read");
    assert.equal(claims[0].answerSentenceIndex, 1, "string sentence index was not read");
    assert.ok(/Honey reduced cough/.test(claims[0].claim),
      "claim text was not filled from the inventory: " + JSON.stringify(claims[0]));
  } finally { globalThis.fetch = realFetch; }
});

await test("the checker prompt carries the inventory and cited papers, not the whole answer again", async () => {
  const filler = "Uncited background sentence about beekeeping history and hive design. ".repeat(60);
  const answer = ANSWER + " " + filler;
  const realFetch = globalThis.fetch;
  let prompt = ""; let maxTokens = null;
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    prompt = body.messages.map((m) => m.content).join("\n");
    maxTokens = body.max_tokens;
    return chatRes(VERDICT);
  };
  try {
    const trace = [];
    const claims = await S.deepFactCheck(answer, [PAPER],
      { GEMINI_KEY: "k" }, null, trace, Date.now() + 6000, {});
    assert.ok(claims, "no verdict landed: " + JSON.stringify(trace));
    assert.ok(!prompt.includes("beekeeping history"),
      "the prompt still carries uncited answer text the checker never verdicts");
    assert.ok(prompt.length < 9000, "checker prompt still oversized: " + prompt.length);
    assert.ok(maxTokens <= 700, "checker output ask still oversized: " + maxTokens);
  } finally { globalThis.fetch = realFetch; }
});

await test("when every tier fails the result is honestly no check, with each tier named", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("limited", { status: 429 });
  try {
    const trace = [];
    const claims = await S.deepFactCheck(ANSWER, [PAPER],
      { GEMINI_KEY: "k", GROQ_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k" },
      null, trace, Date.now() + 6000,
      { synthesisModel: "mistral:open-mistral-nemo" });
    assert.equal(claims, null, "a failed check was dressed as a verdict");
    assert.ok(!trace.some((t) => t.outcome === "ok"), "a tier claims ok: " + JSON.stringify(trace));
    for (const tier of ["gemini", "groq", "mistral", "openrouter"]) {
      assert.ok(trace.some((t) => t.tier === tier),
        tier + " outcome not named in trace: " + JSON.stringify(trace));
    }
    assert.ok(trace.some((t) => t.tier === "mistral" && t.outcome === "excluded"),
      "mistral exclusion not traced: " + JSON.stringify(trace));
  } finally { globalThis.fetch = realFetch; }
});

await test("the race spends no more ledger units than the ledger holds", async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url, opts) => { calls++; return hangUntilAbort(opts); };
  try {
    let remaining = 1;
    const ledger = {
      remaining: () => remaining,
      spend: () => { remaining--; },
      spendBinding: () => { remaining--; },
    };
    const trace = [];
    const claims = await S.deepFactCheck(ANSWER, [PAPER],
      { GEMINI_KEY: "k", GROQ_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k" },
      ledger, trace, Date.now() + 1500, {});
    assert.equal(claims, null);
    assert.equal(calls, 1, "the race fired " + calls + " tiers on a one unit ledger");
    assert.ok(trace.some((t) => t.outcome === "budget"),
      "unfunded tiers not named as budget: " + JSON.stringify(trace));
  } finally { globalThis.fetch = realFetch; }
});

await test("synthesis stays funded first and the stage window is unchanged", () => {
  assert.equal(S.FACT_CHECK_RESERVE_MS, 6000);
  assert.equal(S.factCheckRescueAllowance(10, true), 7,
    "the rescue reserve for the check changed");
  assert.ok(src.includes("factCheckStageWindow(Date.now(), requestDeadline)"),
    "the stage window wiring moved");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

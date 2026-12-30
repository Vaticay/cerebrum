/**
 * Always answers (2026-11-29): the guarantee that a question ends
 * in a written answer, a working state, or an honest labeled
 * fallback, never in a dead end message.
 *
 * Pins:
 *  - planFinalSweep fires on the pure outage set (every primary
 *    leg answering 503 or timing out) that planDelayedRescue
 *    stands down on, seats bucket independent legs, waits one
 *    bounded beat, excludes daily cap and model restriction legs,
 *    and stands down by name when a retry cannot fit before the
 *    rescue deadline.
 *  - The forced failure drill: an end to end onRequest run where
 *    Groq, Gemini, Mistral, NVIDIA, and OpenRouter all answer 503
 *    and Workers AI throws, for the first stretch of the cascade,
 *    and a written AI answer still comes out once a leg recovers
 *    deep in the cascade. Before this lane, that run shipped the
 *    extractive tier.
 *  - Source pins: the catalogued dead end strings are gone from
 *    the ask and answer path, server and client, and the client's
 *    automatic retry machinery is present in the ask funnel.
 *
 * Run with: node tests/always-answers-nov29.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const searchSrc = readFileSync(join(root, "functions/api/search.js"), "utf8");
const appSrc = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const {
  planFinalSweep, planDelayedRescue, classifyLegFailure, resetLegHealth,
  DELAYED_RESCUE_OVERRUN_MS, FINAL_SWEEP_WAIT_MS,
  onRequest, createSubrequestLedger,
} = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

// ── the planner ────────────────────────────────────────────────

const ROSTER = [
  "groq:openai/gpt-oss-120b",
  "groq:openai/gpt-oss-20b",
  "mistral:mistral-small-latest",
  "gemini:gemini-3.5-flash-lite",
  "@cf/meta/llama-3.3-70b-fp8-fast",
  "deepseek/deepseek-chat-v3.1:free",
];
const OUTAGE_ATTEMPTS = [
  { wave: 1, model: "groq:openai/gpt-oss-120b", ok: false, error: "HTTP 503 from provider" },
  { wave: 1, model: "groq:openai/gpt-oss-20b", ok: false, error: "HTTP 503 from provider" },
  { wave: 1, model: "mistral:mistral-small-latest", ok: false, error: "HTTP 503 from provider" },
  { wave: 2, model: "gemini:gemini-3.5-flash-lite", ok: false, error: "HTTP 503 from provider" },
  { wave: 2, model: "@cf/meta/llama-3.3-70b-fp8-fast", ok: false, error: "leg timed out after 3000ms" },
];

await test("the outage classes are transient, not caps", () => {
  assert.equal(classifyLegFailure("HTTP 503 from provider"), "server-error");
  assert.equal(classifyLegFailure("leg timed out after 3000ms"), "timeout");
  assert.equal(classifyLegFailure("Quota per day exhausted for this model"), "daily-cap");
});

await test("the delayed rescue stands down on the pure outage set (the gap)", () => {
  resetLegHealth();
  const plan = planDelayedRescue(OUTAGE_ATTEMPTS, {
    rosterLabels: ROSTER,
    preferredLabel: "groq:openai/gpt-oss-120b",
    nowMs: Date.now(),
    requestDeadlineMs: Date.now() + 19000,
  });
  assert.equal(plan.action, "skip", "the delayed rescue fired on an outage set: " + JSON.stringify(plan));
});

await test("the final sweep fires on that same outage set, bucket independent", () => {
  resetLegHealth();
  const now = Date.now();
  const plan = planFinalSweep(OUTAGE_ATTEMPTS, {
    rosterLabels: ROSTER,
    preferredLabel: "groq:openai/gpt-oss-120b",
    nowMs: now,
    requestDeadlineMs: now + 19000,
  });
  assert.equal(plan.action, "fire", "the sweep stood down on the outage set: " + JSON.stringify(plan));
  assert.equal(plan.waitMs, FINAL_SWEEP_WAIT_MS, "the sweep wait is not the bounded beat");
  assert.ok(plan.chosen.length >= 2 && plan.chosen.length <= 3, "the sweep seats two or three legs: " + plan.chosen.join(", "));
  assert.equal(plan.chosen[0], "groq:openai/gpt-oss-120b", "the proven leg does not take the first seat");
});

await test("the sweep excludes daily capped legs and stands down when only caps remain", () => {
  resetLegHealth();
  const capAttempts = [
    { wave: 1, model: "groq:openai/gpt-oss-120b", ok: false, error: "Quota per day exhausted for this model" },
    { wave: 1, model: "groq:openai/gpt-oss-20b", ok: false, error: "Quota per day exhausted for this model" },
  ];
  const plan = planFinalSweep(capAttempts, {
    rosterLabels: ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b"],
    preferredLabel: "groq:openai/gpt-oss-120b",
    nowMs: Date.now(),
    requestDeadlineMs: Date.now() + 19000,
  });
  assert.equal(plan.action, "skip");
  assert.equal(plan.reason, "no eligible leg");
});

await test("the sweep stands down by name when a retry cannot fit", () => {
  resetLegHealth();
  const now = Date.now();
  const plan = planFinalSweep(OUTAGE_ATTEMPTS, {
    rosterLabels: ROSTER,
    preferredLabel: "groq:openai/gpt-oss-120b",
    nowMs: now + 19000 + DELAYED_RESCUE_OVERRUN_MS,
    requestDeadlineMs: now + 19000,
  });
  assert.equal(plan.action, "skip");
  assert.equal(plan.reason, "retry does not fit");
});

await test("the sweep stands down silently when nothing was attempted", () => {
  const plan = planFinalSweep([], {
    rosterLabels: ROSTER,
    nowMs: Date.now(),
    requestDeadlineMs: Date.now() + 19000,
  });
  assert.equal(plan.action, "skip");
  assert.equal(plan.summary, null);
});

// ── source pins: the dead ends are gone ────────────────────────

await test("the server ask path carries no dead end string", () => {
  for (const banned of [
    "Search is busy right now",
    "Too many requests. Wait a moment and try again.",
    "Give it a few seconds and try again.",
    "Slow down and try again.",
    "Couldn't process that follow-up. Try again",
    "Retry as a normal search",
    "please try again in a moment",
  ]) {
    assert.ok(!searchSrc.includes(banned), "server still carries: " + banned);
  }
  assert.ok(searchSrc.includes("planFinalSweep"), "the final sweep planner is missing");
  assert.ok(searchSrc.includes("wave: 7"), "the final sweep execution is missing");
});

await test("the client ask path carries no dead end string and retries on its own", () => {
  for (const banned of [
    "Too many searches at once.",
    "Wait a few seconds, then try again.",
    "Search interrupted",
    "Synthesis unavailable · verify against cited sources",
    "The databases couldn't be reached.",
    "The check could not run. Please wait a moment and try again.",
    "The analysis service is busy right now.",
  ]) {
    assert.ok(!appSrc.includes(banned), "client still carries: " + banned);
  }
  assert.ok(appSrc.includes("fromAutoRetry"), "the ask funnel has no automatic retry");
  assert.ok(appSrc.includes("Still working on your question."), "the working state copy is missing");
  assert.ok(appSrc.includes("autoRetryRef"), "the automatic retry state is missing");
});

// ── the forced failure drill ───────────────────────────────────

const DRILL_QUERY = "Do the germs in a baby belly change how well the baby grows";
const drillWords = DRILL_QUERY.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 3);
const drillAbstract = (n) =>
  ("Study " + n + " on " + drillWords.join(" ") + ". " +
   "This paper examines " + drillWords.join(", ") + " in detail. " +
   "The findings show clear effects for " + drillWords.slice(0, 4).join(" and ") + " across the first year of life. ").repeat(2);
const CITED_ANSWER =
  "The germs in a baby belly **change how well the baby grows** across the first year of life [1]. " +
  "This paper examines germs, baby, belly, change, well, baby, grows in detail, and the findings show clear effects for germs and baby and belly and change [1]. " +
  "A second study on the same question records the same pattern, with clear effects for germs and baby and belly and change across the first year of life [2]. " +
  "Together the two cohorts show the microbial community tracking what the infant eats from week to week [2].";

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
}
function chatRes(content) {
  return jsonRes({ choices: [{ message: { content } }] });
}
function drillDb() {
  const st = (sql) => {
    const s = {
      bind: () => s,
      first: async () => {
        if (/CASE WHEN search_slots\.expires_at/.test(sql || "")) return { n: 1 };
        return null;
      },
      all: async () => {
        if (/sqlite_master/.test(sql || "")) {
          return { results: [
            { name: "pro_usage", sql: "CREATE TABLE pro_usage (user_id TEXT NOT NULL, month TEXT NOT NULL, ai_answers INTEGER NOT NULL DEFAULT 0, doc_reads INTEGER NOT NULL DEFAULT 0, flowcharts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, month))" },
            { name: "stripe_events", sql: "CREATE TABLE stripe_events (event_id TEXT PRIMARY KEY, received_at INTEGER NOT NULL)" },
            { name: "student_verifications", sql: "CREATE TABLE student_verifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL)" },
          ] };
        }
        return { results: [] };
      },
      run: async () => ({ success: true, meta: { changes: 1 } }),
    };
    return s;
  };
  return {
    prepare: (sql) => st(sql),
    batch: async (arr) => (arr || []).map(() => ({ success: true })),
    exec: async () => ({ results: [] }),
  };
}

await test("drill: primaries down together, a written answer still comes out", async () => {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const realRandom = Math.random;
  globalThis.caches = {
    default: {
      match: async () => undefined,
      put: async () => {},
      delete: async () => false,
    },
  };
  Math.random = () => 0.99;
  // Every LLM call burns one count. The first FAIL_FIRST calls
  // fail the way the November 24 probe failed: 503s from the
  // compat providers and OpenRouter, throws from Workers AI.
  // The stretch covers the whole first wave (seven legs) plus
  // the expansion and validation calls ahead of it, so the
  // primary fleet is fully down before any leg recovers; the
  // recovery lands in the later cascade, which is the point.
  const FAIL_FIRST = 11;
  let llmCalls = 0;
  let epmcCalls = 0;
  const drillAi = {
    run: async (model, input) => {
      if (model === "@cf/baai/bge-small-en-v1.5") {
        const texts = (input && input.text) || [];
        return { data: texts.map((_, i) => [1, 0.01 * (i + 1), 0.5, 0.25]) };
      }
      llmCalls++;
      if (llmCalls <= FAIL_FIRST) throw new Error("workers ai leg unavailable (drill)");
      const msgs = (input && input.messages) || [];
      const joined = msgs.map((mm) => String(mm.content || "")).join("\n");
      if (joined.includes("ANSWER TO FACT-CHECK:")) return { response: "not json" };
      return { response: CITED_ANSWER };
    },
  };
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.includes("api.groq.com") || u.includes("generativelanguage.googleapis.com") ||
        u.includes("api.mistral.ai") || u.includes("integrate.api.nvidia.com") ||
        u.includes("openrouter.ai")) {
      llmCalls++;
      if (llmCalls <= FAIL_FIRST) return jsonRes({ error: "drill outage" }, 503);
      const body = typeof opts.body === "string" ? opts.body : "";
      if (body.includes("literature search specialist")) {
        return chatRes(JSON.stringify([{ term: "germ", alternates: ["gut microbes", "microbiota", "microbial community"] }]));
      }
      if (body.includes("relevance validator")) {
        return chatRes(JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]));
      }
      return chatRes(CITED_ANSWER);
    }
    if (u.includes("ebi.ac.uk/europepmc")) {
      epmcCalls++;
      const mk = (n) => ({
        title: "Gut germs and infant growth patterns study " + n,
        doi: "10.1000/drill" + n,
        pubYear: "2024",
        citedByCount: 7,
        authorString: "Doe J, Roe K",
        journalTitle: "Journal of Infant Studies",
        abstractText: drillAbstract(n),
      });
      if (u.includes("BODY")) return jsonRes({ resultList: { result: [] } });
      return jsonRes({ resultList: { result: [mk(epmcCalls * 2 - 1), mk(epmcCalls * 2)] } });
    }
    if (u.includes("eutils.ncbi.nlm.nih.gov")) {
      if (u.includes("esearch")) return jsonRes({ esearchresult: { idlist: [] } });
      if (u.includes("esummary")) return jsonRes({ result: {} });
      return new Response("", { status: 200 });
    }
    if (u.includes("export.arxiv.org")) return new Response("", { status: 200 });
    return jsonRes({});
  };
  try {
    const ledger = createSubrequestLedger();
    const env = {
      DB: drillDb(),
      AI: drillAi,
      GROQ_KEY: "drill-test-groq-key-123456",
      GEMINI_KEY: "drill-test-gemini-key-123456",
      MISTRAL_KEY: "drill-test-mistral-key-123456",
      NVIDIA_KEY: "drill-test-nvidia-key-123456",
      OPENROUTER_KEY: "drill-test-openrouter-key-123456",
    };
    const request = new Request("https://askcerebrum.org/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: DRILL_QUERY }),
    });
    const res = await onRequest({ request, env, waitUntil: () => {}, data: { ledger } });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(llmCalls > FAIL_FIRST,
      "the drill never got past the outage stretch (llmCalls=" + llmCalls + ")");
    assert.equal(data.synthesisMode, "ai",
      "with the primaries down the run shipped mode " + data.synthesisMode + " instead of a written answer; answer head: " + String(data.answer || "").slice(0, 200));
    assert.ok(/\[\d+\]/.test(data.answer || ""), "the written answer carries no citations");
    assert.ok(String(data.answer || "").includes("change how well the baby grows"),
      "the recovered leg's answer did not ship: " + String(data.answer || "").slice(0, 200));
  } finally {
    globalThis.fetch = realFetch;
    globalThis.caches = realCaches;
    Math.random = realRandom;
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

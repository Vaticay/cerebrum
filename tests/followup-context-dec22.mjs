/**
 * Follow up context rewrite (2026-12-22, Lane B).
 *
 * Dusty: follow up does not look at the context of the previous
 * question and acts like a new query. Live probes on production
 * 1a7c361 (probes-followup in the lane folder) showed the exact
 * short shapes only carry context when the resolver LLM leg
 * answers: the deterministic floor refuses a dependent question
 * once it carries two new angle words or runs past ten words,
 * follow up mode requires held sources, and the compact serving
 * prompt carries only a truncated history beside the raw
 * fragment. These pins hold the rewrite: thread resolution is
 * deterministic, the previous question and answer substance and
 * cited papers inform retrieval and synthesis, pronouns and
 * fragments resolve, and a real topic change stays new.
 *
 * Run with: node tests/followup-context-dec22.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { resolveThreadContext, threadPromptBlock } = await import(
  join(root, "functions/lib/threadContext.js")
);
const { onRequest, createSubrequestLedger } = await import(
  join(root, "functions/api/search.js")
);
const searchSrc = readFileSync(join(root, "functions/api/search.js"), "utf8");
const appSrc = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");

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

const MEL_SOURCES = [
  { title: "Melatonin for insomnia in adults: a randomized controlled trial", doi: "10.1000/melatonin1", year: "2023" },
  { title: "Exogenous melatonin and sleep quality: a systematic review", doi: "10.1000/melatonin2", year: "2022" },
];
const MEL_HISTORY = [
  { role: "user", content: "does melatonin help you fall asleep" },
  {
    role: "assistant",
    content:
      "Melatonin shortened the time to fall asleep by about seven minutes on average [1]. " +
      "The benefit was clearest in adults with delayed sleep timing, and total sleep time rose a little [2].",
    sources: MEL_SOURCES,
  },
];

await test("dependent follow ups resolve against the thread without any LLM", () => {
  for (const q of [
    "what about in kids",
    "does that change if I take it at night",
    "does it still work if you take it every single night for months",
    "is it safe for pregnant women to use every night",
    "how much should someone take then",
    "does it help with anxiety too",
    "and for teenagers",
    "what about long term use in older adults",
  ]) {
    const t = resolveThreadContext(q, MEL_HISTORY);
    assert.equal(t.dependent, true, `not dependent: ${q} (${t.reason})`);
    assert.ok(/melatonin/i.test(t.searchQuery), `search form lost the topic for ${q}: ${t.searchQuery}`);
    assert.ok(/melatonin/i.test(t.standaloneQuestion), `standalone question lost the topic for ${q}: ${t.standaloneQuestion}`);
    assert.equal(t.prevQuestion, "does melatonin help you fall asleep");
    assert.ok(t.answerSubstance.includes("seven minutes"), "previous answer substance missing");
    assert.equal(t.citedSources.length, 2, "cited papers not carried");
  }
});

await test("topic comes from the previous answer and cited papers when the previous question is vague", () => {
  const history = [
    { role: "user", content: "does it help" },
    {
      role: "assistant",
      content: "Creatine increased lean mass and strength in the training trials reviewed [1].",
      sources: [{ title: "Creatine supplementation and muscle strength: a meta analysis", doi: "10.1000/creatine1" }],
    },
  ];
  const t = resolveThreadContext("what about in kids", history);
  assert.equal(t.dependent, true, t.reason);
  assert.ok(/creatine/i.test(t.searchQuery), "search form has no creatine: " + t.searchQuery);
});

await test("cited papers survive a later source free assistant turn", () => {
  const history = [
    ...MEL_HISTORY,
    { role: "user", content: "thanks, that helps" },
    { role: "assistant", content: "Any time. The sleep timing point is the one to watch.", sources: [] },
  ];
  const t = resolveThreadContext("what about in kids", history);
  assert.equal(t.dependent, true, t.reason);
  assert.equal(t.citedSources.length, 2, "held papers dropped after a source free turn");
  assert.ok(/melatonin/i.test(t.searchQuery), t.searchQuery);
});

await test("a real topic change stays a new question", () => {
  for (const q of [
    "why is the sky blue",
    "does exercise help with anxiety",
    "is it true that vaccines cause autism",
    "help me understand photosynthesis",
    "how does CRISPR gene editing work",
    "what causes inflation",
    "thanks, that was helpful",
    "hello, how are you",
  ]) {
    const t = resolveThreadContext(q, MEL_HISTORY);
    assert.equal(t.dependent, false, `hijacked as follow up: ${q} (${t.reason})`);
  }
  assert.equal(resolveThreadContext("what about in kids", []).dependent, false);
});

await test("corrections stay corrections on the same thread", () => {
  const t = resolveThreadContext("that's wrong, it was children not adults", MEL_HISTORY);
  assert.equal(t.dependent, true, t.reason);
  assert.equal(t.kind, "correction");
});

await test("the synthesis thread block carries question, substance, and cited papers", () => {
  const t = resolveThreadContext("what about in kids", MEL_HISTORY);
  const block = threadPromptBlock(t, "what about in kids");
  assert.ok(block.includes("does melatonin help you fall asleep"), block);
  assert.ok(block.includes("seven minutes"), block);
  assert.ok(block.includes("Melatonin for insomnia in adults"), block);
  assert.ok(block.includes("what about in kids"), block);
  assert.ok(/do not restart/i.test(block), block);
});

await test("handler and client wiring carry the thread", () => {
  assert.ok(searchSrc.includes("resolveThreadContext(query, body.history"),
    "handler does not resolve the thread deterministically");
  assert.ok(searchSrc.includes("threadPromptBlock(threadContext, query)"),
    "compact serving prompt does not carry the thread block");
  assert.ok(appSrc.includes("history: prior"),
    "client no longer sends prior turns");
  assert.ok(appSrc.includes("sources: (t.sources || []).slice(0, 12)"),
    "client follow up payload does not bound cited sources per turn");
});

/* ── handler drill: resolver fully dead, no held sources ────── */

const M1 = {
  title: "Melatonin for insomnia in adults: a randomized controlled trial",
  doi: "10.1000/melatonin1", pubYear: "2023", citedByCount: 37,
  authorString: "Doe J, Roe K", journalTitle: "Journal of Sleep Research",
  abstractText: "This trial asks whether melatonin helps adults fall asleep. Adults who took melatonin fell asleep faster than adults who took a placebo, and melatonin improved total sleep time across the trial weeks. Adults who took melatonin every night for months kept the same benefit, and melatonin at night did not lose its effect over months of nightly use. Melatonin helps adults sleep, and the benefit held in every age group in the trial.",
};
const M2 = {
  title: "Exogenous melatonin and sleep quality: a systematic review",
  doi: "10.1000/melatonin2", pubYear: "2022", citedByCount: 64,
  authorString: "Smith A, Lee B", journalTitle: "Sleep Medicine Reviews",
  abstractText: "This review asks whether melatonin helps adults fall asleep and stay asleep. Across the trials reviewed, melatonin helped adults fall asleep faster and improved total sleep time. Nightly melatonin use for months kept helping adults fall asleep, with no sign that the effect faded over months. Melatonin helps adults sleep, with the clearest benefit in adults with delayed sleep timing.",
};
const DRAFT =
  "Adults who took **melatonin** every **night** for months kept falling asleep faster than adults who took a placebo [1]. " +
  "Across the trials reviewed, nightly melatonin kept helping adults fall asleep over months, with no sign that the effect faded [2]. " +
  "Melatonin helps adults sleep, and months of nightly use did not remove that benefit [1].";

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
      first: async () => (/CASE WHEN search_slots\.expires_at/.test(sql || "") ? { n: 1 } : null),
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
  return { prepare: (sql) => st(sql), batch: async () => [], exec: async () => ({ results: [] }) };
}

await test("drill: a long dependent follow up with a dead resolver and no held sources still carries the thread", async () => {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const realRandom = Math.random;
  const bodies = [];
  globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => false } };
  Math.random = () => 0.99;
  const drillAi = {
    run: async (model, input) => {
      if (model === "@cf/baai/bge-small-en-v1.5") {
        const texts = (input && input.text) || [];
        return { data: texts.map((_, i) => [1, 0.01 * (i + 1), 0.5, 0.25]) };
      }
      const joined = ((input && input.messages) || []).map((m) => String(m.content || "")).join("\n");
      bodies.push(joined);
      if (joined.includes("ANSWER TO FACT-CHECK:")) return { response: "not json" };
      return { response: DRAFT };
    },
  };
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const body = typeof opts.body === "string" ? opts.body : "";
    if (/openrouter\.ai|api\.groq\.com|generativelanguage|api\.mistral\.ai|integrate\.api\.nvidia\.com/.test(u)) {
      bodies.push(body);
      if (body.includes("query-understanding module for Cerebrum")) {
        return jsonRes({ error: "rate limited" }, 429);
      }
      if (body.includes("Cerebrum Intelligence")) {
        return chatRes(JSON.stringify({
          sub_questions: ["does melatonin keep working with nightly use"],
          search_strategy: "search melatonin nightly use trials",
          key_terms: ["melatonin", "nightly", "months"],
          expected_fields: ["sleep medicine"], complexity: "simple",
          needs_comparison: false, organisms: [], temporal_focus: "any",
          alternative_explanations: [], what_would_change_the_answer: "a trial showing tolerance",
          answer_approach: "answer directly, then the evidence",
        }));
      }
      if (body.includes("literature search specialist")) {
        return chatRes(JSON.stringify([{ term: "melatonin", alternates: ["melatonin nightly use"] }]));
      }
      if (body.includes("relevance validator")) return chatRes(JSON.stringify([1, 2, 3, 4, 5, 6]));
      if (body.includes("ANSWER TO FACT-CHECK:")) return chatRes("not json");
      return chatRes(DRAFT);
    }
    if (u.includes("ebi.ac.uk/europepmc")) {
      if (u.includes("BODY")) return jsonRes({ resultList: { result: [] } });
      return jsonRes({ resultList: { result: [M1, M2] } });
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
    const env = {
      DB: drillDb(), AI: drillAi,
      GROQ_KEY: "drill-test-groq-key-123456",
      GEMINI_KEY: "drill-test-gemini-key-123456",
      MISTRAL_KEY: "drill-test-mistral-key-123456",
      NVIDIA_KEY: "drill-test-nvidia-key-123456",
      OPENROUTER_KEY: "drill-test-openrouter-key-123456",
    };
    const history = [
      { role: "user", content: "does melatonin help you fall asleep" },
      { role: "assistant", content: "Melatonin shortened the time to fall asleep by about seven minutes on average.", sources: [] },
    ];
    const request = new Request("https://askcerebrum.org/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: "does it still work if you take it every single night for months",
        history,
        settings: { factCheck: true },
      }),
    });
    const res = await onRequest({ request, env, waitUntil: () => {}, data: { ledger: createSubrequestLedger() } });
    assert.equal(res.status, 200);
    const j = await res.json();
    const entry = (j.stageHealth || []).find((s) => s && s.name === "followup");
    assert.ok(entry, "no followup diag: " + JSON.stringify((j.stageHealth || []).map((s) => s.name)));
    const d = entry.followupDiag;
    assert.equal(d.isFollowupMode, true, "not follow up mode: " + JSON.stringify(d));
    assert.equal(d.branch, "deep-followup", "branch: " + d.branch);
    assert.ok(/melatonin/i.test(d.searchQuery || ""), "searched without the topic: " + d.searchQuery);
    assert.ok(/night|months/i.test(d.searchQuery || ""), "searched without the angle: " + d.searchQuery);
    assert.equal(j.synthesisMode, "ai", "served " + j.synthesisMode + ": " + String(j.answer || "").slice(0, 200));
    const salad = bodies.join("\n");
    assert.ok(salad.includes("does melatonin help you fall asleep"),
      "no synthesis prompt carried the previous question");
    assert.ok(salad.includes("seven minutes"),
      "no synthesis prompt carried the previous answer substance");
  } finally {
    globalThis.fetch = realFetch;
    globalThis.caches = realCaches;
    Math.random = realRandom;
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

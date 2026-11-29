/**
 * Follow ups (2026-11-29): a follow up turn must go through the same
 * written answer machinery as a first turn.
 *
 * Dusty reported live on 2026-11-29 that follow ups still do not work
 * with AI: his Lotka-Volterra follow up served as assembled source
 * passages. Production draws the same day: first turns 6 of 6 written,
 * follow up turns 0 of 6 written (extractive flips and no results
 * serves). The diagnosed causes, each with a code location:
 *
 *  - The query resolver (llmResolveQuery) has one leg, a free
 *    OpenRouter model, and returns null on any failure. It was null
 *    on every production draw that day, so no follow up ever got a
 *    resolved standalone query. Pin: with history present and the
 *    OpenRouter leg failing, a Groq leg answers instead; with no
 *    history, no second leg fires.
 *  - Both follow up search builders concatenated the previous
 *    question and the follow up verbatim. The citation gate standard
 *    is derived from that string, so seam phrases ("longer decaf",
 *    "same way" on the coffee conversation) became mandatory
 *    concepts no paper satisfies and the shelf emptied. Pin: the
 *    raw concatenation is gone from the source, the exported
 *    followupSearchForm builds the follow up's own words plus the
 *    previous question's analyzed topic terms, and no retrieval
 *    query in the drill carries a seam phrase.
 *  - In follow up mode the shelf is seeded from the sources the
 *    client sends back, which carry no abstract (the public source
 *    shape has none), and the deep search merge discarded a
 *    retrieved copy of the same paper, abstract and all. Citations
 *    to a reused paper were then judged against its title alone.
 *    Pin: a follow up claim whose words live only in the reused
 *    paper's abstract keeps its citation and serves written.
 *  - Both synthesis prompt builders threaded prior answers with
 *    their citation markers intact and a previously cited note
 *    renumbered from the previous turn's sources, so the prompt
 *    carried two live numberings. Pin: no synthesis request on the
 *    follow up turn carries the previous answer's markers.
 *
 * Run with: node tests/followups-nov29.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const searchSrc = readFileSync(join(root, "functions/api/search.js"), "utf8");
const {
  onRequest, createSubrequestLedger, followupSearchForm,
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

// ── unit pins: the follow up search form ───────────────────────

await test("the raw two question concatenation is gone from the handler", () => {
  assert.ok(!searchSrc.includes('(prevQ + " " + query)'),
    "a raw concatenation of the previous question and the follow up is still built");
});

await test("followupSearchForm keeps the follow up's words and adds analyzed topic terms only", () => {
  assert.equal(typeof followupSearchForm, "function", "followupSearchForm is not exported");
  const form = followupSearchForm("what about decaf, does it work the same way", "does coffee help you live longer");
  assert.ok(form.startsWith("what about decaf"), "the follow up's own words do not lead: " + form);
  assert.ok(!form.includes("longer decaf"), "a seam phrase survives in the search form: " + form);
  assert.ok(!form.includes("help you live longer"), "the previous question is concatenated verbatim: " + form);
  assert.ok(form.includes("coffee"), "the previous topic term is missing: " + form);
});

await test("followupSearchForm leaves a self contained follow up untouched in shape", () => {
  const form = followupSearchForm("how much melatonin should someone take", "does melatonin actually help you sleep");
  assert.ok(form.startsWith("how much melatonin"), "shape changed: " + form);
  assert.ok(!form.includes("actually help"), "previous question words leaked in: " + form);
});

// ── the two turn drill ─────────────────────────────────────────

// Abstracts follow the established drill pattern (the always answers
// drill): sentences built from the question's own content words, so
// the funnel's topicality passes judge them the way they judge the
// keyword drawn abstracts in the existing suite. P1's abstract also
// carries the inflammation markers finding, which appears nowhere in
// its title: the follow up claim resting on it can only bind when
// the reused shelf entry holds the abstract.
const P1 = {
  title: "Coffee consumption and all cause mortality in a large prospective cohort",
  doi: "10.1000/coffee1",
  pubYear: "2023",
  citedByCount: 41,
  authorString: "Doe J, Roe K",
  journalTitle: "Journal of Nutrition Studies",
  abstractText: "This study asks whether coffee helps adults live longer. Adults who drink coffee live longer than adults who never drink coffee, and coffee drinkers live longer across twelve years of follow up. The study also tracked inflammation markers in the drinkers, and the drinkers showed lower inflammation markers across the follow up years. Coffee helps adults live longer, and the inflammation markers finding held in every age group of drinkers.",
};
const P2 = {
  title: "Coffee intake and cardiovascular mortality risk in adults",
  doi: "10.1000/coffee2",
  pubYear: "2022",
  citedByCount: 18,
  authorString: "Smith A, Lee B",
  journalTitle: "Heart and Nutrition Review",
  abstractText: "This study asks whether coffee helps adults live longer by lowering cardiovascular risk. Adults who drink coffee live longer, with lower cardiovascular mortality, than adults who never drink coffee. Coffee helps the heart, drinkers live longer after adjustment for smoking and exercise, and coffee intake tracked with longer life in both men and women.",
};
const P3 = {
  title: "Decaffeinated coffee consumption and mortality outcomes compared with regular coffee",
  doi: "10.1000/coffee3",
  pubYear: "2024",
  citedByCount: 9,
  authorString: "Park C, Kim D",
  journalTitle: "Journal of Nutrition Studies",
  abstractText: "This study asks whether decaffeinated coffee helps adults live longer the way regular coffee does. Decaffeinated coffee drinkers live longer much like regular coffee drinkers, and decaffeinated coffee helps adults live longer with a benefit close to regular coffee. The findings suggest coffee helps adults live longer whether or not the coffee carries caffeine.",
};

const TURN1_DRAFT =
  "Cohort data link daily **coffee** drinking with helping adults **live longer** across the follow up years [1]. " +
  "Adults who drink coffee live longer than adults who never drink coffee, and coffee drinkers live longer across twelve years of follow up [1]. " +
  "Adults who drink coffee also live longer with lower **cardiovascular** mortality than adults who drank no coffee [2]. " +
  "Together the two cohorts link regular coffee intake with living longer and lower cardiovascular risk [2].";
const FOLLOWUP_DRAFT =
  "Decaffeinated **coffee** drinkers live **longer** much like regular coffee drinkers, and decaffeinated coffee helps adults live longer with a benefit close to regular coffee [3]. " +
  "Drinkers in the study also showed lower **inflammation** markers across the follow up years [1]. " +
  "So decaf appears to keep most of the benefit for living longer, which suggests coffee helps adults live longer whether or not it carries **caffeine** [3].";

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

const drillState = {
  groqResolverCalls: 0,
  groqResolverAttempts: 0,
  resolverDead: false,
  retrievalUrls: [],
  synthesisBodies: [],
  turn: 1,
};

function installMocks() {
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
  const drillAi = {
    run: async (model, input) => {
      if (model === "@cf/baai/bge-small-en-v1.5") {
        const texts = (input && input.text) || [];
        return { data: texts.map((_, i) => [1, 0.01 * (i + 1), 0.5, 0.25]) };
      }
      const msgs = (input && input.messages) || [];
      const joined = msgs.map((mm) => String(mm.content || "")).join("\n");
      if (joined.includes("ANSWER TO FACT-CHECK:")) return { response: "not json" };
      return { response: joined.includes("decaf") ? FOLLOWUP_DRAFT : TURN1_DRAFT };
    },
  };
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const body = typeof opts.body === "string" ? opts.body : "";
    if (u.includes("openrouter.ai") || u.includes("api.groq.com") ||
        u.includes("generativelanguage.googleapis.com") || u.includes("api.mistral.ai") ||
        u.includes("integrate.api.nvidia.com")) {
      if (body.includes("query-understanding module for Cerebrum")) {
        // The resolver. Production behavior on 2026-11-29: the
        // OpenRouter leg (a free model) failed on every draw. The
        // Groq leg is the fallback under test.
        if (u.includes("openrouter.ai")) return jsonRes({ error: "rate limited" }, 429);
        if (u.includes("api.groq.com")) {
          drillState.groqResolverAttempts++;
          if (drillState.resolverDead) return jsonRes({ error: "rate limited" }, 429);
          drillState.groqResolverCalls++;
          return chatRes(JSON.stringify({
            intent: "followup_deeper",
            needs_search: true,
            resolved_query: "does decaffeinated coffee consumption lower mortality like regular coffee",
            topic: "coffee and mortality",
            reasoning: "the follow up asks whether decaf works the same as regular coffee for mortality",
          }));
        }
        return jsonRes({ error: "no resolver here" }, 503);
      }
      if (body.includes("Cerebrum Intelligence")) {
        // The self reasoning pass: not a synthesis call, and its
        // history slice is decomposition context, not an answer
        // prompt. Answer it in contract and keep it out of the
        // synthesis capture the marker pin reads.
        return chatRes(JSON.stringify({
          sub_questions: ["does coffee help adults live longer"],
          search_strategy: "search the cohort literature on coffee and mortality",
          key_terms: ["coffee", "mortality", "cohort"],
          expected_fields: ["nutrition"],
          complexity: "simple",
          needs_comparison: false,
          organisms: [],
          temporal_focus: "any",
          alternative_explanations: [],
          what_would_change_the_answer: "a cohort showing no association",
          answer_approach: "answer directly, then the evidence",
        }));
      }
      if (body.includes("literature search specialist")) {
        return chatRes(JSON.stringify([{ term: "coffee", alternates: ["coffee consumption", "coffee intake"] }]));
      }
      if (body.includes("relevance validator")) {
        return chatRes(JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]));
      }
      if (body.includes("ANSWER TO FACT-CHECK:")) return chatRes("not json");
      if (u.includes("api.groq.com") || u.includes("generativelanguage.googleapis.com") ||
          u.includes("api.mistral.ai") || u.includes("integrate.api.nvidia.com") || u.includes("openrouter.ai")) {
        drillState.synthesisBodies.push(body);
        return chatRes(body.includes("decaf") ? FOLLOWUP_DRAFT : TURN1_DRAFT);
      }
    }
    if (u.includes("ebi.ac.uk/europepmc")) {
      drillState.retrievalUrls.push(u);
      if (u.includes("BODY")) return jsonRes({ resultList: { result: [] } });
      if (/decaf/i.test(decodeURIComponent(u))) return jsonRes({ resultList: { result: [P1, P3] } });
      return jsonRes({ resultList: { result: [P1, P2] } });
    }
    if (u.includes("eutils.ncbi.nlm.nih.gov")) {
      if (u.includes("esearch")) return jsonRes({ esearchresult: { idlist: [] } });
      if (u.includes("esummary")) return jsonRes({ result: {} });
      return new Response("", { status: 200 });
    }
    if (u.includes("export.arxiv.org")) return new Response("", { status: 200 });
    return jsonRes({});
  };
  return {
    drillAi,
    restore() {
      globalThis.fetch = realFetch;
      globalThis.caches = realCaches;
      Math.random = realRandom;
    },
  };
}

async function ask(env, payload) {
  const ledger = createSubrequestLedger();
  const request = new Request("https://askcerebrum.org/api/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const res = await onRequest({ request, env, waitUntil: () => {}, data: { ledger } });
  assert.equal(res.status, 200);
  return res.json();
}

await test("drill: the follow up turn serves a written answer like the first turn", async () => {
  const mocks = installMocks();
  try {
    const env = {
      DB: drillDb(),
      AI: mocks.drillAi,
      GROQ_KEY: "drill-test-groq-key-123456",
      GEMINI_KEY: "drill-test-gemini-key-123456",
      MISTRAL_KEY: "drill-test-mistral-key-123456",
      NVIDIA_KEY: "drill-test-nvidia-key-123456",
      OPENROUTER_KEY: "drill-test-openrouter-key-123456",
    };
    const t1 = await ask(env, { query: "does coffee help you live longer", settings: { factCheck: true } });
    assert.equal(t1.synthesisMode, "ai",
      "the first turn did not serve written: " + t1.synthesisMode + "; answer head: " + String(t1.answer || "").slice(0, 160));
    assert.equal(drillState.groqResolverCalls, 0,
      "the resolver fallback leg fired on a first turn with no history");

    drillState.turn = 2;
    drillState.retrievalUrls = [];
    drillState.synthesisBodies = [];
    const history = [
      { role: "user", content: "does coffee help you live longer" },
      { role: "assistant", content: t1.answer, sources: t1.sources || [] },
    ];
    const t2 = await ask(env, {
      query: "what about decaf, does it work the same way",
      history,
      settings: { factCheck: true },
    });

    assert.ok(drillState.groqResolverCalls >= 1,
      "the resolver fallback leg never fired on the follow up turn");
    const salad = drillState.retrievalUrls.join(" ");
    assert.ok(!/longer%20decaf|longer decaf/i.test(decodeURIComponent(salad)),
      "a retrieval query still carries the seam phrase from the raw concatenation");
    assert.equal(t2.synthesisMode, "ai",
      "the follow up turn served " + t2.synthesisMode + " instead of a written answer; answer head: " + String(t2.answer || "").slice(0, 200));
    assert.ok(String(t2.answer || "").includes("inflammation"),
      "the follow up claim resting on the reused paper's abstract did not survive: " + String(t2.answer || "").slice(0, 300));
    assert.ok(/inflammation[^[]*\[1\]/.test(String(t2.answer || "")),
      "the abstract resting claim lost its citation to the reused paper: " + String(t2.answer || "").slice(0, 300));
    const bodies = drillState.synthesisBodies.join("\n");
    assert.ok(bodies.includes("follow up years"),
      "the previous answer was not threaded into any follow up synthesis prompt");
    assert.ok(!bodies.includes("follow up years [1]"),
      "the previous answer's citation markers were threaded into the follow up prompt");
    assert.ok(!bodies.includes("Previously cited: [1]"),
      "the previously cited note still renumbers the previous turn's sources");
  } finally {
    mocks.restore();
  }
});

await test("drill: with the resolver fully dead, the mechanical form still carries the follow up", async () => {
  const mocks = installMocks();
  try {
    const env = {
      DB: drillDb(),
      AI: mocks.drillAi,
      GROQ_KEY: "drill-test-groq-key-123456",
      GEMINI_KEY: "drill-test-gemini-key-123456",
      MISTRAL_KEY: "drill-test-mistral-key-123456",
      NVIDIA_KEY: "drill-test-nvidia-key-123456",
      OPENROUTER_KEY: "drill-test-openrouter-key-123456",
    };
    const t1 = await ask(env, { query: "does coffee help you live longer", settings: { factCheck: true } });
    assert.equal(t1.synthesisMode, "ai", "the first turn did not serve written: " + t1.synthesisMode);

    drillState.resolverDead = true;
    drillState.groqResolverAttempts = 0;
    drillState.groqResolverCalls = 0;
    drillState.retrievalUrls = [];
    const history = [
      { role: "user", content: "does coffee help you live longer" },
      { role: "assistant", content: t1.answer, sources: t1.sources || [] },
    ];
    const t2 = await ask(env, {
      query: "what about decaf, does it work the same way",
      history,
      settings: { factCheck: true },
    });
    assert.ok(drillState.groqResolverAttempts >= 1, "the fallback leg was never attempted");
    assert.equal(drillState.groqResolverCalls, 0, "the dead resolver leg answered anyway");
    const salad = decodeURIComponent(drillState.retrievalUrls.join(" "));
    assert.ok(!/longer decaf/i.test(salad),
      "a retrieval query still carries the seam phrase from the raw concatenation");
    assert.equal(t2.responseKind, "research",
      "with the resolver dead the follow up served " + t2.responseKind + " instead of a research answer; answer head: " + String(t2.answer || "").slice(0, 200));
    assert.equal(t2.synthesisMode, "ai",
      "with the resolver dead the follow up served " + t2.synthesisMode + " instead of a written answer");
  } finally {
    drillState.resolverDead = false;
    mocks.restore();
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

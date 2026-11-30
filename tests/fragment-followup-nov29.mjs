/**
 * Fragment follow ups (2026-11-29): instrumentation of the follow
 * up path, in the citationDiag posture.
 *
 * After the follow ups fix shipped (d8007bd), live proof found one
 * standing remainder: a follow up that is only a fragment ("how
 * much should someone take then", after a melatonin answer) was
 * searched as the bare fragment and served no results in 2 of 2
 * production draws, while the same shape passes in the local drill
 * with the resolver fully dead. Production read worse than the
 * drill and no code location was indictable from outside, because
 * the response could not say which routing path the turn took or
 * why the resolver returned null.
 *
 * The instrument: on any turn carrying history, the handler builds
 * a followupDiag object (resolver leg outcomes recorded by
 * llmResolveQuery itself, the audit verdict, the classifier and
 * substance verdicts, the branch and search form chosen, and the
 * shelf outcome at serve) and rides it on a stageHealth entry
 * named "followup", whitelisted in publicStageHealth the way
 * citationDiag rides the synthesis entry. It records; it does not
 * decide. These pins hold the instrument's shape end to end
 * through the real handler:
 *
 *  - A first turn carries no followup entry at all.
 *  - A fragment follow up with the OpenRouter leg refused and the
 *    Groq leg answering in prose records legs http-429 and
 *    unparsed, a null resolver intent, the classifier's new
 *    verdict with no back reference, the substance override, the
 *    fresh branch, the raw search form, and the bare fragment as
 *    the searched string.
 *  - The same fragment with the Groq leg answering in contract
 *    records the leg ok, the resolver's intent, the proposal and
 *    its audit verdict, and the resolved search form.
 *
 * Run with: node tests/fragment-followup-nov29.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const searchSrc = readFileSync(join(root, "functions/api/search.js"), "utf8");
const {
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

await test("the instrument is wired in the handler and the projection", () => {
  assert.ok(searchSrc.includes("followupDiag"), "followupDiag is absent from the handler");
  assert.ok(searchSrc.includes('name: "followup", ok: true, followupDiag'),
    "the followup stage entry is not pushed");
  assert.ok(searchSrc.includes("if (s.followupDiag) o.followupDiag = s.followupDiag;"),
    "publicStageHealth does not whitelist followupDiag");
  assert.ok(searchSrc.includes('diag.legs[name] = "http-" + r.status'),
    "the resolver legs do not record their HTTP refusals");
});

// ── the two turn drill ─────────────────────────────────────────

const M1 = {
  title: "Melatonin for insomnia in adults: a randomized controlled trial",
  doi: "10.1000/melatonin1",
  pubYear: "2023",
  citedByCount: 37,
  authorString: "Doe J, Roe K",
  journalTitle: "Journal of Sleep Research",
  abstractText: "This trial asks whether melatonin helps adults fall asleep. Adults who took melatonin fell asleep faster than adults who took a placebo, and melatonin improved total sleep time across the trial weeks. The trial tested melatonin doses from 0.5 to 5 milligrams, and a 1 milligram dose of melatonin helped adults fall asleep with the fewest next day effects. Melatonin helps adults sleep, and the benefit held in every age group in the trial.",
};
const M2 = {
  title: "Exogenous melatonin and sleep quality: a systematic review",
  doi: "10.1000/melatonin2",
  pubYear: "2022",
  citedByCount: 64,
  authorString: "Smith A, Lee B",
  journalTitle: "Sleep Medicine Reviews",
  abstractText: "This review asks whether melatonin helps adults fall asleep and stay asleep. Across the trials reviewed, melatonin helped adults fall asleep faster and improved total sleep time. The reviewed trials used melatonin doses from 0.5 to 5 milligrams before bed. Melatonin helps adults sleep, with the clearest benefit in adults with delayed sleep timing.",
};

const TURN1_DRAFT =
  "Adults who took **melatonin** fell **asleep** faster than adults who took a placebo, and melatonin improved total sleep time across the trial weeks [1]. " +
  "Across the trials reviewed, melatonin helped adults fall asleep faster and improved total sleep time [2]. " +
  "Melatonin helps adults sleep, and the benefit held in every age group in the trial [1].";
const DOSE_DRAFT =
  "The trial tested **melatonin** doses from 0.5 to 5 **milligrams**, and a 1 milligram dose of melatonin helped adults fall asleep with the fewest next day effects [1]. " +
  "The reviewed trials used melatonin doses from 0.5 to 5 milligrams before bed [2]. " +
  "So the studied range for melatonin is 0.5 to 5 milligrams, with 1 milligram helping adults fall asleep with the fewest next day effects [1].";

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
  groqResolverMode: "unparsed", // "unparsed" | "alive"
  retrievalUrls: [],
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
      return { response: /milligrams|dose/i.test(joined) ? DOSE_DRAFT : TURN1_DRAFT };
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
        // OpenRouter leg refused on every draw and the resolver
        // field read null even with the Groq fallback leg wired.
        // Mode "unparsed" answers the Groq leg in prose, the shape
        // a reasoning model produces when its budget runs out
        // before the JSON: a 200 the strict parse must reject.
        if (u.includes("openrouter.ai")) return jsonRes({ error: "rate limited" }, 429);
        if (u.includes("api.groq.com")) {
          if (drillState.groqResolverMode === "alive") {
            return chatRes(JSON.stringify({
              intent: "followup_deeper",
              needs_search: true,
              resolved_query: "how much melatonin should someone take to fall asleep",
              topic: "melatonin dose",
              reasoning: "the follow up asks the dose for the melatonin the conversation is about",
            }));
          }
          return chatRes("The user is asking about dosage. This is a follow up on the melatonin answer, so the search should be about how much melatonin to take.");
        }
        return jsonRes({ error: "no resolver here" }, 503);
      }
      if (body.includes("Cerebrum Intelligence")) {
        return chatRes(JSON.stringify({
          sub_questions: ["does melatonin help adults sleep"],
          search_strategy: "search the trial literature on melatonin and sleep",
          key_terms: ["melatonin", "sleep", "insomnia"],
          expected_fields: ["sleep medicine"],
          complexity: "simple",
          needs_comparison: false,
          organisms: [],
          temporal_focus: "any",
          alternative_explanations: [],
          what_would_change_the_answer: "a trial showing no effect on sleep onset",
          answer_approach: "answer directly, then the evidence",
        }));
      }
      if (body.includes("literature search specialist")) {
        return chatRes(JSON.stringify([{ term: "melatonin", alternates: ["melatonin dose", "melatonin sleep"] }]));
      }
      if (body.includes("relevance validator")) {
        return chatRes(JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]));
      }
      if (body.includes("ANSWER TO FACT-CHECK:")) return chatRes("not json");
      if (u.includes("api.groq.com") || u.includes("generativelanguage.googleapis.com") ||
          u.includes("api.mistral.ai") || u.includes("integrate.api.nvidia.com") || u.includes("openrouter.ai")) {
        return chatRes(/milligrams|dose/i.test(body) ? DOSE_DRAFT : TURN1_DRAFT);
      }
    }
    if (u.includes("ebi.ac.uk/europepmc")) {
      drillState.retrievalUrls.push(u);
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

function followupDiagOf(response) {
  const entry = (response.stageHealth || []).find((s) => s && s.name === "followup");
  return entry ? entry.followupDiag : null;
}

function drillEnv(mocks) {
  return {
    DB: drillDb(),
    AI: mocks.drillAi,
    GROQ_KEY: "drill-test-groq-key-123456",
    GEMINI_KEY: "drill-test-gemini-key-123456",
    MISTRAL_KEY: "drill-test-mistral-key-123456",
    NVIDIA_KEY: "drill-test-nvidia-key-123456",
    OPENROUTER_KEY: "drill-test-openrouter-key-123456",
  };
}

await test("drill: the fragment follow up's routing story is recorded leg by leg", async () => {
  const mocks = installMocks();
  try {
    const env = drillEnv(mocks);
    drillState.groqResolverMode = "unparsed";
    const t1 = await ask(env, { query: "does melatonin actually help you sleep", settings: { factCheck: true } });
    assert.equal(t1.synthesisMode, "ai", "the first turn did not serve written: " + t1.synthesisMode);
    assert.equal(followupDiagOf(t1), null, "a first turn with no history carries a followup entry");

    const history = [
      { role: "user", content: "does melatonin actually help you sleep" },
      { role: "assistant", content: t1.answer, sources: t1.sources || [] },
    ];
    const t2 = await ask(env, {
      query: "how much should someone take then",
      history,
      settings: { factCheck: true },
    });
    const d = followupDiagOf(t2);
    assert.ok(d, "the follow up turn carries no followup entry; stageHealth: " + JSON.stringify((t2.stageHealth || []).map((s) => s.name)));
    assert.equal(d.resolver.openrouterTokenPresent, true, "the OpenRouter token presence is not recorded");
    assert.equal(d.resolver.groqTokenPresent, true, "the Groq token presence is not recorded");
    assert.equal(d.resolver.legs.openrouter, "http-429", "the OpenRouter leg outcome is not its HTTP status: " + JSON.stringify(d.resolver.legs));
    assert.ok(/^unparsed-\d+$/.test(d.resolver.legs.groq || ""), "the Groq leg outcome is not the unparsed shape: " + JSON.stringify(d.resolver.legs));
    assert.equal(d.resolverIntent, null, "a dead resolver recorded an intent");
    assert.equal(d.resolvedProposed, false, "a dead resolver recorded a proposal");
    assert.equal(d.auditOk, null, "with no proposal the audit verdict should read null");
    assert.equal(d.intentKind, "new", "the fragment's classifier verdict is not recorded as new: " + d.intentKind);
    assert.equal(d.intentBackRef, false, "the fragment carries a back reference the classifier did not see");
    assert.equal(d.hasNewSubstance, true, "the substance override is not recorded");
    assert.equal(d.forceNewSearch, true, "forceNewSearch is not recorded");
    assert.equal(d.isFollowupMode, false, "the fragment turn entered follow up mode");
    assert.equal(d.branch, "fresh", "the fragment did not take the fresh branch: " + d.branch);
    assert.equal(d.searchForm, "raw", "the fragment's search form is not the raw fragment: " + d.searchForm);
    assert.equal(d.searchQuery, "how much should someone take then", "the searched string is not the bare fragment: " + d.searchQuery);
    assert.ok(d.shelf && typeof d.shelf.cited === "number", "the shelf outcome is not recorded: " + JSON.stringify(d.shelf));
    assert.ok(typeof d.synthesisMode === "string", "the shipped mode is not recorded");
  } finally {
    mocks.restore();
  }
});

await test("drill: with the Groq leg answering in contract, the story records the resolved path", async () => {
  const mocks = installMocks();
  try {
    const env = drillEnv(mocks);
    drillState.groqResolverMode = "alive";
    const t1 = await ask(env, { query: "does melatonin actually help you sleep", settings: { factCheck: true } });
    assert.equal(t1.synthesisMode, "ai", "the first turn did not serve written: " + t1.synthesisMode);

    const history = [
      { role: "user", content: "does melatonin actually help you sleep" },
      { role: "assistant", content: t1.answer, sources: t1.sources || [] },
    ];
    const t2 = await ask(env, {
      query: "how much should someone take then",
      history,
      settings: { factCheck: true },
    });
    const d = followupDiagOf(t2);
    assert.ok(d, "the follow up turn carries no followup entry");
    assert.equal(d.resolver.legs.groq, "ok", "the Groq leg outcome is not ok: " + JSON.stringify(d.resolver.legs));
    assert.equal(d.resolverIntent, "followup_deeper", "the resolver intent is not recorded: " + d.resolverIntent);
    assert.equal(d.resolvedProposed, true, "the resolved proposal is not recorded");
    assert.equal(d.auditOk, true, "the audit verdict on the proposal is not recorded as ok: " + d.auditOk);
    assert.equal(d.searchForm, "resolved", "the searched form is not the resolved query: " + d.searchForm);
    assert.equal(d.searchQuery, "how much melatonin should someone take to fall asleep",
      "the searched string is not the resolved query: " + d.searchQuery);
    assert.equal(t2.synthesisMode, "ai",
      "with the resolver alive the follow up served " + t2.synthesisMode + " instead of a written answer; answer head: " + String(t2.answer || "").slice(0, 200));
  } finally {
    drillState.groqResolverMode = "unparsed";
    mocks.restore();
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

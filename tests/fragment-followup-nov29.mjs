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
 * The fix (2026-11-29, fragment follow up lane, second half).
 * The instrument's production readings settled the diagnosis:
 * both resolver legs read http-429 on every fragment draw of a
 * spaced set (a rate limit window on the shared key, not a dead
 * leg and not an unparseable answer), and the classifier half
 * behaved as diagnosed on every shape. The fix therefore does
 * not route through the resolver: a dependent fragment (short,
 * every content word an angle word or a word the conversation
 * has already used, no new subject arriving) is repaired to a
 * follow up verdict at the verdict site, the substance override
 * stands down for it, and the turn searches the follow up form
 * on the conversation's subject. The Groq resolver leg also
 * gets one bounded retry on a 429, so its judgment is had when
 * it can be had at all. These pins hold the repaired story:
 *
 *  - The production fragment with the resolver dead now records
 *    the repair (fragmentRescue true, verdict followup, deep
 *    branch, follow up form) and serves written. PIN UPDATED
 *    (2026-11-29): the drill above originally pinned the broken
 *    routing (verdict new, fresh branch, raw form) as the
 *    instrument's record of the defect; the record now shows
 *    the repaired routing, which is the point of the fix.
 *  - isDependentFragment takes the production fragments and
 *    refuses the genuine short questions the diagnosis named
 *    ("does exercise help", "what helps with stress", "what
 *    causes inflation"), a new subject word, and a long message.
 *  - With both legs refused, the fragment still routes and
 *    serves written on the floor alone, and the retry's first
 *    refusal stays recorded as groqFirst.
 *  - With the Groq leg refused once and then in contract, the
 *    retry lands: the leg records ok over a groqFirst of
 *    http-429 and the resolved form is searched.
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
  onRequest, createSubrequestLedger, isDependentFragment,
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
  // PIN UPDATED (2026-11-29): the legs record into a local
  // outcomes object the diag aliases, so the Groq leg's retry
  // can read its own first outcome; the recorded strings are
  // unchanged.
  assert.ok(searchSrc.includes('legOutcomes[name] = "http-" + r.status'),
    "the resolver legs do not record their HTTP refusals");
  assert.ok(searchSrc.includes("isDependentFragment(query, body.history)"),
    "the dependent fragment floor is not wired at the verdict site");
  assert.ok(searchSrc.includes('legOutcomes.groqFirst = "http-429"'),
    "the Groq leg's retry does not preserve its first refusal");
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
  groqResolverMode: "unparsed", // "unparsed" | "alive" | "refused" | "retry-alive"
  groqResolverCalls: 0,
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
          drillState.groqResolverCalls++;
          // "refused": the production shape the instrument read
          // on every draw, both legs http-429.
          if (drillState.groqResolverMode === "refused") {
            return jsonRes({ error: "rate limited" }, 429);
          }
          // "retry-alive": refused once, then in contract, the
          // shape the bounded retry exists for.
          if (drillState.groqResolverMode === "retry-alive" && drillState.groqResolverCalls === 1) {
            return jsonRes({ error: "rate limited" }, 429);
          }
          if (drillState.groqResolverMode === "alive" || drillState.groqResolverMode === "retry-alive") {
            return chatRes(JSON.stringify({
              intent: "followup_deeper",
              needs_search: true,
              resolved_query: "how much melatonin should someone take to fall asleep dosage adults milligram dose range safety",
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
    // PIN UPDATED (2026-11-29): the assertions below originally
    // pinned the broken routing the instrument was built to
    // record (verdict new, forceNewSearch true, fresh branch,
    // raw form, the bare fragment searched). The fix repairs
    // exactly that routing, so the record now shows the repair:
    // the classifier's own verdict still reads as it did (the
    // diag's intentKind is the verdict after the handler's
    // repairs, which is the routing the turn actually took).
    assert.equal(d.intentKind, "followup", "the fragment's verdict is not recorded as repaired to followup: " + d.intentKind);
    assert.equal(d.intentBackRef, false, "the fragment carries a back reference the classifier did not see");
    assert.equal(d.hasNewSubstance, true, "the substance override is not recorded");
    assert.equal(d.fragmentRescue, true, "the dependent fragment repair is not recorded");
    assert.equal(d.forceNewSearch, false, "forceNewSearch still fires over the repair");
    assert.equal(d.isFollowupMode, true, "the fragment turn did not enter follow up mode");
    assert.equal(d.branch, "deep-followup", "the fragment did not take the deep branch: " + d.branch);
    assert.equal(d.searchForm, "followup-form", "the fragment's search form is not the follow up form: " + d.searchForm);
    assert.equal(d.searchQuery, "how much should someone take then melatonin sleep dosage adults milligram dose range safety", "the searched string is not the follow up form on the conversation's subject: " + d.searchQuery);
    assert.equal(t2.synthesisMode, "ai",
      "with the routing repaired and the resolver dead the follow up served " + t2.synthesisMode + " instead of a written answer; answer head: " + String(t2.answer || "").slice(0, 200));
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
    assert.equal(d.searchQuery, "how much melatonin should someone take to fall asleep dosage adults milligram dose range safety",
      "the searched string is not the resolved query: " + d.searchQuery);
    assert.equal(t2.synthesisMode, "ai",
      "with the resolver alive the follow up served " + t2.synthesisMode + " instead of a written answer; answer head: " + String(t2.answer || "").slice(0, 200));
  } finally {
    drillState.groqResolverMode = "unparsed";
    mocks.restore();
  }
});

await test("the dependence test takes the production fragments and refuses real new questions", () => {
  const melatoninHistory = [
    { role: "user", content: "does melatonin actually help you sleep" },
    { role: "assistant", content: "Adults who took melatonin fell asleep faster than adults who took a placebo, and melatonin improved total sleep time across the trial weeks." },
  ];
  const creatineHistory = [
    { role: "user", content: "does creatine actually build muscle" },
    { role: "assistant", content: "Creatine increased lean mass and strength in the training trials reviewed." },
  ];
  const vitaminDHistory = [
    { role: "user", content: "does vitamin d help with tiredness" },
    { role: "assistant", content: "The trials found small effects of vitamin D on fatigue scores." },
  ];
  // The production fragment shapes: dose, timing, safety,
  // frequency, each naming no subject of its own.
  assert.equal(isDependentFragment("how much should someone take then", melatoninHistory), true, "the melatonin dose fragment is not dependent");
  assert.equal(isDependentFragment("what time of day works best", melatoninHistory), true, "the melatonin timing fragment is not dependent");
  assert.equal(isDependentFragment("how much should I take a day", vitaminDHistory), true, "the vitamin D dose fragment (pure framing) is not dependent");
  assert.equal(isDependentFragment("what dose do people use", creatineHistory), true, "the creatine dose fragment is not dependent");
  assert.equal(isDependentFragment("any risks for teenagers", creatineHistory), true, "the creatine safety fragment is not dependent");
  // The caution shapes from the diagnosis: genuine short
  // questions share the fragments' empty analysis signature, so
  // the test must refuse them on their subject word, and it does.
  assert.equal(isDependentFragment("does exercise help", melatoninHistory), false, "a real new question about exercise was taken as dependent");
  assert.equal(isDependentFragment("what helps with stress", melatoninHistory), false, "a real new question about stress was taken as dependent");
  assert.equal(isDependentFragment("what causes inflation", melatoninHistory), false, "a real new question about inflation was taken as dependent");
  assert.equal(isDependentFragment("how much does a tesla cost", melatoninHistory), false, "a new subject (tesla) was taken as dependent");
  assert.equal(isDependentFragment("does melatonin help with anxiety", melatoninHistory), false, "a new angle on a new subject (anxiety) was taken as dependent");
  assert.equal(isDependentFragment("how much Vitamin D should I take", melatoninHistory), false, "a capitalized new subject was taken as dependent");
  // The structural gates: no conversation, no dependence; a
  // long message is a question, not a fragment.
  assert.equal(isDependentFragment("how much should someone take then", []), false, "a fragment with no history was taken as dependent");
  assert.equal(isDependentFragment("how much should someone take then if they have been using it for a while already", melatoninHistory), false, "a long message was taken as dependent");
});

await test("drill: with both resolver legs refused, the fragment still routes on the floor and serves written", async () => {
  const mocks = installMocks();
  try {
    const env = drillEnv(mocks);
    drillState.groqResolverMode = "refused";
    drillState.groqResolverCalls = 0;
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
    assert.equal(d.resolver.legs.openrouter, "http-429", "the OpenRouter leg outcome is not its refusal: " + JSON.stringify(d.resolver.legs));
    assert.equal(d.resolver.legs.groq, "http-429", "the Groq leg outcome after the retry is not its refusal: " + JSON.stringify(d.resolver.legs));
    assert.equal(d.resolver.legs.groqFirst, "http-429", "the retry's first refusal is not preserved: " + JSON.stringify(d.resolver.legs));
    assert.ok(drillState.groqResolverCalls >= 2, "the Groq leg did not fire a second time after its refusal: " + drillState.groqResolverCalls);
    assert.equal(d.fragmentRescue, true, "the dependent fragment repair did not fire");
    assert.equal(d.branch, "deep-followup", "the fragment did not take the deep branch: " + d.branch);
    assert.equal(d.searchForm, "followup-form", "the fragment's search form is not the follow up form: " + d.searchForm);
    assert.equal(t2.synthesisMode, "ai",
      "with the resolver refused outright the follow up served " + t2.synthesisMode + " instead of a written answer; answer head: " + String(t2.answer || "").slice(0, 200));
  } finally {
    drillState.groqResolverMode = "unparsed";
    mocks.restore();
  }
});

await test("drill: the Groq leg's bounded retry lands when the window clears", async () => {
  const mocks = installMocks();
  try {
    const env = drillEnv(mocks);
    drillState.groqResolverMode = "retry-alive";
    drillState.groqResolverCalls = 0;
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
    assert.equal(d.resolver.legs.groqFirst, "http-429", "the first refusal is not preserved: " + JSON.stringify(d.resolver.legs));
    assert.equal(d.resolver.legs.groq, "ok", "the Groq leg outcome after the retry is not ok: " + JSON.stringify(d.resolver.legs));
    assert.equal(d.resolverIntent, "followup_deeper", "the resolver intent is not recorded: " + d.resolverIntent);
    assert.equal(d.searchForm, "resolved", "the searched form is not the resolved query: " + d.searchForm);
    assert.equal(t2.synthesisMode, "ai",
      "with the retry landed the follow up served " + t2.synthesisMode + " instead of a written answer; answer head: " + String(t2.answer || "").slice(0, 200));
  } finally {
    drillState.groqResolverMode = "unparsed";
    mocks.restore();
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

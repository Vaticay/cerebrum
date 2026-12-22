import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const S = await import(join(root, "functions/api/search.js"));
const { cacheKey } = await import(join(root, "functions/lib/queryPrivacy.js"));
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Lane D, next3 Dec 22 2026. Three residuals from the second
   next wave report.

   Colder: probesB b04b cited Light triggered thermal
   conductivity switching in azobenzene polymers while A simple
   model of thermal conduction in human skin, temperature
   perception and thermal effusivity sat uncited in further
   reading. Both clear the gate. The azobenzene paper engages
   the feel colder concept through thermal conductivity alone
   and the temperature concept through the word thermal inside
   that same phrase, so coverage counting groups touched ties
   it with the skin paper, and raw score order puts it first.
   Shelf ranking is the fix: inside equal group coverage, a
   paper engaging more distinct gate members of the question
   concepts ranks ahead. The gate itself does not move, so a
   mechanism only paper stays citable when it is all the shelf
   holds, and no honest citation is barred. */
const COLD_QS = [
  "Why does a metal spoon feel colder than a wooden spoon sitting in the same kitchen?",
  "Why does metal feel colder than wood at the same temperature?",
  "Why does a steel handle feel colder than a wooden one in the same room?",
];
const SKIN = {
  title: "A simple model of thermal conduction in human skin: temperature perception and thermal effusivity",
  abstract: "Temperature perception depends on thermal effusivity. Metal draws heat from skin faster than wood at the same temperature, so metal feels colder to the touch.",
  relevance: 49, topicalScore: 42, year: 2015, citations: 50,
};
const AZO = {
  title: "Light-triggered thermal conductivity switching in azobenzene polymers",
  abstract: "UV and green light switch the thermal conductivity of an azobenzene polymer at room temperature through trans cis isomerization. Thermal conductivity drops as chain alignment changes.",
  relevance: 52, topicalScore: 45, year: 2019, citations: 184,
};
const SUGAR = {
  title: "Thermal conductivity of sugar alcohols",
  abstract: "Thermal conductivity of sugar alcohols was measured across temperature for phase change heat storage materials.",
  relevance: 40, topicalScore: 35, year: 2022, citations: 35,
};
const GRIPS = {
  title: "Development of thermal insulated organic and Aluminum foil based hand grips for safely holding cookware and cooking spoons",
  abstract: "Metals possess heat conduction and thermal conductivity depends on metal content, thickness and temperature. Insulated grips protect hands holding cooking spoons.",
  relevance: 60, topicalScore: 52, year: 2022, citations: 0,
};
for (const q of COLD_QS) {
  await test(`colder shelf ranks perception paper ahead of mechanism junk: ${q}`, () => {
    const ordered = S.orderCitedSliceByCoverage([AZO, SUGAR, GRIPS, SKIN], q, null);
    assert.equal(ordered[0].title, SKIN.title,
      `skin paper not first: ${ordered.map((p) => p.title).join(" | ")}`);
    assert.ok(ordered.indexOf(SKIN) < ordered.indexOf(AZO), "azobenzene still ahead");
    assert.ok(ordered.indexOf(SKIN) < ordered.indexOf(SUGAR), "sugar alcohols still ahead");
  });
  await test(`colder gate honesty unchanged, mechanism paper still citable: ${q}`, () => {
    const std = S.citationGateStandard(q, null);
    assert.ok(S.paperClearsCitationGate(SKIN, std), "skin paper fails gate");
    assert.ok(S.paperClearsCitationGate(AZO, std),
      "ranking fix must not bar the mechanism paper from citation");
    assert.ok(S.paperClearsCitationGate(GRIPS, std), "hand grips paper fails gate");
  });
}
await test("colder controls: fever question gains no thermal bridge, member depth counts gate members only", () => {
  const bridge = S.phraseConceptBridgeTerms("why do I feel cold when I have a fever", null, []);
  assert.ok(!bridge.includes("thermal conductivity"), `fever bridged: ${JSON.stringify(bridge)}`);
  assert.equal(typeof S.paperConceptGroupMemberHits, "function", "member depth helper missing");
  const groups = S.questionConceptGroups(COLD_QS[1], null);
  assert.ok(S.paperConceptGroupMemberHits(SKIN, groups) > S.paperConceptGroupMemberHits(AZO, groups),
    "skin paper does not engage more gate members than azobenzene");
});

/* Stage health: quality and citation retry legs stamp string
   waves, and the depth retry stamped wave 7, the final sweep
   number. synthLegs counted only numeric waves, so retry legs
   that actually raced were invisible in legs, failedLegs,
   budgetSkippedLegs and parkedLegs. Counts must agree with
   the legs that ran, summary stamps are not legs. */
await test("synthesis leg summary counts retry legs and excludes summary stamps", () => {
  assert.equal(typeof S.synthesisLegsFromAttempts, "function", "leg summary helper missing");
  const attempts = [
    { wave: 1, model: "groq:openai/gpt-oss-120b", ok: true, ms: 900 },
    { wave: 1, model: "mistral:mistral-small-latest", ok: false, ms: 200, error: "HTTP 429" },
    { wave: 1, ok: false, attempted: 2, summary: "wave summary stamp" },
    { wave: "quality", ok: true, summary: "quality retry skipped" },
    { wave: "quality", model: "nvidia:meta/llama-3.3-70b-instruct", ok: false, ms: 300, error: "HTTP 429" },
    { wave: "citation", model: "pollinations:openai-fast", ok: false, ms: 0, parked: true, error: "parked" },
    { wave: "citation", model: "@cf/openai/gpt-oss-20b", ok: false, ms: 0, budgetSkipped: true, plannedSkip: true, error: "budget" },
    { wave: "depth", model: "gemini:gemini-3.8-flash", ok: true, ms: 700 },
    { diagnostics: { independentProviderCount: 3 } },
  ];
  const legs = S.synthesisLegsFromAttempts(attempts);
  assert.equal(legs.length, 6, `legs counted ${legs.length}, ran 6`);
  assert.equal(legs.filter((a) => typeof a.wave === "string").length, 4, "retry legs not all counted");
  assert.equal(legs.filter((a) => a.plannedSkip === true).length, 1, "retry planner skip not counted");
  assert.equal(legs.filter((a) => a.parked === true).length, 1, "retry parked leg not counted");
});
await test("public stage health ships retryLegs and failed retry legs carry their wave", () => {
  const shipped = S.publicStageHealth([{
    name: "synthesis", ok: true, ms: 100, winner: "groq:openai/gpt-oss-120b", winnerMs: 9,
    legs: 6, retryLegs: 4,
    failedLegs: [{ model: "nvidia:meta/llama-3.3-70b-instruct", ms: 300, error: "HTTP 429", wave: "quality" }],
  }]);
  assert.equal(shipped[0].retryLegs, 4, "retryLegs did not ship");
  assert.equal(shipped[0].failedLegs[0].wave, "quality", "failed retry leg lost its wave");
  const src = read("functions/api/search.js");
  assert.ok(src.includes("synthesisLegsFromAttempts(aiAttempts)"), "handler does not use the leg helper");
  assert.ok(src.includes('plannedRetryRace(retryMsgs, maxTokens, 12000, "depth"'),
    "depth retry still stamps a numeric wave");
});

/* Cache: CACHE_SCHEMA_VERSION sat at v56 since 2026-10-29
   while many waves changed retrieval, gating and answer
   shapes, so cached answers could serve pre wave text until
   they aged out. The established mechanism is the bump: the
   version folds only into the answer cache key, old rows are
   orphaned and never deleted, and the query intelligence and
   paper learning keys keep their own versions. */
await test("cache schema bumped to v57 with a dated chain entry, answer key only", async () => {
  const src = read("functions/api/search.js");
  assert.ok(src.includes('const CACHE_SCHEMA_VERSION = "v62";'), "cache schema not v62");
  assert.ok(/\/\/ v57 \(2026-12-22/.test(src), "v57 chain entry missing its dated reason");
  assert.ok(src.includes('derivedCacheKey(query, env, "qi1")'), "query intelligence key moved");
  const oldKey = await cacheKey("does magnesium help you sleep better at night", {}, "v56-medium");
  const newKey = await cacheKey("does magnesium help you sleep better at night", {}, "v57-medium");
  assert.notEqual(oldKey, newKey, "old and new answer keys collide");
});

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
}
function storingDb(rows) {
  const serveRow = (binds, minScore) => {
    const row = rows.get(binds[0]);
    if (!row || row.score < minScore || !(row.created_at > binds[1])) return null;
    return { answer: row.answer, sources: row.sources, score: row.score, created_at: row.created_at };
  };
  const stmt = (sql) => {
    let binds = [];
    const s = {
      _sql: sql,
      _binds: () => binds,
      bind: (...args) => { binds = args; return s; },
      first: async () => {
        if (sql.includes("FROM answer_cache")) return serveRow(binds, sql.includes("score >= 2") ? 2 : 0);
        if (/CASE WHEN search_slots\.expires_at/.test(sql)) return { n: 1 };
        return null;
      },
      all: async () => {
        if (/sqlite_master/.test(sql)) {
          return { results: [
            { name: "pro_usage", sql: "CREATE TABLE pro_usage (user_id TEXT NOT NULL, month TEXT NOT NULL, ai_answers INTEGER NOT NULL DEFAULT 0, doc_reads INTEGER NOT NULL DEFAULT 0, flowcharts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, month))" },
            { name: "stripe_events", sql: "CREATE TABLE stripe_events (event_id TEXT PRIMARY KEY, received_at INTEGER NOT NULL)" },
            { name: "student_verifications", sql: "CREATE TABLE student_verifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL)" },
          ] };
        }
        return { results: [] };
      },
      run: async () => {
        if (sql.includes("INSERT OR REPLACE INTO answer_cache")) {
          rows.set(binds[0], {
            query_key: binds[0], answer_id: binds[1], answer: binds[2],
            sources: binds[3], score: binds[4], created_at: binds[5],
          });
        }
        return { success: true, meta: { changes: 1 } };
      },
    };
    return s;
  };
  return {
    prepare: (sql) => stmt(String(sql)),
    batch: async (arr) => (arr || []).map((st) => {
      if (st._sql.includes("FROM answer_cache")) {
        const row = serveRow(st._binds(), 2);
        return { results: row ? [row] : [] };
      }
      return { results: [] };
    }),
    exec: async () => ({ results: [] }),
  };
}
const A_PAPERS = [
  {
    title: "Magnesium supplementation and sleep quality in older adults with insomnia: a randomized controlled trial",
    doi: "10.1000/cw1", pubYear: "2024", citedByCount: 31,
    authorString: "Osei M, Lindqvist A", journalTitle: "Journal of Sleep Research",
    abstractText: "Adults over sixty with insomnia received magnesium supplementation or placebo for eight weeks. Sleep quality scores improved in the magnesium group, and insomnia severity fell compared with placebo, with no serious adverse events reported during the trial period.",
  },
  {
    title: "Magnesium and sleep disturbance: a systematic review of clinical trials",
    doi: "10.1000/cw2", pubYear: "2023", citedByCount: 58,
    authorString: "Ferrante R, Okafor N", journalTitle: "Sleep Medicine Reviews",
    abstractText: "Across eleven trials of magnesium supplementation for sleep disturbance, most found shorter time to fall asleep and fewer night wakings than placebo. The review notes the trials were small and the doses varied widely between studies.",
  },
  {
    title: "Magnesium status and restless legs symptoms in adults",
    doi: "10.1000/cw3", pubYear: "2022", citedByCount: 19,
    authorString: "Halvorsen T", journalTitle: "Journal of Neurology",
    abstractText: "Lower magnesium status tracked with more frequent restless legs symptoms in a cohort of adults attending a sleep clinic. The association weakened after adjustment for iron status, and no intervention was tested in this observational design.",
  },
];
const A_VERDICT = {
  claims: [
    {
      claim: "Magnesium helped older adults with insomnia sleep better in the trial that tested it, with sleep quality scores improving over eight weeks",
      source_index: 2,
      quote: "Sleep quality scores improved in the magnesium group",
      status: "supported",
      justification: "The trial abstract states the outcome directly: sleep quality scores improved in the magnesium group and insomnia severity fell against placebo over the eight weeks the claim names. The claim adds nothing the abstract does not say.",
    },
    {
      claim: "Reviews of the magnesium trials find shorter time to fall asleep and fewer night wakings than placebo",
      source_index: 1,
      quote: "shorter time to fall asleep and fewer night wakings than placebo",
      status: "supported",
      justification: "The review abstract reports exactly these two outcomes across its eleven trials of magnesium for sleep disturbance. The claim keeps the review scope and does not widen it beyond the trials the review covered.",
    },
  ],
};
const A_ANSWER =
  "## Summary\n\n" +
  "Magnesium helped older adults with insomnia sleep better in the trial that tested it, with sleep quality scores improving over eight weeks [2]. " +
  "Reviews of the magnesium trials find shorter time to fall asleep and fewer night wakings than placebo [1].\n\n" +
  "## Limits\n\nThe trials are small, the doses vary widely, and most ran only a few weeks.";
function scenarioFetch(url) {
  const u = String(url);
  if (u.includes("ebi.ac.uk/europepmc")) {
    if (u.includes("BODY")) return jsonRes({ resultList: { result: [] } });
    return jsonRes({ resultList: { result: A_PAPERS } });
  }
  if (u.includes("eutils.ncbi.nlm.nih.gov")) {
    if (u.includes("esearch")) return jsonRes({ esearchresult: { idlist: [] } });
    if (u.includes("esummary")) return jsonRes({ result: {} });
    return new Response("", { status: 200 });
  }
  if (u.includes("export.arxiv.org")) return new Response("", { status: 200 });
  return jsonRes({});
}
function scenarioAi() {
  return {
    run: async (model, input) => {
      if (model === "@cf/baai/bge-small-en-v1.5") {
        const texts = (input && input.text) || [];
        return { data: texts.map((_, i) => [1, 0.01 * (i + 1), 0.5, 0.25]) };
      }
      const msgs = (input && input.messages) || [];
      const joined = msgs.map((mm) => String(mm.content || "")).join("\n");
      if (joined.includes("ANSWER TO FACT-CHECK:")) return { response: JSON.stringify(A_VERDICT) };
      return { response: A_ANSWER };
    },
  };
}
async function runSearch(rows, body) {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const realRandom = Math.random;
  globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => false } };
  Math.random = () => 0.99;
  globalThis.fetch = scenarioFetch;
  const pending = [];
  try {
    const ledger = S.createSubrequestLedger(160);
    const env = { DB: storingDb(rows), AI: scenarioAi() };
    const request = new Request("https://askcerebrum.org/api/search", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const res = await S.onRequest({
      request, env,
      waitUntil: (p) => { pending.push(Promise.resolve(p).catch(() => {})); },
      data: { ledger },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    await Promise.all(pending);
    await new Promise((r) => setTimeout(r, 150));
    return data;
  } finally {
    globalThis.fetch = realFetch;
    globalThis.caches = realCaches;
    Math.random = realRandom;
  }
}
await test("pre wave cache row misses, fresh answer writes under the new key and then hits", async () => {
  const query = "does magnesium help you sleep better at night";
  const rows = new Map();
  const oldKey = await cacheKey(query, {}, "v56-medium");
  rows.set(oldKey, {
    query_key: oldKey, answer_id: "seed-old",
    answer: "Old pre wave answer text that must stop serving [1].",
    sources: JSON.stringify([{ title: "Old row paper", year: 2020, relevance: 90, url: "https://doi.org/10.1000/old1" }]),
    score: 3, created_at: Date.now(),
  });
  const fresh = await runSearch(rows, { query, settings: { factCheck: true } });
  assert.notEqual(fresh._cached, true, "pre wave row still served from cache");
  assert.ok(!String(fresh.answer || "").includes("Old pre wave answer"),
    "pre wave answer text shipped");
  assert.ok(rows.has(oldKey), "old row was deleted instead of orphaned");
  assert.equal(rows.size, 2, `fresh run wrote ${rows.size - 1} new rows, expected 1`);
  const served = await runSearch(rows, { query, settings: { factCheck: true } });
  assert.equal(served._cached, true, "new row did not hit on repeat");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Follow up new substance (2026-12-22, Lane A).
 *
 * Live q03 to q04 chain on production: hot shower mirror fog,
 * then "So why does wiping it with a dry towel only clear it
 * for a few seconds?" Resolver legs read openrouter http 429
 * and groq unparsed, resolvedProposed false, branch deep
 * followup, searchQuery the raw follow up plus shower bathroom
 * mirror, deepSearchFound 12, cited 1 Cochrane skin integrity
 * review, databasesAnswered null, sourcesQueried null, funnel
 * null. The answer repeated why mirrors fog and never answered
 * the wiping. Root shape: the thread module refused dependence
 * once the follow up carried more than three new non angle
 * words, while the classifier still sent the turn down the
 * deep follow up branch, so the turn got neither the thread
 * prompt block nor a standalone form, and retrieval judged the
 * hybrid sentence with dry as its subject concept.
 *
 * These pins hold the deterministic fallback: strong anaphora
 * carries the thread however much new substance arrives, the
 * search form leads with the thread topic and carries the new
 * substance as keywords, synthesis is told the new thing by
 * name, a resolver proposal that drops the new substance does
 * not replace the thread form, and the deep branch reports the
 * databases it actually asked. Topic change and small talk
 * controls stay fresh.
 *
 * Run with: node tests/followup-substance-dec22.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { resolveThreadContext, threadPromptBlock } = await import(
  join(root, "functions/lib/threadContext.js")
);
const S = await import(join(root, "functions/api/search.js"));
const { onRequest, createSubrequestLedger } = S;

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

const MIRROR_HISTORY = [
  { role: "user", content: "Why does a hot shower fog up the bathroom mirror?" },
  {
    role: "assistant",
    content:
      "Fogging is caused by condensation of warm, humid air on a cooler surface. " +
      "The shower heats water, producing saturated steam, and that moisture laden air " +
      "contacts the cooler mirror surface, causing water vapor to condense into tiny droplets.",
    sources: [{
      title: "The Bacterial Community Diversity of Bathroom Hot Tap Water Was Significantly Lower Than That of Cold Tap and Shower Water",
      doi: "10.3389/fmicb.2021.625324", year: "2021",
    }],
  },
];
const Q04 = "So why does wiping it with a dry towel only clear it for a few seconds?";

function citableTitles(q, papers) {
  const passedShelf = S.programmaticValidationPasses(q, papers.map((p) => ({ ...p })), null);
  const ctx = S.conceptGateContext(passedShelf, q, null);
  return passedShelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title);
}

await test("q04 shape: dependence holds and the new substance leads retrieval", () => {
  const t = resolveThreadContext(Q04, MIRROR_HISTORY);
  assert.equal(t.dependent, true, `not dependent (${t.reason})`);
  assert.equal(t.kind, "followup");
  for (const w of ["wiping", "towel", "seconds"]) {
    assert.ok((t.newTerms || []).includes(w), `newTerms lost ${w}: ${JSON.stringify(t.newTerms)}`);
    assert.ok(t.searchQuery.toLowerCase().includes(w), `search form lost ${w}: ${t.searchQuery}`);
  }
  for (const w of ["mirror", "fog"]) {
    assert.ok(t.searchQuery.toLowerCase().includes(w), `search form lost thread topic ${w}: ${t.searchQuery}`);
  }
  assert.ok(!/^so why/i.test(t.searchQuery), `search form is still the raw sentence: ${t.searchQuery}`);
  const central = S.questionCentralConcepts(t.searchQuery, null);
  const terms = central.map((c) => c.term);
  assert.ok(terms.includes("fog"), `central concepts lost the thread topic: ${terms}`);
  assert.ok(terms.includes("wiping"), `central concepts lost the new substance: ${terms}`);
  assert.ok(!central.some((c) => c.term === "dry" && c.subject),
    `dry still owns the subject concept: ${JSON.stringify(terms)}`);
});

await test("q04 shape: the gate admits the wiping paper and refuses the live junk", () => {
  const t = resolveThreadContext(Q04, MIRROR_HISTORY);
  const titles = citableTitles(t.searchQuery, [
    {
      title: "Hygiene and emollient interventions for maintaining skin integrity in older people in hospital and residential care settings.",
      abstract: "We assessed hygiene and emollient interventions for maintaining skin integrity in older people. Interventions included washing with water, soap substitutes, moisturising creams and drying skin. Outcomes included skin integrity and transepidermal water loss.",
      relevance: 62, topicalScore: 52, year: 2020, citations: 10,
    },
    {
      title: "A technique to dry mount Hymenoptera from alcohol in a few seconds",
      abstract: "A technique to dry mount insects from alcohol in a few seconds is described. Drying specimens quickly preserves morphology.",
      relevance: 62, topicalScore: 52, year: 2020, citations: 5,
    },
    {
      title: "Condensation and fogging on bathroom mirrors during showering",
      abstract: "Warm humid air from a shower condenses on a cooler bathroom mirror, forming droplets that scatter light and fog the surface. Wiping the mirror with a dry towel removes droplets briefly, but condensation reforms within seconds while humid air remains and the mirror stays below the dew point.",
      relevance: 72, topicalScore: 64, year: 2021, citations: 20,
    },
  ]);
  assert.deepEqual(titles, ["Condensation and fogging on bathroom mirrors during showering"],
    `citable set wrong under ${t.searchQuery}: ${JSON.stringify(titles)}`);
});

await test("q04 shape: synthesis is told the new thing by name", () => {
  const t = resolveThreadContext(Q04, MIRROR_HISTORY);
  const block = threadPromptBlock(t, Q04);
  assert.ok(block.includes("Why does a hot shower fog up the bathroom mirror?"), block);
  assert.ok(/wiping/.test(block) && /towel/.test(block) && /seconds/.test(block),
    `thread block does not name the new substance:\n${block}`);
  assert.ok(/new/i.test(block), `thread block does not mark the substance as new:\n${block}`);
  assert.ok(t.standaloneQuestion.includes(Q04), t.standaloneQuestion);
  assert.ok(/wiping/.test(t.standaloneQuestion), t.standaloneQuestion);
});

await test("substantive variants carry topic and new substance together", () => {
  const cases = [
    {
      q: "And why does opening the window clear it faster than leaving the fan on?",
      history: MIRROR_HISTORY, topic: "mirror", fresh: ["window", "fan"],
    },
    {
      q: "So why does taking it with food make it kick in so much slower?",
      history: [
        { role: "user", content: "does melatonin help you fall asleep" },
        { role: "assistant", content: "Melatonin shortened the time to fall asleep by about seven minutes on average.", sources: [] },
      ],
      topic: "melatonin", fresh: ["food", "slower"],
    },
    {
      q: "And does mixing it into hot coffee break it down before I drink it?",
      history: [
        { role: "user", content: "does creatine actually build muscle" },
        { role: "assistant", content: "Creatine increased lean mass and strength in the training trials reviewed.", sources: [] },
      ],
      topic: "creatine", fresh: ["coffee", "mixing"],
    },
    {
      q: "But why does it fog straight back up when I stop wiping the glass?",
      history: MIRROR_HISTORY, topic: "mirror", fresh: ["wiping", "glass"],
    },
  ];
  for (const c of cases) {
    const t = resolveThreadContext(c.q, c.history);
    assert.equal(t.dependent, true, `not dependent: ${c.q} (${t.reason})`);
    assert.ok(t.searchQuery.toLowerCase().includes(c.topic),
      `search form lost ${c.topic} for ${c.q}: ${t.searchQuery}`);
    for (const w of c.fresh) {
      assert.ok(
        t.searchQuery.toLowerCase().includes(w) || (t.newTerms || []).includes(w),
        `new substance ${w} lost for ${c.q}: form ${t.searchQuery} newTerms ${JSON.stringify(t.newTerms)}`);
    }
    assert.ok(t.standaloneQuestion.includes(c.q), t.standaloneQuestion);
  }
});

await test("controls: topic change and small talk stay fresh, fragments still carry", () => {
  for (const q of [
    "why is the sky blue",
    "does exercise help with anxiety",
    "So why does it rain so much in Seattle in winter?",
    "is it true that vaccines cause autism",
    "thanks, that was helpful",
    "hello, how are you",
  ]) {
    const t = resolveThreadContext(q, MIRROR_HISTORY);
    assert.equal(t.dependent, false, `hijacked as follow up: ${q} (${t.reason})`);
  }
  const mel = [
    { role: "user", content: "does melatonin help you fall asleep" },
    { role: "assistant", content: "Melatonin shortened the time to fall asleep by about seven minutes.", sources: [] },
  ];
  assert.equal(resolveThreadContext("what about in kids", mel).dependent, true);
  assert.equal(
    resolveThreadContext("does it still work if you take it every single night for months", mel).dependent,
    true);
  assert.equal(resolveThreadContext(Q04, []).dependent, false);
});

/* ── handler drills ───────────────────────────────────────── */

const ONPOINT = {
  title: "Condensation and fogging on bathroom mirrors during showering",
  doi: "10.1000/mirrorfog1", pubYear: "2021", citedByCount: 20,
  authorString: "Doe J, Roe K", journalTitle: "Journal of Building Physics",
  abstractText: "Warm humid air from a shower condenses on a cooler bathroom mirror, forming droplets that scatter light and fog the surface. Wiping the mirror with a dry towel removes droplets briefly, but condensation reforms within seconds while humid air remains and the mirror stays below the dew point. The fog returns after wiping because the shower keeps supplying humid air and the mirror surface stays cool.",
};
const ONPOINT2 = {
  title: "Dew point and mirror fogging in humid bathrooms",
  doi: "10.1000/mirrorfog2", pubYear: "2022", citedByCount: 14,
  authorString: "Smith A, Lee B", journalTitle: "Indoor Air Studies",
  abstractText: "Bathroom mirror fogging occurs when humid shower air meets a mirror below the dew point and water vapor condenses into droplets. Removing droplets by wiping with a dry towel clears the mirror only briefly. Condensation reforms in seconds after wiping while the bathroom air stays humid and the glass stays cool.",
};
const DRAFT =
  "Wiping the mirror with a dry **towel** removes the **condensation** droplets only briefly, and condensation reforms within **seconds** while humid air remains [1][2]. " +
  "The **fog** returns after wiping because the shower keeps supplying humid air and the mirror stays below the **dew point** [1][2]. " +
  "Wiping clears the mirror only briefly because condensation reforms in seconds while the bathroom air stays humid and the glass stays cool [1][2].";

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

async function drill(resolverMode) {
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
        if (u.includes("openrouter")) return jsonRes({ error: "rate limited" }, 429);
        if (resolverMode === "wrapped-topic-only") {
          return chatRes(
            "Here is my reading of the thread. " +
            JSON.stringify({
              intent: "followup_related", needs_search: true,
              resolved_query: "bathroom mirror fog condensation shower",
              topic: "mirror fogging", reasoning: "same topic",
            }) + " Hope that helps.");
        }
        return chatRes("I cannot decide this one from the thread alone, sorry.");
      }
      if (body.includes("Cerebrum Intelligence")) {
        return chatRes(JSON.stringify({
          sub_questions: ["why does wiping a fogged mirror clear it only briefly"],
          search_strategy: "search mirror condensation wiping",
          key_terms: ["mirror", "condensation", "wiping", "towel"],
          expected_fields: ["building physics"], complexity: "simple",
          needs_comparison: false, organisms: [], temporal_focus: "any",
          alternative_explanations: [], what_would_change_the_answer: "a study showing wiping stops recondensation",
          answer_approach: "answer the wiping directly, then the evidence",
        }));
      }
      if (body.includes("literature search specialist")) {
        return chatRes(JSON.stringify([{ term: "mirror", alternates: ["bathroom mirror"] }]));
      }
      if (body.includes("relevance validator")) return chatRes(JSON.stringify([1, 2, 3, 4, 5, 6]));
      if (body.includes("ANSWER TO FACT-CHECK:")) return chatRes("not json");
      return chatRes(DRAFT);
    }
    if (u.includes("ebi.ac.uk/europepmc")) {
      if (u.includes("BODY")) return jsonRes({ resultList: { result: [] } });
      return jsonRes({ resultList: { result: [ONPOINT, ONPOINT2] } });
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
    const request = new Request("https://askcerebrum.org/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: Q04, history: MIRROR_HISTORY, settings: { factCheck: true } }),
    });
    const res = await onRequest({ request, env, waitUntil: () => {}, data: { ledger: createSubrequestLedger() } });
    assert.equal(res.status, 200);
    const j = await res.json();
    return { j, bodies };
  } finally {
    globalThis.fetch = realFetch;
    globalThis.caches = realCaches;
    Math.random = realRandom;
  }
}

function followupDiagOf(j) {
  const entry = (j.stageHealth || []).find((s) => s && s.name === "followup");
  assert.ok(entry, "no followup diag: " + JSON.stringify((j.stageHealth || []).map((s) => s.name)));
  return entry.followupDiag;
}

await test("drill: dead resolver legs still search and answer the wiping", async () => {
  const { j, bodies } = await drill("dead");
  const d = followupDiagOf(j);
  assert.equal(d.resolver.legs.openrouter, "http-429", JSON.stringify(d.resolver));
  assert.ok(/^unparsed-\d+$/.test(d.resolver.legs.groq || ""), JSON.stringify(d.resolver));
  assert.equal(d.resolvedProposed, false);
  assert.equal(d.threadDependent, true, `thread verdict lost: ${JSON.stringify(d)}`);
  assert.equal(d.branch, "deep-followup", d.branch);
  for (const w of ["mirror", "fog", "wiping", "towel", "seconds"]) {
    assert.ok((d.searchQuery || "").toLowerCase().includes(w),
      `searched form lost ${w}: ${d.searchQuery}`);
  }
  assert.equal(j.synthesisMode, "ai",
    `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)}`);
  assert.ok(/wiping/i.test(j.answer || "") && /towel/i.test(j.answer || ""),
    `answer never touches the wiping: ${String(j.answer || "").slice(0, 400)}`);
  const salad = bodies.join("\n");
  assert.ok(salad.includes("Why does a hot shower fog up the bathroom mirror?"),
    "no synthesis prompt carried the previous question");
  assert.ok(/new substance/i.test(salad) && /wiping/.test(salad),
    "no synthesis prompt named the new substance");
  assert.ok(Array.isArray(j.sourcesQueried) && j.sourcesQueried.length > 0,
    `deep branch still reports no databases: ${JSON.stringify(j.sourcesQueried)}`);
  assert.ok(j._counts && typeof j._counts.databasesAnswered === "number" && j._counts.databasesAnswered >= 1,
    `databasesAnswered not honest: ${JSON.stringify(j._counts)}`);
  assert.ok(j._counts && typeof j._counts.databasesAttempted === "number" && j._counts.databasesAttempted >= 1,
    `databasesAttempted not honest: ${JSON.stringify(j._counts)}`);
});

await test("drill: a wrapped resolver proposal that drops the substance does not win", async () => {
  const { j } = await drill("wrapped-topic-only");
  const d = followupDiagOf(j);
  assert.equal(d.resolvedProposed, true,
    `wrapped JSON proposal was not even parsed: ${JSON.stringify(d.resolver)}`);
  for (const w of ["wiping", "towel"]) {
    assert.ok((d.searchQuery || "").toLowerCase().includes(w),
      `topic only proposal erased ${w}: ${d.searchQuery}`);
  }
  assert.ok(/wiping/i.test(j.answer || ""),
    `answer never touches the wiping: ${String(j.answer || "").slice(0, 400)}`);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

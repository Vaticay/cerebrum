/**
 * Lane 1, next2 Dec 22 2026. q04 towel follow up shelf death.
 *
 * Live on 5a04a3d, probes-after q04: threadDependent true,
 * searchQuery "hot shower fog bathroom mirror wiping dry
 * towel clear seconds", gathered 35, deduped 33, shelf 7,
 * finalList 0, cited 0, databasesAnswered 8, answer "No
 * papers found". The record funnel shelf titles are all
 * collisions: bathroom hot tap water bacteria, pelvic hot
 * shower therapy, wiping process on galvanized steel wires,
 * home care aides bathroom volatile compounds, Mycobacterium
 * in home water, falls in older adults, suction cup
 * handholds in bathing. No condensation paper reached the
 * shelf at all, so the gate correctly killed all seven.
 * Retrieval is the wall: no group bridges fog on a mirror to
 * condensation, dew point, or fogging, the structured query
 * read "(dry OR moisture loss OR water loss OR dries OR
 * drying OR dried OR desiccation) AND shower AND seconds AND
 * bathroom", the one executed rung was "hot fog wiping
 * bathroom clear dry towel", and every rescue round trimmed
 * on budget. Dry, towel, and seconds are the towel state,
 * the tool, and the duration. ANDing them asks the engines
 * for the opposite shelf, the stomach eat and eaten shape.
 *
 * These pins hold the moon and stomach pattern for this
 * shape: a phrase bridge from the asker's fog words to the
 * field names condensation and dew point, a focused string
 * in field words with the towel state dropped, a structured
 * form that never ANDs dry or seconds, gate admission for
 * papers written in field vocabulary, and a foundational
 * lane whose boolean legs carry condensation with dew point
 * or fogging, because the general rounds demonstrably drown
 * and the rescue rounds trim. Controls: sky orange, stitch,
 * grass, stomach, moon, melatonin kids, topic change, small
 * talk, weather fog, brain fog, and a bathroom mirror size
 * question resolve no mirror fog bridge and open no lane.
 *
 * Run with: node tests/mirror-fog-next2-dec22.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const { resolveThreadContext } = await import(
  join(root, "functions/lib/threadContext.js")
);
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const SEARCH_FORM = "hot shower fog bathroom mirror wiping dry towel clear seconds";
const QUESTIONS = [
  SEARCH_FORM,
  "Why does a hot shower fog up the bathroom mirror?",
  "why does wiping a fogged mirror only clear it for a few seconds",
  "why does the bathroom mirror fog up after a shower and clear only briefly when I wipe it",
];

function citableTitles(q, papers) {
  const passedShelf = S.programmaticValidationPasses(q, papers.map((p) => ({ ...p })), null);
  const ctx = S.conceptGateContext(passedShelf, q, null);
  return passedShelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title);
}

for (const q of QUESTIONS) {
  await test(`bridge reaches retrieval in field words: ${q}`, () => {
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(bridge.includes("condensation"),
      `no condensation in bridge ${JSON.stringify(bridge)}`);
    assert.ok(bridge.includes("fogging"),
      `no fogging in bridge ${JSON.stringify(bridge)}`);
    const focused = (S.focusedPhraseBridgeQuery(q, null) || "").toLowerCase();
    assert.ok(focused.includes("condensation") && focused.includes("fogging"),
      `focused query lacks field words: ${focused}`);
    assert.ok(!/\b(dry|towel|seconds|desiccation)\b/.test(focused),
      `focused query carries the towel state: ${focused}`);
    const sq = S.buildStructuredQuery(q, null).toLowerCase();
    assert.ok(sq.includes("condensation") && sq.includes("fogging"),
      `structured query lacks field words: ${sq}`);
    assert.ok(!sq.includes("desiccation"),
      `structured query still ANDs the dry group: ${sq}`);
    assert.ok(!/\band seconds\b/.test(sq),
      `structured query still ANDs the duration: ${sq}`);
  });

  await test(`mirror fog shape opens the lane: ${q}`, () => {
    assert.equal(typeof S.isMirrorFogShapeQuery, "function",
      "isMirrorFogShapeQuery is not exported");
    assert.equal(S.isMirrorFogShapeQuery(q), true);
    const surface = S.canonicalQueryForms(q).surface;
    assert.equal(S.isMirrorFogShapeQuery(surface), true,
      `shape lost on the surface form: ${surface}`);
  });
}

await test("lane boolean and founding form carry the field names", () => {
  assert.equal(typeof S.mirrorFogLaneBoolean, "function",
    "mirrorFogLaneBoolean is not exported");
  // Next3 Lane A superseded the dew point strings after the
  // live draw shelved meteorology classics. Surface words now.
  assert.equal(S.mirrorFogLaneBoolean(),
    "condensation AND (fogging OR mirror OR glazing OR droplet OR droplets)");
  assert.equal(S.foundationalFormQuery(SEARCH_FORM, null),
    "fogging condensation");
});

await test("lane wiring: shape, boolean legs, yield held for the lane", () => {
  assert.ok(src.includes("const mirrorShape = isMirrorFogShapeQuery(rawQuery)"),
    "gather never detects the mirror fog shape");
  assert.ok(/mechanismShape \|\| methodShape \|\| healthShape \|\| comparisonShape \|\| exposureShape \|\| moonShape \|\| mirrorShape/.test(src),
    "mirror shape does not open the foundational lane");
  assert.ok(src.includes("mirrorShape ? mirrorFogLaneBoolean()"),
    "boolean lane legs do not carry the mirror fog boolean");
  assert.ok(/laneShapeAhead = [^;]*isMirrorFogShapeQuery\(rawQuery\)/.test(src),
    "concept round can still take the cascade yield ahead of the lane");
  assert.ok(/mirrorShape \? "mirror-fog"/.test(src),
    "recorded lane shape does not name the mirror fog shape");
});

/* On papers in field vocabulary. The second and third name
 * no bathroom, shower, towel, or seconds: the gate must
 * admit them on the condensation concept the question
 * spells as fog, or the lane papers die at the gate the
 * way the stitch papers did. Off papers are the live
 * shelf shapes. */
const ON = [
  {
    title: "Surface condensation and dew point control on bathroom mirrors",
    abstract: "Humid air condenses on a bathroom mirror held below the dew point, forming droplets that scatter light. Removing droplets by wiping clears the surface briefly, but condensation reforms while the air stays humid and the mirror stays cool.",
    relevance: 72, topicalScore: 64, year: 2021, citations: 20,
  },
  {
    title: "Droplet condensation and anti fogging behavior on glass surfaces",
    abstract: "Fogging occurs when water vapor condenses into droplets on a cool glass surface below the dew point of humid air. Droplets reform after removal while humid air keeps supplying vapor to the surface, so clearing by wiping is only temporary.",
    relevance: 70, topicalScore: 62, year: 2019, citations: 45,
  },
  {
    title: "Condensation risk on indoor glazing under humid conditions",
    abstract: "Indoor condensation forms on glazing when the surface temperature falls below the dew point of humid room air. Water vapor condenses as droplets, and the film returns quickly after the surface is wiped while humidity stays high.",
    relevance: 68, topicalScore: 60, year: 2018, citations: 38,
  },
];
const OFF = [
  {
    title: "The Bacterial Community Diversity of Bathroom Hot Tap Water Was Significantly Lower Than That of Cold Tap and Shower Water",
    abstract: "Hot tap water in a simulated premise plumbing system had lower bacterial diversity than cold tap and shower water, with Proteobacteria and Firmicutes dominant.",
    relevance: 66, topicalScore: 56, year: 2021, citations: 13,
  },
  {
    title: "The Impact of the Wiping Process on the Final Characteristics of Hot-Dip Galvanized Steel Wires",
    abstract: "The wiping process in hot dip galvanizing controls zinc coating thickness on steel wires. Wiping pressure and line speed changed coating mass and surface roughness.",
    relevance: 64, topicalScore: 54, year: 2020, citations: 9,
  },
  {
    title: "Suction cup handholds have low efficacy in laboratory evaluation with typical bathing conditions and wall materials",
    abstract: "Suction cup handholds were tested on bathroom wall materials under wet bathing conditions and lost grip under load.",
    relevance: 62, topicalScore: 52, year: 2017, citations: 6,
  },
  {
    title: "Hygiene and emollient interventions for maintaining skin integrity in older people in hospital and residential care settings",
    abstract: "Hygiene interventions included washing with water, soap substitutes, and drying skin with a towel. Outcomes included skin integrity and transepidermal water loss.",
    relevance: 62, topicalScore: 52, year: 2020, citations: 10,
  },
];

for (const q of [SEARCH_FORM, QUESTIONS[2]]) {
  await test(`at least 2 condensation papers citable, live junk not: ${q}`, () => {
    const citable = citableTitles(q, [...ON, ...OFF]);
    const on = citable.filter((t) => ON.some((p) => p.title === t));
    assert.ok(on.length >= 2,
      `expected at least 2 citable condensation papers, got ${JSON.stringify(citable)}`);
    assert.ok(!citable.some((t) => OFF.some((p) => p.title === t)),
      `live junk citable: ${JSON.stringify(citable)}`);
  });
}

await test("controls: bare fog and mirror words resolve no bridge, open no lane", () => {
  const controls = [
    "why does fog form over the valley in the morning",
    "why do I get brain fog after lunch",
    "what size bathroom mirror should I buy",
    "how do mirror neurons work",
  ];
  for (const q of controls) {
    assert.equal(S.isMirrorFogShapeQuery(q), false, `lane opened on ${q}`);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(!bridge.includes("fogging"),
      `${q} bridged to fogging: ${JSON.stringify(bridge)}`);
  }
});

await test("control: camera lens fog bridges to condensation, opens no mirror lane", () => {
  // Lens fogging is the same condensation physics, so the
  // bridge helping it is correct. The mirror lane stays
  // mirror only.
  const q = "why does my camera lens fog up outside";
  assert.equal(S.isMirrorFogShapeQuery(q), false);
  const bridge = S.phraseConceptBridgeTerms(q, null, []);
  assert.ok(bridge.includes("condensation"),
    `lens fog lost the condensation bridge: ${JSON.stringify(bridge)}`);
});

await test("controls: sky, stitch, grass, stomach, moon bridges stand", () => {
  const cases = [
    ["Why does the sky look orange when the sun is setting but blue in the middle of the day?", "rayleigh scattering"],
    ["Why do I get a sharp stitch in my side if I run right after eating a big meal?", "exercise related transient abdominal pain"],
    ["Why does the yard smell so strong right after the grass is cut?", "green leaf volatiles"],
    ["why does my stomach growl when I have not eaten", "borborygmus"],
    ["why does the moon seem huge when it first comes up", "moon illusion"],
  ];
  for (const [q, field] of cases) {
    assert.equal(S.isMirrorFogShapeQuery(q), false, `mirror lane opened on ${q}`);
    const surface = S.canonicalQueryForms(q).surface;
    const focused = (S.focusedPhraseBridgeQuery(surface, null) || "").toLowerCase();
    assert.ok(focused.includes(field),
      `${q} focused query lost ${field}: ${focused}`);
  }
});

await test("controls: thread topic change, small talk, melatonin kids hold", () => {
  const mirrorHistory = [
    { role: "user", content: "Why does a hot shower fog up the bathroom mirror?" },
    { role: "assistant", content: "Fogging is condensation of warm humid air on a cooler surface.", sources: [] },
  ];
  for (const q of ["why is the sky blue", "thanks, that was helpful", "hello, how are you"]) {
    assert.equal(resolveThreadContext(q, mirrorHistory).dependent, false,
      `hijacked as follow up: ${q}`);
  }
  const mel = [
    { role: "user", content: "does melatonin help you fall asleep" },
    { role: "assistant", content: "Melatonin shortened the time to fall asleep by about seven minutes.", sources: [] },
  ];
  assert.equal(resolveThreadContext("what about in kids", mel).dependent, true);
  const t = resolveThreadContext(
    "So why does wiping it with a dry towel only clear it for a few seconds?",
    mirrorHistory);
  assert.equal(t.dependent, true);
  assert.equal(t.searchQuery, SEARCH_FORM);
});

/* Handler drill in the live shape: dead resolver legs, the
 * general engines return only the live collision shelf for
 * surface word queries, and condensation papers arrive only
 * on queries that carry the field words. The answer must
 * teach the wiping, cite at least two, and keep the thread. */
const ONPOINT = [
  {
    title: "Surface condensation and dew point control on bathroom mirrors",
    doi: "10.1000/mirrorfog1", pubYear: "2021", citedByCount: 20,
    authorString: "Doe J, Roe K", journalTitle: "Journal of Building Physics",
    abstractText: "Humid air condenses on a bathroom mirror held below the dew point, forming droplets that scatter light and fog the surface. Wiping the mirror with a dry towel removes droplets briefly, but condensation reforms within seconds while humid air remains and the mirror stays below the dew point.",
  },
  {
    title: "Droplet condensation and anti fogging behavior on glass surfaces",
    doi: "10.1000/mirrorfog2", pubYear: "2019", citedByCount: 45,
    authorString: "Smith A, Lee B", journalTitle: "Indoor Air Studies",
    abstractText: "Fogging occurs when water vapor condenses into droplets on a cool glass surface below the dew point of humid air. Droplets reform after wiping while humid air keeps supplying vapor, so a wiped mirror fogs again within seconds until the surface warms or the air dries.",
  },
];
const JUNK = {
  title: "The Bacterial Community Diversity of Bathroom Hot Tap Water Was Significantly Lower Than That of Cold Tap and Shower Water",
  doi: "10.3389/fmicb.2021.625324", pubYear: "2021", citedByCount: 13,
  authorString: "Zhang C et al", journalTitle: "Frontiers in Microbiology",
  abstractText: "Hot tap water in a simulated premise plumbing system had lower bacterial diversity than cold tap and shower water in a bathroom.",
};
const DRAFT =
  "Wiping the mirror with a dry **towel** removes the **condensation** droplets only briefly, and condensation reforms within **seconds** while humid air remains and the mirror stays below the **dew point** [1][2]. " +
  "The **fog** returns after wiping because the shower keeps supplying humid air and water vapor keeps condensing on the cool glass [1][2]. " +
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

await test("drill: field word retrieval answers the wiping, cited multiple", async () => {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const realRandom = Math.random;
  const bodies = [];
  const urls = [];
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
    urls.push(decodeURIComponent(u).toLowerCase());
    const body = typeof opts.body === "string" ? opts.body : "";
    if (/openrouter\.ai|api\.groq\.com|generativelanguage|api\.mistral\.ai|integrate\.api\.nvidia\.com/.test(u)) {
      bodies.push(body);
      if (body.includes("query-understanding module for Cerebrum")) {
        if (u.includes("openrouter")) return jsonRes({ error: "rate limited" }, 429);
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
    const fieldQuery = /condensation|dew point|dew\+point/.test(decodeURIComponent(u).toLowerCase());
    if (u.includes("ebi.ac.uk/europepmc")) {
      if (u.includes("BODY")) return jsonRes({ resultList: { result: [] } });
      return jsonRes({ resultList: { result: fieldQuery ? ONPOINT : [JUNK] } });
    }
    if (u.includes("eutils.ncbi.nlm.nih.gov")) {
      if (u.includes("esearch")) return jsonRes({ esearchresult: { idlist: [] } });
      if (u.includes("esummary")) return jsonRes({ result: {} });
      return new Response("", { status: 200 });
    }
    if (u.includes("export.arxiv.org")) return new Response("", { status: 200 });
    if (u.includes("api.openalex.org")) {
      const works = (fieldQuery ? ONPOINT : [JUNK]).map((p) => ({
        title: p.title, doi: "https://doi.org/" + p.doi,
        publication_year: Number(p.pubYear), cited_by_count: p.citedByCount,
        authorships: [{ author: { display_name: "Doe J" } }],
        primary_location: { source: { display_name: p.journalTitle } },
        abstract_inverted_index: Object.fromEntries(
          p.abstractText.split(/\s+/).map((w, i) => [w, [i]])),
      }));
      return jsonRes({ results: works });
    }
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
      { role: "user", content: "Why does a hot shower fog up the bathroom mirror?" },
      {
        role: "assistant",
        content: "Fogging is caused by condensation of warm, humid air on a cooler surface. The shower heats water, producing saturated steam, and that moisture laden air contacts the cooler mirror surface, causing water vapor to condense into tiny droplets.",
        sources: [{ title: JUNK.title, doi: JUNK.doi, year: "2021" }],
      },
    ];
    const request = new Request("https://askcerebrum.org/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: "So why does wiping it with a dry towel only clear it for a few seconds?",
        history, settings: { factCheck: true },
      }),
    });
    const res = await S.onRequest({
      request, env, waitUntil: () => {},
      data: { ledger: S.createSubrequestLedger() },
    });
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.ok(urls.some((u) => /condensation/.test(u) && /fogging/.test(u)),
      "no executed query carried the field words");
    assert.equal(j.synthesisMode, "ai",
      `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)}`);
    assert.ok(/wiping/i.test(j.answer || "") && /seconds/i.test(j.answer || ""),
      `answer never teaches the wiping: ${String(j.answer || "").slice(0, 400)}`);
    assert.ok(Array.isArray(j.sources) && j.sources.length >= 2,
      `cited below multiple: ${JSON.stringify((j.sources || []).map((s) => s.title))}`);
    assert.ok(!j.sources.some((s) => /Bacterial Community/.test(s.title || "")),
      "live junk cited");
    const salad = bodies.join("\n");
    assert.ok(salad.includes("Why does a hot shower fog up the bathroom mirror?"),
      "no synthesis prompt carried the previous question");
  } finally {
    globalThis.fetch = realFetch;
    globalThis.caches = realCaches;
    Math.random = realRandom;
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

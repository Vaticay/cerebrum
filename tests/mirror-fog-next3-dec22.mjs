/**
 * Lane A, next3 Dec 22 2026. q04 towel follow up, second death.
 *
 * Live on c4af976, probes-after q04: mode ai, cited 0, No
 * papers found, gathered 101, deduped 96, excludedWeak 90,
 * shelf 6, finalList 0, databasesAnswered 8. The shape fired
 * on the follow up search form and the foundational lane ran
 * (europePMC 3 attempts, pubmed 2, openAlex 3: rung plus lane
 * boolean plus founding form). The wall moved: every lane
 * string carried dew point, and the lane legs sort by
 * citations, so dew point pulled the meteorology classics.
 * The live shelf was bathroom hot tap bacteria, a haplotype
 * map of the human genome, the hot spring origin of life,
 * automatic wiping on passive dew collection, water dew point
 * of natural gas, stable isotopes in precipitation, and dew
 * point during fog recurrences in Azerbaijan. Four passed the
 * programmatic passes, the citation gate correctly killed all
 * four, finalList read 0. No antifogging or surface
 * condensation paper ever reached the shelf, because no lane
 * string asked for fogging on a surface without also asking
 * for the dew point literature that outcites it.
 *
 * Fix shape pinned here: dew point leaves every executed
 * lane string (boolean, founding form, lane core, bridge,
 * focused string, structured OR slot) while staying in the
 * concept group for the gate. The lane asks condensation
 * with fogging, antifogging, mirror, or glazing, the surface
 * words the antifogging literature files under. Controls:
 * topic change, small talk, a dry towel laundry question,
 * and a mirror photo question open no lane and bridge
 * nowhere near condensation. Live dew junk stays uncitable.
 *
 * Run with: node tests/mirror-fog-next3-dec22.mjs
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
const Q03 = "Why does a hot shower fog up the bathroom mirror?";
const Q04 = "So why does wiping it with a dry towel only clear it for a few seconds?";

function citableTitles(q, papers) {
  const passedShelf = S.programmaticValidationPasses(q, papers.map((p) => ({ ...p })), null);
  const ctx = S.conceptGateContext(passedShelf, q, null);
  return passedShelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title);
}

for (const q of [SEARCH_FORM, Q03]) {
  await test(`no dew point in any executed string: ${q}`, () => {
    assert.equal(S.isMirrorFogShapeQuery(q), true);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(bridge.includes("condensation"),
      `no condensation in bridge ${JSON.stringify(bridge)}`);
    assert.ok(bridge.includes("fogging"),
      `no fogging in bridge ${JSON.stringify(bridge)}`);
    assert.ok(!bridge.includes("dew point"),
      `bridge still carries dew point ${JSON.stringify(bridge)}`);
    const focused = (S.focusedPhraseBridgeQuery(q, null) || "").toLowerCase();
    assert.ok(focused.includes("condensation") && focused.includes("fogging"),
      `focused query lacks surface field words: ${focused}`);
    assert.ok(!focused.includes("dew"),
      `focused query still carries dew point: ${focused}`);
    assert.ok(!/\b(dry|towel|seconds|desiccation)\b/.test(focused),
      `focused query carries the towel state: ${focused}`);
    const sq = S.buildStructuredQuery(q, null).toLowerCase();
    assert.ok(sq.includes("condensation") && sq.includes("fogging"),
      `structured query lacks surface field words: ${sq}`);
    assert.ok(!sq.includes("dew point"),
      `structured query still ORs dew point: ${sq}`);
    assert.ok(!sq.includes("desiccation"),
      `structured query still ANDs the dry group: ${sq}`);
  });
}

await test("lane boolean and founding form ask surfaces, not dew point", () => {
  assert.equal(S.mirrorFogLaneBoolean(),
    "condensation AND (fogging OR mirror OR glazing OR droplet OR droplets)");
  assert.equal(S.foundationalFormQuery(SEARCH_FORM, null),
    "fogging condensation");
  assert.equal(S.foundationalFormQuery(Q03, null),
    "fogging condensation");
});

await test("lane core and vocabulary carry no dew point", () => {
  const laneBlock = src.slice(src.indexOf("} else if (mirrorShape) {"),
    src.indexOf("} else if (methodShape && methodLaneUsesExpandedCore"));
  assert.ok(laneBlock.includes('lanePush("condensation")'),
    "lane core lost condensation");
  assert.ok(laneBlock.includes('lanePush("fogging")'),
    "lane core does not push fogging");
  assert.ok(!laneBlock.includes("dew point"),
    "lane core still pushes dew point");
  assert.ok(/mirrorShape\s*\n?\s*\? \["droplets", "glass"\]/.test(src),
    "lane vocabulary is not droplets and glass");
});

/* Realistic antifogging papers, modeled on the printed
 * literature (laser structured superhydrophilic glass,
 * anti fogging coatings on glazed doors). Neither names a
 * bathroom, shower, towel, or seconds in the title. The
 * gate must admit them on the condensation concept. Off
 * papers are the exact live shelf. */
const ON = [
  {
    title: "Transparent laser-structured glasses with superhydrophilic properties for anti-fogging applications",
    abstract: "Fogging of glass occurs on surfaces that are colder than their humid environment. Water condenses in the form of small droplets on the surface, and these droplets scatter light and blur vision through the glass. Anti fogging surfaces spread the condensate into a film instead of scattering droplets. While humid air keeps supplying vapor to a cold surface, condensation reforms after droplets are removed.",
    relevance: 70, topicalScore: 62, year: 2019, citations: 45,
  },
  {
    title: "CFD simulation of anti-fogging coatings performance in refrigerated display cabinets",
    abstract: "Fogging and defogging on the glass door of a display cabinet were simulated. Mist deposition takes place on the glass surface when condensation of indoor humidity occurs on the cold surface, forming tiny droplets that scatter light. Defogging depends on the surface warming or the humid air being removed, because condensation reforms while the glass stays cold and the air stays humid.",
    relevance: 68, topicalScore: 60, year: 2021, citations: 20,
  },
  {
    title: "Surface condensation and droplet fogging on indoor glazing",
    abstract: "Humid room air condenses on glazing held below the dew point, forming droplets that fog the surface. Wiping removes droplets only briefly. Condensation reforms within seconds while the air stays humid and the surface stays cool, so a wiped mirror fogs again until the surface warms.",
    relevance: 72, topicalScore: 64, year: 2018, citations: 38,
  },
];
const OFF = [
  {
    title: "The Bacterial Community Diversity of Bathroom Hot Tap Water Was Significantly Lower Than That of Cold Tap and Shower Water",
    abstract: "Hot tap water in a simulated premise plumbing system had lower bacterial diversity than cold tap and shower water, with Proteobacteria and Firmicutes dominant.",
    relevance: 66, topicalScore: 56, year: 2021, citations: 13,
  },
  {
    title: "Automatic wiping effect on passive dew collection",
    abstract: "A wiping mechanism improved passive dew collection yield from radiative cooling surfaces overnight. Dew mass collected per area increased when condensed water was wiped into a gutter.",
    relevance: 64, topicalScore: 54, year: 2020, citations: 9,
  },
  {
    title: "Discussion on Water Dew Point and Hydrocarbon Dew Point of Natural Gas",
    abstract: "Water dew point and hydrocarbon dew point measurements for natural gas pipelines are compared, with condensation of heavier hydrocarbons at pipeline pressure.",
    relevance: 62, topicalScore: 52, year: 2017, citations: 6,
  },
  {
    title: "Stable isotopes in precipitation",
    abstract: "Stable isotope ratios in precipitation vary with condensation temperature and dew point of the air mass, recording moisture source and rainout history.",
    relevance: 62, topicalScore: 52, year: 1964, citations: 900,
  },
  {
    title: "THE ROLE OF AIR TEMPERATURE AND DEW POINT DURING FOG RECURRENCES ON THE ABSHERON PENINSULA (AZERBAIJAN)",
    abstract: "Air temperature and dew point depression were analyzed during fog recurrences on the Absheron Peninsula, relating fog formation to humid air cooling overnight.",
    relevance: 60, topicalScore: 50, year: 2022, citations: 4,
  },
];

for (const q of [SEARCH_FORM, Q03]) {
  await test(`at least 2 antifogging papers citable, live dew junk not: ${q}`, () => {
    const citable = citableTitles(q, [...ON, ...OFF]);
    const on = citable.filter((t) => ON.some((p) => p.title === t));
    assert.ok(on.length >= 2,
      `expected at least 2 citable antifogging papers, got ${JSON.stringify(citable)}`);
    assert.ok(!citable.some((t) => OFF.some((p) => p.title === t)),
      `live junk citable: ${JSON.stringify(citable)}`);
  });
}

await test("controls: topic change, small talk, laundry, mirror photo hold", () => {
  const mirrorHistory = [
    { role: "user", content: Q03 },
    { role: "assistant", content: "Fogging is condensation of warm humid air on a cooler surface.", sources: [] },
  ];
  for (const q of ["why is the sky blue", "thanks, that was helpful", "hello, how are you"]) {
    assert.equal(resolveThreadContext(q, mirrorHistory).dependent, false,
      `hijacked as follow up: ${q}`);
  }
  const t = resolveThreadContext(Q04, mirrorHistory);
  assert.equal(t.dependent, true);
  assert.equal(t.searchQuery, SEARCH_FORM);
  for (const q of [
    "how do I dry a wet towel fast after laundry",
    "why does my mirror photo look flipped in pictures",
    "what size bathroom mirror should I buy",
    "why does fog form over the valley in the morning",
    "why do I get brain fog after lunch",
  ]) {
    assert.equal(S.isMirrorFogShapeQuery(q), false, `lane opened on ${q}`);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(!bridge.includes("condensation"),
      `${q} bridged to condensation: ${JSON.stringify(bridge)}`);
  }
});

/* Handler drill in the exact live shape. Engines behave the
 * way the live draw behaved: any executed string carrying
 * dew point returns the meteorology shelf in citation order,
 * surface fogging strings return the antifogging papers,
 * and plain surface word strings return the bathroom
 * collision. The answer must teach the wiping, cite at
 * least two, and keep the thread. */
const ONPOINT = [
  {
    title: ON[0].title, doi: "10.1007/s00339-019-2953-6", pubYear: "2019",
    citedByCount: 45, authorString: "Doe J, Roe K",
    journalTitle: "Applied Physics A", abstractText: ON[0].abstract,
  },
  {
    title: ON[2].title, doi: "10.1000/glazingfog3", pubYear: "2018",
    citedByCount: 38, authorString: "Smith A, Lee B",
    journalTitle: "Indoor Air Studies", abstractText: ON[2].abstract,
  },
];
const DEWJUNK = OFF.slice(1).map((p, i) => ({
  title: p.title, doi: `10.1000/dewjunk${i}`, pubYear: "2020",
  citedByCount: 900 - i * 100, authorString: "Junk A et al",
  journalTitle: "Meteorology Letters", abstractText: p.abstract,
}));
const JUNK = {
  title: OFF[0].title, doi: "10.3389/fmicb.2021.625324", pubYear: "2021",
  citedByCount: 13, authorString: "Zhang C et al",
  journalTitle: "Frontiers in Microbiology", abstractText: OFF[0].abstract,
};
const DRAFT =
  "Wiping the mirror with a dry **towel** removes the **condensation** droplets only briefly, and condensation reforms within **seconds** while humid air remains and the mirror stays cold [1][2]. " +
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

async function drill(query, history) {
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
    const decoded = decodeURIComponent(u).toLowerCase();
    urls.push(decoded);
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
    const dewQuery = /dew[+ ]point/.test(decoded);
    const surfaceQuery = /fogging|antifogging/.test(decoded)
      || (/condensation/.test(decoded) && /mirror|glazing|glass/.test(decoded));
    const papers = dewQuery ? DEWJUNK : surfaceQuery ? ONPOINT : [JUNK];
    if (u.includes("ebi.ac.uk/europepmc")) {
      if (u.includes("BODY")) return jsonRes({ resultList: { result: [] } });
      return jsonRes({ resultList: { result: papers } });
    }
    if (u.includes("eutils.ncbi.nlm.nih.gov")) {
      if (u.includes("esearch")) return jsonRes({ esearchresult: { idlist: [] } });
      if (u.includes("esummary")) return jsonRes({ result: {} });
      return new Response("", { status: 200 });
    }
    if (u.includes("export.arxiv.org")) return new Response("", { status: 200 });
    if (u.includes("api.openalex.org")) {
      const works = papers.map((p) => ({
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
    const request = new Request("https://askcerebrum.org/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, history, settings: { factCheck: true } }),
    });
    const res = await S.onRequest({
      request, env, waitUntil: () => {},
      data: { ledger: S.createSubrequestLedger() },
    });
    assert.equal(res.status, 200);
    const j = await res.json();
    return { j, urls, bodies };
  } finally {
    globalThis.fetch = realFetch;
    globalThis.caches = realCaches;
    Math.random = realRandom;
  }
}

await test("drill q04 exact live form: cited at least two, teaches wiping seconds", async () => {
  const history = [
    { role: "user", content: Q03 },
    {
      role: "assistant",
      content: "Fogging is caused by condensation of warm, humid air on a cooler surface. The shower heats water, producing saturated steam, and that moisture laden air contacts the cooler mirror surface, causing water vapor to condense into tiny droplets.",
      sources: [{ title: JUNK.title, doi: JUNK.doi, year: "2021" }],
    },
  ];
  const { j, urls, bodies } = await drill(Q04, history);
  assert.ok(urls.some((u) => /fogging/.test(u) && /condensation/.test(u)),
    "no executed query carried the surface field words");
  assert.equal(j.synthesisMode, "ai",
    `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)}`);
  assert.ok(/wiping/i.test(j.answer || "") && /seconds/i.test(j.answer || ""),
    `answer never teaches the wiping: ${String(j.answer || "").slice(0, 400)}`);
  assert.ok(Array.isArray(j.sources) && j.sources.length >= 2,
    `cited below multiple: ${JSON.stringify((j.sources || []).map((s) => s.title))}`);
  assert.ok(!j.sources.some((s) => /Bacterial Community|Dew Point|Stable isotopes|Absheron/i.test(s.title || "")),
    `live junk cited: ${JSON.stringify(j.sources.map((s) => s.title))}`);
  assert.ok(bodies.join("\n").includes(Q03),
    "no synthesis prompt carried the previous question");
});

await test("drill q03 first question: cited at least two", async () => {
  const { j } = await drill(Q03, []);
  assert.equal(j.synthesisMode, "ai",
    `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)}`);
  assert.ok(Array.isArray(j.sources) && j.sources.length >= 2,
    `cited below multiple: ${JSON.stringify((j.sources || []).map((s) => s.title))}`);
  assert.ok(!j.sources.some((s) => /Bacterial Community|Dew Point|Stable isotopes|Absheron/i.test(s.title || "")),
    `live junk cited: ${JSON.stringify(j.sources.map((s) => s.title))}`);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

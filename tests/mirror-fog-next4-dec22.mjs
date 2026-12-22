/**
 * Lane A, next4 Dec 22 2026. Mirror shelf quality.
 *
 * Live on 9eddb93, probes-after q04: ai, cited 3, gathered 94,
 * shelf 15, finalList 5, databasesAnswered 6, and the answer
 * admits the papers do not examine wiping. Cited: laparoscopic
 * lens heating and wiping, semantic object recognition through
 * fogged mirrors, carboxy functionalized antifog hard coating.
 * q03: extractive, cited 8, shelf 25, finalList 11, coating
 * papers lead, and nickel alloy hot fogging, insect fogging,
 * and road fog detection are cited. Synthesis legs failed on
 * rate limits that draw, but the shelf itself is the wall: the
 * lane boolean asks for antifogging, the focused string trails
 * fog hot bathroom, the follow up slice is ungated paper order,
 * and nothing ranks condensation mechanism papers ahead of
 * coating, lens, recognition, metallurgy, insect, and road
 * papers on a plain why question.
 *
 * Fix shape pinned here: mechanism facets (vapor or humid air,
 * cold surface or dew point, droplet condensation, light
 * scattering, wiping and recondensing) rank the shelf, off
 * class papers leave the evidence slice when at least two
 * mechanism papers stand, and none of that applies when the
 * question itself asks about coatings or antifog products.
 * Titles below are the exact live cited titles. Abstracts are
 * fixture shaped from the live answer extracts.
 *
 * Run with: node tests/mirror-fog-next4-dec22.mjs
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
const PHRASINGS = [Q03, SEARCH_FORM, "why does the bathroom mirror steam up when I shower"];

const MECH = [
  {
    title: "Water drop-surface interactions as the basis for the design of anti-fogging surfaces: Theory, practice, and applications trends.",
    abstract: "The formation of minute water drops on glass and polymer surfaces detrimentally reduces light transmitting capability and causes concerns in applications such as eyeglasses, windshields, and mirrors. Humid air condenses on a surface colder than the dew point, and the droplets scatter light instead of passing it through.",
    relevance: 70, topicalScore: 62, year: 2020, citations: 80,
  },
  {
    title: "Surface condensation and droplet fogging on indoor glazing",
    abstract: "Humid room air condenses on glazing held below the dew point, forming droplets that fog the surface and scatter light. Wiping removes droplets only briefly. Condensation reforms within seconds while the air stays humid and the surface stays cool, so a wiped mirror fogs again until the surface warms.",
    relevance: 72, topicalScore: 64, year: 2018, citations: 38,
  },
  {
    title: "Experimental investigation on condensation performance of the processed windshield surface of electric vehicles",
    abstract: "Water vapor in humid cabin air condenses as droplets on the cold windshield glass when the surface temperature falls below the dew point. The droplet layer scatters light and reduces visibility, and condensation returns while humid air keeps reaching the cold surface.",
    relevance: 66, topicalScore: 58, year: 2022, citations: 12,
  },
];
const OFF = [
  {
    title: "Essential heating and wiping time for preventing of laparoscopic lens fogging",
    abstract: "Laparoscopic lens fogging during surgery was prevented by heating the lens and wiping it. Heating time and wiping time for the laparoscope were measured in patients.",
    relevance: 74, topicalScore: 66, year: 2019, citations: 30,
  },
  {
    title: "Semantic Apertures: Recognizing Structure Under Competing Visual Content",
    abstract: "Semantic object recognition through fogged mirrors and other competing visual content was benchmarked. The model recognizes shapes under heavy synthetic fog composites.",
    relevance: 73, topicalScore: 65, year: 2023, citations: 25,
  },
  {
    title: "Preparation of Antifog Hard Coatings Based on Carboxy-Functionalized Polyhedral Oligomeric Silsesquioxane Cross-Linked with Oligo(ethylene glycol)s",
    abstract: "Antifog hard coatings were prepared from carboxy functionalized polyhedral oligomeric silsesquioxane cross linked with oligo ethylene glycols. The coating stayed clear in warm water vapor at 40 degrees Celsius and showed high hardness.",
    relevance: 73, topicalScore: 65, year: 2021, citations: 40,
  },
  {
    title: "Durable Anti‐fogging Polymer Coatings Based on C,H Insertion Cross–linking (CHic) That Are User and Environmentally Friendly",
    abstract: "The novel photoreactive copolymer forms durable anti fogging coatings via C,H insertion cross linking initiated by brief irradiation with ambient light. The resulting surfaces allow water to condense into a uniform thin film, maintaining high substrate transparency even after frequent washing.",
    relevance: 72, topicalScore: 64, year: 2022, citations: 55,
  },
  {
    title: "Numerical simulation of the nickel alloy microstructure formed in the process of hot fogging",
    abstract: "The paper presents a comprehensive analysis of the deformation and thermal states of the Waspaloy alloy billet heated to initial temperatures of 1100 and 1150 degrees. Dynamic recrystallization of the nickel alloy microstructure during hot fogging was simulated.",
    relevance: 71, topicalScore: 63, year: 2021, citations: 9,
  },
  {
    title: "Effective insect fogging - The origin of sea breezes - Hot air balloons",
    abstract: "Effective insect fogging with pesticide aerosols is discussed beside sea breezes and hot air balloons. Fogging machines disperse insecticide droplets over fields.",
    relevance: 70, topicalScore: 62, year: 2015, citations: 4,
  },
  {
    title: "Fast Fog Detection for De-Fogging of Road Driving Images",
    abstract: "Fast fog detection for de fogging of road driving images is proposed. The algorithm detects fog in traffic camera images and enhances visibility for drivers.",
    relevance: 70, topicalScore: 62, year: 2020, citations: 60,
  },
  {
    title: "Current trends, challenges, and perspectives of anti-fogging technology: Surface and material design, fabrication strategies, and beyond",
    abstract: "Research on anti fogging surfaces has gained popularity. Surface and material design and fabrication strategies for anti fogging technology are reviewed for medical, photovoltaic, and food industry fields.",
    relevance: 71, topicalScore: 63, year: 2023, citations: 90,
  },
];

for (const q of PHRASINGS) {
  await test(`plain phrasing reaches mechanism words, no collision tail: ${q}`, () => {
    assert.equal(S.isMirrorFogShapeQuery(q), true, `shape did not fire: ${q}`);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(bridge.includes("condensation") && bridge.includes("fogging"),
      `bridge lacks mechanism words: ${JSON.stringify(bridge)}`);
    const focused = (S.focusedPhraseBridgeQuery(q, null) || "").toLowerCase();
    assert.ok(focused.includes("condensation") && focused.includes("fogging"),
      `focused lacks mechanism words: ${focused}`);
    assert.ok(!/\b(hot|bathroom|shower|dry|towel|seconds|dew)\b/.test(focused),
      `focused carries collision words: ${focused}`);
  });
}

await test("lane boolean and vocabulary ask droplets, not antifogging product", () => {
  assert.equal(S.mirrorFogLaneBoolean(),
    "condensation AND (fogging OR mirror OR glazing OR droplet OR droplets)");
  assert.ok(/mirrorShape\s*\n?\s*\? \["droplets", "glass"\]/.test(src),
    "lane vocabulary is not droplets and glass");
});

for (const q of PHRASINGS) {
  await test(`mechanism papers lead and off class leaves slice: ${q}`, () => {
    assert.equal(typeof S.orderShelfForMirrorFog, "function",
      "orderShelfForMirrorFog is not exported");
    const shelf = [...OFF, ...MECH].map((p) => ({ ...p }));
    const ordered = S.orderShelfForMirrorFog(shelf, shelf, q);
    const titles = ordered.map((p) => p.title);
    const mechTitles = MECH.map((p) => p.title);
    assert.ok(mechTitles.includes(titles[0]) && mechTitles.includes(titles[1]),
      `mechanism papers do not lead: ${JSON.stringify(titles.slice(0, 4))}`);
    assert.ok(!titles.some((t) => OFF.some((p) => p.title === t)),
      `off class paper stayed in evidence slice: ${JSON.stringify(titles)}`);
  });
}

await test("topic filter drops collision fog literatures, keeps mechanism", () => {
  const passedShelf = S.programmaticValidationPasses(Q03,
    [...MECH, ...OFF].map((p) => ({ ...p })), null);
  const titles = passedShelf.map((p) => p.title);
  for (const junk of ["nickel alloy", "insect fogging", "Road Driving", "Semantic Apertures"]) {
    assert.ok(!titles.some((t) => t.includes(junk)),
      `${junk} survived the passes: ${JSON.stringify(titles)}`);
  }
  assert.ok(titles.filter((t) => MECH.some((p) => p.title === t)).length >= 2,
    `mechanism papers died in passes: ${JSON.stringify(titles)}`);
});

await test("controls: coating and lens questions keep their literature", () => {
  assert.equal(S.isMirrorFogShapeQuery("how do antifog coatings work"), false);
  assert.equal(S.isMirrorFogShapeQuery("how is laparoscopic lens fogging prevented"), false);
  const productQ = "how do antifog coatings stop a bathroom mirror fogging";
  assert.equal(S.isMirrorFogShapeQuery(productQ), true);
  const shelf = [OFF[2], OFF[3], ...MECH].map((p) => ({ ...p }));
  const ordered = S.orderShelfForMirrorFog(shelf, shelf, productQ);
  assert.equal(ordered[0].title, OFF[2].title,
    "coating paper demoted on a coating question");
  assert.ok(ordered.some((p) => p.title === OFF[3].title),
    "coating paper trimmed on a coating question");
  const passedShelf = S.programmaticValidationPasses(productQ,
    [OFF[2], OFF[3]].map((p) => ({ ...p })), null);
  assert.ok(passedShelf.length >= 1, "coating papers died in passes on coating question");
});

await test("controls: laundry, mirror photo, topic change, small talk hold", () => {
  const mirrorHistory = [
    { role: "user", content: Q03 },
    { role: "assistant", content: "Fogging is condensation of warm humid air on a cooler surface.", sources: [] },
  ];
  for (const q of ["why is the sky blue", "thanks, that was helpful", "hello, how are you"]) {
    assert.equal(resolveThreadContext(q, mirrorHistory).dependent, false,
      `hijacked as follow up: ${q}`);
  }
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

/* Handler drills, exact q03 and q04 requests. Engines return
 * the live shelf shape: off class papers first in relevance
 * order, mechanism papers behind them. The cited set must be
 * mechanism papers and the answer must teach the mechanism
 * first. */
const toEngine = (p, i) => ({
  title: p.title, doi: `10.1000/mirrornext4-${i}`, pubYear: String(p.year),
  citedByCount: p.citations, authorString: "Doe J, Roe K",
  journalTitle: "Surface Studies", abstractText: p.abstract,
});
const ENGINE_PAPERS = [...OFF, ...MECH].map(toEngine);
const JUNK = {
  title: "The Bacterial Community Diversity of Bathroom Hot Tap Water Was Significantly Lower Than That of Cold Tap and Shower Water",
  doi: "10.3389/fmicb.2021.625324", pubYear: "2021", citedByCount: 13,
  authorString: "Zhang C et al", journalTitle: "Frontiers in Microbiology",
  abstractText: "Hot tap water in a simulated premise plumbing system had lower bacterial diversity than cold tap and shower water.",
};
const DRAFT =
  "Warm humid air from the shower meets the cooler **mirror**, and water vapor **condenses** into tiny droplets on glass held below the dew point, and those droplets scatter light so the mirror looks fogged [1][2]. " +
  "Wiping with a dry towel removes the droplets only briefly, and condensation reforms within seconds while the bathroom air stays humid and the glass stays cool [1][2]. " +
  "The fog clears for good only when the mirror warms or the humid air leaves, because then vapor stops condensing on the surface [1][2].";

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
          search_strategy: "search mirror condensation droplets",
          key_terms: ["mirror", "condensation", "droplets", "wiping"],
          expected_fields: ["building physics"], complexity: "simple",
          needs_comparison: false, organisms: [], temporal_focus: "any",
          alternative_explanations: [], what_would_change_the_answer: "a study showing wiping stops recondensation",
          answer_approach: "teach the condensation mechanism first, then the evidence",
        }));
      }
      if (body.includes("literature search specialist")) {
        return chatRes(JSON.stringify([{ term: "mirror", alternates: ["bathroom mirror"] }]));
      }
      if (body.includes("relevance validator")) return chatRes(JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
      if (body.includes("ANSWER TO FACT-CHECK:")) return chatRes("not json");
      return chatRes(DRAFT);
    }
    const surfaceQuery = /fogging|condensation/.test(decoded);
    const papers = surfaceQuery ? ENGINE_PAPERS : [JUNK];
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

function assertMechanismCited(j, label) {
  assert.equal(j.synthesisMode, "ai",
    `${label} served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)}`);
  const titles = (j.sources || []).map((s) => s.title || "");
  const mech = titles.filter((t) => MECH.some((p) => p.title === t));
  assert.ok(mech.length >= 2,
    `${label} cited below two mechanism papers: ${JSON.stringify(titles)}`);
  assert.ok(!titles.some((t) => OFF.some((p) => p.title === t)),
    `${label} cited off class paper: ${JSON.stringify(titles)}`);
  const head = String(j.answer || "").slice(0, 500);
  assert.ok(/condens/i.test(head) && /droplet/i.test(head),
    `${label} answer does not teach mechanism first: ${head}`);
}

await test("drill q03 exact request: mechanism cited, taught first", async () => {
  const { j } = await drill(Q03, []);
  assertMechanismCited(j, "q03");
});

await test("drill q04 exact request: mechanism cited, taught first", async () => {
  const history = [
    { role: "user", content: Q03 },
    {
      role: "assistant",
      content: "Fogging is caused by condensation of warm, humid air on a cooler surface. The shower heats water, producing saturated steam, and that moisture laden air contacts the cooler mirror surface, causing water vapor to condense into tiny droplets.",
      sources: [{ title: JUNK.title, doi: JUNK.doi, year: "2021" }],
    },
  ];
  const { j, bodies } = await drill(Q04, history);
  assertMechanismCited(j, "q04");
  assert.ok(/wiping/i.test(j.answer || "") && /seconds/i.test(j.answer || ""),
    `q04 answer never teaches the wiping: ${String(j.answer || "").slice(0, 400)}`);
  assert.ok(bodies.join("\n").includes(Q03),
    "no synthesis prompt carried the previous question");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

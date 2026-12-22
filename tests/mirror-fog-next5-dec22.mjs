/**
 * Lane A, next5 Dec 22 2026. Mirror evidence slice ranking.
 *
 * Live on 983a3b4, probes-after q03: ai cited 4, gathered 82,
 * shelf 25, finalList 11. Cited, in slice order: Namib fog
 * geometrization, anti fogging tapes, fog harvesting, fog
 * formation facility. Further reading held the mechanism
 * papers: jumping droplet condensation, chilled mirror dew
 * point, dropwise condensation, condensation droplet sieve.
 * The answer pointed to no. q04: extractive cited 1, wax anti
 * fogging coating for masks, gathered 102, shelf 15,
 * finalList 1. Its evidence slice held 8 papers and validation
 * left 1.
 *
 * Fixtures below are the live evidence slices in live order,
 * exact titles. Abstracts for the cited junk are shaped from
 * the live answer extracts. Abstracts for the mechanism papers
 * are thin and title derived only, the hard case: a title that
 * names droplet condensation or a chilled mirror dew point has
 * to seat on that signal, not on a friendly abstract written
 * for the pin. Next4 facet counting read title and abstract
 * and asked for two facets, so every live mechanism title
 * scored one, dropwise condensation read as coating through
 * its wettability patterning words, and the junk classes that
 * actually arrived, harvesting, geometrization, tapes, and
 * facility, were never named as off classes at all.
 *
 * Run with: node tests/mirror-fog-next5-dec22.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const Q03 = "Why does a hot shower fog up the bathroom mirror?";
const Q04 = "So why does wiping it with a dry towel only clear it for a few seconds?";
const SEARCH_FORM = "hot shower fog bathroom mirror wiping dry towel clear seconds";

/* Live q03 evidence slice, live order, exact titles. */
const Q03_SLICE = [
  { title: "Investigating Thurston geometrization of three-dimensional manifolds with applications to Namib fog collection efficiency",
    abstract: "A statistical analysis of Namib Desert fog collectors identified a sharp transition in fog collection efficiency when ambient humidity exceeded 78.4 percent, linking this shift to a topological change in the modeled manifold.",
    year: 2025, citations: 0 },
  { title: "Stretchable Anti‐Fogging Tapes for Diverse Transparent Materials",
    abstract: "A stretchable anti fogging tape comprising a resilient elastic layer, a humidity insensitive anti fogging coating, and a reversible adhesive maintained high total transmittance and low diffuse transmittance under prolonged high humidity exposure.",
    year: 2024, citations: 5 },
  { title: "Fog Harvesting Via Multistage Edge‐Effect Condensation",
    abstract: "A printed pillar array coated with low surface energy nonadecane exploited edge effect condensation to concentrate droplet formation at pillar tops, achieving a water yield and highlighting how microscale geometric discontinuities amplify atmospheric water capture.",
    year: 2024, citations: 8 },
  { title: "Experimental Study of the Effects of Environmental and Fog Condensation Nuclei Parameters on the Rate of Fog Formation and Dissipation Using a New Laboratory Scale Fog Generation Facility",
    abstract: "Laboratory experiments with a fog generation chamber demonstrated that the number concentration, size distribution, and chemical composition of fog condensation nuclei affect fog visibility and stability, confirming that aerosol characteristics modulate droplet growth and dissipation in humid air.",
    year: 2023, citations: 6 },
  { title: "Programmable Jumping-Droplet Condensation",
    abstract: "Droplets condense on the surface and jump away.",
    year: 2024, citations: 3 },
  { title: "Surface properties of the chilled-mirror reveal dew point sensing performance via condensation process analysis",
    abstract: "Condensation on the chilled mirror is analysed.",
    year: 2024, citations: 2 },
  { title: "Performance analysis of a contactless nanostructure in solar-powered desalination system.",
    abstract: "A contactless nanostructure is analysed for desalination.",
    year: 2024, citations: 1 },
  { title: "Enhancing Dropwise Condensation through Bioinspired Wettability Patterning",
    abstract: "Water droplets condense on the patterned surface in dropwise condensation.",
    year: 2024, citations: 4 },
  { title: "Design of Abrasion-Resistant, Long-Lasting Antifog Coatings.",
    abstract: "Antifog coatings keep glass clear of fogging.",
    year: 2024, citations: 7 },
  { title: "Condensation droplet sieve",
    abstract: "Condensation droplets are sieved.",
    year: 2023, citations: 9 },
  { title: "Transparent Metasurfaces Counteracting Fogging by Harnessing Sunlight",
    abstract: "Transparent metasurfaces counteract fogging using sunlight.",
    year: 2024, citations: 6 },
];
const Q03_MECH = [
  "Programmable Jumping-Droplet Condensation",
  "Surface properties of the chilled-mirror reveal dew point sensing performance via condensation process analysis",
  "Enhancing Dropwise Condensation through Bioinspired Wettability Patterning",
  "Condensation droplet sieve",
];
const Q03_JUNK = Q03_SLICE.map((p) => p.title).filter((t) => !Q03_MECH.includes(t));

/* Live q04 evidence slice, live order, exact titles. Validation
 * then left only the wax anti fogging solution paper. */
const Q04_SLICE = [
  { title: "Predicting Condensation and Fogging Risks in Humid Ventilated Tunnels Through a Coupled Thermo–Hygro–Fluid Model",
    abstract: "Humid air, condensation and fogging risk are modelled.",
    year: 2024, citations: 2 },
  { title: "Durability and physical characterization of anti-fogging solution for 3D-printed clear masks and face shields",
    abstract: "A simple natural wax hydrophobic formulation can serve as a safe anti fogging coating for clear PPEs. The contact surface testing apparatus demonstrated good integrity of the antifogging surface.",
    year: 2023, citations: 3 },
  { title: "Fogging Control on LDPE/EVA Coextruded Films: Wettability Behavior and Its Correlation with Electric Performance",
    abstract: "Fogging control on coextruded films is studied.",
    year: 2024, citations: 1 },
  { title: "The role of Marangoni flows in the fogging of pharmaceutical vials.",
    abstract: "Marangoni flows in the fogging of vials are studied.",
    year: 2023, citations: 4 },
  { title: "Enhanced water production in pyramid solar stills: Utilizing suspended trays, fogging system, and forced condensation",
    abstract: "Water production in solar stills with a fogging system is studied.",
    year: 2024, citations: 5 },
  { title: "Rationally micropatterned antifogging hydrogels counteracting extreme condensation.",
    abstract: "Micropatterned antifogging hydrogels counteract condensation.",
    year: 2024, citations: 6 },
  { title: "Enhanced condensation of photoelectrothermally heated vapors using a superhydrophilic surface.",
    abstract: "Heated vapors condense as droplets on the surface.",
    year: 2024, citations: 3 },
  { title: "Using Paper as a Biomimetic Fog Harvesting Material",
    abstract: "Paper collects fog droplets as a biomimetic fog harvesting material.",
    year: 2023, citations: 2 },
];
const Q04_MECH = [
  "Predicting Condensation and Fogging Risks in Humid Ventilated Tunnels Through a Coupled Thermo–Hygro–Fluid Model",
  "Enhanced condensation of photoelectrothermally heated vapors using a superhydrophilic surface.",
];
const Q04_JUNK = [
  "Durability and physical characterization of anti-fogging solution for 3D-printed clear masks and face shields",
  "Fogging Control on LDPE/EVA Coextruded Films: Wettability Behavior and Its Correlation with Electric Performance",
  "Enhanced water production in pyramid solar stills: Utilizing suspended trays, fogging system, and forced condensation",
  "Rationally micropatterned antifogging hydrogels counteracting extreme condensation.",
  "Using Paper as a Biomimetic Fog Harvesting Material",
];

await test("live junk classes are named off class, mechanism titles are not", () => {
  for (const t of [...Q03_JUNK, ...Q04_JUNK]) {
    const p = [...Q03_SLICE, ...Q04_SLICE].find((x) => x.title === t);
    assert.ok(S.mirrorFogOffClass({ ...p }),
      `junk title has no off class: ${t}`);
  }
  for (const t of [...Q03_MECH, ...Q04_MECH]) {
    const p = [...Q03_SLICE, ...Q04_SLICE].find((x) => x.title === t);
    assert.equal(S.mirrorFogOffClass({ ...p }), null,
      `mechanism title read as off class: ${t}`);
    assert.equal(typeof S.mirrorFogIsMechanism, "function",
      "mirrorFogIsMechanism is not exported");
    assert.equal(S.mirrorFogIsMechanism({ ...p }), true,
      `mechanism title not recognised as mechanism: ${t}`);
  }
});

await test("q03 live slice: mechanism seats first, junk leaves the slice", () => {
  const shelf = Q03_SLICE.map((p) => ({ ...p }));
  const ordered = S.orderShelfForMirrorFog(shelf, shelf, Q03);
  const titles = ordered.map((p) => p.title);
  assert.ok(Q03_MECH.includes(titles[0]) && Q03_MECH.includes(titles[1]),
    `mechanism papers do not lead q03 slice: ${JSON.stringify(titles.slice(0, 4))}`);
  assert.ok(titles.filter((t) => Q03_MECH.includes(t)).length >= 2,
    `below two mechanism papers in q03 slice: ${JSON.stringify(titles)}`);
  assert.ok(!titles.some((t) => Q03_JUNK.includes(t)),
    `junk stayed in q03 evidence slice: ${JSON.stringify(titles)}`);
});

await test("q04 live slice: mechanism seats first, wax coating leaves", () => {
  const shelf = Q04_SLICE.map((p) => ({ ...p }));
  const ordered = S.orderShelfForMirrorFog(shelf, shelf, SEARCH_FORM);
  const titles = ordered.map((p) => p.title);
  assert.ok(Q04_MECH.includes(titles[0]) && Q04_MECH.includes(titles[1]),
    `mechanism papers do not lead q04 slice: ${JSON.stringify(titles.slice(0, 4))}`);
  assert.ok(!titles.some((t) => Q04_JUNK.includes(t)),
    `junk stayed in q04 evidence slice: ${JSON.stringify(titles)}`);
});

const PHRASINGS = [
  Q03,
  SEARCH_FORM,
  "why does the bathroom mirror steam up when I shower",
  "why does my bathroom mirror get all foggy after a shower",
  "why is the mirror all steamed up after my shower",
  "how come the bathroom mirror mists over in the shower",
  "why does the bathroom mirror go cloudy when I shower",
];
for (const q of PHRASINGS) {
  await test(`plain phrasing reaches mechanism words: ${q}`, () => {
    assert.equal(S.isMirrorFogShapeQuery(q), true, `shape did not fire: ${q}`);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(bridge.includes("condensation") && bridge.includes("fogging"),
      `bridge lacks mechanism words: ${JSON.stringify(bridge)}`);
    const focused = (S.focusedPhraseBridgeQuery(q, null) || "").toLowerCase();
    assert.ok(focused.includes("condensation") && focused.includes("fogging"),
      `focused lacks mechanism words: ${focused}`);
    assert.ok(!/\b(hot|bathroom|shower|dry|towel|seconds|dew)\b/.test(focused),
      `focused carries collision words: ${focused}`);
    const shelf = Q03_SLICE.map((p) => ({ ...p }));
    const titles = S.orderShelfForMirrorFog(shelf, shelf, q).map((p) => p.title);
    assert.ok(Q03_MECH.includes(titles[0]) && Q03_MECH.includes(titles[1]),
      `mechanism papers do not lead for ${q}: ${JSON.stringify(titles.slice(0, 3))}`);
  });
}

await test("topic filter drops harvesting geometrization facility, keeps mechanism", () => {
  const passedShelf = S.programmaticValidationPasses(Q03,
    Q03_SLICE.map((p) => ({ ...p })), null);
  const titles = passedShelf.map((p) => p.title);
  for (const junk of ["geometrization", "Fog Harvesting", "Fog Generation Facility", "desalination"]) {
    assert.ok(!titles.some((t) => t.includes(junk)),
      `${junk} survived the passes: ${JSON.stringify(titles)}`);
  }
  assert.ok(titles.filter((t) => Q03_MECH.includes(t)).length >= 2,
    `mechanism papers died in passes: ${JSON.stringify(titles)}`);
});

await test("controls: coating question keeps coating literature untouched", () => {
  assert.equal(S.isMirrorFogShapeQuery("how do antifog coatings work"), false);
  assert.equal(S.isMirrorFogShapeQuery("how is laparoscopic lens fogging prevented"), false);
  for (const productQ of [
    "how do antifog coatings stop a bathroom mirror fogging",
    "which anti fogging tape works best on a bathroom mirror",
    "how does a fog harvesting coating collect water from a mirror",
  ]) {
    const shelf = Q03_SLICE.map((p) => ({ ...p }));
    const ordered = S.orderShelfForMirrorFog(shelf, shelf, productQ);
    assert.equal(ordered.length, shelf.length,
      `papers trimmed on a product question: ${productQ}`);
    assert.equal(ordered[0].title, shelf[0].title,
      `shelf reordered on a product question: ${productQ}`);
  }
  const coatingQ = "how do antifog coatings stop a bathroom mirror fogging";
  const passedShelf = S.programmaticValidationPasses(coatingQ,
    Q03_SLICE.map((p) => ({ ...p })), null);
  assert.ok(passedShelf.some((p) => p.title.includes("Antifog Coatings")),
    "coating paper died in passes on a coating question");
});

await test("controls: weather, brain fog, photo, laundry, size hold", () => {
  for (const q of [
    "why does fog form over the valley in the morning",
    "why do I get brain fog after lunch",
    "why does my mirror photo look flipped in pictures",
    "how do I dry a wet towel fast after laundry",
    "what size bathroom mirror should I buy",
    "why does the valley mist over at dawn",
    "why is the sky cloudy today",
  ]) {
    assert.equal(S.isMirrorFogShapeQuery(q), false, `lane opened on ${q}`);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(!bridge.includes("condensation"),
      `${q} bridged to condensation: ${JSON.stringify(bridge)}`);
  }
});

/* Handler drills, exact q03 and q04 requests. Engines return
 * the live slices in live order. The validator mock behaves
 * the way the live q04 validator did: on the towel search form
 * it keeps only the wax anti fogging paper and rejects the
 * rest, so a mechanism slice that the validator can empty
 * back to one coating paper fails here the way it failed
 * live. On q03 it keeps everything, the way live kept 11. */
const DRILL_ABSTRACTS = {
  "Programmable Jumping-Droplet Condensation":
    "Water vapor in humid air undergoes jumping droplet condensation on glass, and droplets form on the mirror surface.",
  "Surface properties of the chilled-mirror reveal dew point sensing performance via condensation process analysis":
    "Water vapor in humid air condenses on a chilled mirror at the dew point, and droplets form on the glass surface.",
  "Enhancing Dropwise Condensation through Bioinspired Wettability Patterning":
    "Water vapor in humid air forms dropwise condensation droplets on glass, and droplets cover the mirror surface.",
  "Condensation droplet sieve":
    "Water vapor in humid air forms condensation droplets on glass, and droplets cover the mirror surface.",
  "Predicting Condensation and Fogging Risks in Humid Ventilated Tunnels Through a Coupled Thermo–Hygro–Fluid Model":
    "Condensation and fogging in humid air are modelled beside mirror fogging. Water vapor droplets form on cold glass.",
  "Enhanced condensation of photoelectrothermally heated vapors using a superhydrophilic surface.":
    "Heated water vapors in humid air condense as droplets on glass, and droplets fog the mirror surface.",
};
const toEngine = (p, i, tag) => ({
  title: p.title, doi: `10.1000/mirrornext5-${tag}-${i}`, pubYear: String(p.year),
  citedByCount: p.citations, authorString: "Doe J, Roe K",
  journalTitle: "Surface Studies", abstractText: DRILL_ABSTRACTS[p.title] || p.abstract,
});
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

async function drill(query, history, slice, tag) {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const realRandom = Math.random;
  const bodies = [];
  const enginePapers = slice.map((p, i) => toEngine(p, i, tag));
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
      if (joined.includes("relevance validator")) return { response: validatorReply(joined) };
      return { response: DRAFT };
    },
  };
  function validatorReply(body) {
    const ids = [...body.matchAll(/\[(\d+)\] "/g)].map((m) => Number(m[1]));
    const n = ids.length ? Math.max(...ids) : 11;
    if (/wiping dry towel/.test(body)) {
      const wax = body.indexOf("anti-fogging solution for 3D-printed");
      const before = wax >= 0 ? body.slice(0, wax) : "";
      const marks = [...before.matchAll(/\[(\d+)\] "/g)];
      const waxId = marks.length ? Number(marks[marks.length - 1][1]) : -1;
      return JSON.stringify(Array.from({ length: n }, (_, i) => ({
        id: i + 1, verdict: i + 1 === waxId ? "RELEVANT" : "IRRELEVANT",
      })));
    }
    return JSON.stringify(Array.from({ length: n }, (_, i) => i + 1));
  }
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const decoded = decodeURIComponent(u).toLowerCase();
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
      if (body.includes("relevance validator")) return chatRes(validatorReply(body));
      if (body.includes("ANSWER TO FACT-CHECK:")) return chatRes("not json");
      return chatRes(DRAFT);
    }
    const surfaceQuery = /fogging|condensation/.test(decoded);
    const papers = surfaceQuery ? enginePapers : [JUNK];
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
    return { j, bodies };
  } finally {
    globalThis.fetch = realFetch;
    globalThis.caches = realCaches;
    Math.random = realRandom;
  }
}

function assertMechanismCited(j, mechTitles, junkTitles, label) {
  assert.equal(j.synthesisMode, "ai",
    `${label} served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)}`);
  const titles = (j.sources || []).map((s) => s.title || "");
  const mech = titles.filter((t) => mechTitles.includes(t));
  assert.ok(mech.length >= 2,
    `${label} cited below two mechanism papers: ${JSON.stringify(titles)}`);
  assert.ok(!titles.some((t) => junkTitles.includes(t)),
    `${label} cited junk paper: ${JSON.stringify(titles)}`);
  const head = String(j.answer || "").slice(0, 500);
  assert.ok(/condens/i.test(head) && /droplet/i.test(head),
    `${label} answer does not teach mechanism first: ${head}`);
}

await test("drill q03 exact request: mechanism cited, taught first", async () => {
  const { j } = await drill(Q03, [], Q03_SLICE, "q03");
  assertMechanismCited(j, Q03_MECH, Q03_JUNK, "q03");
});

await test("drill q04 exact request: mechanism cited despite hostile validator", async () => {
  const history = [
    { role: "user", content: Q03 },
    {
      role: "assistant",
      content: "Fogging is caused by condensation of warm, humid air on a cooler surface. The shower heats water, producing saturated steam, and that moisture laden air contacts the cooler mirror surface, causing water vapor to condense into tiny droplets.",
      sources: [{ title: JUNK.title, doi: JUNK.doi, year: "2021" }],
    },
  ];
  const { j, bodies } = await drill(Q04, history, Q04_SLICE, "q04");
  assertMechanismCited(j, Q04_MECH, Q04_JUNK, "q04");
  assert.ok(/wiping/i.test(j.answer || "") && /seconds/i.test(j.answer || ""),
    `q04 answer never teaches the wiping: ${String(j.answer || "").slice(0, 400)}`);
  assert.ok(bodies.join("\n").includes(Q03),
    "no synthesis prompt carried the previous question");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Lane B, next8 Dec 22 2026. Fingers shelf ordering.
 * Live probe3 on f6bda1d: extractive, cited 3, and the
 * wrinkle pattern repeatability paper led the answer, so
 * the short answer taught overlaying fingertip images to
 * compare wrinkle pairs instead of the mechanism. The
 * sympathetic stimuli paper and the wrinkle test paper
 * sat behind it. The bridge topic matched and ordering
 * ran, but the fingers off class named only materials
 * collisions, nanotubes and thin films, so the
 * repeatability title read as a mechanism paper on its
 * abstract vasoconstriction words and kept the head.
 * These pins hold mechanism papers at the head, pattern
 * repeatability, fingerprint, and forensic titles out of
 * the slice once two mechanism papers stand, a thin draw
 * honest, and fingerprint identification questions on
 * their own literature.
 * Run with: node tests/fingers-shelf-next8-dec22-laneB.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const P = (title, abstract, relevance = 74) => ({
  title, abstract, relevance, topicalScore: relevance - 8,
  year: 2022, citations: 40,
});

// Mechanism papers: the probe sympathetic paper, a chain
// paper naming sweat duct, vasoconstriction, and skin
// volume buckling, and the probe wrinkle test paper.
const MECH1 = P(
  "Influence of Physical, Chemical, and Sympathetic Stimuli on Water-Immersion Finger Wrinkling",
  "Stimulated skin wrinkling reflects the integrity of the autonomic nervous system, eccrine sweat glands, and microcirculation. Water immersion usually elicits finger wrinkling. Time to grade III finger wrinkling varied with temperature, acidity, pressure, and caffeine, and no wrinkling followed ischemia.");
const MECH2 = P(
  "Sympathetic vasoconstriction and skin volume buckling in water immersion finger wrinkling",
  "Water reaching the sweat duct openings in glabrous fingertip skin triggers a sympathetic nerve signal. Sympathetic vasoconstriction narrows the small blood vessels, pulp volume falls, and the skin volume under the surface drops until the surface buckles into folds. The folds improve grip on wet objects.");
const MECH3 = P(
  "The optimal duration for the wrinkle test in a clinical setting",
  "The wrinkle test was timed in patients with complete laceration of a digital nerve. The average time to a positive wrinkling result was 24.5 minutes, and a 30 minute limit produced false negative results for some patients.");

// Off class in the live shape. Each abstract prints
// mechanism words, so facet counts alone would seat
// them. Their titles name the other literature.
const REPEAT = P(
  "On the repeatability of wrinkling topography patterns in the fingers of water immersed human skin.",
  "Finger wrinkling during and after water immersion, often called pruning, is an evolutionary mechanism that increases grip strength in water. Water induced finger wrinkles result from vasoconstriction, the tightening of blood vessels below the skin surface. Since these constricting blood vessels are stationary, the wrinkle pattern stays consistent over time, and images at two time points are overlaid to compare corresponding wrinkle pairs.",
  80);
const FINGERPRINT = P(
  "Fingerprint pattern identification from water immersed fingers",
  "Water immersion finger wrinkling follows sympathetic vasoconstriction, and the ridge pattern can still be matched for identification after immersion in forensic casework.",
  78);
const FORENSIC = P(
  "Forensic recovery of ridge patterns after prolonged immersion",
  "Aquatic wrinkling of glabrous skin changes the fingertip surface during immersion. Ridge detail was recovered for forensic comparison even where vasoconstriction had folded the skin.",
  76);

const QUESTIONS = [
  "why do my fingers wrinkle in the bath",
  "why do my fingers get wrinkly when I stay in the water",
  "why do I get wrinkly fingers after swimming in the pool",
  "why do my fingertips go wrinkly in the pool",
];

for (const q of QUESTIONS) {
  await test(`plain phrasing reads fingers mechanism: ${q}`, () => {
    assert.equal(S.bridgeMechanismTopic(q), "fingers wrinkle");
    assert.equal(S.isMechanismTeachQuery(q), true);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(bridge.includes("water immersion wrinkling"),
      `field words missing from bridge ${JSON.stringify(bridge)}`);
  });

  await test(`mechanism papers seat, off titles read off: ${q}`, () => {
    for (const p of [MECH1, MECH2, MECH3]) {
      assert.ok(S.bridgeMechanismFacets(p, q) >= 2,
        `facets below two: ${p.title} got ${S.bridgeMechanismFacets(p, q)}`);
      assert.ok(!S.bridgeMechanismOffClass(p, q),
        `mechanism paper read as off class: ${p.title}`);
    }
    for (const p of [REPEAT, FINGERPRINT, FORENSIC]) {
      assert.ok(S.bridgeMechanismOffClass(p, q),
        `off shape not off class: ${p.title}`);
    }
  });

  await test(`ordering: mechanism leads, pattern papers leave: ${q}`, () => {
    const shelf = [REPEAT, FINGERPRINT, MECH1];
    const pool = [REPEAT, FINGERPRINT, FORENSIC, MECH1, MECH2, MECH3];
    const ordered = S.orderShelfForBridgeMechanism(shelf, pool, q);
    const titles = ordered.map((p) => p.title);
    assert.ok([MECH1.title, MECH2.title, MECH3.title].includes(titles[0]),
      `head is not mechanism: ${JSON.stringify(titles)}`);
    assert.ok(titles.filter((t) =>
      [MECH1.title, MECH2.title, MECH3.title].includes(t)).length >= 2,
      `mechanism below multiple: ${JSON.stringify(titles)}`);
    for (const p of [REPEAT, FINGERPRINT, FORENSIC]) {
      assert.ok(!titles.includes(p.title), `off class kept: ${p.title}`);
    }
  });
}

await test("probe shelf shape: repeatability no longer leads", () => {
  const q = QUESTIONS[0];
  const ordered = S.orderShelfForBridgeMechanism(
    [REPEAT, MECH1, MECH3], [REPEAT, MECH1, MECH3], q);
  const titles = ordered.map((p) => p.title);
  assert.equal(titles[0], MECH1.title,
    `probe head still repeatability: ${JSON.stringify(titles)}`);
  assert.ok(!titles.includes(REPEAT.title),
    `repeatability kept beside two mechanism papers: ${JSON.stringify(titles)}`);
});

await test("ordering: thin draw trims nothing, mechanism still leads", () => {
  const q = QUESTIONS[0];
  const shelf = [REPEAT, MECH1];
  const ordered = S.orderShelfForBridgeMechanism(shelf, shelf, q);
  assert.equal(ordered.length, 2);
  assert.equal(ordered[0].title, MECH1.title);
});

await test("teach verdict: mechanism first stands, pattern summary dodges", () => {
  const q = QUESTIONS[0];
  const good = "## The short answer\n\nWater reaching the sweat ducts in fingertip skin helps trigger a sympathetic nerve signal, and sympathetic vasoconstriction narrows the small blood vessels [1][2]. Skin volume under the surface falls as the pulp loses blood, so the surface buckles into wrinkles [2].\n\n## What the research shows\n\nMore detail.";
  const v = S.mechanismTeachVerdict(good, q, [MECH1, MECH2]);
  assert.ok(v.applies && !v.dodges, `good draft read as dodge: ${JSON.stringify(v)}`);
  const live = "## The short answer\n\nTo evaluate pattern repeatability, images of human fingertips at two separate time points are overlaid and compared visually to establish corresponding wrinkle pairs [1].";
  const v2 = S.mechanismTeachVerdict(live, q, [MECH1, MECH2]);
  assert.ok(v2.applies && v2.dodges, `live shape not read as dodge: ${JSON.stringify(v2)}`);
});

await test("control: fingerprint identification keeps its literature", () => {
  for (const q of ["how do fingerprints identify a person",
    "how does fingerprint identification work at a crime scene",
    "why are fingerprints used in forensic identification",
    "how unique are fingerprint ridge patterns"]) {
    assert.equal(S.bridgeMechanismTopic(q), null, `${q} resolved fingers wrinkle`);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(!bridge.includes("water immersion wrinkling"),
      `wrinkling bridge leaked into identification question: ${q}`);
    const shelf = [FINGERPRINT, FORENSIC];
    const ordered = S.orderShelfForBridgeMechanism(shelf, shelf, q);
    assert.deepEqual(ordered.map((p) => p.title), shelf.map((p) => p.title),
      "ordering touched an identification question shelf");
    assert.ok(!S.bridgeMechanismOffClass(FINGERPRINT, q),
      "fingerprint paper read off class on its own question");
  }
});

await test("control: mirror and cheese shapes hold, no fingers leak", () => {
  assert.equal(S.bridgeMechanismTopic(
    "why does the bathroom mirror fog up in the shower"), null);
  assert.equal(S.bridgeMechanismTopic(
    "why does cheese get stretchy when it melts"), "cheese stretchy");
  const q = "why does cheese get stretchy when it melts";
  assert.ok(!S.bridgeMechanismOffClass(MECH2, q),
    "fingers mechanism paper read off class on cheese");
});

await test("cache schema bumped so the warm pattern answer stops serving", () => {
  assert.ok(src.includes('const CACHE_SCHEMA_VERSION = "v63";'),
    "cache schema is not v63");
});

/* Handler drill in the live shape: the repeatability and
 * fingerprint papers print the surface words and score
 * first, mechanism papers beside them. The exact probe
 * question must cite the mechanism papers, at least two,
 * mechanism taught first, and cite no pattern paper. */
function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj),
    { status, headers: { "Content-Type": "application/json" } });
}
function chatRes(content) {
  return jsonRes({ choices: [{ message: { content } }] });
}
function drillDb() {
  const st = (sql) => {
    const s = {
      bind: () => s,
      first: async () => (/CASE WHEN search_slots/.test(sql || "") ? { n: 1 } : null),
      all: async () => ({ results: [] }),
      run: async () => ({ success: true, meta: { changes: 1 } }),
    };
    return s;
  };
  return { prepare: (sql) => st(sql), batch: async () => [], exec: async () => ({ results: [] }) };
}

const DRAFT = "## The short answer\n\nWater reaching the **sweat ducts** in fingertip skin helps trigger a sympathetic nerve signal, and **sympathetic vasoconstriction** narrows the small blood vessels [1][2]. Skin volume under the surface falls as the pulp loses blood, so the surface buckles into wrinkles instead of shrinking smooth [1][2].\n\n## What the research shows\n\nWater immersion finger wrinkling reflects sympathetic and eccrine sweat gland integrity in the cited work [1]. The same vasoconstriction chain, with pulp volume falling and the skin buckling into folds, is reported across both papers [1][2].";

async function drill() {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const realRandom = Math.random;
  globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => false } };
  Math.random = () => 0.99;
  const ai = {
    run: async (model, input) => {
      if (model === "@cf/baai/bge-small-en-v1.5") {
        const texts = (input && input.text) || [];
        return { data: texts.map((_, i) => [1, 0.01 * (i + 1), 0.5, 0.25]) };
      }
      const joined = ((input && input.messages) || [])
        .map((m) => String(m.content || "")).join("\n");
      if (joined.includes("ANSWER TO FACT-CHECK:")) return { response: "not json" };
      return { response: DRAFT };
    },
  };
  const papers = [REPEAT, FINGERPRINT, MECH1, MECH2].map((p, i) => ({
    title: p.title, doi: `10.1000/next8b${i}`, pubYear: String(p.year),
    citedByCount: p.citations, authorString: "Doe J",
    journalTitle: "Journal of Examples", abstractText: p.abstract,
  }));
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const body = typeof opts.body === "string" ? opts.body : "";
    if (/openrouter\.ai|api\.groq\.com|generativelanguage|api\.mistral\.ai|integrate\.api\.nvidia\.com/.test(u)) {
      if (body.includes("query-understanding module")) return chatRes("I cannot decide this one.");
      if (body.includes("Cerebrum Intelligence")) {
        return chatRes(JSON.stringify({
          sub_questions: [QUESTIONS[0]], search_strategy: "search the mechanism",
          key_terms: ["fingers", "wrinkle", "bath"], expected_fields: ["science"],
          complexity: "simple", needs_comparison: false, organisms: [],
          temporal_focus: "any", alternative_explanations: [],
          what_would_change_the_answer: "a contrary study",
          answer_approach: "answer directly, then the evidence",
        }));
      }
      if (body.includes("literature search specialist")) return chatRes(JSON.stringify([]));
      if (body.includes("relevance validator")) return chatRes(JSON.stringify([1, 2, 3, 4]));
      if (body.includes("ANSWER TO FACT-CHECK:")) return chatRes("not json");
      return chatRes(DRAFT);
    }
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
      return jsonRes({ results: papers.map((p) => ({
        title: p.title, doi: "https://doi.org/" + p.doi,
        publication_year: Number(p.pubYear), cited_by_count: p.citedByCount,
        authorships: [{ author: { display_name: "Doe J" } }],
        primary_location: { source: { display_name: p.journalTitle } },
        abstract_inverted_index: Object.fromEntries(
          p.abstractText.split(/\s+/).map((w, i) => [w, [i]])),
      })) });
    }
    return jsonRes({});
  };
  try {
    const env = {
      DB: drillDb(), AI: ai,
      GROQ_KEY: "drill-test-groq-key-123456",
      GEMINI_KEY: "drill-test-gemini-key-123456",
      MISTRAL_KEY: "drill-test-mistral-key-123456",
      NVIDIA_KEY: "drill-test-nvidia-key-123456",
      OPENROUTER_KEY: "drill-test-openrouter-key-123456",
    };
    const request = new Request("https://askcerebrum.org/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: QUESTIONS[0], settings: { factCheck: true } }),
    });
    const res = await S.onRequest({
      request, env, waitUntil: () => {},
      data: { ledger: S.createSubrequestLedger() },
    });
    assert.equal(res.status, 200);
    return await res.json();
  } finally {
    globalThis.fetch = realFetch;
    globalThis.caches = realCaches;
    Math.random = realRandom;
  }
}

await test("drill exact probe: mechanism cited at least two, pattern papers not cited", async () => {
  const j = await drill();
  assert.equal(j.synthesisMode, "ai",
    `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)}`);
  const titles = (j.sources || []).map((s) => s.title || "");
  const on = titles.filter((t) => [MECH1.title, MECH2.title].includes(t));
  assert.ok(on.length >= 2, `mechanism cited below multiple: ${JSON.stringify(titles)}`);
  for (const p of [REPEAT, FINGERPRINT]) {
    assert.ok(!titles.includes(p.title), `off shelf cited: ${p.title}`);
  }
  const short = String(j.answer || "").split(/##\s*What the research shows/i)[0].toLowerCase();
  assert.ok(short.includes("vasoconstriction") && short.includes("sweat duct"),
    `mechanism not taught first: ${short.slice(0, 300)}`);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

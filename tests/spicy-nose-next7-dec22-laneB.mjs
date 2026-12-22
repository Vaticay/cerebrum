/**
 * Lane 2, next7 Dec 22 2026. Live probe on 1558b68:
 * why does spicy food make my nose run. Written answer
 * cited two off question clinical risk models, a rhinoplasty
 * infection nomogram and an esophageal malignancy survey,
 * and taught no mechanism. The bridge topic phrase matched
 * the question, so ordering and the teach contract fired,
 * but no concept group member spelled the question, so
 * retrieval never received gustatory rhinitis or trigeminal
 * words and gathered electronic nose, food sales, and risk
 * model papers instead. With zero mechanism papers seated
 * the off class trim never ran, and the off class list did
 * not name the risk model titles anyway. The inverse also
 * held: eating spicy food alone resolved the group, so a
 * health risk question was bridged to gustatory rhinitis.
 * These pins hold the nose running phrasings to the field
 * words, the live off titles out of the shelf, and the
 * risk and allergy controls on their own literature.
 * Run with: node tests/spicy-nose-next7-dec22-laneB.mjs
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
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const P = (title, abstract, relevance = 74) => ({
  title, abstract, relevance, topicalScore: relevance - 8, year: 2022, citations: 40,
});

const ON = P("Gustatory rhinitis and capsaicin activation of trigeminal nerves",
  "Spicy food makes the nose run because capsaicin activates trigeminal nerve endings in the mouth. That trigeminal activation drives a parasympathetic reflex to the nasal glands, nasal secretion rises, and the watery rhinorrhea after eating is called gustatory rhinitis.");
const ON2 = P("Capsaicin, TRPV1, and nasal secretion in gustatory rhinorrhea",
  "Capsaicin from hot peppers binds TRPV1 receptors on sensory nerves. The reflex increase in nasal secretion produces a running nose while eating spicy food, without any allergy.");

const RISK1 = P("Predicting Risk of Infection After Rhinoplasty with Autogenous Costal Cartilage: A Cohort Study.",
  "Spicy food consumption within the first month after surgery was one of ten clinical features in a predictive nomogram for infection risk after rhinoplasty in 672 patients.", 75);
const RISK2 = P("Correlation of predisposing factors and Esophageal Malignancy in high risk population of Baluchistan.",
  "Spicy food consumption was associated with esophageal malignancy groups at a frequency of 57 percent among 207 esophageal biopsies, alongside salted food, tobacco, and cigarette smoking.", 70);
const SALES = P("Skyrocketing Turnover of Spicy Food: The Effects of Spicy Flavor Image on Increased Revenue",
  "Spicy flavor image raised sales and revenue for food brands. Consumer preference for spicy food supported marketing strategies in restaurants.", 100);
const ENOSE = P("E-eye, flash GC E-nose and HS-GC-MS combined with chemometrics to identify the adulterants and geographical origins of Ziziphi Spinosae Semen.",
  "An electronic nose and gas chromatography identified adulterants and geographical origins of seeds from volatile aroma profiles.", 68);
const ETONGUE = P("Detection of Spicy Compounds Using the Electronic Tongue.",
  "An electronic tongue sensor array detected spicy compounds in food samples and ranked pungency levels.", 55);
const ODOR = P("Characterization of odor-active compounds in high-salt liquid-state soy sauce after cooking.",
  "Odor active volatile compounds in soy sauce were characterized after cooking by gas chromatography mass spectrometry.", 61);

const QUESTIONS = [
  "why does spicy food make my nose run",
  "why does my nose run when I eat spicy food",
  "why do hot peppers make my nose run every time",
];

for (const q of QUESTIONS) {
  await test(`bridge reaches retrieval: ${q}`, () => {
    assert.equal(S.bridgeMechanismTopic(q), "spicy nose");
    assert.ok(S.isMechanismTeachQuery(q), "teach shape off");
    const curated = S.curatedPhraseGroupsInQuestion(q).map((x) => x.phrase);
    assert.ok(curated.length >= 1, `no curated phrase group: ${JSON.stringify(curated)}`);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(bridge.includes("gustatory rhinitis"),
      `gustatory rhinitis missing from bridge ${JSON.stringify(bridge)}`);
    assert.ok(bridge.includes("trigeminal activation"),
      `trigeminal activation missing from bridge ${JSON.stringify(bridge)}`);
    const focused = (S.focusedPhraseBridgeQuery(q, null) || "").toLowerCase();
    assert.ok(focused.includes("gustatory rhinitis"),
      `field words missing from focused query: ${focused}`);
    const sq = S.buildStructuredQuery(q, null).toLowerCase();
    assert.ok(sq.includes("gustatory rhinitis"),
      `field words missing from structured query: ${sq}`);
  });

  await test(`mechanism papers citable, facets seated: ${q}`, () => {
    for (const p of [ON, ON2]) {
      assert.ok(S.bridgeMechanismFacets(p, q) >= 2,
        `facets below two: ${p.title} got ${S.bridgeMechanismFacets(p, q)}`);
      assert.ok(!S.bridgeMechanismOffClass(p, q),
        `mechanism paper read as off class: ${p.title}`);
    }
    const shelf = S.programmaticValidationPasses(q, [{ ...ON }, { ...ON2 }, { ...RISK1 }], null);
    const ctx = S.conceptGateContext(shelf, q, null);
    const citable = shelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title);
    assert.ok(citable.includes(ON.title) && citable.includes(ON2.title),
      `mechanism papers not both citable: ${JSON.stringify(citable)}`);
  });
}

await test("live off titles read as off class for the plain why", () => {
  const q = QUESTIONS[0];
  for (const p of [RISK1, RISK2, SALES, ENOSE, ETONGUE, ODOR]) {
    assert.ok(S.bridgeMechanismOffClass(p, q),
      `live off shape not off class: ${p.title}`);
  }
});

await test("ordering: mechanism leads, risk and sales junk leaves", () => {
  const q = QUESTIONS[0];
  const shelf = [RISK1, SALES, ON];
  const pool = [RISK1, RISK2, SALES, ENOSE, ON, ON2];
  const ordered = S.orderShelfForBridgeMechanism(shelf, pool, q);
  const titles = ordered.map((p) => p.title);
  assert.ok([ON.title, ON2.title].includes(titles[0]),
    `head is not mechanism: ${JSON.stringify(titles)}`);
  assert.ok(titles.filter((t) => [ON.title, ON2.title].includes(t)).length >= 2,
    `mechanism below multiple: ${JSON.stringify(titles)}`);
  for (const p of [RISK1, RISK2, SALES, ENOSE]) {
    assert.ok(!titles.includes(p.title), `off class kept: ${p.title}`);
  }
});

await test("ordering: thin draw trims nothing, mechanism still leads", () => {
  const q = QUESTIONS[0];
  const shelf = [RISK1, ON];
  const ordered = S.orderShelfForBridgeMechanism(shelf, shelf, q);
  assert.equal(ordered.length, 2);
  assert.equal(ordered[0].title, ON.title);
});

await test("teach verdict: mechanism first stands, risk summary dodges", () => {
  const q = QUESTIONS[0];
  const good = "## The short answer\n\nCapsaicin in spicy food activates trigeminal nerve endings in the mouth [1]. That signal drives a parasympathetic reflex to the nasal glands, nasal secretion rises, and the running nose is gustatory rhinitis [1][2].\n\n## What the research shows\n\nMore detail.";
  const v = S.mechanismTeachVerdict(good, q, [ON, ON2]);
  assert.ok(v.applies && !v.dodges, `good draft read as dodge: ${JSON.stringify(v)}`);
  const live = "## The short answer\n\nSpicy food exposure is identified as a predisposing factor in clinical risk models, appearing alongside dietary variables in analyses of postoperative infection risk [1] and esophageal malignancy correlations [2]. The retrieved source material does not detail a cellular or physiological mechanism.";
  const v2 = S.mechanismTeachVerdict(live, q, [ON, ON2]);
  assert.ok(v2.applies && v2.dodges, `live shape not read as dodge: ${JSON.stringify(v2)}`);
});

await test("control: spicy health risk keeps risk literature, no gustatory bridge", () => {
  for (const q of ["what are the health risks of eating spicy food",
    "is spicy food bad for your health",
    "does eating spicy food raise cancer risk"]) {
    assert.equal(S.bridgeMechanismTopic(q), null, `${q} resolved spicy nose`);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(!bridge.includes("gustatory rhinitis"),
      `gustatory bridge leaked into risk question: ${JSON.stringify(bridge)}`);
    const focused = (S.focusedPhraseBridgeQuery(q, null) || "").toLowerCase();
    assert.ok(!focused.includes("gustatory"), `focused leaked: ${focused}`);
    const sq = S.buildStructuredQuery(q, null).toLowerCase();
    assert.ok(!sq.includes("gustatory"), `structured leaked: ${sq}`);
    const shelf = [RISK2, RISK1];
    const ordered = S.orderShelfForBridgeMechanism(shelf, shelf, q);
    assert.deepEqual(ordered.map((p) => p.title), shelf.map((p) => p.title),
      "ordering touched a risk question shelf");
  }
});

await test("control: allergy rhinitis resolves no spicy topic or bridge", () => {
  for (const q of ["why does my nose run when my allergies flare",
    "what causes allergic rhinitis and a runny nose",
    "does capsaicin cream help nerve pain",
    "why does spicy food burn my mouth"]) {
    assert.equal(S.bridgeMechanismTopic(q), null, `${q} resolved a topic`);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(!bridge.includes("gustatory rhinitis"),
      `gustatory bridge leaked: ${q} ${JSON.stringify(bridge)}`);
    const sq = S.buildStructuredQuery(q, null).toLowerCase();
    assert.ok(!sq.includes("gustatory"), `structured leaked: ${q} ${sq}`);
  }
});

/* Handler drill in the live shape: risk and sales papers
 * print the surface words and score first, mechanism
 * papers beside them. The exact probe question must cite
 * the mechanism papers, at least two, mechanism taught
 * first, and cite no risk or sales paper. */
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
      first: async () => (/CASE WHEN search_slots/.test(sql || "") ? { n: 1 } : null),
      all: async () => ({ results: [] }),
      run: async () => ({ success: true, meta: { changes: 1 } }),
    };
    return s;
  };
  return { prepare: (sql) => st(sql), batch: async () => [], exec: async () => ({ results: [] }) };
}

const DRAFT = "## The short answer\n\n**Capsaicin** in spicy food activates **trigeminal** nerve endings in the mouth [1]. That signal drives a parasympathetic reflex to the nasal glands, nasal secretion rises, and the running nose after eating is gustatory rhinitis [1][2].\n\n## What the research shows\n\nCapsaicin binds TRPV1 receptors on sensory nerves, and the reflex increase in nasal secretion produces rhinorrhea while eating spicy food without any allergy [2]. The same trigeminal activation is reported across both papers [1][2].";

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
      const joined = ((input && input.messages) || []).map((m) => String(m.content || "")).join("\n");
      if (joined.includes("ANSWER TO FACT-CHECK:")) return { response: "not json" };
      return { response: DRAFT };
    },
  };
  const papers = [RISK1, SALES, ON, ON2].map((p, i) => ({
    title: p.title, doi: `10.1000/next7b${i}`, pubYear: String(p.year),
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
          key_terms: ["spicy", "nose", "run"], expected_fields: ["science"],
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

await test("drill exact probe: mechanism cited at least two, risk and sales not cited", async () => {
  const j = await drill();
  assert.equal(j.synthesisMode, "ai",
    `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)}`);
  const titles = (j.sources || []).map((s) => s.title || "");
  const on = titles.filter((t) => [ON.title, ON2.title].includes(t));
  assert.ok(on.length >= 2, `mechanism cited below multiple: ${JSON.stringify(titles)}`);
  for (const p of [RISK1, SALES]) {
    assert.ok(!titles.includes(p.title), `off shelf cited: ${p.title}`);
  }
  const short = String(j.answer || "").split(/##\s*What the research shows/i)[0].toLowerCase();
  assert.ok(short.includes("capsaicin") && short.includes("trigeminal"),
    `mechanism not taught first: ${short.slice(0, 300)}`);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

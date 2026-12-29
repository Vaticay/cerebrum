/**
 * Lane B, Dec 29 2026. Live 96c31fe probes: eyes,
 * hiccups and legs assembled, onion and sky written
 * admissions that the papers do not answer, ears off
 * question, soda empty. Diagnosis in laneB.md: the
 * hand bridges exist, but every resolver that finds
 * them demands the asker's phrase spelled contiguously,
 * so a plain rewording loses the bridge, the focused
 * query, the shelf topic and the scorer group at once.
 * Onion cry when you cut and sky blue during the day
 * resolve no curated group at all. The model expansion
 * prompt also forbids the one bridge a fresh everyday
 * topic needs, the standard name of the mechanism,
 * because it allows synonyms only, and the focused
 * bridge query refuses model phrase groups outright.
 * These pins use mismatched plain language only,
 * several phrasings per topic, plus fresh topics with
 * no hand bridge. Field word abstracts carry no asker
 * surface words where the mechanism papers would not.
 * Run: node tests/everyday-mechanism-retrieval-dec29-laneB.mjs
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

const P = (title, abstract, citations = 40) => ({
  title, abstract, year: 2019, citations,
});

/* Paraphrase cases: no question below spells a hand
 * member phrase contiguously, except the first of each
 * pair where the live probe wording itself is the
 * paraphrase that failed. */
const CASES = [
  {
    name: "onion cry",
    questions: ["why do onions make you cry when you cut them",
      "why does chopping an onion make my eyes sting"],
    field: ["lachrymatory factor"],
    on: P("Lachrymatory factor release from cut onion tissue",
      "Cutting Allium cepa tissue mixes alliinase with sulfur precursors and releases syn propanethial s oxide, a volatile lachrymatory factor. The gas reaches corneal trigeminal endings, reflex tearing and lacrimation follow, and tear production flushes the irritant from the ocular surface."),
    on2: P("Syn propanethial s oxide and reflex tearing: the onion lachrymator",
      "The onion lachrymator syn propanethial s oxide forms when cells rupture and enzymes meet their substrates. Lachrymatory volatiles stimulate corneal sensory fibres, the lacrimal gland secretes, and copious tear production dilutes the volatile irritant."),
    off: P("Cryptochrome 2 from Lilium regulates photoperiodic flowering in transgenic Arabidopsis",
      "A cryptochrome gene from lily was expressed in Arabidopsis thaliana. Transgenic plants flowered under long days and hypocotyl elongation changed with photoperiod. Onion relatives are mentioned as bulb crops in the introduction.", 90),
    draft: "Cut cells release syn propanethial s oxide, a lachrymatory factor that reaches corneal trigeminal endings [1][2]. Reflex tearing and lacrimation follow, and tear production flushes the irritant away [1][2].",
  },
  {
    name: "sky blue",
    questions: ["why is the sky blue during the day",
      "why does the sky look blue in daytime"],
    field: ["rayleigh scattering"],
    on: P("Human color vision and the unsaturated blue color of the daytime sky",
      "Rayleigh scattering by air molecules scatters short wavelengths far more strongly than long ones. Scattered blue light reaches the eye from every direction while the direct solar beam loses blue, so the daytime sky appears blue and unsaturated."),
    on2: P("Rayleigh scattering and the color of the clear sky",
      "Molecular Rayleigh scattering scales with the inverse fourth power of wavelength. Atmospheric scattering therefore returns mainly blue light to a ground observer, and the clear sky takes its blue color from that scattered light."),
    off: P("The definition and long term variations of Beijing blue days",
      "Blue days in Beijing were defined from visibility and air quality records. The frequency of blue sky days during the day varied with emissions policy and seasonal weather over two decades.", 95),
    draft: "Air molecules scatter short wavelengths most strongly, the Rayleigh scattering pattern [1][2]. Scattered blue light reaches the eye from every direction, so the clear sky looks blue [1][2].",
  },
  {
    name: "hiccups eating quickly",
    questions: ["why does eating quickly give me hiccups",
      "why do i hiccup after eating too fast"],
    field: ["gastric distension", "phrenic nerve reflex"],
    on: P("Hiccup in adults: an overview",
      "Singultus is an involuntary diaphragm contraction followed by abrupt glottis closure. Gastric distension and swallowed air irritate vagus nerve endings, the signal reaches a brainstem reflex arc, and the phrenic nerve drives the spasm."),
    on2: P("Singultus physiology: vagus and phrenic pathways in the hiccup reflex",
      "The hiccup reflex arc runs through vagus and phrenic afferents to the medulla. Gastric distension is a recognised trigger, the diaphragm contracts involuntarily, and glottis closure produces the sound."),
    off: P("Effectiveness and safety of acupuncture for cancer related hiccups: a systematic review",
      "Patients with cancer related hiccups during chemotherapy were randomised to acupuncture. Hiccup scores improved compared with drug treatment.", 97),
    draft: "A quickly filled stomach stretches and gastric distension irritates vagus nerve endings [1][2]. The signal reaches a brainstem reflex arc and the phrenic nerve drives an involuntary diaphragm contraction, then the glottis closes [1][2].",
  },
  {
    name: "soda fizzy opened",
    questions: ["why do fizzy drinks bubble when opened",
      "why does a fizzy drink bubble up when you open it"],
    field: ["carbon dioxide solubility"],
    on: P("Carbon dioxide solubility and bubble formation in carbonated drinks",
      "In a carbonated drink, dissolved carbon dioxide is held in solution by pressure. Pressure release lowers carbon dioxide solubility, the solution becomes supersaturated, and bubbles nucleate and grow as gas escapes. Henry law links dissolved gas to pressure."),
    on2: P("Ethanol as a probe for the mechanism of bubble nucleation in carbonated beverages",
      "Bubble nucleation in a carbonated beverage begins when pressure release makes dissolved carbon dioxide supersaturated. Gas bubbles form at nucleation sites and rise until a new balance with the air is reached."),
    off: P("The deceitfulness of beetles",
      "Several ant species produce a continuous fizzing sound during marches, comparable to a fizzy drink. Stridulation signals alarm in insect colonies.", 51),
    draft: "Carbon dioxide is dissolved under pressure, and pressure release lowers carbon dioxide solubility [1][2]. The liquid becomes supersaturated, so gas escapes as bubbles that nucleate and rise [1][2].",
  },
  {
    name: "ears flying",
    questions: ["why do ears hurt and pop when flying",
      "why do my ears pop when the plane takes off"],
    field: ["eustachian tube"],
    on: P("Computational fluid dynamics analysis of middle ear pressure dynamics: evidence for efficient pressure equalization",
      "Middle ear pressure equalization depends on Eustachian tube opening during ambient pressure change. Cabin pressure falls with altitude, the tympanic membrane is displaced, and swallowing or yawning opens the tube so pressure equalizes. Failure causes barotrauma."),
    on2: P("Eustachian tube function and middle ear ventilation: a review",
      "The Eustachian tube ventilates the middle ear and equalizes middle ear pressure with ambient pressure. Failure to equalize during altitude change causes barotrauma and aural fullness."),
    off: P("Facial nerve baroparesis during airflight: a case report and literature review",
      "A pilot developed facial nerve baroparesis during airflight when a dehiscent ear canal exposed the facial nerve to a sudden pressure rise. Ischemic neuropraxia produced transient facial weakness.", 88),
    draft: "Cabin pressure changes with altitude while the middle ear stays at the old pressure [1][2]. The eardrum is pushed until the Eustachian tube opens and middle ear pressure equalizes [1][2].",
  },
  {
    name: "spicy nose peppers",
    questions: ["why does my nose run when i eat hot peppers",
      "why do hot peppers make my nose drip"],
    field: ["gustatory rhinitis"],
    on: P("Pathophysiology and management of gustatory rhinitis",
      "Gustatory rhinitis follows trigeminal activation by capsaicin in hot food. A parasympathetic reflex drives nasal gland secretion and watery rhinorrhea, and anticholinergic treatment reduces the nasal secretion."),
    on2: P("Gustatory rhinorrhea and capsaicin nasal secretion",
      "Capsaicin stimulates trigeminal sensory fibres and triggers gustatory rhinorrhea. Nasal secretion rises through a cholinergic reflex acting on nasal glands."),
    off: P("Spicy food consumption and mortality: a cohort study",
      "Adults who ate spicy food daily had lower mortality in a large cohort. Hot pepper intake was recorded by questionnaire and deaths were followed for seven years.", 99),
    draft: "Capsaicin activates trigeminal sensory fibres, and a parasympathetic reflex drives nasal gland secretion [1][2]. That watery rhinorrhea is gustatory rhinitis [1][2].",
  },
  {
    name: "cats knead",
    questions: ["why do cats knead with their paws",
      "why does my cat push her paws in and out on a blanket"],
    field: ["kneading behaviour"],
    on: P("Kneading behaviour in domestic cats: forelimb treading and early nursing",
      "Cat kneading, or forelimb treading, repeats the paw movements kittens use at the mammary gland. Adult kneading behaviour persists around resting places and familiar people, and cats kneading a blanket show the same alternating forelimb pattern."),
    on2: P("Forelimb treading in the domestic cat",
      "Kneading behavior in cats involves rhythmic alternating forelimb treading with claw extension. The behaviour is retained from nursing and appears before settling to rest."),
    off: P("Paw preference and laterality in domestic cats",
      "Cats showed a paw preference reaching for food. Laterality of paw use differed by sex and age in the sample.", 70),
    draft: "Kneading repeats the forelimb treading kittens use at the mammary gland [1][2]. Adult cats keep the kneading behaviour around resting places and familiar people [1][2].",
  },
];

/* Fresh topics, no hand bridge at all. The model
 * expansion is mocked with the mechanism names the
 * prompt must now ask for; the focused bridge query
 * must carry them and the gate must seat the papers. */
const FRESH = [
  {
    name: "shiver cold",
    q: "why do we shiver when we are cold",
    expansion: [{ term: "shiver when we are cold",
      alternates: ["shivering thermogenesis", "involuntary muscle contraction", "cold induced thermogenesis"] }],
    field: ["shivering thermogenesis"],
    on: P("Shivering thermogenesis and involuntary muscle contraction in the cold",
      "Cold exposure activates shivering thermogenesis, rhythmic involuntary muscle contraction that converts chemical energy to heat. Hypothalamic temperature sensing drives motor units in bursts, raising metabolic heat production until core temperature recovers."),
    on2: P("Cold induced thermogenesis in humans",
      "Cold induced thermogenesis includes shivering, in which repeated muscle contraction generates heat without external work. Shivering intensity tracks skin and core temperature and falls as the body warms."),
    off: P("Cold pressor test responses in hypertension",
      "Immersion of a hand in cold water raised blood pressure in hypertensive patients. The cold pressor response predicted cardiovascular events.", 92),
    draft: "Cold triggers shivering thermogenesis, rhythmic involuntary muscle contraction that makes heat [1][2]. Hypothalamic temperature sensing drives the bursts until core temperature recovers [1][2].",
  },
  {
    name: "toast brown",
    q: "why does bread turn brown in the toaster",
    expansion: [{ term: "bread turn brown",
      alternates: ["maillard reaction", "bread browning", "caramelization"] }],
    field: ["maillard reaction"],
    on: P("Maillard reaction and bread browning during toasting",
      "Toasting drives the Maillard reaction between reducing sugars and amino acids in the bread crust. Melanoidin pigments form as browning proceeds, and caramelization of surface sugars deepens crust color at high temperature."),
    on2: P("Crust color formation in toasted bread",
      "Bread browning during toasting is dominated by Maillard chemistry, with melanoidin formation tracking time and temperature. Caramelization adds brown pigments once the crust dries and heats."),
    off: P("Bread consumption and cardiovascular risk in a cohort",
      "Whole grain bread intake was associated with lower cardiovascular risk. Refined bread showed no association after adjustment.", 96),
    draft: "Heat drives the Maillard reaction between sugars and amino acids in the crust [1][2]. Melanoidin pigments and caramelization give toasted bread its brown color [1][2].",
  },
];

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

async function drill(c, q, expansion = []) {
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
      return { response: c.draft };
    },
  };
  const papers = [c.off, c.on, c.on2].map((p, i) => ({
    title: p.title, doi: `10.1000/dec29b${c.name.replace(/\W+/g, "")}${i}`, pubYear: String(p.year),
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
          sub_questions: [q], search_strategy: "search the mechanism",
          key_terms: q.split(" ").slice(2, 6), expected_fields: ["science"],
          complexity: "simple", needs_comparison: false, organisms: [],
          temporal_focus: "any", alternative_explanations: [],
          what_would_change_the_answer: "a contrary study",
          answer_approach: "answer directly, then the evidence",
        }));
      }
      if (body.includes("literature search specialist")) return chatRes(JSON.stringify(expansion));
      if (body.includes("relevance validator")) return chatRes(JSON.stringify([1, 2, 3]));
      if (body.includes("ANSWER TO FACT-CHECK:")) return chatRes("not json");
      return chatRes(c.draft);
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
      body: JSON.stringify({ query: q, settings: { factCheck: true } }),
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

for (const c of CASES) {
  for (const q of c.questions) {
    await test(`bridge reaches field words: ${q}`, () => {
      const bridge = S.phraseConceptBridgeTerms(q, null, []);
      const focused = S.focusedPhraseBridgeQuery(q, null) || "";
      for (const f of c.field) {
        assert.ok(bridge.includes(f) || focused.includes(f),
          `field term ${f} missing, bridge ${JSON.stringify(bridge)} focused ${focused}`);
      }
    });
    await test(`drill cites mechanism papers: ${q}`, async () => {
      const j = await drill(c, q);
      assert.equal(j.synthesisMode, "ai",
        `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)} counts ${JSON.stringify(j._counts || {})}`);
      const titles = (j.sources || []).map((s) => s.title || "");
      const on = titles.filter((t) => [c.on.title, c.on2.title].includes(t));
      assert.ok(on.length >= 2, `mechanism cited below multiple: ${JSON.stringify(titles)}`);
      assert.ok(!titles.includes(c.off.title), `off shelf cited: ${JSON.stringify(titles)}`);
    });
  }
}

for (const c of FRESH) {
  await test(`fresh topic focused bridge carries mechanism name: ${c.q}`, () => {
    const dyn = S.buildDynLookup(c.expansion.map((g) => ({ ...g, _liveModel: true })));
    const focused = S.focusedPhraseBridgeQuery(c.q, dyn) || "";
    const bridge = S.phraseConceptBridgeTerms(c.q, dyn, []);
    for (const f of c.field) {
      assert.ok(focused.includes(f) || bridge.includes(f),
        `mechanism name ${f} missing, focused ${focused} bridge ${JSON.stringify(bridge)}`);
    }
  });
  await test(`fresh topic drill cites mechanism papers: ${c.q}`, async () => {
    const j = await drill(c, c.q, c.expansion);
    assert.equal(j.synthesisMode, "ai",
      `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)} counts ${JSON.stringify(j._counts || {})}`);
    const titles = (j.sources || []).map((s) => s.title || "");
    const on = titles.filter((t) => [c.on.title, c.on2.title].includes(t));
    assert.ok(on.length >= 2, `mechanism cited below multiple: ${JSON.stringify(titles)}`);
    assert.ok(!titles.includes(c.off.title), `off shelf cited: ${JSON.stringify(titles)}`);
  });
}

await test("expansion prompt asks for the mechanism name on plain why questions", async () => {
  const realFetch = globalThis.fetch;
  let seen = "";
  globalThis.fetch = async (url, opts = {}) => {
    seen = typeof opts.body === "string" ? opts.body : "";
    return chatRes("[]");
  };
  try {
    await S.defaultConceptGroupCall("why do we shiver when we are cold",
      { GROQ_KEY: "drill-test-groq-key-123456" }, null, null);
  } finally { globalThis.fetch = realFetch; }
  assert.ok(/mechanism/i.test(seen), "prompt never mentions mechanism");
  assert.ok(/why|how/i.test(seen), "prompt never scopes to why or how questions");
});

await test("controls: collisions resolve no bridge and no topic", () => {
  const wind = "why do my eyes water when wind blows in my face";
  assert.ok(!S.phraseConceptBridgeTerms(wind, null, []).includes("lachrymatory factor"),
    "wind question claimed onion bridge");
  const controls = [
    "is soda bad for my teeth",
    "why do my ears ring after a concert",
    "are onions good for your heart",
    "why is blue light bad for your eyes at night",
    "how do i stop hiccups that last for days",
    "does coffee raise blood pressure",
    "why do cats sleep so much",
    "what color is the sky on mars",
  ];
  for (const q of controls) {
    assert.equal(S.bridgeMechanismTopic(q), null, `${q} resolved a topic`);
  }
  assert.ok(!(S.focusedPhraseBridgeQuery("are onions good for your heart", null) || "")
    .includes("lachrymatory"), "onion health question claimed lachrymatory bridge");
  assert.ok(!(S.focusedPhraseBridgeQuery("why is blue light bad for your eyes at night", null) || "")
    .includes("rayleigh"), "blue light question claimed rayleigh bridge");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exitCode = 1;

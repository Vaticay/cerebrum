/**
 * Lane B, next9 Dec 22 2026. Live retest on 77b5e35 of
 * the five off shapes from the next8 batch, probesB:
 * hiccups ai cited 2 off papers, soda ears legs eyes
 * none cited 0. Gathered ran 36 to 93 and the shelf
 * held 6 to 11, finalList 0 on the four none shapes.
 * The nine next8 bridges reached retrieval, structured
 * and focused strings carry the field names, and the
 * mechanism papers gathered. They died in scoring: the
 * scorer splits the phrase concept into asker words and
 * matcherFor looks each word up alone, so a paper
 * writing eustachian tube and middle ear pressure
 * matched none of ears pop plane, a carbonation paper
 * matched none of soda fizz open bottle, and the
 * quality floor classed the mechanism shelf weak while
 * surface word collisions seated. The next8 drill
 * abstracts spelled the asker words, so that pin stayed
 * green over a live none. These drills use field word
 * abstracts in the live titles shape, no asker surface
 * words in the mechanism papers. Onion control keeps
 * its lachrymatory bridge and resolves no wind topic.
 * Run with: node tests/batch-off-next9-dec22-laneB.mjs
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

const CASES = [
  {
    name: "hiccups eating",
    questions: ["why do i get hiccups after eating too fast",
      "why do i get hiccups when i eat too quickly"],
    on: P("Hiccup in adults: an overview",
      "Singultus is an involuntary diaphragm contraction followed by abrupt glottis closure. Gastric distension and swallowed air irritate vagus nerve endings, the signal reaches a brainstem reflex arc, and the phrenic nerve drives the spasm. A quickly filled stomach is a common trigger in healthy people and the episode settles as distension eases."),
    on2: P("Tramadol induced persistent singultus: a case report on diagnosis, mechanism, and management",
      "Singultus follows a reflex arc through vagus and phrenic afferents to the medulla. Gastric distension is a recognised trigger, the diaphragm contracts involuntarily, and glottis closure produces the sound. Management targets the phrenic nerve pathway and the underlying gastric cause."),
    off: P("Effectiveness and safety of acupuncture for cancer related hiccups: a systematic review",
      "Patients who get hiccups after eating too fast during chemotherapy were randomised to acupuncture. Hiccup scores after eating improved compared with drug treatment in cancer related cases, and eating too fast was recorded at baseline.", 97),
    draft: "A quickly filled stomach stretches and gastric distension irritates vagus nerve endings [1][2]. The signal reaches a brainstem reflex arc and the phrenic nerve drives an involuntary diaphragm contraction, then the glottis closes [1][2]. That sequence is singultus, and it settles as the distension eases [1][2].",
  },
  {
    name: "soda fizz",
    questions: ["why does soda fizz when you open the bottle",
      "why does a fizzy drink bubble up when you open it"],
    on: P("Effect of sweeteners and carbonation on aroma partitioning and release in beverage systems",
      "In a carbonated drink, dissolved carbon dioxide is held in solution by the pressure above the liquid. Pressure release lowers carbon dioxide solubility, the solution becomes supersaturated, and bubbles nucleate on container walls and grow as gas escapes. Henry law links the dissolved gas concentration to that pressure, so carbonation level sets how much gas leaves on depressurisation."),
    on2: P("Ethanol as a probe for the mechanism of bubble nucleation in carbonated beverages",
      "Bubble nucleation in a carbonated beverage begins when pressure release makes dissolved carbon dioxide supersaturated. Gas bubbles form at nucleation sites, grow by diffusion of carbon dioxide from the liquid, and rise until a new balance with the air is reached. Carbon dioxide dissolved under pressure is the stored gas behind the foam."),
    off: P("The deceitfulness of beetles",
      "Several ant species produce a continuous fizzing sound during marches, comparable to soda fizz when you open the bottle. Stridulation signals alarm and social interaction in insect colonies, and the open bottle comparison is used in field descriptions.", 51),
    draft: "Carbon dioxide is dissolved in the drink under pressure, and pressure release lowers carbon dioxide solubility [1][2]. The liquid becomes supersaturated, so dissolved carbon dioxide escapes as bubbles that nucleate and rise [1][2]. That gas leaving the liquid is the fizz [1][2].",
  },
  {
    name: "ears pop plane",
    questions: ["why do my ears pop on a plane",
      "why do my ears pop when the plane takes off"],
    on: P("Computational fluid dynamics analysis of middle ear pressure dynamics: evidence for efficient pressure equalization",
      "Middle ear pressure equalization depends on Eustachian tube opening during ambient pressure change. Cabin pressure falls with altitude while the middle ear cavity holds the earlier pressure, so the tympanic membrane is displaced until the tube opens on swallowing or yawning. Efficient pressure equalization limits barotrauma during ascent and descent."),
    on2: P("Recent update in the diagnosis of Eustachian tube dysfunction: a comprehensive review of Eustachian tube function",
      "The Eustachian tube ventilates the middle ear and equalizes middle ear pressure with ambient pressure. Failure to equalize during altitude change causes barotrauma, aural fullness, and tympanic membrane retraction. Swallowing and yawning open the tube through palatal muscle action."),
    off: P("In vitro comparison of an occlusal plane transfer method between facebow and POP bow systems in asymmetric ear position",
      "A dental method compared facebow and POP bow systems for transferring occlusal plane information in models where ears pop on a plane shaped jig. Vertical ear height differed by 3 mm in the phantom and plane transfer error was measured.", 100),
    draft: "Cabin pressure changes with altitude while the middle ear stays at the old pressure [1][2]. The eardrum is pushed until the Eustachian tube opens, often on swallowing or yawning, and middle ear pressure equalizes with the cabin [1][2]. That sudden equalization is felt as a pop, and failure to equalize is barotrauma [1][2].",
  },
  {
    name: "legs shake workout",
    questions: ["why do my legs shake after a hard workout",
      "why do my muscles shake when i exercise hard"],
    on: P("Electromyography signal processing to evaluate low frequency tremors during fatiguing contractions",
      "Muscle fatigue raises tremor amplitude as motor unit discharge becomes uneven. Fatigued muscle cannot hold force steady, larger motor units are recruited in bursts, and force steadiness falls. Enhanced physiological tremor after fatiguing exercise fades as metabolite levels and calcium handling recover."),
    on2: P("Motor unit behaviour and force steadiness in neuromuscular fatigue",
      "Neuromuscular fatigue changes motor unit firing rates and recruitment order. As muscle fatigue develops, discharge variability rises, force steadiness drops, and tremor appears in the exercised limb. Recovery restores motor unit behaviour and steadiness over minutes."),
    off: P("Do not shake it off: the importance of restless legs syndrome in pregnancy",
      "Restless legs in pregnancy make legs shake after a hard workout routine is reported by some patients. Symptoms worsen at rest in the evening, and leg shaking after exercise was recorded in the cohort questionnaire.", 90),
    draft: "Fatigued muscle cannot hold force steady, so motor unit discharge becomes uneven and tremor amplitude rises [1][2]. Larger motor units are recruited in bursts as muscle fatigue develops, and force steadiness falls [1][2]. The shaking fades as the muscle recovers [1][2].",
  },
  {
    name: "eyes water wind",
    questions: ["why do my eyes water when wind blows in my face",
      "why do my eyes tear up in wind"],
    on: P("The etiological spectrum of epiphora: functional epiphora as an overlooked cause",
      "Reflex tearing follows ocular surface drying and increased tear evaporation. Corneal trigeminal nerve endings sense drying of the tear film and trigger lacrimation through the lacrimal gland, producing protective extra tears. Moving air raises tear evaporation and lowers ocular surface humidity."),
    on2: P("Spaceflight associated epiphora mechanisms and countermeasures",
      "Epiphora arises when tear film instability and ocular surface drying activate corneal sensory fibres. Reflex tearing and lacrimation increase tear volume beyond drainage capacity, while tear evaporation and surface drying sustain the stimulus. Shielding the ocular surface reduces the response."),
    off: P("Lachrymatory factor release from cut onions and eye irritation",
      "Cutting onions releases syn propanethial s oxide, a lachrymatory factor that makes eyes water when wind blows in my face in the test chamber. The volatile irritant stings and eyes water until the onion vapour clears.", 80),
    draft: "Moving air speeds tear evaporation and dries the ocular surface [1][2]. Corneal trigeminal nerve endings sense that drying and trigger reflex tearing, so the lacrimal gland releases extra tears [1][2]. Shielding the surface stops the stimulus [1][2].",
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

async function drill(c, q) {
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
    title: p.title, doi: `10.1000/next9b${i}`, pubYear: String(p.year),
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
      if (body.includes("literature search specialist")) return chatRes(JSON.stringify([]));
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
    await test(`drill ${c.name} field words only: ${q}`, async () => {
      const j = await drill(c, q);
      assert.equal(j.synthesisMode, "ai",
        `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)} counts ${JSON.stringify(j._counts || {})}`);
      const titles = (j.sources || []).map((s) => s.title || "");
      const on = titles.filter((t) => [c.on.title, c.on2.title].includes(t));
      assert.ok(on.length >= 2,
        `mechanism cited below multiple: ${JSON.stringify(titles)}`);
      assert.ok(!titles.includes(c.off.title),
        `off shelf cited: ${JSON.stringify(titles)}`);
    });
  }
}

await test("onion control: bridge kept, no wind topic, wind question no onion words", () => {
  const onion = "Why do onions make your eyes water when you cut them up for dinner?";
  const bridge = S.phraseConceptBridgeTerms(onion, null, []);
  assert.ok(bridge.includes("lachrymatory factor"),
    `onion bridge lost ${JSON.stringify(bridge)}`);
  assert.equal(S.bridgeMechanismTopic(onion), null, "onion resolved a topic");
  const wind = "why do my eyes water when wind blows in my face";
  assert.ok(!S.phraseConceptBridgeTerms(wind, null, []).includes("lachrymatory factor"),
    "wind question claimed onion bridge");
  assert.equal(S.bridgeMechanismTopic(wind), "eyes water wind");
});

await test("controls: collision questions resolve no topic", () => {
  const controls = [
    "is soda bad for my teeth",
    "why do my ears ring after a concert",
    "how long does a bruise take to go away",
    "why do onions make your eyes water",
    "why does thunder rumble after lightning",
    "how do i stop hiccups that last for days",
  ];
  for (const q of controls) {
    assert.equal(S.bridgeMechanismTopic(q), null, `${q} resolved a topic`);
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Lane C, next8 Dec 22 2026. Fresh batch live on
 * production f6bda1d, probesC q01 to q10. Written 8,
 * extractive 1, none 1, fully on question 1 (ants),
 * mechanism in full 2 (ants, coffee), claim check ran
 * 4. The plain phrases had no bridge to the field
 * words, so fallback expansion paraphrased the surface
 * and the shelf filled with collisions: cancer and
 * dexamethasone hiccups, a beetle paper for soda fizz,
 * sagittal planes and a dental POP bow for ears
 * popping, laser and forensic bruise papers, asphalt
 * and manganese ice papers, restless legs for shaking
 * legs, no answer at all for eyes watering in wind
 * because the onion group claimed eyes water and sent
 * lachrymatory factor to retrieval, vestibular disease
 * for dogs tilting their heads, and an energy drink
 * survey beside the caffeine mechanism paper. These
 * pins hold the deterministic bridges and the mechanism
 * shelf ordering for those shapes, in the next6
 * pattern: the asker phrase first, the field names
 * directly behind it, bare collision words left out.
 * Off papers are the shapes production cited. Ants
 * worked live and gets no bridge here.
 * Run with: node tests/fresh-batch-next8-dec22-laneC.mjs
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

function citableTitles(q, papers) {
  const passedShelf = S.programmaticValidationPasses(q, papers.map((p) => ({ ...p })), null);
  const ctx = S.conceptGateContext(passedShelf, q, null);
  return passedShelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title);
}

const P = (title, abstract, relevance = 74) => ({
  title, abstract, relevance, topicalScore: relevance - 8, year: 2018, citations: 40,
});

const CASES = [
  {
    name: "hiccups eating",
    questions: ["why do i get hiccups after eating too fast",
      "why do i get hiccups when i eat too quickly"],
    field: ["gastric distension", "phrenic nerve reflex"],
    on: P("Gastric distension and the hiccup reflex arc after eating",
      "Hiccups after eating too fast start when a quickly filled stomach stretches. Gastric distension and swallowed air irritate vagus nerve endings, the signal reaches a brainstem reflex arc, and the phrenic nerve drives a sudden diaphragm spasm. The glottis closes right after the spasm, which makes the hic sound. Singultus from a full stomach usually settles as the distension eases."),
    on2: P("Singultus physiology: vagus and phrenic pathways in the hiccup reflex",
      "A hiccup is an involuntary diaphragm contraction followed by abrupt glottis closure. The reflex arc runs through vagus and phrenic nerve afferents to the medulla, and gastric distension from eating quickly is a common trigger in healthy people."),
    off: P("Effectiveness and safety of acupuncture for cancer-related hiccups: a systematic review and meta-analysis",
      "Acupuncture reduced cancer related hiccups in randomised trials. Hiccup symptom scores improved compared with pharmacological treatment in patients receiving chemotherapy.", 97),
  },
  {
    name: "soda fizz",
    questions: ["why does soda fizz when you open the bottle",
      "why does a fizzy drink bubble up when you open it"],
    field: ["carbon dioxide solubility", "pressure release bubbles"],
    on: P("Carbon dioxide solubility and bubble formation in carbonated drinks",
      "Soda fizzes when you open the bottle because carbon dioxide is dissolved in the drink under pressure. Opening the bottle drops the pressure, carbon dioxide solubility falls, and the liquid becomes supersaturated with gas. Dissolved carbon dioxide escapes as bubbles that nucleate on the bottle walls and rise, which is the fizz. Henry law links the dissolved gas to the pressure above the liquid."),
    on2: P("Pressure release and nucleation of bubbles in a carbonated beverage",
      "In a sealed carbonated drink, high pressure keeps carbon dioxide dissolved. Pressure release on opening makes the solution supersaturated, gas bubbles nucleate and grow, and carbon dioxide leaves the liquid until a new balance with the air is reached."),
    off: P("The deceitfulness of beetles",
      "Several ant species produce a continuous fizzing sound during marches, comparable to an open bottle of soda. Stridulation signals alarm and social interaction in insect colonies.", 51),
  },
  {
    name: "ears pop plane",
    questions: ["why do my ears pop on a plane",
      "why do my ears pop when the plane takes off"],
    field: ["eustachian tube", "middle ear pressure"],
    on: P("Eustachian tube function and middle ear pressure during flight",
      "Ears pop on a plane because cabin pressure changes with altitude while the middle ear stays at the old pressure. The pressure difference pushes on the eardrum until the Eustachian tube opens, often when swallowing or yawning, and middle ear pressure equalizes with the cabin. That sudden equalization is felt as a pop. When the tube stays shut, the result is ear barotrauma."),
    on2: P("Middle ear barotrauma and pressure equalization in air travel",
      "Ears pop in air travel because during takeoff and landing, ambient pressure in the plane cabin changes faster than middle ear pressure. Eustachian tube opening equalizes the two sides of the tympanic membrane, and failure to equalize causes pain and barotrauma in air travellers."),
    off: P("In vitro comparison of the accuracy of an occlusal plane transfer method between facebow and POP bow systems in asymmetric ear position",
      "A dental method compared facebow and POP bow systems for transferring occlusal plane information in models with asymmetric ear positions. Vertical ear height differed by 3 mm in the phantom.", 100),
  },
  {
    name: "bruise color",
    questions: ["why does a bruise change color as it heals",
      "why does a bruise turn yellow and green as it heals"],
    field: ["hemoglobin degradation", "biliverdin bilirubin"],
    on: P("Hemoglobin degradation and color change in a healing bruise",
      "A bruise changes color as it heals because blood that leaked from broken vessels into the tissue is broken down in stages. Hemoglobin degradation first gives biliverdin, which is green, then bilirubin, which is yellow, and macrophages clear the remains leaving hemosiderin, which is brown. The red and purple of fresh blood, then green, yellow, and brown, is that pigment sequence showing through the skin."),
    on2: P("Ecchymosis resolution: biliverdin, bilirubin, and hemosiderin in bruised skin",
      "In an ecchymosis, extravasated red blood cells are phagocytosed and hemoglobin is degraded to biliverdin and bilirubin. Hemosiderin laden macrophages remain last, so bruise color moves from purple to green to yellow brown during resolution."),
    off: P("Spectrophotometric Evaluation of the Age of Bruises in Children: Measuring Changes in Bruise Color as an Indicator of Child Physical Abuse",
      "Spectrophotometry tracked lightness and chromaticity shifts in bruises over time to estimate bruise age in children. Color parameters peaked at defined hours after injury.", 100),
  },
  {
    name: "salt melt ice",
    questions: ["why does salt melt ice on the sidewalk",
      "why does putting salt on an icy sidewalk melt the ice"],
    field: ["freezing point depression", "deicing brine"],
    on: P("Freezing point depression and deicing brine on icy pavements",
      "Salt melts ice on the sidewalk because it dissolves in the thin liquid layer on the ice and forms a brine. Dissolved sodium chloride ions lower the freezing point of that water, a colligative effect called freezing point depression, so ice that was solid at the air temperature is now above the brine freezing point and melts. Melting continues, diluting the brine, until the freezing point climbs back to the air temperature."),
    on2: P("Sodium chloride deicing: brine formation and melting below zero",
      "Deicing salt works by dissolving into surface moisture and depressing the freezing point of the resulting brine. Ice melts into the brine even below zero degrees, and the rate depends on temperature, salt concentration, and how much liquid water is present."),
    off: P("Study on the Long-Term Salt Release Characteristics of Self-Melting Ice Asphalt Mixtures and Their Impact on Pavement Performance",
      "Self melting ice asphalt mixtures released salt over the long term. Pavement performance changed with salt release rate and mixture design in laboratory tests.", 97),
  },
  {
    name: "legs shake workout",
    questions: ["why do my legs shake after a hard workout",
      "why do my muscles shake when i exercise hard"],
    field: ["muscle fatigue tremor", "motor unit fatigue"],
    on: P("Muscle fatigue tremor and motor unit behaviour after hard exercise",
      "Legs shake after a hard workout because fatigued muscle cannot hold force steady. As motor units fatigue, the nervous system recruits larger units in bursts and firing rates become uneven, so force steadiness falls and an enhanced physiological tremor appears in the legs. Metabolite buildup and disturbed calcium handling in the muscle fibres add to the shaking, which fades as the muscle recovers."),
    on2: P("Neuromuscular fatigue, force steadiness, and tremor amplitude in leg muscles",
      "After fatiguing exercise, tremor amplitude in leg muscles rises and force steadiness declines. Motor unit discharge becomes more variable, and the enhanced tremor tracks the level of neuromuscular fatigue."),
    off: P("Don’t shake it off: the importance of restless legs syndrome in pregnancy",
      "Restless legs syndrome in pregnancy causes an urge to move the legs at night. Symptoms worsen in the third trimester and usually resolve after delivery.", 66),
  },
  {
    name: "eyes water wind",
    questions: ["why do my eyes water when wind blows in my face",
      "why does wind make my eyes tear up"],
    field: ["reflex tearing", "corneal trigeminal"],
    on: P("Reflex tearing and corneal trigeminal responses to wind",
      "Eyes water when wind blows in your face because moving air speeds evaporation from the tear film and cools and dries the ocular surface. Corneal trigeminal nerve endings sense that drying and trigger reflex tearing, so the lacrimal gland releases extra tears to protect and rewet the cornea. The watering stops when the surface is wet and shielded again."),
    on2: P("Tear film evaporation, ocular surface drying, and lacrimation in moving air",
      "Wind raises tear evaporation and thins the tear film. Ocular surface drying activates corneal sensory nerves and lacrimation rises as a protective reflex, producing watery eyes in cold or windy air."),
    off: P("Lachrymatory factor release from cut onions and eye irritation",
      "Cutting onions releases syn-propanethial s-oxide, a lachrymatory factor that stings the eyes and makes them water. The volatile irritant activates corneal pain fibres.", 80),
  },
  {
    name: "dogs tilt heads",
    questions: ["why do dogs tilt their heads when you talk to them",
      "why does my dog tilt its head when i talk to it"],
    field: ["meaningful verbal stimuli", "lateralised mental functions"],
    on: P("Head tilting in dogs during meaningful verbal stimuli",
      "Dogs tilt their heads when you talk to them most when the words mean something to them. In object label tests, dogs that had learned object names tilted their heads while hearing those names, a pattern tied to attention and lateralised mental functions in the brain. The tilt appears to be part of processing a meaningful verbal stimulus, not a sign of illness in that setting."),
    on2: P("Canine head tilting, learned object names, and attention",
      "Head tilting in dogs rises during processing of familiar object names and human speech. Gifted word learner dogs tilt more than typical dogs, suggesting the behaviour marks attention and memory retrieval for meaningful words."),
    off: P("Vestibular disease in dogs under UK primary veterinary care: Epidemiology and clinical management",
      "Head tilt appears in most vestibular disease presentations in dogs, with nystagmus and ataxia. Median age at diagnosis was 12.68 years in primary care cohorts.", 81),
  },
  {
    name: "coffee awake",
    questions: ["why does coffee keep me awake at night",
      "why does drinking coffee at night keep me awake"],
    field: ["adenosine receptor antagonist", "sleep pressure caffeine"],
    on: P("Caffeine as an adenosine receptor antagonist and sleep pressure",
      "Coffee keeps you awake at night because caffeine blocks the signal that builds sleep pressure. Adenosine accumulates in the brain during wakefulness and promotes sleep, and caffeine acts as an adenosine receptor antagonist at A1 and A2A receptors, so the sleep pressure signal is masked and arousal stays high. Caffeine taken in the evening is still present hours later, which lightens and delays sleep."),
    on2: P("Evening caffeine, adenosine A2A receptors, and delayed sleep onset",
      "Caffeine antagonizes adenosine receptors and attenuates homeostatic sleep pressure. Evening intake delays sleep onset and suppresses slow wave activity, with effects lasting several hours after drinking coffee."),
    off: P("Energy drink consumption among medical students in Jordan - prevalence, attitudes, and associated factors: a cross-sectional study",
      "Half of surveyed medical students reported energy drink consumption, mainly to stay awake at night during exams. Living alone and drinking coffee daily were associated with regular use.", 71),
  },
];

for (const c of CASES) {
  for (const q of c.questions) {
    await test(`${c.name} shape resolves: ${q}`, () => {
      assert.equal(typeof S.bridgeMechanismTopic, "function");
      assert.ok(S.bridgeMechanismTopic(q), `no mechanism topic for ${q}`);
      for (const p of [c.on, c.on2]) {
        assert.ok(S.bridgeMechanismFacets(p, q) >= 2,
          `mechanism facets below two: ${p.title} got ${S.bridgeMechanismFacets(p, q)}`);
        assert.ok(!S.bridgeMechanismOffClass(p, q),
          `mechanism paper read as off class: ${p.title}`);
      }
      assert.ok(S.bridgeMechanismOffClass(c.off, q),
        `live off shape not read as off class: ${c.off.title}`);
    });

    await test(`${c.name} bridge reaches retrieval: ${q}`, () => {
      const bridge = S.phraseConceptBridgeTerms(q, null, []);
      assert.ok(c.field.some((f) => bridge.includes(f)),
        `no field words in bridge ${JSON.stringify(bridge)}`);
      const focused = (S.focusedPhraseBridgeQuery(q, null) || "").toLowerCase();
      assert.ok(c.field.some((f) => focused.includes(f)),
        `no field words in focused query: ${focused}`);
      const sq = S.buildStructuredQuery(q, null).toLowerCase();
      assert.ok(c.field.some((f) => sq.includes(f)),
        `no field words in structured query: ${sq}`);
    });

    await test(`${c.name} mechanism paper citable: ${q}`, () => {
      const citable = citableTitles(q, [c.on, c.off]);
      assert.ok(citable.includes(c.on.title),
        `on paper not citable: ${JSON.stringify(citable)}`);
    });
  }

  await test(`${c.name} ordering: mechanism leads, off class leaves`, () => {
    const q = c.questions[0];
    const shelf = [c.off, c.on];
    const pool = [c.off, c.on, c.on2];
    const ordered = S.orderShelfForBridgeMechanism(shelf, pool, q);
    const titles = ordered.map((p) => p.title);
    assert.ok([c.on.title, c.on2.title].includes(titles[0]),
      `head is not mechanism: ${JSON.stringify(titles)}`);
    assert.ok(titles.filter((t) => [c.on.title, c.on2.title].includes(t)).length >= 2,
      `mechanism below multiple: ${JSON.stringify(titles)}`);
    assert.ok(!titles.includes(c.off.title),
      `off class kept: ${JSON.stringify(titles)}`);
  });

  await test(`${c.name} ordering: thin draw trims nothing`, () => {
    const q = c.questions[0];
    const shelf = [c.off, c.on];
    const ordered = S.orderShelfForBridgeMechanism(shelf, shelf, q);
    assert.equal(ordered.length, 2);
    assert.equal(ordered[0].title, c.on.title);
  });
}

await test("eyes wind: onion bridge no longer claims the wind question", () => {
  const wind = "why do my eyes water when wind blows in my face";
  const bridge = S.phraseConceptBridgeTerms(wind, null, []);
  assert.ok(!bridge.includes("lachrymatory factor"),
    `onion field words in wind bridge ${JSON.stringify(bridge)}`);
  const focused = (S.focusedPhraseBridgeQuery(wind, null) || "").toLowerCase();
  assert.ok(!focused.includes("lachrymatory"),
    `onion field words in wind focused query: ${focused}`);
  const sq = S.buildStructuredQuery(wind, null).toLowerCase();
  assert.ok(!sq.includes("lachrymatory"),
    `onion field words in wind structured query: ${sq}`);
});

await test("onion control: onion question keeps its bridge", () => {
  const q = "Why do onions make your eyes water when you cut them up for dinner?";
  const bridge = S.phraseConceptBridgeTerms(q, null, []);
  assert.ok(bridge.includes("lachrymatory factor"),
    `onion bridge lost ${JSON.stringify(bridge)}`);
  assert.equal(S.bridgeMechanismTopic(q), null, "onion resolved a wind topic");
});

await test("controls: collision questions resolve no new topic", () => {
  const controls = [
    "how do i stop hiccups that last for days",
    "is soda bad for my teeth",
    "why do my ears ring after a concert",
    "how long does a bruise take to go away",
    "why do ants follow each other in a line",
    "how much salt should i eat each day",
    "why do my legs ache the day after a workout",
    "why do onions make your eyes water",
    "why does my dog tilt its head all the time and stumble",
    "how many cups of coffee a day is safe",
    "why does thunder rumble after lightning",
  ];
  for (const q of controls) {
    assert.equal(S.bridgeMechanismTopic(q), null, `${q} resolved a topic`);
  }
});

/* Handler drills, competing shelf in the live shape: the
 * collision paper prints the surface words and scores
 * first, the mechanism papers sit beside it. */
const DRILLS = [
  {
    name: "soda fizz",
    draft: "Soda fizzes when you open the bottle because **carbon dioxide** is dissolved in the drink under pressure [1][2]. Opening the bottle drops the pressure, carbon dioxide solubility falls, and the liquid becomes supersaturated with gas [1][2]. Dissolved carbon dioxide escapes as bubbles that nucleate and rise, which is the fizz [1][2].",
  },
  {
    name: "ears pop plane",
    draft: "Ears pop on a plane because cabin pressure changes with altitude while the **middle ear** stays at the old pressure [1][2]. The pressure difference pushes on the eardrum until the **Eustachian tube** opens and middle ear pressure equalizes with the cabin [1][2]. That sudden equalization is felt as a pop [1][2].",
  },
  {
    name: "eyes water wind",
    draft: "Eyes water when wind blows in your face because moving air speeds evaporation from the **tear film** and dries the ocular surface [1][2]. Corneal trigeminal nerve endings sense that drying and trigger **reflex tearing**, so the lacrimal gland releases extra tears [1][2]. The watering stops when the surface is wet and shielded again [1][2].",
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

async function drill(c, d) {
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
      return { response: d.draft };
    },
  };
  const papers = [c.off, c.on, c.on2].map((p, i) => ({
    title: p.title, doi: `10.1000/next8c${i}`, pubYear: String(p.year),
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
          sub_questions: [c.questions[0]], search_strategy: "search the mechanism",
          key_terms: c.questions[0].split(" ").slice(2, 6), expected_fields: ["science"],
          complexity: "simple", needs_comparison: false, organisms: [],
          temporal_focus: "any", alternative_explanations: [],
          what_would_change_the_answer: "a contrary study",
          answer_approach: "answer directly, then the evidence",
        }));
      }
      if (body.includes("literature search specialist")) return chatRes(JSON.stringify([]));
      if (body.includes("relevance validator")) return chatRes(JSON.stringify([1, 2, 3]));
      if (body.includes("ANSWER TO FACT-CHECK:")) return chatRes("not json");
      return chatRes(d.draft);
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
      body: JSON.stringify({ query: c.questions[0], settings: { factCheck: true } }),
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

for (const d of DRILLS) {
  const c = CASES.find((x) => x.name === d.name);
  await test(`drill ${d.name}: mechanism cited at least two, off shelf not cited`, async () => {
    const j = await drill(c, d);
    assert.equal(j.synthesisMode, "ai",
      `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)}`);
    const titles = (j.sources || []).map((s) => s.title || "");
    const on = titles.filter((t) => [c.on.title, c.on2.title].includes(t));
    assert.ok(on.length >= 2,
      `mechanism cited below multiple: ${JSON.stringify(titles)}`);
    assert.ok(!titles.includes(c.off.title),
      `off shelf cited: ${JSON.stringify(titles)}`);
  });
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

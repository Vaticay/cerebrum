/**
 * Lane D, next6 Dec 22 2026. Fresh batch live on production
 * 61aca40, probesD q01 to q11 with q03 goosebumps held out
 * of the scored ten as an earlier topic and kept as an
 * extra. Scored ten: written 4, extractive 5, none 1,
 * fully on question 0, mechanism in full 0. The plain
 * phrases had no bridge to the field words, so fallback
 * expansion paraphrased the surface and the shelf filled
 * with collisions: popcorn nanoparticles and breeding,
 * wrinkled nanotubes with the exact finger wrinkling
 * papers gated out to none, a sea lion and stretching
 * beside contagious yawning, color preferences beside
 * chlorophyll, interstellar scintillation for twinkling
 * stars, color plane and galactic plane papers for plane
 * trails, spicy food sales for a running nose, drink cans
 * and microplastics for floating ice, sound archives for
 * a recorded voice, and epilepsy metaphor for brown
 * bananas. These pins hold the deterministic bridges and
 * the mechanism shelf ordering for those shapes, in the
 * moon and plain bridges pattern: the asker phrase first,
 * the field names directly behind it, bare collision
 * words left out. On papers use the vocabulary papers
 * use. Off papers are the shapes production cited.
 * Run with: node tests/fresh-batch-next6-dec22-laneD.mjs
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
    name: "popcorn pop",
    questions: ["why does popcorn pop when it gets hot",
      "why do popcorn kernels pop in a hot pan"],
    field: ["pericarp rupture", "steam pressure"],
    on: P("Pericarp rupture and steam pressure in popcorn popping",
      "A popcorn kernel holds moisture inside a hard pericarp. Heating turns that water to steam, steam pressure builds inside the kernel, and the pericarp ruptures when the pressure passes its strength. The starch inside gelatinizes and expands into foam as the kernel pops, so popcorn pops only when it gets hot enough for the hull to fail."),
    on2: P("Kernel moisture and the critical temperature for popcorn popping",
      "Popcorn popping depends on kernel moisture and heating rate. Water vapor pressure rises inside the pericarp until the hull fractures at a critical temperature, and the expanding starch turns the kernel inside out."),
    off: P("Copper induced synthesis of palladium copper popcorn nanoparticles as sensors for dopamine",
      "Popcorn shaped nanoparticles were synthesized for a dopamine sensor. The branched particles improved detection limits in buffer solution.", 64),
  },
  {
    name: "fingers wrinkle",
    questions: ["why do my fingers wrinkle up in the bath",
      "why do my fingers get wrinkly in water"],
    field: ["water immersion wrinkling", "finger wrinkling"],
    on: P("Water immersion finger wrinkling and sympathetic vasoconstriction",
      "Fingers wrinkle up in the bath because water immersion triggers sympathetic vasoconstriction in glabrous skin. Blood vessels under the finger skin constrict, the pulp volume falls, and the skin buckles into wrinkles. The wrinkling response needs intact nerves and improves grip on wet objects."),
    on2: P("The optimal duration for the wrinkle test in a clinical setting",
      "The wrinkle test uses water immersion of the fingers to assess sympathetic nerve function. Finger wrinkling after immersion reflects vasoconstriction in glabrous skin and is absent when the median nerve is damaged."),
    off: P("Highly flexible wrinkled carbon nanotube thin film strain sensor to monitor human movement",
      "A wrinkled carbon nanotube thin film was made into a strain sensor. The film tracked finger movement and joint bending in wearable tests.", 62),
  },
  {
    name: "goosebumps cold",
    questions: ["why do we get goosebumps when we are cold",
      "why do I get goosebumps when I am freezing"],
    field: null,
    on: P("Piloerection and arrector pili contraction in cold exposure",
      "Goosebumps appear when cold exposure activates sympathetic nerves and the arrector pili muscle at each hair follicle contracts. Piloerection pulls the hairs upright and raises bumps on the skin. In furry animals the raised hair traps air for insulation, and the same pilomotor response fires in people when they are cold."),
    on2: P("Sympathetic control of piloerection and gooseflesh in humans",
      "Piloerection in humans is driven by sympathetic outflow to arrector pili muscles. Cold and emotional arousal both produce gooseflesh as the small muscles contract and hairs stand on end."),
    off: P("Goosebumps. The curse of camp cold lake",
      "Children at a summer camp by a cold lake face a curse in this story. The camp cold lake setting drives the plot.", 74),
  },
  {
    name: "yawn contagious",
    questions: ["why do we yawn when we see someone else yawn",
      "why does seeing someone yawn make me yawn"],
    field: ["contagious yawning", "yawn contagion"],
    on: P("Contagious yawning after seeing another person yawn",
      "Seeing someone else yawn triggers yawning in the observer, a response called contagious yawning. Yawn contagion rises with empathy and social closeness, and brain areas tied to mirror processing and social cognition activate when people watch yawning faces. Susceptibility to contagious yawning varies across people."),
    on2: P("Empathy and social cognition in contagious yawning susceptibility",
      "People yawn after seeing others yawn at rates tied to empathy scores. Contagious yawning engages premotor and insula regions involved in reading the actions and states of other people."),
    off: P("Experimental evidence of contagious stretching and ingroup bias in budgerigars",
      "Budgerigars stretched after cage mates stretched. Contagious stretching was present only with familiar partners in this bird study.", 62),
  },
  {
    name: "leaves fall color",
    questions: ["why do leaves change color in the fall",
      "why do leaves turn orange and red in autumn"],
    // No concept group for leaves: retrieval already
    // gathered the mechanism papers live, ordering was
    // the wall, and a subject group collapsed the wave
    // twelve leaves shelf. Ordering pins below bind it.
    field: null,
    on: P("Chlorophyll degradation and leaf senescence in autumn leaves",
      "Leaves change color in the fall as shortening days trigger leaf senescence. Chlorophyll degradation removes the green pigment, carotenoid pigments that were already in the leaf become visible as yellows and oranges, and some species make red anthocyanin. The tree resorbs nitrogen and other nutrients before the leaf drops."),
    on2: P("Synchrony in fall leaf drop, chlorophyll degradation, color change, and abscission",
      "In temperate deciduous trees, chlorophyll breakdown, color change, and abscission layer formation proceed together in fall. Carotenoid content stays steadier than chlorophyll, so leaves turn yellow as green pigment is lost."),
    off: P("Seasonal changes in color preferences are linked to variations in environmental colors",
      "People rated their color preferences across eleven weeks of fall. Preference for autumn hues tracked associations with fall entities and environmental color change.", 93),
  },
  {
    name: "stars twinkle",
    questions: ["why do stars twinkle at night",
      "why do stars seem to flicker in the night sky"],
    field: ["atmospheric scintillation", "astronomical seeing"],
    on: P("Atmospheric scintillation and the twinkling of stars",
      "Stars twinkle at night because starlight crosses turbulent air. Pockets of air at different temperatures bend the light by different amounts, refractive index fluctuations make the apparent brightness and position of a star flicker, and this atmospheric scintillation is what astronomers call seeing."),
    on2: P("Astronomical seeing and intensity fluctuations of starlight through turbulent air",
      "Intensity fluctuations of starlight grow with atmospheric turbulence along the line of sight. Scintillation of a point source like a star is stronger than for a planet, whose disk averages the fluctuations out."),
    off: P("Searching for Galactic hidden gas through interstellar scintillation",
      "Interstellar scintillation of starlight could reveal hidden Galactic gas. A test with an infrared detector looked for flux variations from molecular clouds over minutes.", 62),
  },
  {
    name: "plane trails",
    questions: ["why do planes leave white trails across the sky",
      "why do jets leave white lines behind them in the sky"],
    field: ["contrail formation", "condensation trails"],
    on: P("Contrail formation from aircraft exhaust in cold air",
      "Planes leave white trails across the sky when hot exhaust mixes with very cold air at altitude. Water vapor from the engines condenses and freezes into ice crystals, forming condensation trails called contrails. The trails persist when the surrounding air is supersaturated with respect to ice."),
    on2: P("Ice crystal growth and persistence of aircraft condensation trails",
      "Aircraft contrails form as exhaust water vapor and particles seed ice crystal formation in cold upper air. Contrail persistence and spreading depend on ambient humidity and temperature."),
    off: P("The Dark Energy Camera Plane Survey: more sky, less bias, and better uncertainties",
      "A survey of the Galactic plane mapped stars across the sky. The plane survey catalog supports studies of the Milky Way structure.", 62),
  },
  {
    name: "spicy nose",
    questions: ["why does my nose run when I eat spicy food",
      "why does eating hot peppers make my nose run"],
    field: ["gustatory rhinitis", "trigeminal activation"],
    on: P("Gustatory rhinitis and capsaicin activation of trigeminal nerves",
      "Spicy food makes the nose run because capsaicin activates trigeminal nerve endings in the mouth. That trigeminal activation drives a parasympathetic reflex to the nasal glands, nasal secretion rises, and the watery rhinorrhea after eating is called gustatory rhinitis."),
    on2: P("Capsaicin, TRPV1, and nasal secretion in gustatory rhinorrhea",
      "Capsaicin from hot peppers binds TRPV1 receptors on sensory nerves. The reflex increase in nasal secretion produces a running nose while eating spicy food, without any allergy."),
    off: P("Skyrocketing turnover of spicy food: the effects of spicy flavor image on increased revenue",
      "Spicy flavor image raised sales and revenue for food brands. Consumer preference for spicy food supported marketing strategies in restaurants.", 100),
  },
  {
    name: "ice float",
    questions: ["why does ice float in a drink instead of sinking",
      "why does ice stay on top of water instead of sinking"],
    field: ["density anomaly of water", "water expands on freezing"],
    on: P("The density anomaly of water and why ice floats",
      "Ice floats in a drink because water expands on freezing. Hydrogen bonds hold water molecules in an open crystal lattice in ice, so the solid takes more space and is less dense than liquid water. That density anomaly gives ice buoyancy instead of sinking."),
    on2: P("Hydrogen bonding and the open lattice structure of ice",
      "In ice, hydrogen bonding locks molecules into a spaced lattice. The resulting density is lower than liquid water near freezing, so ice floats on water."),
    off: P("Modifications to sorption and sinking capability of microplastics after chlorination",
      "Chlorination changed how microplastics sorb pollutants and whether they sink. Sinking capability rose for some polymers after treatment.", 62),
  },
  {
    name: "voice recording",
    questions: ["why does my voice sound different on a recording",
      "why do I sound different when I hear my own voice played back"],
    field: ["bone conduction", "own voice perception"],
    on: P("Bone conduction and perception of your own recorded voice",
      "Your voice sounds different on a recording because you normally hear yourself through air conduction and bone conduction together. Vibrations travel through the skull and add lower frequencies, while a recording captures only the air path that other people hear. Playback therefore sounds higher and thinner than your own voice perception."),
    on2: P("Air conduction, bone conduction, and hearing your own voice",
      "Hearing your own voice combines sound through air with bone conducted vibration through the skull. Removing the bone conduction path, as in a recording, changes the perceived pitch and timbre of the voice."),
    off: P("Voice recordings in the sound archive of a university library",
      "Historical voice recordings in a sound archive preserve cultural audio materials. The archive catalogs recordings from the twentieth century.", 95),
  },
  {
    name: "banana brown",
    questions: ["why do bananas turn brown on the counter",
      "why do banana peels get brown spots as they ripen"],
    field: ["enzymatic browning", "polyphenol oxidase"],
    on: P("Enzymatic browning and polyphenol oxidase in ripening banana peel",
      "Bananas turn brown on the counter as ethylene drives ripening. Chlorophyll in the peel breaks down, cell membranes leak, and polyphenol oxidase meets phenolic compounds and oxygen, producing brown pigments by enzymatic browning. Brown spots spread as the fruit softens."),
    on2: P("Ethylene, peel senescence, and browning in ripening bananas",
      "Ethylene accelerates banana ripening and peel senescence. Oxidation of phenolics by polyphenol oxidase darkens the peel, and browning increases with storage time at room temperature."),
    off: P("Like bananas with brown spots: epilepsy, embodiment, vulnerability and resilience",
      "Brown spots on bananas serve as a metaphor in accounts of epilepsy and resilience in South Asia. The paper reads illness narratives through embodiment.", 68),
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

    if (c.field) {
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
    }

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

await test("controls: collision questions resolve no new topic", () => {
  const controls = [
    "how long does popcorn keep in a cupboard",
    "why do wrinkles form on my forehead as I get older",
    "why do birds migrate south in winter",
    "why am I yawning all day even after sleeping",
    "why do leaves fall off trees in a storm",
    "how far away are the stars we see at night",
    "why do planes fly so high above the clouds",
    "why does spicy food burn my mouth",
    "how long does ice keep a drink cold",
    "how do I record my voice on my phone",
    "are brown bananas safe to eat",
    "why does thunder rumble after lightning",
  ];
  for (const q of controls) {
    assert.equal(S.bridgeMechanismTopic(q), null, `${q} resolved a topic`);
  }
});

/* Handler drills, competing shelf in the live shape: the
 * collision paper prints the surface words and scores
 * first, the mechanism papers sit beside it. The
 * mechanism papers must reach the cited set, at least
 * two, and the off shelf must not be cited. */
const DRILLS = [
  {
    name: "fingers wrinkle",
    draft: "Fingers wrinkle up in the bath because **water immersion** triggers **sympathetic vasoconstriction** in glabrous skin [1][2]. Blood vessels under the finger skin constrict, pulp volume falls, and the skin buckles into wrinkles [1][2]. The response needs intact nerves and improves grip on wet objects [1][2].",
  },
  {
    name: "plane trails",
    draft: "Planes leave white trails because hot exhaust mixes with very cold air at altitude and **water vapor** freezes into **ice crystals** [1][2]. Those condensation trails are contrails, and they persist when the surrounding air is supersaturated with respect to ice [1][2]. Exhaust particles seed ice crystal formation in the cold upper air [1][2].",
  },
  {
    name: "voice recording",
    draft: "Your voice sounds different on a recording because you normally hear yourself through **air conduction** and **bone conduction** together [1][2]. Vibrations through the skull add lower frequencies, while a recording captures only the air path other people hear [1][2]. Playback therefore sounds higher and thinner than your own voice perception [1][2].",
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
    title: p.title, doi: `10.1000/next6d${i}`, pubYear: String(p.year),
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

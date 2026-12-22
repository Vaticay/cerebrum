/**
 * Lane B, next3 Dec 22 2026. Fresh standard batch, ten new
 * plain questions live on production c4af976, probesB q01
 * to q10: 6 written, 3 extractive, 1 none. Reading the
 * answers, five questions never engaged the mechanism the
 * asker named because the plain phrase had no bridge to the
 * field words and the fallback expansion only paraphrased
 * the surface: cheese stretchy cited 0, shower voice cited
 * a film review and a smart shower, birds puffing cited one
 * chicken immune paper, a foot falling asleep cited sit to
 * stand tests, and a balloon on hair cited hair dye and a
 * heart valve technique while the answer itself named
 * triboelectric charging from background. These pins hold
 * the deterministic phrase bridges for those five shapes,
 * in the moon and plain bridges pattern: the asker phrase
 * first, the field names directly behind it sharing no
 * word with the phrase, bare collision words left out.
 * Papers below use the vocabulary papers use, and the off
 * papers are the shapes production actually cited.
 * Run with: node tests/fresh-batch-next3-dec22-laneB.mjs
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

const CASES = [
  {
    name: "cheese stretchy",
    questions: [
      "why does cheese get stretchy when it melts",
      "why is melted cheese so stretchy",
      "why does cheese stretch when you pull a slice of pizza apart",
    ],
    field: ["casein network", "stretchability"],
    on: {
      title: "Casein network structure and the stretchability of melted mozzarella cheese",
      abstract: "Heating melts the fat and relaxes the casein network in mozzarella cheese. The casein network then stretches into long strands, and stretchability and meltability rise together as the protein matrix flows.",
      relevance: 74, topicalScore: 66, year: 2018, citations: 80,
    },
    off: {
      title: "Consumer perception of plant based cheese",
      abstract: "Consumers rated plant based cheese products for taste, price, and willingness to buy. Cheese made from plants was judged against dairy cheese in a survey.",
      relevance: 62, topicalScore: 50, year: 2023, citations: 10,
    },
  },
  {
    name: "shower voice",
    questions: [
      "why does your voice sound better in the shower",
      "why do I sound better singing in the shower",
      "why does singing sound better in the bathroom",
    ],
    field: ["bathroom acoustics", "room reverberation"],
    on: {
      title: "Bathroom acoustics and room reverberation in small tiled enclosures",
      abstract: "Bathroom acoustics are shaped by hard tiled walls and a small room volume. Room reverberation and early reflections reinforce the voice while singing, so a singer hears a fuller sound in the shower than in a carpeted room.",
      relevance: 74, topicalScore: 66, year: 2017, citations: 40,
    },
    off: {
      title: "The smart shower that completes your smart home",
      abstract: "A smart shower system lets users control water flow and temperature by voice commands and touch interfaces in a connected home.",
      relevance: 62, topicalScore: 50, year: 2022, citations: 3,
    },
  },
  {
    name: "birds puff up",
    questions: [
      "why do birds puff up when it is cold outside",
      "why do birds fluff up their feathers when it is cold",
      "why does a bird puff up in winter",
    ],
    field: ["feather erection", "plumage insulation"],
    on: {
      title: "Feather erection and plumage insulation in birds at low temperature",
      abstract: "In cold air birds raise their feathers by feather erection, thickening the plumage insulation layer. Trapped air in the plumage slows heat loss, and feather erection increases insulation most when ambient temperature falls.",
      relevance: 74, topicalScore: 66, year: 2016, citations: 55,
    },
    off: {
      title: "Heat and cold stress suppresses cellular immune responses of chickens",
      abstract: "Chickens exposed to cold stress showed suppressed cellular immune responses. Cold exposure reduced lymphocyte proliferation in vitro.",
      relevance: 62, topicalScore: 50, year: 2015, citations: 30,
    },
  },
  {
    name: "foot fall asleep",
    questions: [
      "why does your foot fall asleep when you sit on it",
      "why does my leg fall asleep when I sit with it tucked under me",
      "why do I get pins and needles in my foot after sitting",
    ],
    field: ["transient paresthesia", "nerve compression"],
    on: {
      title: "Transient paresthesia from nerve compression during prolonged sitting",
      abstract: "Sitting on a limb compresses a peripheral nerve. Nerve compression blocks signals and then releases them in a burst, producing transient paresthesia, the pins and needles feeling in the foot as sensation returns.",
      relevance: 74, topicalScore: 66, year: 2019, citations: 45,
    },
    off: {
      title: "Optimal procedure for the five times sit to stand test among older adults",
      abstract: "The five times sit to stand test measures lower limb strength and balance. Chair height and foot placement changed completion times in older adults at risk of a fall.",
      relevance: 62, topicalScore: 50, year: 2021, citations: 60,
    },
  },
  {
    name: "balloon stick hair",
    questions: [
      "why does a balloon stick to your hair after you rub it on your head",
      "why does my hair stick to a balloon after rubbing it",
      "why does a balloon stick to the wall after you rub it on your hair",
    ],
    field: ["triboelectric charging", "electrostatic attraction"],
    on: {
      title: "Triboelectric charging and electrostatic attraction between rubbed insulators",
      abstract: "Rubbing a balloon on hair transfers charge by triboelectric charging. The charged balloon then exerts electrostatic attraction on hair strands and on a wall, so the balloon sticks until the charge leaks away.",
      relevance: 74, topicalScore: 66, year: 2018, citations: 70,
    },
    off: {
      title: "Hair pin loop technique for balloon mitral valvotomy",
      abstract: "A hair pin loop stylet was used for balloon mitral valvotomy in a difficult case. The balloon catheter crossed the valve and the procedure succeeded.",
      relevance: 62, topicalScore: 50, year: 2014, citations: 8,
    },
  },
];

for (const c of CASES) {
  for (const q of c.questions) {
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

    await test(`${c.name} on paper citable, live off shape not: ${q}`, () => {
      const citable = citableTitles(q, [c.on, c.off]);
      assert.ok(citable.includes(c.on.title),
        `on paper not citable: ${JSON.stringify(citable)}`);
      assert.ok(!citable.includes(c.off.title),
        `off paper citable: ${JSON.stringify(citable)}`);
    });
  }
}

await test("controls: bare collision words resolve no new bridge", () => {
  const controls = [
    ["why does cheese taste sharper as it ages", "casein network"],
    ["how do I stop the shower water going cold", "bathroom acoustics"],
    ["why do birds migrate south in winter", "feather erection"],
    ["how long should I sit at a desk each day", "transient paresthesia"],
    ["how is a balloon catheter used in heart surgery", "triboelectric charging"],
    ["why does thunder rumble after lightning", "casein network"],
    ["why can I not fall asleep before midnight", "transient paresthesia"],
    ["why do my eyes puff up when I cry", "feather erection"],
  ];
  for (const [q, field] of controls) {
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(!bridge.includes(field), `${q} bridged to ${field}: ${JSON.stringify(bridge)}`);
    const sq = S.buildStructuredQuery(q, null).toLowerCase();
    assert.ok(!sq.includes(field), `${q} structured query carries ${field}: ${sq}`);
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

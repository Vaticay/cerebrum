/**
 * Lane D, night Dec 22 2026. Standard batch live plain questions.
 *
 * Ten fresh everyday questions against production e0b9636:
 * 8 written, 2 extractive, 0 none, but only 2 fully on the
 * question. Five written or extractive answers never engaged
 * the mechanism the asker named, because the asker's plain
 * phrase had no bridge to the field's words: bread in the
 * fridge cited stale bread recycling, a side stitch cited a
 * surgical stitch in children, an orange sunset cited
 * circadian retinal circuits, metal feeling colder cited
 * eating customs and a literary spoon, and cut grass smell
 * cited front yard essays. The model expansion paraphrased
 * the surface words and never supplied the field names.
 *
 * These pins hold the deterministic phrase bridges for those
 * five proven shapes, in the moon and stomach pattern: the
 * asker's phrase first, the field names directly behind it,
 * bare collision words left out. Papers below use the
 * vocabulary papers use, in real title and abstract shapes,
 * and the off papers are the shapes production actually
 * cited. Run with: node tests/plain-bridges-night-dec22.mjs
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
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

function citableTitles(q, papers) {
  const passedShelf = S.programmaticValidationPasses(q, papers.map((p) => ({ ...p })), null);
  const ctx = S.conceptGateContext(passedShelf, q, null);
  return passedShelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title);
}

const CASES = [
  {
    name: "bread fridge",
    questions: [
      "Why does bread go stale faster in the fridge than left on the counter?",
      "Why does bread get stale quicker in the refrigerator?",
    ],
    field: ["starch retrogradation", "crumb firming"],
    on: {
      title: "Bread staling and starch retrogradation during refrigerated storage",
      abstract: "Bread staling is driven by starch retrogradation, the recrystallization of amylopectin in the crumb. Refrigerated storage near 4 degrees accelerates crumb firming compared with room temperature storage, so bread firms faster in a refrigerator than on the counter.",
      relevance: 72, topicalScore: 64, year: 2019, citations: 90,
    },
    off: {
      title: "Valorization of stale bread into protein rich biomass by fermentation",
      abstract: "Stale bread waste was fermented to produce protein rich biomass. Enzymatic hydrolysis increased fermentable sugar and the biomass showed no adverse effects on cellular proliferation.",
      relevance: 63, topicalScore: 52, year: 2026, citations: 3,
    },
  },
  {
    name: "side stitch",
    questions: [
      "Why do I get a sharp stitch in my side if I run right after eating a big meal?",
      "Why do I get a stitch in my side when I run after eating?",
    ],
    field: ["exercise related transient abdominal pain", "abdominal pain during exercise"],
    on: {
      title: "Exercise related transient abdominal pain in runners",
      abstract: "Exercise related transient abdominal pain, commonly called a side stitch, is a sharp pain in the side during running. Eating a large meal before exercise and drinking hypertonic fluids increase its likelihood, and the pain eases when exercise stops.",
      relevance: 74, topicalScore: 66, year: 2015, citations: 120,
    },
    off: {
      title: "Efficacy of pediatric hydrocele treated with laparoscopic sharp syringe needle with stitch",
      abstract: "A sharp syringe needle with stitch was used in laparoendoscopic surgery for pediatric hydrocele in 180 children. Operative times were brief, hospital stay was one day, and no recurrences were reported.",
      relevance: 62, topicalScore: 50, year: 2014, citations: 8,
    },
  },
  {
    name: "orange sunset",
    questions: [
      "Why does the sky look orange when the sun is setting but blue in the middle of the day?",
      "Why does the sky turn orange at sunset?",
    ],
    field: ["rayleigh scattering", "atmospheric scattering"],
    on: {
      title: "Rayleigh scattering and the color of the sky at sunset",
      abstract: "Rayleigh scattering by air molecules scatters short blue wavelengths far more strongly than long red wavelengths. At midday the sky appears blue, while at sunset sunlight crosses a longer path through the atmosphere, blue light is scattered away, and the remaining light appears orange and red.",
      relevance: 74, topicalScore: 66, year: 2018, citations: 80,
    },
    off: {
      title: "S cone circuits in the primate retina for non image forming vision",
      abstract: "Intrinsically photosensitive retinal ganglion cells receive S cone input that can encode sky color changes at sunrise and sunset and may modulate circadian timing through color opponent signaling.",
      relevance: 63, topicalScore: 52, year: 2022, citations: 40,
    },
  },
  {
    name: "metal colder",
    questions: [
      "Why does a metal spoon feel colder than a wooden spoon sitting in the same kitchen?",
      "Why does metal feel colder than wood at the same temperature?",
    ],
    field: ["thermal conductivity", "thermal effusivity"],
    on: {
      title: "Thermal conductivity and thermal effusivity in the perception of cold materials",
      abstract: "Materials at the same temperature feel different because thermal effusivity governs how fast heat leaves the skin. Metal has high thermal conductivity and draws heat from the hand quickly, so it feels colder than wood, whose low conductivity insulates the skin.",
      relevance: 72, topicalScore: 64, year: 2016, citations: 60,
    },
    off: {
      title: "Traditional Indian way of eating: an overview",
      abstract: "Traditional Indian eating habits include eating with the hands, serving food on leaves, and sitting on the floor. Metal and wooden spoons are discussed as utensils in household kitchens.",
      relevance: 61, topicalScore: 50, year: 2018, citations: 15,
    },
  },
  {
    name: "cut grass smell",
    questions: [
      "Why does the yard smell so strong right after the grass is cut?",
      "Why does freshly cut grass smell so strong?",
    ],
    field: ["green leaf volatiles", "leaf volatiles"],
    on: {
      title: "Green leaf volatiles released by freshly cut grass",
      abstract: "Cutting grass wounds leaf tissue and triggers rapid release of green leaf volatiles, including cis 3 hexenol and related six carbon compounds. These leaf volatiles produce the strong smell of freshly cut grass within minutes of mowing.",
      relevance: 74, topicalScore: 66, year: 2020, citations: 110,
    },
    off: {
      title: "Right there in the front yard?",
      abstract: "An essay on front yards, neighbourhood memory, and the smell of summer evenings in the American South, with grass, porches, and family stories.",
      relevance: 60, topicalScore: 48, year: 2021, citations: 2,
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
    ["why does thunder rumble after lightning", "green leaf volatiles"],
    ["how do surgeons stitch a wound closed", "exercise related transient abdominal pain"],
    ["why is the orange fruit called an orange", "rayleigh scattering"],
    ["why do I feel cold when I have a fever", "thermal conductivity"],
    ["how long does milk stay fresh in the fridge", "starch retrogradation"],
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

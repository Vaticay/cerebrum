import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const S = await import(join(root, "functions/api/search.js"));
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Lane 4, second next Dec 22 2026. Batch residuals plus a fresh
   cold demo hunter at phone 390 and 320, local renders, mocked
   payloads, captures in cerebrum-next2-dec22/capturesD. */

function citableTitles(q, papers) {
  const shelf = S.programmaticValidationPasses(q, papers.map((p) => ({ ...p })), null);
  const ctx = S.conceptGateContext(shelf, q, null);
  return shelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title);
}
function gate(q, p) { return S.paperClearsCitationGate(p, S.citationGateStandard(q, null)); }

/* Thin shelf, night batch q02. Onion cited 1 of 6 shelf papers.
   No bridge existed: retrieval sent eyes cut onions dinner and
   never the field words, so the lachrymatory papers never
   gathered. Same shape q05 cat paws cited 2 with a claw puncture
   paper beside the one kneading paper, bridge empty, retrieval
   sent blanket cats push paws. */
const BRIDGES = [
  {
    name: "onion eyes",
    questions: [
      "Why do onions make your eyes water when you cut them up for dinner?",
      "Why do my eyes sting and water when I chop an onion?",
    ],
    field: ["lachrymatory factor", "syn-propanethial s-oxide"],
    on: {
      title: "Lachrymatory factor synthase and syn-propanethial S-oxide formation in onion",
      abstract: "Cutting onion ruptures cells and alliinase acts on sulfur precursors. Lachrymatory factor synthase produces syn-propanethial S-oxide, a volatile lachrymator that reaches the eyes and triggers tear production.",
      relevance: 70, topicalScore: 60, year: 2013, citations: 80,
    },
    off: {
      title: "Onion prices and dinner habits in households",
      abstract: "Household dinner spending on onions was surveyed, with eyes on grocery prices and weekly menus.",
      relevance: 60, topicalScore: 50, year: 2021, citations: 2,
    },
  },
  {
    name: "cat kneading",
    questions: [
      "Why do cats push their paws in and out on a blanket before they lie down?",
      "Why does my cat knead the blanket with her paws?",
    ],
    /* kneading alone counts for the structured string: the
       organism boolean topic side takes single words only, so
       the phrase members drop there and the bare field word is
       what carries retrieval on that rung. */
    field: ["kneading behaviour", "forelimb treading", "kneading"],
    on: {
      title: "Kneading behaviour in domestic cats: forelimb treading before rest",
      abstract: "Domestic cats show kneading, a rhythmic forelimb treading movement with alternating paws, often before lying down on soft surfaces. The behaviour is linked to nursing in kittens and persists in adults.",
      relevance: 70, topicalScore: 60, year: 2018, citations: 40,
    },
    off: {
      title: "Felis Punctatis: Cat Claw-induced Punctures.",
      abstract: "Cat claw punctures cause human skin lesions. Cases of puncture wounds from cats are reviewed.",
      relevance: 62, topicalScore: 50, year: 2020, citations: 10,
    },
  },
];
for (const c of BRIDGES) {
  for (const q of c.questions) {
    await test(`${c.name} bridge reaches retrieval: ${q}`, () => {
      const bridge = S.phraseConceptBridgeTerms(q, null, []);
      assert.ok(c.field.some((f) => bridge.includes(f)), `no field words in bridge ${JSON.stringify(bridge)}`);
      const focused = (S.focusedPhraseBridgeQuery(q, null) || "").toLowerCase();
      assert.ok(c.field.some((f) => focused.includes(f)), `no field words in focused query: ${focused}`);
      const sq = S.buildStructuredQuery(q, null).toLowerCase();
      assert.ok(c.field.some((f) => sq.includes(f)), `no field words in structured query: ${sq}`);
    });
    await test(`${c.name} on paper citable, collision not: ${q}`, () => {
      const citable = citableTitles(q, [c.on, c.off]);
      assert.ok(citable.includes(c.on.title), `on paper not citable: ${JSON.stringify(citable)}`);
      assert.ok(!citable.includes(c.off.title), `off paper citable: ${JSON.stringify(citable)}`);
    });
  }
}

/* Sky orange half and colder junk, probesB b03 and b04 live.
   The orange half paper, Sky color near the horizon, failed
   the gate locally while Greece sky climatology cleared it on
   atmospheric scattering alone. The printed horizon form joins
   the group tail and the broad scattering and heat conduction
   members are typed related, widening only. Rayleigh
   scattering and thermal conductivity stay gate words: typing
   them related broke the plain bridges mechanism paper, whose
   abstract engages through the field word. Exoplanet and
   azobenzene papers engaging only the mechanism word remain
   citable, a shelf ranking residual named in the lane report. */
const SKY_QS = [
  "Why does the sky look orange when the sun is setting but blue in the middle of the day?",
  "Why does the sky turn orange at sunset?",
];
const SKY_ON = [
  { title: "Why The Sky Is Blue: The Ozone Connection Revisited",
    abstract: "Ozone absorption and Rayleigh scattering explain why the sky is blue in daytime. Short wavelengths are scattered by atmospheric molecules, and at sunset the longer path leaves orange light.",
    relevance: 64, topicalScore: 55, year: 2020, citations: 20 },
  { title: "Sky color near the horizon during a total solar eclipse.",
    abstract: "Sky color near the horizon turns red and orange when sunlight travels a long path through the atmosphere at sunset, because blue light is scattered away first.",
    relevance: 60, topicalScore: 52, year: 2019, citations: 15 },
];
const SKY_OFF = [
  { title: "The Sky-Status Climatology of Greece: Emphasis on Sunshine Duration and Atmospheric Scattering",
    abstract: "Sky status climatology in Greece records sunshine duration, cloud cover and atmospheric scattering over decades of station data.",
    relevance: 58, topicalScore: 50, year: 2018, citations: 10 },
  { title: "S cone circuits in the primate retina for non image forming vision",
    abstract: "Intrinsically photosensitive retinal ganglion cells receive S cone input that can encode sky color changes at sunrise and sunset and may modulate circadian timing.",
    relevance: 56, topicalScore: 48, year: 2022, citations: 40 },
];
for (const q of SKY_QS) {
  await test(`sky junk fails gate, on papers pass: ${q}`, () => {
    for (const p of SKY_ON) assert.ok(gate(q, p), `on paper fails gate: ${p.title}`);
    for (const p of SKY_OFF) assert.ok(!gate(q, p), `junk clears gate: ${p.title}`);
  });
}
const COLD_QS = [
  "Why does a metal spoon feel colder than a wooden spoon sitting in the same kitchen?",
  "Why does metal feel colder than wood at the same temperature?",
];
const COLD_ON = [
  { title: "A simple model of thermal conduction in human skin: temperature perception and thermal effusivity",
    abstract: "Temperature perception depends on thermal effusivity. Metal draws heat from skin faster than wood at the same temperature, so metal feels colder to the touch.",
    relevance: 66, topicalScore: 58, year: 2015, citations: 50 },
];
const COLD_OFF = [
  { title: "Heat conduction in building insulation panels",
    abstract: "Heat conduction through insulation panels was modelled for winter building performance and energy loss.",
    relevance: 62, topicalScore: 52, year: 2022, citations: 20 },
];
for (const q of COLD_QS) {
  await test(`colder junk fails gate, on paper passes: ${q}`, () => {
    for (const p of COLD_ON) assert.ok(gate(q, p), `on paper fails gate: ${p.title}`);
    for (const p of COLD_OFF) assert.ok(!gate(q, p), `junk clears gate: ${p.title}`);
  });
}
await test("sky and colder retrieval strings unchanged by gate typing", () => {
  assert.deepEqual(S.phraseConceptBridgeTerms(SKY_QS[0], null, []),
    ["rayleigh scattering", "atmospheric scattering"]);
  assert.deepEqual(S.phraseConceptBridgeTerms(COLD_QS[1], null, []),
    ["thermal conductivity", "thermal effusivity"]);
});
await test("controls: bare collision words resolve no new bridge", () => {
  const controls = [
    ["why do I cry at sad movies", "lachrymatory factor"],
    ["how do I knead bread dough by hand", "forelimb treading"],
    ["why is the orange fruit called an orange", "rayleigh scattering"],
    ["why do I feel cold when I have a fever", "thermal conductivity"],
  ];
  for (const [q, field] of controls) {
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(!bridge.includes(field), `${q} bridged to ${field}: ${JSON.stringify(bridge)}`);
  }
});

/* Hunter, local 320 render. The answer More menu is right
   aligned to its trigger. At 320 the toolbar wraps, More lands
   at the left edge, and the menu opened mostly off screen:
   only a sliver of each row showed, Diagram Studio included.
   At 390 it fits. The menu clamps inside the viewport. */
await test("answer More menu clamps inside a narrow viewport", () => {
  const src = read("src/CerebrumApp.jsx");
  const menu = src.slice(src.indexOf("function ToolbarOverflow"), src.indexOf("/* The Evidence band"));
  assert.ok(/menuShift/.test(menu), "menu has no viewport clamp");
  assert.ok(/maxWidth: "calc\(100vw - 16px\)"/.test(menu), "menu can still exceed the viewport width");
  assert.ok(/innerWidth/.test(menu), "clamp never reads the viewport");
});

/* Hunter, local 320 render. Follow up placeholder clipped to
   Ask a follow, input clientWidth 85. Library search
   placeholder clipped mid word. Shorter words, same meaning,
   aria labels already name both fields in full. */
await test("follow up and library placeholders fit at 320", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(!src.includes('placeholder="Ask a follow up"'), "follow up placeholder still clips at 320");
  assert.ok(src.includes('placeholder="Follow up"'), "follow up placeholder not shortened");
  assert.ok(!src.includes('placeholder="Search by title, author, journal, or collection"'), "library placeholder still clips at 320");
  assert.ok(src.includes('placeholder="Search your library"'), "library placeholder not shortened");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

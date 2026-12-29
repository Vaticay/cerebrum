/**
 * Lane A, answers wave four, Dec 29 2026. Live 4f87e57:
 * eyes shelf 6 to 0 citable, hiccups 13 to 0, legs 11 to 0,
 * soda 10 to 0, gathered 31 to 71, databases 9 to 11.
 * The passes judged mechanism papers as touching no concept
 * group because a phrase concept group holds asker phrases
 * and field phrases, and a paper writing the field words in
 * its own combinations spells neither. Titles below are the
 * live shelf titles where the trace names them. Abstracts
 * are authored in field words with no exact group phrase,
 * the live shape. Several plain mismatched phrasings per
 * topic, plus guards that must stay dead.
 * Run: node tests/gate-relevance-dec29-laneA.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}
const P = (title, abstract, extra = {}) => ({
  title, abstract, year: 2020, citations: 40, relevance: 40,
  score: 40, topicalScore: 20.8, ...extra,
});

const CASES = [
  {
    name: "eyes",
    qs: [
      "why do my eyes water when wind blows in my face",
      "why do my eyes tear up on a windy day",
      "how come wind makes my eyes water outside",
      "why are my eyes watering in the wind",
    ],
    mech: P(
      "Ambient Air Currents Activate Corneal Nerves During Ocular Desiccation in Rats",
      "Moving air dried the surface of the eye. Corneal nerve endings fired more as the tear layer thinned, and the lacrimal gland released extra tears."),
    junk: [
      P("Virtual reality for stroke rehabilitation.",
        "Patients practised reaching tasks in a virtual room and arm function improved over six weeks of training."),
      P("Nanomaterials and nanoparticles: Sources and toxicity",
        "Engineered particles enter water and soil. Surface coatings change how cells take them up and how toxic they are."),
      P("Classification of Head, Neck, and Face Pains",
        "Trigeminal pain disorders are classified by site and sensory signs. The committee lists diagnostic criteria for each type."),
    ],
  },
  {
    name: "hiccups",
    qs: [
      "why do i get hiccups after eating too fast",
      "why does eating quickly give me the hiccups",
      "why do i start hiccuping when i eat",
      "why do i hiccup after a big meal eaten in a hurry",
    ],
    mech: P(
      "Hiccup in adults",
      "The diaphragm contracts involuntarily after the stomach stretches. Signals travel through the vagus to the brainstem and out the phrenic nerve, then the glottis snaps shut."),
    junk: [
      P("Effectiveness and safety of acupuncture therapies for intractable hiccups: a systematic review and network meta-analysis",
        "Needling trials in persistent hiccup patients were pooled. The review compares acupuncture with drug treatment for symptom relief."),
      P("Chronic cough caused by cerebellar tonsillar herniation: a case report.",
        "A patient with chronic cough had tonsillar herniation on imaging. Surgery relieved the cough within weeks."),
      P("Guide to managing persistent upper gastrointestinal symptoms during and after treatment for cancer.",
        "Nausea, reflux and early satiety during cancer treatment are reviewed with drug choices for each symptom."),
    ],
  },
  {
    name: "legs",
    qs: [
      "why do my legs shake after a hard workout",
      "why do my legs wobble after a tough run",
      "how come my legs tremble after a workout",
      "why are my legs shaking after exercise",
    ],
    mech: P(
      "Tremor in the leg after exhaustive exercise",
      "After exhaustive exercise the tremor grows. Fatigued motor units fire unevenly and force becomes less steady until the muscle recovers."),
    junk: [
      P("4D printing of soft orthoses for tremor suppression",
        "A printed brace dampens hand tremor during eating tasks. Bench tests measure how much the device reduces shaking."),
      P("In Situ Tremor in Vitreoretinal Surgery",
        "Surgeon hand tremor was recorded during eye operations and compared across experience levels."),
      P("Movement Disorders and Smart Wrist Devices: A Comprehensive Study.",
        "Wrist sensors record movement in Parkinson disease clinics and classify gait episodes from acceleration traces."),
    ],
  },
  {
    name: "soda",
    qs: [
      "why does soda fizz when you open the bottle",
      "why does a fizzy drink bubble when I crack it open",
      "how come soda fizzes when the cap comes off",
      "why do bubbles rush up when I open a soda",
    ],
    mech: P(
      "Bubble formation in a carbonated beverage after opening",
      "Gas dissolved in the drink stays put under pressure. Opening the bottle lets pressure fall, bubbles form on tiny rough spots, and foam rises."),
    junk: [
      P("Formulation and Evaluation of Patchouli Oil Bath Bomb with Citric Acid as an Acidic Component",
        "Bath bombs were pressed with citric acid and patchouli oil. Hardness, foam height and skin feel were scored."),
      P("Review on effervescent tablet",
        "Effervescent tablets dissolve in water for drug delivery. Excipients, granulation and packaging moisture are reviewed."),
      P("DEVELOPMENT AND CHARACTERIZATION OF EXQUISITE PASSION FRUIT",
        "Passion fruit pulp was dried and characterised for sugar, acid and aroma compounds."),
    ],
  },
];

await test("field word mechanism papers survive the passes on every phrasing", () => {
  for (const c of CASES) {
    for (const q of c.qs) {
      const out = S.programmaticValidationPasses(q, [{ ...c.mech }]);
      assert.equal(out.length, 1, `${c.name} died in passes: ${q}`);
    }
  }
});

await test("field word mechanism papers clear the citation gate", () => {
  for (const c of CASES) {
    for (const q of c.qs) {
      const std = S.citationGateStandard(q, null);
      assert.equal(S.paperClearsCitationGate(c.mech, std), true,
        `${c.name} failed gate: ${q}`);
    }
  }
});

await test("mechanism papers in the near floor band are citable, not zeroed", () => {
  for (const c of CASES) {
    for (const q of c.qs) {
      const ctx = S.conceptGateContext([c.mech], q, null);
      assert.equal(S.paperIsCitable({ ...c.mech }, 1, ctx), true,
        `${c.name} not citable at topical 20.8: ${q}`);
    }
  }
});

await test("live shelf junk still dies in the passes", () => {
  for (const c of CASES) {
    const q = c.qs[0];
    for (const j of c.junk) {
      const out = S.programmaticValidationPasses(q, [{ ...j }]);
      assert.equal(out.length, 0, `${c.name} junk survived: ${j.title}`);
    }
  }
});

await test("off class and adjacent papers are not rescued into citable", () => {
  const hiccupQ = CASES[1].qs[0];
  const acu = CASES[1].junk[0];
  const ctx = S.conceptGateContext([acu], hiccupQ, null);
  assert.equal(S.paperIsCitable({ ...acu }, 1, ctx), false,
    "acupuncture hiccup review citable on the eating question");
  const sodaQ = CASES[3].qs[0];
  const bath = CASES[3].junk[0];
  const ctx2 = S.conceptGateContext([bath], sodaQ, null);
  assert.equal(S.paperIsCitable({ ...bath }, 1, ctx2), false,
    "bath bomb citable on the soda question");
});

await test("invented guard topics stay empty", () => {
  const guards = [
    "why do my elbows glow after sipping moon juice",
    "why does my kettle sing when the moon is full",
    "how come my socks hum after a thunderstorm",
  ];
  for (const q of guards) {
    for (const c of CASES) {
      const out = S.programmaticValidationPasses(q, [{ ...c.mech }]);
      assert.equal(out.length, 0, `guard claimed a paper: ${q} / ${c.name}`);
      const ctx = S.conceptGateContext([c.mech], q, null);
      assert.equal(S.paperIsCitable({ ...c.mech }, 1, ctx), false,
        `guard citable: ${q} / ${c.name}`);
    }
  }
});

await test("shelf rescue seats a two facet mechanism paper before zero citable", () => {
  for (const c of CASES) {
    const q = c.qs[0];
    const shelf = c.junk.map((j) => ({ ...j, score: 60 }));
    const pool = [...shelf, { ...c.mech, score: 30 }];
    const out = S.rescueMechanismShelfPapers(shelf, pool, q, 25);
    assert.ok(out.some((p) => p.title === c.mech.title),
      `${c.name} mechanism paper not rescued onto shelf`);
  }
});

await test("shelf rescue still refuses off class stranded papers", () => {
  const q = CASES[1].qs[0];
  const shelf = [{ ...CASES[1].junk[1], score: 60 }];
  const pool = [...shelf, { ...CASES[1].junk[0], score: 90 }];
  const out = S.rescueMechanismShelfPapers(shelf, pool, q, 25);
  assert.ok(!out.some((p) => p.title === CASES[1].junk[0].title),
    "acupuncture paper rescued onto hiccup shelf");
});

await test("live expansion shape: scene word fast does not gate on hunger", () => {
  const q = CASES[1].qs[0];
  const dyn = S.buildDynLookup([
    { term: "hiccups", alternates: ["singultus", "hiccough"], _liveModel: true },
    { term: "eating too fast", alternates: ["rapid eating", "fast eating"], _liveModel: true },
  ]);
  const out = S.programmaticValidationPasses(q, [{ ...CASES[1].mech }], dyn);
  assert.equal(out.length, 1, "mechanism paper died in passes under live lookup");
  const std = S.citationGateStandard(q, dyn);
  assert.equal(S.paperClearsCitationGate(CASES[1].mech, std), true,
    "mechanism paper failed gate under live lookup, fast read as fasting");
  const ctx = S.conceptGateContext([CASES[1].mech], q, dyn);
  assert.equal(S.paperIsCitable({ ...CASES[1].mech }, 1, ctx), true,
    "mechanism paper not citable under live lookup");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

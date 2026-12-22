/**
 * Retrieval gaps, afternoon Dec 22 2026, Lane B.
 *
 * Live after probes on 39fc472 (probes-after in the answer fix
 * workspace) plus fresh plain phrasings probed live the same
 * afternoon (probesB in the afternoon workspace):
 *   stomach growl: ai cited 2, the answer admits the papers do
 *     not directly explain the growl, and one cited paper is
 *     about bats at wind turbines. Belly rumbling phrasing:
 *     cited 1, acacia gum, answer admits it does not investigate
 *     why the stomach makes noises when hungry.
 *   moon look bigger: ai cited 1, a medieval explanation source.
 *     Moon seem huge phrasing: cited 1, structured query was
 *     moon AND (huge OR huges).
 *   houseplants clean air: extractive cited 4, synthesis draft
 *     arrived with no citations and the citation retry failed.
 *     The shelf held the on point indoor plant papers and the
 *     passes dropped five of them while a money plant disease
 *     dataset stayed. Plants in my bedroom phrasing: cited 3,
 *     none about plants cleaning air.
 *
 * Questions below are plain everyday wording. Papers use the
 * vocabulary papers use. Run with:
 * node tests/retrieval-gaps-dec22.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const STOMACH_QS = [
  "why does my stomach growl when I have not eaten",
  "why is my belly rumbling when I am hungry",
  "why does my stomach rumble before I eat",
];
const MOON_QS = [
  "why does the moon look bigger near the horizon",
  "why does the moon seem huge when it first comes up",
  "why does the moon look larger low in the sky",
];
const PLANT_QS = [
  "do houseplants clean the air in a room",
  "can plants in my bedroom clean the air",
  "do the plants in my living room make the air cleaner",
];

const stomachShelf = [
  {
    title: "Borborygmus and the migrating motor complex in the fasting stomach.",
    abstract: "Borborygmus was recorded during fasting. The sounds coincided with phase three of the migrating motor complex, when strong gastric contractions sweep gas and fluid through the stomach and intestine.",
    relevance: 72, topicalScore: 62,
  },
  {
    title: "Abdominal rumbling and hunger contractions in healthy adults.",
    abstract: "Abdominal rumbling increased as fasting continued. Hunger contractions of the stomach wall moved small volumes of gas and liquid, and the resulting sounds were loudest when the stomach was empty.",
    relevance: 68, topicalScore: 58,
  },
  {
    title: "Increasing evidence that bats actively forage at wind turbines.",
    abstract: "Bats were recorded foraging near turbines. Stomach contents showed insects had been eaten, and activity rose on warm nights with low wind.",
    relevance: 49, topicalScore: 40,
  },
];

const moonShelf = [
  {
    title: "The moon illusion and apparent size near the horizon.",
    abstract: "The apparent size of the Moon near the horizon is a size illusion. Perceived size grows while retinal size stays constant, which rules out atmospheric magnification as the cause.",
    relevance: 72, topicalScore: 64,
  },
  {
    title: "Perceived size of the moon at moonrise: a visual illusion study.",
    abstract: "Observers judged the perceived size of the moon at moonrise and at culmination. The visual illusion persisted when horizon cues were removed.",
    relevance: 68, topicalScore: 58,
  },
  {
    title: "Analysis of Field of View for a Moon-Based Earth Observation Multispectral Camera.",
    abstract: "We analyse the field of view of a multispectral camera in lunar orbit observing the Earth. A larger field of view covers more of the sky and improves revisit time.",
    relevance: 63, topicalScore: 50,
  },
];

// The houseplants shelf shape from the live funnel: the five
// on point papers the passes dropped, plus the disease dataset
// that stayed and shipped.
const plantShelf = [
  {
    title: "Using Houseplants to Clean Indoor Air",
    abstract: "Houseplants were tested for removal of airborne chemicals from indoor air. Plant and soil systems lowered volatile organic compound concentrations in sealed chambers, though rates were slow at room scale.",
    relevance: 70, topicalScore: 62,
  },
  {
    title: "The Effects of Indoor Plants Acting as Natural Biofilters on Indoor Air Quality, Human Health, and Indoor Environments",
    abstract: "Indoor plants acting as biofilters improved indoor air quality in occupied rooms. Air purification by plant and substrate systems reduced particulate and chemical pollutants.",
    relevance: 69, topicalScore: 60,
  },
  {
    title: "A Comprehensive Review of Phytoremediation Potential of Indoor Decorative Plants in Controlling Indoor Air Pollution",
    abstract: "This review covers phytoremediation by indoor decorative plants. Indoor air pollution removal depends on plant species, leaf area, and ventilation, and chamber results scale poorly to whole rooms.",
    relevance: 67, topicalScore: 58,
  },
  {
    title: "Evaluation of plant based indoor air purification in urban environments",
    abstract: "Plant based indoor air purification was measured in offices. Indoor plants lowered carbon dioxide and some volatile compounds compared with rooms without plants.",
    relevance: 65, topicalScore: 55,
  },
  {
    title: "Effectiveness Of Green Plants in Controlling Indoor Air Quality: A Controlled Comparative Study",
    abstract: "Green plants were compared with no plant controls for indoor air quality. Rooms with indoor plants showed lower pollutant levels over the study period.",
    relevance: 64, topicalScore: 54,
  },
  {
    title: "Money plant disease atlas: A comprehensive dataset for disease classification in ornamental horticulture.",
    abstract: "A labelled image dataset of money plant leaf diseases is presented for classification models in ornamental horticulture. Images cover healthy and diseased leaves under varied lighting.",
    relevance: 64, topicalScore: 52,
  },
  {
    title: "High-Efficiency Particulate Air Filters to Prevent Winter Respiratory Infections in Care Homes",
    abstract: "Particulate air filters were installed in bedrooms and shared rooms. Air filtration reduced airborne particles, and respiratory infection rates were compared between homes.",
    relevance: 66, topicalScore: 56,
  },
];

function citableTitles(q, shelf) {
  const passedShelf = S.programmaticValidationPasses(q, shelf.map((p) => ({ ...p })), null);
  const ctx = S.conceptGateContext(passedShelf, q, null);
  return {
    passed: passedShelf.map((p) => p.title),
    citable: passedShelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title),
  };
}

for (const q of STOMACH_QS) {
  await test(`stomach structured query carries the field word: ${q}`, () => {
    const sq = S.buildStructuredQuery(q, null).toLowerCase();
    assert.ok(sq.includes("borborygmus"), `no borborygmus in structured query: ${sq}`);
  });
  await test(`stomach plain terms carry the field word: ${q}`, () => {
    const terms = q.split(/\s+/).filter((t) => t.length > 2);
    const plain = S.keywordPlainTerms(terms, null, q).join(" ").toLowerCase();
    assert.ok(plain.includes("borborygmus"), `no borborygmus in plain terms: ${plain}`);
  });
  await test(`stomach papers citable, bat paper not: ${q}`, () => {
    const { citable } = citableTitles(q, stomachShelf);
    assert.ok(citable.length >= 2, `expected at least 2 citable, got ${JSON.stringify(citable)}`);
    assert.ok(!citable.some((t) => t.includes("bats")), `bat paper citable: ${JSON.stringify(citable)}`);
  });
}

for (const q of MOON_QS) {
  await test(`moon structured query carries the illusion words: ${q}`, () => {
    const sq = S.buildStructuredQuery(q, null).toLowerCase();
    assert.ok(sq.includes("moon illusion") || sq.includes("apparent size"),
      `no illusion vocabulary in structured query: ${sq}`);
    assert.ok(!sq.includes("huges"), `fallback plural in structured query: ${sq}`);
  });
  await test(`moon plain terms carry the illusion words: ${q}`, () => {
    const terms = q.split(/\s+/).filter((t) => t.length > 2);
    const plain = S.keywordPlainTerms(terms, null, q).join(" ").toLowerCase();
    assert.ok(plain.includes("moon illusion") || plain.includes("apparent size"),
      `no illusion vocabulary in plain terms: ${plain}`);
  });
  await test(`moon illusion papers citable, camera paper not: ${q}`, () => {
    const { citable } = citableTitles(q, moonShelf);
    assert.ok(citable.length >= 2, `expected at least 2 citable, got ${JSON.stringify(citable)}`);
    assert.ok(!citable.some((t) => t.includes("Camera")), `camera paper citable: ${JSON.stringify(citable)}`);
  });
}

for (const q of PLANT_QS) {
  await test(`plants structured query carries the field words: ${q}`, () => {
    const sq = S.buildStructuredQuery(q, null).toLowerCase();
    assert.ok(
      sq.includes("indoor plants") || sq.includes("air purification") || sq.includes("phytoremediation"),
      `no indoor plant vocabulary in structured query: ${sq}`);
  });
  await test(`plants plain terms carry the field words: ${q}`, () => {
    const terms = q.split(/\s+/).filter((t) => t.length > 2);
    const plain = S.keywordPlainTerms(terms, null, q).join(" ").toLowerCase();
    assert.ok(
      plain.includes("indoor plants") || plain.includes("air purification") || plain.includes("phytoremediation"),
      `no indoor plant vocabulary in plain terms: ${plain}`);
  });
  await test(`plant papers survive passes and gate, junk not citable: ${q}`, () => {
    const { passed, citable } = citableTitles(q, plantShelf);
    assert.ok(passed.some((t) => t.includes("Biofilters")),
      `biofilter paper died in passes, passed=${JSON.stringify(passed)}`);
    assert.ok(passed.some((t) => t.includes("Phytoremediation")),
      `phytoremediation review died in passes, passed=${JSON.stringify(passed)}`);
    assert.ok(citable.length >= 2, `expected at least 2 citable, got ${JSON.stringify(citable)}`);
    assert.ok(!citable.some((t) => t.includes("Money plant disease")),
      `disease dataset citable: ${JSON.stringify(citable)}`);
    assert.ok(!citable.some((t) => t.includes("Particulate Air Filters")),
      `filter paper citable: ${JSON.stringify(citable)}`);
  });
}

await test("control: a borborygmus paper does not clear a thunder question", () => {
  const std = S.citationGateStandard("why does thunder rumble after lightning", null);
  assert.equal(S.paperClearsCitationGate(stomachShelf[0], std), false);
});

await test("control: a photosynthesis paper still clears a plants question", () => {
  const q = "how do plants make food from sunlight";
  const paper = {
    title: "Photosynthesis in leaves: how plants convert sunlight to sugars.",
    abstract: "Plants use sunlight to drive photosynthesis in leaf chloroplasts, producing sugars that feed growth.",
    relevance: 70, topicalScore: 62,
  };
  const { citable } = citableTitles(q, [paper]);
  assert.ok(citable.length === 1, `photosynthesis paper not citable: ${JSON.stringify(citable)}`);
});

await test("citation retry rides the compact prompt, not the full evidence prompt", () => {
  assert.equal(typeof S.buildCitationRetryMessages, "function",
    "buildCitationRetryMessages is not exported");
  const compact = [
    { role: "system", content: "compact system" },
    { role: "user", content: "[1] Paper one\nAbstract: findings.\n\nQuestion: do houseplants clean the air" },
  ];
  const retry = S.buildCitationRetryMessages(compact);
  const joined = retry.map((m) => m.content).join("\n");
  assert.ok(joined.includes("[1] Paper one"), "compact evidence lost in retry");
  assert.ok(/cite/i.test(joined) && joined.includes("[1]"), "citation instruction missing");
  const compactChars = compact.reduce((n, m) => n + m.content.length, 0);
  const retryChars = retry.reduce((n, m) => n + m.content.length, 0);
  assert.ok(retryChars <= compactChars + 400,
    `retry prompt grew by ${retryChars - compactChars} chars over compact`);
  const src = readFileSync(join(root, "functions/api/search.js"), "utf8");
  assert.ok(src.includes("buildCitationRetryMessages(compactMessages"),
    "citation retry site does not use the compact builder");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

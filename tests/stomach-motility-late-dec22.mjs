/**
 * Lane B, late Dec 22 2026. Stomach motility.
 *
 * Evening probe: why does my stomach growl when I have not
 * eaten gathered 11, shelf 6, final list 1, cited 1, and the
 * one cited paper taught perception, hearing a recorded
 * rumble as a hunger cue, not production. Afternoon probes
 * cited 2, 3, 3 and still taught perception. The mechanism
 * shape was false for all three plain phrasings, so the
 * mechanism prompt, the foundational lane, and the mechanism
 * shelf order never fired, and the real motility literature
 * never reached the shelf: those papers write migrating
 * motor complex, gastrointestinal motility, fasting, and
 * contractions, and almost never write borborygmus.
 *
 * Questions below are plain everyday wording. Papers use the
 * vocabulary papers use, in real title and abstract shapes.
 * Run with: node tests/stomach-motility-late-dec22.mjs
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

const STOMACH_QS = [
  "why does my stomach growl when I have not eaten",
  "why is my belly rumbling when I am hungry",
  "why does my stomach rumble before I eat",
];

// Real shapes. The motility papers do not say borborygmus,
// stomach growl, or abdominal rumbling. That absence is the
// defect, so the fixtures keep it.
const shelf = [
  {
    title: "Mechanism of Interdigestive Migrating Motor Complex",
    abstract: "Migrating motor complex (MMC) is well characterized by the appearance of gastrointestinal contractions in the interdigestive state. The physiological importance of gastric MMC is a mechanical and chemical cleansing of the empty stomach in preparation for the next meal. Gastric motility in the fasted state is a cyclical phenomenon, and phase III consists of a short burst of regular high amplitude contractions.",
    relevance: 72, topicalScore: 62, year: 2012, citations: 150,
  },
  {
    title: "The migrating motor complex: control mechanisms and its role in health and disease",
    abstract: "The migrating motor complex (MMC) is a cyclic, recurring motility pattern that occurs in the stomach and small bowel during fasting; it is interrupted by feeding. Phase III is the most active, with a burst of contractions originating from the antrum or duodenum and migrating distally.",
    relevance: 74, topicalScore: 64, year: 2012, citations: 300,
  },
  {
    title: "Response of migrating motor complex to variation of fasting intraluminal content",
    abstract: "The characteristics of the phases of the migrating motor complex were studied in the antrum, duodenum, and jejunum after alteration of intraluminal gas and acaloric fluid in 17 healthy volunteers. Aspiration of gas and fluid from the upper gastrointestinal tract reduced motor activity. Fasting periodic motor activity is responsive to volume changes of intraluminal gas and acaloric liquid content, and intragastric gas increased contraction amplitude.",
    relevance: 68, topicalScore: 58, year: 1992, citations: 80,
  },
  {
    title: "Gut motility and its control",
    abstract: "The migrating motor complex is a specialized type of peristalsis that occurs in the fasted state. Rhythmic contractions of gastrointestinal smooth muscle sweep undigested material, gas, and residual secretions towards the colon.",
    relevance: 66, topicalScore: 56, year: 2021, citations: 50,
  },
  {
    title: "Bodily illusion and interoceptive hunger cues",
    abstract: "Participants heard a recorded stomach rumbling sound and rated food pictures as more desirable. Hearing the sound heightened hunger ratings compared with control sounds.",
    relevance: 65, topicalScore: 55, year: 2023, citations: 20,
  },
  {
    title: "Increasing evidence that bats actively forage at wind turbines",
    abstract: "Bats were recorded foraging near turbines. Stomach contents showed insects had been eaten, and activity rose on warm nights with low wind.",
    relevance: 49, topicalScore: 40, year: 2022, citations: 30,
  },
];

function citableTitles(q, papers, dynLookup = null) {
  const passedShelf = S.programmaticValidationPasses(q, papers.map((p) => ({ ...p })), dynLookup);
  const ctx = S.conceptGateContext(passedShelf, q, dynLookup);
  return {
    passed: passedShelf.map((p) => p.title),
    citable: passedShelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title),
  };
}

for (const q of STOMACH_QS) {
  await test(`mechanism shape fires: ${q}`, () => {
    assert.equal(S.isMechanismShapeQuery(q), true);
    assert.equal(S.citationGateStandard(q, null).mechanismShape, true);
    const prompt = S.buildCompactSystemPrompt({
      id: "You are Cerebrum. ", mechanismShape: S.isMechanismShapeQuery(q), structure: "STRUCTURE",
    });
    assert.ok(prompt.includes("MECHANISM QUESTION"), "mechanism prompt block missing");
  });

  await test(`structured query carries motility field words, no eaten rung: ${q}`, () => {
    const sq = S.buildStructuredQuery(q, null).toLowerCase();
    assert.ok(sq.includes("borborygmus"), `no borborygmus: ${sq}`);
    assert.ok(sq.includes("migrating motor complex"), `no migrating motor complex: ${sq}`);
    assert.ok(sq.includes("gastrointestinal motility"), `no gastrointestinal motility: ${sq}`);
    assert.ok(!/ and (eat|eaten)$/.test(sq), `fasting state ANDed as its opposite: ${sq}`);
  });

  await test(`plain and focused queries carry the motility bridge: ${q}`, () => {
    const terms = q.split(/\s+/).filter((t) => t.length > 2);
    const plain = S.keywordPlainTerms(terms, null, q).join(" ").toLowerCase();
    assert.ok(plain.includes("borborygmus"), `no borborygmus in plain: ${plain}`);
    assert.ok(plain.includes("migrating motor complex"), `no migrating motor complex in plain: ${plain}`);
    const focused = (S.focusedPhraseBridgeQuery(q, null) || "").toLowerCase();
    assert.ok(focused.includes("borborygmus"), `no borborygmus in focused: ${focused}`);
    assert.ok(focused.includes("migrating motor complex"), `no migrating motor complex in focused: ${focused}`);
    assert.ok(!/\b(eat|eaten)\b/.test(focused), `focused query carries the fasting opposite: ${focused}`);
    const bridge = S.phraseConceptBridgeTerms(q, null, []);
    assert.ok(bridge.includes("borborygmus") && bridge.includes("migrating motor complex"),
      `bridge terms wrong: ${JSON.stringify(bridge)}`);
  });

  await test(`founding form is the motility system name: ${q}`, () => {
    assert.equal(S.foundationalFormQuery(q, null), "migrating motor complex");
  });

  await test(`motility papers citable, perception and bat papers not: ${q}`, () => {
    const { citable } = citableTitles(q, shelf);
    const motility = citable.filter((t) =>
      /migrating motor complex|gut motility/i.test(t));
    assert.ok(motility.length >= 3,
      `expected at least 3 citable motility papers, got ${JSON.stringify(citable)}`);
    assert.ok(!citable.some((t) => t.includes("Bodily illusion")),
      `perception paper citable for production: ${JSON.stringify(citable)}`);
    assert.ok(!citable.some((t) => t.includes("bats")),
      `bat paper citable: ${JSON.stringify(citable)}`);
  });
}

await test("a model expansion group cannot push the motility bridge out", () => {
  const q = STOMACH_QS[0];
  const dyn = new Map([
    ["stomach growl", new Set(["stomach growl", "hunger cue", "interoception", "recorded sound"])],
  ]);
  const sq = S.buildStructuredQuery(q, dyn).toLowerCase();
  assert.ok(sq.includes("migrating motor complex"), `model group crowded out motility: ${sq}`);
  assert.ok(sq.includes("borborygmus"), `model group crowded out borborygmus: ${sq}`);
  const { citable } = citableTitles(q, shelf, dyn);
  assert.ok(citable.some((t) => /migrating motor complex/i.test(t)),
    `no motility paper citable under a model group: ${JSON.stringify(citable)}`);
  assert.ok(!citable.some((t) => t.includes("bats")), "bat paper citable under a model group");
});

await test("motility papers carry a mechanism tier and lead the mechanism shelf", () => {
  assert.ok(S.paperMechanismTier(shelf[3]) > 0, "gut motility paper has no mechanism tier");
  assert.ok(S.paperMechanismTier(shelf[2]) > 0, "fasting motor complex paper has no mechanism tier");
  const ordered = S.orderShelfForMechanism(
    [shelf[3], shelf[2], shelf[0], shelf[1]], [shelf[3], shelf[2], shelf[0], shelf[1]]);
  assert.ok(/migrating motor complex/i.test(ordered[0].title),
    `mechanism shelf does not lead with a motor complex paper: ${ordered.map((p) => p.title)}`);
  assert.ok(/migrating motor complex/i.test(ordered[1].title),
    `second shelf paper is not a motor complex paper: ${ordered.map((p) => p.title)}`);
});

await test("control: perception questions stay perception", () => {
  assert.equal(S.isMechanismShapeQuery("why does hearing a stomach rumble make me feel hungry"), false);
  assert.equal(S.isMechanismShapeQuery("does hearing stomach sounds make people hungrier"), false);
  const q = "does hearing stomach sounds make people hungrier";
  const { citable } = citableTitles(q, [shelf[4]]);
  assert.ok(citable.length === 1, `perception paper not citable on its own question: ${JSON.stringify(citable)}`);
});

await test("control: thunder stays weather", () => {
  const q = "why does thunder rumble after lightning";
  assert.equal(S.isMechanismShapeQuery(q), false);
  const sq = S.buildStructuredQuery(q, null).toLowerCase();
  assert.ok(!sq.includes("borborygmus") && !sq.includes("migrating motor complex"),
    `thunder structured query carries stomach words: ${sq}`);
  const std = S.citationGateStandard(q, null);
  assert.equal(S.paperClearsCitationGate(shelf[0], std), false);
  assert.equal(S.paperClearsCitationGate(shelf[1], std), false);
});

await test("control: photosynthesis holds", () => {
  const q = "how do plants make food from sunlight";
  assert.equal(S.isMechanismShapeQuery(q), false);
  const paper = {
    title: "Photosynthesis in leaves: how plants convert sunlight to sugars.",
    abstract: "Plants use sunlight to drive photosynthesis in leaf chloroplasts, producing sugars that feed growth.",
    relevance: 70, topicalScore: 62,
  };
  const { citable } = citableTitles(q, [paper]);
  assert.ok(citable.length === 1, `photosynthesis paper not citable: ${JSON.stringify(citable)}`);
});

await test("control: moon holds", () => {
  const q = "why does the moon look bigger near the horizon";
  assert.equal(S.isMechanismShapeQuery(q), false);
  const sq = S.buildStructuredQuery(q, null).toLowerCase();
  assert.ok(sq.includes("moon illusion"), `moon structured query lost the illusion words: ${sq}`);
  const papers = [
    {
      title: "The moon illusion and apparent size near the horizon.",
      abstract: "The apparent size of the Moon near the horizon is a size illusion. Perceived size grows while retinal size stays constant.",
      relevance: 72, topicalScore: 64,
    },
    {
      title: "Analysis of Field of View for a Moon-Based Earth Observation Multispectral Camera.",
      abstract: "We analyse the field of view of a multispectral camera in lunar orbit observing the Earth. A larger field of view covers more of the sky.",
      relevance: 63, topicalScore: 50,
    },
  ];
  const { citable } = citableTitles(q, papers);
  assert.ok(citable.some((t) => t.includes("moon illusion")), `illusion paper not citable: ${JSON.stringify(citable)}`);
  assert.ok(!citable.some((t) => t.includes("Camera")), `camera paper citable: ${JSON.stringify(citable)}`);
});

await test("control: houseplants hold", () => {
  const q = "do houseplants clean the air in a room";
  assert.equal(S.isMechanismShapeQuery(q), false);
  const sq = S.buildStructuredQuery(q, null).toLowerCase();
  assert.ok(sq.includes("indoor plants") || sq.includes("air purification"),
    `houseplant structured query lost the field words: ${sq}`);
  const papers = [
    {
      title: "The Effects of Indoor Plants Acting as Natural Biofilters on Indoor Air Quality",
      abstract: "Indoor plants acting as biofilters improved indoor air quality in occupied rooms. Air purification by plant and substrate systems reduced pollutants.",
      relevance: 69, topicalScore: 60,
    },
    {
      title: "Money plant disease atlas: A comprehensive dataset for disease classification in ornamental horticulture.",
      abstract: "A labelled image dataset of money plant leaf diseases is presented for classification models in ornamental horticulture.",
      relevance: 64, topicalScore: 52,
    },
  ];
  const { citable } = citableTitles(q, papers);
  assert.ok(citable.some((t) => t.includes("Biofilters")), `biofilter paper not citable: ${JSON.stringify(citable)}`);
  assert.ok(!citable.some((t) => t.includes("Money plant disease")), `disease dataset citable: ${JSON.stringify(citable)}`);
});

await test("control: fever mechanism and measurement shape hold", () => {
  assert.equal(S.isMechanismShapeQuery("why do we get a fever when we are sick"), true);
  assert.equal(S.isMechanismShapeQuery("how is manganese peroxidase activity measured"), false);
  assert.equal(S.isMechanismShapeQuery("why is sperm motility low"), false);
  const sq = S.buildStructuredQuery("why is sperm motility low", null).toLowerCase();
  assert.ok(!sq.includes("borborygmus"), `sperm motility structured query carries stomach words: ${sq}`);
  assert.equal(S.isMechanismShapeQuery("why is my belly bigger after eating"), false);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

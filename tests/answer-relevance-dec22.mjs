/**
 * Off question single source answers, gate trace (2026-12-22, Lane 5).
 *
 * Live probes on 1a7c361, raw payloads probes-before/probe3.json
 * and probe5.json in the lane workspace:
 *   goosebumps: shelf 21, programmatic passes 7, citation gate 1.
 *     The one citable paper was aesthetic chills from multimedia,
 *     and the answer admitted it did not investigate the mechanism.
 *     The shelf top was piloerection reviews. Gate trace: judged
 *     concepts were goosebumps (group: goosebumps, goosebump only)
 *     and cold (the illness group), so piloerection papers engaged
 *     zero or one concept and died, while a paper saying cold
 *     chills plus goosebumps cleared.
 *   moon: shelf 18, programmatic passes 1, citation gate 1.
 *     The one paper was a Moon based camera field of view paper,
 *     and the answer admitted it did not address the question.
 *     Gate trace: judged concepts were moon and sky. The aspect
 *     the question turns on, look bigger, was in no judged
 *     concept, so moon plus sky cleared with no aspect at all.
 *
 * Papers below use the probe titles and abstracts written the
 * way papers write, against questions worded the way a person
 * asks. Run with: node tests/answer-relevance-dec22.mjs
 */
import { strict as assert } from "node:assert";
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

const GOOSE_Q = "why do we get goosebumps when we are cold or scared";
const MOON_Q = "why does the moon look bigger when it is low in the sky";

// Probe 3 shelf shapes. Abstracts carry the vocabulary those
// papers use, piloerection and emotional arousal, not the
// asker's goosebumps and scared.
const gooseShelf = [
  {
    title: "The physiological study of emotional piloerection: A systematic review and guide for future research.",
    abstract: "Emotional piloerection is a sympathetic response in which arrector pili muscles contract. We review cold exposure and emotional arousal as triggers and the autonomic pathways that produce the response.",
    relevance: 72, topicalScore: 60,
  },
  {
    title: "Physiological correlates and emotional specificity of human piloerection.",
    abstract: "Piloerection was recorded during fear and awe inductions. The response tracked sympathetic arousal and was specific to emotional states rather than temperature alone.",
    relevance: 68, topicalScore: 55,
  },
  {
    title: "Tears Falling on Goosebumps: Co-occurrence of Emotional Lacrimation and Emotional Piloerection Indicates a Psychophysiological Climax in Emotional Arousal.",
    abstract: "Emotional piloerection co occurred with lacrimation at peaks of emotional arousal, consistent with a psychophysiological climax response.",
    relevance: 51, topicalScore: 40,
  },
  {
    title: "Distinct varieties of aesthetic chills in response to multimedia.",
    abstract: "Participants reported warm chills, cold chills and moving chills while watching multimedia. Cold chills came with feelings of cold and sadness. Goosebumps were not measured.",
    relevance: 66, topicalScore: 58,
  },
];

// Probe 5 shapes: the camera paper that cleared, moon only
// shelf papers, and the illusion literature the shelf never held.
const moonShelf = [
  {
    title: "Analysis of Field of View for a Moon-Based Earth Observation Multispectral Camera.",
    abstract: "We analyse the field of view of a multispectral camera in lunar orbit observing the Earth. A larger field of view covers more of the sky and improves revisit time for Earth observation.",
    relevance: 63, topicalScore: 50,
  },
  {
    title: "Low retention of impact material by the Moon.",
    abstract: "Impact melt retention on the lunar surface is modelled for low velocity collisions.",
    relevance: 55, topicalScore: 35,
  },
  {
    title: "The moon illusion and apparent size near the horizon.",
    abstract: "The apparent size of the Moon near the horizon is a size illusion. Perceived size grows while retinal size stays constant, which rules out atmospheric magnification as the cause.",
    relevance: 70, topicalScore: 62,
  },
  {
    title: "Perceived size of the moon at moonrise: a visual illusion study.",
    abstract: "Observers judged the perceived size of the moon at moonrise and at culmination. The visual illusion persisted when horizon cues were removed.",
    relevance: 67, topicalScore: 58,
  },
];

// The handler hands the gate the live model expansion lookup;
// gateDynLookup then recomputes the deterministic standard.
// Probe expansion groups, verbatim from the raw payloads.
const DYN = {
  [GOOSE_Q]: S.buildDynLookup([
    { term: "physiological mechanism", alternates: ["underlying mechanism", "biological pathway"], _liveModel: true },
    { term: "piloerection", alternates: ["gooseflesh", "goosebumps"], _liveModel: true },
    { term: "cold", alternates: ["low temperature", "cold exposure"], _liveModel: true },
    { term: "emotional stress", alternates: ["psychological stress", "emotional arousal"], _liveModel: true },
  ]),
  [MOON_Q]: S.buildDynLookup([
    { term: "moon", alternates: ["luna", "satellite"], _liveModel: true },
    { term: "bigger", alternates: ["larger", "greater in size"], _liveModel: true },
    { term: "low", alternates: ["low in the sky", "near the horizon"], _liveModel: true },
    { term: "sky", alternates: ["atmosphere", "heavens"], _liveModel: true },
  ]),
};

function citableTitles(q, shelf) {
  const passedShelf = S.programmaticValidationPasses(q, shelf.map((p) => ({ ...p })), DYN[q]);
  const ctx = S.conceptGateContext(passedShelf, q, DYN[q]);
  return {
    passed: passedShelf.map((p) => p.title),
    citable: passedShelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title),
  };
}

await test("goosebumps judged concepts carry the piloerection bridge and the scared trigger", () => {
  const std = S.citationGateStandard(GOOSE_Q, DYN[GOOSE_Q]);
  const terms = std.centralConcepts.map((c) => c.term);
  assert.ok(terms.includes("scared"), `scared missing from judged concepts ${JSON.stringify(terms)}`);
  const subject = std.centralConcepts.find((c) => c.subject);
  assert.ok(subject && subject.group && subject.group.has("piloerection"),
    `subject group lacks piloerection: ${subject && subject.group ? [...subject.group].join(",") : "none"}`);
});

await test("goosebumps piloerection papers survive the passes and clear the gate, more than one citable", () => {
  const { passed, citable } = citableTitles(GOOSE_Q, gooseShelf);
  assert.ok(passed.some((t) => t.includes("physiological study of emotional piloerection")),
    `systematic review died in passes, passed=${JSON.stringify(passed)}`);
  const onTopic = citable.filter((t) => !t.includes("aesthetic chills"));
  assert.ok(onTopic.length >= 2, `expected at least 2 on topic citable, citable=${JSON.stringify(citable)}`);
});

await test("moon judged concepts carry the look bigger aspect", () => {
  const std = S.citationGateStandard(MOON_Q, DYN[MOON_Q]);
  const terms = std.centralConcepts.map((c) => c.term);
  assert.ok(terms.some((t) => t.includes("bigger")), `aspect missing from judged concepts ${JSON.stringify(terms)}`);
});

await test("moon camera paper does not clear on moon plus sky with no aspect", () => {
  const std = S.citationGateStandard(MOON_Q, DYN[MOON_Q]);
  assert.equal(S.paperClearsCitationGate(moonShelf[0], std), false,
    "camera paper cleared the citation gate");
  const { citable } = citableTitles(MOON_Q, moonShelf);
  assert.ok(!citable.some((t) => t.includes("Multispectral Camera")),
    `camera paper citable: ${JSON.stringify(citable)}`);
});

await test("moon illusion papers clear the gate, more than one citable", () => {
  const { passed, citable } = citableTitles(MOON_Q, moonShelf);
  assert.ok(citable.some((t) => t.includes("moon illusion")), `illusion paper not citable, passed=${JSON.stringify(passed)} citable=${JSON.stringify(citable)}`);
  assert.ok(citable.length >= 2, `expected at least 2 citable, citable=${JSON.stringify(citable)}`);
});

await test("a moon only paper still does not clear", () => {
  const std = S.citationGateStandard(MOON_Q, DYN[MOON_Q]);
  assert.equal(S.paperClearsCitationGate(moonShelf[1], std), false);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

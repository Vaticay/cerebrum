/**
 * Moon seem huge, late Dec 22 2026, Lane A.
 *
 * Evening probes after the focused bridge ship: look bigger
 * cited 4, look larger cited 5, seem huge mode none cited 0.
 * The seem huge record is the instrument: structured query
 * was the single word moon, expansion central was moon alone,
 * executed queries were rung moon and raw moon, shelf was ten
 * Moon geology and management papers, gated out 10, final 0.
 * That record reproduces byte for byte from the minimum
 * results guarantee bare terms candidate, the first four raw
 * tokens why does the moon, whose surface is moon alone. The
 * houseplant probe record reproduces the same way and only
 * survived because its first four tokens happened to be the
 * topic. The focused bridge also never reached the plain
 * engines on any of these shapes: the fanout withheld it
 * whenever a derived topic override existed, and analyzing
 * the surface form yields constraint phrases on all three
 * moon phrasings, so the evening string was dead wiring.
 *
 * These pins run in the live surface form. Run with:
 * node tests/moon-seem-huge-late-dec22.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");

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

const MOON = [
  "why does the moon look bigger near the horizon",
  "why does the moon seem huge when it first comes up",
  "why does the moon look larger low in the sky",
];

for (const q of MOON) {
  await test(`minimum results candidate keeps the question: ${q}`, () => {
    assert.equal(typeof S.minimumResultsCandidates, "function",
      "minimumResultsCandidates is not exported");
    const cands = S.minimumResultsCandidates(q);
    const bare = cands.find((c) => c.name === "bare_terms");
    assert.ok(bare, `no bare_terms candidate: ${JSON.stringify(cands)}`);
    const surface = S.canonicalQueryForms(bare.q).surface;
    assert.notEqual(surface, "moon", `candidate collapsed to moon: ${bare.q}`);
    const central = S.expansionCentralConcepts(surface).map((c) => c.term);
    assert.ok(central.some((t) => t.includes(" ")),
      `candidate central lost the phrase concept: ${JSON.stringify(central)}`);
    const focused = S.focusedPhraseBridgeQuery(surface, null);
    assert.ok(focused && focused.includes("moon illusion"),
      `candidate surface grows no focused bridge: ${surface} -> ${focused}`);
    const structured = S.buildStructuredQuery(surface, null).toLowerCase();
    assert.ok(structured.includes("moon illusion"),
      `candidate structured query lost the field name: ${structured}`);
  });

  await test(`focused bridge reaches the fanout despite a derived topic override: ${q}`, () => {
    assert.equal(typeof S.focusedBridgeForFanout, "function",
      "focusedBridgeForFanout is not exported");
    const surface = S.canonicalQueryForms(q).surface;
    const analysis = S.analyzeQuery(surface);
    assert.ok(analysis.constraints.length > 0,
      "fixture no longer carries a derived topic override");
    const focused = S.focusedBridgeForFanout({
      surfaceQuery: surface,
      dynLookup: null,
      useBoolean: true,
      orgQuoted: "",
      topicOverride: analysis.constraints.map((c) => c.phrase),
      constraintSlots: null,
    });
    assert.ok(focused && focused.includes("moon illusion"),
      `focused bridge withheld on the live shape: ${focused}`);
  });
}

await test("focused bridge still stands down for organism, stated constraints, and loosening rungs", () => {
  const surface = S.canonicalQueryForms(MOON[1]).surface;
  const base = {
    surfaceQuery: surface, dynLookup: null, useBoolean: true,
    orgQuoted: "", topicOverride: ["moon huge"], constraintSlots: null,
  };
  assert.equal(S.focusedBridgeForFanout({ ...base, orgQuoted: '"Hermetia illucens"' }), null);
  assert.equal(S.focusedBridgeForFanout({ ...base, constraintSlots: { quantity: ["12 hours"] } }), null);
  assert.equal(S.focusedBridgeForFanout({ ...base, useBoolean: false }), null);
});

await test("PubMed keeps the focused string instead of the override composer", () => {
  assert.ok(src.includes("if (topicOverride && !focusedBridge)"),
    "PubMed override branch can still replace the focused string");
});

const moonShelf = [
  {
    title: "Explaining the moon illusion",
    abstract: "An old explanation of the moon illusion holds that various cues place the horizon moon at an effectively greater distance than the elevated moon. Although both moons have the same angular size, the horizon moon must be perceived as larger.",
    relevance: 72, topicalScore: 64,
  },
  {
    title: "Psychophysical study of the moon illusion in paintings and landscape photos",
    abstract: "The moon illusion is a visual deception when people perceive the angular diameter of the Moon near the horizon larger than that of the one higher in the sky. The disc of the full Moon near the horizon appears larger than when it rises higher.",
    relevance: 68, topicalScore: 58,
  },
  {
    title: "Analysis of Field of View for a Moon-Based Earth Observation Multispectral Camera.",
    abstract: "We analyse the field of view of a multispectral camera in lunar orbit observing the Earth. A larger field of view covers more of the sky and improves revisit time.",
    relevance: 63, topicalScore: 50,
  },
  {
    title: "The Crust of the Moon as Seen by GRAIL",
    abstract: "Gravity measurements constrain the thickness and density of the lunar crust and the structure of impact basins on the Moon.",
    relevance: 60, topicalScore: 45,
  },
];

await test("real moon illusion papers citable, camera and crust papers not, seem huge phrasing", () => {
  const q = MOON[1];
  const passedShelf = S.programmaticValidationPasses(q, moonShelf.map((p) => ({ ...p })), null);
  const ctx = S.conceptGateContext(passedShelf, q, null);
  const citable = passedShelf
    .filter((p, i) => S.paperIsCitable(p, i + 1, ctx))
    .map((p) => p.title);
  assert.ok(citable.length >= 2, `expected at least 2 citable, got ${JSON.stringify(citable)}`);
  assert.ok(!citable.some((t) => t.includes("Camera") || t.includes("Crust")),
    `junk citable: ${JSON.stringify(citable)}`);
});

await test("control: houseplant candidate keeps clean the air and bridges", () => {
  const cands = S.minimumResultsCandidates("do houseplants clean the air in a room");
  const bare = cands.find((c) => c.name === "bare_terms");
  const surface = S.canonicalQueryForms(bare.q).surface;
  assert.ok(surface.includes("clean the air"), `candidate lost the phrase: ${bare.q}`);
  const focused = S.focusedPhraseBridgeQuery(surface, null);
  assert.ok(focused && focused.includes("phytoremediation") && focused.includes("houseplants"),
    `focused plant query wrong: ${focused}`);
});

await test("control: stomach candidate keeps stomach growl and bridges", () => {
  const cands = S.minimumResultsCandidates("why does my stomach growl when I have not eaten");
  const bare = cands.find((c) => c.name === "bare_terms");
  const surface = S.canonicalQueryForms(bare.q).surface;
  assert.ok(surface.includes("stomach growl"), `candidate lost the phrase: ${bare.q}`);
  assert.ok(surface.includes("eaten"), `candidate dropped the state word: ${bare.q}`);
  const focused = S.focusedPhraseBridgeQuery(surface, null);
  assert.ok(focused && focused.includes("borborygmus"),
    `focused stomach query wrong: ${focused}`);
});

await test("control: thunder candidate grows no stomach bridge", () => {
  const cands = S.minimumResultsCandidates("why does thunder rumble after lightning");
  const bare = cands.find((c) => c.name === "bare_terms");
  const surface = S.canonicalQueryForms(bare.q).surface;
  assert.equal(S.focusedPhraseBridgeQuery(surface, null), null);
  assert.ok(!JSON.stringify(cands).includes("borborygmus"),
    `thunder candidate bridged to stomach: ${JSON.stringify(cands)}`);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

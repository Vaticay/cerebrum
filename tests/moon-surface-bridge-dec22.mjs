/**
 * Moon surface bridge, evening Dec 22 2026, Lane A.
 *
 * Live probes after the afternoon ship (probes-after, probes
 * 4 to 6): all three plain moon phrasings served mode none,
 * cited 0. The afternoon pins passed because they fed the
 * raw question to the structured builder and the plain term
 * builder. The live pipeline never sends that form: retrieval
 * runs on the surface form, and the surface cleaner strips
 * stopwords, look among them. So look bigger and look larger
 * stopped existing before any bridge scan ran, the structured
 * query shipped model groups only, and the plain bridge came
 * back empty. The seem huge phrasing kept its phrase, but its
 * bridge rode the tail of a fourteen word plain salad built
 * from model alternates, satellite and luna among them, and
 * the plain engines answered nothing while the biomedical
 * pair filled the shelf with visual illusion papers that
 * never mention the moon.
 *
 * These pins run in the live form: surface first, then the
 * builders, with the model groups the live probes recorded.
 * Run with: node tests/moon-surface-bridge-dec22.mjs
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

// Model groups exactly as the live probes recorded them.
const MOON_CASES = [
  {
    q: "why does the moon look bigger near the horizon",
    phrase: "look bigger",
    groups: [
      { term: "moon", alternates: ["lunar disk", "lunar body", "satellite", "luna", "apparent angular diameter", "photographic camera"] },
      { term: "bigger", alternates: ["larger", "enlarged", "greater in apparent size", "more expansive", "apparent size ratio"] },
      { term: "near horizon", alternates: ["at the horizon", "horizonward", "horizon-proximal", "horizon-adjacent", "comparative size perception study"] },
    ],
  },
  {
    q: "why does the moon seem huge when it first comes up",
    phrase: "seem huge",
    groups: [
      { term: "moon", alternates: ["luna", "satellite", "lunar body", "apparent angular diameter", "visual size perception", "telescopic observation"] },
      { term: "seem", alternates: ["appear", "look", "appear to be"] },
      { term: "huge", alternates: ["large", "enormous", "massive"] },
    ],
  },
  {
    q: "why does the moon look larger low in the sky",
    phrase: "look larger",
    groups: [
      { term: "moon", alternates: ["luna", "satellite", "lunar body", "celestial body"] },
      { term: "larger", alternates: ["greater", "bigger", "more massive", "enlarged"] },
      { term: "low", alternates: ["low-lying", "low-altitude", "low-elevation", "low-position"] },
      { term: "sky", alternates: ["atmosphere", "heavens", "celestial dome", "skyward expanse"] },
    ],
  },
];

// Real paper shapes: the PNAS and Royal Society moon illusion
// papers, plus the Moon camera paper from the live funnel.
const moonShelf = [
  {
    title: "Explaining the moon illusion",
    abstract: "An old explanation of the moon illusion holds that various cues place the horizon moon at an effectively greater distance than the elevated moon. Although both moons have the same angular size, the horizon moon must be perceived as larger. We conclude that the horizon moon is perceived as larger because the perceptual system treats it as though it is much farther away.",
    relevance: 72, topicalScore: 64,
  },
  {
    title: "Psychophysical study of the moon illusion in paintings and landscape photos",
    abstract: "The moon illusion is a visual deception when people perceive the angular diameter of the Moon near the horizon larger than that of the one higher in the sky. The disc of the full Moon near the horizon appears larger than when it rises higher within a few hours.",
    relevance: 68, topicalScore: 58,
  },
  {
    title: "Analysis of Field of View for a Moon-Based Earth Observation Multispectral Camera.",
    abstract: "We analyse the field of view of a multispectral camera in lunar orbit observing the Earth. A larger field of view covers more of the sky and improves revisit time.",
    relevance: 63, topicalScore: 50,
  },
];

function citableTitles(q, shelf) {
  const passedShelf = S.programmaticValidationPasses(q, shelf.map((p) => ({ ...p })), null);
  const ctx = S.conceptGateContext(passedShelf, q, null);
  return passedShelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title);
}

for (const c of MOON_CASES) {
  await test(`surface keeps the phrase the bridge keys on: ${c.q}`, () => {
    const surface = S.canonicalQueryForms(c.q).surface;
    assert.ok(surface.includes(c.phrase),
      `surface lost "${c.phrase}": ${surface}`);
  });
  await test(`live form structured query carries the illusion words: ${c.q}`, () => {
    const surface = S.canonicalQueryForms(c.q).surface;
    const dyn = S.buildDynLookup(c.groups);
    const sq = S.buildStructuredQuery(surface, dyn).toLowerCase();
    assert.ok(sq.includes("moon illusion"),
      `no illusion vocabulary in live form structured query: ${sq}`);
  });
  await test(`live form plain bridge reaches the field words: ${c.q}`, () => {
    const surface = S.canonicalQueryForms(c.q).surface;
    const dyn = S.buildDynLookup(c.groups);
    const bridge = S.phraseConceptBridgeTerms(surface, dyn, []);
    assert.ok(bridge.some((b) => b.includes("moon illusion") || b.includes("apparent size")),
      `plain bridge empty or off field: ${JSON.stringify(bridge)}`);
  });
  await test(`focused bridge query is short and clean: ${c.q}`, () => {
    assert.equal(typeof S.focusedPhraseBridgeQuery, "function",
      "focusedPhraseBridgeQuery is not exported");
    const surface = S.canonicalQueryForms(c.q).surface;
    const dyn = S.buildDynLookup(c.groups);
    const focused = S.focusedPhraseBridgeQuery(surface, dyn);
    assert.ok(focused && focused.includes("moon illusion"),
      `focused query lacks the field name: ${focused}`);
    assert.ok(focused.split(/\s+/).length <= 8,
      `focused query is a salad again: ${focused}`);
    assert.ok(!/satellite|luna|telescopic|camera/.test(focused),
      `model alternate pollution in focused query: ${focused}`);
  });
  await test(`real moon illusion papers citable, camera paper not: ${c.q}`, () => {
    const citable = citableTitles(c.q, moonShelf);
    assert.ok(citable.length >= 2, `expected at least 2 citable, got ${JSON.stringify(citable)}`);
    assert.ok(!citable.some((t) => t.includes("Camera")), `camera paper citable: ${JSON.stringify(citable)}`);
  });
}

await test("control: houseplant surface keeps clean the air and bridges", () => {
  const q = "do houseplants clean the air in a room";
  const surface = S.canonicalQueryForms(q).surface;
  assert.ok(surface.includes("clean the air"), `surface lost the phrase: ${surface}`);
  const bridge = S.phraseConceptBridgeTerms(surface, null, []);
  assert.ok(bridge.includes("phytoremediation"), `no field word: ${JSON.stringify(bridge)}`);
  const focused = S.focusedPhraseBridgeQuery(surface, null);
  assert.ok(focused && focused.includes("phytoremediation") && focused.includes("houseplants"),
    `focused plant query wrong: ${focused}`);
});

await test("control: stomach surface and bridge stand", () => {
  const q = "why does my stomach growl when I have not eaten";
  const surface = S.canonicalQueryForms(q).surface;
  const bridge = S.phraseConceptBridgeTerms(surface, null, []);
  assert.ok(bridge.includes("borborygmus"), `no field word: ${JSON.stringify(bridge)}`);
  const focused = S.focusedPhraseBridgeQuery(surface, null);
  assert.ok(focused && focused.includes("borborygmus") && focused.includes("stomach"),
    `focused stomach query wrong: ${focused}`);
});

await test("control: a question with no phrase concept keeps its surface", () => {
  assert.equal(
    S.canonicalQueryForms("why do flies keep raising their legs").surface,
    "flies raising legs");
  assert.equal(S.focusedPhraseBridgeQuery("flies raising legs", null), null);
});

await test("control: look as a plain verb grows no bridge", () => {
  const q = "what does a healthy liver look like under a microscope";
  const surface = S.canonicalQueryForms(q).surface;
  assert.ok(!surface.split(/\s+/).includes("look"),
    `bare look survived the surface cleaner: ${surface}`);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

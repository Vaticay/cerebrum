/**
 * Moon illusion lane, night Dec 22 2026, Lane A.
 *
 * Live on e0b9636, why does the moon seem huge when it first
 * comes up served mode none cited 0 a third wave running,
 * while look bigger cited 4 and look larger cited 5. The
 * payload record: gathered 76, shelf 25, gated out 10, final
 * 0, databases answered 6 of 14, synthesis skipped for no
 * citable evidence, and no moon illusion paper anywhere in
 * the shelf titles. The shelf is huge datasets, huge blades
 * of ice on Europa, a huge ocean under a moon, satellite and
 * luna collisions, and visual size perception papers that
 * never name the moon.
 *
 * The wall is the focused string itself. The two working
 * phrasings send moon illusion apparent size plus horizon
 * or sky. The seem huge phrasing sent look bigger moon
 * illusion huge: the bridge picker took the head phrase
 * look bigger, a degree variant, ahead of apparent size,
 * and the trailing central term added huge. Probed in the
 * exact engine forms, that string returns no illusion paper
 * in Crossref top ten and zero PubMed ids, so PubMed fell
 * back to the structured boolean and Europe PMC read the
 * same boolean, whose model alternates visual size
 * perception, luna, and satellite filled the shelf. The
 * corrected string moon illusion apparent size returns
 * illusion papers with abstracts from Crossref and 13
 * PubMed ids. Degree words grade any property; they are
 * the asker variant, never the field name, and they poison
 * every plain engine that ranks them literally.
 *
 * The fallback leg is the foundational lane, the stomach
 * pattern: this shape opens the lane, its boolean legs
 * carry the quoted field name on Europe PMC in citation
 * order and on PubMed, OpenAlex reads the plain lane
 * string in citation order, and the founding form is the
 * quoted field name. Probed live, Europe PMC citation
 * order on the quoted phrase returns The Moon Illusion II
 * and Explaining the moon illusion with abstracts, where
 * the unquoted plain string returns highly cited papers
 * that merely mention the words. The concept round must
 * not take the cascade yield ahead of this lane either:
 * on the live draw its six model alternate queries, luna
 * huge seem and kin, spent the budget on collisions and
 * every later net trimmed.
 *
 * These pins run in the live surface form. Run with:
 * node tests/moon-illusion-lane-night-dec22.mjs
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
  await test(`focused string is field words, no degree words: ${q}`, () => {
    const surface = S.canonicalQueryForms(q).surface;
    const focused = S.focusedPhraseBridgeQuery(surface, null);
    assert.ok(focused && focused.includes("moon illusion"),
      `focused lacks the field name: ${focused}`);
    assert.ok(focused.includes("apparent size"),
      `focused lacks apparent size: ${focused}`);
    assert.ok(!/\b(bigger|larger|huge|enormous)\b/.test(focused),
      `degree word poisons the focused string: ${focused}`);
    const bridge = S.phraseConceptBridgeTerms(surface, null, []);
    assert.ok(bridge.includes("moon illusion") && bridge.includes("apparent size"),
      `plain bridge wrong: ${JSON.stringify(bridge)}`);
    assert.ok(!bridge.some((b) => /\b(bigger|larger|huge|enormous)\b/.test(b)),
      `plain bridge carries a degree variant: ${JSON.stringify(bridge)}`);
  });

  await test(`moon illusion shape opens the lane: ${q}`, () => {
    assert.equal(typeof S.isMoonIllusionShapeQuery, "function",
      "isMoonIllusionShapeQuery is not exported");
    assert.equal(S.isMoonIllusionShapeQuery(q), true);
    const surface = S.canonicalQueryForms(q).surface;
    assert.equal(S.isMoonIllusionShapeQuery(surface), true,
      `shape lost on the surface form: ${surface}`);
    assert.equal(S.foundationalFormQuery(q, null), '"moon illusion"');
  });
}

await test("lane boolean carries the quoted field name", () => {
  assert.equal(typeof S.moonIllusionLaneBoolean, "function",
    "moonIllusionLaneBoolean is not exported");
  assert.equal(S.moonIllusionLaneBoolean(),
    '"moon illusion" AND ("apparent size" OR horizon OR "perceived size")');
});

await test("lane wiring: shape, boolean legs, yield held for the lane", () => {
  assert.ok(src.includes("const moonShape = isMoonIllusionShapeQuery(rawQuery)"),
    "gather never detects the moon shape");
  assert.ok(/mechanismShape \|\| methodShape \|\| healthShape \|\| comparisonShape \|\| exposureShape \|\| moonShape/.test(src),
    "moon shape does not open the foundational lane");
  assert.ok(src.includes("const laneBoolean = exposureShape && exposureBoolean ? exposureBoolean : moonShape ? moonIllusionLaneBoolean() : mirrorShape ? mirrorFogLaneBoolean() : null"),
    "boolean lane legs do not carry the moon boolean");
  assert.ok(/laneShapeAhead = [^;]*isMoonIllusionShapeQuery\(rawQuery\)/.test(src),
    "concept round can still take the cascade yield ahead of the lane");
  assert.ok(/moonShape \? "moon-illusion"/.test(src),
    "recorded lane shape does not name the moon shape");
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
    title: "The Moon Illusion, II: The moon's apparent size is a function of the presence or absence of terrain.",
    abstract: "The apparent size of the moon at the horizon depends on the presence of terrain. When terrain cues are removed the horizon moon is perceived as smaller, which bears on why the moon seems larger near the horizon than high in the sky.",
    relevance: 70, topicalScore: 62,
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
  {
    title: "Huge ocean confirmed underneath solar system's largest moon",
    abstract: "Gravity data suggest a huge ocean of liquid water beneath the icy crust of the largest moon, with implications for the geology of the outer solar system.",
    relevance: 61, topicalScore: 47,
  },
];

for (const q of MOON) {
  await test(`at least 2 illusion papers citable, camera and geology not: ${q}`, () => {
    const passedShelf = S.programmaticValidationPasses(q, moonShelf.map((p) => ({ ...p })), null);
    const ctx = S.conceptGateContext(passedShelf, q, null);
    const citable = passedShelf
      .filter((p, i) => S.paperIsCitable(p, i + 1, ctx))
      .map((p) => p.title);
    const illusion = citable.filter((t) => /moon illusion/i.test(t));
    assert.ok(illusion.length >= 2,
      `expected at least 2 citable illusion papers, got ${JSON.stringify(citable)}`);
    assert.ok(!citable.some((t) => /Camera|Crust|ocean/i.test(t)),
      `junk citable: ${JSON.stringify(citable)}`);
  });
}

await test("control: stomach shape and bridge stand, moon shape off", () => {
  const q = "why does my stomach growl when I have not eaten";
  assert.equal(S.isMoonIllusionShapeQuery(q), false);
  const surface = S.canonicalQueryForms(q).surface;
  const focused = S.focusedPhraseBridgeQuery(surface, null);
  assert.ok(focused && focused.includes("borborygmus"),
    `focused stomach query wrong: ${focused}`);
});

await test("control: houseplant shape and bridge stand, moon shape off", () => {
  const q = "do houseplants clean the air in a room";
  assert.equal(S.isMoonIllusionShapeQuery(q), false);
  const surface = S.canonicalQueryForms(q).surface;
  const focused = S.focusedPhraseBridgeQuery(surface, null);
  assert.ok(focused && focused.includes("phytoremediation") && focused.includes("houseplants"),
    `focused plant query wrong: ${focused}`);
});

await test("control: thunder stays weather, moon shape off", () => {
  const q = "why does thunder rumble after lightning";
  assert.equal(S.isMoonIllusionShapeQuery(q), false);
  const surface = S.canonicalQueryForms(q).surface;
  assert.equal(S.focusedPhraseBridgeQuery(surface, null), null);
});

await test("control: camera and supermoon questions do not open the lane", () => {
  assert.equal(S.isMoonIllusionShapeQuery(
    "why does the moon look bigger in photos than in person"), false);
  assert.equal(S.isMoonIllusionShapeQuery(
    "why is the moon bigger tonight"), false);
  assert.equal(S.isMoonIllusionShapeQuery(
    "why does the moon look bigger through a telescope"), false);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Lane A, answers wave nine, Dec 30 2026. Live 9cfa964 sky
 * single source cited 1, admission opening, despite the sky
 * blue bridge topic. Probe shelf: one Rayleigh cross section
 * paper cited, Rayleigh application papers behind it counted
 * as mechanism papers, so the thin shelf rescue never fired.
 * Plain mismatched phrasings, several per shape, never the
 * papers words in the question.
 * Run: node tests/sky-depth-dec30-laneA.mjs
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
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}
const P = (title, abstract, extra = {}) => ({
  title, abstract, year: 2020, citations: 40, relevance: 80, score: 80, ...extra,
});

const SKY_QS = [
  "why is the sky blue during the day",
  "why does the sky look blue",
  "why is sky blue during day",
  "blue sky daytime why",
  "how come the sky is blue in the daytime",
  "what makes the sky blue on a clear day",
  "why does the daytime sky look blue",
  "why is the sky blue and not purple",
  "how come the sky looks blue when the sun is out",
  "why do we see blue when we look up at the sky",
];

// Live probe shelf shape, titles verbatim from the probe.
const crossSection = P("Experimental determination of Rayleigh scattering cross sections at 408 nm",
  "Accurate knowledge of the Rayleigh scattering cross sections of atmospheric gases as a function of wavelength is required for remote sensing of the atmosphere. Cavity ring down spectroscopy was applied to measure light extinction and retrieve highly accurate cross sections of nitrogen and oxygen at 408 nm, where scattering by air molecules is strong.",
  { relevance: 51, score: 51 });
const femtosecond = P("Rayleigh scattering of femtosecond laser pulse",
  "A femtosecond laser pulse undergoes Rayleigh scattering in a gas cell. The scattered pulse spectrum broadened as the laser intensity rose.",
  { relevance: 32, score: 32 });
const quantum = P("On generalized quantum scattering theory: Rayleigh scattering and Thomson scattering with a minimal length",
  "Generalized quantum scattering theory with a minimal length modifies Rayleigh scattering and Thomson scattering cross sections at very short distances.",
  { relevance: 40, score: 40 });
const glasses = P("Rayleigh And Brillouin Scattering In Heavy Metal Fluoride Glasses: Intrinsic Rayleigh Scattering",
  "Heavy metal fluoride glasses are a recently synthesized class of nonoxide amorphous materials. Intrinsic Rayleigh scattering losses in the glasses were measured.",
  { relevance: 39, score: 39 });
const fibers = P("Guided entropy mode Rayleigh scattering in optical fibers",
  "Guided entropy mode Rayleigh scattering in optical fibers carries temperature information along the fiber length.",
  { relevance: 34, score: 34 });
const glow = P("Validation of gas temperature measurements by OES in an atmospheric air glow discharge with water electrode using Rayleigh scattering",
  "Gas temperature in an atmospheric air glow discharge was validated using Rayleigh scattering thermometry.",
  { relevance: 44, score: 44 });
const dehaze = P("Single-image dehazing method based on Rayleigh Scattering and adaptive color compensation",
  "Rayleigh scattering priors improved dehazing of single images. Adaptive color compensation restored contrast in hazy scenes.",
  { relevance: 53, score: 53 });
const applications = [femtosecond, quantum, glasses, fibers, glow, dehaze];

// Mechanism papers the rescue and the gate must seat.
const whyBlue = P("Why the sky is blue: Rayleigh scattering of sunlight by air molecules",
  "Sunlight entering the atmosphere is scattered by air molecules. Molecular scattering redirects short blue wavelengths far more strongly than red, following Rayleigh scattering with an inverse fourth power of wavelength dependence. Scattered blue light reaches the eye from every direction, so the daytime sky appears blue.");
const colourSky = P("Atmospheric scattering and the colour of the daytime sky",
  "Molecular scattering described by Rayleigh theory redirects blue sunlight through the air. Ozone absorption trims part of the spectrum, and the scattered blue light gives the clear daytime sky its colour.");
const airCross = P("Rayleigh scattering cross sections of nitrogen and oxygen in air",
  "Rayleigh scattering cross sections for nitrogen and oxygen scale with the inverse fourth power of wavelength. Short blue wavelengths are scattered by air molecules far more strongly than red light in the atmosphere.");
const mechanism = [whyBlue, colourSky, airCross];

await test("plain mismatched sky phrasings resolve the sky blue topic", () => {
  for (const q of SKY_QS) {
    assert.equal(S.bridgeMechanismTopic(q), "sky blue", q);
    assert.ok(S.bridgeMechanismSteps(q), q + " steps scaffold");
    assert.match(S.bridgeMechanismSteps(q), /scatter/i, q);
    assert.match(S.bridgeMechanismSteps(q), /blue/i, q);
  }
});

await test("sunset and policy phrasings do not steal the sky blue topic", () => {
  assert.notEqual(S.bridgeMechanismTopic("why is the sky orange at sunset"), "sky blue");
  assert.notEqual(S.bridgeMechanismTopic("why do blue sky policies cut air pollution in cities"),
    "sky blue");
});

await test("probe application papers are not mechanism papers, scene papers are", () => {
  for (const q of SKY_QS) {
    for (const p of applications) {
      assert.equal(S.bridgeMechanismIsMechanismPaper(p, q), false, q + " " + p.title);
    }
    for (const p of mechanism) {
      assert.equal(S.bridgeMechanismIsMechanismPaper(p, q), true, q + " " + p.title);
    }
    // The one cited probe paper still counts, on its air context.
    assert.equal(S.bridgeMechanismIsMechanismPaper(crossSection, q), true, q + " cross section");
  }
});

await test("probe shelf mechanism count is one, so the rescue plan fires", () => {
  const probeShelf = [crossSection, ...applications];
  for (const q of SKY_QS) {
    const mech = probeShelf.filter((p) => S.bridgeMechanismIsMechanismPaper(p, q)).length;
    assert.equal(mech, 1, q + " mechanism papers on probe shelf");
    // Live gate counts: citable 12, shelf 25, gathered 90.
    const plan = S.thinShelfRescuePlan({
      query: q, citableCount: 12, gatheredCount: 90, shelfCount: 25, mechanismPapers: mech,
    });
    assert.equal(plan.fire, true, q + " rescue fires at mechanism one");
    assert.equal(plan.topic, "sky blue", q);
    assert.match(plan.query, /rayleigh/i, q + " " + plan.query);
    assert.match(plan.query, /sky blue|air molecules/i, q);
    const stands = S.thinShelfRescuePlan({
      query: q, citableCount: 12, gatheredCount: 90, shelfCount: 25, mechanismPapers: 2,
    });
    assert.equal(stands.fire, false, q + " two mechanism papers stand");
  }
});

await test("gate seats at least two citable mechanism papers per phrasing", () => {
  const shelf = [crossSection, ...applications, ...mechanism];
  for (const q of SKY_QS) {
    const ctx = S.conceptGateContext(shelf, q, null);
    const citableMech = shelf.filter((p, i) =>
      S.paperIsCitable(p, i + 1, ctx) && S.bridgeMechanismIsMechanismPaper(p, q));
    assert.ok(citableMech.length >= 2,
      q + " citable mechanism " + citableMech.length + " of " + shelf.length
      + " " + citableMech.map((p) => p.title).join(" | "));
    assert.ok(citableMech.includes(colourSky),
      q + " colour of the daytime sky paper is citable");
  }
});

await test("shelf ordering leads two mechanism papers over the application tail", () => {
  for (const q of SKY_QS) {
    const ordered = S.orderShelfForBridgeMechanism(
      [crossSection, femtosecond, glasses],
      [crossSection, femtosecond, glasses, whyBlue, colourSky], q);
    const lead = ordered.slice(0, 2);
    assert.ok(lead.every((p) => S.bridgeMechanismIsMechanismPaper(p, q)),
      q + " lead " + lead.map((p) => p.title).join(" | "));
    assert.ok(!ordered.includes(femtosecond), q + " femtosecond leaves");
    assert.ok(!ordered.includes(glasses), q + " glasses leaves");
  }
});

await test("mechanism first opening: scope line follows the mechanism paragraph", () => {
  const answer = "## The short answer\n\n"
    + "Air molecules scatter short blue wavelengths far more strongly than red, so scattered blue light reaches the eye from every direction and the clear sky looks blue [1].\n\n"
    + "## What the papers show\n\nThe cross sections were measured for nitrogen and oxygen [1].";
  const scoped = S.scopeSingleSourceAnswer(answer, { shelfCount: 7 });
  assert.ok(scoped.includes(S.DEEP_SHELF_SCOPE_LINE), "scope line kept");
  assert.ok(scoped.indexOf("Air molecules scatter") < scoped.indexOf(S.DEEP_SHELF_SCOPE_LINE),
    "mechanism leads, scope follows: " + scoped);
  const reconciled = S.reconcileSingleSourceScope(scoped, 2, 7);
  assert.ok(!reconciled.includes(S.DEEP_SHELF_SCOPE_LINE),
    "scope line survives a two source final count");
});

await test("headline gate keeps a cited mechanism sentence with every in it", () => {
  const q = SKY_QS[0];
  const answer = "## The short answer\n\n"
    + "Sunlight enters the air and air molecules scatter short blue wavelengths far more strongly than red through Rayleigh scattering, so scattered blue light reaches the eye from every direction [1][2].\n\n"
    + "## What the papers show\n\nCross sections scale with wavelength [1].";
  const factCheck = { claims: [] };
  const out = S.scopeExistenceAnswer(answer, q, mechanism, { factCheck });
  assert.ok(!out.includes(S.UNIVERSAL_SCOPE_SENTENCE),
    "mechanism headline downgraded to the admission sentence: " + out);
  assert.match(out, /every direction/, "mechanism sentence kept");
});

await test("wiring: funded rescue seat and cache bump present", () => {
  assert.ok(src.includes("await runThinShelfRescue(true);"),
    "funded rescue call site present");
  assert.match(src, /CACHE_SCHEMA_VERSION = "v73"/, "cache bumped to v72");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

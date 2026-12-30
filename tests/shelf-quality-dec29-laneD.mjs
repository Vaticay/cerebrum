/**
 * Lane D, answers wave four, Dec 29 2026. Live 4f87e57
 * probes after: onion gathered 5, written cited 1 with an
 * admission opening; ears assembled led by a facial nerve
 * case report while eustachian function papers sat in
 * further reading; sky assembled admission over Rayleigh
 * application papers; popcorn and spicy thin shelves with
 * off question papers seated; toast had no bridge topic.
 * Pins use plain mismatched phrasings, several per topic,
 * plus guards that must not fire.
 * Run: node tests/shelf-quality-dec29-laneD.mjs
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

const EARS_QS = [
  "why do my ears pop on a plane",
  "why do ears pop when flying",
  "how come my ears pop when the plane takes off",
  "why does ear popping on a plane happen",
];
const ONION_QS = [
  "why do onions make you cry when you cut them",
  "why does chopping an onion make my eyes sting",
  "how come slicing onions makes my eyes water",
];
const SKY_QS = [
  "why is the sky blue during the day",
  "how come the sky looks blue in daytime",
  "what makes the daytime sky blue",
];
const TOAST_QS = [
  "why does bread turn brown in the toaster",
  "how come toast turns brown when it heats up",
  "why does bread get brown when you toast it",
];

await test("ears shelf leads with title mechanism, case report and graft leave", () => {
  const facial = P("Facial nerve baroparesis during airflight: a case report and literature review",
    "It is thought to occur due to ischaemic neuropraxia on the facial nerve as middle ear pressure increases in the presence of Eustachian tube dysfunction and force is transmitted through a dehiscent facial nerve canal. Barotrauma followed the flight.",
    { relevance: 79, score: 79 });
  const cfd = P("Computational fluid dynamics analysis of middle ear pressure dynamics: Evidence for efficient pressure equalization during partial eustachian tube opening",
    "Middle ear pressure equalization depends on eustachian tube opening. Cabin pressure and ambient pressure changes at altitude drive air through the tube when it opens on swallowing.",
    { relevance: 97, score: 97 });
  const biomech = P("Biomechanics of the Eustachian Tube: An In Situ Study",
    "The eustachian tube opens against tissue pressure. Tube opening mechanics govern middle ear ventilation.",
    { relevance: 80, score: 80 });
  const pathophys = P("Pathophysiology and Classification of Eustachian Tube Disorder",
    "Eustachian tube dysfunction impairs middle ear pressure regulation and ventilation. Barotrauma and tympanic membrane retraction follow failed equalization.",
    { relevance: 77, score: 77 });
  const graft = P("A Novel Decellularized Fibrocartilage Graft Promotes Tympanic Membrane Repair",
    "A graft scaffold promoted tympanic membrane repair in animals. Healing and collagen deposition improved.",
    { relevance: 60, score: 60 });
  const imaging = P("Visualization of the Eustachian Tube Cartilage on Delayed Contrast-enhanced 3D-MR Imaging",
    "Gadolinium based contrast agents visualized eustachian tube cartilage. Imaging signal differed between agents.",
    { relevance: 82, score: 82 });
  for (const q of EARS_QS) {
    const shelf = [facial, graft, imaging];
    const ordered = S.orderShelfForBridgeMechanism(shelf,
      [facial, graft, imaging, cfd, biomech, pathophys], q);
    assert.equal(ordered[0], cfd, q + " title mechanism leads");
    assert.ok(ordered.includes(biomech), q + " biomechanics pulled in");
    assert.ok(ordered.includes(pathophys), q + " pathophysiology pulled in");
    assert.ok(!ordered.includes(facial), q + " facial case report leaves");
    assert.ok(!ordered.includes(graft), q + " graft leaves");
    assert.ok(!ordered.includes(imaging), q + " imaging leaves");
    assert.equal(S.bridgeMechanismTitleFacets(cfd, q) >= 2, true, q);
    assert.equal(S.bridgeMechanismIsMechanismPaper(biomech, q), true, q);
    assert.equal(S.bridgeMechanismIsMechanismPaper(facial, q), false, q);
  }
});

await test("onion facets read the synthase paper, crystal structure does not lead", () => {
  const crystal = P("Enzyme That Makes You Cry-Crystal Structure of Lachrymatory Factor Synthase from Allium cepa",
    "Lachrymatory Factor Synthase converts a sulfenic acid substrate into lachrymatory factor, (Z)-propanethial S-oxide, a volatile irritant, through proton transfer and a carbanion intermediate. Crystal structures were solved in apo form and bound to crotyl alcohol.",
    { relevance: 68, score: 68 });
  const tear = P("Lachrymatory factor and reflex tearing after onion cutting",
    "Cutting ruptures onion cells, alliinase meets sulfur precursors, and syn propanethial s oxide escapes. The volatile reaches corneal trigeminal endings and reflex tearing flushes the irritant.",
    { relevance: 70, score: 70 });
  const eye = P("Corneal trigeminal responses to onion lachrymator",
    "Onion lachrymator stimulated corneal sensory fibres. Lacrimal gland secretion and tear production rose as the ocular surface cleared the irritant.",
    { relevance: 66, score: 66 });
  for (const q of ONION_QS) {
    assert.ok(S.bridgeMechanismFacets(crystal, q) >= 2, q + " synthase facets");
    assert.equal(S.bridgeMechanismIsMechanismPaper(crystal, q), false, q + " structure does not seat as mechanism lead");
    const ordered = S.orderShelfForBridgeMechanism(
      [crystal, tear, eye], [crystal, tear, eye], q);
    assert.equal(ordered[0], tear, q + " tearing mechanism leads structure");
    assert.ok(!ordered.includes(crystal), q + " structure leaves once mechanism seats");
  }
});

await test("sky application papers are off class, sky mechanism seats", () => {
  const dehaze = P("Single-image dehazing method based on Rayleigh Scattering and adaptive color compensation",
    "Rayleigh scattering priors improved dehazing of single images. Color compensation restored contrast in hazy scenes.",
    { relevance: 53, score: 53 });
  const lidar = P("Rayleigh lidar temperature profiles between 15-60 km during solar campaign",
    "Rayleigh lidar measured atmospheric density and temperature profiles. Molecular scattering returns were calibrated nightly.",
    { relevance: 46, score: 46 });
  const sky = P("Why the sky is blue: Rayleigh scattering of sunlight by air molecules",
    "Air molecules scatter short blue wavelengths far more strongly than red. Scattered blue light reaches the eye from every direction in the daytime sky.",
    { relevance: 60, score: 60 });
  const sky2 = P("Atmospheric scattering and the colour of the daytime sky",
    "Molecular scattering described by Rayleigh theory redirects blue sunlight. Ozone absorption trims part of the spectrum.",
    { relevance: 58, score: 58 });
  for (const q of SKY_QS) {
    assert.equal(S.bridgeMechanismIsMechanismPaper(dehaze, q), false, q);
    assert.equal(S.bridgeMechanismIsMechanismPaper(lidar, q), false, q);
    const ordered = S.orderShelfForBridgeMechanism(
      [dehaze, lidar, sky], [dehaze, lidar, sky, sky2], q);
    assert.equal(ordered[0], sky, q);
    assert.ok(ordered.includes(sky2), q);
    assert.ok(!ordered.includes(dehaze), q);
    assert.ok(!ordered.includes(lidar), q);
  }
});

await test("popcorn and spicy shelves pull title mechanism over collisions", () => {
  const q1 = "why does popcorn pop when it gets hot";
  const why = P("Why does popcorn pop? An introduction to the scientific method",
    "Water inside the kernel turns to steam, pressure builds, the pericarp ruptures, and starch expands into foam.",
    { relevance: 81, score: 81 });
  const coating = P("Improvement in popcorn popping performance through edible coatings and understanding inherent factors affecting moisture loss",
    "Lipid coated popcorn had lower moisture loss and better popping performance. Kernel moisture content changed with coating.",
    { relevance: 49, score: 49 });
  const barley = P("Impact of processing parameters on physicochemical properties of Qingke treated by steam explosion",
    "Steam explosion puffed Qingke barley. Expansion properties and antioxidant activity improved.",
    { relevance: 45, score: 45 });
  const critical = P("Popcorn: critical temperature, jump and sound",
    "At the critical temperature internal steam pressure fractures the hull. Expanding starch forms a leg and the kernel jumps.",
    { relevance: 44, score: 44 });
  const ordered1 = S.orderShelfForBridgeMechanism(
    [coating, barley, why], [coating, barley, why, critical], q1);
  assert.equal(ordered1[0], why);
  assert.ok(ordered1.includes(critical), "critical temperature pulled in");
  assert.ok(!ordered1.includes(barley), "barley leaves");
  assert.ok(!ordered1.includes(coating), "coating leaves once mechanism seats");

  const q2 = "why does my nose run when i eat spicy food";
  const gustatory = P("Pathophysiology and management of gustatory rhinitis",
    "Spicy food stimulates trigeminal sensory nerve endings. Capsaicin triggers a parasympathetic reflex, nasal glands secrete, and rhinorrhea follows eating.",
    { relevance: 81, score: 81 });
  const position = P("Non-allergic rhinitis: Position paper of the European Academy of Allergy and Clinical Immunology",
    "Non allergic rhinitis is symptomatic inflammation of the nasal mucosa without sensitization to inhalant allergens. Classification and management are reviewed.",
    { relevance: 68, score: 68 });
  const capsaicin = P("Capsaicin for Rhinitis",
    "Capsaicin desensitizes trigeminal nerve endings through TRPV1. Nasal secretion and gustatory rhinorrhea fell after treatment.",
    { relevance: 82, score: 82 });
  const ordered2 = S.orderShelfForBridgeMechanism(
    [gustatory, position], [gustatory, position, capsaicin], q2);
  assert.equal(ordered2[0], gustatory);
  assert.ok(ordered2.includes(capsaicin), "capsaicin pulled over position paper");
  assert.ok(!ordered2.includes(position), "position paper leaves");
});

await test("toast is a bridge topic and Maillard papers lead", () => {
  for (const q of TOAST_QS) assert.equal(S.bridgeMechanismTopic(q), "toast brown", q);
  assert.notEqual(S.bridgeMechanismTopic("how long should i toast bread for sandwiches"), "toast brown");
  const hmf = P("5-Hydroxymethylfurfural Formation in Bread as a Function of Heat Treatment Intensity: Correlations with Browning Indices",
    "5-hydroxymethylfurfural formed during bread baking as a Maillard reaction product. Colour indices correlated with browning.",
    { relevance: 63, score: 63 });
  const steamed = P("Reason of Color Changes of Steamed Bread after Storage",
    "Enzymatic browning caused discoloration of steamed bread during storage. Microbial infection changed crust colour.",
    { relevance: 44, score: 44 });
  const maillard = P("Maillard reaction and crust browning in toasted bread",
    "Heat drives reactions between amino acids and reducing sugars in the crust. Melanoidin brown pigments form as the surface dries and caramelization adds colour.",
    { relevance: 58, score: 58 });
  const kinetics = P("Modelling of browning kinetics of bread crust during baking",
    "Browning kinetics of bread crust followed temperature and time. Maillard reaction rates rose with surface heat and sugar content.",
    { relevance: 54, score: 54 });
  for (const q of TOAST_QS) {
    assert.equal(S.isPlainWhyQuestion(q), true, q);
    const ordered = S.orderShelfForBridgeMechanism(
      [hmf, steamed, maillard], [hmf, steamed, maillard, kinetics], q);
    assert.equal(ordered[0], maillard, q);
    assert.ok(ordered.includes(kinetics), q);
    assert.ok(!ordered.includes(steamed), q);
  }
});

await test("mechanism shelf rescue admits title mechanism papers under three facets", () => {
  const q = EARS_QS[0];
  const biomech = P("Biomechanics of the Eustachian Tube: An In Situ Study",
    "The eustachian tube opens against tissue pressure. Tube opening mechanics govern middle ear ventilation.");
  const facial = P("Facial nerve baroparesis during airflight: a case report",
    "Middle ear pressure rose with eustachian tube dysfunction. Barotrauma injured the facial nerve.", { score: 30 });
  const out = S.rescueMechanismShelfPapers([facial], [facial, biomech], q, 6);
  assert.ok(out.some((x) => x.title === biomech.title), "title mechanism rescued");
  assert.ok(!out.includes(facial), "off class displaced");
  // Guard: research question untouched.
  const plain = [facial];
  assert.deepEqual(S.rescueMechanismShelfPapers(plain, [...plain, biomech],
    "what dose of prednisone treats facial nerve palsy in adults", 6), plain);
});

await test("thin shelf rescue plan fires under the cited two floor", () => {
  assert.equal(typeof S.thinShelfRescuePlan, "function");
  // Onion specimen: gathered 5, citable 1, mechanism papers 1.
  const onion = S.thinShelfRescuePlan({
    query: ONION_QS[0], citableCount: 1, gatheredCount: 5,
    shelfCount: 5, mechanismPapers: 1,
  });
  assert.equal(onion.fire, true);
  assert.equal(onion.targetCited, 2);
  assert.ok(/lachrymatory/.test(onion.query), onion.query);
  assert.ok(/trigeminal|tearing/.test(onion.query), "facet angle, not the same bridge string");
  // Sky specimen: citable shelf healthy, mechanism papers zero.
  const sky = S.thinShelfRescuePlan({
    query: SKY_QS[0], citableCount: 11, gatheredCount: 62,
    shelfCount: 25, mechanismPapers: 0,
  });
  assert.equal(sky.fire, true);
  assert.ok(/sky blue/.test(sky.query) && /rayleigh/.test(sky.query), sky.query);
  // Healthy mechanism shelf stands down.
  assert.equal(S.thinShelfRescuePlan({
    query: EARS_QS[0], citableCount: 12, gatheredCount: 106,
    shelfCount: 25, mechanismPapers: 5,
  }).fire, false);
  // Research question with two citable papers stands down.
  assert.equal(S.thinShelfRescuePlan({
    query: "does metformin lower glucose in adults over 65",
    citableCount: 4, gatheredCount: 40, shelfCount: 12, mechanismPapers: 0,
  }).fire, false);
  // Zero citable still fires on any question, plain words.
  const zero = S.thinShelfRescuePlan({
    query: "why does soda fizz when you open the bottle",
    citableCount: 0, gatheredCount: 22, shelfCount: 9, mechanismPapers: 0,
  });
  assert.equal(zero.fire, true);
  assert.ok(zero.query.length > 0);
});

await test("thin rescue round is wired under the cascade yield pricing", () => {
  assert.ok(src.includes("thinShelfRescuePlan({"), "plan read in gather");
  assert.ok(src.includes("beginCascadeYield("), "yield pricing stands");
  assert.ok(!src.includes("if (citableCount === 0) {\n      const plainQ"),
    "zero only trigger retired");
});

await test("admission dodge fires on one mechanism paper, taught stands", () => {
  const crystal = P("Enzyme That Makes You Cry-Crystal Structure of Lachrymatory Factor Synthase from Allium cepa",
    "Lachrymatory Factor Synthase converts a sulfenic acid substrate into lachrymatory factor, a volatile irritant, through proton transfer.");
  const admission = "## The short answer\n\nOne retrieved study is the only source cited for this answer, and no second retrieved source addresses this question. The retrieved paper does not describe the entire process of onion induced tearing. It shows the enzyme converts a sulfenic acid into lachrymatory factor [1].";
  const v = S.mechanismTeachVerdict(admission, ONION_QS[0], [crystal]);
  assert.equal(v.facetPapers, 1);
  assert.equal(v.applies, true);
  assert.equal(v.admissionFirst, true);
  assert.equal(v.dodges, true);
  const taught = "## The short answer\n\nCutting onion cells lets enzymes turn sulfur precursors into a volatile lachrymatory factor that reaches corneal trigeminal endings, and reflex tearing flushes it away [1].";
  const v2 = S.mechanismTeachVerdict(taught, ONION_QS[0], [crystal]);
  assert.equal(v2.dodges, false);
  // No mechanism paper at all: honest admission stands unpenalised
  // by the dodge verdict; the admission verdict owns that shape.
  const v3 = S.mechanismTeachVerdict(admission, ONION_QS[0],
    [P("Onion price volatility in urban markets", "Prices and demand were modelled.")]);
  assert.equal(v3.applies, false);
  assert.equal(v3.dodges, false);
});

await test("cache schema bumped past v66", () => {
  assert.ok(src.includes('const CACHE_SCHEMA_VERSION = "v70"'));
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

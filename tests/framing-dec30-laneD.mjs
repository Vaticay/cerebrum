/**
 * Lane D, answers wave six Dec 30 2026. Framing contract.
 * Wave five after draw: soda written cited three but paper
 * by paper, mechanism present not taught first. Legs framed
 * as mental fatigue. Sky framed around Rayleigh measurement.
 * Onion taught the chain then closed with a broad admission.
 * The dodge verdict read only an admission opening and the
 * taught facet count, so every one of those drafts passed
 * validation, scored as taught, and never retried. Soda also
 * had no step scaffold, and plain phrasings of soda, legs,
 * and sky missed the bridge topic entirely.
 *
 * Run with: node tests/framing-dec30-laneD.mjs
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
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const wrap = (short, body = "Supporting detail sits here with citations [1][2].") =>
  "## The short answer\n\n" + short +
  "\n\n## What the research shows\n\n" + body +
  "\n\n## How solid is this?\n\nThe cited papers carry the claims above.";

const PHRASINGS = {
  "soda fizz": [
    "why does soda fizz when you open the bottle",
    "why does a fizzy drink bubble up when the cap comes off",
    "how come pop goes fizzy the second you crack it open",
    "why do bubbles rush out of a soda bottle when you open it",
  ],
  "legs shake workout": [
    "why do my legs shake after a hard workout",
    "why do my quads tremble after lifting heavy",
    "how come my muscles wobble after exercise",
    "why are my legs wobbly after squats",
  ],
  "sky blue": [
    "why is the sky blue",
    "why does the daytime sky look blue instead of clear",
    "how come the sky appears blue on a clear day",
    "why does the sky look blue when the sun is up",
  ],
  "onion cry": [
    "why do onions make you cry when you cut them",
    "why do my eyes sting and water when chopping an onion",
    "how come slicing onions makes my eyes tear up",
    "why does cutting up an onion make tears come",
  ],
};

const PAPERS = {
  soda: [
    { title: "Carbon dioxide solubility and bubble nucleation in carbonated beverages",
      abstract: "A carbonated beverage holds dissolved carbon dioxide under pressure. When the bottle opens the pressure drops, carbon dioxide solubility falls, and bubbles nucleate and rise as gas escapes." },
    { title: "Pressure release and dissolved gas escape from carbonated drinks",
      abstract: "Opening a carbonated drink drops the pressure over the liquid. Dissolved gas becomes supersaturated, bubble nucleation starts on rough spots, and bubbles form and escape." },
  ],
  legs: [
    { title: "Muscle fatigue, motor unit discharge and physiological tremor after exercise",
      abstract: "Fatiguing contractions raise metabolites and inorganic phosphate while phosphocreatine falls. Motor units drop out, larger motor units are recruited, discharge synchronization rises, force steadiness falls, and physiological tremor grows." },
    { title: "Excitation contraction coupling and force fluctuations in fatigued muscle",
      abstract: "In fatigued muscle calcium handling and excitation contraction coupling weaken. Firing rates change, force fluctuations grow, and tremor becomes visible shaking during recovery." },
  ],
  sky: [
    { title: "Rayleigh scattering and the colour of the clear sky",
      abstract: "Molecular Rayleigh scattering scatters short blue wavelengths far more strongly than red, following the inverse fourth power of wavelength. Scattered blue light reaches the eye from every direction and the daytime sky appears blue." },
    { title: "Molecular scattering of sunlight in air",
      abstract: "Air molecules scatter short wavelengths most strongly by Rayleigh scattering. The scattered blue light returned to a ground observer gives the colour of the sky." },
  ],
  onion: [
    { title: "Lachrymatory factor formation when onion cells rupture",
      abstract: "Cutting ruptures onion cells so alliinase meets sulfur precursors and forms syn propanethial s oxide, a volatile lachrymatory factor. The gas reaches corneal trigeminal endings and triggers reflex tearing." },
    { title: "Corneal trigeminal response to the onion lachrymator",
      abstract: "The volatile irritant from cut onion stimulates corneal sensory endings. Reflex tearing from the lacrimal gland flushes the irritant from the ocular surface." },
  ],
};

const TAUGHT = {
  soda: wrap("Opening the bottle drops the pressure, so **dissolved carbon dioxide** can no longer stay dissolved and the drink turns supersaturated [1][2]. Bubbles nucleate on rough spots and rise as the gas escapes, and that rush of bubbles is the fizz [1][2]."),
  legs: wrap("Hard contractions spend phosphocreatine and pile up metabolites, so each fiber makes less force as calcium handling weakens [1][2]. Motor units drop out while larger units are recruited and firing grows more synchronized, force steadiness falls, and ordinary physiological tremor is amplified into visible shaking [1][2].",
    "Mental fatigue can add to the effect in some settings, after the muscle chain above [1]."),
  sky: wrap("Sunlight entering air meets molecules that scatter short blue wavelengths far more strongly than red, the **Rayleigh scattering** pattern [1][2]. Scattered blue light reaches your eye from every direction, so the clear daytime sky looks blue [1][2].",
    "Measurements of the scattering follow the inverse fourth power of wavelength [1]."),
  onion: wrap("Cutting ruptures onion cells, so enzymes meet sulfur precursors and form syn propanethial s oxide, a volatile **lachrymatory factor** [1][2]. The gas reaches corneal trigeminal endings and triggers reflex tearing from the lacrimal gland, flushing the irritant away [1][2]."),
};

for (const [topic, qs] of Object.entries(PHRASINGS)) {
  await test(`${topic}: plain mismatched phrasings reach topic and steps`, () => {
    for (const q of qs) {
      assert.equal(S.bridgeMechanismTopic(q), topic, q);
      assert.ok(S.bridgeMechanismSteps(q), `no steps scaffold: ${q}`);
    }
  });
}

await test("prompt contract: mechanism subject first, papers support, admission thin only", () => {
  const text = S.MECHANISM_TEACH_TEXT;
  assert.match(text, /first sentence/i);
  assert.match(text, /subject[^.]*mechanism|mechanism[^.]*subject/i);
  assert.match(text, /paper by paper/i);
  assert.match(text, /provenance/i);
  assert.match(text, /admission[^.]*thin|thin[^.]*admission/i);
  assert.match(text, /adjacent/i);
  assert.ok(!/[-—–]/.test(text), "mechanism contract carries a dash character");
  const prompts = [
    S.buildCompactSystemPrompt({ id: "You are Cerebrum. ", mechanismShape: true,
      mechanismSteps: S.bridgeMechanismSteps(PHRASINGS["soda fizz"][0]) || "", structure: "STRUCTURE" }),
    S.buildBulletproofSystemPrompt({ id: "You are Cerebrum. ", structure: "STRUCTURE", useEvidence: true }),
    S.buildQualityRetrySystemPrompt(),
    S.buildCitationRetrySystemPrompt(),
  ];
  for (const p of prompts) assert.match(p, /paper by paper/i);
  const pinned = S.buildPinnedSynthesisRetryMessages({
    query: PHRASINGS["soda fizz"][0], papers: PAPERS.soda });
  const pinnedText = pinned.map((m) => m.content).join("\n");
  assert.match(pinnedText, /paper by paper|subject of a sentence/i);
  assert.match(pinnedText, /dissolved carbon dioxide/i);
});

await test("steps: soda chain, legs general frame, sky lands on the eye", () => {
  assert.match(S.bridgeMechanismSteps(PHRASINGS["soda fizz"][0]),
    /dissolved carbon dioxide.*pressure.*bubbles/is);
  const legs = S.bridgeMechanismSteps(PHRASINGS["legs shake workout"][0]);
  assert.match(legs, /general person/i);
  assert.match(legs, /not as mental fatigue|never[^.]*mental fatigue/i);
  const sky = S.bridgeMechanismSteps(PHRASINGS["sky blue"][0]);
  assert.match(sky, /reaching the eye|reaches the eye/i);
  assert.match(sky, /looks blue|appears blue/i);
  assert.match(sky, /measurement[^.]*after/i);
});

await test("soda: paper by paper framing dodges even with mechanism present", () => {
  const q = PHRASINGS["soda fizz"][0];
  const draft = wrap(
    "One study found that a carbonated beverage holds dissolved carbon dioxide under pressure [1]. " +
    "Another paper reported that opening the bottle drops the pressure and carbon dioxide solubility falls [2]. " +
    "A third study showed that bubbles nucleate and rise as gas escapes [1].");
  const v = S.mechanismTeachVerdict(draft, q, PAPERS.soda);
  assert.equal(v.applies, true);
  assert.ok(v.taughtFacets >= 2, JSON.stringify(v));
  assert.equal(v.paperFraming, true, JSON.stringify(v));
  assert.ok(v.paperFramed >= 3, JSON.stringify(v));
  assert.equal(v.dodges, true, JSON.stringify(v));
  const taught = S.mechanismTeachVerdict(TAUGHT.soda, q, PAPERS.soda);
  assert.equal(taught.paperFraming, false, JSON.stringify(taught));
  assert.equal(taught.dodges, false, JSON.stringify(taught));
  assert.ok(S.scoreAnswerQuality(TAUGHT.soda, q, { papers: PAPERS.soda })
    >= S.scoreAnswerQuality(draft, q, { papers: PAPERS.soda }) + 12,
    "paper by paper draft scored as taught");
});

await test("soda: one paper framed opening over a deep shelf dodges", () => {
  const q = PHRASINGS["soda fizz"][1];
  const draft = wrap(
    "A 2021 study found that dissolved carbon dioxide leaves a carbonated drink when the pressure drops [1]. " +
    "Bubbles nucleate and rise as gas escapes, which is the fizz [1][2].");
  const v = S.mechanismTeachVerdict(draft, q, PAPERS.soda);
  assert.equal(v.paperFraming, true, JSON.stringify(v));
  assert.equal(v.dodges, true, JSON.stringify(v));
});

await test("provenance control: disagreement and single source framing stand", () => {
  const q = PHRASINGS["soda fizz"][0];
  const disagree = wrap(
    "Opening the bottle drops the pressure, so dissolved carbon dioxide turns supersaturated and bubbles nucleate and rise as gas escapes [1][2]. " +
    "One study disagrees with another on how much rough glass matters for bubble nucleation, so that detail stays unsettled [1][2].");
  const v = S.mechanismTeachVerdict(disagree, q, PAPERS.soda);
  assert.equal(v.paperFraming, false, JSON.stringify(v));
  assert.equal(v.dodges, false, JSON.stringify(v));
  const single = wrap(
    "One study found that dissolved carbon dioxide leaves the drink when the pressure drops [1]. " +
    "Bubbles nucleate and rise as gas escapes [1].");
  const v1 = S.mechanismTeachVerdict(single, q, [PAPERS.soda[0]]);
  assert.equal(v1.paperFraming, false, JSON.stringify(v1));
  assert.equal(v1.dodges, false, JSON.stringify(v1));
});

await test("legs: mental fatigue frame dodges, general chain stands", () => {
  const q = PHRASINGS["legs shake workout"][0];
  const draft = wrap(
    "Mental fatigue makes motor units fire less steadily after exercise, so physiological tremor grows into visible shaking [1][2]. " +
    "Metabolites and inorganic phosphate rise while phosphocreatine falls [1].");
  const v = S.mechanismTeachVerdict(draft, q, PAPERS.legs);
  assert.equal(v.framingDrift, true, JSON.stringify(v));
  assert.equal(v.dodges, true, JSON.stringify(v));
  const taught = S.mechanismTeachVerdict(TAUGHT.legs, q, PAPERS.legs);
  assert.equal(taught.framingDrift, false, JSON.stringify(taught));
  assert.equal(taught.dodges, false, JSON.stringify(taught));
  assert.ok(S.scoreAnswerQuality(TAUGHT.legs, q, { papers: PAPERS.legs })
    > S.scoreAnswerQuality(draft, q, { papers: PAPERS.legs }),
    "mental fatigue frame scored as taught");
  const asked = S.mechanismTeachVerdict(draft,
    "why does mental fatigue make my legs shake after a workout", PAPERS.legs);
  assert.equal(asked.framingDrift, false, JSON.stringify(asked));
});

await test("sky: measurement frame dodges, eye landing stands", () => {
  const q = PHRASINGS["sky blue"][0];
  const draft = wrap(
    "Measurements of Rayleigh scattering show that molecular scattering rises with the inverse fourth power of wavelength [1][2]. " +
    "Instrument readings confirm the scattering coefficient is largest for short blue wavelengths [1].");
  const v = S.mechanismTeachVerdict(draft, q, PAPERS.sky);
  assert.equal(v.framingDrift, true, JSON.stringify(v));
  assert.equal(v.dodges, true, JSON.stringify(v));
  const taught = S.mechanismTeachVerdict(TAUGHT.sky, q, PAPERS.sky);
  assert.equal(taught.framingDrift, false, JSON.stringify(taught));
  assert.equal(taught.dodges, false, JSON.stringify(taught));
  assert.ok(S.scoreAnswerQuality(TAUGHT.sky, q, { papers: PAPERS.sky })
    > S.scoreAnswerQuality(draft, q, { papers: PAPERS.sky }),
    "measurement frame scored as taught");
});

await test("onion: broad admission tail dodges after the chain is taught", () => {
  const q = PHRASINGS["onion cry"][0];
  const tail = " The retrieved papers do not directly explain why onions make you cry.";
  const draft = wrap(
    "Cutting ruptures onion cells, so enzymes meet sulfur precursors and form a volatile lachrymatory factor [1][2]. " +
    "The gas reaches corneal trigeminal endings and triggers reflex tearing [1][2]." + tail);
  const v = S.mechanismTeachVerdict(draft, q, PAPERS.onion);
  assert.ok(v.taughtFacets >= 2, JSON.stringify(v));
  assert.equal(v.admissionTail, true, JSON.stringify(v));
  assert.equal(v.dodges, true, JSON.stringify(v));
  const thin = S.mechanismTeachVerdict(draft, q, [PAPERS.onion[0]]);
  assert.equal(thin.admissionTail, true, JSON.stringify(thin));
  assert.equal(thin.dodges, true, JSON.stringify(thin));
  const taught = S.mechanismTeachVerdict(TAUGHT.onion, q, PAPERS.onion);
  assert.equal(taught.admissionTail, false, JSON.stringify(taught));
  assert.equal(taught.dodges, false, JSON.stringify(taught));
  assert.ok(S.scoreAnswerQuality(TAUGHT.onion, q, { papers: PAPERS.onion })
    > S.scoreAnswerQuality(draft, q, { papers: PAPERS.onion }),
    "admission tail scored as taught");
});

await test("onion: narrow missing step admission stands", () => {
  const q = PHRASINGS["onion cry"][1];
  const draft = wrap(
    "Cutting ruptures onion cells, so enzymes meet sulfur precursors and form a volatile lachrymatory factor [1][2]. " +
    "The gas reaches corneal trigeminal endings and triggers reflex tearing [1][2]. " +
    "The papers do not say how quickly tears start after the first cut.");
  const v = S.mechanismTeachVerdict(draft, q, PAPERS.onion);
  assert.equal(v.admissionTail, false, JSON.stringify(v));
  assert.equal(v.dodges, false, JSON.stringify(v));
});

await test("control: no mechanism papers, honest admission unpenalised", () => {
  const off = [
    { title: "Onion price volatility in urban markets",
      abstract: "Onion prices moved with household demand and retail margins in city markets." },
    { title: "Fungicide use on onion cultivars",
      abstract: "Fungicide timing changed storage losses across onion cultivars." },
  ];
  const draft = wrap("The retrieved papers do not directly explain why onions make you cry [1][2].");
  const v = S.mechanismTeachVerdict(draft, PHRASINGS["onion cry"][0], off);
  assert.equal(v.applies, false, JSON.stringify(v));
  assert.equal(v.dodges, false, JSON.stringify(v));
});

await test("retry line names the actual framing defect, no dash", () => {
  assert.equal(typeof S.mechanismFramingRetryLine, "function");
  const soda = S.mechanismTeachVerdict(wrap(
    "One study found dissolved carbon dioxide under pressure [1]. " +
    "Another paper reported that the pressure drops and bubbles nucleate [2]."),
    PHRASINGS["soda fizz"][0], PAPERS.soda);
  const line = S.mechanismFramingRetryLine(soda);
  assert.match(line, /paper by paper/i);
  assert.match(line, /mechanism/i);
  assert.ok(!/[-—–]/.test(line), line);
  const legs = S.mechanismTeachVerdict(wrap(
    "Mental fatigue makes motor units fire less steadily, so physiological tremor grows [1][2]."),
    PHRASINGS["legs shake workout"][0], PAPERS.legs);
  assert.match(S.mechanismFramingRetryLine(legs), /adjacent|frame/i);
});

await test("diagnostics carry the framing verdict fields", () => {
  const diag = S.buildRescueDiagnostics({
    query: PHRASINGS["soda fizz"][0],
    dodgeDiag: { applies: true, facetPapers: 2, taughtFacets: 3,
      admissionFirst: false, paperFramed: 3, paperFraming: true,
      admissionTail: false, framingDrift: false, dodges: true, retryFired: true },
  });
  assert.equal(diag.dodge.paperFramed, 3);
  assert.equal(diag.dodge.paperFraming, true);
  assert.equal(diag.dodge.admissionTail, false);
  assert.equal(diag.dodge.framingDrift, false);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

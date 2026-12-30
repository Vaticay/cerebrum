/**
 * Lane C, answers wave eight Dec 30 2026. Admission dodge.
 * Wave seven after draw wrote ten of ten and still opened
 * sky with a broader than the papers admission under a
 * heading variant, then taught the mechanism anyway. Kids
 * opened with a cannot be determined admission. The dodge
 * verdict read neither wording, read no heading variant,
 * and never applied outside bridge topics, so no retry
 * fired and the race score never paid for the opening.
 * The fix reads the admission opening on any question,
 * retries mechanism or finding first only where papers on
 * the shelf support it, and leaves an honest admission
 * standing where the shelf truly misses the question.
 *
 * Run with: node tests/admission-dodge-dec30-laneC.mjs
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
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const wrap = (short, heading = "## The short answer",
  body = "Supporting detail sits here with citations [1][2].") =>
  heading + "\n\n" + short +
  "\n\n## What the research shows\n\n" + body +
  "\n\n## How solid is this?\n\nThe cited papers carry the claims above.";

const SKY_PAPERS = [
  { title: "Experimental determination of Rayleigh scattering cross sections at 408 nm",
    abstract: "Rayleigh scattering by nitrogen and oxygen in air scatters short blue wavelengths far more strongly than red. Scattered blue light reaches the eye from every direction, so the clear daytime sky appears blue." },
  { title: "Molecular scattering of sunlight in the atmosphere",
    abstract: "Air molecules scatter sunlight with a strength that rises steeply as wavelength falls. Blue light is scattered across the whole sky while red light passes through more directly." },
];
const SKY_OFF = [
  { title: "Blue pigments in house paint and their fading in sunlight",
    abstract: "Blue paint pigments fade under ultraviolet light over years of outdoor exposure. Binder chemistry changes how fast the colour shifts toward grey." },
  { title: "Colour naming in children learning basic colour words",
    abstract: "Children learn the word blue for sky coloured cards before they learn less common colour words. Naming speed rises with age." },
];
const SKY_QS = [
  "why is the sky blue during the day",
  "why does the daytime sky look blue instead of clear",
  "how come the sky appears blue on a clear day",
  "why does the sky look blue when the sun is up",
];
const SKY_TAUGHT =
  "Sunlight entering air meets molecules that scatter short blue wavelengths far more strongly than red, so scattered blue light reaches your eyes from every direction and the clear sky looks blue [1][2].";
const SKY_ADMISSIONS = [
  "That claim is broader than the papers retrieved here can establish. This means blue light bounces off molecules in all directions, while red light passes through more directly [1].",
  "Whether the sky looks blue cannot be determined from the sources presented here. Air molecules scatter blue light more strongly than red [1][2].",
  "The papers here do not establish why the daytime sky is blue. Scattered blue light still reaches the eye from every angle [1].",
  "There is not enough evidence in these papers to say why the sky appears blue. Short blue wavelengths scatter far more than red [1][2].",
];
const SKY_HEADINGS = [
  "## **The short answer with the mechanism in plain words**",
  "## The short answer with the mechanism in plain words",
  "## **The short answer**",
  "## The short answer",
];

const KIDS_PAPERS = [
  { title: "Melatonin for sleep onset in children with insomnia: a randomised trial",
    abstract: "Children given melatonin fell asleep faster than children given placebo. Sleep latency shortened by about thirty minutes and parents reported easier bedtimes." },
  { title: "Melatonin in pediatric sleep disorders: a systematic review",
    abstract: "Across trials in children and adolescents, melatonin shortened the time to fall asleep. Effects on total sleep time were smaller and safety reporting was thin." },
];
const KIDS_OFF = [
  { title: "The impact of tryptophan supplementation on sleep quality: a systematic review",
    abstract: "Tryptophan supplementation was evaluated for sleep quality in adults. Effects on sleep latency were mixed across studies." },
  { title: "Vitamin D supplementation and sleep: a systematic review",
    abstract: "Vitamin D supplementation was reviewed against sleep disorders and sleep metrics in adults." },
  { title: "Sleep, dietary melatonin supplementation, and COVID-19",
    abstract: "Exogenous melatonin is discussed as an antioxidant during the COVID-19 pandemic. Pediatric cohorts were not analysed." },
];
const KIDS_QS = [
  "does melatonin help kids fall asleep faster",
  "does melatonin help children get to sleep",
  "is melatonin good for my kid at bedtime",
  "what about melatonin for a child who cannot fall asleep",
];
const KIDS_ADMISSION =
  "Therefore, whether sleep latency is shortened by melatonin in pediatric populations cannot be determined from the sources presented here.";
const KIDS_TAUGHT =
  "Melatonin helps many children fall asleep faster, shortening the time to sleep onset by about thirty minutes in the trial in front of us [1], and the review of pediatric trials finds the same direction [2]. The papers say much less about long term safety in children, so that part stays open.";

await test("sky admission openings dodge under every heading variant and plain phrasing", () => {
  for (const q of SKY_QS) {
    for (const heading of SKY_HEADINGS) {
      for (const short of SKY_ADMISSIONS) {
        const answer = wrap(short, heading);
        const v = S.mechanismTeachVerdict(answer, q, SKY_PAPERS);
        assert.equal(v.admissionFirst, true, `${q} | ${heading} | ${short.slice(0, 50)}`);
        assert.equal(v.dodges, true, q);
        const a = S.admissionOpeningVerdict(answer, q, SKY_PAPERS);
        assert.equal(a.admissionFirst, true, q);
        assert.equal(a.dodges, true, q);
        assert.ok(a.supportedPapers >= 1, q);
      }
    }
  }
});

await test("sky taught first under a heading variant stands and reads its facets", () => {
  for (const q of SKY_QS) {
    const answer = wrap(SKY_TAUGHT, SKY_HEADINGS[0]);
    const v = S.mechanismTeachVerdict(answer, q, SKY_PAPERS);
    assert.equal(v.admissionFirst, false, q);
    assert.ok(v.taughtFacets >= 2, `${q} taught ${v.taughtFacets}`);
    assert.equal(v.dodges, false, q);
    assert.equal(S.admissionOpeningVerdict(answer, q, SKY_PAPERS).dodges, false, q);
  }
});

await test("sky admission over an off shelf is honest and stands", () => {
  for (const q of SKY_QS) {
    const answer = wrap(SKY_ADMISSIONS[0], SKY_HEADINGS[0]);
    const a = S.admissionOpeningVerdict(answer, q, SKY_OFF);
    assert.equal(a.admissionFirst, true, q);
    assert.equal(a.supportedPapers, 0, q);
    assert.equal(a.dodges, false, q);
  }
});

await test("kids admission opening dodges when child papers support it, plain phrasings", () => {
  for (const q of KIDS_QS) {
    const answer = wrap(KIDS_ADMISSION);
    const a = S.admissionOpeningVerdict(answer, q, KIDS_PAPERS);
    assert.equal(a.admissionFirst, true, q);
    assert.ok(a.supportedPapers >= 1, `${q} supported ${a.supportedPapers}`);
    assert.equal(a.dodges, true, q);
  }
});

await test("kids admission over the wave seven off shelf is honest and stands", () => {
  for (const q of KIDS_QS) {
    const a = S.admissionOpeningVerdict(wrap(KIDS_ADMISSION), q, KIDS_OFF);
    assert.equal(a.admissionFirst, true, q);
    assert.equal(a.supportedPapers, 0, `${q} supported ${a.supportedPapers}`);
    assert.equal(a.dodges, false, q);
  }
});

await test("kids finding first with a narrow admission after stands", () => {
  for (const q of KIDS_QS) {
    const a = S.admissionOpeningVerdict(wrap(KIDS_TAUGHT), q, KIDS_PAPERS);
    assert.equal(a.dodges, false, q);
  }
});

await test("a negative finding is an answer, not an admission dodge", () => {
  const answer = wrap(
    "Melatonin did not shorten sleep latency in children in these trials, and bedtime resistance did not change [1][2].");
  for (const q of KIDS_QS) {
    assert.equal(S.admissionOpeningVerdict(answer, q, KIDS_PAPERS).dodges, false, q);
  }
});

await test("the race score pays for a supported admission opening", () => {
  const skyDodge = S.scoreAnswerQuality(wrap(SKY_ADMISSIONS[0], SKY_HEADINGS[0]),
    SKY_QS[0], { papers: SKY_PAPERS });
  const skyTaught = S.scoreAnswerQuality(wrap(SKY_TAUGHT, SKY_HEADINGS[0]),
    SKY_QS[0], { papers: SKY_PAPERS });
  assert.ok(skyTaught > skyDodge, `sky taught ${skyTaught} dodge ${skyDodge}`);
  const kidsDodge = S.scoreAnswerQuality(wrap(KIDS_ADMISSION),
    KIDS_QS[0], { papers: KIDS_PAPERS });
  const kidsTaught = S.scoreAnswerQuality(wrap(KIDS_TAUGHT),
    KIDS_QS[0], { papers: KIDS_PAPERS });
  assert.ok(kidsTaught > kidsDodge, `kids taught ${kidsTaught} dodge ${kidsDodge}`);
  const kidsHonest = S.scoreAnswerQuality(wrap(KIDS_ADMISSION),
    KIDS_QS[0], { papers: KIDS_OFF });
  assert.ok(kidsHonest >= kidsDodge,
    `honest ${kidsHonest} should not pay under supported dodge ${kidsDodge}`);
});

await test("the retry line names the fault and orders mechanism or finding first", () => {
  assert.equal(typeof S.admissionOpeningRetryLine, "function");
  const line = S.admissionOpeningRetryLine(
    S.admissionOpeningVerdict(wrap(KIDS_ADMISSION), KIDS_QS[0], KIDS_PAPERS));
  assert.match(line, /admission/i);
  assert.match(line, /first sentence/i);
  assert.match(line, /mechanism|finding/i);
  assert.match(line, /after/i);
  assert.match(line, /truly miss|do not cover/i);
  assert.ok(!/[-‐-―]/.test(line), "retry line carries a dash character");
});

await test("the dodge retry race reads the general verdict and rejects a repeat dodge", () => {
  assert.match(src, /admissionOpeningVerdict\(answer, judgingQuery, evidencePapers\)/);
  assert.match(src, /admissionOpeningVerdict\(retryProcessed, judgingQuery, evidencePapers\)/);
  assert.match(src, /admissionOpeningRetryLine\(/);
});

await test("diagnostics carry the admission opening reading", () => {
  const diag = S.buildRescueDiagnostics({
    query: KIDS_QS[0], searchQuery: KIDS_QS[0],
    dodgeDiag: { applies: false, facetPapers: 0, taughtFacets: 0,
      admissionFirst: true, paperFramed: 0, paperFraming: false,
      admissionTail: false, framingDrift: false, dodges: true,
      retryFired: true, admissionOpening: true, supportedPapers: 2 },
  });
  assert.equal(diag.dodge.admissionOpening, true);
  assert.equal(diag.dodge.supportedPapers, 2);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

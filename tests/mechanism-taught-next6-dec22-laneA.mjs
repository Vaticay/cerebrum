/**
 * Lane A, next6 Dec 22 2026. Mechanism taught rate.
 * Next5 batch: written 7 of 10, mechanism taught in full
 * 0 of 10. The answers opened with what the papers do
 * not cover, then taught comparisons or adjacent findings.
 * Plain why questions on the five bridge topics never
 * read as mechanism shape, so no serving leg got the
 * mechanism first contract, and the quality score had
 * no mechanism term, so a safe admission led summary
 * beat a mechanism answer in the race and never retried.
 *
 * Run with: node tests/mechanism-taught-next6-dec22-laneA.mjs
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

const wrap = (short, body) =>
  "## The short answer\n\n" + short + "\n\n## What the research shows\n\n" + body +
  "\n\n## How solid is this?\n\nThe cited papers carry the claims above.";

const DRILLS = [
  {
    name: "cheese stretchy",
    q: "why does cheese get stretchy when it melts",
    papers: [
      { title: "Casein network structure and stretchability of mozzarella cheese on heating", abstract: "The casein network in mozzarella cheese is a protein network of casein strands joined by calcium crosslinks. On heating, fat melts, crosslinks loosen, and the casein network stretches into long strands." },
      { title: "Microstructure of the casein network in melted cheese", abstract: "Melted cheese stretches because its casein network deforms as aligned protein strands. Heating softens the network and melted fat lubricates the strands, giving stringy extension before fracture." },
    ],
    taught: wrap(
      "Heating loosens the **casein network** as fat melts and calcium crosslinks give way, so casein strands stretch into long strings instead of snapping [1][2]. The protein network stays joined while it extends, which is the stretch you pull from melted cheese [1][2].",
      "Casein strands align as the cheese is pulled, and melted fat lets the strands slide past each other [1][2]."),
    dodge: wrap(
      "The retrieved source material discusses mozzarella made from different milk blends and sensory scores, but it does not directly explain why cheese gets stretchy when it melts [1][2]. Buffalo milk cheese reached a stretch of 52 cm while a blend reached 44 cm [1].",
      "Milk blends changed stretchability, chewiness, and sensory scores in the comparisons [1][2]."),
  },
  {
    name: "foot fall asleep",
    q: "why does your foot fall asleep when you sit on it",
    papers: [
      { title: "Transient paresthesia from nerve compression during prolonged sitting", abstract: "Sitting on a limb compresses a peripheral nerve. Nerve compression blocks signals and then releases them in a burst, producing transient paresthesia, the pins and needles feeling in the foot and leg as sensation returns." },
      { title: "Mechanisms of transient paresthesia after limb compression", abstract: "Transient paresthesia after limb compression reflects ectopic firing in sensory axons as nerve compression is released. The tingling in the foot subsides as conduction normalizes after pressure is removed." },
    ],
    taught: wrap(
      "Sitting on your foot squeezes a nerve, and that **nerve compression** blocks its signals, so the foot goes numb [1][2]. When the pressure comes off, the nerve fires in a burst as sensation returns, and that burst is the pins and needles [1][2].",
      "Transient paresthesia fades once normal nerve conduction resumes [1][2]."),
    dodge: wrap(
      "The retrieved papers discuss numbness and tingling in other conditions, but they do not directly measure why a foot falls asleep when you sit on it [1][2]. Symptoms were reported by many patients in the guidance [1].",
      "Numbness and tingling were common symptoms in the populations studied [1][2]."),
  },
  {
    name: "balloon stick hair",
    q: "why does a balloon stick to your hair after you rub it on your head",
    papers: [
      { title: "Triboelectric charging and electrostatic attraction between rubbed insulators", abstract: "Rubbing a balloon on hair transfers charge by triboelectric charging. The charged balloon then exerts electrostatic attraction on hair strands, so the balloon sticks until the charge leaks away." },
      { title: "Electrostatic attraction of hair to charged polymer surfaces", abstract: "Charged polymer surfaces attracted hair through electrostatic attraction following triboelectric charging by rubbing. Hair strands were drawn toward the charged surface and attraction fell as charge decayed." },
    ],
    taught: wrap(
      "Rubbing moves charge between your hair and the balloon by **triboelectric charging**, leaving the balloon with a static charge [1][2]. That charged balloon pulls on hair strands by **electrostatic attraction**, so the hair lifts and the balloon sticks until the charge leaks away [1][2].",
      "Attraction grows with transferred charge and fades as the charge decays [1][2]."),
    dodge: wrap(
      "The retrieved source material discusses triboelectric charging of treated hair, but it does not directly explain the mechanics of a balloon sticking to hair [1][2]. Surface treatments changed the sign and size of the charge [1].",
      "Quaternary ammonium treatments altered charge generation on hair fibers [1][2]."),
  },
  {
    name: "birds puff up",
    q: "why do birds puff up when it is cold outside",
    papers: [
      { title: "Feather erection and plumage insulation in birds at low temperature", abstract: "In cold air birds raise their feathers by feather erection, thickening the plumage insulation layer. Trapped air in the plumage slows heat loss when ambient temperature falls." },
      { title: "Plumage insulation and feather fluffing in wintering songbirds", abstract: "Wintering songbirds fluff their feathers to increase plumage insulation on cold mornings. Feather erection trapped a thicker layer of still air and reduced heat loss." },
    ],
    taught: wrap(
      "A cold bird raises its feathers by **feather erection**, thickening its **plumage insulation** so a deeper layer of trapped air sits against the body [1][2]. That trapped air slows heat loss, so the bird holds its warmth with less metabolic heat [1][2].",
      "Feather erection increases insulation most when ambient temperature falls [1][2]."),
    dodge: wrap(
      "The retrieved papers do not directly measure the behavioral mechanism of fluffing feathers in response to cold, but they report seasonal plumage insulation and thermal conductance [1][2]. Winter birds showed lower resting metabolic rates [1].",
      "Plumage insulation and thermal conductance changed with season in the species studied [1][2]."),
  },
  {
    name: "shower voice",
    q: "why does your voice sound better in the shower",
    papers: [
      { title: "Bathroom acoustics and room reverberation in small tiled enclosures", abstract: "Bathroom acoustics are shaped by hard tiled walls and a small room volume. Room reverberation and early reflections reinforce the voice while singing, so a singer hears a fuller sound in the shower." },
      { title: "Reverberation time and perceived vocal quality in small rooms", abstract: "Room reverberation changed perceived vocal quality in small reflective rooms. Longer reverberation time increased fullness ratings for singing, and early reflections from hard walls reinforced the voice." },
    ],
    taught: wrap(
      "Hard tiled walls throw your voice back at you, and **room reverberation** in the small enclosure reinforces each note before it dies away [1][2]. Those early reflections fill the sound out, so singing in the shower sounds fuller than singing in a carpeted room [1][2].",
      "Longer reverberation time raised fullness ratings for singing in reflective rooms [1][2]."),
    dodge: wrap(
      "The retrieved papers do not study singing in a shower, but they investigate how room reverberation affects voice quality measurements [1][2]. Some acoustic measures stayed stable across reverberation times [1].",
      "Cepstral peak prominence stayed stable while shimmer changed with reverberation [1][2]."),
  },
];

for (const c of DRILLS) {
  await test(`${c.name}: plain why reads as mechanism teach shape`, () => {
    assert.equal(typeof S.isMechanismTeachQuery, "function",
      "isMechanismTeachQuery is not exported");
    assert.equal(S.isMechanismTeachQuery(c.q), true,
      `not a mechanism teach shape: ${c.q}`);
  });

  await test(`${c.name}: every serving prompt carries mechanism first`, () => {
    const prompts = {
      compact: S.buildCompactSystemPrompt({
        id: "You are Cerebrum. ",
        mechanismShape: S.isMechanismTeachQuery(c.q),
        structure: "STRUCTURE",
      }),
      bulletproof: S.buildBulletproofSystemPrompt({
        id: "You are Cerebrum. ", structure: "STRUCTURE", useEvidence: true,
      }),
      qualityRetry: S.buildQualityRetrySystemPrompt(),
      citationRetry: S.buildCitationRetrySystemPrompt(),
    };
    for (const [leg, prompt] of Object.entries(prompts)) {
      assert.ok(prompt.includes("MECHANISM FIRST"),
        `${leg} prompt has no mechanism first contract`);
      assert.ok(/never open with what the papers do not cover/i.test(prompt),
        `${leg} prompt still allows an admission opening`);
      assert.ok(/citable for that part/i.test(prompt),
        `${leg} prompt still lets the exact scene test kill mechanism papers`);
      assert.ok(!/[-—–]/.test(
        prompt.slice(prompt.indexOf("MECHANISM FIRST"),
          prompt.indexOf("MECHANISM FIRST") + 900)),
        `${leg} mechanism block carries a dash character`);
    }
  });

  await test(`${c.name}: dodge verdict and score punish admission led summary`, () => {
    assert.equal(typeof S.mechanismTeachVerdict, "function",
      "mechanismTeachVerdict is not exported");
    const taught = S.mechanismTeachVerdict(c.taught, c.q, c.papers);
    const dodge = S.mechanismTeachVerdict(c.dodge, c.q, c.papers);
    assert.equal(taught.applies, true, "verdict does not apply on mechanism papers");
    assert.equal(taught.dodges, false,
      `taught answer read as dodge: ${JSON.stringify(taught)}`);
    assert.equal(dodge.dodges, true,
      `admission led answer did not read as dodge: ${JSON.stringify(dodge)}`);
    const taughtScore = S.scoreAnswerQuality(c.taught, c.q, { papers: c.papers });
    const dodgeScore = S.scoreAnswerQuality(c.dodge, c.q, { papers: c.papers });
    assert.ok(taughtScore >= dodgeScore + 15,
      `taught ${taughtScore} did not beat dodge ${dodgeScore} by 15`);
  });
}

await test("control: papers without the mechanism still admit honestly", () => {
  const c = DRILLS[0];
  const offPapers = [
    { title: "Descriptive sensory analysis of pizza cheese", abstract: "Pizza cheese was scored for stretchability and oiliness after cooking. Sensory scores differed by cheese blend." },
    { title: "Quality evaluation of mozzarella from blends of cow and buffalo milk", abstract: "Mozzarella from milk blends was evaluated for sensory scores and chewiness. Blend ratio changed the scores." },
  ];
  const v = S.mechanismTeachVerdict(c.dodge, c.q, offPapers);
  assert.equal(v.applies, false,
    `honest admission penalised with no mechanism papers: ${JSON.stringify(v)}`);
  assert.equal(v.dodges, false);
});

await test("control: small talk stays conversational, no mechanism shape", () => {
  for (const q of ["how are you", "thanks", "tell me a joke"]) {
    assert.equal(S.isConversationalQuery(q), true, `small talk lost: ${q}`);
    assert.equal(S.isMechanismTeachQuery(q), false, `small talk read as mechanism: ${q}`);
  }
});

await test("control: mirror shape untouched by the teach detector", () => {
  assert.equal(S.isMirrorFogShapeQuery("why does the bathroom mirror fog up in the shower"), true);
  assert.equal(S.bridgeMechanismTopic("why does the bathroom mirror fog up in the shower"), null);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

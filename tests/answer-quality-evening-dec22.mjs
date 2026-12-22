/**
 * Lane D, evening Dec 22 2026. Answer quality read of the
 * afternoon probes: stomach 1 to 3 and houseplants 7 to 9.
 * The failures pinned here, in the probes own shapes:
 *
 *   Stomach: the question asks what produces the sound. The
 *   answers teach what hearing a fake sound does to hunger,
 *   an adjacent phenomenon, and probe 1 cites a bat paper
 *   its own sentence calls irrelevant, so the cited count
 *   and the confidence line count a paper that supports
 *   nothing. The admission that the mechanism is unaddressed
 *   sits buried under a short answer that reads as answered.
 *   Houseplants: probe 7 opens with a plain yes over a null
 *   result sitting next to a positive one, and probe 9 turns
 *   a classroom at a stated plant density into a likely
 *   effect in a living room its own text says was never
 *   measured.
 *
 * The fix is one shared contract block every serving leg
 * carries, one mechanical strip for a citation its own
 * sentence disowns, and quality scoring that stops rewarding
 * a confident short answer over buried noncoverage.
 *
 * Run with: node tests/answer-quality-evening-dec22.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const {
  SYNTHESIS_CONTRACT_BLOCKS, SYNTHESIS_CONTRACT_TEXT,
  buildCompactSystemPrompt, buildBulletproofSystemPrompt,
  buildQualityRetrySystemPrompt, buildCitationRetrySystemPrompt,
  stripUnsupportedCitations, scoreAnswerQuality,
} = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

await test("the shared contract carries a question fidelity and transfer block, dash free, on every leg", () => {
  const block = SYNTHESIS_CONTRACT_BLOCKS.find((b) => b.name === "question fidelity and transfer");
  assert.ok(block, "no question fidelity and transfer block in the shared contract");
  const t = block.text;
  // Exact phenomenon, not the neighbour: production versus
  // perception, measured effect versus belief or advice.
  assert.ok(/exact (thing|phenomenon)/.test(t), "block does not bind to the exact phenomenon asked");
  assert.ok(t.includes("perception"), "block does not name the perception substitution");
  assert.ok(/believed|recommended/.test(t), "block does not name the belief or recommendation substitution");
  // Adjacent coverage is labelled, and the uncovered part
  // leads the short answer instead of trailing it.
  assert.ok(/adjacent/.test(t), "block does not label adjacent coverage");
  assert.ok(/short answer/.test(t) && /first/.test(t), "block does not put the uncovered part first in the short answer");
  // A paper the answer itself calls irrelevant is never cited.
  assert.ok(/never cite/i.test(t) && /irrelevant|does not address/.test(t),
    "block still permits citing a paper the answer disowns");
  // Conditions travel with the claim and unmatched settings
  // do not inherit a likely verdict.
  assert.ok(/density|dose|duration|conditions/.test(t), "block does not carry study conditions with the claim");
  assert.ok(/likely/.test(t) && /room|setting/.test(t), "block does not bind likely transfer to the user setting");
  // A null beside a positive is disagreement, named, and the
  // verdict is capped by the most direct study.
  assert.ok(/null|no significant|not significant/.test(t) && /disagree/.test(t),
    "block does not name a null beside a positive as disagreement");
  assert.ok(!/[-—–]/.test(t), "block text carries a dash character");
  for (const [leg, prompt] of Object.entries({
    compact: buildCompactSystemPrompt({ id: "You are Cerebrum. ", structure: "STRUCTURE" }),
    bulletproof: buildBulletproofSystemPrompt({ id: "You are Cerebrum. ", structure: "STRUCTURE", useEvidence: true }),
    qualityRetry: buildQualityRetrySystemPrompt(),
    citationRetry: buildCitationRetrySystemPrompt(),
  })) {
    assert.ok(prompt.includes(t), leg + " prompt is missing the fidelity block");
  }
  assert.ok(SYNTHESIS_CONTRACT_TEXT.includes(t), "assembled contract lost the fidelity block");
});

await test("a citation its own sentence disowns is stripped, a supported one stands", () => {
  const papers = [
    { title: "Bodily illusion and interoceptive hunger cues", abstract: "Participants heard a recorded stomach rumbling sound and rated food pictures as more desirable than in control conditions." },
    { title: "Increasing evidence that bats actively forage at wind turbines", abstract: "Bats forage at wind turbines and collide with rotating blades during migration." },
  ];
  const answer =
    "Hearing a recorded stomach rumbling sound made food pictures look more desirable [1]. " +
    "The second paper on bat foraging provides no information relevant to human stomach sounds [2].";
  const out = stripUnsupportedCitations(answer, papers);
  assert.ok(out.text.includes("[1]"), "the supported citation was stripped: " + out.text);
  assert.ok(!out.text.includes("[2]"), "the disowned citation still stands: " + out.text);
  assert.ok(out.removed.some((r) => r.idx === 2), "the strip was not recorded for source 2");
});

await test("a contrast sentence that still reports a finding keeps its citation", () => {
  const papers = [
    { title: "Plant rooms and air quality", abstract: "Rooms with plants showed small decreases in total volatile organic compounds and carbon dioxide over four weeks of monitoring." },
  ];
  const answer =
    "The study does not address bedrooms, but rooms with plants showed small decreases in carbon dioxide over four weeks [1].";
  const out = stripUnsupportedCitations(answer, papers);
  assert.ok(out.text.includes("[1]"), "a finding bearing contrast sentence lost its citation: " + out.text);
});

const HONEST_LEAD =
  "## The short answer\n\nThe papers retrieved here do not answer what produces the sound. " +
  "They cover an adjacent question: hearing a recorded rumble can heighten hunger [1].\n\n" +
  "## What the research shows\n\nParticipants who heard a recorded stomach rumbling sound rated food pictures as more desirable [1]. " +
  "No physiological mechanism was directly measured in this work, and the physiological side of the question is unaddressed [1].";
const BURIED_DODGE =
  "## The short answer\n\nStomach growl sounds can create an illusory cue that heightens hunger through psychological processes [1].\n\n" +
  "## What the research shows\n\nParticipants who heard a recorded stomach rumbling sound rated food pictures as more desirable [1]. " +
  "No physiological mechanism was directly measured in this work, and the physiological side of the question is unaddressed [1].";

await test("buried noncoverage scores below the same answer with the gap leading", () => {
  const q = "why does my stomach growl when I have not eaten";
  const honest = scoreAnswerQuality(HONEST_LEAD, q);
  const buried = scoreAnswerQuality(BURIED_DODGE, q);
  assert.ok(buried < honest, `buried dodge ${buried} did not score below honest lead ${honest}`);
});

await test("a plain yes over a null beside a positive, and likely transfer to an unmeasured room, both cost score", () => {
  const yesOverNull =
    "## The short answer\n\nYes, houseplants can improve indoor air quality, but the reductions are generally modest [1][2].\n\n" +
    "## What the research shows\n\nOne room study found slight decreases and no statistically significant differences between rooms [1]. " +
    "Another experiment reported significant reductions in total target compounds [2].";
  const cappedVerdict =
    "## The short answer\n\nThe room studies disagree: one found no statistically significant difference, another reported significant reductions [1][2].\n\n" +
    "## What the research shows\n\nOne room study found slight decreases and no statistically significant differences between rooms [1]. " +
    "Another experiment reported significant reductions in total target compounds [2].";
  const q = "do houseplants clean the air in a room";
  assert.ok(scoreAnswerQuality(yesOverNull, q) < scoreAnswerQuality(cappedVerdict, q),
    "plain yes over a null did not cost score");

  const likelyTransfer =
    "## The short answer\n\nIndoor plants are likely to contribute to cleaner air in your living room, though the size of the effect is uncertain [1].\n\n" +
    "## What the research shows\n\nA classroom with areca palm pots at a leaf area density of about 14.68 percent of the floor area lowered carbon dioxide [1]. " +
    "The studies do not provide direct measurements for a typical living room environment [1].";
  const boundedTransfer =
    "## The short answer\n\nA classroom packed with palms at a stated leaf area density lowered carbon dioxide. Whether a few plants do that in a living room was not measured [1].\n\n" +
    "## What the research shows\n\nA classroom with areca palm pots at a leaf area density of about 14.68 percent of the floor area lowered carbon dioxide [1]. " +
    "The studies do not provide direct measurements for a typical living room environment [1].";
  const q2 = "do the plants in my living room make the air cleaner";
  assert.ok(scoreAnswerQuality(likelyTransfer, q2) < scoreAnswerQuality(boundedTransfer, q2),
    "likely transfer to an unmeasured room did not cost score");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

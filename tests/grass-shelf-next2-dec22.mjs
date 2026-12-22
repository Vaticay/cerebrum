/**
 * Lane 2, next2 Dec 22 2026. Grass shelf death, live q10 on
 * production 5a04a3d: gathered 34, shelf 6, finalList 0,
 * cited 0, databasesAnswered 6. The shelf held the exact
 * literature, a green leaf volatiles review and a Zea mays
 * green leaf volatiles paper. The second died at the
 * constraint filter, which never consults the phrase concept
 * group the question names, and the first died in the
 * programmatic passes touching only 1 of 4 resolved concept
 * groups. Those 4 groups were the curated grass group plus
 * fallback singleton groups for yard, strong, and right, and
 * yard, the scene word, was identified as the subject, while
 * smell, a real concept with no group, counted for nothing.
 * The structured query ANDed smell, right, and strong on top
 * of the grass group.
 *
 * Papers below carry the live shelf titles. Abstracts are in
 * the shape the field writes, mechanism words included, and
 * deliberately carry no yard, right, or strong, the live
 * shape that died. Run with:
 * node tests/grass-shelf-next2-dec22.mjs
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
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const Q = "Why does the yard smell so strong right after the grass is cut?";
// The exact fallback groups the live payload recorded.
const dyn = S.buildDynLookup([
  { term: "strong", alternates: ["strongs"] },
  { term: "right", alternates: [] },
  { term: "yard", alternates: [] },
]);

const ON = [
  {
    title: "How and why plants came to smell green: the origins, biosynthesis, and roles of green leaf volatiles",
    abstract: "Green leaf volatiles are released within seconds when leaf tissue is damaged. Enzymes cleave membrane fatty acids into six carbon aldehydes and alcohols, including hexenal and cis 3 hexenol, and this burst of volatile compounds is the smell of freshly cut grass. The compounds also signal neighbouring plants and attract enemies of herbivores.",
    relevance: 74, topicalScore: 66, year: 2023, citations: 40,
  },
  {
    title: "Emission of Herbivore-induced Volatiles in Absence of a Herbivore - Response of Zea mays to Green Leaf Volatiles and Terpenoids",
    abstract: "Maize plants exposed to green leaf volatiles emitted volatile terpenoids even without herbivore feeding. Damaged leaf tissue releases green leaf volatiles from fatty acid precursors, and neighbouring plants perceive these airborne compounds and prime their defences.",
    relevance: 70, topicalScore: 62, year: 2009, citations: 90,
  },
];
const OFF = [
  {
    title: "Olfactory preference in chemical host plant recognition by male and female click beetles and its implications for pest management",
    abstract: "Click beetles oriented toward host plant odours in olfactometer assays. Antennal responses differed between males and females, and synthetic lures are discussed for pest monitoring.",
    relevance: 63, topicalScore: 52, year: 2021, citations: 8,
  },
  {
    title: "The smell of polluted leisure in the Anthropocene: a qualitative arts-based approach to studying sport, eco-emotions, the",
    abstract: "A qualitative arts based study of sport and leisure near polluted water, using smell walks and interviews about eco emotions and place attachment.",
    relevance: 61, topicalScore: 50, year: 2024, citations: 2,
  },
  {
    title: "Right there in the front yard?",
    abstract: "An essay on front yards, neighbourhood memory, and the smell of summer evenings in the American South, with grass, porches, and family stories.",
    relevance: 60, topicalScore: 48, year: 2021, citations: 2,
  },
];

await test("constraint filter keeps the green leaf volatiles paper with no literal constraint words", () => {
  const analysis = S.analyzeQuery(Q);
  for (const p of ON) {
    const v = S.verifyPaperConstraints(p, analysis);
    assert.notEqual(v.verdict, "off-topic", `${p.title} judged off-topic: ${v.explanation}`);
  }
});

await test("subject is the grass concept, not the yard scene word", () => {
  const groups = S.gateConceptGroups(Q, dyn);
  const subject = S.subjectConceptGroup(Q, groups, dyn);
  assert.ok(subject && subject.has("green leaf volatiles"),
    `subject is ${subject ? [...subject].join("|") : "null"}`);
  const flat = groups.map((g) => [...g].join("|"));
  assert.ok(!flat.some((g) => g === "yard" || g === "right" || g === "strong|strongs"),
    `fallback singleton groups still gate: ${JSON.stringify(flat)}`);
});

await test("programmatic passes keep both green leaf volatiles papers and drop the live off shapes", () => {
  const kept = S.programmaticValidationPasses(Q, [...ON, ...OFF].map((p) => ({ ...p })), dyn)
    .map((p) => p.title);
  for (const p of ON) assert.ok(kept.includes(p.title), `on paper dropped: ${p.title} in ${JSON.stringify(kept)}`);
  for (const p of OFF) assert.ok(!kept.includes(p.title), `off paper kept: ${p.title}`);
});

await test("both green leaf volatiles papers are citable, off shapes are not", () => {
  const shelf = S.programmaticValidationPasses(Q, [...ON, ...OFF].map((p) => ({ ...p })), dyn);
  const ctx = S.conceptGateContext(shelf, Q, dyn);
  const citable = shelf.filter((p, i) => S.paperIsCitable(p, i + 1, ctx)).map((p) => p.title);
  for (const p of ON) assert.ok(citable.includes(p.title), `on paper not citable: ${p.title} in ${JSON.stringify(citable)}`);
  for (const p of OFF) assert.ok(!citable.includes(p.title), `off paper citable: ${p.title}`);
  const std = S.citationGateStandard(Q, dyn);
  for (const p of OFF) assert.ok(!S.paperClearsCitationGate(p, std), `off paper clears gate: ${p.title}`);
});

await test("structured query carries the field name without ANDing right and strong", () => {
  const sq = S.buildStructuredQuery(Q, dyn).toLowerCase();
  assert.ok(sq.includes("green leaf volatiles"), `no field name in structured query: ${sq}`);
  assert.ok(!/and \(?right\)?\b/.test(sq), `right still a required rung: ${sq}`);
  assert.ok(!/and \(strong/.test(sq), `strong still a required rung: ${sq}`);
});

await test("controls: creatine subject and collision questions unchanged in shape", () => {
  const creatine = "does creatine make your hair fall out";
  const cdyn = S.buildDynLookup(S.buildDeterministicFallbackGroups(creatine, S.centralContentTerms(creatine)));
  const cgroups = S.gateConceptGroups(creatine, cdyn);
  const csubject = S.subjectConceptGroup(creatine, cgroups, cdyn);
  assert.ok(csubject && csubject.has("creatine"),
    `creatine subject lost: ${csubject ? [...csubject].join("|") : "null"}`);
  const thunder = "why does thunder rumble after lightning";
  assert.ok(!S.phraseConceptBridgeTerms(thunder, null, []).includes("green leaf volatile"),
    "thunder bridged to green leaf volatile");
  const honey = "does putting honey on a cut help it heal";
  const hdyn = S.buildDynLookup(S.buildDeterministicFallbackGroups(honey, S.centralContentTerms(honey)));
  const hsubject = S.subjectConceptGroup(honey, S.gateConceptGroups(honey, hdyn), hdyn);
  assert.ok(hsubject && hsubject.has("honey"),
    `honey subject lost: ${hsubject ? [...hsubject].join("|") : "null"}`);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Evening wave Dec 16 2026, lane B pins. Item 6 from the afternoon
 * claim hunt: Check a claim lost its verdict structure on every
 * degraded serving leg. The bulletproof wave passed the plain
 * explain structure, both retry builders carried no mode structure
 * at all, and the extractive builder never saw the mode, so a
 * verify request silently got an explain answer exactly when the
 * fleet was weakest.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const {
  buildExtractiveSynthesis,
  buildQualityRetrySystemPrompt,
  buildCitationRetrySystemPrompt,
  CITATION_DEPTH_FLOOR_TEXT,
} = await import(join(root, "functions/api/search.js"));
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("ok   " + name);
  } catch (e) {
    failures.push(name);
    console.log("FAIL " + name + "\n     " + String((e && e.message) || e));
  }
}

const VERIFY_STRUCTURE =
  "## The verdict\n" +
  "## What supports it\n" +
  "## What argues against it\n" +
  "## How confident to be\n";

const coffeePapers = (extra = [{}, {}, {}]) => [
  {
    title: "Coffee intake and heart disease risk in adults",
    journal: "J Test", year: 2022, relevance: 90, ...extra[0],
    abstract:
      "Coffee intake was associated with a 12% higher risk of heart disease among 4200 adults followed for 9 years. " +
      "The association remained after adjustment for smoking and blood pressure in the full cohort.",
  },
  {
    title: "Coffee consumption and cardiovascular outcomes",
    journal: "J Test", year: 2021, relevance: 88, ...extra[1],
    abstract:
      "Daily coffee consumption showed no significant association with heart disease risk in 6100 participants. " +
      "Risk estimates were near 1.0 across intake groups during 11 years of follow up.",
  },
  {
    title: "Caffeine, coffee and coronary risk",
    journal: "J Test", year: 2020, relevance: 86, ...extra[2],
    abstract:
      "Higher coffee intake correlated with lower coronary heart disease incidence in women drinking 3 cups daily. " +
      "The reduction reached 18% compared with nondrinkers in adjusted models.",
  },
];
const CLAIM = "Does coffee raise heart disease risk";

await test("bulletproof call passes the active mode structure, not the plain explain one", () => {
  assert.match(src, /buildBulletproofSystemPrompt\(\{\s*\n?\s*id: ID, structure: ACTIVE_STRUCTURE,/,
    "wave 3 still receives plain STRUCTURE");
  assert.doesNotMatch(src, /buildBulletproofSystemPrompt\(\{\s*\n?\s*id: ID, structure: STRUCTURE,/,
    "wave 3 still receives plain STRUCTURE");
});

await test("quality retry builder carries the mode structure it is handed", () => {
  const prompt = buildQualityRetrySystemPrompt({ structure: VERIFY_STRUCTURE });
  assert.ok(prompt.includes("## The verdict"), "quality retry lost the verdict section");
  assert.ok(prompt.includes("## What supports it"), "quality retry lost the supports section");
  assert.ok(prompt.includes("## What argues against it"), "quality retry lost the against section");
  assert.ok(prompt.includes(CITATION_DEPTH_FLOOR_TEXT), "quality retry lost the shared contract");
});

await test("citation retry builder carries the mode structure it is handed", () => {
  const prompt = buildCitationRetrySystemPrompt({ structure: VERIFY_STRUCTURE });
  assert.ok(prompt.includes("## The verdict"), "citation retry lost the verdict section");
  assert.ok(prompt.includes("## What supports it"), "citation retry lost the supports section");
  assert.ok(prompt.includes("## What argues against it"), "citation retry lost the against section");
  assert.ok(prompt.includes(CITATION_DEPTH_FLOOR_TEXT), "citation retry lost the shared contract");
});

await test("both retry builders still build with no argument", () => {
  assert.ok(buildQualityRetrySystemPrompt().includes(CITATION_DEPTH_FLOOR_TEXT));
  assert.ok(buildCitationRetrySystemPrompt().includes(CITATION_DEPTH_FLOOR_TEXT));
});

await test("handler hands the active structure to both retry builders", () => {
  assert.ok(src.includes("buildQualityRetrySystemPrompt({ structure: ACTIVE_STRUCTURE })"),
    "quality retry call site does not pass ACTIVE_STRUCTURE");
  // 2026-12-22, afternoon retrieval gaps: the citation retry
  // rides the compact messages, whose system prompt already
  // carries the active structure, instead of rebuilding a
  // larger full evidence prompt the legs had already refused.
  assert.ok(src.includes("buildCitationRetryMessages(compactMessages"),
    "citation retry does not ride the compact messages");
});

await test("every extractive call site passes the mode in ctx", () => {
  const calls = [...src.matchAll(/const ext\w* = buildExtractiveSynthesis\(/g)];
  assert.ok(calls.length >= 2, "expected the extractive call sites, found " + calls.length);
  for (const call of calls) {
    const block = src.slice(call.index, src.indexOf("});", call.index));
    assert.match(block, /(^|[\s{,])mode(,|\s)/,
      "an extractive call site passes no mode in ctx: " + block.slice(0, 120));
  }
});

await test("verify extractive opens by naming that no verdict could be written", () => {
  const md = buildExtractiveSynthesis(coffeePapers(), [], { query: CLAIM, mode: "verify" });
  assert.ok(md, "expected markdown output");
  assert.ok(md.startsWith("## The verdict\n"), "verify extractive does not open on the verdict heading:\n" + md.slice(0, 200));
  const firstProse = md.split("\n").find((l) => l.trim() && !l.startsWith("#"));
  assert.match(firstProse, /^No verdict could be written/,
    "first prose line does not name the missing verdict: " + firstProse);
  assert.doesNotMatch(md, /^## Summary$/m, "explain Summary heading survived in verify mode");
  assert.doesNotMatch(md, /^## What the research shows$/m, "explain research heading survived in verify mode");
});

await test("verify extractive with no known stance groups excerpts neutrally", () => {
  const md = buildExtractiveSynthesis(coffeePapers(), [], { query: CLAIM, mode: "verify" });
  assert.ok(md.includes("## What the papers say"), "no neutral excerpt grouping:\n" + md);
  assert.doesNotMatch(md, /^## What supports it$/m,
    "supports heading printed with no stance known");
  assert.doesNotMatch(md, /^## What argues against it$/m,
    "argues against heading printed with no stance known");
  assert.match(md, /which side each paper takes on the claim is not known/,
    "neutral grouping does not say why it is neutral");
  assert.match(md, /\[1\]/, "excerpts lost their citations");
  assert.match(md, /12%/, "the supporting direction excerpt is missing");
  assert.match(md, /no significant association/, "the null direction excerpt is missing");
});

await test("verify extractive groups under supports and argues against only where stance is known", () => {
  const md = buildExtractiveSynthesis(
    coffeePapers([{ stance: "supporting" }, {}, { stance: "contradicting" }]),
    [],
    { query: CLAIM, mode: "verify" }
  );
  const supportsAt = md.indexOf("## What supports it");
  const againstAt = md.indexOf("## What argues against it");
  assert.ok(supportsAt >= 0, "known supporting stance got no supports heading:\n" + md);
  assert.ok(againstAt > supportsAt, "known contradicting stance got no argues against heading:\n" + md);
  const supportsBlock = md.slice(supportsAt, againstAt);
  assert.match(supportsBlock, /12%/, "supporting excerpt is not under the supports heading");
  assert.doesNotMatch(supportsBlock, /lower coronary/, "contradicting excerpt leaked into supports");
  const afterAgainst = md.slice(againstAt);
  assert.match(afterAgainst, /lower coronary/, "contradicting excerpt is not under the against heading");
  // The paper with no known stance stays in the neutral grouping,
  // never sorted into a side it was not known to take.
  const neutralAt = md.indexOf("## What the papers say");
  assert.ok(neutralAt > againstAt, "unknown stance paper got no neutral grouping:\n" + md);
  assert.match(md.slice(neutralAt), /no significant association/,
    "unknown stance excerpt is not in the neutral grouping");
});

await test("verify extractive keeps the confidence section under the verdict name", () => {
  const md = buildExtractiveSynthesis(coffeePapers(), [], { query: CLAIM, mode: "verify" });
  assert.ok(md.includes("## How confident to be"), "no confidence heading in verify mode:\n" + md);
  assert.doesNotMatch(md, /^## How solid is this\?$/m, "explain confidence heading survived in verify mode");
});

await test("explain extractive is unchanged by the verify work", () => {
  const md = buildExtractiveSynthesis(coffeePapers(), [], { query: CLAIM, mode: "explain" });
  assert.ok(md.startsWith("## Summary\n"), "explain opening changed:\n" + md.slice(0, 200));
  assert.ok(md.includes("## What the research shows"), "explain research heading changed");
  assert.ok(md.includes("## How solid is this?"), "explain confidence heading changed");
  assert.doesNotMatch(md, /No verdict could be written/, "verify opening leaked into explain mode");
});

await test("verify extractive weak shelf still opens by naming the missing verdict", () => {
  const md = buildExtractiveSynthesis(
    [{ title: "Something unrelated entirely", abstract: "" }],
    [],
    { query: CLAIM, mode: "verify" }
  );
  assert.ok(md, "expected markdown output");
  assert.ok(md.startsWith("## The verdict\n"), "weak verify answer does not open on the verdict heading:\n" + md.slice(0, 200));
  const firstProse = md.split("\n").find((l) => l.trim() && !l.startsWith("#"));
  assert.match(firstProse, /^No verdict could be written/,
    "weak verify first prose line does not name the missing verdict: " + firstProse);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

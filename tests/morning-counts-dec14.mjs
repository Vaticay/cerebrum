/**
 * Morning counts, Dec 14 2026.
 *
 * Lane 2 ranked thirteen proven count defects: surfaces counting
 * further reading as cited, gaps reading the pool under a cited
 * label and going stale after the binders, a cached divided
 * verdict keeping side counts its payload cannot prove, and
 * singular grammar slips on the answer surface. These pins cover
 * each item at the counts that prove it. Server builders run for
 * real. Client templates are pinned in source, the house pattern
 * for JSX that no builder exports.
 *
 * Run with: node tests/morning-counts-dec14.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildEvidenceGaps,
  buildDisagreementVerdict,
  buildExtractiveSynthesis,
  buildCachedServeTrust,
  settleCachedDividedVerdict,
  confidenceLineText,
  verifyExtractiveAlignment,
} from "../functions/api/search.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const search = readFileSync(join(root, "functions/api/search.js"), "utf8");

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const sliceBetween = (src, start, end) => {
  const a = src.indexOf(start);
  const b = src.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, "slice anchors missing: " + start);
  return src.slice(a, b);
};

// Item 1: the consensus meter counts cited papers only.
test("item 1 consensus meter skips further reading", () => {
  const meter = sliceBetween(app, "function ConsensusMeter", "/* ── Nova on the search surface");
  assert.ok(meter.includes("if (s && s.uncited) return;"),
    "meter still walks further reading into the stance buckets");
});

// Item 2: gaps read the cited set, and rebuild after the binders.
const CITED_OLD = {
  title: "Old cited paper",
  abstract: "A real abstract about the topic with enough words to count as usable here.",
  year: 2015,
};
const POOL = [
  CITED_OLD,
  { title: "New uncited paper", abstract: "word ".repeat(30), year: 2026 },
  { title: "Uncited paper with no abstract", year: 2024 },
];

test("item 2 gaps name the cited set, never the pool", () => {
  const gaps = buildEvidenceGaps({
    papers: POOL, citedPapers: [CITED_OLD], sourcesQueried: null,
    relevanceGatedOut: 0, citedCount: 1,
  });
  assert.ok(gaps.some((g) => g.includes("The answer rests on a single source")),
    "single source gap missing: " + JSON.stringify(gaps));
  assert.ok(gaps.some((g) => g.includes("The newest cited source is from 2015")),
    "uncited 2026 paper still suppresses the aging cited line: " + JSON.stringify(gaps));
  assert.ok(!gaps.some((g) => g.includes("no accessible abstract")),
    "uncited abstractless paper still wears a cited label: " + JSON.stringify(gaps));
});

test("item 2 gaps follow the cited set down to one and to zero", () => {
  const two = buildEvidenceGaps({
    papers: POOL, citedPapers: [CITED_OLD, POOL[1]], sourcesQueried: null,
    relevanceGatedOut: 0, citedCount: 2,
  });
  assert.ok(!two.some((g) => g.includes("rests on a single source")),
    "two cited papers read as single source: " + JSON.stringify(two));
  const zero = buildEvidenceGaps({
    papers: POOL, citedPapers: [], sourcesQueried: null,
    relevanceGatedOut: 0, citedCount: 0,
  });
  assert.ok(!zero.some((g) => g.includes("single source")),
    "single source gap stands over no cited source: " + JSON.stringify(zero));
  assert.ok(!zero.some((g) => g.includes("newest cited source")),
    "cited year line stands over no cited source: " + JSON.stringify(zero));
});

test("item 2 a cited count without the cited set stays silent on cited lines", () => {
  const gaps = buildEvidenceGaps({
    papers: POOL, sourcesQueried: null, relevanceGatedOut: 0, citedCount: 1,
  });
  assert.ok(gaps.some((g) => g.includes("The answer rests on a single source")),
    "single source gap missing: " + JSON.stringify(gaps));
  assert.ok(!gaps.some((g) => g.includes("newest cited source") || g.includes("no accessible abstract")),
    "pool read under a cited label: " + JSON.stringify(gaps));
});

test("item 2 pipeline rebuilds gaps after the binders", () => {
  assert.ok(search.includes("citedPapers: citedEvidencePapers"),
    "pipeline does not pass the cited set to the gaps builder");
  const confidenceLast = search.indexOf("CONFIDENCE LAST (2026-10-23");
  const gapsLast = search.indexOf("GAPS LAST (Dec 14 2026)");
  const cacheWrite = search.indexOf("// ---- CACHE WRITE (D1) ----");
  assert.ok(confidenceLast > 0 && gapsLast > confidenceLast && cacheWrite > gapsLast,
    "gaps rebuild does not stand after the final cited set settles");
});

// Item 3: the single source warning keys on the cited count.
test("item 3 single source warning keys on cited count at every site", () => {
  const keyFigures = sliceBetween(app, "function KeyFigures", "/* ── VerdictReadout: DEPRECATED");
  assert.ok(keyFigures.includes("const singleSourceLine = citedOnlyTotal === 1"),
    "header warning still keys on the merged list");
  const warnings = app.split("{zoteroCitedCount === 1 && (").length - 1;
  assert.equal(warnings, 2, "bibliography warnings do not both key on the cited count");
  assert.ok(!app.includes("{sources.length === 1 && ("),
    "a bibliography warning still keys on total sources");
});

// Item 4: cached divided sides the payload cannot prove drop.
const STALE_SUMMARY = "The cited sources genuinely split on 2 points. 3 cited sources appear on one side of those points and 2 on the other. Both sides are cited below.";

test("item 4 stale cached sides drop to a count free split line", () => {
  const settled = settleCachedDividedVerdict(
    { status: "divided", conflictCount: 2, sides: { a: 3, b: 2 }, summary: STALE_SUMMARY }, 3);
  assert.equal(settled.status, "divided");
  assert.deepEqual(settled.sides, { a: 0, b: 0 });
  assert.equal(settled.summary, "The cited sources genuinely split on 2 points.");
  const line = confidenceLineText("moderate", {
    n: 3, status: "divided", sides: { a: 3, b: 2 }, conflictCount: 2,
    capReasons: [], supClause: "",
  });
  assert.equal(line,
    "Moderate confidence: the cited sources genuinely split on 2 points. Treat conclusions as provisional.");
});

test("item 4 proven cached sides stand, plural wording untouched", () => {
  const summary = "The cited sources genuinely split on 2 points. 2 cited sources appear on one side of those points and 1 on the other. Both sides are cited below.";
  const verdict = { status: "divided", conflictCount: 2, sides: { a: 2, b: 1 }, summary };
  assert.equal(settleCachedDividedVerdict(verdict, 3), verdict);
  const line = confidenceLineText("moderate", {
    n: 3, status: "divided", sides: { a: 2, b: 1 }, conflictCount: 2,
    capReasons: [], supClause: "",
  });
  assert.equal(line,
    "Moderate confidence: the cited sources split on 2 points: 2 cited sources appear on one side and 1 on the other. Treat conclusions as provisional.");
});

test("item 4 cached serve ships no stale side counts in verdict, line, or body", () => {
  const trust = buildCachedServeTrust({
    answer: "Body [1][2][3]. " + STALE_SUMMARY,
    sources: [
      { title: "One", abstract: "alpha beta gamma" },
      { title: "Two", abstract: "delta epsilon zeta" },
      { title: "Three", abstract: "eta theta iota" },
    ],
    question: "does x cause y",
    synthesisMode: "ai",
    disagreementVerdict: { status: "divided", conflictCount: 2, sides: { a: 3, b: 2 }, summary: STALE_SUMMARY },
  });
  assert.equal(trust.disagreementVerdict.summary, "The cited sources genuinely split on 2 points.");
  assert.ok(!trust.answer.includes("3 cited sources appear"), "stale sides in cached body: " + trust.answer);
  assert.ok(!trust.confidence.line.includes("on one side"), "stale sides in confidence line: " + trust.confidence.line);
});

test("item 4 divided over fewer than two cited rebuilds, no index pairs claim no sides", () => {
  const settled = settleCachedDividedVerdict(
    { status: "divided", conflictCount: 1, sides: { a: 1, b: 1 }, summary: "stale" }, 1);
  assert.equal(settled.status, "thin");
  assert.ok(settled.summary.includes("only 1 cited source"), settled.summary);
  const noIdx = buildDisagreementVerdict([{ claimA: "x", claimB: "y" }], 3);
  assert.deepEqual(noIdx.sides, { a: 0, b: 0 });
  assert.equal(noIdx.summary, "The cited sources genuinely split on one point.");
  const named = buildDisagreementVerdict([{ idxA: 1, idxB: 2 }], 3);
  assert.equal(named.summary,
    "The cited sources genuinely split on one point. 1 cited source appears on one side of it and 1 on the other. Both sides are cited below.");
});

// Item 5: compare line verb at one study.
test("item 5 compare line underpins at one study", () => {
  assert.ok(app.includes('underpin{compareParts.cited.length === 1 ? "s" : ""} this answer'),
    "compare verb still plural at one study");
});

// Item 6: extractive uncited gap at one and two.
test("item 6 extractive gap agrees at one uncited paper, plural untouched", () => {
  const mk = (i) => ({
    title: "Study " + i + " on soil moisture and plant growth",
    abstract: "Soil moisture shaped plant growth in trial " + i + ". Plants with steady moisture grew taller than dry controls over eight weeks of careful measurement in the greenhouse.",
    year: 2020 + i, journal: "Journal of Soil", authors: "Doe J", relevance: 80,
  });
  const papers = (n) => Array.from({ length: n }, (_, i) => mk(i + 1));
  const six = buildExtractiveSynthesis(papers(6), [], { answerLength: "short" });
  assert.ok(!six.includes("relevant papers"), "uncited line built at zero uncited");
  const seven = buildExtractiveSynthesis(papers(7), [], { answerLength: "short" });
  assert.ok(seven.includes("1 of the 7 relevant papers isn't cited in this summary. It is listed for further reading."),
    "singular extractive gap wrong");
  const eight = buildExtractiveSynthesis(papers(8), [], { answerLength: "short" });
  assert.ok(eight.includes("2 of the 8 relevant papers aren't cited in this summary. They are listed for further reading."),
    "plural extractive gap changed");
});

// Item 7: claim note verb at one listed source.
test("item 7 claim note is listed at one source, are at zero and two", () => {
  const note = (n, cite) => verifyExtractiveAlignment(
    "## Summary\n\nA long enough claim sentence that cites a missing source for checking [" + cite + "].",
    Array.from({ length: n }, (_, i) => ({ title: "Paper " + i, abstract: "alpha" })),
  ).claims[0].note;
  assert.equal(note(0, 1), "Cites source [1], but only 0 sources are listed.");
  assert.equal(note(1, 2), "Cites source [2], but only 1 source is listed.");
  assert.equal(note(2, 3), "Cites source [3], but only 2 sources are listed.");
});

// Item 8: constraint reason verb at one partial match. The branch
// is guarded by allMiss, which today implies no partial papers,
// so the template itself is pinned in source.
test("item 8 constraint reason mentions at one partial match", () => {
  assert.ok(search.includes('(verification.partial === 1 ? " mentions" : " mention")'),
    "constraint verb still plural at one partial match");
});

// Item 9: withheld pronoun at one.
test("item 9 withheld line it at one, they at two, none at zero", () => {
  const at = (gated) => buildEvidenceGaps({
    papers: POOL, citedPapers: POOL, sourcesQueried: null,
    relevanceGatedOut: gated, citedCount: 3,
  });
  assert.ok(!at(0).some((g) => g.includes("withheld")), "withheld line built at zero");
  assert.ok(at(1).includes("1 more paper was found but withheld: it didn't clear the relevance bar for this question."),
    "singular withheld line wrong: " + JSON.stringify(at(1)));
  assert.ok(at(2).includes("2 more papers were found but withheld: they didn't clear the relevance bar for this question."),
    "plural withheld line changed: " + JSON.stringify(at(2)));
});

// Item 10: bibliography hidden noun at one source.
test("item 10 hidden bibliography line source at one", () => {
  assert.ok(app.includes('{sources.length} source{sources.length === 1 ? "" : "s"} · {citedIdx.size} cited in this answer.'),
    "hidden bibliography noun still plural at one");
});

// Item 11: answer ready status noun at one cited source.
test("item 11 answer ready source at one cited", () => {
  assert.ok(app.includes('return `Answer ready. ${citedReady} source${citedReady === 1 ? "" : "s"} cited.`;'),
    "answer ready noun still plural at one");
});

// Item 12: Zotero dialog and receipt at one, zero honest.
test("item 12 Zotero dialog and receipt agree at one, zero refuses in words", () => {
  assert.ok(app.includes('"Send this 1 cited source to your Zotero library.'),
    "dialog still plural at one");
  assert.ok(app.includes("`Send these ${zoteroCitedCount} cited sources to your Zotero library."),
    "plural dialog wording changed");
  assert.ok(app.includes('"Nothing to send yet. Exports cover the papers this answer cites, and this answer cites none."'),
    "dialog still offers to send nothing at zero");
  assert.ok(app.includes('setZMsg(`Saved ${citedOnly.length} cited item${citedOnly.length === 1 ? "" : "s"}.`);'),
    "receipt still plural at one");
});

// Item 13: citation sentence counts at one.
test("item 13 citing paper and citation singular at one", () => {
  assert.ok(app.includes('citing paper{Number(stmt.citingPapers) === 1 ? "" : "s"}'),
    "citing papers noun still plural at one");
  assert.ok(app.includes('citation{Number(stmt.totalCitations) === 1 ? "" : "s"} Semantic Scholar lists'),
    "citations noun still plural at one");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Afternoon grammar, Dec 14 2026.
 *
 * Lane 2 items 14 to 21: singular grammar at one on the no
 * results, coverage, today, import, library, and aria surfaces,
 * confidence factor strings, and dash words in summary, quota,
 * and label templates. Server builders run for real. Client
 * templates are pinned in source, the house pattern for JSX
 * that no builder exports.
 *
 * Run with: node tests/afternoon-grammar-dec14.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  retrievalStrategiesTried,
  buildNoResultsPayload,
  buildCoverageNote,
  buildEvidenceGaps,
  buildConfidenceLine,
  buildFalsificationBullets,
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

// Item 14: strategy lines agree at one, dash words gone at every count.
test("item 14 strategy lines singular at one, plural nouns kept at two", () => {
  const at = (n) => retrievalStrategiesTried({
    rungs: Array(n).fill(1),
    broadTermsRung: { terms: Array(n).fill("x") },
    conceptExpanded: Array(n).fill("x"),
    llmExpanded: Array(n).fill("x"),
    topicMemoryRecall: true,
    nlFallback: true,
  });
  assert.deepEqual(at(1), [
    "exact term matching (1 narrowing rung)",
    "broad terms retrieval (1 uncovered term)",
    "synonym + MeSH expansion (1 query)",
    "model proposed synonym expansion (1 term)",
    "topic memory recall",
    "natural language fallback",
  ]);
  assert.deepEqual(at(2), [
    "exact term matching (2 narrowing rungs)",
    "broad terms retrieval (2 uncovered terms)",
    "synonym + MeSH expansion (2 queries)",
    "model proposed synonym expansion (2 terms)",
    "topic memory recall",
    "natural language fallback",
  ]);
  assert.deepEqual(retrievalStrategiesTried({}), []);
  assert.deepEqual(
    retrievalStrategiesTried({ llmExpanded: ["x"], llmExpandedVia: "fallback" }),
    ["deterministic fallback expansion (1 term)"]);
  assert.deepEqual(
    retrievalStrategiesTried({ llmExpanded: ["x", "y"], llmExpandedVia: "fallback" }),
    ["deterministic fallback expansion (2 terms)"]);
});

// Item 15: searched line agrees at one source and one database.
test("item 15 searched line singular at one, plural kept at two, fallback at zero", () => {
  const first = (list) => buildNoResultsPayload({ query: "x", sourcesQueried: list }).whatWasTried[0];
  assert.equal(first([{ source: "pubmed", ok: true }]),
    "Searched 1 source across 1 distinct database . 1 answered.");
  assert.equal(first([{ source: "aaa", ok: true }, { source: "bbb", ok: true }]),
    "Searched 2 sources across 2 distinct databases . 2 answered.");
  assert.equal(first([]),
    "Ran the full literature search across Cerebrum's scientific databases.");
});

// Item 16: coverage lines agree at one total, server and client.
test("item 16 server coverage lines singular at one total", () => {
  assert.equal(buildCoverageNote([{ source: "A", ok: false }]),
    "1 of 1 source didn't respond (A); this answer was built from the 0 that did.");
  assert.equal(buildCoverageNote([{ source: "A", ok: false }, { source: "B", ok: true }]),
    "1 of 2 sources didn't respond (A); this answer was built from the 1 that did.");
  assert.equal(buildCoverageNote([]), null);
  const gapsAt = (queried) => buildEvidenceGaps({
    papers: [{ title: "One", abstract: "alpha beta gamma", year: 2024 }],
    citedPapers: [{ title: "One", abstract: "alpha beta gamma", year: 2024 }],
    sourcesQueried: queried, relevanceGatedOut: 0, citedCount: 1,
  });
  assert.ok(gapsAt([{ ok: false }]).includes("1 of 1 source didn't answer . coverage is partial."),
    "gap coverage line still plural at one total");
  assert.ok(gapsAt([{ ok: false }, { ok: true }]).includes("1 of 2 sources didn't answer . coverage is partial."),
    "gap coverage plural changed");
});

test("item 16 client coverage lines singular at one total", () => {
  assert.ok(app.includes('${answered} of ${attempted} source${attempted === 1 ? "" : "s"} answered.'),
    "provenance line still plural at one total");
  assert.ok(app.includes('of {dbOutcomes.length} source{dbOutcomes.length === 1 ? "" : "s"} answered</span>'),
    "outcomes line still plural at one total");
});

// Item 17: today edition counts and verb agree at one story.
test("item 17 today edition story, paper, press, and carry agree at one", () => {
  assert.ok(app.includes('{stories.length} stor{stories.length === 1 ? "y" : "ies"} in this edition.'),
    "health line still plural at one story");
  assert.ok(app.includes('>{stories.length}</strong> stor{stories.length === 1 ? "y" : "ies"} in this edition</span>'),
    "edition count still plural at one story");
  assert.ok(app.includes('>{paperCount}</strong> paper{paperCount === 1 ? "" : "s"} and preprints</span>'),
    "paper count still plural at one");
  assert.ok(app.includes('>{pressCount}</strong> press report{pressCount === 1 ? "" : "s"}</span>'),
    "press count still plural at one");
  assert.ok(app.includes('of {stories.length} stor{stories.length === 1 ? "y" : "ies"} carr{stories.length === 1 ? "ies" : "y"} a citation count</span>'),
    "citation count line still plural at one story");
});

// Item 18: import and library counts agree at one.
test("item 18 import, history, and guided counts singular at one", () => {
  assert.ok(app.includes('{importPreview.papers.length} paper{importPreview.papers.length === 1 ? "" : "s"} found in this {importPreview.format} file'),
    "import preview still plural at one paper");
  assert.ok(app.includes('logExport("Import", `${added} paper${added === 1 ? "" : "s"} from ${importPreview.format}`);'),
    "import history row still plural at one paper");
  assert.ok(app.includes('{pCount} paper{pCount === 1 ? "" : "s"} · {mCount} map'),
    "history row still plural at one paper");
  assert.ok(app.includes('{t.starterQuestions.length} guided question{t.starterQuestions.length === 1 ? "" : "s"}'),
    "guided count still plural at one question");
});

// Item 19: aria labels agree at one.
test("item 19 aria labels singular at one paper and one link", () => {
  assert.ok(app.includes('aria-label={`${papers.length} paper${papers.length === 1 ? "" : "s"}, ${lo} to ${hi}`}>'),
    "era strip label still plural at one paper");
  assert.ok(app.includes('" citation link" + (edges.length === 1 ? "" : "s") + " among " + shown.length + " paper" + (shown.length === 1 ? "" : "s")'),
    "network label still plural at one link or one paper");
});

// Item 20: confidence factor strings agree at one.
test("item 20 confidence factors singular at one, plural kept at two", () => {
  const paper = (i) => ({
    title: "Study " + i,
    abstract: "A real abstract about the topic with enough words to count as usable evidence here for the check.",
    year: 2024,
  });
  const one = buildConfidenceLine([paper(1)], null, { support: { supported: 1, checked: 1 } });
  assert.ok(one.factors.includes("claim check supports 1 of 1 checked claim (+25 of 25)"),
    "factor claim noun still plural at one: " + JSON.stringify(one.factors));
  assert.ok(one.retrievalFactors.includes("1/1 cited source with accessible abstract (retrieval quality, not evidence)"),
    "retrieval factor still plural at one: " + JSON.stringify(one.retrievalFactors));
  const two = buildConfidenceLine([paper(1), paper(2)], null, { support: { supported: 2, checked: 2 } });
  assert.ok(two.factors.includes("claim check supports 2 of 2 checked claims (+25 of 25)"),
    "factor claim plural changed: " + JSON.stringify(two.factors));
  assert.ok(two.retrievalFactors.includes("2/2 cited sources with accessible abstracts (retrieval quality, not evidence)"),
    "retrieval factor plural changed: " + JSON.stringify(two.retrievalFactors));
});

// Item 21: dash words out of summary, quota, and label templates.
test("item 21 falsification bullet names the year with no dash word", () => {
  const at = (n) => buildFalsificationBullets({
    papers: Array(n).fill({}), newestYear: 2015,
  });
  for (const n of [0, 1, 2, 3]) {
    assert.ok(at(n).some((b) => b ===
      "A recent study (after 2015) confirming or overturning the pattern . the newest cited source is aging."),
      "falsification bullet wrong at " + n + ": " + JSON.stringify(at(n)));
  }
});

test("item 21 quota and fallback summary carry no dash words", () => {
  assert.ok(search.includes('"Sign in to use AI follow ups . summaries, simplifications, and translations run on the same 5 day AI budget as search."'),
    "anonymous quota line still carries a dash word");
  assert.ok(search.includes("AI answers for this 5 day period. Upgrade to Pro for unlimited AI follow ups ."),
    "capped quota line still carries a dash word");
  assert.equal(search.split("relying on stitched together sentences.").length - 1, 2,
    "fallback summary closings still carry a dash word");
  assert.ok(!search.includes("stitched-together sentences"), "old dash wording remains");
});

test("item 21 network node label carries no dash word", () => {
  assert.ok(app.includes('" · no citations in this set"'), "node label still carries a dash word");
  assert.ok(app.includes("Papers with no citation links in this set are omitted."),
    "network footnote still carries a dash word");
  assert.ok(!app.includes('" · no in-set citations"'), "old dash label remains");
  assert.ok(!app.includes("no in-set citation links"), "old dash footnote remains");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

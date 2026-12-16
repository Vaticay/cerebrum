/**
 * Lane D pins, Dec 16 2026 morning wave: answer stance and instruments.
 * Items 14 and 15 plus the low family in answerInsights.js and
 * answerPresentation.js. Deterministic, no network.
 * Run with: node tests/morning-stance-dec16.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ins = await import(join(root, "src/answerInsights.js"));
const pres = await import(join(root, "src/answerPresentation.js"));

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ok ${name}`);
}

/* Item 15: every approved disagreement heading is visible to the
   stance tools, through the shared label list. */
test("disagreement indices match every approved label", () => {
  assert.deepEqual(pres.DISAGREEMENT_LABELS, [
    "Where researchers disagree",
    "Where the studies disagree",
    "Where they actually differ",
  ]);
  for (const label of pres.DISAGREEMENT_LABELS) {
    assert.ok(pres.SECTION_LABELS.includes(label), `${label} missing from section labels`);
    const answer = `## Summary\n\nYes [1].\n\n## ${label}\n\nOne trial found benefit in adults [1]. Another found no benefit at all [2].`;
    assert.deepEqual(ins.disagreementCitedIndices(answer, 2), [1, 2], label);
    const venn = ins.classifyVennPapers({
      answer,
      sources: [{ title: "a" }, { title: "b" }],
      factCheck: { claims: [{ claim: "Benefit holds [1]", status: "supported" }] },
    });
    assert.deepEqual(venn.middle, [1, 2], `${label} must move both papers to middle`);
    assert.deepEqual(venn.agree, [], label);
    assert.deepEqual(venn.unclear, [], label);
  }
});

/* Item 14, helper side: unclear and uncited never wear supports, and
   further reading is placed in no bucket, unclear included. */
test("uncited papers take no stance and unclear never reads supports", () => {
  const sources = [{ title: "a" }, { title: "b", uncited: true }, { title: "c" }, { title: "d" }];
  const venn = ins.classifyVennPapers({
    answer: "## Summary\n\nYes [1].",
    sources,
    factCheck: { claims: [{ claim: "x [1] [2]", status: "supported" }, { claim: "y [4]", status: "partly" }] },
    conflicts: [{ idxA: 2, idxB: 3 }],
  });
  assert.deepEqual(venn.agree, [1]);
  assert.deepEqual(venn.middle, [3, 4]);
  assert.deepEqual(venn.unclear, []);
  assert.equal(ins.stanceRelationOf(venn, sources, 1), "supports");
  assert.equal(ins.stanceRelationOf(venn, sources, 2), "unclear");
  assert.equal(ins.stanceRelationOf(venn, sources, 3), "qualifies");
  assert.equal(ins.stanceRelationOf(venn, sources, 4), "qualifies");
  assert.equal(ins.stanceRelationOf({ agree: [], disagree: [4], middle: [], unclear: [] }, sources, 4), "conflicts");
  assert.equal(ins.stanceRelationOf({ agree: [], disagree: [], middle: [], unclear: [3] }, sources, 3), "unclear");
  assert.equal(ins.stanceRelationOf(null, null, 1), "unclear");
});

test("weak answer unclear list holds cited papers only", () => {
  const venn = ins.classifyVennPapers({
    answer: "## Couldn't find a direct answer\n\nNothing direct.",
    sources: [{ title: "a" }, { title: "b", uncited: true }],
    factCheck: null,
  });
  assert.deepEqual(venn.unclear, [1]);
});

test("source counts label keeps the further reading clause on the full list", () => {
  assert.equal(
    pres.sourceCountsLabel([{ title: "a" }, { title: "b", uncited: true }]),
    "1 cited paper \u00b7 1 further reading"
  );
});

/* Low family: funnel impossible shapes reject, honest shapes pass. */
test("funnel rejects impossible stage shapes", () => {
  assert.equal(ins.sanitizeFunnel({ gathered: 5, deduped: 10, excludedWeak: 99, excludedNonEnglish: 0, excludedRetracted: 0, cited: 99 }), null);
  assert.equal(ins.sanitizeFunnel({ gathered: 50, deduped: 40, excludedWeak: 41, excludedNonEnglish: 0, excludedRetracted: 0, cited: 8 }), null);
  assert.equal(ins.sanitizeFunnel({ gathered: 50, deduped: 40, excludedWeak: 10, excludedNonEnglish: 0, excludedRetracted: 0, cited: 51 }), null);
  const good = ins.sanitizeFunnel({ gathered: 50, deduped: 40, excludedWeak: 10, excludedNonEnglish: 2, excludedRetracted: 1, cited: 8 });
  assert.deepEqual(ins.funnelStages(good).map((s) => s.count), [50, 40, 30, 8]);
});

/* Low family: named set stats bounds. */
test("named set stats print no impossible values", () => {
  const stats = pres.namedSetStats([
    { source: { year: 9999, citations: -5, journal: { name: "x" } } },
    { source: { year: 2020, citations: 7.9, journal: "Nature" } },
    { source: { year: "2018", citations: "3", journal: "  " } },
    { source: null },
  ], "cited");
  assert.equal(stats.earliestYear, 2018);
  assert.equal(stats.latestYear, 2020);
  assert.equal(stats.journalCount, 1);
  assert.equal(stats.combinedCitations, 10);
  const line = pres.describeNamedSetStats(stats);
  assert.ok(!line.includes("9999") && !line.includes("-5"), line);
});

/* Low family: gap cards scan by heading and strip three digit markers. */
test("open questions scan by heading, not position, and strip [100]", () => {
  const sources = Array.from({ length: 100 }, (_, i) => ({ title: `Paper ${i + 1}` }));
  const twoSection = "## Summary\n\nShort answer here for readers today.\n\n## Where researchers disagree\n\nWhether the dose matters in children remains unclear in the current trials [100].";
  const cards = ins.extractOpenQuestions(twoSection, null, sources, null);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].question, "Whether the dose matters in children remains unclear in the current trials.");
  assert.equal(cards[0].startWith[0].n, 100);
  const summaryOnly = "## Summary\n\nWhether the dose matters in children remains unclear in the current trials today [1].\n\n## What the research shows\n\nTrials in adults show a clear and steady benefit over time [1].";
  assert.equal(ins.extractOpenQuestions(summaryOnly, null, sources, null).length, 0);
});

/* Low family: the hypothetical qualifier stays in the heading. */
test("glued hypothetical heading keeps its qualifier", () => {
  const split = pres.splitGluedHeadingText(
    "What would change this (hypothetical) A large trial in children showing no benefit would overturn the current reading of the evidence."
  );
  assert.equal(split.head, "What would change this (hypothetical)");
  assert.ok(split.body.startsWith("A large trial"), split.body);
  const plain = pres.splitGluedHeadingText(
    "What would change this A large trial in children showing no benefit would overturn the current reading of the evidence here today."
  );
  assert.equal(plain.head, "What would change this");
});

/* Low family: non English sub questions are judged, not auto covered. */
test("non English sub questions are not auto covered", () => {
  const q = "\u5496\u5561\u56e0\u4f1a\u5f71\u54cd\u513f\u7ae5\u7684\u7761\u7720\u8d28\u91cf\u5417";
  assert.equal(ins.isCoveredByAnswer(q, "creatine improves strength in adults"), false);
  assert.equal(ins.isCoveredByAnswer(q, "\u7814\u7a76\u663e\u793a\u5496\u5561\u56e0\u4f1a\u5f71\u54cd\u513f\u7ae5\u7684\u7761\u7720\u8d28\u91cf\uff0c\u9700\u8981\u66f4\u591a\u8bc1\u636e"), true);
  assert.equal(ins.isCoveredByAnswer("does creatine improve strength", "creatine and strength in adults"), true);
  assert.equal(ins.isCoveredByAnswer("what is it", "anything at all"), true);
});

/* Low family: title truncation never splits a character. */
test("title truncators are surrogate safe", () => {
  const lone = /[\ud800-\udbff](?![\udc00-\udfff])/;
  const rendered = pres.renderTitleText("x".repeat(119) + "\u{1f600}" + " tail words here", 120);
  assert.ok(!lone.test(rendered), JSON.stringify(rendered));
  assert.ok(rendered.endsWith("\u2026"));
  const eras = ins.groupSourcesIntoEras([
    { title: "y".repeat(88) + "\u{1f600}" + " tail", year: 2000, citations: 5 },
    { title: "b", year: 2020, citations: 1 },
  ]);
  assert.ok(!lone.test(ins.describeEra(eras[0], false)));
  assert.equal(pres.surrogateSafeSlice("ab\u{1f600}", 3), "ab");
  assert.equal(pres.surrogateSafeSlice("ab\u{1f600}", 4), "ab\u{1f600}");
});

console.log(`\nmorning-stance-dec16: ${passed} passed`);

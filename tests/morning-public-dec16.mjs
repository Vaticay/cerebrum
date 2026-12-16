/**
 * Morning wave Dec 16, Lane F pins: trending, templates, public
 * copy, text utils. Covers laneE items 19 and 22 plus the low
 * family named in the lane brief. Every case here failed against
 * the pre fix modules (repro run before editing).
 *
 * Run with: node tests/morning-public-dec16.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const trend = await import(join(root, "src/trendingUtils.js"));
const text = await import(join(root, "src/textUtils.js"));
const tpl = await import(join(root, "src/investigationTemplates.js"));
const mkt = await import(join(root, "src/marketingContent.js"));
const product = await import(join(root, "functions/lib/product.js"));
const trendingApi = await import(join(root, "functions/api/trending.js"));
const trendingApiSrc = await readFile(join(root, "functions/api/trending.js"), "utf8");
const widgetsSrc = await readFile(join(root, "src/marketingWidgets.jsx"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}

/* Item 19: public copy promises no decision steps, source list
   does not overstate. */
await test("19 marketing copy carries no decision step promise", () => {
  assert.ok(!/decision/i.test(JSON.stringify(mkt.MARKETING_PAGES)));
  const list = mkt.MARKETING_PAGES["diagram-studio"].blocks[1].list.join(" ");
  assert.ok(list.includes("plain steps, or evidence tied to a real paper"));
});
await test("19 source list names headline corpora only, count consistent", () => {
  const p = mkt.MARKETING_PAGES.features.blocks[0].p;
  for (const name of product.HEADLINE_SOURCES) assert.ok(p.includes(name), name);
  assert.ok(p.includes(`${product.CORPUS_COUNT} scholarly corpora`));
  assert.ok(mkt.MARKETING_PAGES.features.lede.includes(`${product.CORPUS_COUNT} scholarly corpora`));
  assert.ok(!p.includes("PMC full text") && !p.includes("and more") && !p.includes("bioRxiv"));
  const faq = mkt.MARKETING_PAGES.features.faq.find((f) => f.q.startsWith("Where do"));
  for (const name of product.HEADLINE_SOURCES) assert.ok(faq.a.includes(name), name);
  assert.ok(!faq.a.includes("bioRxiv"));
});

/* Item 22: backfill preserves fetched_at, guarded write, future
   timestamps do not suppress refresh. Backfill is not exported,
   so its write shape is pinned at source; classify runs live. */
await test("22 backfill write preserves and guards on the read fetched_at", () => {
  const start = trendingApiSrc.indexOf("async function backfillTrendingMedia");
  const slice = trendingApiSrc.slice(start, trendingApiSrc.indexOf("let _tableEnsured", start));
  assert.ok(slice.includes("DO UPDATE SET payload = excluded.payload WHERE trending_cache.fetched_at = ?"));
  assert.ok(slice.includes(".bind(body, parsed.fetchedAt, parsed.fetchedAt)"));
  assert.ok(!slice.includes("fetched_at = excluded.fetched_at"));
  assert.ok(!slice.includes("Date.now()"), "backfill still stamps a fresh fetched_at");
});
await test("22 classifyCacheAge clamps small skew, rejects far future", () => {
  const now = 1_000_000_000_000;
  const MIN = 60000;
  assert.equal(trendingApi.classifyCacheAge(now + MIN, now).state, "fresh");
  assert.equal(trendingApi.classifyCacheAge(now + 365 * 24 * 60 * MIN, now).state, "ancient");
  assert.equal(trendingApi.classifyCacheAge(now - 30 * MIN, now).state, "fresh");
  assert.equal(trendingApi.classifyCacheAge(now - 61 * MIN, now).state, "stale");
  assert.equal(trendingApi.classifyCacheAge(now - 91 * MIN, now).state, "ancient");
});

/* Low: trending dedupe order independence, DOI case, query ids. */
await test("dedupe same title result does not depend on order", () => {
  const noDoi = { title: "Same title", url: "https://a.example/1" };
  const withDoi = { title: "Same title", url: "https://b.example/2", doi: "10.1000/ABC" };
  assert.deepEqual(trend.dedupeTrendingItems([noDoi, withDoi]).map((x) => x.url), ["https://b.example/2"]);
  assert.deepEqual(trend.dedupeTrendingItems([withDoi, noDoi]).map((x) => x.url), ["https://b.example/2"]);
  const otherDoi = { title: "Same title", url: "https://c.example/3", doi: "10.1000/XYZ" };
  assert.equal(trend.dedupeTrendingItems([withDoi, otherDoi]).length, 2, "distinct DOIs sharing a title both stay");
  assert.equal(trend.dedupeTrendingItems([noDoi, { title: "Same title", url: "https://d.example/4" }]).length, 1);
});
await test("dedupe DOI comparison is case insensitive", () => {
  const out = trend.dedupeTrendingItems([
    { title: "One", url: "https://a.example/1", doi: "10.1000/ABC" },
    { title: "Two", url: "https://b.example/2", doi: "10.1000/abc" },
  ]);
  assert.equal(out.length, 1);
  assert.equal(trend.trendStoryKey({ doi: "10.1000/ABC" }), trend.trendStoryKey({ doi: "10.1000/abc" }));
});
await test("query id URLs are not collapsed, tracking params still fold", () => {
  assert.notEqual(
    trend.normalizeTrendingUrl("https://x.example/story?id=1"),
    trend.normalizeTrendingUrl("https://x.example/story?id=2"),
  );
  assert.equal(trend.dedupeTrendingItems([
    { title: "One", url: "https://x.example/story?id=1" },
    { title: "Two", url: "https://x.example/story?id=2" },
  ]).length, 2);
  assert.equal(
    trend.normalizeTrendingUrl("https://www.x.example/story/?utm_source=feed&id=7#top"),
    trend.normalizeTrendingUrl("http://x.example/story?id=7"),
  );
  assert.equal(trend.normalizeTrendingUrl("https://x.example/story"), "x.example/story");
});

/* Low: trend label and ordering corrupt counts. */
await test("trend label rejects fractional and corrupt day counts", () => {
  assert.equal(trend.trendPersistenceLabel({ trend: { daysPresent: 3 } }), "Day 3 in the edition");
  assert.equal(trend.trendPersistenceLabel({ trend: { daysPresent: 2.5 } }), null);
  assert.equal(trend.trendPersistenceLabel({ trend: { daysPresent: 1e21 } }), null);
  assert.equal(trend.trendPersistenceLabel({ trend: { daysPresent: -4 } }), null);
  assert.equal(trend.trendPersistenceLabel({ trend: { daysPresent: Infinity } }), null);
});
await test("compareByTrend never returns NaN on corrupt counts or dates", () => {
  const bad = { trend: { daysPresent: 2.5 }, citedByCount: NaN, publishedAt: "not a date" };
  const good = { trend: { daysPresent: 1 }, citedByCount: 1, publishedAt: "2026-01-01" };
  assert.ok(Number.isFinite(trend.compareByTrend(bad, good)));
  assert.ok(trend.compareByTrend(bad, good) > 0, "corrupt item should rank below the reported one");
  const inf = { trend: { daysPresent: 1 }, citedByCount: Infinity, publishedAt: "2026-01-02" };
  assert.ok(Number.isFinite(trend.compareByTrend(inf, good)));
  const sorted = [bad, good, inf].sort(trend.compareByTrend);
  assert.equal(sorted[0], good);
});

/* Low: investigation templates. */
await test("template placeholder topic and null template are safe", () => {
  const qs = tpl.templateQuestions(tpl.INVESTIGATION_TEMPLATES[0], "{topic}");
  assert.ok(qs.length === 4 && qs.every((q) => !q.includes("{topic}")));
  assert.ok(qs[0].includes("this topic"));
  const mixed = tpl.templateQuestions(tpl.INVESTIGATION_TEMPLATES[0], "cells {topic} growth");
  assert.ok(mixed.every((q) => !q.includes("{topic}")));
  assert.deepEqual(tpl.templateQuestions(null, "cells"), []);
  assert.deepEqual(tpl.templateQuestions(undefined, "cells"), []);
  assert.deepEqual(tpl.templateQuestions({}, "cells"), []);
  assert.ok(tpl.templateQuestions(tpl.INVESTIGATION_TEMPLATES[0], "creatine")[0].includes("creatine"));
});
await test("template rendered copy carries no dash characters", () => {
  for (const t of tpl.INVESTIGATION_TEMPLATES) {
    for (const q of [...t.starterQuestions, t.title, t.description]) {
      assert.ok(!/[-‐-―]/.test(q), q);
    }
  }
});

/* Low: quota rounding exact. JSX, so source shape plus the same
   arithmetic the widget now runs. */
await test("quota cap interval is exact to one decimal", () => {
  assert.ok(widgetsSrc.includes('(350 / perWeek).toFixed(1)'));
  assert.ok(!widgetsSrc.includes("Math.round(350 / perWeek)"));
  const shown = (perWeek) => (350 / perWeek).toFixed(1).replace(/\.0$/, "");
  assert.equal(shown(100), "3.5");
  assert.equal(shown(99), "3.5");
  assert.equal(shown(71), "4.9");
});

/* Low: citation count formatting. */
await test("citation count rejects NaN, Infinity, and fractions", () => {
  assert.equal(text.formatCitationCount(NaN, 2000, "citation"), "");
  assert.equal(text.formatCitationCount(Infinity, 2000, "citation"), "");
  assert.equal(text.formatCitationCount(1.5, 2000, "citation"), "");
  assert.equal(text.formatCitationCount(-2, 2000, "citation"), "");
  assert.equal(text.formatCitationCount(1, 2000, "citation"), "1 citation");
  assert.equal(text.formatCitationCount(1234, 2000, "citation"), "1,234 citations");
  assert.equal(text.formatCitationCount(0, 2000, "citation"), "0 citations");
  assert.equal(text.formatCitationCount(0, new Date().getFullYear(), "citation"), "");
});

/* Low: HTML entities. */
await test("Greek and symbol entities decode, case kept", () => {
  assert.equal(text.decodeHtmlEntities("&alpha; &beta; &micro; &plusmn; &le; &ge; &ne;"), "α β µ ± ≤ ≥ ≠");
  assert.equal(text.decodeHtmlEntities("&Delta; &delta; &Omega; &omega;"), "Δ δ Ω ω");
  assert.equal(text.decodeHtmlEntities("caf&eacute; &times; &infin;"), "café × ∞");
  assert.equal(text.decodeHtmlEntities("&nosuchentity;"), "&nosuchentity;");
});
await test("surrogate numeric entities do not plant a lone surrogate", () => {
  const out = text.decodeHtmlEntities("a &#xD800; b &#55296; c");
  assert.equal(out, "a &#xD800; b &#55296; c");
  assert.equal(text.decodeHtmlEntities("&#945; &#x3b1;"), "α α");
});

/* Low: non Latin source identity. */
await test("non Latin titles keep distinct source identity", () => {
  const a = { title: "细胞研究甲" };
  const b = { title: "细胞研究乙" };
  assert.notEqual(text.sourceKey(a), text.sourceKey(b));
  assert.ok(text.sourceKey(a).startsWith("title:"));
  assert.notDeepEqual(text.sourceKeys(a), text.sourceKeys(b));
  assert.equal(text.sourceKey({ title: "细胞研究甲" }), text.sourceKey(a));
  assert.equal(text.sourceKey({ title: "Café Étude!" }), "title:cafe etude");
  assert.equal(text.sourceKey({ title: "Исследование клеток" }).startsWith("title:"), true);
});

/* Low: bibliography authors guard. */
await test("bibliography formats array authors instead of throwing", () => {
  const out = text.formatCitation({ authors: ["Smith J", "Doe A"], title: "A paper", journal: "Nature", year: 2020 }, "apa", 1);
  assert.ok(out.includes("Smith J, Doe A."));
  const named = text.formatCitation({ authors: [{ name: "Smith J" }, null, 7], title: "T", year: 2021 }, "vancouver", 2);
  assert.ok(named.includes("Smith J"));
  assert.ok(!named.includes("[object Object]"));
  const bib = text.formatBibliography([{ authors: ["Smith J"], title: "T", year: { bad: 1 } }, null], "bibtex");
  assert.ok(bib.includes("author = {Smith J}") && !bib.includes("[object Object]"));
  assert.equal(text.formatBibliography("nope", "apa"), "");
});

/* Low: YouTube id host check. */
await test("YouTube id requires a real YouTube host and a whole id", () => {
  assert.equal(text.getYouTubeId({ url: "https://evil.example/youtube.com/watch?v=abcdefghijk" }), null);
  assert.equal(text.getYouTubeId({ url: "https://youtube.com.evil.example/watch?v=abcdefghijk" }), null);
  assert.equal(text.getYouTubeId({ url: "https://www.youtube.com/watch?v=abcdefghijkl" }), null);
  assert.equal(text.getYouTubeId({ url: "https://youtu.be/abcdefghijkx" }), null);
  assert.equal(text.getYouTubeId({ url: "https://www.youtube.com/watch?v=abcdefghijk&t=4" }), "abcdefghijk");
  assert.equal(text.getYouTubeId({ url: "https://youtu.be/abcdefghijk?si=xyz" }), "abcdefghijk");
  assert.equal(text.getYouTubeId({ url: "https://www.youtube.com/shorts/abcdefghijk" }), "abcdefghijk");
  assert.equal(text.getYouTubeId({ id: "abcdefghijk", url: "https://evil.example/x" }), "abcdefghijk");
  assert.equal(text.getYouTubeId(null), null);
  assert.equal(text.getYouTubeId({ url: "not a url" }), null);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);

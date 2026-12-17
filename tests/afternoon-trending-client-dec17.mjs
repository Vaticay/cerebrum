/**
 * Lane B pins, Dec 17 afternoon wave: trending client logic.
 * Lane F items 3, 4 client half, 7 client half, 11 primary half.
 * Run with: node tests/afternoon-trending-client-dec17.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const trend = await import(join(root, "src/trendingUtils.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

await test("item 3: same title with different DOIs stays two stories", () => {
  const title = "Ocean microbes produce oxygen in complete darkness below the surface";
  const out = trend.clusterTrendingItems([
    { title, url: "https://a.example/1", doi: "10.1/one", summary: "first work" },
    { title, url: "https://b.example/2", doi: "10.1/two", summary: "second work, longer summary here" },
  ]);
  assert.equal(out.length, 2, "distinct DOIs merged on title alone");
  assert.deepEqual(out.map((x) => x.doi).sort(), ["10.1/one", "10.1/two"]);
  assert.ok(out.every((x) => !x.coverageCount), "a merged coverage count survived the veto");
});

await test("item 3: a bridge title cannot smuggle CRS 34 and CRS 35 into one story", () => {
  const out = trend.clusterTrendingItems([
    { title: "Dragon cargo capsule launches to space station on CRS 34 mission today", url: "https://a.example/crs34", summary: "s" },
    { title: "Dragon cargo capsule launches to space station on mission today", url: "https://b.example/bridge", summary: "s" },
    { title: "Dragon cargo capsule launches to space station on CRS 35 mission today", url: "https://c.example/crs35", summary: "s" },
  ]);
  assert.equal(out.length, 2, "identifier veto was bypassed through the bridge title");
  const urls = out.map((x) => (x.coverage || [x]).map((c) => c.url).sort());
  assert.ok(!urls.some((u) => u.includes("https://a.example/crs34") && u.includes("https://c.example/crs35")),
    "CRS 34 and CRS 35 share a story");
});

await test("item 3: a bridge title cannot smuggle two DOIs into one story", () => {
  const base = "Ocean microbes produce oxygen in complete darkness below the surface";
  const out = trend.clusterTrendingItems([
    { title: base + " today", url: "https://a.example/1", doi: "10.1/one", summary: "s" },
    { title: base, url: "https://b.example/2", summary: "s" },
    { title: base + " tonight", url: "https://c.example/3", doi: "10.1/two", summary: "s" },
  ]);
  assert.equal(out.length, 2, "DOI veto was bypassed through the bridge title");
  const dois = out.map((x) => (x.coverage || [x]).map((c) => c.doi).filter(Boolean));
  assert.ok(!dois.some((d) => d.includes("10.1/one") && d.includes("10.1/two")),
    "two different DOIs share a story");
});

await test("item 3: exact title syndicated copies count as coverage, not dropped", () => {
  const title = "Dragon cargo capsule docks with the space station";
  const deduped = trend.dedupeTrendingItems([
    { title, url: "https://a.example/story", source: "Outlet A", summary: "wire copy" },
    { title, url: "https://b.example/story", source: "Outlet B", summary: "wire copy" },
  ]);
  assert.equal(deduped.length, 1, "syndicated copies should read as one story");
  assert.equal(deduped[0].coverageCount, 2, "the second outlet vanished instead of counting as coverage");
  assert.deepEqual(deduped[0].coverage.map((c) => c.url).sort(),
    ["https://a.example/story", "https://b.example/story"]);
  const stories = trend.clusterTrendingItems(deduped);
  assert.equal(stories.length, 1);
  assert.equal(stories[0].coverageCount, 2, "clustering lost the recorded coverage");
});

await test("item 3: DOI free copy beside one DOI keeper is its coverage, either order", () => {
  const title = "Ocean microbes produce oxygen in complete darkness";
  const noDoi = { title, url: "https://a.example/1", summary: "press copy" };
  const withDoi = { title, url: "https://b.example/2", doi: "10.1000/ABC", summary: "the paper" };
  for (const list of [[noDoi, withDoi], [withDoi, noDoi]]) {
    const out = trend.dedupeTrendingItems(list);
    assert.equal(out.length, 1);
    assert.equal(out[0].url, "https://b.example/2", "the DOI bearing record should lead");
    assert.equal(out[0].coverageCount, 2, "the DOI free copy was eaten");
    assert.deepEqual(out[0].coverage.map((c) => c.url).sort(),
      ["https://a.example/1", "https://b.example/2"]);
  }
});

await test("item 3: DOI free copy beside two distinct DOIs is not pinned on either", () => {
  const title = "Ocean microbes produce oxygen in complete darkness";
  const out = trend.dedupeTrendingItems([
    { title, url: "https://a.example/1", doi: "10.1/one" },
    { title, url: "https://b.example/2", doi: "10.1/two" },
    { title, url: "https://c.example/3" },
  ]);
  assert.equal(out.length, 2, "distinct DOIs sharing a title both stay");
  assert.ok(out.every((x) => !x.coverageCount),
    "an ambiguous copy was counted as coverage for a work it may not belong to");
});

await test("item 4: URL normalization lowercases scheme and host only, keeps path case", () => {
  assert.notEqual(
    trend.normalizeTrendingUrl("https://Example.com/Story/ABC"),
    trend.normalizeTrendingUrl("https://example.com/story/abc"),
    "case sensitive paths collapsed into one key",
  );
  assert.equal(
    trend.normalizeTrendingUrl("HTTPS://WWW.Example.COM/Story/ABC/"),
    "example.com/Story/ABC",
  );
  assert.equal(
    trend.normalizeTrendingUrl("http://example.com/Story/ABC"),
    trend.normalizeTrendingUrl("https://www.example.com/Story/ABC"),
    "scheme and www folding broke",
  );
  assert.equal(trend.dedupeTrendingItems([
    { title: "One story here", url: "https://Example.com/Story/ABC" },
    { title: "Another story here", url: "https://example.com/story/abc" },
  ]).length, 2, "case distinct articles deduped into one");
});

await test("item 4: identifying query parameters stay, tracking ones go", () => {
  assert.notEqual(
    trend.normalizeTrendingUrl("https://x.example/story?id=1"),
    trend.normalizeTrendingUrl("https://x.example/story?id=2"),
  );
  assert.equal(
    trend.normalizeTrendingUrl("https://www.x.example/Story/?utm_source=feed&id=AbC&fbclid=zzz#top"),
    "x.example/Story?id=AbC",
  );
});

await test("item 7: trendingDoiOf never returns a bare arXiv identifier", () => {
  assert.equal(trend.trendingDoiOf({ doi: "2610.13922v2" }), "10.48550/arXiv.2610.13922",
    "legacy cached bare arXiv id in the doi field was returned as a DOI");
  assert.equal(trend.trendingDoiOf({ arxivId: "2610.13922" }), "10.48550/arXiv.2610.13922");
  assert.equal(trend.trendingDoiOf({ arxivId: "2610.13922v3" }), "10.48550/arXiv.2610.13922",
    "the version rode into the derived DOI");
  assert.equal(trend.trendingDoiOf({ url: "https://arxiv.org/abs/2610.13922v2" }),
    "10.48550/arXiv.2610.13922");
  assert.equal(trend.trendingDoiOf({ doi: "10.1000/real", arxivId: "2610.13922" }), "10.1000/real",
    "a real DOI must win over the derived arXiv DOI");
  assert.equal(trend.trendingDoiOf({ doi: "not-a-doi" }), null,
    "a non DOI in the doi field was passed through as one");
  assert.equal(trend.trendingDoiOf({ url: "https://doi.org/10.1000/%E0%A4%A" }), "10.1000/%E0%A4%A",
    "the malformed percent escape guard regressed");
});

await test("item 7: history keys union DOI, URL, title, and arXiv base", () => {
  assert.equal(typeof trend.trendingHistoryKeys, "function", "no union key helper exported");
  const keys = trend.trendingHistoryKeys({
    title: "Some Work Title", url: "https://arxiv.org/abs/2610.13922v2", arxivId: "2610.13922",
  });
  assert.ok(keys.includes("arxiv:2610.13922"), "arXiv base key missing: " + keys.join(","));
  assert.ok(keys.includes("doi:10.48550/arxiv.2610.13922"), "derived DOI key missing: " + keys.join(","));
  assert.ok(keys.some((k) => k.startsWith("url:")), "URL key missing");
  assert.ok(keys.includes("title:some work title"), "title key missing");
  const legacy = trend.trendingHistoryKeys({ title: "Some Work Title", doi: "2610.13922v1" });
  assert.ok(legacy.includes("arxiv:2610.13922"), "legacy bare id did not key by arXiv base");
});

await test("item 7: DOI arrival does not reset days present", () => {
  assert.equal(typeof trend.attachTrendHistory, "function", "no client attachTrendHistory exported");
  const priors = [
    { id: "2026-12-15", items: [{ title: "Ocean microbes make oxygen", url: "https://publisher.example/paper" }] },
    { id: "2026-12-16", items: [{ title: "Ocean microbes make oxygen", url: "https://publisher.example/paper" }] },
  ];
  const [item] = trend.attachTrendHistory(
    [{ title: "Ocean microbes make oxygen", url: "https://publisher.example/paper", doi: "10.1/x" }],
    priors, "2026-12-17");
  assert.equal(item.trend.daysPresent, 3, "gaining a DOI reset the story to day one");
  assert.equal(item.trend.firstSeenEdition, "2026-12-15");
});

await test("item 7: arXiv v1 to v2 does not reset days present", () => {
  const priors = [
    { id: "2026-12-16", items: [{ title: "A preprint title", doi: "2610.13922v1", url: "https://arxiv.org/abs/2610.13922v1" }] },
  ];
  const [item] = trend.attachTrendHistory(
    [{ title: "A preprint title, revised", arxivId: "2610.13922", url: "https://arxiv.org/abs/2610.13922v2" }],
    priors, "2026-12-17");
  assert.equal(item.trend.daysPresent, 2, "a new arXiv version reset the story to day one");
  assert.equal(item.trend.firstSeenEdition, "2026-12-16");
  const [fresh] = trend.attachTrendHistory(
    [{ title: "Brand new work", url: "https://news.example/z" }], priors, "2026-12-17");
  assert.equal(fresh.trend.daysPresent, 1);
  assert.equal(fresh.trend.firstSeenEdition, "2026-12-17");
});

await test("item 11: verified media beats unverified for cluster primary", () => {
  const title = "Dragon cargo capsule docks with the space station";
  const unverified = {
    title, url: "https://a.example/1", source: "Outlet A",
    image_url: "https://img.example/photo.jpg",
    summary: "a much longer summary that used to win the primary slot on length alone",
  };
  const verified = {
    title: "Dragon cargo capsule arrives at the space station",
    url: "https://b.example/2", source: "NASA", summary: "short",
    media: { image: { url: "https://images.nasa.gov/photo.jpg", credit: "NASA", verified: true }, video: null },
  };
  const out = trend.clusterTrendingItems([unverified, verified]);
  assert.equal(out.length, 1);
  assert.equal(out[0].url, "https://b.example/2", "unverified media primary beat verified coverage");
  assert.equal(trend.trendingMediaOf(out[0]).verified, true);
});

await test("item 11: verified coverage copy leads a syndicated story", () => {
  const title = "Dragon cargo capsule docks with the space station";
  const deduped = trend.dedupeTrendingItems([
    { title, url: "https://a.example/1", source: "Outlet A", image_url: "https://img.example/p.jpg",
      summary: "a much longer summary that used to win on length alone here" },
    { title, url: "https://b.example/2", source: "NASA", summary: "short",
      media: { image: { url: "https://images.nasa.gov/photo.jpg", credit: "NASA", verified: true }, video: null } },
  ]);
  const out = trend.clusterTrendingItems(deduped);
  assert.equal(out.length, 1);
  assert.equal(out[0].coverageCount, 2);
  assert.equal(out[0].url, "https://b.example/2", "the verified report did not lead its own story");
  assert.equal(trend.trendingMediaOf(out[0]).verified, true);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);

/**
 * Lane A pins, Dec 17 afternoon wave: trending server hardening.
 * Items 1, 2, 4 server half, 7 server half, 8 server half,
 * 13 server half, 15 citation health, and the item 3 server note
 * from the morning lane F hunt.
 *
 * Run with: node tests/afternoon-trending-server-dec17.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const mod = await import(join(root, "functions/lib/trendingSource.js"));
const {
  cleanTrendingText,
  buildTrendingItem,
  fetchTrendingFeed,
  isWithinEditionWindow,
  trendingItemKey,
  attachTrendHistory,
} = mod;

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

const jsonResponse = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
const nowIso = () => new Date().toISOString();
const daysAgoIso = (n) => new Date(Date.now() - n * 86400000).toISOString();

function stubFetch(handler) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    const custom = handler(u, opts);
    if (custom !== undefined) return custom;
    if (u.includes("europepmc")) return jsonResponse({ resultList: { result: [] } });
    if (u.includes("biorxiv")) return jsonResponse({ collection: [] });
    if (u.includes("export.arxiv.org")) {
      return new Response("<feed></feed>", { status: 200, headers: { "Content-Type": "application/atom+xml" } });
    }
    if (u.includes("spaceflightnewsapi")) return jsonResponse({ results: [] });
    if (u.includes("api.openalex.org")) return jsonResponse({ results: [] });
    if (u.includes("api.crossref.org")) return jsonResponse({ message: {} });
    throw new Error("unexpected url: " + u);
  };
  return () => { globalThis.fetch = original; };
}

async function feedWith(handler) {
  const restore = stubFetch(handler);
  try { return await fetchTrendingFeed(); } finally { restore(); }
}

const spaceItem = (title, url, extra = {}) => ({
  title,
  summary: "A complete summary sentence about this story and what the team reported.",
  url,
  image_url: "",
  news_site: "Fixture News",
  published_at: nowIso(),
  ...extra,
});

// Item 1: malformed upstream records.
await test("cleanTrendingText survives out of range numeric entities", () => {
  assert.equal(cleanTrendingText("Cells &#999999999; divide"), "Cells divide");
  assert.equal(cleanTrendingText("Cells &#x110000; divide"), "Cells divide");
  assert.equal(cleanTrendingText("Cells &#55296; divide"), "Cells divide");
  assert.equal(cleanTrendingText("T&#8211;cell &#x3B1; response"), "T cell α response");
});

await test("buildTrendingItem coerces hostile field types instead of throwing", () => {
  const item = buildTrendingItem(
    { title: "A real title", summary: "A real summary.", url: 123, image_url: 456, source: 789, doi: 1011 },
    "Space"
  );
  assert.equal(item.url, "123");
  assert.equal(item.image_url, "456");
  assert.equal(item.source, "789");
  assert.equal(item.doi, null, "a doi that does not start with 10. shipped as a doi");
  const objectFields = buildTrendingItem(
    { title: { x: 1 }, summary: ["x"], url: { x: 1 }, image_url: {}, source: {}, doi: {}, publishedAt: {} },
    "Space"
  );
  assert.equal(objectFields.title, "");
  assert.equal(objectFields.url, "");
  assert.equal(objectFields.image_url, "");
  assert.equal(objectFields.source, "Space");
  assert.equal(objectFields.doi, null);
  assert.equal(objectFields.publishedAt, null);
  assert.equal(buildTrendingItem(null, "Space").title, "");
});

await test("one malformed record drops alone and the good story still ships", async () => {
  const feed = await feedWith((u) => {
    if (u.includes("europepmc")) {
      return jsonResponse({ resultList: { result: [
        null,
        { title: "Cells &#999999999; divide", abstractText: "Cells divide in this abstract.",
          fullTextUrlList: { fullTextUrl: [{ url: 123 }] }, journalTitle: "J Fixture",
          firstPublicationDate: daysAgoIso(1) },
        { title: 42, abstractText: "A numeric title record.", doi: "10.9/numeric",
          journalTitle: "J Fixture", firstPublicationDate: daysAgoIso(1) },
      ] } });
    }
    if (u.includes("spaceflightnewsapi")) {
      return jsonResponse({ results: [
        null,
        spaceItem("Broken link story", 123),
        spaceItem("Good space story", "https://news.example/good"),
      ] });
    }
    return undefined;
  });
  const titles = feed.items.map((i) => i.title);
  assert.ok(titles.includes("Good space story"), "good story lost beside malformed records: " + titles.join(", "));
  assert.ok(!feed.items.some((i) => i.url === "123"), "a numeric url shipped as a story link");
});

// Item 2: slow body past timeout. The timer is shortened through the
// global so the pin runs fast; the code under test arms its own timer.
async function feedWithShortTimers(handler) {
  const originalSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms, ...args) => originalSetTimeout(fn, Math.min(ms || 0, 50), ...args);
  const restore = stubFetch(handler);
  try {
    return await Promise.race([
      fetchTrendingFeed(),
      new Promise((_, reject) => originalSetTimeout(() => reject(new Error("feed still pending after 1500 ms")), 1500)),
    ]);
  } finally {
    restore();
    globalThis.setTimeout = originalSetTimeout;
  }
}
const hangingBody = (status = 200) =>
  new Response(new ReadableStream({ start() {} }), { status, headers: { "Content-Type": "application/json" } });

await test("a slow JSON body settles at the timeout instead of hanging the feed", async () => {
  const feed = await feedWithShortTimers((u) => {
    if (u.includes("europepmc")) return hangingBody(200);
    if (u.includes("spaceflightnewsapi")) {
      return jsonResponse({ results: [spaceItem("Good space story", "https://news.example/good")] });
    }
    return undefined;
  });
  assert.ok(feed.items.some((i) => i.title === "Good space story"));
  const europe = feed.sourceHealth.find((h) => h.source === "Biology & Medicine");
  assert.equal(europe.state, "failed");
  assert.equal(europe.ok, false);
});

await test("a slow error body and a slow XML body also settle at the timeout", async () => {
  const feed = await feedWithShortTimers((u) => {
    if (u.includes("europepmc")) return hangingBody(503);
    if (u.includes("export.arxiv.org")) return hangingBody(200);
    if (u.includes("spaceflightnewsapi")) {
      return jsonResponse({ results: [spaceItem("Good space story", "https://news.example/good")] });
    }
    return undefined;
  });
  assert.ok(feed.items.some((i) => i.title === "Good space story"));
  assert.equal(feed.sourceHealth.find((h) => h.source === "Biology & Medicine").state, "failed");
  assert.equal(feed.sourceHealth.find((h) => h.source === "Physics & Chemistry").state, "failed");
});

// Item 4 server half: query identity kept, tracking stripped, only
// scheme and host lowercased.
await test("server url key keeps identifying query and path case", () => {
  const key = (url) => trendingItemKey({ url });
  assert.notEqual(key("https://news.example/story?id=1"), key("https://news.example/story?id=2"));
  assert.equal(key("https://news.example/story?id=1&utm_source=x&ref=y"), key("http://www.news.example/story/?id=1"));
  assert.equal(key("https://NEWS.example/Story/ABC"), key("https://news.example/Story/ABC"));
  assert.notEqual(key("https://news.example/Story/ABC"), key("https://news.example/story/abc"));
  assert.notEqual(key("https://news.example/story?Id=ABC"), key("https://news.example/story?id=abc"));
  assert.equal(key("https://news.example/story?b=2&a=1"), key("https://news.example/story?A=1&B=2"));
  assert.equal(key("https://news.example/story?id=1#part"), key("https://news.example/story?id=1"));
});

await test("query identified stories both reach the edition, tracking copies do not", async () => {
  const feed = await feedWith((u) => {
    if (u.includes("spaceflightnewsapi")) {
      return jsonResponse({ results: [
        spaceItem("First identified story", "https://news.example/story?id=1"),
        spaceItem("Second identified story", "https://news.example/story?id=2"),
        spaceItem("Tracking copy of the first", "https://news.example/story?id=1&utm_campaign=launch"),
      ] });
    }
    return undefined;
  });
  const titles = feed.items.map((i) => i.title);
  assert.ok(titles.includes("First identified story"), titles.join(", "));
  assert.ok(titles.includes("Second identified story"), "query identified story collapsed: " + titles.join(", "));
  assert.ok(!titles.includes("Tracking copy of the first"), "tracking copy survived dedupe");
});

// Item 7 server half: arXiv identity.
await test("arXiv items carry arxivId base and no fake doi, lookup derives the real doi", async () => {
  const requests = [];
  const feed = await feedWith((u) => {
    if (u.includes("export.arxiv.org")) {
      const xml = `<feed><entry><title>An arXiv paper</title><summary>Arxiv abstract.</summary>` +
        `<id>http://arxiv.org/abs/2610.13922v2</id><published>${nowIso()}</published>` +
        `<category term="physics.chem-ph"/></entry></feed>`;
      return new Response(xml, { status: 200, headers: { "Content-Type": "application/atom+xml" } });
    }
    if (u.includes("api.openalex.org")) {
      requests.push(u);
      return jsonResponse({ results: [{ doi: "https://doi.org/10.48550/arxiv.2610.13922", cited_by_count: 4 }] });
    }
    return undefined;
  });
  const item = feed.items.find((i) => i.title === "An arXiv paper");
  assert.ok(item, "arXiv item missing");
  assert.equal(item.arxivId, "2610.13922");
  assert.equal(item.doi, null, "bare arXiv identifier still stored in doi");
  assert.equal(item.citedByCount, 4);
  assert.equal(requests.length, 1);
  assert.ok(requests[0].includes("10.48550/arXiv.2610.13922"), "lookup did not derive the arXiv doi: " + requests[0]);
  assert.ok(!requests[0].includes("2610.13922v2"), "versioned identifier sent to the lookup");
});

await test("cached bare arXiv doi and version moves keep one identity", () => {
  const built = buildTrendingItem(
    { title: "Cached work", summary: "Summary.", url: "https://arxiv.org/abs/2610.13922v2", doi: "2610.13922v2" },
    "Physics & Chemistry"
  );
  assert.equal(built.arxivId, "2610.13922");
  assert.equal(built.doi, null);
  assert.equal(
    trendingItemKey({ doi: "2610.13922v1" }),
    trendingItemKey({ arxivId: "2610.13922", doi: null, url: "https://arxiv.org/abs/2610.13922v2" })
  );
  assert.equal(
    trendingItemKey({ doi: "10.48550/arXiv.2610.13922" }),
    trendingItemKey({ arxivId: "2610.13922" })
  );
  const [moved] = attachTrendHistory(
    [{ title: "Same work", arxivId: "2610.13922", doi: null, url: "https://arxiv.org/abs/2610.13922v2" }],
    [{ id: "2026-12-16", items: [{ title: "Same work", doi: "2610.13922v1", url: "https://arxiv.org/abs/2610.13922v1" }] }],
    "2026-12-17"
  );
  assert.equal(moved.trend.daysPresent, 2, "version move reset trend history");
  assert.equal(moved.trend.firstSeenEdition, "2026-12-16");
});

await test("trend history survives a doi arriving, and a doi mismatch vetoes a title match", () => {
  const [arrived] = attachTrendHistory(
    [{ title: "A long specific title about ocean heat uptake", doi: "10.1/x", url: "https://doi.org/10.1/x" }],
    [{ id: "2026-12-16", items: [
      { title: "A long specific title about ocean heat uptake", url: "https://publisher.example/ocean" },
    ] }],
    "2026-12-17"
  );
  const [distinct] = attachTrendHistory(
    [{ title: "A long specific title about ocean heat uptake", doi: "10.1/two", url: "https://doi.org/10.1/two" }],
    [{ id: "2026-12-16", items: [
      { title: "A long specific title about ocean heat uptake", doi: "10.1/one", url: "https://doi.org/10.1/one" },
    ] }],
    "2026-12-17"
  );
  assert.equal(arrived.trend.daysPresent, 2, "doi arrival reset trend history");
  assert.equal(distinct.trend.daysPresent, 1, "a different doi matched on title alone");
});

await test("two versions of one arXiv work dedupe to one edition item", async () => {
  const feed = await feedWith((u) => {
    if (u.includes("export.arxiv.org")) {
      const entry = (v) => `<entry><title>Versioned work</title><summary>Abstract.</summary>` +
        `<id>http://arxiv.org/abs/2610.13922v${v}</id><published>${nowIso()}</published>` +
        `<category term="physics.chem-ph"/></entry>`;
      return new Response(`<feed>${entry(2)}${entry(1)}</feed>`, { status: 200, headers: { "Content-Type": "application/atom+xml" } });
    }
    return undefined;
  });
  assert.equal(feed.items.filter((i) => i.arxivId === "2610.13922").length, 1);
});

// Item 3 server note: title dedupe must not eat coverage.
await test("exact title copies reach the client so coverage can count them", async () => {
  const feed = await feedWith((u) => {
    if (u.includes("europepmc")) {
      return jsonResponse({ resultList: { result: [
        { title: "Shared headline about a new result", abstractText: "The paper abstract.",
          doi: "10.9/paper", journalTitle: "J Fixture", firstPublicationDate: daysAgoIso(1) },
        { title: "Generic title", abstractText: "First generic paper abstract.",
          doi: "10.9/one", journalTitle: "J Fixture", firstPublicationDate: daysAgoIso(1) },
        { title: "Generic title", abstractText: "Second generic paper abstract.",
          doi: "10.9/two", journalTitle: "J Fixture", firstPublicationDate: daysAgoIso(1) },
      ] } });
    }
    if (u.includes("spaceflightnewsapi")) {
      return jsonResponse({ results: [
        spaceItem("Shared headline about a new result", "https://outlet-a.example/story"),
        spaceItem("Syndicated headline", "https://outlet-a.example/wire"),
        spaceItem("Syndicated headline", "https://outlet-b.example/wire"),
      ] });
    }
    return undefined;
  });
  const byTitle = (t) => feed.items.filter((i) => i.title === t);
  assert.equal(byTitle("Syndicated headline").length, 2, "doi free exact title copy eaten by server dedupe");
  assert.equal(byTitle("Shared headline about a new result").length, 2, "press copy beside the paper eaten by server dedupe");
  assert.equal(byTitle("Generic title").length, 2, "different dois under one title collapsed");
});

// Item 8 server half: three source states.
await test("source health separates failed, answered empty or filtered, and present", async () => {
  const emptyFeed = await feedWith(() => undefined);
  for (const h of emptyFeed.sourceHealth.filter((x) => x.source !== "Citation counts")) {
    assert.equal(h.state, "empty", `${h.source} answered empty but reads ${h.state}`);
    assert.equal(h.ok, true, `${h.source} answered but ok reads false`);
    assert.equal(h.count, 0);
  }

  const filteredFeed = await feedWith((u) => {
    if (u.includes("europepmc")) {
      return jsonResponse({ resultList: { result: [
        { title: "Old journal paper", abstractText: "An old abstract.", doi: "10.9/old",
          journalTitle: "J Fixture", firstPublicationDate: daysAgoIso(200) },
      ] } });
    }
    if (u.includes("spaceflightnewsapi")) {
      return jsonResponse({ results: [spaceItem("Good space story", "https://news.example/good")] });
    }
    return undefined;
  });
  const europe = filteredFeed.sourceHealth.find((h) => h.source === "Biology & Medicine");
  assert.equal(europe.state, "empty", "all filtered source does not read empty");
  assert.equal(europe.ok, true);
  assert.equal(europe.count, 0);
  const space = filteredFeed.sourceHealth.find((h) => h.source === "Space");
  assert.equal(space.state, "present");
  assert.equal(space.ok, true);
  assert.equal(space.count, 1);

  const failedFeed = await feedWith((u) => {
    if (u.includes("europepmc")) return jsonResponse({ error: "down" }, 503);
    return undefined;
  });
  const failed = failedFeed.sourceHealth.find((h) => h.source === "Biology & Medicine");
  assert.equal(failed.state, "failed");
  assert.equal(failed.ok, false);
  assert.equal(failed.count, 0);

  const malformedFeed = await feedWith((u) => {
    if (u.includes("europepmc")) return jsonResponse({});
    if (u.includes("biorxiv")) return jsonResponse({});
    if (u.includes("export.arxiv.org")) return new Response("not a feed", { status: 200 });
    if (u.includes("spaceflightnewsapi")) return jsonResponse({});
    return undefined;
  });
  for (const h of malformedFeed.sourceHealth.filter((x) => x.source !== "Citation counts")) {
    assert.equal(h.state, "failed", `${h.source} malformed reply reads ${h.state}, not failed`);
    assert.equal(h.ok, false);
  }
});

// Item 13 server half: future date cap.
await test("edition window allows small future skew and drops next month dates", () => {
  const now = Date.UTC(2026, 11, 17);
  assert.equal(isWithinEditionWindow({ publishedAt: "2026-12-19" }, now), true, "two day skew dropped");
  assert.equal(isWithinEditionWindow({ publishedAt: "2026-12-24" }, now), true, "seven day skew dropped");
  assert.equal(isWithinEditionWindow({ publishedAt: "2027-01-17" }, now), false, "next month issue kept as just now");
  assert.equal(isWithinEditionWindow({ publishedAt: "2027-12-17" }, now), false, "a year ahead kept");
  assert.equal(isWithinEditionWindow({ publishedAt: "2026-09-19" }, now), true, "89 day old item dropped");
  assert.equal(isWithinEditionWindow({ publishedAt: "2026-09-17" }, now), false, "91 day old item kept");
  assert.equal(isWithinEditionWindow({ publishedAt: null }, now), true);
  assert.equal(isWithinEditionWindow({ publishedAt: "not a date" }, now), true);
});

// Item 15: citation health double count.
await test("duplicate provider rows count once per wanted work", async () => {
  const feed = await feedWith((u) => {
    if (u.includes("biorxiv")) {
      return jsonResponse({ collection: [
        { title: "Preprint needing a count", abstract: "A complete abstract.",
          doi: "10.1101/2025.01.01.000001", category: "neuroscience", date: daysAgoIso(1) },
      ] });
    }
    if (u.includes("api.openalex.org")) {
      return jsonResponse({ results: [
        { doi: "https://doi.org/10.1101/2025.01.01.000001", cited_by_count: 5 },
        { doi: "https://doi.org/10.1101/2025.01.01.000001", cited_by_count: 5 },
        { doi: "10.1101/2025.01.01.000001", cited_by_count: 5 },
      ] });
    }
    return undefined;
  });
  const cites = feed.sourceHealth.find((h) => h.source === "Citation counts");
  assert.equal(cites.attempted, 1);
  assert.equal(cites.resolved, 1, "resolved exceeds attempted on duplicate rows");
  assert.equal(cites.positive, 1);
  assert.equal(cites.legs[0].resolved, 1);
  assert.equal(cites.legs[0].positive, 1);
  assert.equal(feed.items.find((i) => i.title === "Preprint needing a count").citedByCount, 5);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

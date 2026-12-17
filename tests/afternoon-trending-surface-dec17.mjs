import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import { trendingDoiOf, trendingMediaOf, trendPersistenceLabel } from "../src/trendingUtils.js";
import { sourceKeys } from "../src/textUtils.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");
const api = await readFile(join(root, "functions/api/trending.js"), "utf8");
let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}
function slice(src, start, end) {
  const a = src.indexOf(start); assert.ok(a >= 0, `missing ${start}`);
  const b = src.indexOf(end, a); assert.ok(b > a, `missing ${end}`);
  return src.slice(a, b);
}
// Extract the pure trending helpers from the JSX file and run them.
const helperSrc = slice(app, "function realDoiValue", "async function exportTopPapersExcel");
const trendSrc = slice(app, "function trendKind", "function docMediaOf");
const helpers = new Function(
  "trendingDoiOf", "trendingMediaOf", "sourceKeys", "trendPersistenceLabel", "relativeTime",
  `${helperSrc}\n${trendSrc}\nreturn { realDoiValue, realTrendingDoi, sourceRecordsMatch, trendingStoryToSource, trendImageCredit, trendTimeOf, trendSourceHealthState, trendHealthIssues, trendProvenance };`
)(trendingDoiOf, trendingMediaOf, sourceKeys, trendPersistenceLabel, () => "2h ago");

await test("Read the entry passes its entry id to the learn view", () => {
  assert.ok(app.includes("onShowLearn(nl.entryId)"));
  assert.ok(app.includes("onShowLearn={(entryId) => { setPendingLearnEntryId(entryId || null); setView(\"learn\"); }}"));
  assert.ok(app.includes("initialEntryId={pendingLearnEntryId}"));
  assert.ok(app.includes("onClick: () => { if (onShowLearn) onShowLearn(); }"), "no id caller still works");
});

await test("source health keeps failed, empty, present, and old shapes honest", () => {
  assert.equal(helpers.trendSourceHealthState({ source: "A", ok: false, count: 0, state: "failed" }), "failed");
  assert.equal(helpers.trendSourceHealthState({ source: "A", ok: true, count: 0, state: "empty" }), "empty");
  assert.equal(helpers.trendSourceHealthState({ source: "A", ok: true, count: 0, state: "all filtered" }), "empty");
  assert.equal(helpers.trendSourceHealthState({ source: "A", ok: true, count: 3, state: "present" }), "present");
  assert.equal(helpers.trendSourceHealthState({ source: "A", ok: true, count: 0 }), "empty");
  assert.equal(helpers.trendSourceHealthState({ source: "A", ok: false, count: 0 }), "unknown");
  assert.deepEqual(
    helpers.trendHealthIssues([
      { source: "A", ok: true, count: 0, state: "empty" },
      { source: "B", ok: true, count: 2, state: "present" },
      { source: "Citation counts", ok: false, count: 0, state: "failed" },
    ]),
    [{ source: "A", state: "empty" }]
  );
  assert.ok(app.includes("Answered with no stories for this edition:"));
  assert.ok(app.includes("had no stories for this edition"));
  assert.ok(!app.includes("Missing this round: {healthIssues"), "empty sources are not called missing");
});

await test("past edition with no DB is edition not found, never today", async () => {
  let fetches = 0;
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async () => { fetches++; return new Response("{}", { status: 200 }); };
  try {
    const { onRequest } = await import(join(root, "functions/api/trending.js"));
    const res = await onRequest({
      request: new Request("https://askcerebrum.org/api/trending?edition=2020-01-01"),
      env: {},
      waitUntil: () => {},
    });
    const data = await res.json();
    assert.equal(res.status, 404);
    assert.equal(data.code, "edition_not_found");
    assert.equal(fetches, 0, "no live build was triggered for a past edition");
  } finally { globalThis.fetch = oldFetch; }
});

await test("cache path archives before listing and picker filters by current edition", () => {
  const archiveAt = api.indexOf("await archiveEdition(env, archiveBody, cached.generatedAt);");
  const listAt = api.indexOf("editionsList = await listEditions(env);", archiveAt);
  assert.ok(archiveAt >= 0 && listAt > archiveAt, "archive must precede listing on the cache path");
  assert.ok(!app.includes("editions.slice(1)"));
  assert.ok(app.includes("const pastEditions = editions.filter((e) => e && e.id && e.id !== currentEditionId);"));
  assert.ok(app.includes("{pastEditions.map((e) => ("));
});

await test("edition trips keep the screen up and restore on failure", () => {
  const view = slice(app, "function TrendingView(", "function LiteratureTimeline(");
  assert.equal((view.match(/if \(!snapshot\.items\.length\) setStatus\("loading"\);/g) || []).length, 2);
  assert.ok(view.includes("const backToCurrent = () => {"));
  assert.ok(view.includes("The latest edition did not load. You are still looking at the edition you had open."));
  assert.ok(view.includes("Loading that edition. The edition on screen stays up."));
  assert.ok(!view.includes("setReloadTick((n) => n + 1);\n  };\n  const fmtEditionDay"), "back trip no longer reloads blind");
});

await test("narrow credit carries the unverified marking", () => {
  const item = { source: "Fixture News", image_url: "https://example.com/a.jpg" };
  const narrowCredit = helpers.trendImageCredit(item, true);
  assert.ok(narrowCredit && narrowCredit.includes("Unverified image"), String(narrowCredit));
  assert.ok(app.includes("trendImageCredit(item, narrow)"));
});

await test("modal videos key on the story and bad dates stay hidden", () => {
  assert.ok(app.includes("}, [trendStoryKey(item)]);"));
  assert.ok(!app.includes("}, [item.title]);"));
  assert.ok(app.includes(": trendTimeOf(b) - trendTimeOf(a));"));
  assert.equal(helpers.trendTimeOf({ publishedAt: "not a date" }), 0);
  const prov = helpers.trendProvenance({ type: "paper", source: "J", publishedAt: "not a date", indexedAt: "also bad" }, 0);
  assert.ok(!prov.includes("Published"), prov);
  assert.ok(!prov.includes("Invalid"), prov);
  assert.ok(app.includes("const publishedTime = trendTimeOf(item);"));
});

await test("save identity uses every key with a different DOI veto", () => {
  const story = { title: "Same Work", doi: "10.1234/work", url: "https://example.com/story" };
  const savedNoDoi = { title: "Same Work", url: "https://example.com/other" };
  const savedOtherDoi = { title: "Same Work", doi: "10.1234/other" };
  assert.equal(helpers.sourceRecordsMatch(story, savedNoDoi), true);
  assert.equal(helpers.sourceRecordsMatch(story, savedOtherDoi), false);
  assert.equal(helpers.sourceRecordsMatch({ title: "Editorial", year: 2024 }, { title: "Editorial", year: 2025 }), false);
  assert.ok(app.includes("const isSavedByAnyKey = (s) => saved.some((x) => sourceRecordsMatch(x, s));"));
  assert.ok(app.includes("return src ? isSavedByAnyKey(src) : false;"));
});

await test("clustered save carries a coverage DOI", () => {
  const src = helpers.trendingStoryToSource({
    title: "Press headline", url: "https://news.example/a", source: "News",
    coverage: [
      { title: "Press headline", url: "https://news.example/a" },
      { title: "The paper", doi: "10.1234/paper", url: "https://doi.org/10.1234/paper" },
    ],
  });
  assert.equal(src.doi, "10.1234/paper");
});

await test("bare arXiv identifiers never save or label as a bare DOI", () => {
  const src = helpers.trendingStoryToSource({ title: "Preprint", doi: "2610.13922v2", url: "https://arxiv.org/abs/2610.13922" });
  assert.equal(src.doi, "10.48550/arXiv.2610.13922");
  assert.equal(helpers.realTrendingDoi({ doi: "2610.13922v2" }), "10.48550/arXiv.2610.13922");
  assert.equal(helpers.realTrendingDoi({ arxivId: "2610.13922v3" }), "10.48550/arXiv.2610.13922");
  assert.equal(helpers.realDoiValue("not a doi"), "");
  assert.ok(app.includes("const doi = realTrendingDoi(item); onAsk("));
});

await test("edition change resets filters and the new edition marker clears", () => {
  const view = slice(app, "function TrendingView(", "function LiteratureTimeline(");
  assert.ok(view.includes("const resetEditionFilters = () => { setTrendCat(\"All\"); setTrendQuery(\"\"); };"));
  assert.ok((view.match(/resetEditionFilters\(\);/g) || []).length >= 3);
  assert.ok(view.includes("!categories.includes(trendCat)"));
  assert.ok(view.includes("setTimeout(() => setNewEdition(false), 30000)"));
  assert.ok(view.includes("setNewEdition(!!lastSeen && lastSeen !== data.edition);"));
});

console.log(`\nafternoon-trending-surface-dec17: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

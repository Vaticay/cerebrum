/**
 * Morning wave Dec 17 2026, Lane E: Library search, Excel cap toast,
 * diagram download log, import preview heading, peek DOI (evening
 * Dec 16 Lane G items 10, 12, 13).
 *
 * Item 10 is proven by executing the shipped visibleSaved and
 * visibleLibraryAnswers memos, extracted from src/CerebrumApp.jsx
 * with stubbed React and vault hooks, over records shaped like the
 * repro: a coauthor held only in authorsFull, a venue held only in
 * the source field, accented title words, and a bare DOI.
 * Items 12 and 13 are source shape pins on the shipped handlers,
 * plus the real citation importer for the cap error shape and the
 * real normalizeSourceDoi the peek now runs.
 *
 * Run with: node tests/morning-search-dec17.mjs
 */

import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSource = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");
const { importCitations } = await import(join(root, "src/importCitations.js"));

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.log(`FAIL - ${name}: ${err.message}`);
  }
}

/* The shipped Library search memos, extracted whole. The slice runs
   from the search text helpers through visibleLibraryAnswers, so the
   predicates under test are the ones the Library renders with. */
function loadLibrarySearch({ saved, history, libraryQuery, collections = [] }) {
  const start = appSource.indexOf("const foldLibrarySearchText");
  const end = appSource.indexOf("/* 2026-10-20, tail item 6:");
  assert.ok(start !== -1 && end > start, "library search helpers and memos not found in CerebrumApp.jsx");
  const helperStart = appSource.indexOf("function historySearchText");
  const helperEnd = appSource.indexOf("\n}", helperStart) + 2;
  assert.ok(helperStart !== -1 && helperEnd > helperStart, "historySearchText helper not found");
  const code = appSource.slice(helperStart, helperEnd) + "\n" + appSource.slice(start, end);
  const run = new Function(
    "useMemo", "saved", "history", "libraryQuery", "librarySort",
    "collections", "zkQueryIds", "zkIndexReady", "toMs",
    code + "\nreturn { visibleSaved, visibleLibraryAnswers };"
  );
  return run(
    (cb) => cb(), saved, history, libraryQuery, "recent",
    collections, () => null, false, (v) => Number(v) || 0
  );
}

const PAPER = {
  title: "Café culture and Müller cells",
  authors: "Dong J et al.",
  authorsFull: "Dong J, Maria Garcia",
  journal: "",
  source: "Nature",
  abstract: "",
  doi: "10.1234/abc",
  year: 2023,
  collectionId: "c1",
  savedAt: 2,
};
const PAPER_ARRAY_AUTHORS = {
  title: "Plain paper",
  authors: "Ruiz A et al.",
  authorsFull: ["Ana Ruiz", "Ben Osei"],
  journal: "Journal of Examples",
  source: "",
  abstract: "",
  doi: "https://doi.org/10.9999/xyz",
  year: 2024,
  collectionId: null,
  savedAt: 1,
};
const COLLECTIONS = [{ id: "c1", name: "Heart club" }];
const ANSWER = {
  title: "Coffee and the heart",
  turns: [{ q: "does coffee raise heart risk" }],
};

function paperTitles(query, saved = [PAPER]) {
  return loadLibrarySearch({ saved, history: [], libraryQuery: query, collections: COLLECTIONS })
    .visibleSaved.map((s) => s.title);
}
function answerTitles(query) {
  return loadLibrarySearch({ saved: [], history: [ANSWER], libraryQuery: query })
    .visibleLibraryAnswers.map((h) => h.title);
}

/* Item 10: Library paper search. */

await test("coauthor held only in authorsFull is found (Garcia)", () => {
  assert.deepEqual(paperTitles("Garcia"), [PAPER.title]);
});

await test("venue held only in the source field is found (Nature)", () => {
  assert.deepEqual(paperTitles("Nature"), [PAPER.title]);
});

await test("unaccented query finds accented title words (cafe, Muller)", () => {
  assert.deepEqual(paperTitles("cafe"), [PAPER.title]);
  assert.deepEqual(paperTitles("Muller"), [PAPER.title]);
});

await test("accented query finds the folded record too (García, café)", () => {
  assert.deepEqual(paperTitles("García"), [PAPER.title]);
  assert.deepEqual(paperTitles("café"), [PAPER.title]);
});

await test("doi link form query matches the bare stored doi", () => {
  assert.deepEqual(paperTitles("https://doi.org/10.1234/abc"), [PAPER.title]);
  assert.deepEqual(paperTitles("http://dx.doi.org/10.1234/abc"), [PAPER.title]);
  assert.deepEqual(paperTitles("HTTPS://DOI.ORG/10.1234/ABC"), [PAPER.title]);
});

await test("doi colon form query matches the bare stored doi", () => {
  assert.deepEqual(paperTitles("doi:10.1234/abc"), [PAPER.title]);
  assert.deepEqual(paperTitles("doi: 10.1234/abc"), [PAPER.title]);
});

await test("bare and link form queries match a link form stored doi", () => {
  assert.deepEqual(paperTitles("10.9999/xyz", [PAPER_ARRAY_AUTHORS]), [PAPER_ARRAY_AUTHORS.title]);
  assert.deepEqual(paperTitles("https://doi.org/10.9999/xyz", [PAPER_ARRAY_AUTHORS]), [PAPER_ARRAY_AUTHORS.title]);
});

await test("authorsFull held as a list is searched", () => {
  assert.deepEqual(paperTitles("Osei", [PAPER_ARRAY_AUTHORS]), [PAPER_ARRAY_AUTHORS.title]);
});

await test("termwise paper search still holds across fields, and a stray term excludes", () => {
  assert.deepEqual(paperTitles("Dong 2023"), [PAPER.title]);
  assert.deepEqual(paperTitles("Garcia Nature"), [PAPER.title]);
  assert.deepEqual(paperTitles("Garcia Smith"), []);
});

await test("collection name search still holds", () => {
  assert.deepEqual(paperTitles("Heart club"), [PAPER.title]);
});

await test("malformed authorsFull and source values do not throw or match as objects", () => {
  const odd = { ...PAPER_ARRAY_AUTHORS, authorsFull: { x: 1 }, source: { y: 2 } };
  assert.deepEqual(paperTitles("Plain", [odd]), [odd.title]);
  assert.deepEqual(paperTitles("object", [odd]), []);
});

await test("search placeholder still promises title, author, journal, or collection", () => {
  assert.ok(
    appSource.includes('placeholder="Search by title, author, journal, or collection"'),
    "Library search placeholder changed"
  );
});

/* Item 10: Library answers search. */

await test("answers search is termwise across title and turn questions (coffee heart)", () => {
  assert.deepEqual(answerTitles("coffee heart"), [ANSWER.title]);
  assert.deepEqual(answerTitles("coffee risk"), [ANSWER.title]);
});

await test("answers search still excludes a term found nowhere", () => {
  assert.deepEqual(answerTitles("coffee banana"), []);
});

/* Item 12: Excel cap toast, diagram log, import heading. */

await test("Library Excel button reads the export result and toasts the capped count", () => {
  const at = appSource.indexOf("Download your top 20 saved papers");
  assert.ok(at !== -1, "Library Excel button not found");
  const handler = appSource.slice(at, at + 1000);
  assert.ok(handler.includes("const excelResult = await exportTopPapersExcel(saved"),
    "Library Excel handler still ignores the export result");
  assert.ok(handler.includes("excelResult.capped"),
    "Library Excel handler never checks the capped flag");
  assert.ok(handler.includes("Exported the top 20 of ${excelResult.total} papers."),
    "Library Excel handler does not toast the capped count the bibliography way");
  assert.ok(handler.includes('logExport("Excel", "cerebrum-saved-papers.xlsx")'),
    "Library Excel export lost its downloads list entry");
});

await test("Saved diagrams SVG download logs to the downloads and imports list", () => {
  assert.ok(appSource.includes('libDownload("SVG", fcSlug(fc.title) + ".svg"'),
    "diagram SVG download does not go through the logging download path");
  assert.ok(!appSource.includes('download(fcSlug(fc.title) + ".svg"'),
    "diagram SVG download still calls download directly with no log entry");
});

await test("a capped import returns one cap error for many unread papers", () => {
  let bib = "";
  for (let i = 0; i < 600; i++) bib += `@article{k${i}, title={Paper ${i}}, author={Doe, Jane}, year={2020}}\n`;
  const result = importCitations(bib);
  assert.equal(result.papers.length, 500);
  assert.equal(result.errors.length, 1);
  assert.ok(result.errors[0].includes("Only the first 500 were read."));
});

await test("import preview heading names papers past the cap instead of counting error lines", () => {
  const at = appSource.indexOf("{importPreview.errors.length > 0 && (");
  assert.ok(at !== -1, "import preview error block not found");
  const block = appSource.slice(at, at + 1400);
  assert.ok(block.includes('e.includes("Only the first")'),
    "import heading never looks for the cap error");
  assert.ok(block.includes("Papers past the first ${"),
    "import heading does not name the cap the papers past it were not read");
  assert.ok(block.includes("in this file were not read"),
    "import heading does not say the papers past the cap were not read");
  assert.ok(block.includes("could not be read"),
    "import heading lost the plain unread count for the no cap case");
});

/* Item 13: peek DOI normalization. */

await test("peek DOI link and label run through normalizeSourceDoi", () => {
  assert.ok(!appSource.includes("https://doi.org/${peekSaved.doi}"),
    "peek DOI href still doubles the prefix on a link form doi");
  assert.ok(!appSource.includes("DOI: {peekSaved.doi}"),
    "peek DOI label still shows the raw stored doi");
  assert.ok(appSource.includes("{normalizeSourceDoi(peekSaved) && ("),
    "peek DOI button is not hidden when no valid doi remains");
  assert.ok(appSource.includes("href={`https://doi.org/${normalizeSourceDoi(peekSaved)}`}"),
    "peek DOI href is not built from the normalized doi");
  assert.ok(appSource.includes("DOI: {normalizeSourceDoi(peekSaved)}"),
    "peek DOI label is not the normalized doi");
});

await test("normalizeSourceDoi strips the link form and refuses junk", () => {
  const start = appSource.indexOf("function normalizeSourceDoi(source) {");
  assert.ok(start !== -1, "normalizeSourceDoi not found");
  const end = appSource.indexOf("\n}\n", start);
  const normalizeSourceDoi = new Function(
    appSource.slice(start, end + 3) + "\nreturn normalizeSourceDoi;"
  )();
  assert.equal(normalizeSourceDoi({ doi: "https://doi.org/10.1234/abc" }), "10.1234/abc");
  assert.equal(normalizeSourceDoi({ doi: "10.1234/abc" }), "10.1234/abc");
  assert.equal(normalizeSourceDoi({ doi: "not a doi" }), null);
  assert.equal(normalizeSourceDoi({}), null);
});

/* Copy rule: no dash characters in the words this lane adds. */

await test("new user visible copy carries no dash characters", () => {
  for (const words of [
    "Exported the top 20 of ${excelResult.total} papers.",
    "in this file were not read",
    "Papers past the limit in this file were not read",
  ]) {
    assert.ok(appSource.includes(words), `copy not found: ${words}`);
    assert.ok(!/[-–—]/.test(words), `dash in copy: ${words}`);
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

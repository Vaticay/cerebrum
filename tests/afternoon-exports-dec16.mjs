/**
 * Afternoon exports pins, 2026-12-16, lane D, morning lane G item 6.
 *
 * Two paths still lost type and venue after the Dec 15 fixes:
 * zoteroItemOf hardcoded journalArticle and publicationTitle, so a
 * book saved to Zotero was filed as a journal article with its
 * publisher as the journal, and parseRIS read the venue from JO or
 * JF only, so a RIS chapter carrying its book title in T2, the
 * standard tag for it, imported with an empty journal.
 *
 * Unit tests against the real modules. No server, no network.
 * Run with: node tests/afternoon-exports-dec16.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { toRIS, toBibTeX, zoteroItemOf } = await import(join(root, "src/citationExport.js"));
const { parseRIS, parseBibTeX } = await import(join(root, "src/importCitations.js"));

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

function group(name) {
  console.log(`\n${name}`);
}

const BOOK = {
  title: "A Handbook",
  authorsFull: "Jane Doe, John Smith",
  journal: "Example Press",
  year: "2020",
  type: "book",
  doi: "10.1000/book1",
  url: "https://example.com/book",
};

const CHAPTER = {
  title: "A Chapter",
  authorsFull: "Jane Doe",
  journal: "The Big Handbook",
  year: "2021",
  type: "book-chapter",
  doi: "10.1000/chap1",
  url: "https://example.com/chapter",
};

// ══════════════════════════════════════════════════════════════════════
group("Zotero item type and venue field follow the stored type");

await test("a book is a Zotero book with the venue as publisher, other fields intact", () => {
  const item = zoteroItemOf(BOOK);
  assert.equal(item.itemType, "book");
  assert.equal(item.publisher, "Example Press");
  assert.ok(!("publicationTitle" in item), JSON.stringify(item));
  assert.ok(!("bookTitle" in item), JSON.stringify(item));
  assert.equal(item.title, "A Handbook");
  assert.deepEqual(item.creators, [
    { creatorType: "author", name: "Jane Doe" },
    { creatorType: "author", name: "John Smith" },
  ]);
  assert.equal(item.date, "2020");
  assert.equal(item.url, "https://example.com/book");
  assert.equal(item.DOI, "10.1000/book1");
});

await test("monograph and edited book are Zotero books with a publisher", () => {
  for (const type of ["monograph", "edited-book"]) {
    const item = zoteroItemOf({ ...BOOK, type });
    assert.equal(item.itemType, "book", type);
    assert.equal(item.publisher, "Example Press", type);
    assert.ok(!("publicationTitle" in item), type);
  }
});

await test("a book chapter is a bookSection with the venue as bookTitle", () => {
  const item = zoteroItemOf(CHAPTER);
  assert.equal(item.itemType, "bookSection");
  assert.equal(item.bookTitle, "The Big Handbook");
  assert.ok(!("publicationTitle" in item), JSON.stringify(item));
  assert.ok(!("publisher" in item), JSON.stringify(item));
  assert.equal(item.title, "A Chapter");
  assert.deepEqual(item.creators, [{ creatorType: "author", name: "Jane Doe" }]);
  assert.equal(item.date, "2021");
  assert.equal(item.url, "https://example.com/chapter");
  assert.equal(item.DOI, "10.1000/chap1");
});

await test("a proceedings article is a conferencePaper with the venue as bookTitle", () => {
  const item = zoteroItemOf({
    title: "A Talk", authorsFull: "Jane Doe", journal: "Proceedings of Examples",
    year: "2019", type: "proceedings-article",
  });
  assert.equal(item.itemType, "conferencePaper");
  assert.equal(item.bookTitle, "Proceedings of Examples");
  assert.ok(!("publicationTitle" in item), JSON.stringify(item));
});

await test("dissertation, report, webpage, dataset, and patent keep their type and venue", () => {
  const cases = [
    ["dissertation", "thesis"],
    ["report", "report"],
    ["webpage", "webpage"],
    ["dataset", "dataset"],
    ["patent", "patent"],
  ];
  for (const [type, itemType] of cases) {
    const item = zoteroItemOf({
      title: "T", authorsFull: "Jane Doe", journal: "The Venue", year: "2018", type,
    });
    assert.equal(item.itemType, itemType, type);
    assert.equal(item.publicationTitle, "The Venue", type);
    assert.equal(item.title, "T", type);
    assert.equal(item.date, "2018", type);
  }
});

await test("journal, unknown, and missing types keep the old journalArticle shape whole", () => {
  const expected = {
    itemType: "journalArticle",
    title: "A Paper",
    creators: [{ creatorType: "author", name: "Jane Doe" }],
    publicationTitle: "Journal of Examples",
    date: "2022",
    url: "https://example.com/paper",
  };
  for (const type of ["journal", "journal-article", "Journal", "other", "posted-content", "", undefined]) {
    const item = zoteroItemOf({
      title: "A Paper", authorsFull: "Jane Doe", journal: "Journal of Examples",
      year: "2022", type, url: "https://example.com/paper",
    });
    assert.deepEqual(item, expected, String(type));
  }
});

await test("stored type spelling is normalized the same way RIS and BibTeX normalize it", () => {
  assert.equal(zoteroItemOf({ ...BOOK, type: "BOOK" }).itemType, "book");
  assert.equal(zoteroItemOf({ ...CHAPTER, type: "Book Chapter" }).itemType, "bookSection");
  assert.equal(zoteroItemOf({ ...CHAPTER, type: "book_chapter" }).itemType, "bookSection");
});

await test("an empty venue still leaves the type venue field present and empty", () => {
  const book = zoteroItemOf({ title: "T", type: "book" });
  assert.equal(book.publisher, "");
  assert.ok(!("DOI" in book), JSON.stringify(book));
  const chapter = zoteroItemOf({ title: "T", type: "book-chapter" });
  assert.equal(chapter.bookTitle, "");
});

// ══════════════════════════════════════════════════════════════════════
group("RIS import reads T2 as the journal fallback");

await test("a chapter record with the book title in T2 imports it as the journal", () => {
  const { papers, errors } = parseRIS([
    "TY  - CHAP",
    "AU  - Doe, Jane",
    "TI  - A Chapter",
    "T2  - The Big Handbook",
    "PY  - 2021",
    "ER  - ",
  ].join("\n"));
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(papers.length, 1);
  assert.equal(papers[0].type, "book-chapter");
  assert.equal(papers[0].journal, "The Big Handbook");
  assert.equal(papers[0].title, "A Chapter");
  assert.equal(papers[0].authors, "Jane Doe");
});

await test("T2 is the fallback for book and journal records too, lowercase tag included", () => {
  const book = parseRIS("TY  - BOOK\nTI  - A Handbook\nT2  - Example Press\nER  - ");
  assert.equal(book.papers[0].type, "book");
  assert.equal(book.papers[0].journal, "Example Press");
  const jour = parseRIS("TY  - JOUR\nTI  - A Paper\nt2  - Journal of Examples\nER  - ");
  assert.equal(jour.papers[0].journal, "Journal of Examples");
});

await test("JO and JF keep priority over T2, and JO keeps priority over JF", () => {
  const all = parseRIS("TY  - JOUR\nTI  - T\nJO  - The JO Journal\nJF  - The JF Journal\nT2  - The T2 Title\nER  - ");
  assert.equal(all.papers[0].journal, "The JO Journal");
  const jf = parseRIS("TY  - JOUR\nTI  - T\nJF  - The JF Journal\nT2  - The T2 Title\nER  - ");
  assert.equal(jf.papers[0].journal, "The JF Journal");
  const blankJo = parseRIS("TY  - CHAP\nTI  - T\nJO  - \nT2  - The Big Handbook\nER  - ");
  assert.equal(blankJo.papers[0].journal, "The Big Handbook");
});

// ══════════════════════════════════════════════════════════════════════
group("Book and chapter round trips, both ways");

await test("stored book exports to RIS and reimports as a book with its venue, then saves to Zotero as a book", () => {
  const ris = toRIS([BOOK]);
  assert.ok(ris.startsWith("TY  - BOOK"), ris);
  const { papers, errors } = parseRIS(ris);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(papers[0].type, "book");
  assert.equal(papers[0].journal, "Example Press");
  assert.equal(papers[0].title, "A Handbook");
  const item = zoteroItemOf(papers[0]);
  assert.equal(item.itemType, "book");
  assert.equal(item.publisher, "Example Press");
});

await test("a RIS book carrying T2 imports, re exports as BOOK, and reimports with type and venue", () => {
  const first = parseRIS([
    "TY  - BOOK",
    "AU  - Doe, Jane",
    "TI  - A Handbook",
    "T2  - Example Press",
    "PY  - 2020",
    "ER  - ",
  ].join("\n"));
  assert.equal(first.papers[0].type, "book");
  assert.equal(first.papers[0].journal, "Example Press");
  const ris = toRIS(first.papers);
  assert.ok(ris.startsWith("TY  - BOOK"), ris);
  assert.ok(ris.includes("JO  - Example Press"), ris);
  const second = parseRIS(ris);
  assert.equal(second.papers[0].type, "book");
  assert.equal(second.papers[0].journal, "Example Press");
  const item = zoteroItemOf(first.papers[0]);
  assert.equal(item.itemType, "book");
  assert.equal(item.publisher, "Example Press");
});

await test("stored chapter exports to RIS and reimports as a chapter with its book, then saves to Zotero as a bookSection", () => {
  const ris = toRIS([CHAPTER]);
  assert.ok(ris.startsWith("TY  - CHAP"), ris);
  const { papers, errors } = parseRIS(ris);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(papers[0].type, "book-chapter");
  assert.equal(papers[0].journal, "The Big Handbook");
  assert.equal(papers[0].title, "A Chapter");
  const item = zoteroItemOf(papers[0]);
  assert.equal(item.itemType, "bookSection");
  assert.equal(item.bookTitle, "The Big Handbook");
});

await test("a RIS chapter carrying T2 imports, re exports as CHAP, and reimports with type and book", () => {
  const first = parseRIS([
    "TY  - CHAP",
    "AU  - Doe, Jane",
    "TI  - A Chapter",
    "T2  - The Big Handbook",
    "PY  - 2021",
    "ER  - ",
  ].join("\n"));
  assert.equal(first.papers[0].type, "book-chapter");
  assert.equal(first.papers[0].journal, "The Big Handbook");
  const ris = toRIS(first.papers);
  assert.ok(ris.startsWith("TY  - CHAP"), ris);
  assert.ok(ris.includes("JO  - The Big Handbook"), ris);
  const second = parseRIS(ris);
  assert.equal(second.papers[0].type, "book-chapter");
  assert.equal(second.papers[0].journal, "The Big Handbook");
  const item = zoteroItemOf(first.papers[0]);
  assert.equal(item.itemType, "bookSection");
  assert.equal(item.bookTitle, "The Big Handbook");
});

await test("book and chapter also round trip through BibTeX with type and venue", () => {
  const bookBib = toBibTeX([BOOK]);
  assert.ok(bookBib.startsWith("@book{"), bookBib);
  assert.ok(bookBib.includes("publisher = {Example Press}"), bookBib);
  const bookBack = parseBibTeX(bookBib);
  assert.equal(bookBack.papers[0].type, "book");
  assert.equal(bookBack.papers[0].journal, "Example Press");

  const chapterBib = toBibTeX([CHAPTER]);
  assert.ok(chapterBib.startsWith("@incollection{"), chapterBib);
  assert.ok(chapterBib.includes("booktitle = {The Big Handbook}"), chapterBib);
  const chapterBack = parseBibTeX(chapterBib);
  assert.equal(chapterBack.papers[0].type, "book-chapter");
  assert.equal(chapterBack.papers[0].journal, "The Big Handbook");
});

// ══════════════════════════════════════════════════════════════════════
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

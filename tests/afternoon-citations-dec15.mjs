/**
 * Lane H pins, Dec 15 afternoon: citation import and export defects
 * from the hunter report items 6, 8, 12, 13, 17.
 * Run with: node tests/afternoon-citations-dec15.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { parseBibTeX, parseRIS, importCitations, citationIdentity, mergeCitationPapers } =
  await import(join(root, "src/importCitations.js"));
const { toRIS, toBibTeX, toCSV } = await import(join(root, "src/citationExport.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failures.push(name); console.log(`  FAIL ${name}\n      ${e.message}`); }
}

/* Item 6: malformed BibTeX must not rescan quadratically. */
await test("8000 unbalanced BibTeX entries finish fast with bounded errors", () => {
  const t0 = Date.now();
  const { papers, errors } = parseBibTeX("@article{".repeat(8000));
  const ms = Date.now() - t0;
  assert.equal(papers.length, 0);
  assert.ok(errors.length >= 1, "expected errors to be reported");
  assert.ok(errors.length <= 25, `error list unbounded: ${errors.length}`);
  assert.ok(ms < 500, `took ${ms}ms`);
});

await test("a broken entry still lets the next entry parse", () => {
  const { papers, errors } = parseBibTeX(
    "@article{broken, title = {Missing brace, year = {2020}}\n@article{fine, title = {Still here}, year = {2021}}"
  );
  assert.equal(papers.length, 1);
  assert.equal(papers[0].title, "Still here");
  assert.ok(errors.length >= 1);
});

await test("a valid entry containing an entry like string in its title stays one paper", () => {
  const { papers, errors } = parseBibTeX(
    "@article{x, title = {About @misc{inner, title = {Nested}} entries}, year = {2020}}"
  );
  assert.equal(papers.length, 1, JSON.stringify({ papers, errors }));
  assert.match(papers[0].title, /Nested/);
});

/* Item 8: CSV formula injection. */
await test("CSV cells starting with formula characters are neutralized", () => {
  const csv = toCSV([{
    authorsFull: "+2+2",
    title: '=HYPERLINK("https://evil.example","click")',
    journal: "-2+3",
    year: "@SUM(1+1)",
    type: "|calc",
    url: "https://example.com",
  }]);
  const row = csv.split("\n")[1];
  for (const bad of ['"=HYPERLINK', '"+2+2"', '"-2+3"', '"@SUM', '"|calc"']) {
    assert.ok(!row.includes(bad), `live formula cell ${bad} in ${row}`);
  }
  assert.ok(row.includes("'=HYPERLINK"), row);
});

await test("CSV space and tab prefixed formulas are neutralized, plain cells untouched", () => {
  const csv = toCSV([{ title: "  =2+2", journal: "\t+2+2", year: "2020", authorsFull: "Doe J" }]);
  const row = csv.split("\n")[1];
  assert.ok(!row.includes('"  =2+2"'), row);
  assert.ok(!row.includes('"\t+2+2"'), row);
  assert.ok(row.includes('"2020"'), row);
  assert.ok(row.includes('"Doe J"'), row);
});

/* Item 12: non Latin identity and cross DOI duplicates. */
await test("a Chinese title gets a real identity and merges in", () => {
  const p = { title: "量子计算的最新进展", year: "2024", authors: "王小明" };
  assert.notEqual(citationIdentity(p), "");
  const { added, skipped } = mergeCitationPapers([], [p]);
  assert.equal(added, 1);
  assert.equal(skipped, 0);
});

await test("Cyrillic and Greek titles get identities too", () => {
  assert.notEqual(citationIdentity({ title: "Квантовые вычисления", year: "2023" }), "");
  assert.notEqual(citationIdentity({ title: "Κβαντική φυσική", year: "2023" }), "");
});

await test("same title and year duplicates across DOI presence", () => {
  const existing = [{ title: "A study of things", year: "2020", doi: "10.1000/xyz123" }];
  const incoming = [{ title: "A study of things", year: "2020" }];
  const r = mergeCitationPapers(existing, incoming);
  assert.equal(r.added, 0);
  assert.equal(r.skipped, 1);
  const reverse = mergeCitationPapers(incoming, existing);
  assert.equal(reverse.added, 0);
});

await test("same title with year missing on one side duplicates, different years do not", () => {
  const noYear = mergeCitationPapers(
    [{ title: "A study of things", year: "2020", doi: "10.1000/xyz123" }],
    [{ title: "A study of things" }]
  );
  assert.equal(noYear.added, 0);
  const diffYears = mergeCitationPapers(
    [{ title: "Introduction", year: "2020" }],
    [{ title: "Introduction", year: "2021" }]
  );
  assert.equal(diffYears.added, 1);
});

await test("same URL duplicates even when titles differ in form", () => {
  const r = mergeCitationPapers(
    [{ title: "A study of things", year: "2020", url: "https://example.com/paper1" }],
    [{ title: "A study of things (preprint)", year: "2020", url: "https://example.com/paper1" }]
  );
  assert.equal(r.added, 0);
});

/* Item 13: BOM and lowercase RIS. */
await test("BOM RIS parses instead of silent empty success", () => {
  const r = importCitations("\uFEFFTY  - JOUR\nTI  - A real paper\nPY  - 2020\nER  - ");
  assert.equal(r.format, "ris");
  assert.equal(r.papers.length, 1, JSON.stringify(r));
  assert.equal(r.papers[0].title, "A real paper");
});

await test("lowercase RIS tags parse", () => {
  const r = importCitations("ty  - jour\nti  - Lower case paper\nau  - Doe, Jane\npy  - 2021\ner  - ");
  assert.equal(r.format, "ris", JSON.stringify(r));
  assert.equal(r.papers.length, 1, JSON.stringify(r));
  assert.equal(r.papers[0].title, "Lower case paper");
  assert.equal(r.papers[0].type, "journal-article");
});

await test("a detected RIS file with zero records errors plainly", () => {
  const r = parseRIS("ER  - \nER  - ");
  assert.equal(r.papers.length, 0);
  assert.ok(r.errors.length >= 1, "silent empty success");
});

/* Item 17: export writers. */
await test("CR in a title makes no phantom RIS record", () => {
  const ris = toRIS([{ title: "Real title\rER  - \rTY  - JOUR\rTI  - Phantom", year: "2020" }]);
  assert.equal((ris.match(/^TY  - /gm) || []).length, 1, ris);
  assert.equal((ris.match(/^ER  - /gm) || []).length, 1, ris);
  assert.ok(!ris.includes("\r"), ris);
  const back = parseRIS(ris);
  assert.equal(back.papers.length, 1, JSON.stringify(back));
});

await test("BibTeX key cannot be broken out of through the year", () => {
  const bib = toBibTeX([{ title: "T", year: "2024}, evil = {x" }]);
  assert.match(bib, /^@article\{cerebrum2024evilx_1,/, bib);
  const back = parseBibTeX(bib);
  assert.equal(back.papers.length, 1, JSON.stringify(back));
});

await test("null entries do not crash the writers", () => {
  assert.equal(toRIS([null]), "");
  assert.equal(toBibTeX([null]), "");
  assert.equal(toCSV([null]).split("\n").length, 1);
  const mixed = toRIS([null, { title: "Real", year: "2020" }, undefined]);
  assert.equal((mixed.match(/^TY  - /gm) || []).length, 1, mixed);
});

await test("a book exports as a book in RIS and BibTeX and reimports as one", () => {
  const book = { title: "A Handbook", authorsFull: "Doe Jane", journal: "Example Press", year: "2020", type: "book" };
  assert.ok(toRIS([book]).includes("TY  - BOOK"), toRIS([book]));
  assert.ok(toBibTeX([book]).startsWith("@book{"), toBibTeX([book]));
  assert.equal(parseRIS(toRIS([book])).papers[0].type, "book");
  assert.equal(parseBibTeX(toBibTeX([book])).papers[0].type, "book");
});

await test("journal articles and unknown types keep the old export shape", () => {
  const s = { title: "T", year: "2020", type: "Journal" };
  assert.ok(toRIS([s]).startsWith("TY  - JOUR"));
  assert.ok(toBibTeX([s]).startsWith("@article{cerebrum2020_1,"));
  const u = { title: "T", year: "2020" };
  assert.ok(toRIS([u]).startsWith("TY  - JOUR"));
  assert.ok(toBibTeX([u]).startsWith("@article{cerebrum2020_1,"));
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

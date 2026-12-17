/**
 * Morning wave Dec 17 2026, Lane D, item 8: abstracts dropped on
 * citation import and on RIS and BibTeX export.
 * Run with: node tests/morning-abstracts-dec17.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { parseBibTeX, parseRIS, importCitations } = await import(join(root, "src/importCitations.js"));
const { toRIS, toBibTeX, toCSV, zoteroItemOf } = await import(join(root, "src/citationExport.js"));
const appSrc = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const SUMMARY = "Sleep helps memory stick. People who slept recalled more words the next day.";

await test("RIS import reads the AB tag into abstract, wrapped lines joined", () => {
  const { papers, errors } = parseRIS([
    "TY  - JOUR",
    "AU  - Doe, Jane",
    "TI  - Sleep and memory",
    "PY  - 2023",
    "AB  - Sleep helps memory stick. People who slept",
    "recalled more words the next day.",
    "ER  - ",
  ].join("\n"));
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(papers[0].abstract, SUMMARY);
});

await test("RIS import falls back to N2 when no AB is present, AB wins over N2", () => {
  const n2 = parseRIS("TY  - JOUR\nTI  - T\nN2  - From the note tag.\nER  - \n");
  assert.equal(n2.papers[0].abstract, "From the note tag.");
  const both = parseRIS("TY  - JOUR\nTI  - T\nN2  - Note text.\nAB  - Real abstract.\nER  - \n");
  assert.equal(both.papers[0].abstract, "Real abstract.");
});

await test("BibTeX import reads the abstract field, decoded and cleaned", () => {
  const { papers, errors } = parseBibTeX(`@article{doe2023,
  author = {Doe, Jane},
  title = {Sleep and memory},
  year = {2023},
  abstract = {Sleep helps memory stick.  People who slept
    recalled more words the next day.}
}`);
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(papers[0].abstract, SUMMARY);
});

await test("papers with no summary in the file import with an empty abstract", () => {
  assert.equal(parseRIS("TY  - JOUR\nTI  - T\nER  - \n").papers[0].abstract, "");
  assert.equal(parseBibTeX("@article{x, title = {T}}").papers[0].abstract, "");
});

await test("an oversized abstract is bounded on import, both formats", () => {
  const big = "word ".repeat(4000).trim();
  const ris = parseRIS(`TY  - JOUR\nTI  - T\nAB  - ${big}\nER  - \n`).papers[0];
  const bib = parseBibTeX(`@article{x, title = {T}, abstract = {${big}}}`).papers[0];
  for (const p of [ris, bib]) {
    assert.ok(p.abstract.length > 0 && p.abstract.length <= 10000, String(p.abstract.length));
    assert.ok(big.startsWith(p.abstract), "kept text is a prefix of the file text");
  }
});

const SAVED = {
  authors: "Jane Doe", title: "Sleep and memory", journal: "Journal of Sleep",
  year: "2023", doi: "10.1234/sleep.1", url: "https://doi.org/10.1234/sleep.1",
  type: "journal-article", abstract: SUMMARY,
};

await test("RIS export writes an AB line", () => {
  assert.ok(toRIS([SAVED]).includes(`AB  - ${SUMMARY}`), toRIS([SAVED]));
});

await test("BibTeX export writes an abstract field", () => {
  assert.ok(toBibTeX([SAVED]).includes(`abstract = {${SUMMARY}}`), toBibTeX([SAVED]));
});

await test("no abstract, no AB line and no abstract field", () => {
  const bare = { ...SAVED, abstract: "   " };
  assert.ok(!/^AB\s+-/m.test(toRIS([bare])), toRIS([bare]));
  assert.ok(!toBibTeX([bare]).includes("abstract"), toBibTeX([bare]));
});

await test("Zotero style round trip keeps the summary, RIS and BibTeX", () => {
  const risBack = importCitations(toRIS([SAVED])).papers[0];
  assert.equal(risBack.abstract, SUMMARY);
  assert.equal(risBack.title, SAVED.title);
  const bibBack = importCitations(toBibTeX([SAVED])).papers[0];
  assert.equal(bibBack.abstract, SUMMARY);
  assert.equal(bibBack.title, SAVED.title);
});

await test("abstracts with structural characters survive both round trips", () => {
  const tricky = { ...SAVED, abstract: "Costs rose 50% & fell {sharply} under_score #tag $5 ~approx ^2 \\ path." };
  /* BibTeX brace escapes decode to the words alone, the same cleaning
     titles already get; every other structural character returns. */
  assert.equal(importCitations(toBibTeX([tricky])).papers[0].abstract,
    "Costs rose 50% & fell sharply under_score #tag $5 ~approx ^2 \\ path.");
  assert.equal(importCitations(toRIS([tricky])).papers[0].abstract, tricky.abstract);
});

await test("a line break inside a stored abstract cannot split the RIS record", () => {
  const out = toRIS([{ ...SAVED, abstract: "First line.\nER  - \nTY  - JOUR\nSecond line." }]);
  assert.equal((out.match(/^ER\s+-/gm) || []).length, 1, out);
  assert.equal(parseRIS(out).papers.length, 1);
});

await test("CSV export carries the abstract in its own column", () => {
  const csv = toCSV([SAVED]);
  assert.ok(csv.split("\n")[0].split(",").includes("abstract"), csv);
  assert.ok(csv.includes(`"${SUMMARY}"`), csv);
});

await test("Zotero item carries the abstract as abstractNote", () => {
  assert.equal(zoteroItemOf(SAVED).abstractNote, SUMMARY);
  assert.ok(!("abstractNote" in zoteroItemOf({ ...SAVED, abstract: "" })));
});

await test("import modal copy says summaries come along when the file carries them", () => {
  assert.ok(!appSrc.includes("do not include summaries"), "old copy still present");
  assert.ok(appSrc.includes("summaries come along when the file carries them"), "new copy missing");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Lane A pins, Dec 15 evening: citations round trip, hunter items 9 and 22.
 * Run with: node tests/evening-citations-dec15.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { parseBibTeX, parseRIS, importCitations } =
  await import(join(root, "src/importCitations.js"));
const { toRIS, toBibTeX, citationAuthorNames } =
  await import(join(root, "src/citationExport.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failures.push(name); console.log(`  FAIL ${name}\n      ${e.message}`); }
}

/* Item 9: RIS authors stored canonical First Last, round trips whole. */
await test("RIS authors import as First Last, not shredded Last First pairs", () => {
  const { papers, errors } = parseRIS(
    "TY  - JOUR\nAU  - Doe, Jane\nAU  - Smith, John\nTI  - Paper One\nPY  - 2020\nER  - "
  );
  assert.equal(errors.length, 0, JSON.stringify(errors));
  assert.equal(papers[0].authors, "Jane Doe, John Smith");
});

await test("RIS to BibTeX round trip keeps two authors whole", () => {
  const first = parseRIS("TY  - JOUR\nAU  - Doe, Jane\nAU  - Smith, John\nTI  - Paper One\nPY  - 2020\nER  - ");
  const bib = toBibTeX(first.papers);
  assert.ok(bib.includes("author = {Jane Doe and John Smith}"), bib);
  const back = parseBibTeX(bib);
  assert.equal(back.papers[0].authors, "Jane Doe, John Smith");
});

await test("RIS to RIS round trip keeps two authors whole", () => {
  const first = parseRIS("TY  - JOUR\nAU  - Jiang, F.\nAU  - Doudna, J. A.\nTI  - Paper One\nPY  - 2017\nER  - ");
  assert.equal(first.papers[0].authors, "F. Jiang, J. A. Doudna");
  const ris = toRIS(first.papers);
  assert.equal((ris.match(/^AU  - /gm) || []).length, 2, ris);
  assert.ok(ris.includes("AU  - F. Jiang"), ris);
  assert.ok(ris.includes("AU  - J. A. Doudna"), ris);
  assert.equal(parseRIS(ris).papers[0].authors, "F. Jiang, J. A. Doudna");
});

await test("a single RIS author and particle surnames and suffixes stay whole", () => {
  const one = parseRIS("TY  - BOOK\nA1  - Doe, Jane\nT1  - A Handbook\nER  - ");
  assert.equal(one.papers[0].authors, "Jane Doe");
  const mixed = parseRIS(
    "TY  - JOUR\nAU  - van der Berg, Jan\nAU  - Doe, John, Jr.\nAU  - Plato\nTI  - T\nER  - "
  );
  assert.equal(mixed.papers[0].authors, "Jan van der Berg, John Doe Jr., Plato");
  const bib = toBibTeX(mixed.papers);
  assert.ok(bib.includes("Jan van der Berg and John Doe Jr. and Plato"), bib);
});

await test("already stored shredded authors repair on export", () => {
  assert.deepEqual(
    citationAuthorNames({ authors: "Doe, Jane, Smith, John" }),
    ["Jane Doe", "John Smith"]
  );
  assert.deepEqual(
    citationAuthorNames({ authorsFull: "Jiang, F., Doudna, J. A." }),
    ["F. Jiang", "J. A. Doudna"]
  );
  assert.deepEqual(
    citationAuthorNames({ authors: "Doe, Jane" }),
    ["Jane Doe"]
  );
  const bib = toBibTeX([{ title: "T", authorsFull: "Doe, Jane, Smith, John" }]);
  assert.ok(bib.includes("author = {Jane Doe and John Smith}"), bib);
  const ris = toRIS([{ title: "T", authors: "Doe, Jane, Smith, John" }]);
  assert.equal((ris.match(/^AU  - /gm) || []).length, 2, ris);
});

await test("canonical and display author lists are not repaired into pairs", () => {
  assert.deepEqual(
    citationAuthorNames({ authorsFull: "Jane Doe, John Smith" }),
    ["Jane Doe", "John Smith"]
  );
  assert.deepEqual(
    citationAuthorNames({ authorsFull: "Dong J, Zhan X, Sun H, Li Y" }),
    ["Dong J", "Zhan X", "Sun H", "Li Y"]
  );
  assert.deepEqual(
    citationAuthorNames({ authorsFull: "Mary Jane Watson, Peter Parker, Gwen Stacy, Miles Morales" }),
    ["Mary Jane Watson", "Peter Parker", "Gwen Stacy", "Miles Morales"]
  );
  assert.deepEqual(
    citationAuthorNames({ authors: "Dong J et al." }),
    ["Dong J"]
  );
  assert.deepEqual(
    citationAuthorNames({ authorsFull: "王小明, 李雷" }),
    ["王小明", "李雷"]
  );
});

/* Item 22: BibTeX fidelity. */
await test("quoted BibTeX values decode like braced values", () => {
  const quoted = parseBibTeX(
    '@article{x, author = "M{\\"u}ller, J{\\"o}rg", title = "Caf{\\\'e} {DNA} study", journal = "J. {T}esting", year = "2020"}'
  );
  assert.equal(quoted.errors.length, 0, JSON.stringify(quoted.errors));
  assert.equal(quoted.papers[0].authors, "Jörg Müller");
  assert.equal(quoted.papers[0].title, "Café DNA study");
  assert.equal(quoted.papers[0].journal, "J. Testing");
});

await test("@string expands in fields and concatenation, case does not matter", () => {
  const r = parseBibTeX(
    "@STRING{JTEST = {Journal of Testing}}\n" +
    "@string{letters = \" Letters\"}\n" +
    "@article{x, title = {T}, journal = jtest # letters, year = {2020}}\n" +
    "@article{y, title = {U}, journal = JTest, year = {2021}}"
  );
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  assert.equal(r.papers.length, 2);
  assert.equal(r.papers[0].journal, "Journal of Testing Letters");
  assert.equal(r.papers[1].journal, "Journal of Testing");
});

await test("@string can build on an earlier @string and use parentheses", () => {
  const r = parseBibTeX(
    "@string(a = {Journal})\n@string{b = a # { of Testing}}\n" +
    "@article{x, title = {T}, journal = b, year = {2020}}"
  );
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  assert.equal(r.papers[0].journal, "Journal of Testing");
});

await test("@comment and @preamble are skipped without errors", () => {
  const r = parseBibTeX(
    "@comment{@article{fake, title = {Fake}}}\n" +
    '@preamble{"\\\\newcommand{\\\\x}{y}"}\n' +
    "@comment(plain words)\n" +
    "@article{x, title = {Real}, year = {2020}}"
  );
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  assert.equal(r.papers.length, 1);
  assert.equal(r.papers[0].title, "Real");
});

await test("a file with only @string or @comment says no entries were found", () => {
  for (const src of ["@string{j = {J}}", "@comment{hello}", "@preamble{\"x\"}"]) {
    const r = parseBibTeX(src);
    assert.equal(r.papers.length, 0, src);
    assert.ok(r.errors.length >= 1, `silent empty success for ${src}`);
  }
});

await test("parenthesis delimited entries count delimiters outside braces and quotes", () => {
  const braced = parseBibTeX("@article(x, title = {Study (part one}, year = {2020})");
  assert.equal(braced.errors.length, 0, JSON.stringify(braced.errors));
  assert.equal(braced.papers[0].title, "Study (part one");
  assert.equal(braced.papers[0].year, "2020");

  const quoted = parseBibTeX('@article(x, title = "Study (part one", year = {2020})');
  assert.equal(quoted.errors.length, 0, JSON.stringify(quoted.errors));
  assert.equal(quoted.papers[0].title, "Study (part one");
  assert.equal(quoted.papers[0].year, "2020");

  const closeInBraces = parseBibTeX("@article(x, title = {Study part one)}, year = {2020})");
  assert.equal(closeInBraces.errors.length, 0, JSON.stringify(closeInBraces.errors));
  assert.equal(closeInBraces.papers[0].title, "Study part one)");
  assert.equal(closeInBraces.papers[0].year, "2020");
});

await test("a parenthesis only BibTeX file is detected and imports", () => {
  const r = importCitations("@article(x, title = {T}, year = {2020})");
  assert.equal(r.format, "bibtex", JSON.stringify(r));
  assert.equal(r.papers.length, 1);
});

await test("anchored four digit years from any century import, longer numbers do not", () => {
  for (const [value, want] of [
    ["1859", "1859"], ["2101", "2101"], ["0999", "0999"],
    ["1859-01-01", "1859"], ["2024/01/01", "2024"],
    ["12024", ""], ["20245", ""], ["999", ""],
  ]) {
    const r = parseBibTeX(`@article{x, title = {T}, year = {${value}}}`);
    assert.equal(r.papers[0].year, want, `year ${value}`);
  }
  const date = parseBibTeX("@article{x, title = {T}, date = {1859-01-01}}");
  assert.equal(date.papers[0].year, "1859");
  const ris = parseRIS("TY  - JOUR\nTI  - T\nPY  - 1859/01/01\nER  - ");
  assert.equal(ris.papers[0].year, "1859");
  const risBad = parseRIS("TY  - JOUR\nTI  - T\nPY  - 12024\nER  - ");
  assert.equal(risBad.papers[0].year, "");
});

await test("RIS editors are not merged into authors", () => {
  const r = parseRIS(
    "TY  - CHAP\nAU  - Doe, Jane\nA2  - Editor, Ed\nED  - Other, Olive\nTI  - Chapter\nER  - "
  );
  assert.equal(r.papers[0].authors, "Jane Doe");
  const editedOnly = parseRIS("TY  - BOOK\nA2  - Editor, Ed\nTI  - Edited Volume\nER  - ");
  assert.equal(editedOnly.papers[0].authors, "");
  assert.equal(editedOnly.papers[0].title, "Edited Volume");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const away = await import(join(root, "src/desk/awayChanges.js"));
const cite = await import(join(root, "src/citationExport.js"));
const lib = await import(join(root, "src/librarySync.js"));
const imp = await import(join(root, "src/importCitations.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failures.push(name); console.log(`  FAIL ${name}: ${e.message}`); }
}

/* One DOI, every form a stranger can paste or a record can carry.
   The checker and the server already read all of these as the same
   paper. The Desk away news, the citation writers, the library
   sync merge, and the citation importer must read them the same
   way, or a held paper silently drops out of the news, exports
   with no DOI or a mangled one, and keys apart in a merge. */
const FORMS = [
  "10.1000/xyz123",
  "doi:10.1000/xyz123",
  "doi: 10.1000/xyz123",
  "https://doi.org/10.1000/xyz123",
  "https://www.doi.org/10.1000/xyz123",
  "www.doi.org/10.1000/xyz123",
  "doi.org/10.1000/xyz123",
  " https://doi.org/10.1000/xyz123 ",
  "https://doi.org/10.1000/xyz123?utm_source=x",
  "(10.1000/xyz123)",
  "10.1000/xyz123.",
];

await test("away news holds a paper however its DOI was written", () => {
  for (const form of FORMS) {
    assert.equal(away.normalizeDoiClient(form), "10.1000/xyz123", form);
  }
  assert.deepEqual(
    away.heldDois(
      { steps: [{ source: { doi: "doi:10.1000/xyz123" } }] },
      [{ doi: "https://www.doi.org/10.2000/abc" }]
    ),
    ["10.1000/xyz123", "10.2000/abc"]
  );
});

await test("a balanced parenthesis inside a DOI survives whole", () => {
  assert.equal(away.normalizeDoiClient("10.1000/xyz(1)"), "10.1000/xyz(1)");
  assert.equal(cite.citationDoiOf({ doi: "10.1000/xyz(1)" }), "10.1000/xyz(1)");
  assert.deepEqual(away.heldDois(null, [{ doi: "10.1000/xyz(1)" }]), ["10.1000/xyz(1)"]);
});

await test("a DOI with a space inside is not a DOI anywhere", () => {
  assert.equal(away.normalizeDoiClient("10.1000/abc def"), null);
  assert.equal(cite.citationDoiOf({ doi: "10.1000/abc def" }), "");
  assert.equal(imp.citationIdentity({ doi: "10.1000/abc def", title: "T", year: "2020" }).startsWith("doi:"), false);
});

await test("citation export carries the DOI however it was written", () => {
  for (const form of FORMS) {
    assert.equal(cite.citationDoiOf({ doi: form }), "10.1000/xyz123", form);
  }
  assert.equal(
    cite.citationDoiOf({ url: "https://doi.org/10.1000/xyz123?utm_source=x" }),
    "10.1000/xyz123"
  );
  const bib = cite.toBibTeX([{ title: "T", doi: "doi:10.1000/xyz123", year: 2020 }]);
  assert.ok(bib.includes("doi = {10.1000/xyz123}"), bib);
});

await test("library sync keys one paper one way however its DOI was written", () => {
  const keys = FORMS.map((form) =>
    lib.libraryItemKey("saved", { title: "T", year: 2020, doi: form }));
  assert.deepEqual([...new Set(keys)], ["doi:10.1000/xyz123"]);
});

await test("citation import reads every DOI form as the same paper", () => {
  for (const form of FORMS) {
    assert.equal(imp.citationIdentity({ doi: form }), "doi:10.1000/xyz123", form);
  }
  const { papers } = imp.parseBibTeX(
    "@article{x, title = {T}, doi = {https://www.doi.org/10.1000/xyz123}}"
  );
  assert.equal(papers[0].doi, "10.1000/xyz123");
});

await test("the Excel writer reads DOIs through the same shared rule", () => {
  const src = readFileSync(join(root, "src/exportExcel.js"), "utf8");
  assert.ok(src.includes("normalizeDoiBare"), "exportExcel keeps its own weak DOI copy");
});

/* A saved paper whose title is not in Latin letters still has a
   title. Keying it as a blank record made two different papers
   one identity in the sync merge, and the local one was lost. */
await test("library sync keeps different non Latin titles apart", () => {
  const a = { title: "睡眠与记忆巩固", year: 2024, authors: "王小明" };
  const c = { title: "阿尔茨海默病早期诊断", year: 2024, authors: "张伟" };
  assert.notEqual(lib.libraryItemKey("saved", a), lib.libraryItemKey("saved", c));
  const merged = lib.mergeLibraryLists("saved", [], [a], [c]);
  assert.deepEqual(merged.map((p) => p.title).sort(), [a.title, c.title].sort());
  const same = lib.mergeLibraryLists("saved", [], [a], [{ ...a }]);
  assert.equal(same.length, 1);
});

console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Evening wave Dec 16 2026, lane F pins. Item 5 denominator half,
 * item 14 example justification clearing, item 8 canonical DOI
 * lookup normalization in DerivationSurface.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const surfaceSrc = readFileSync(join(root, "src/derive/DerivationSurface.jsx"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("ok   " + name);
  } catch (e) {
    failures.push(name);
    console.log("FAIL " + name + "\n     " + String(e && e.message || e));
  }
}
const noDash = (text) => assert.ok(!/[-‐-―]/.test(text), "dash in copy: " + text);

/* Extract one top level function from the JSX source and run it.
 * Brace counting skips quoted strings. The helpers under test
 * carry no braces inside regex literals. */
function extractFunction(name) {
  const start = surfaceSrc.indexOf("function " + name + "(");
  assert.ok(start >= 0, name + " exists in DerivationSurface.jsx");
  let depth = 0;
  let quote = null;
  for (let i = start; i < surfaceSrc.length; i++) {
    const ch = surfaceSrc[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        const body = surfaceSrc.slice(start, i + 1);
        return new Function(body + "\nreturn " + name + ";")();
      }
    }
  }
  throw new Error(name + " body not closed");
}

/* Item 8: canonical DOI rule. */
await test("canonical DOI lookup normalization", () => {
  const normalize = extractFunction("normalizeDoiForLookup");
  const table = [
    ["10.1234/abc", "10.1234/abc"],
    ["  10.1234/ABC  ", "10.1234/abc"],
    ["doi:10.1234/abc", "10.1234/abc"],
    ["DOI: 10.1234/abc", "10.1234/abc"],
    ["https://doi.org/10.1234/abc", "10.1234/abc"],
    ["http://dx.doi.org/10.1234/abc", "10.1234/abc"],
    ["https://www.doi.org/10.1234/abc", "10.1234/abc"],
    ["https://www.dx.doi.org/10.1234/abc", "10.1234/abc"],
    ["https://doi.org/10.1234/abc?utm_source=chat", "10.1234/abc"],
    ["https://doi.org/10.1234/abc#abstract", "10.1234/abc"],
    ["https://doi.org/10.1234/abc?utm_source=chat#abstract", "10.1234/abc"],
    ["https://doi.org/10.1002%2Fanie.202001234", "10.1002/anie.202001234"],
    ["10.1234/abc%20def", null],
    ["10.1234/abc Smith 2020", null],
    ["10.1234/abc\nSmith 2020", null],
    ["10.1234/abc\tdef", null],
    ["10.1234/.", null],
    ["10.1234/..", null],
    ["10.1234/", null],
    ["10.1234", null],
    ["10.abc/def", null],
    ["10.123/abc", null],
    ["10.1234567890/abc", null],
    ["10.1234/abc.", "10.1234/abc"],
    ["10.1234/abc,", "10.1234/abc"],
    ["10.1234/abc;", "10.1234/abc"],
    ["10.1234/abc)", "10.1234/abc"],
    ["10.1234/abc).", "10.1234/abc"],
    ["10.1234/abc(def)", "10.1234/abc(def)"],
    ["10.1234/abc(def).", "10.1234/abc(def)"],
    ["10.1234/(sici)1097", "10.1234/(sici)1097"],
    ["10.1002/(SICI)1097-0258(19991230)18:24<3275::AID-SIM393>3.0.CO;2-#",
      "10.1002/(sici)1097-0258(19991230)18:24<3275::aid-sim393>3.0.co;2-#"],
    ["10.1234/abc%252fdef", "10.1234/abc%2fdef"],
    ["10.1234/abc%zz", "10.1234/abc%zz"],
    ["", null],
    [null, null],
    [undefined, null],
  ];
  for (const [input, want] of table) {
    assert.equal(normalize(input), want, JSON.stringify(input));
  }
});

/* Item 5: denominator and showing first wording. */
await test("evidence denominator names kept, citing papers, and citations", () => {
  const denominator = extractFunction("evidenceDenominatorText");
  const full = denominator({ kept: 120, citingPapers: 87, totalCitations: 540 });
  assert.equal(full,
    "120 sentences held from 87 citing papers, of 540 citations Semantic Scholar lists for this paper.");
  noDash(full);
  const one = denominator({ kept: 1, citingPapers: 1, totalCitations: 1 });
  assert.equal(one,
    "1 sentence held from 1 citing paper, of 1 citation Semantic Scholar lists for this paper.");
  noDash(one);
  assert.equal(denominator({ kept: 12, citingPapers: 0, totalCitations: 0 }),
    "12 sentences held.");
  assert.equal(denominator({ kept: 0, citingPapers: 3, totalCitations: 9 }),
    "Sentences held from 3 citing papers, of 9 citations Semantic Scholar lists for this paper.");
  assert.equal(denominator({ kept: 0, citingPapers: 0, totalCitations: 0 }), "");
  assert.equal(denominator({}), "");
  assert.equal(denominator(null), "");
});

await test("showing first line names the page against the held set", () => {
  const showing = extractFunction("showingFirstText");
  const items = Array.from({ length: 40 }, (_, i) => ({ sentence: "s" + i }));
  const line = showing({ kept: 120, items });
  assert.equal(line, "Showing the first 40 of 120 sentences held.");
  noDash(line);
  assert.equal(showing({ kept: 40, items }), "");
  assert.equal(showing({ kept: 120, items: [] }), "");
  assert.equal(showing({ kept: 2, items }), "");
  assert.equal(showing(null), "");
});

await test("denominator and showing first are wired on both claim surfaces", () => {
  assert.ok(surfaceSrc.includes("evidenceDenominatorText(ev)"),
    "EvidenceCounts prints the denominator");
  const uses = surfaceSrc.split("<EvidenceShowingFirst").length - 1;
  assert.equal(uses, 2, "showing first under chain and claim evidence lists");
});

/* Item 14: only the loaded example reason clears on an edit. */
await test("justification clears only while it equals the loaded example", () => {
  const shouldClear = extractFunction("shouldClearJustification");
  const example = "Written in my notes as the finding of the challenge trials.";
  assert.equal(shouldClear(example, example), true);
  assert.equal(shouldClear("My own reason, written by me.", example), false);
  assert.equal(shouldClear(example + " And more of mine.", example), false);
  assert.equal(shouldClear("", example), false);
  assert.equal(shouldClear("My own reason.", ""), false);
  assert.equal(shouldClear("", ""), false);
  assert.equal(shouldClear(null, example), false);
});

await test("both claim setters gate clearing on the example check", () => {
  const calls = surfaceSrc.split("shouldClearJustification(").length - 1;
  assert.ok(calls >= 4,
    "definition plus chain statement, chain DOI, and claim field uses, got " + calls);
  assert.ok(!surfaceSrc.includes('statementChanged) return { ...s, statement: capped, justification: "" }'),
    "chain statement edit no longer clears unconditionally");
  assert.ok(!surfaceSrc.includes('doiChanged ? { justification: "" }'),
    "chain DOI edit no longer clears unconditionally");
  assert.ok(!surfaceSrc.includes('changed ? { justification: "" }'),
    "claim field edit no longer clears unconditionally");
  assert.ok(surfaceSrc.includes("loadedExampleJustificationRef"),
    "claim mode tracks the loaded example reason");
  assert.ok(surfaceSrc.includes("exampleJustificationRef"),
    "chain mode tracks the loaded example reason");
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

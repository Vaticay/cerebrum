/**
 * Evening wave Dec 16, lane D pins. Item 8 canonical DOI rule in
 * the two copies this lane owns: claim DOI normalization in
 * functions/lib/stepcheck.mjs (read through checkClaimStep, since
 * the helper is not exported) and normalizeRetractionDoi in
 * functions/lib/retraction.js. Item 12: a balanced trailing
 * closing parenthesis is kept, an unbalanced one is trimmed.
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { normalizeRetractionDoi } = await import(join(root, "functions/lib/retraction.js"));
const { checkClaimStep, createStep } = await import(join(root, "functions/lib/stepcheck.mjs"));

const failures = [];
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push(name); console.log("FAIL " + name + "\n     " + String(e && e.message || e)); }
}

const ev = { status: "ready", counts: { supporting: 3, contradicting: 0, mentioning: 0 }, items: [] };
function claimDoi(doi) {
  const step = createStep({
    kind: "claim against a paper",
    statement: "A claim.",
    justification: "notes",
    source: { doi },
  });
  const r = checkClaimStep(step, ev);
  if (r.doi) {
    assert.equal(r.state, "supported", JSON.stringify(doi));
    return r.doi;
  }
  assert.equal(r.state, "cannot check", JSON.stringify(doi));
  assert.equal(r.reason, String(doi || "").trim() ? "That DOI does not look complete. Check it and try again." : "No DOI is written for this claim yet. Write the DOI of the paper this claim rests on, then check again.", JSON.stringify(doi));
  return null;
}

/* One table, both copies. Every row must read the same in the
 * retraction copy and the claim copy. */
const CASES = [
  // Hunter repros, item 8.
  ["10.1234/abc Smith 2020", null],
  ["10.1234/abc\nSmith 2020", null],
  ["https://doi.org/10.1234/abc?utm_source=chat", "10.1234/abc"],
  ["https://doi.org/10.1234/abc#abstract", "10.1234/abc"],
  ["https://doi.org/10.1234/abc?x=1#abstract", "10.1234/abc"],
  ["10.1234/.", null],
  ["10.1234/..", null],
  ["https://doi.org/10.1002%2Fanie.202001234", "10.1002/anie.202001234"],
  // Prefix forms.
  [" 10.1234/ABC ", "10.1234/abc"],
  ["doi:10.1234/abc", "10.1234/abc"],
  ["DOI: 10.1234/abc", "10.1234/abc"],
  ["http://dx.doi.org/10.1234/ABC", "10.1234/abc"],
  ["https://www.doi.org/10.1234/abc", "10.1234/abc"],
  ["https://www.dx.doi.org/10.1234/abc", "10.1234/abc"],
  ["doi:https://doi.org/10.1234/abc?utm_source=chat", "10.1234/abc"],
  // Percent decoding happens once, errors fall back to raw.
  ["10.1002%2fanie.202001234", "10.1002/anie.202001234"],
  ["10.1234/abc%20smith", null],
  ["https://doi.org/10.1002%252Fanie.202001234", null],
  ["10.1234/abc%zz", "10.1234/abc%zz"],
  // Query and fragment are cut only in link form, so a bare DOI
  // that truly ends in a fragment mark keeps it.
  ["10.1234/abc#abstract", "10.1234/abc#abstract"],
  // Shape and empty suffix.
  ["10.1234/", null],
  ["10.1234", null],
  ["10.12/short", null],
  ["not a doi", null],
  ["", null],
  // Trailing citation punctuation, as the old copies trimmed it.
  ["10.1000/xyz-1.", "10.1000/xyz-1"],
  ["10.1234/abc;", "10.1234/abc"],
  ["10.1234/abc]", "10.1234/abc"],
  ["10.1234/abc/", "10.1234/abc"],
  // Item 12. Balanced closing parenthesis kept, unbalanced cut.
  ["10.1234/abc(def)", "10.1234/abc(def)"],
  ["10.1234/(abc)", "10.1234/(abc)"],
  ["10.1234/abc(def).", "10.1234/abc(def)"],
  ["10.1234/abc)", "10.1234/abc"],
  ["10.1234/abc(def))", "10.1234/abc(def)"],
  ["10.1234/abc).", "10.1234/abc"],
  ["10.1016/S0140-6736(97)11096-0", "10.1016/s0140-6736(97)11096-0"],
  // Legacy SICI shape keeps its angle brackets and final mark.
  ["10.1002/(SICI)1097-0258(19991230)18:24<3275::AID-SIM393>3.0.CO;2-#",
    "10.1002/(sici)1097-0258(19991230)18:24<3275::aid-sim393>3.0.co;2-#"],
];

await test("retraction copy follows the canonical DOI rule", () => {
  for (const [input, expected] of CASES) {
    assert.equal(normalizeRetractionDoi(input), expected, JSON.stringify(input));
  }
  assert.equal(normalizeRetractionDoi(null), null);
  assert.equal(normalizeRetractionDoi(undefined), null);
});

await test("claim copy follows the canonical DOI rule", () => {
  for (const [input, expected] of CASES) {
    assert.equal(claimDoi(input), expected, JSON.stringify(input));
  }
});

await test("hunter repros pass in both copies", () => {
  const hunter = [
    ["10.1234/abc Smith 2020", null],
    ["https://doi.org/10.1234/abc?utm_source=chat", "10.1234/abc"],
    ["https://doi.org/10.1234/abc#abstract", "10.1234/abc"],
    ["10.1234/.", null],
    ["10.1234/..", null],
    ["https://doi.org/10.1002%2Fanie.202001234", "10.1002/anie.202001234"],
  ];
  for (const [input, expected] of hunter) {
    assert.equal(normalizeRetractionDoi(input), expected, "retraction " + JSON.stringify(input));
    assert.equal(claimDoi(input), expected, "claim " + JSON.stringify(input));
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

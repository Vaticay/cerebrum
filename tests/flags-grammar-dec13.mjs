/**
 * Flags summary grammar, Dec 13 2026.
 *
 * The bread dough live probe after 0be35b9 read "1 claim share
 * almost no vocabulary with the paper cited." The noun was
 * pluralized and the verb was not. These pins cover 0, 1, and 2
 * for both flags branches, the trace summary verbs keyed to their
 * subcounts, and stored summaries mended on serve.
 *
 * Run with: node tests/flags-grammar-dec13.mjs
 */
import { strict as assert } from "node:assert";
import {
  citationFlagsSummary,
  extractiveTraceSummary,
  withFactCheckCounts,
} from "../functions/api/search.js";

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

test("flags summary: 0 builds nothing, 1 shares, 2 share", () => {
  assert.equal(citationFlagsSummary(0, false), null);
  assert.equal(citationFlagsSummary(1, false),
    "Citation flags only. The claim check did not run: 1 claim shares almost no vocabulary with the paper cited.");
  assert.equal(citationFlagsSummary(2, false),
    "Citation flags only. The claim check did not run: 2 claims share almost no vocabulary with the paper cited.");
});

test("flags summary demoted branch agrees at 1 and 2", () => {
  assert.equal(citationFlagsSummary(0, true), null);
  assert.equal(citationFlagsSummary(1, true),
    "Citation flags only. The claim check did not run: 1 claim rested on a paper touching only one of the question's concept groups, so that citation was moved to further reading.");
  assert.equal(citationFlagsSummary(2, true),
    "Citation flags only. The claim check did not run: 2 claims rested on papers touching only one of the question's concept groups, so those citations were moved to further reading.");
});

test("trace summary verbs follow their subcounts", () => {
  assert.equal(extractiveTraceSummary([]), "No cited claims were found to trace.");
  assert.equal(extractiveTraceSummary([{ status: "thin" }]),
    "Traced 1 cited claim against the wording of the paper it cites: 0 traced to the cited paper's wording, 1 overlaps only weakly, 0 do not trace. A wording trace is not a verification of the claims.");
  assert.equal(extractiveTraceSummary([{ status: "unsupported" }, { status: "unsupported" }]),
    "Traced 2 cited claims against the wording of the papers they cite: 0 traced to the cited paper's wording, 0 overlap only weakly, 2 do not trace. A wording trace is not a verification of the claims.");
  assert.ok(extractiveTraceSummary([{ status: "unsupported" }]).includes("1 does not trace."));
});

test("stored summaries are mended on serve, plurals untouched", () => {
  const flag = withFactCheckCounts({
    overall: "partly", mode: "claims",
    summary: "Citation flags only. The claim check did not run: 1 claim share almost no vocabulary with the paper cited.",
    claims: [{ claim: "a", status: "unsupported", kind: "stripped" }],
  });
  assert.ok(flag.summary.includes("1 claim shares almost no vocabulary"), flag.summary);
  const trace = withFactCheckCounts({
    overall: "partly", mode: "extractive",
    summary: "Traced 1 cited claim against the wording of the papers they cite: 0 traced to the cited paper's wording, 1 overlap only weakly, 0 do not trace. A wording trace is not a verification of the claims.",
    claims: [{ claim: "a", status: "thin" }],
  });
  assert.ok(trace.summary.includes("paper it cites"), trace.summary);
  assert.ok(trace.summary.includes("1 overlaps only weakly"), trace.summary);
  const plural = withFactCheckCounts({
    overall: "partly", mode: "claims",
    summary: "Citation flags only. The claim check did not run: 2 claims share almost no vocabulary with the paper cited.",
    claims: [
      { claim: "a", status: "unsupported", kind: "stripped" },
      { claim: "b", status: "unsupported", kind: "stripped" },
    ],
  });
  assert.ok(plural.summary.includes("2 claims share almost no vocabulary"), plural.summary);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

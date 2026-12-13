/**
 * Verdict count clash, Dec 13 2026.
 *
 * The live leaves draw after 9f476f0 shipped counts saying 2 cited
 * beside a verdict summary, baked into the body, saying 4 cited
 * sources checked. The verdict was built before the prose binders
 * shrank the cited set and never rebuilt. These pins cover the
 * exact hole: a cited set shrinking after the verdict is built.
 *
 * Run with: node tests/verdict-count-dec13.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDisagreementVerdict,
  rebuildVerdictForFinalCited,
  withFactCheckCounts,
  buildCachedServeTrust,
} from "../functions/api/search.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const search = readFileSync(join(root, "functions/api/search.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

await test("settled verdict rebuilds thin when the cited set shrinks to 2", () => {
  const verdict = buildDisagreementVerdict([], 4);
  assert.equal(verdict.status, "settled");
  const answer = "Leaves change color [1][2].\n\n" + verdict.summary;
  const out = rebuildVerdictForFinalCited(answer, verdict, [], 2, [1, 2]);
  assert.equal(out.verdict.status, "thin");
  assert.ok(out.verdict.summary.includes("only 2 cited sources"), out.verdict.summary);
  assert.ok(out.answer.includes(out.verdict.summary), "prose not rebound");
  assert.ok(!out.answer.includes("4 cited sources checked"), "stale count still in prose");
});

await test("verdict count follows the final cited count upward too", () => {
  const verdict = buildDisagreementVerdict([], 2);
  const out = rebuildVerdictForFinalCited("Body [1][2][3]. " + verdict.summary, verdict, [], 3, [1, 2, 3]);
  assert.equal(out.verdict.status, "settled");
  assert.ok(out.verdict.summary.includes("among the 3 cited sources checked"), out.verdict.summary);
  assert.ok(out.answer.includes("among the 3 cited sources checked"));
});

await test("conflict pairs naming a paper no longer cited drop out", () => {
  const conflicts = [{ idxA: 1, idxB: 4, claimA: "a", claimB: "b" }];
  const verdict = buildDisagreementVerdict(conflicts, 4);
  assert.equal(verdict.status, "divided");
  const out = rebuildVerdictForFinalCited("Body [1][2].", verdict, conflicts, 2, [1, 2]);
  assert.equal(out.conflicts.length, 0);
  assert.equal(out.verdict.status, "thin");
  assert.ok(out.verdict.summary.includes("only 2 cited sources"));
});

await test("guarded thin verdict keeps its own summary", () => {
  const verdict = {
    status: "thin",
    conflictCount: 0,
    summary: "No opposing findings were detected, but the cited sources do not clear the citation standard for this question, so there was no settled evidence to weigh. That is thin evidence, not a consensus.",
  };
  const out = rebuildVerdictForFinalCited("Body [1][2][3][4][5]. " + verdict.summary, verdict, [], 5, [1, 2, 3, 4, 5]);
  assert.equal(out.verdict, verdict);
});

await test("cached serve rebuilds a stale stored verdict count", () => {
  const stored = buildDisagreementVerdict([], 4);
  const trust = buildCachedServeTrust({
    answer: "Leaves change color [1][2].\n\n" + stored.summary,
    sources: [
      { title: "One", abstract: "chlorophyll" },
      { title: "Two", abstract: "pigment" },
      { title: "Three", abstract: "other" },
      { title: "Four", abstract: "other" },
    ],
    question: "why do leaves change color in fall",
    synthesisMode: "ai",
    disagreementVerdict: stored,
  });
  assert.equal(trust.disagreementVerdict.status, "thin");
  assert.ok(trust.disagreementVerdict.summary.includes("only 2 cited sources"));
  assert.ok(!trust.answer.includes("4 cited sources checked"), "stale count in cached body");
});

await test("flags only panel does not claim a check ran", () => {
  const out = withFactCheckCounts({
    overall: "partly",
    mode: "claims",
    summary: "Checked cited claims against their papers: 2 claims share almost no vocabulary with the paper cited.",
    claims: [
      { claim: "a", status: "unsupported", kind: "stripped" },
      { claim: "b", status: "unsupported", kind: "stripped" },
    ],
  });
  assert.equal(out.counts.checked, 0);
  assert.equal(out.counts.flags, 2);
  assert.ok(out.summary.startsWith("Citation flags only. The claim check did not run:"), out.summary);
});

await test("cache write stands after the confidence last pass", () => {
  const confidenceLast = search.indexOf("CONFIDENCE LAST (2026-10-23");
  const cacheWrite = search.indexOf("// ---- CACHE WRITE (D1) ----");
  assert.ok(confidenceLast > 0 && cacheWrite > confidenceLast,
    "cache write still precedes the final settle");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

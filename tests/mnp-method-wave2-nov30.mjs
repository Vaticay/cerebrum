/**
 * MNP method wave two (2026-12-01) — the retrieval wall behind
 * MNP2, the plain language manganese peroxidase method question.
 *
 * State on the live build 5835c69: wave one shipped the lane
 * firing with method vocabulary and the gate rescue, but MNP2
 * still served no results live, and none of three fresh plain
 * phrasings cited a method paper. The remaining wall is
 * retrieval, diagnosed with five named walls in the wave one
 * report. This lane takes three targets, in order:
 *
 *   1. Lane first for method shape: the lane never ran for any
 *      fresh phrasing, gated on the invocation answer reserve
 *      and the 20 second gather budget. For a measurement
 *      question it now runs before the general fanout, while
 *      its priced cost (6) still fits the headroom (pre
 *      retrieval overhead 11 + 6 = 17 under the 24 ceiling).
 *      Every other shape keeps the lane at its old position.
 *      The ladder's `results = accumulated` assignment becomes
 *      a concat, so lane first papers survive it.
 *   2. Method leg topic fallback: NOT BUILT. The lane's own
 *      probes, judged by the shipped gate with each question's
 *      live expansion groups, say the topic built fallback
 *      does not pay: for MNP2 it returns 0 citable where the
 *      current lane query fallback returns 2 citable method
 *      papers, and for F3 no topic built form returns an on
 *      topic method paper. The method leg keeps its fallback
 *      to the lane query, pinned below.
 *   3. Crossref query discipline and firing order: rung 1
 *      Crossref receives one expanded term per AND group of
 *      the structured boolean instead of the question's own
 *      bare words. Probed live: the bare "sugar hyper kids"
 *      returns five citable papers, none on the question,
 *      while "sucrose hyperactivity children" returns five
 *      citable papers, all on the question. And the trio
 *      sequences first whenever the headroom cannot fund the
 *      whole rung's priced cost at once: the Nov 24 sugar
 *      trace read Europe PMC dead mid fetcher because the old
 *      headroom test priced the margin by pair count (15
 *      first calls), so a rung whose headroom covered the
 *      first calls fired everything at once and the follow
 *      ons raced the tail's first calls. The margin is now
 *      the priced total (20), so the trio settles before the
 *      tail starts on exactly those runs. The funding plan
 *      itself is untouched: first calls by count, as the
 *      suites pin. An earlier cut of this lane priced the
 *      funding itself; it broke five suites (nine tests: the
 *      tail never fired on a capped rung, the capped paper
 *      counts fell, the rescued paper never arrived) and was
 *      reverted in favor of the sequencing the scope names
 *      first.
 *
 * Unit tests against the real exports (no server, no network).
 * Run with: node tests/mnp-method-wave2-nov30.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const {
  crossrefConceptQuery,
  planFanoutFunding,
} = await import(join(root, "functions/api/search.js"));

const searchSrc = readFileSync(join(root, "functions/api/search.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
  } catch (err) {
    failures.push(name);
    console.log(`FAIL - ${name}: ${err.message}`);
  }
}

const ROSTER = ["europePMC", "pubmed", "openAlex", "openAlexCommon", "crossref", "arxiv",
  "semanticScholar", "doaj", "biorxiv", "plos", "CORE", "BASE", "pmcFullText", "openAire", "preprints"];

// ── 1. Crossref concept query (target 3b) ───────────────────

await test("the sugar boolean renders as the expanded concept query", () => {
  // The recorded boolean for "does sugar make kids hyper"
  // (live expansion groups, probe 2026-12-01): one term per
  // AND group, each the group's first single word member
  // longer than the head. The bare rung string "sugar hyper
  // kids" returns five citable papers and none of them is
  // about sugar and hyperactivity in children; this form
  // returns five citable papers, all on the question.
  const bool = "(sugar OR \"simple carbohydrate\" OR \"dietary sugar\" OR \"blood glucose level\" OR sucrose OR glucose OR fructose) AND (hyper OR \"excessive activity\" OR \"hyperkinetic behavior\" OR \"adhd rating scale score\" OR hyperactivity OR overactivity OR hyperactive) AND (kids OR \"pediatric population\" OR \"school-aged children\" OR \"bmi percentile\" OR children OR youth OR juveniles)";
  assert.equal(crossrefConceptQuery(bool), "sucrose hyperactivity children");
});

await test("the MNP2 boolean renders as its expanded concept query", () => {
  // The recorded boolean for the plain MNP2 wording (live
  // expansion groups, probe 2026-12-01). The bare rung string
  // "lab fungus doing chemical" returns zero citable papers;
  // this form returns one citable method paper.
  const bool = "(doing OR \"carrying out\" OR performing OR conducting OR executing OR implementing) AND (chemical OR \"chemical reagent\" OR compound OR substance OR agent OR molecule) AND lab AND (fungus OR \"fungal species\" OR yeast OR mold OR microorganism OR mycelium)";
  assert.equal(crossrefConceptQuery(bool), "performing substance lab microorganism");
});

await test("a phrase headed group keeps its phrase, and a group with no longer single keeps its head", () => {
  assert.equal(
    crossrefConceptQuery("\"Hermetia illucens\" AND (waste OR oil OR substrate)"),
    "Hermetia illucens substrate"
  );
  assert.equal(
    crossrefConceptQuery("(fungus OR yeast OR mold) AND (assay OR test)"),
    "fungus assay"
  );
});

await test("a boolean with no AND chain returns null, so the caller keeps the bare rung string", () => {
  assert.equal(crossrefConceptQuery("fever OR sick"), null);
  assert.equal(crossrefConceptQuery("manganese"), null);
  assert.equal(crossrefConceptQuery(""), null);
  assert.equal(crossrefConceptQuery(null), null);
});

await test("rung 1 Crossref receives the concept query, later rungs keep the bare terms", () => {
  assert.ok(searchSrc.includes("const crossrefQuery = useBoolean ? crossrefConceptQuery(booleanQuery) : null;"),
    "the fanout derives the concept query only on rung 1");
  assert.ok(searchSrc.includes("crossref(crossrefQuery || bare, 10, ledger"),
    "the Crossref pair fires the concept query with the bare string as fallback");
});

// ── 2. Firing order: the trio sequences first when the ───
// headroom cannot fund the whole rung (target 3) ─────────

await test("funding still prices first calls by count, as the suites pin", () => {
  // The funding plan is untouched by this lane. An earlier
  // cut priced the funding itself; it broke five suites and
  // was reverted, because the tail never fired on a capped
  // rung and the capped paper counts fell. Count funding
  // stands: headroom 5 funds the first five first calls in
  // pairs list order, and the priced total is still 20.
  const plan = planFanoutFunding(ROSTER, 5);
  assert.deepEqual(plan.funded, ["europePMC", "pubmed", "openAlex", "openAlexCommon", "crossref"]);
  assert.equal(plan.fundedCost, 5);
  assert.equal(plan.totalCost, 20);
  const trio = planFanoutFunding(ROSTER, 8, { prioritizeTrio: true });
  assert.deepEqual(trio.funded.slice(0, 4), ["pubmed", "europePMC", "openAlex", "openAlexCommon"]);
  assert.equal(trio.funded.length, 8);
});

await test("the headroom test prices the margin by the whole rung, not the pair count", () => {
  // The Nov 24 sugar trace: the headroom covered the fifteen
  // first calls, so everything fired at once and Europe PMC's
  // later formulations were refused mid fetcher. The margin
  // is now the priced total (europePMC 3, pubmed 4, 1 for
  // every other fetcher), so the trio sequences first whenever
  // the headroom cannot fund the first calls AND their follow
  // ons together. A rung whose headroom covers the priced
  // total still fires everything at once, exactly as before.
  assert.ok(searchSrc.includes("const pricedTotal = pairs.reduce((n, p) => n + fanoutPairCost(p.name), 0);"),
    "runFanoutPairs prices the headroom margin over the whole rung");
  assert.ok(searchSrc.includes("headroomShort = ledger.retrievalCapHit(pricedTotal);"),
    "the headroom test reads the priced total, not the pair count");
  assert.ok(!searchSrc.includes("headroomShort = ledger.retrievalCapHit(pairs.length);"),
    "no pair count margin remains");
});

await test("the priced total of the shipped roster is 20", () => {
  const plan = planFanoutFunding(ROSTER, null);
  assert.equal(plan.totalCost, 20);
  assert.equal(plan.fundedCost, ROSTER.length);
});

// ── 3. Lane first for method shape (target 1) ───────────────

await test("a method question runs the lane before the ladder, every other shape at the old site", () => {
  const early = "if (methodShape) await runFoundationalLane();";
  const late = "if (!methodShape) await runFoundationalLane();";
  assert.ok(searchSrc.includes(early), "the lane is called before the ladder for method shape");
  assert.ok(searchSrc.includes(late), "the lane is called at its old site for every other shape");
  const earlyAt = searchSrc.indexOf(early);
  const lateAt = searchSrc.indexOf(late);
  const ladderAt = searchSrc.indexOf("for (let i = 0; i < rungs.length && i < MAX_LADDER_RUNGS; i++)");
  assert.ok(earlyAt > 0 && earlyAt < ladderAt, "the early call sits before the ladder loop");
  assert.ok(lateAt > ladderAt, "the old site call sits after the ladder loop");
  assert.equal(
    searchSrc.split("const runFoundationalLane = async () => {").length - 1, 1,
    "the lane body is defined exactly once, as one closure"
  );
});

await test("the ladder keeps lane first papers instead of overwriting them", () => {
  assert.ok(searchSrc.includes("results = results.concat(accumulated);"),
    "the ladder's accumulation concats onto results rather than replacing them");
  assert.ok(!searchSrc.includes("results = accumulated;"),
    "no plain assignment of the ladder's accumulation remains");
});

await test("the method lane not run failure state still follows the lane", () => {
  assert.ok(searchSrc.includes("if (methodShape && !diag.foundationalLane && !diag.methodFailureState)"),
    "a method question whose lane never ran is still a named failure state");
});

// ── 4. Target 2 verdict: the method leg keeps its fallback ──
// PIN UPDATED 2026-12-03 (MNP wave four, scope C, Dusty picked
// C 2026-12-03): the wave two verdict below is superseded. The
// method leg no longer falls back to the lane query when the
// question names no subject phrase; it builds its query from
// the expanded subject plus determination vocabulary, through
// methodLegQuery, and falls back to the lane query only when
// the expanded core is empty. The subject phrase path is
// unchanged. The exact strings are pinned in the wave four
// suite (tests/mnp-method-wave4.mjs, Group 5).

await test("the method leg builds from the expanded subject when the question names no subject phrase", () => {
  assert.ok(searchSrc.includes("const methodQuery = methodLegQuery(rawQuery, laneQuery, dynLookup);"),
    "the method leg's query does not come from the wave four builder");
  assert.ok(searchSrc.includes("if (subjectPhrase) return subjectPhrase + \" determination assay activity measurement\";"),
    "the method leg's subject phrase path changed");
  assert.ok(searchSrc.includes("if (core.length > 0) return core.join(\" \") + \" assay determination measurement\";"),
    "the method leg does not build from the expanded subject when the question names no subject phrase");
  assert.ok(searchSrc.includes("return laneQuery;"),
    "the method leg no longer falls back to the lane query when the expanded core is empty");
});

console.log("\nmnp-method-wave2-nov30: " + passed + " passed, " + failures.length + " failed");
if (failures.length) {
  for (const f of failures) console.log("  FAILED:", f);
  process.exitCode = 1;
}

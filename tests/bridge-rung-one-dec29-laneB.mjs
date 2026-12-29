/**
 * Bridge carriers inside rung one (2026-12-29, answers wave
 * three, Lane B).
 *
 * Live 577fb7f after probes: overhead 13, expansion 2 inside
 * the phase, ceiling 24, so rung one priced against headroom
 * 9. The plan funded first calls in roster order behind the
 * bridge head, arxiv, semanticScholar, doaj and biorxiv, and
 * the tail six, plos, CORE, BASE, pmcFullText, openAire and
 * preprints, were not searched on every plain mechanism
 * probe. Worse, the sequenced runner settled the head group
 * before firing the tail, so head multipliers, Europe PMC
 * forms and retries, spent the grants the plan had promised
 * funded tail first calls. Doaj and biorxiv then recorded a
 * budget error instead of an honest not searched standing.
 * Onion and sky carried no bridge query at all: the focused
 * bridge read the surface form, which drops the why shape
 * the paraphrase matcher needs, while the raw question
 * resolves lachrymatory factor and Rayleigh scattering.
 * Europe PMC, the concept fallback bridge carrier, never
 * received the bridge string in rung one. It received the
 * structured boolean, and the bridge rode a fallback round
 * that trims at headroom zero.
 *
 * Pins: the raw question rescues the bridge when the surface
 * form loses it, guards unchanged. Plain mechanism funding
 * order is expected yield order across the whole roster.
 * At headroom 9 the funded set carries the bridge carriers
 * plus semanticScholar, plos, pmcFullText and CORE, and the
 * six not funded carry a named reason into the record.
 * Funded first calls fire in priority order before head
 * multipliers can spend their grants. The concept fallback
 * does not rebuy a bridge query rung one already carried.
 *
 * Run with: node tests/bridge-rung-one-dec29-laneB.mjs
 */
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const searchSrc = await readFile(join(root, "functions/api/search.js"), "utf8");
const S = await import("../functions/api/search.js");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.log(`FAIL - ${name}: ${err.message}`);
  }
}

const ROSTER = ["europePMC", "pubmed", "openAlex", "crossref", "arxiv",
  "semanticScholar", "doaj", "biorxiv", "plos", "CORE", "BASE",
  "pmcFullText", "openAire", "preprints"];

const PHRASINGS = [
  ["hiccups", "why do i get hiccups after eating too fast", /gastric distension|phrenic/],
  ["hiccups", "why do i hiccup when i eat quickly", /gastric distension|phrenic/],
  ["onion", "why do onions make you cry when you cut them", /lachrymatory/],
  ["onion", "why do my eyes water when i chop an onion", /lachrymatory/],
  ["onion", "why does cutting onions make my eyes tear up", /lachrymatory/],
  ["legs", "why do my legs shake after a hard workout", /muscle fatigue|motor unit/],
  ["legs", "why do my legs tremble after lifting heavy", /muscle fatigue|motor unit/],
  ["spicy", "why does spicy food make my nose run", /gustatory rhinitis/],
  ["spicy", "why does my nose run when i eat hot peppers", /gustatory rhinitis/],
];

await test("several plain phrasings carry a bridge into rung one", () => {
  for (const [topic, q, field] of PHRASINGS) {
    const surface = S.canonicalQueryForms(q).surface;
    const bridge = S.focusedBridgeForFanout({
      surfaceQuery: surface, rawQuery: q, dynLookup: null,
      useBoolean: true, orgQuoted: null, constraintSlots: null,
    });
    assert.ok(bridge && field.test(bridge),
      `${topic} phrasing lost its bridge: ${q} surface=${surface} bridge=${bridge}`);
  }
});

await test("bridge guards still stand the string down", () => {
  const q = "why do onions make you cry when you cut them";
  const base = {
    surfaceQuery: S.canonicalQueryForms(q).surface, rawQuery: q,
    dynLookup: null, useBoolean: true, orgQuoted: null, constraintSlots: null,
  };
  assert.equal(S.focusedBridgeForFanout({ ...base, orgQuoted: '"Allium cepa"' }), null);
  assert.equal(S.focusedBridgeForFanout({ ...base, constraintSlots: { quantity: ["12 hours"] } }), null);
  assert.equal(S.focusedBridgeForFanout({ ...base, useBoolean: false }), null);
});

await test("plain mechanism order is expected yield across the whole roster", () => {
  assert.deepEqual([...S.PLAIN_MECHANISM_FANOUT_ORDER].sort(), [...ROSTER].sort(),
    "order must name every roster source exactly once");
  assert.deepEqual(S.PLAIN_MECHANISM_FANOUT_ORDER.slice(0, 5),
    ["pubmed", "crossref", "europePMC", "openAlex", "semanticScholar"],
    "bridge carriers lead");
  const at = (n) => S.PLAIN_MECHANISM_FANOUT_ORDER.indexOf(n);
  for (const low of ["arxiv", "biorxiv", "preprints", "doaj", "BASE"]) {
    assert.ok(at("plos") < at(low), `plos funds before ${low} on plain mechanism topics`);
    assert.ok(at("pmcFullText") < at(low), `pmcFullText funds before ${low}`);
    assert.ok(at("CORE") < at(low), `CORE funds before ${low}`);
  }
});

await test("headroom nine funds bridge carriers and the useful tail, six named not searched", () => {
  const plan = S.planFanoutFunding(ROSTER, 9, {
    priorityNames: S.PLAIN_MECHANISM_FANOUT_ORDER,
  });
  assert.deepEqual(plan.funded,
    ["pubmed", "crossref", "europePMC", "openAlex", "semanticScholar",
      "plos", "pmcFullText", "CORE"]);
  assert.deepEqual(plan.notFunded,
    ["openAire", "doaj", "BASE", "biorxiv", "preprints", "arxiv"]);
  assert.equal(plan.fundedCost, 9, "first calls plus the PubMed efetch reserve");
  assert.ok(typeof plan.notFundedReason === "string" && plan.notFundedReason.length > 0,
    "not funded sources carry a reason");
  assert.ok(!/[-‐-―]/.test(plan.notFundedReason),
    "reason copy carries no dash characters");
});

await test("more headroom searches more of the tail in yield order", () => {
  const plan = S.planFanoutFunding(ROSTER, 12, {
    priorityNames: S.PLAIN_MECHANISM_FANOUT_ORDER,
  });
  assert.deepEqual(plan.notFunded, ["biorxiv", "preprints", "arxiv"]);
  const full = S.planFanoutFunding(ROSTER, 15, {
    priorityNames: S.PLAIN_MECHANISM_FANOUT_ORDER,
  });
  assert.deepEqual(full.notFunded, []);
  assert.equal(full.funded.length, 14);
});

await test("the record carries the not searched reason per source", () => {
  const plan = S.planFanoutFunding(ROSTER, 9, {
    priorityNames: S.PLAIN_MECHANISM_FANOUT_ORDER,
  });
  const databases = ROSTER.map((source) => plan.notFunded.includes(source)
    ? { source, ok: false, count: 0, notSearched: 1, notSearchedReason: plan.notFundedReason }
    : { source, ok: true, count: 1, attempts: 1 });
  const rec = S.buildSearchRecord({
    question: "why do onions make you cry when you cut them",
    askedAt: new Date("2026-12-29T18:00:00.000Z"),
    funnel: { gathered: 8, deduped: 8, excludedWeak: 0, excludedNonEnglish: 0, excludedRetracted: 0, cited: 0 },
    databases,
    sources: [],
    answer: "",
  });
  for (const name of plan.notFunded) {
    const entry = rec.databases.find((d) => d.source === name);
    assert.ok(entry, name + " missing from record databases");
    assert.equal(entry.notSearchedReason, plan.notFundedReason,
      name + " lost its not searched reason");
  }
  assert.deepEqual(rec.coverageSummary.notSearched.slice().sort(),
    plan.notFunded.slice().sort());
});

await test("rung one wiring: Europe PMC carries the bridge, funded first calls fire first", () => {
  assert.ok(searchSrc.includes("europePMC(focusedBridge || boolQ"),
    "Europe PMC must receive the focused bridge string in rung one");
  assert.ok(searchSrc.includes("PLAIN_MECHANISM_FANOUT_ORDER"),
    "the runner must schedule plain mechanism topics by expected yield");
  assert.ok(searchSrc.includes("rawQuery,"),
    "the fanout must hand the raw question to the bridge resolver");
  assert.ok(searchSrc.includes("notSearchedReason"),
    "the not searched reason must ride the source record");
});

await test("concept fallback does not rebuy the rung one bridge query", () => {
  assert.ok(searchSrc.includes("bridgeAlreadyCarried"),
    "concept round must skip a bridge query rung one already carried");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);

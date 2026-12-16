/**
 * Afternoon wave Dec 16 2026, lane G pins. Hunter highs from the
 * claim mode hunt: the stance classifier negated and scoped
 * shapes, stale statement rows refreshing, the checker claim poll,
 * and claim verdicts honouring evidence status. Plus the lane E
 * bench stamp handoff. Lane C fixture patches live in their own
 * suites and are run beside this file.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { classifyStatement } = await import(join(root, "functions/lib/stance.js"));
const { readStatements, needsIngest, STATEMENTS_FRESH_MS } =
  await import(join(root, "functions/lib/statements.js"));
const { checkClaimStep, createStep } = await import(join(root, "functions/lib/stepcheck.mjs"));
const { toMs, benchFacts } = await import(join(root, "src/bench.js"));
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
const stance = (s) => classifyStatement(s, []).stance;

/* Item 1: every sentence in the hunter table, honest label. */
await test("hunter table sentences land on their honest label", () => {
  const table = [
    ["Our results do not support the findings of Smith (2020).", "contradicting"],
    ["Our findings fail to confirm the results of Smith (2020).", "contradicting"],
    ["We could not corroborate the effect reported by Smith (2020).", "contradicting"],
    ["Our results were not consistent with the findings of Smith (2020).", "contradicting"],
    ["These results are not in agreement with the work of Smith (2020).", "contradicting"],
    ["These data fail to support Smith (2020).", "contradicting"],
    ["Our data do not contradict the findings of Smith (2020).", "mentioning"],
    ["These findings are not inconsistent with Smith (2020).", "mentioning"],
    ["We found no evidence against the claim of Smith (2020).", "mentioning"],
    ["Contrary to expectations, our results confirm the findings of Smith (2020).", "supporting"],
    ["In contrast to earlier studies, our results are consistent with Smith (2020).", "supporting"],
    ["No effect was observed, consistent with Smith (2020).", "supporting"],
    ["We found no significant effect, in line with Smith (2020).", "supporting"],
    ["Smith (2020) raised methodological criticisms of the earlier assay.", "mentioning"],
    ["There is no link between dose and outcome, as Smith (2020) reported.", "supporting"],
  ];
  for (const [sentence, want] of table) assert.equal(stance(sentence), want, sentence);
});

await test("negation guard covers the general shapes, not only the table", () => {
  assert.equal(stance("Our results don't support Smith (2020)."), "contradicting");
  assert.equal(stance("These findings are not in line with Smith (2020)."), "contradicting");
  assert.equal(stance("We were unable to corroborate Smith (2020)."), "contradicting");
  assert.equal(stance("Our data do not agree with Smith (2020)."), "contradicting");
  assert.equal(stance("Our results are not at odds with Smith (2020)."), "mentioning");
  assert.equal(stance("There is no evidence contradicting Smith (2020)."), "mentioning");
  assert.equal(stance("Our data do not contradict Smith (2020) and confirm the findings of Smith (2020)."), "supporting");
  assert.equal(stance("Contrary to our hypothesis, our data are consistent with Smith (2020)."), "supporting");
  assert.equal(stance("In contrast to previous work, we confirm the findings of Smith (2020)."), "supporting");
  assert.equal(stance("No significant difference was found, as reported by Smith (2020)."), "supporting");
  assert.equal(stance("We observed no association, mirroring Smith (2020)."), "supporting");
  assert.equal(stance("Our results do not support a null effect, consistent with Smith (2020)."), "supporting");
});

await test("scoped guard leaves genuine contrast standing", () => {
  assert.equal(stance("In contrast to earlier reports, the association was absent in every cohort we examined."), "contradicting");
  assert.equal(stance("Contrary to the findings of Carney et al. (2010), posture had no effect on hormone levels in our sample."), "contradicting");
  assert.equal(stance("We found no evidence supporting the claim that the effect persists beyond the first session."), "contradicting");
  assert.equal(stance("No effect was observed, consistent with expectations."), "contradicting");
  assert.equal(stance("Methodological criticisms of Smith (2020) have grown."), "contradicting");
  assert.equal(stance("Jones (2021) raised methodological criticisms of Smith (2020)."), "contradicting");
  assert.equal(stance("Differential expression was computed using the DESeq2 method of Love et al. (2014)."), "mentioning");
});

/* Item 2: stale ready and empty rows refresh, held rows served. */
function fakeEnv(ing, rows) {
  return {
    DB: {
      exec: async () => {},
      prepare: (sql) => ({
        bind: () => ({
          all: async () => ({ results: sql.includes("statement_ingest") ? [ing] : rows }),
          run: async () => ({}),
        }),
      }),
    },
  };
}
const heldRow = {
  anchor_doi: "10.1000/x", citing_id: "p1", citing_doi: null, citing_title: "T",
  citing_year: 2024, context: "Our results confirm Smith.", intents: "[]",
  influential: 0, stance: "supporting", section: null,
};
const ingestRow = (status, fetchedAt) => ({
  anchor_doi: "10.1000/x", status, fetched_at: fetchedAt, next_try: 0,
  citations_seen: 5, statements_kept: status === "ready" ? 1 : 0,
});

await test("aged ready row reads collecting with held rows still served", async () => {
  const now = Date.now();
  const ing = ingestRow("ready", now - 90 * 24 * 3600 * 1000);
  const out = await readStatements(fakeEnv(ing, [heldRow]), ["10.1000/x"], now);
  assert.equal(out["10.1000/x"].status, "collecting");
  assert.equal(out["10.1000/x"].stale, true);
  assert.equal(out["10.1000/x"].items.length, 1);
  assert.deepEqual(out["10.1000/x"].counts, { supporting: 1, contradicting: 0, mentioning: 0 });
  assert.equal(needsIngest(ing, now), true);
});

await test("aged empty row reads collecting so it can fill", async () => {
  const now = Date.now();
  const ing = ingestRow("empty", now - 90 * 24 * 3600 * 1000);
  const out = await readStatements(fakeEnv(ing, []), ["10.1000/x"], now);
  assert.equal(out["10.1000/x"].status, "collecting");
  assert.equal(out["10.1000/x"].stale, true);
  assert.equal(needsIngest(ing, now), true);
});

await test("fresh rows keep their settled status and do not churn", async () => {
  const now = Date.now();
  for (const status of ["ready", "empty"]) {
    const rows = status === "ready" ? [heldRow] : [];
    const fresh = await readStatements(fakeEnv(ingestRow(status, now - 1000), rows), ["10.1000/x"], now);
    assert.equal(fresh["10.1000/x"].status, status);
    assert.equal(fresh["10.1000/x"].stale, undefined);
    const edge = await readStatements(
      fakeEnv(ingestRow(status, now - STATEMENTS_FRESH_MS), rows), ["10.1000/x"], now);
    assert.equal(edge["10.1000/x"].status, status, "exactly at the window is still fresh");
    const past = await readStatements(
      fakeEnv(ingestRow(status, now - STATEMENTS_FRESH_MS - 1), rows), ["10.1000/x"], now);
    assert.equal(past["10.1000/x"].status, "collecting", "past the window refreshes");
  }
});

await test("both endpoints schedule ingestion for a collecting read", () => {
  for (const file of ["functions/api/statements.js", "functions/api/stepcheck.js"]) {
    const src = readFileSync(join(root, file), "utf8");
    assert.ok(src.includes('status === "collecting"'), file + " due filter");
    assert.ok(src.includes("needsIngest"), file + " runner recheck");
  }
});

/* Item 4 page shape: one sentence of each counted stance on the page. */
await test("response page holds one sentence of each counted stance", async () => {
  const now = Date.now();
  const rows = [];
  for (let i = 0; i < 41; i++) {
    rows.push({ ...heldRow, citing_id: "m" + i, context: "Mention " + i, stance: "mentioning", influential: 1, citing_year: 2025 });
  }
  rows.push({ ...heldRow, citing_id: "s1", context: "Supporting sentence.", stance: "supporting", influential: 0, citing_year: 2010 });
  rows.push({ ...heldRow, citing_id: "c1", context: "Contradicting sentence.", stance: "contradicting", influential: 0, citing_year: 2009 });
  const out = await readStatements(fakeEnv(ingestRow("ready", now - 1000), rows), ["10.1000/x"], now);
  const entry = out["10.1000/x"];
  assert.equal(entry.items.length, 40);
  assert.deepEqual(entry.counts, { supporting: 1, contradicting: 1, mentioning: 41 });
  for (const s of ["supporting", "contradicting", "mentioning"]) {
    assert.ok(entry.items.some((i) => i.stance === s), s + " sentence on the page");
  }
});

/* Item 3: bounded poll in both claim effects, source shape. */
await test("both claim effects poll bounded while collecting or failed", () => {
  const count = (needle) => surfaceSrc.split(needle).length - 1;
  assert.equal(count("setTimeout(load, 25000)"), 2, "panel cadence in both effects");
  assert.equal(count("tries < 2"), 2, "bounded at two more tries in both effects");
  assert.equal(count("(collecting || failed)"), 2, "collecting and failed both poll");
  assert.equal(count('evidence.status === "collecting"'), 2, "collecting read from evidence");
  assert.equal(count("timer = setTimeout(load, 700)"), 2, "debounced first check kept");
  assert.equal(count("cancelled = true; if (timer) clearTimeout(timer)"), 2,
    "cleanup stops the poll on key change");
});

/* Item 4: verdicts honour evidence status. */
const claim = (extra = {}) => createStep({
  kind: "claim against a paper", statement: "A claim.", justification: "notes",
  source: { doi: "10.1000/x" }, ...extra,
});
const ev = (status, supporting, contradicting, mentioning = 0, items = []) => ({
  status, counts: { supporting, contradicting, mentioning }, items,
});

await test("unavailable and empty counts cannot pass or break", () => {
  const un = checkClaimStep(claim(), ev("unavailable", 0, 2));
  assert.equal(un.state, "cannot check");
  assert.ok(un.reason.includes("cannot be read right now"), un.reason);
  const em = checkClaimStep(claim(), ev("empty", 1, 0));
  assert.equal(em.state, "cannot check");
  assert.ok(em.reason.includes("no citing sentences were found"), em.reason);
  noDash(un.reason); noDash(em.reason);
});

await test("collecting verdict names the sentences held so far", () => {
  const sup = checkClaimStep(claim(), ev("collecting", 2, 0, 1,
    [{ sentence: "We confirm it.", stance: "supporting" }]));
  assert.equal(sup.state, "supported");
  assert.ok(sup.reason.includes("rests on the 3 sentences held so far"), sup.reason);
  const brk = checkClaimStep(claim(), ev("collecting", 0, 1, 0,
    [{ sentence: "We failed to replicate it.", stance: "contradicting" }]));
  assert.equal(brk.state, "broken");
  assert.ok(brk.reason.includes("rests on the 1 sentence held so far"), brk.reason);
  const none = checkClaimStep(claim(), ev("collecting", 0, 0));
  assert.equal(none.state, "cannot check");
  assert.ok(none.reason.includes("still being collected"), none.reason);
  noDash(sup.reason); noDash(brk.reason); noDash(none.reason);
});

await test("no source DOI means no pass and no break", () => {
  const bare = createStep({ kind: "claim against a paper", statement: "A claim.", justification: "notes" });
  assert.equal(checkClaimStep(bare, ev("ready", 2, 0)).state, "cannot check");
  assert.equal(checkClaimStep(bare, ev("ready", 0, 2)).state, "cannot check");
  const titleOnly = claim({ source: { title: "A paper" } });
  const r = checkClaimStep(titleOnly, ev("ready", 2, 0));
  assert.equal(r.state, "cannot check");
  assert.ok(r.reason.includes("with its DOI"), r.reason);
  noDash(r.reason);
});

await test("counted sentence past the page shown is named in the reason", () => {
  const mentions = Array.from({ length: 40 }, (_, i) => ({ sentence: "Mention " + i, stance: "mentioning" }));
  const sup = checkClaimStep(claim(), ev("ready", 1, 0, 40, mentions));
  assert.equal(sup.state, "supported");
  assert.equal(sup.citingContext, null);
  assert.ok(sup.reason.includes("supporting sentence counted here is not in the page"), sup.reason);
  const brk = checkClaimStep(claim(), ev("ready", 0, 1, 40, mentions));
  assert.equal(brk.state, "broken");
  assert.ok(brk.reason.includes("contradicting sentence counted here is not in the page"), brk.reason);
  noDash(sup.reason); noDash(brk.reason);
});

await test("ready evidence verdicts keep their exact old wording", () => {
  const sup = checkClaimStep(claim(), ev("ready", 2, 0, 0,
    [{ sentence: "We confirm it.", stance: "supporting" }]));
  assert.equal(sup.state, "supported");
  assert.equal(sup.reason,
    "The sentences found in papers that cite this one support this paper, and none go against it. " +
    "That count is about this paper. The checker has not compared the words of your claim with the paper.");
  const brk = checkClaimStep(claim(), ev("ready", 0, 2, 0,
    [{ sentence: "We failed to replicate it.", stance: "contradicting" }]));
  assert.equal(brk.state, "broken");
  assert.equal(brk.reason,
    "The sentences found in papers that cite this one go against this paper, and none support it. " +
    "That count is about this paper. The checker has not compared the words of your claim with the paper.");
  const none = checkClaimStep(claim(), ev("ready", 0, 0));
  assert.ok(none.reason.includes("nothing to check this paper against"), none.reason);
});

/* Handoff 2: bench stamp alignment with deskData stampMs. */
await test("bench toMs reads garbage stamps as no stamp", () => {
  assert.equal(toMs("-5"), 0);
  assert.equal(toMs("0"), 0);
  assert.equal(toMs("garbage 2026"), 0);
  assert.equal(toMs(0), 0);
  assert.equal(toMs(-5), 0);
  assert.equal(toMs(null), 0);
  assert.equal(toMs([1700000000000]), 0);
  assert.ok(toMs("2026-12-01T00:00:00Z") > 0, "ISO stamp parses");
  assert.equal(toMs("1700000000000"), 1700000000000, "numeric string parses");
  assert.equal(toMs(1700000000000), 1700000000000, "epoch parses");
  assert.ok(toMs("Dec 1, 2026") > 0, "month name stamp parses");
});

await test("bench new saved falls through a garbage savedAt to createdAt", () => {
  const now = Date.now();
  const facts = benchFacts({
    saved: [
      { title: "Blocked", savedAt: "garbage", createdAt: now - 1000 },
      { title: "Older", savedAt: now - 5000 },
    ],
    history: [], lastVisitMs: now - 10000, nowMs: now,
  });
  assert.equal(facts.newSavedCount, 2);
  assert.equal(facts.newestSavedTitle, "Blocked");
  const precedence = benchFacts({
    saved: [
      { title: "SavedFirst", savedAt: now - 9000, createdAt: now - 1000 },
      { title: "NewerSave", savedAt: now - 5000 },
    ],
    history: [], lastVisitMs: now - 10000, nowMs: now,
  });
  assert.equal(precedence.newestSavedTitle, "NewerSave", "readable savedAt still wins");
});

await test("MCP serves held counts for a stale collecting paper, fresh collecting stays null", async () => {
  const { formatStatementsToolResult } = await import(join(root, "functions/api/mcp.js"));
  const stale = formatStatementsToolResult(
    { "10.1/x": { status: "collecting", stale: true, kept: 2, citingPapers: 2,
      counts: { supporting: 1, contradicting: 1, mentioning: 0 },
      items: [{ sentence: "Held sentence.", stance: "supporting" }] } },
    ["10.1/x"]
  );
  assert.equal(stale.structuredContent.papers[0].counts.supporting, 1);
  assert.equal(stale.structuredContent.papers[0].heldSentences, 2);
  assert.ok(stale.content[0].text.includes("held so far"));
  const fresh = formatStatementsToolResult(
    { "10.1/y": { status: "collecting", counts: { supporting: 0, contradicting: 0, mentioning: 0 }, items: [] } },
    ["10.1/y"]
  );
  assert.equal(fresh.structuredContent.papers[0].counts, null);
});

console.log
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

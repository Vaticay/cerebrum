/**
 * Evening wave Dec 15 2026, lane F pins (hunter highs plus app
 * residuals).
 *
 * Lane E items 1, 2, 4, 5, 6, 7: ladder records close only on a
 * supported verdict, list blocks keep the prose and citations
 * around the list and keep written numbers, copy resolves
 * citations from that turn own sources, new session and open
 * history clear auto retry timers and abort, a malformed DOI URL
 * cannot crash trending dedupe, context follow ups keep the
 * uncited flag and label further reading. Plus the acceptance
 * dialog version label and the deleteRecent failure note.
 *
 * Run with: node tests/evening-hunter-dec15.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const store = await import(join(root, "src/derive/deriveStore.js"));
const { propagateChain } = await import(join(root, "src/derive/propagate.mjs"));
const recheck = await import(join(root, "src/derive/recheck.mjs"));
const trend = await import(join(root, "src/trendingUtils.js"));
const conv = await import(join(root, "functions/lib/conversation.js"));
const legal = await import(join(root, "src/legalContent.js"));
const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const surf = readFileSync(join(root, "src/derive/DerivationSurface.jsx"), "utf8");

let passed = 0;
let failed = 0;
const t = (name, fnc) => {
  try { fnc(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}: ${e.message}`); }
};
const ta = async (name, fnc) => {
  try { await fnc(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}: ${e.message}`); }
};

/* Item 1: the ladder closes only on supported. */
function openChainAtRung3() {
  let s = { doc: store.chainSeedDerivation(1000), ladder: {} };
  const broken = {
    form: "chain",
    steps: s.doc.steps.map((x) => ({ ...x })),
    states: s.doc.steps.map(() => ({ state: "broken", reason: "r", fault: "f" })),
    scars: [], disputes: [],
  };
  s = store.applyWork(s, broken, 2000);
  for (const k of Object.keys(s.ladder)) s.ladder[k] = { ...s.ladder[k], rung: 3, dueAt: 999999 };
  return s;
}
const foldStates = (s, states, now = 3000) => store.applyWork(s, {
  form: "chain", steps: s.doc.steps.map((x) => ({ ...x })), states, scars: [], disputes: [],
}, now);

t("opening a chain before the verdict lands mends nothing", () => {
  const s = openChainAtRung3();
  const preFetch = propagateChain(s.doc.steps, null);
  assert.deepEqual(preFetch.map((x) => x.state), ["cannot check", "cannot check", "cannot check"]);
  const next = foldStates(s, preFetch.map((x) => ({ state: x.state, reason: x.reason, fault: "" })));
  for (const rec of Object.values(next.ladder)) {
    assert.equal(rec.mendedAt, null);
    assert.equal(rec.rung, 3);
    assert.equal(rec.dueAt, 999999);
  }
});
t("a report with no states at all mends nothing", () => {
  const s = openChainAtRung3();
  const next = store.applyWork(s, {
    form: "chain", steps: s.doc.steps.map((x) => ({ ...x })), scars: [], disputes: [],
  }, 3000);
  assert.ok(Object.values(next.ladder).every((r) => r.mendedAt === null && r.rung === 3));
});
t("unchecked and unknown states mend nothing", () => {
  const s = openChainAtRung3();
  for (const state of ["unchecked", "unverified", "disputed", ""]) {
    const next = foldStates(s, s.doc.steps.map(() => ({ state, reason: "", fault: "" })));
    assert.ok(Object.values(next.ladder).every((r) => r.mendedAt === null), state);
  }
});
t("a supported verdict still mends and closes", () => {
  const s = openChainAtRung3();
  const next = foldStates(s, s.doc.steps.map(() => ({ state: "supported", reason: "holds", fault: "" })));
  assert.equal(store.openBrokenSteps(next).length, 0);
  assert.ok(Object.values(next.ladder).every((r) => r.mendedAt === 3000 && r.dueAt === null));
});
t("a broken verdict after cannot check keeps rung progress", () => {
  const s = openChainAtRung3();
  const mid = foldStates(s, s.doc.steps.map(() => ({ state: "cannot check", reason: "", fault: "" })));
  const next = foldStates(mid, s.doc.steps.map(() => ({ state: "broken", reason: "r", fault: "f" })), 4000);
  assert.ok(Object.values(next.ladder).every((r) => r.mendedAt === null && r.rung === 3 && r.dueAt === 999999));
});
t("an unknown claim verdict reads cannot check all the way down", () => {
  const s = openChainAtRung3();
  for (const state of ["unverified", "disputed", "unchecked"]) {
    assert.deepEqual(
      propagateChain(s.doc.steps, { state }).map((x) => x.state),
      ["cannot check", "cannot check", "cannot check"], state);
  }
});
t("a supported twin does not mend a record its broken twin holds", () => {
  let s = { doc: store.blankDerivation(1000), ladder: {} };
  s.doc.steps = [
    { id: "a", kind: "algebra line", statement: "x = 3", justification: "" },
    { id: "b", kind: "algebra line", statement: "x = 3", justification: "" },
  ];
  const report = (states) => ({ form: "algebra", steps: s.doc.steps.map((x) => ({ ...x })), states, scars: [], disputes: [] });
  s = store.applyWork(s, report([{ state: "broken", reason: "r", fault: "f" }, { state: "broken", reason: "r", fault: "f" }]), 2000);
  assert.equal(store.openBrokenSteps(s).length, 1);
  for (const states of [
    [{ state: "broken", reason: "r", fault: "f" }, { state: "supported", reason: "", fault: "" }],
    [{ state: "supported", reason: "", fault: "" }, { state: "broken", reason: "r", fault: "f" }],
  ]) {
    const next = store.applyWork(s, report(states), 3000);
    assert.equal(store.openBrokenSteps(next).length, 1);
  }
});
t("editing a broken line in the report closes its old record", () => {
  const s = openChainAtRung3();
  const steps = s.doc.steps.map((x, i) => (i === 1 ? { ...x, statement: "My note, rewritten." } : { ...x }));
  const next = store.applyWork(s, {
    form: "chain", steps,
    states: steps.map(() => ({ state: "cannot check", reason: "", fault: "" })),
    scars: [], disputes: [],
  }, 3000);
  const old = Object.values(next.ladder).find((r) => r.statement === s.doc.steps[1].statement);
  assert.equal(old.mendedAt, 3000);
  const others = Object.values(next.ladder).filter((r) => r.statement !== s.doc.steps[1].statement);
  assert.ok(others.every((r) => r.mendedAt === null));
});
t("a stale record whose line was already gone is not mended by opening", () => {
  const s = openChainAtRung3();
  s.ladder.stale = { key: "stale", statement: "A line from an older working.", title: "t", fault: "f", rung: 2, brokenAt: 500, dueAt: 999999, mendedAt: null };
  const next = foldStates(s, s.doc.steps.map(() => ({ state: "cannot check", reason: "", fault: "" })));
  assert.equal(next.ladder.stale.mendedAt, null);
  assert.equal(next.ladder.stale.rung, 2);
});
t("a Bench recheck that lands cannot check closes nothing", () => {
  let s = { doc: store.chainSeedDerivation(1000), ladder: {} };
  s = store.applyWork(s, recheck.runWorkingCheck(s.doc, { state: "broken" }), 2000);
  const rec = store.openBrokenSteps(s)[0];
  for (const k of Object.keys(s.ladder)) s.ladder[k] = { ...s.ladder[k], rung: 3, dueAt: 999999 };
  const { store: next, outcome } = recheck.benchRecheck(s, rec.key, { state: "cannot check", reason: "split" }, 3000);
  assert.equal(outcome.kind, "cannot check");
  assert.deepEqual(outcome.moved, []);
  assert.ok(Object.values(next.ladder).every((r) => r.mendedAt === null && r.rung === 3 && r.dueAt === 999999));
});
t("chain surface holds states until a verdict lands", () => {
  assert.ok(surf.includes("const verdictLanded = !claimStep || Boolean(claimData && claimData.result)"));
  assert.ok(surf.includes("states: verdictLanded ? states.map"));
  assert.ok(surf.includes(") : null,"));
});

/* Item 2: list blocks keep prose, citations, written numbers.
   renderAnswer is not exported, so these pin the branch shape in
   source, the same wiring pin style the suite already uses. */
t("the multiline list tests that ate prose are gone", () => {
  assert.ok(!app.includes("bulletMatch"));
  assert.ok(!app.includes("numberedMatch"));
  assert.ok(!app.includes("{ii + 1}."));
});
t("list blocks render runs in written order with prose kept", () => {
  assert.ok(app.includes("const listRuns = []"));
  assert.ok(app.includes('listRuns.some((run) => run.kind !== "prose")'));
  assert.ok(app.includes("claimSink.push({ claim: claimSink.length + 1, cites: proseCites })"));
  assert.ok(app.includes("{item.n}."));
  assert.ok(app.includes("value={item.n}"));
});

/* Item 4: copy resolves from that turn own sources. */
t("answer card carries its turn id and copy reads that turn", () => {
  assert.ok(app.includes('data-turn-id={t.id != null ? String(t.id) : undefined}'));
  assert.ok(app.includes('closest?.("[data-turn-id]")'));
  assert.ok(app.includes("turns.find((t) => t && t.id != null && String(t.id) === String(turnId))"));
  assert.ok(app.includes("const s = turnSources[si]"));
  assert.ok(!app.includes("const s = allSources[si]"));
  assert.ok(app.includes("}, [turns]);"));
});

/* Item 5: abandoning a thread stands its retry down. */
t("new session and open history clear retry timers and abort", () => {
  const newSession = app.slice(app.indexOf("function newSession()"), app.indexOf("function startTemplateInvestigation"));
  assert.ok(newSession.includes("clearAutoRetry()"));
  assert.ok(newSession.includes('askAbortRef.current?.abort("cancelled")'));
  const openHistory = app.slice(app.indexOf("function openHistoryItem(entry)"), app.indexOf("function handleSidebarNavigate"));
  assert.ok(openHistory.includes("clearAutoRetry()"));
  assert.ok(openHistory.includes('askAbortRef.current?.abort("cancelled")'));
});
t("cancel clears the retry timers too", () => {
  const cancelBranch = app.slice(app.indexOf('reason === "cancelled"'), app.indexOf('reason === "cancelled"') + 500);
  assert.ok(cancelBranch.includes("clearAutoRetry()"));
  assert.ok(app.includes("onCancel={() => { clearAutoRetry();"));
});

/* Item 6: malformed DOI URL cannot crash trending. */
t("malformed DOI escape falls back to the raw text", () => {
  assert.equal(trend.trendingDoiOf({ url: "https://doi.org/10.1000/%E0%A4%A" }), "10.1000/%E0%A4%A");
  assert.equal(trend.trendingDoiOf({ url: "https://doi.org/10.1000/%" }), "10.1000/%");
});
t("valid encoded DOI still decodes", () => {
  assert.equal(trend.trendingDoiOf({ url: "https://doi.org/10.1000%2Fabc" }), "10.1000/abc");
});
t("dedupe, clustering, and story key survive a malformed DOI item", () => {
  const items = [
    { title: "First story about cells", url: "https://doi.org/10.1000/%" },
    { title: "Second story about stars", url: "https://example.org/star" },
  ];
  assert.equal(trend.dedupeTrendingItems(items).length, 2);
  assert.equal(trend.clusterTrendingItems(items).length, 2);
  assert.equal(trend.trendStoryKey(items[0]), "10.1000/%");
});

/* Item 7: context follow ups keep further reading honest. */
const ctxHistory = [{ role: "assistant", content: "Answer [1].", sources: [
  { title: "Cited paper", year: 2020 },
  { title: "Further paper", year: 2021, uncited: true, uncitedReason: "Listed for further reading." },
] }];
await ta("sources action keeps the uncited flag and labels further reading", async () => {
  const r = await conv.answerFromContext("show me the sources", ctxHistory, {}, "sources");
  assert.equal(r.sources[1].uncited, true);
  assert.equal(r.sources[1].uncitedReason, "Listed for further reading.");
  assert.ok(r.answer.includes("[1] Cited paper (2020)"));
  assert.ok(!r.answer.includes("[1] Cited paper (2020) · further reading"));
  assert.ok(r.answer.includes("[2] Further paper (2021) · further reading, not cited by the answer"));
});
await ta("summary turn sources keep the uncited flag", async () => {
  const env = { AI: { run: async () => ({ response: "A short summary [1]." }) } };
  const r = await conv.answerFromContext("summarize this", ctxHistory, env, "summary");
  assert.equal(r.sources[1].uncited, true);
});

/* Residuals. */
t("acceptance dialog shows the version in words, key unchanged", () => {
  assert.ok(app.includes("Version {LEGAL_VERSION_LABEL}"));
  assert.ok(!app.includes("Version {LEGAL_VERSION}"));
  assert.ok(app.includes("LEGAL_VERSION, LEGAL_VERSION_LABEL, LEGAL_UPDATED"));
  assert.ok(!legal.LEGAL_VERSION_LABEL.includes("-"), legal.LEGAL_VERSION_LABEL);
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(legal.LEGAL_VERSION));
});
t("deleteRecent names a failed delete in plain words", () => {
  const body = app.slice(app.indexOf("const deleteRecent"), app.indexOf("const deleteRecent") + 1200);
  assert.ok(body.includes("} else {"));
  assert.ok(body.includes('toast("That document could not be deleted. It is still saved on this device.", { tone: "error" })'));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

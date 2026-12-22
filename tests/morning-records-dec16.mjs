/**
 * Morning wave Dec 16 2026, lane B pins.
 *
 * Checker records and scars. Lane E items 9, 11, 23, 24, the
 * blank line and stale fault low family items, and the surface
 * parts of items 12 and 13.
 *
 * Run with: node tests/morning-records-dec16.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const store = await import(join(root, "src/derive/deriveStore.js"));
const line = await import(join(root, "src/derive/brokenLine.mjs"));
const surf = readFileSync(join(root, "src/derive/DerivationSurface.jsx"), "utf8");

let passed = 0;
let failed = 0;
const t = (name, fnc) => {
  try { fnc(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}: ${e.message}`); }
};
const count = (needle) => surf.split(needle).length - 1;

/* Item 9. A scar is earned only by a supported recheck. */
t("cannot check earns no scar", () => {
  assert.deepEqual(line.nextScars([], [1], [{ state: "supported" }, { state: "cannot check" }]), []);
});
t("a missing result earns no scar", () => {
  assert.deepEqual(line.nextScars([], [2], [{ state: "supported" }]), []);
  assert.deepEqual(line.nextScars([], [0], null), []);
});
t("unchecked and still broken earn no scar", () => {
  assert.deepEqual(line.nextScars([], [0], [{ state: "unchecked" }]), []);
  assert.deepEqual(line.nextScars([], [0], [{ state: "broken" }]), []);
});
t("supported earns the scar and old scars stand", () => {
  assert.deepEqual(line.nextScars([3], [1], [{ state: "supported" }, { state: "supported" }]), [1, 3]);
});
t("remove and move shift the previous broken set in both workings", () => {
  assert.equal(count(".filter((n) => n !== i)\n        .map((n) => (n > i ? n - 1 : n))"), 2);
  assert.ok(surf.includes("prevBrokenRef.current = prevBrokenRef.current.map((n) => (n === i ? j : n === j ? i : n))"));
});

/* Low family. Blank lines under a break stay silent. */
t("a blank line under a break passes through untouched", () => {
  const shown = line.unverifiedAfterBreak([
    { state: "broken", reason: "bad" },
    { state: "unchecked", reason: "" },
    { state: "supported", reason: "ok" },
  ]);
  assert.deepEqual(shown[1], { state: "unchecked", reason: "" });
  assert.equal(shown[2].state, "cannot check");
  assert.ok(shown[2].reason.includes("Step 1 above is wrong"));
});
t("the surface does not label a blank line unverified", () => {
  assert.ok(surf.includes('const isUnverified = brokenIdx >= 0 && i > brokenIdx && !(r && r.state === "unchecked")'));
});
t("a prototype key earns the plain offset, not a function", () => {
  assert.equal(line.offsetForResult({ state: "broken", errorKind: "constructor" }), 7);
  assert.equal(line.offsetForResult({ state: "broken", errorKind: "sign flip" }), 3);
});

/* Item 11. Duplicate lines share one record, held open by any
   broken copy, whichever order the copies sit in. */
function duplicateStore() {
  let s = { doc: store.blankDerivation(1000), ladder: {} };
  s.doc.steps = [
    { id: "a", kind: "algebra line", statement: "x = 3", justification: "" },
    { id: "b", kind: "algebra line", statement: "x = 3", justification: "" },
  ];
  const report = (states, steps) => ({
    form: "algebra",
    steps: (steps || s.doc.steps).map((x) => ({ ...x })),
    states, scars: [], disputes: [],
  });
  s = store.applyWork(s, report([
    { state: "broken", reason: "r", fault: "first fault" },
    { state: "broken", reason: "r", fault: "first fault" },
  ]), 2000);
  return { s, report };
}
t("a supported twin never mends while its broken twin stands", () => {
  const { s, report } = duplicateStore();
  assert.equal(store.openBrokenSteps(s).length, 1);
  for (const states of [
    [{ state: "broken", reason: "r", fault: "f" }, { state: "supported", reason: "", fault: "" }],
    [{ state: "supported", reason: "", fault: "" }, { state: "broken", reason: "r", fault: "f" }],
    [{ state: "cannot check", reason: "", fault: "" }, { state: "supported", reason: "", fault: "" }],
  ]) {
    assert.equal(store.openBrokenSteps(store.applyWork(s, report(states), 3000)).length, 1);
  }
});
t("both copies supported mends the shared record", () => {
  const { s, report } = duplicateStore();
  const next = store.applyWork(s, report([
    { state: "supported", reason: "", fault: "" },
    { state: "supported", reason: "", fault: "" },
  ]), 3000);
  assert.equal(store.openBrokenSteps(next).length, 0);
});

/* Low family. An open record takes the fresh fault. */
t("a still broken record refreshes its fault and keeps its rung", () => {
  const { s, report } = duplicateStore();
  for (const k of Object.keys(s.ladder)) {
    s.ladder[k] = { ...s.ladder[k], rung: 3, dueAt: 999999 };
  }
  const next = store.applyWork(s, report([
    { state: "broken", reason: "r2", fault: "second fault" },
    { state: "broken", reason: "r2", fault: "second fault" },
  ]), 3000);
  const rec = Object.values(next.ladder)[0];
  assert.equal(rec.fault, "second fault");
  assert.equal(rec.rung, 3);
  assert.equal(rec.dueAt, 999999);
  assert.equal(rec.brokenAt, 2000);
  assert.equal(rec.mendedAt, null);
});

/* Item 23. History follows identity, and paste moves records. */
t("a replaced line starts a fresh history", () => {
  const s = { doc: store.blankDerivation(1000), ladder: {} };
  s.doc.steps = [{
    kind: "algebra line", statement: "x = 2", justification: "j",
    lastState: "supported", lastReason: "old",
    history: [{ state: "supported", reason: "old", at: 1 }],
  }];
  const next = store.applyWork(s, {
    form: "algebra",
    steps: [{ kind: "algebra line", statement: "y = 9", justification: "j" }],
    states: [{ state: "supported", reason: "new", fault: "" }],
    scars: [], disputes: [],
  }, 2000);
  assert.deepEqual(next.doc.steps[0].history, [{ state: "supported", reason: "new", at: 2000 }]);
});
t("a moved line carries its history by id", () => {
  const s = { doc: store.blankDerivation(1000), ladder: {} };
  s.doc.steps = [
    { id: "one", kind: "algebra line", statement: "x = 2", justification: "", lastState: "broken", history: [{ state: "broken", reason: "a", at: 1 }] },
    { id: "two", kind: "algebra line", statement: "y = 9", justification: "", lastState: "supported", history: [{ state: "supported", reason: "b", at: 2 }] },
  ];
  const next = store.applyWork(s, {
    form: "algebra",
    steps: [s.doc.steps[1], s.doc.steps[0]].map((x) => ({ ...x })),
    states: [
      { state: "supported", reason: "b", fault: "" },
      { state: "broken", reason: "a", fault: "f" },
    ],
    scars: [], disputes: [],
  }, 3000);
  assert.deepEqual(next.doc.steps[0].history, [{ state: "supported", reason: "b", at: 2 }]);
  assert.deepEqual(next.doc.steps[1].history, [{ state: "broken", reason: "a", at: 1 }]);
});
t("a moved line with no id carries its history by statement", () => {
  const s = { doc: store.blankDerivation(1000), ladder: {} };
  s.doc.steps = [
    { kind: "algebra line", statement: "x = 2", justification: "", lastState: "broken", history: [{ state: "broken", reason: "a", at: 1 }] },
    { kind: "algebra line", statement: "y = 9", justification: "", lastState: "supported", history: [{ state: "supported", reason: "b", at: 2 }] },
  ];
  const next = store.applyWork(s, {
    form: "algebra",
    steps: [
      { kind: "algebra line", statement: "y = 9", justification: "" },
      { kind: "algebra line", statement: "x = 2", justification: "" },
    ],
    states: [
      { state: "supported", reason: "b", fault: "" },
      { state: "broken", reason: "a", fault: "f" },
    ],
    scars: [], disputes: [],
  }, 3000);
  assert.deepEqual(next.doc.steps[0].history, [{ state: "supported", reason: "b", at: 2 }]);
  assert.deepEqual(next.doc.steps[1].history, [{ state: "broken", reason: "a", at: 1 }]);
});
t("paste shifts positional records and clears the pasted over line", () => {
  assert.ok(surf.includes("const shiftPositions = (list) => (list || [])"));
  assert.ok(surf.includes(".map((n) => (n > i ? n + inserted : n))"));
  assert.ok(surf.includes("else if (n > i) next[n + inserted] = obj[k]"));
  assert.ok(surf.includes("setScars((cur) => shiftPositions(cur))"));
  assert.ok(surf.includes("setDisputed((prev) => shiftRecord(prev))"));
  assert.ok(surf.includes("setReveal((prev) => shiftRecord(prev))"));
  assert.ok(surf.includes("prevBrokenRef.current = shiftPositions(prevBrokenRef.current)"));
  assert.ok(surf.includes('justification: use[0] === prev[i].statement ? prev[i].justification : ""'));
});

/* Item 24. The load guard cleans corrupt stored state. */
function loadWith(doc, ladder) {
  globalThis.localStorage = {
    getItem: () => JSON.stringify({ doc, ladder }),
  };
  return store.loadDeriveStore();
}
t("scars and disputes load as in range whole numbers only", () => {
  const loaded = loadWith({
    title: "t",
    steps: [
      { id: "a", statement: "x = 1", justification: "" },
      { id: "b", statement: "x = 2", justification: "" },
    ],
    scars: ["1", {}, -1, 999, 1, 0, 0, 1.5, null],
    disputes: [{}, -2, 999, 1, 1, "0"],
  }, {});
  assert.deepEqual(loaded.doc.scars, [0, 1]);
  assert.deepEqual(loaded.doc.disputes, [1]);
});
t("seed statements, restsOn, and history fields are capped", () => {
  const loaded = loadWith({
    title: "t",
    steps: [{
      id: "a", statement: "x = 1", justification: "",
      restsOn: Array(5000).fill("z".repeat(5000)),
      history: [{ state: "broken", reason: "r".repeat(100000), at: 1, extra: "e".repeat(100000) }],
    }],
    scars: [], disputes: [],
    seedStatements: Array(1000).fill("s".repeat(10000)),
  }, {});
  assert.equal(loaded.doc.seedStatements.length, 200);
  assert.equal(loaded.doc.seedStatements[0].length, 4000);
  assert.equal(loaded.doc.steps[0].restsOn.length, 200);
  assert.equal(loaded.doc.steps[0].restsOn[0].length, 1000);
  assert.equal(loaded.doc.steps[0].history[0].reason.length, 4000);
  assert.equal(loaded.doc.steps[0].history[0].extra, undefined);
});
t("the rung clamps onto the cadence at load", () => {
  const loaded = loadWith(
    { title: "t", steps: [{ id: "a", statement: "x = 1", justification: "" }], scars: [], disputes: [] },
    {
      low: { statement: "x = 1", fault: "f", title: "t", rung: -5, brokenAt: 1, dueAt: 2, mendedAt: null },
      high: { statement: "y", fault: "f", title: "t", rung: 99, brokenAt: 1, dueAt: 2, mendedAt: null },
      odd: { statement: "z", fault: "f", title: "t", rung: "3", brokenAt: 1, dueAt: 2, mendedAt: null },
    }
  );
  assert.equal(loaded.ladder.low.rung, 0);
  assert.equal(loaded.ladder.high.rung, 4);
  assert.equal(loaded.ladder.odd.rung, 0);
});
t("a clean stored working loads with its records intact", () => {
  const loaded = loadWith({
    title: "t",
    steps: [{
      id: "a", statement: "x = 1", justification: "j", restsOn: ["b"],
      history: [{ state: "broken", reason: "r", at: 5, recheck: true }],
    }],
    scars: [0], disputes: [0], seedStatements: ["x = 1"],
  }, {
    k: { statement: "x = 1", fault: "f", title: "t", rung: 2, brokenAt: 1, dueAt: 2, mendedAt: null },
  });
  assert.deepEqual(loaded.doc.scars, [0]);
  assert.deepEqual(loaded.doc.disputes, [0]);
  assert.deepEqual(loaded.doc.seedStatements, ["x = 1"]);
  assert.deepEqual(loaded.doc.steps[0].restsOn, ["b"]);
  assert.deepEqual(loaded.doc.steps[0].history, [{ state: "broken", reason: "r", at: 5, recheck: true }]);
  assert.equal(loaded.ladder.k.rung, 2);
});

/* Items 12 and 13, surface parts. A verdict is tagged with the
   claim it belongs to, and the inherited reason clears on edit. */
t("both claim surfaces tag the verdict with its key", () => {
  assert.equal(count("setClaimData({ key, result: result || null, evidence, failed, failureKind })"), 2);
  assert.equal(count("setClaimData({ key, result: null, evidence: null, failed: true, failureKind })"), 2);
  assert.equal(count("const claimData = claimDataStored && claimDataStored.key === claimKey ? claimDataStored : null"), 2);
});
t("the claim key carries statement, paper, and justification", () => {
  assert.ok(surf.includes('claimStep.statement + "|" + (claimStep.source ? claimStep.source.doi : "") + "|" + (claimStep.justification || "")'));
  assert.ok(surf.includes('claimForm.statement + "|" + claimForm.doi + "|" + (claimForm.justification || "")'));
});
t("editing a claim clears the old verdict at once", () => {
  assert.ok(surf.includes("if (isClaim && (statementChanged || field === \"justification\")) setClaimData(null)"));
  assert.ok(surf.includes("if (doiChanged) setClaimData(null)"));
  assert.ok(surf.includes('if (field === "statement" || field === "doi" || field === "justification") setClaimData(null)'));
});
t("editing the claim or its paper clears the inherited reason", () => {
  assert.ok(surf.includes("shouldClearJustification(s.justification, exampleJustificationRef.current)"));
  assert.ok(surf.includes("doiChanged && shouldClearJustification(s.justification, exampleJustificationRef.current)"));
  assert.ok(surf.includes('...((field === "statement" || field === "doi") && changed &&'));
});
t("both claim surfaces offer an editable justification field", () => {
  assert.equal(count('aria-label="Claim justification"'), 2);
  assert.equal(count('placeholder="Why you believe this claim"'), 2);
  assert.ok(surf.includes('onChange={(e) => setStepField(i, "justification", e.target.value)}'));
  assert.ok(surf.includes('onChange={(e) => setClaimField("justification", e.target.value)}'));
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

/* Bench review loop, 2026-11-29.
 *
 * The panel wave taught the Bench to present due broken steps;
 * the ladder still only moved when the learner opened the
 * checker and the surface folded a fresh check there. These
 * pins hold the working half, against the real modules:
 *
 *   A recheck on the Bench runs the real checker over the
 *   stored working and folds through the same applyWork the
 *   surface reports through. One store, read by the Bench, the
 *   checker, the Desk, and the ladder alike.
 *   Still broken: the rung advances one step along the cadence,
 *   the next due date is set from the day of the review, and
 *   the fresh fault replaces whatever the record carried.
 *   Mended: the record closes the way a checker mend closes it,
 *   and the working keeps the scar.
 *   Merely opening, reading, or round tripping the store moves
 *   nothing. Only the explicit recheck touches the ladder.
 *   A claim check that did not come back records nothing.
 */

import { readFileSync } from "node:fs";

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log("ok   " + name); }
  else { fail++; console.log("FAIL " + name); }
}

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};

const store = await import("../src/derive/deriveStore.js");
const recheck = await import("../src/derive/recheck.mjs");
const { createStep, checkSequence } = await import("../functions/lib/stepcheck.mjs");
const { faultSentence } = await import("../src/derive/brokenLine.mjs");

const DAY = 24 * 60 * 60 * 1000;
const T0 = 2000;

/* The planted garden problem, folded the way the surface folds
 * it on mount: step 3 breaks with a sign flip and joins the
 * ladder at the first rung. */
function plantedStore() {
  let s = { doc: store.firstSeedDerivation(1000), ladder: {} };
  s = store.applyWork(s, recheck.runWorkingCheck(s.doc, null), T0);
  return s;
}

{
  const s = plantedStore();
  const open = store.openBrokenSteps(s);
  check("the planted break opens exactly one ladder record", open.length === 1);
  const rec = open[0];
  check("the record is the sign flip line", rec.statement === "4x = 26 + 6" && rec.rung === 0);
  check("the record comes due one day out", store.dueBrokenSteps(s, T0 + DAY).length === 1);

  /* Opening counts as nothing: reads, a save and load round
   * trip, and the desk style reads leave the record untouched. */
  const before = JSON.stringify(rec);
  store.dueBrokenSteps(s, T0 + DAY);
  store.openBrokenSteps(s);
  store.saveDeriveStore(s);
  const reloaded = store.loadDeriveStore();
  store.dueBrokenSteps(reloaded, T0 + DAY);
  check("opening and reading advance nothing",
    JSON.stringify(reloaded.ladder[rec.key]) === before);
}

{
  /* Still broken: the rung advances, the date is set from the
   * day of the review, and the fresh fault replaces the stale
   * one the record was carrying. */
  let s = plantedStore();
  const key = store.openBrokenSteps(s)[0].key;
  s = { ...s, ladder: { ...s.ladder, [key]: { ...s.ladder[key], fault: "Stale wording from an older check." } } };
  const T1 = T0 + DAY;
  const { store: next, outcome } = recheck.benchRecheck(s, key, null, T1);
  const rec = next.ladder[key];
  check("a still broken recheck says so", outcome && outcome.kind === "still broken");
  check("the rung advances on a still broken recheck", rec.rung === 1);
  check("the next due date is set from the review day", rec.dueAt === T1 + 3 * DAY);
  const inputs = next.doc.steps.map((st, i) =>
    createStep({ kind: "algebra line", statement: st.statement, justification: st.justification, position: i + 1 }));
  const freshFault = faultSentence(checkSequence(inputs).results[2]);
  check("the fresh fault replaces the stale one",
    rec.fault === freshFault && freshFault.length > 0 && rec.fault !== "Stale wording from an older check.");
  check("the step record carries the fresh fault too",
    next.doc.steps[2].lastFault === freshFault && next.doc.steps[2].lastState === "broken");
  check("the step history records the recheck and its result",
    (() => {
      const h = next.doc.steps[2].history || [];
      const last = h[h.length - 1];
      return last && last.recheck === true && last.state === "broken" && last.at === T1;
    })());
  check("the step leaves the due list until its new date",
    store.dueBrokenSteps(next, T1).length === 0 && store.dueBrokenSteps(next, T1 + 3 * DAY).length === 1);
  check("the review is counted on the record", rec.reviews === 1 && rec.lastReviewedAt === T1);

  /* A second still broken review advances one more rung. */
  const again = recheck.benchRecheck(next, key, null, T1 + 3 * DAY);
  check("a second still broken recheck advances again",
    again.store.ladder[key].rung === 2 && again.store.ladder[key].dueAt === T1 + 3 * DAY + 7 * DAY);

  /* The reviewed record survives the store round trip whole:
   * rung, dates, review count, and the history entry ride the
   * same document the export and clear machinery already moves. */
  store.saveDeriveStore(again.store);
  const reloaded = store.loadDeriveStore();
  const rrec = reloaded.ladder[key];
  const rh = (reloaded.doc.steps[2].history || []).slice(-1)[0];
  check("the round trip keeps the advanced record",
    rrec.rung === 2 && rrec.reviews === 2 && rrec.dueAt === T1 + 3 * DAY + 7 * DAY && rh && rh.recheck === true);
}

{
  /* A mend on the Bench closes the record. The store state here
   * is the one an imported workspace can present: the working as
   * written now checks clean, while the ladder still holds the
   * record an older check opened against this same line. The
   * recheck reconciles the two, through the same fold a checker
   * mend uses, and the scar stays on the working. */
  const cleanSteps = [
    { kind: "algebra line", statement: "2(x + 3) + 2x = 26", justification: "Two of each side make the perimeter of 26." },
    { kind: "algebra line", statement: "4x + 6 = 26", justification: "Multiply out the bracket and gather the x terms." },
    { kind: "algebra line", statement: "4x = 26 - 6", justification: "Move the constant 6 across the equals sign and change its sign." },
    { kind: "algebra line", statement: "x = 5", justification: "Divide both sides by 4." },
  ];
  let s = { doc: { ...store.blankDerivation(1000), title: "A garden perimeter", steps: cleanSteps.map((x, i) => store.storedStep(x, i, null)) }, ladder: {} };
  const staleReport = {
    form: "algebra",
    steps: s.doc.steps,
    states: [
      { state: "supported", reason: "", fault: "" },
      { state: "supported", reason: "", fault: "" },
      { state: "broken", reason: "", fault: "The constant 6 crossed the equals sign and kept its sign." },
      { state: "cannot check", reason: "", fault: "" },
    ],
    scars: [],
  };
  s = store.applyWork(s, staleReport, T0);
  const open = store.openBrokenSteps(s);
  check("the stale record stands open before the recheck", open.length === 1);
  const { store: next, outcome } = recheck.benchRecheck(s, open[0].key, null, T0 + DAY);
  check("a mend on the Bench says so", outcome && outcome.kind === "mended");
  check("the mend closes the record", store.openBrokenSteps(next).length === 0 && next.ladder[open[0].key].mendedAt === T0 + DAY);
  check("the mend leaves its scar on the working", Array.isArray(next.doc.scars) && next.doc.scars.includes(2));
  check("the step history records the mend",
    (() => {
      const h = next.doc.steps[2].history || [];
      const last = h[h.length - 1];
      return last && last.state === "supported" && last.at === T0 + DAY;
    })());
}

{
  /* The chain working: a claim the citing sentences contradicted
   * breaks the whole chain and opens its records. A Bench
   * recheck with a passing verdict mends the claim, closes the
   * records, and leaves the scars. A recheck whose verdict never
   * arrived records nothing at all. */
  let c = { doc: store.chainSeedDerivation(1000), ladder: {} };
  c = store.applyWork(c, recheck.runWorkingCheck(c.doc, { state: "broken", domain: "claim" }), T0);
  const claimRec = store.openBrokenSteps(c).find((r) => r.statement === c.doc.steps[0].statement);
  check("the contradicted claim opens its record", Boolean(claimRec));

  const noVerdict = recheck.benchRecheck(c, claimRec.key, null, T0 + DAY);
  check("a claim check that did not come back records nothing",
    noVerdict.outcome && noVerdict.outcome.kind === "unavailable" && noVerdict.store === c);

  const { store: next, outcome } = recheck.benchRecheck(c, claimRec.key, { state: "supported", domain: "claim" }, T0 + DAY);
  check("a passing claim recheck mends on the Bench", outcome && outcome.kind === "mended");
  check("the whole chain closes with the mend", store.openBrokenSteps(next).length === 0);
  check("the chain keeps its scars", Array.isArray(next.doc.scars) && next.doc.scars.includes(0));
}

{
  /* Nothing to recheck, nothing moves. */
  const s = plantedStore();
  const missing = recheck.benchRecheck(s, "nosuchkey", null, T0 + DAY);
  check("an unknown record returns no outcome and the same store",
    missing.outcome === null && missing.store === s);
}

/* Wiring pins: the Bench offers the recheck and keeps the door
 * into the working beside it. */
{
  const benchSrc = readFileSync(new URL("../src/FieldNotesView.jsx", import.meta.url), "utf8");
  check("the Bench offers the recheck from the due step card",
    benchSrc.includes("Recheck this step") && benchSrc.includes("benchRecheck"));
  /* PIN UPDATED 2026-11-29 (checker words wave): the door into
     the steps was renamed in plain words, steps for working, and
     the opening counts as nothing line was rewritten with it.
     Intent intact: the Bench keeps the door beside the recheck,
     and says plainly that opening alone moves nothing. */
  check("the Bench keeps Open the working beside it",
    benchSrc.includes("Open the steps") && benchSrc.includes('onNavigate("derive")'));
  check("the Bench says opening counts as nothing",
    benchSrc.includes("Opening counts as nothing. A step moves only when a check runs.")); /* Cleanup Dec 12: same fact, fewer words. */
}

/* Copy law over the new module, same standard as its siblings. */
{
  const DASH = /[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/;
  const src = readFileSync(new URL("../src/derive/recheck.mjs", import.meta.url), "utf8");
  const strings = src.match(/"[^"\n]*"|'[^'\n]*'/g) || [];
  check("no dash characters in strings of recheck.mjs", strings.every((x) => !DASH.test(x)));
}

console.log("\n" + pass + " passed, " + fail + " failed");
if (fail) process.exit(1);

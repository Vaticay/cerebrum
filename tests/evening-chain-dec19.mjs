/* Evening chain pins, Dec 19 2026, lane B.
 * Real shipped modules only: propagate.mjs and deriveStore.js.
 * Covers H2, M2 logic, H3 store, M8 store, and L2 from the
 * afternoon lane D hunter report. */
import { propagateChain } from "../src/derive/propagate.mjs";
import * as store from "../src/derive/deriveStore.js";

let pass = 0;
let fail = 0;
function check(name, cond, detail = "") {
  if (cond) { pass++; console.log("ok   " + name); }
  else { fail++; console.log("FAIL " + name + (detail ? " :: " + detail : "")); }
}
const states = (rs) => rs.map((r) => r.state).join(",");
const claimStep = (doi) => ({ id: "c", kind: "claim", statement: "A claim.", source: { doi } });
const noteStep = (restsOn = ["c"]) => ({ id: "n", kind: "note", statement: "A note.", restsOn });

/* H2. Every typed DOI form the canonical rule accepts must let
 * the verdict tagged with the bare DOI reach the claim. */
{
  const forms = [
    "10.1234/abc",
    "10.1234/ABC",
    "doi:10.1234/abc",
    "doi: 10.1234/abc",
    "https://doi.org/10.1234/abc",
    "http://doi.org/10.1234/abc",
    "https://www.doi.org/10.1234/abc",
    "https://dx.doi.org/10.1234/abc",
    "https://www.dx.doi.org/10.1234/abc",
    "https://doi.org/10.1234/abc?from=mail",
    "https://doi.org/10.1234/abc#part",
    "doi.org/10.1234/abc",
    "www.doi.org/10.1234/abc",
    "dx.doi.org/10.1234/abc?from=mail",
    "(10.1234/abc)",
    "(https://doi.org/10.1234/abc)",
    "(doi.org/10.1234/abc)",
    "10.1234/abc.",
    "10.1234/abc,",
    "https://doi.org/10.1234/abc.",
    "  https://www.doi.org/10.1234/ABC?from=mail  ",
  ];
  for (const typed of forms) {
    const chain = propagateChain([claimStep(typed), noteStep()],
      { state: "broken", doi: "10.1234/abc" });
    check("H2 verdict reaches claim typed as " + typed,
      states(chain) === "broken,broken", states(chain) + " :: " + chain[0].reason);
  }
  /* The verdict tag itself may carry a typed form, and a map key
   * may carry one too. */
  const tagged = propagateChain([claimStep("10.1234/abc"), noteStep()],
    { state: "supported", doi: "https://www.doi.org/10.1234/abc?from=mail" });
  check("H2 verdict tagged with a link form still matches",
    states(tagged) === "supported,supported", states(tagged));
  const byKey = propagateChain([claimStep("10.1234/abc"), noteStep()],
    { "https://www.doi.org/10.1234/abc?from=mail": { state: "supported", doi: "10.1234/abc" } });
  check("H2 map key in link form still matches",
    states(byKey) === "supported,supported", states(byKey));
  /* A balanced closing parenthesis inside the suffix is part of
   * the DOI and stays. Percent encoding decodes once. */
  const balanced = propagateChain([claimStep("10.1234/abc(def)"), noteStep()],
    { state: "supported", doi: "10.1234/abc(def)" });
  check("H2 balanced parenthesis in suffix stays",
    states(balanced) === "supported,supported", states(balanced) + " :: " + balanced[0].reason);
  const wrappedBalanced = propagateChain([claimStep("(10.1234/abc(def))"), noteStep()],
    { state: "supported", doi: "10.1234/abc(def)" });
  check("H2 one wrapping pair around a balanced suffix strips",
    states(wrappedBalanced) === "supported,supported", states(wrappedBalanced));
  const encoded = propagateChain([claimStep("https://doi.org/10.1234/%61bc"), noteStep()],
    { state: "supported", doi: "10.1234/abc" });
  check("H2 percent encoded suffix decodes once",
    states(encoded) === "supported,supported", states(encoded));
  /* Honesty controls. A verdict for another paper, a double
   * wrapped DOI, and a DOI with a space inside still refuse. */
  const other = propagateChain([claimStep("https://www.doi.org/10.1234/abc"), noteStep()],
    { state: "supported", doi: "10.1234/other" });
  check("H2 verdict for another paper still refuses",
    states(other) === "cannot check,cannot check" && /different claim/.test(other[0].reason),
    states(other) + " :: " + other[0].reason);
  const doubleWrapped = propagateChain([claimStep("((10.1234/abc))"), noteStep()],
    { state: "supported", doi: "10.1234/abc" });
  check("H2 double wrapped DOI still refuses",
    doubleWrapped[0].state === "cannot check", states(doubleWrapped));
  const spaced = propagateChain([claimStep("10.1234/a bc"), noteStep()],
    { state: "supported", doi: "10.1234/abc" });
  check("H2 DOI with a space inside still refuses",
    spaced[0].state === "cannot check", states(spaced));
}

/* M2 logic. Blank lines, supports below, supports removed, and
 * the propagation honesty controls from lane D. */
{
  const supported = { state: "supported", doi: "10.1234/abc" };
  const blank = propagateChain([
    claimStep("10.1234/abc"),
    { id: "s", kind: "worked step", statement: "", restsOn: ["c"] },
  ], supported);
  check("M2 blank chain step reads unchecked, never supported",
    blank[1].state === "unchecked" && /Nothing is written/.test(blank[1].reason),
    blank[1].state + " :: " + blank[1].reason);
  const blankSpaces = propagateChain([
    claimStep("10.1234/abc"),
    { id: "s", kind: "note", statement: "   ", restsOn: ["c"] },
  ], supported);
  check("M2 spaces only chain line reads unchecked",
    blankSpaces[1].state === "unchecked", blankSpaces[1].state);
  const blankUnderBroken = propagateChain([
    claimStep("10.1234/abc"),
    { id: "s", kind: "worked step", statement: "", restsOn: ["c"] },
  ], { state: "broken", doi: "10.1234/abc" });
  check("M2 blank line under a broken claim stays unchecked",
    blankUnderBroken[1].state === "unchecked", blankUnderBroken[1].state);
  const underBlank = propagateChain([
    claimStep("10.1234/abc"),
    { id: "s", kind: "note", statement: "", restsOn: ["c"] },
    { id: "t", kind: "worked step", statement: "A step.", restsOn: ["s"] },
  ], supported);
  check("M2 line resting on a blank line cannot check and says why",
    underBlank[2].state === "cannot check" && /blank/.test(underBlank[2].reason),
    underBlank[2].state + " :: " + underBlank[2].reason);

  const below = propagateChain([noteStep(), claimStep("10.1234/abc")], supported);
  check("M2 support below reads cannot check naming the order",
    below[0].state === "cannot check" && /below/.test(below[0].reason) &&
    !/does not say what it rests on/.test(below[0].reason),
    below[0].state + " :: " + below[0].reason);
  check("M2 claim below still gets its own verdict",
    below[1].state === "supported", below[1].state);

  const removed = propagateChain([noteStep(["gone"])], null);
  check("M2 removed support reads cannot check with a true reason",
    removed[0].state === "cannot check" && /not in this working/.test(removed[0].reason) &&
    !/does not say what it rests on/.test(removed[0].reason),
    removed[0].state + " :: " + removed[0].reason);

  const saysNothing = propagateChain([{ id: "n", kind: "note", statement: "A note.", restsOn: [] }], null);
  check("M2 line naming no support still says so plainly",
    saysNothing[0].state === "cannot check" && /does not say what it rests on/.test(saysNothing[0].reason),
    saysNothing[0].reason);

  const selfRest = propagateChain([{ id: "n", kind: "note", statement: "A note.", restsOn: ["n"] }], null);
  check("M2 line resting on itself cannot check and says so",
    selfRest[0].state === "cannot check" && /itself/.test(selfRest[0].reason),
    selfRest[0].state + " :: " + selfRest[0].reason);

  /* A holding support beside a support below or removed is
   * doubt, not support. */
  const holdingPlusBelow = propagateChain([
    { id: "a", kind: "claim", statement: "One.", source: { doi: "10.1234/abc" } },
    { id: "n", kind: "note", statement: "A note.", restsOn: ["a", "b"] },
    { id: "b", kind: "claim", statement: "Two.", source: { doi: "10.1234/def" } },
  ], { a: { state: "supported", doi: "10.1234/abc" }, b: { state: "supported", doi: "10.1234/def" } });
  check("M2 holding support beside a support below cannot check",
    holdingPlusBelow[1].state === "cannot check" && /below/.test(holdingPlusBelow[1].reason),
    holdingPlusBelow[1].state + " :: " + holdingPlusBelow[1].reason);
  const holdingPlusRemoved = propagateChain([
    claimStep("10.1234/abc"),
    { id: "n", kind: "note", statement: "A note.", restsOn: ["c", "gone"] },
  ], supported);
  check("M2 holding support beside a removed support cannot check",
    holdingPlusRemoved[1].state === "cannot check" && /not in this working/.test(holdingPlusRemoved[1].reason),
    holdingPlusRemoved[1].state + " :: " + holdingPlusRemoved[1].reason);

  /* Lane D cleared controls stay green. */
  const brokenHolding = propagateChain([
    { id: "c", kind: "claim", statement: "A claim.", source: { doi: "10.1234/abc" } },
    { id: "d", kind: "claim", statement: "Other.", source: { doi: "10.1234/def" } },
    { id: "n", kind: "note", statement: "A note.", restsOn: ["c", "d"] },
  ], { c: { state: "broken", doi: "10.1234/abc" }, d: { state: "supported", doi: "10.1234/def" } });
  check("M2 broken support beside a holding support cannot check",
    brokenHolding[2].state === "cannot check", brokenHolding[2].reason);
  const oneVerdictTwoClaims = propagateChain([
    { id: "c", kind: "claim", statement: "A claim.", source: { doi: "10.1234/abc" } },
    { id: "d", kind: "claim", statement: "Other.", source: { doi: "10.1234/def" } },
  ], { state: "supported" });
  check("M2 one untagged verdict cannot serve two claims",
    oneVerdictTwoClaims.every((s) => s.state === "cannot check"),
    states(oneVerdictTwoClaims));
  const brokenOnly = propagateChain([claimStep("10.1234/abc"), noteStep()],
    { state: "broken", doi: "10.1234/abc" });
  check("M2 sole broken support still breaks the line under it",
    states(brokenOnly) === "broken,broken" && brokenOnly[1].offset > 0,
    states(brokenOnly));
  const brokenPlusRemoved = propagateChain([
    claimStep("10.1234/abc"),
    { id: "n", kind: "note", statement: "A note.", restsOn: ["c", "gone"] },
  ], { state: "broken", doi: "10.1234/abc" });
  check("M2 broken support beside a removed support breaks without false copy",
    brokenPlusRemoved[1].state === "broken" && !/rests on nothing else/.test(brokenPlusRemoved[1].reason),
    brokenPlusRemoved[1].state + " :: " + brokenPlusRemoved[1].reason);
}

/* H3 store and M8 store. A fake browser storage stands in for
 * localStorage, the same way the hunter harness did. */
function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}
{
  const form = {
    statement: "My own claim.",
    justification: "My own reason.",
    doi: "10.1234/abc",
    title: "A paper title",
  };
  check("H3 store exports the claim form contract",
    typeof store.withClaimForm === "function" &&
    typeof store.clearClaimForm === "function" &&
    typeof store.cleanClaimForm === "function",
    Object.keys(store).sort().join(","));
  check("H3 empty store carries a null claim form",
    store.emptyDeriveStore().claimForm === null,
    JSON.stringify(store.emptyDeriveStore()));

  globalThis.localStorage = fakeStorage();
  const base = { doc: store.blankDerivation(1), ladder: {}, claimForm: null };
  const withForm = typeof store.withClaimForm === "function"
    ? store.withClaimForm(base, form) : base;
  check("H3 withClaimForm stores the four fields and keeps the document",
    withForm.claimForm && withForm.claimForm.statement === form.statement &&
    withForm.claimForm.justification === form.justification &&
    withForm.claimForm.doi === form.doi && withForm.claimForm.title === form.title &&
    withForm.doc === base.doc,
    JSON.stringify(withForm.claimForm));
  check("H3 saving the same form again returns the same store",
    typeof store.withClaimForm === "function" && store.withClaimForm(withForm, { ...form }) === withForm);
  const savedOk = store.saveDeriveStore(withForm);
  const loaded = store.loadDeriveStore();
  check("H3 claim form survives a save and load beside the document",
    loaded.claimForm && loaded.claimForm.statement === form.statement &&
    loaded.doc && loaded.doc.id === base.doc.id,
    JSON.stringify(loaded.claimForm));
  check("M8 saveDeriveStore returns true when the write lands",
    savedOk === true, String(savedOk));

  const blankForm = typeof store.withClaimForm === "function"
    ? store.withClaimForm(withForm, { statement: "", justification: "", doi: "", title: "" })
    : withForm;
  check("H3 a blank form the reader left is saved, not read as no form",
    blankForm.claimForm !== null && blankForm.claimForm.statement === "",
    JSON.stringify(blankForm.claimForm));
  const cleared = typeof store.clearClaimForm === "function"
    ? store.clearClaimForm(blankForm) : blankForm;
  check("H3 clearClaimForm returns the form to null and keeps the document",
    typeof store.clearClaimForm === "function" &&
    cleared.claimForm === null && cleared.doc === base.doc,
    JSON.stringify(cleared.claimForm));
  check("H3 clearing an already clear store returns the same store",
    typeof store.clearClaimForm === "function" && store.clearClaimForm(cleared) === cleared);

  /* Work reports on the document must not drop the claim form. */
  const afterWork = store.applyWork(withForm, {
    form: "algebra",
    steps: [{ id: "a", kind: "algebra line", statement: "x = 1", justification: "r" }],
    states: [{ state: "supported", reason: "holds", fault: "" }],
    scars: [], disputes: [],
  }, 5000);
  check("H3 applyWork keeps the claim form",
    afterWork.claimForm && afterWork.claimForm.statement === form.statement,
    JSON.stringify(afterWork.claimForm));

  /* Corrupt stored shapes clean on load, field by field, and the
   * rest of the store survives. */
  globalThis.localStorage = fakeStorage({
    [store.DERIVE_STORE_KEY]: JSON.stringify({
      doc: store.blankDerivation(2),
      ladder: {},
      claimForm: { statement: { bad: 1 }, justification: 7, doi: "10.1234/abc", title: null, extra: "drop me" },
    }),
  });
  const cleaned = store.loadDeriveStore();
  check("H3 corrupt claim form fields clean on load and extras drop",
    cleaned.claimForm && cleaned.claimForm.statement === "" &&
    cleaned.claimForm.justification === "" && cleaned.claimForm.doi === "10.1234/abc" &&
    cleaned.claimForm.title === "" && !("extra" in cleaned.claimForm) &&
    cleaned.doc !== null,
    JSON.stringify(cleaned.claimForm));
  globalThis.localStorage = fakeStorage({
    [store.DERIVE_STORE_KEY]: JSON.stringify({
      doc: store.blankDerivation(3), ladder: {}, claimForm: "not a form",
    }),
  });
  const formDropped = store.loadDeriveStore();
  check("H3 a claim form that is not an object loads as null, document survives",
    formDropped.claimForm === null && formDropped.doc !== null,
    JSON.stringify(formDropped.claimForm));
  globalThis.localStorage = fakeStorage({
    [store.DERIVE_STORE_KEY]: JSON.stringify({ doc: store.blankDerivation(4), ladder: {} }),
  });
  check("H3 an older stored shape with no claim form loads as null",
    store.loadDeriveStore().claimForm === null);
  globalThis.localStorage = fakeStorage({ [store.DERIVE_STORE_KEY]: "{not json" });
  const corruptAll = store.loadDeriveStore();
  check("H3 corrupt stored JSON loads as the empty store",
    corruptAll.doc === null && corruptAll.claimForm === null &&
    Object.keys(corruptAll.ladder).length === 0);

  /* Caps hold on the way in, the same caps the surface uses. */
  const long = typeof store.cleanClaimForm === "function"
    ? store.cleanClaimForm({
        statement: "s".repeat(5000), justification: "j".repeat(5000),
        doi: "d".repeat(500), title: "t".repeat(2000),
      })
    : null;
  check("H3 claim form caps hold",
    long && long.statement.length === 4000 && long.justification.length === 4000 &&
    long.doi.length === 300 && long.title.length === 1000,
    long ? [long.statement.length, long.justification.length, long.doi.length, long.title.length].join(",") : "no cleaner");
  check("H3 cleanClaimForm reads a non object as null",
    typeof store.cleanClaimForm === "function" &&
    store.cleanClaimForm(null) === null && store.cleanClaimForm("x") === null &&
    store.cleanClaimForm([1]) === null);
}

/* M8. Failure is plain, never thrown. */
{
  globalThis.localStorage = {
    getItem() { return null; },
    setItem() { throw new Error("quota"); },
  };
  let threw = false;
  let returned;
  try { returned = store.saveDeriveStore({ doc: store.blankDerivation(1), ladder: {}, claimForm: null }); }
  catch { threw = true; }
  check("M8 quota failure returns false and never throws",
    !threw && returned === false, "threw " + threw + ", returned " + String(returned));

  globalThis.localStorage = fakeStorage();
  const circular = { doc: null, ladder: {} };
  circular.self = circular;
  threw = false;
  try { returned = store.saveDeriveStore(circular); } catch { threw = true; }
  check("M8 a store that cannot be written as text returns false",
    !threw && returned === false, "threw " + threw + ", returned " + String(returned));

  delete globalThis.localStorage;
  threw = false;
  try { returned = store.saveDeriveStore({ doc: null, ladder: {} }); } catch { threw = true; }
  check("M8 missing browser storage returns false and never throws",
    !threw && returned === false, "threw " + threw + ", returned " + String(returned));
}

/* L2. Done clears on a statement change or a broken state. */
{
  const doneDoc = () => ({
    ...store.blankDerivation(1),
    done: true,
    steps: [{ id: "a", kind: "algebra line", statement: "x = 1", justification: "r" }],
  });
  const report = (steps, states) => ({
    form: "algebra", steps, states, scars: [], disputes: [],
  });
  const brokenEdit = store.applyWork({ doc: doneDoc(), ladder: {}, claimForm: null },
    report([{ id: "a", kind: "algebra line", statement: "x = 2", justification: "r" }],
      [{ state: "broken", reason: "bad", fault: "bad" }]), 2000);
  check("L2 done clears after an edit that breaks the working",
    brokenEdit.doc.done === false && brokenEdit.doc.steps[0].lastState === "broken",
    "done " + brokenEdit.doc.done);
  const supportedEdit = store.applyWork({ doc: doneDoc(), ladder: {}, claimForm: null },
    report([{ id: "a", kind: "algebra line", statement: "x = 2", justification: "r" }],
      [{ state: "supported", reason: "holds", fault: "" }]), 2000);
  check("L2 done clears after any statement change, even a holding one",
    supportedEdit.doc.done === false, "done " + supportedEdit.doc.done);
  const brokenNoEdit = store.applyWork({ doc: doneDoc(), ladder: {}, claimForm: null },
    report([{ id: "a", kind: "algebra line", statement: "x = 1", justification: "r" }],
      [{ state: "broken", reason: "bad", fault: "bad" }]), 2000);
  check("L2 done clears when a state reads broken with no edit",
    brokenNoEdit.doc.done === false, "done " + brokenNoEdit.doc.done);
  const added = store.applyWork({ doc: doneDoc(), ladder: {}, claimForm: null },
    report([
      { id: "a", kind: "algebra line", statement: "x = 1", justification: "r" },
      { id: "b", kind: "algebra line", statement: "x = 1", justification: "r" },
    ], [
      { state: "supported", reason: "holds", fault: "" },
      { state: "supported", reason: "holds", fault: "" },
    ]), 2000);
  check("L2 done clears when a step is added",
    added.doc.done === false, "done " + added.doc.done);
  const removedStep = store.applyWork({ doc: doneDoc(), ladder: {}, claimForm: null },
    report([], []), 2000);
  check("L2 done clears when a step is removed",
    removedStep.doc.done === false, "done " + removedStep.doc.done);
  const reasonOnly = store.applyWork({ doc: doneDoc(), ladder: {}, claimForm: null },
    report([{ id: "a", kind: "algebra line", statement: "x = 1", justification: "a fuller reason" }],
      [{ state: "supported", reason: "holds", fault: "" }]), 2000);
  check("L2 done stands through a reason only edit that holds",
    reasonOnly.doc.done === true, "done " + reasonOnly.doc.done);
  const cannotNoEdit = store.applyWork({ doc: doneDoc(), ladder: {}, claimForm: null },
    report([{ id: "a", kind: "algebra line", statement: "x = 1", justification: "r" }],
      [{ state: "cannot check", reason: "?", fault: "" }]), 2000);
  check("L2 done stands through a cannot check with no edit",
    cannotNoEdit.doc.done === true, "done " + cannotNoEdit.doc.done);
  /* A done document already carrying a broken last state, folded
   * with the identical report, still clears done and returns a
   * new store so the caller saves it. */
  const staleDone = {
    doc: {
      ...doneDoc(),
      steps: [{ id: "a", kind: "algebra line", statement: "x = 1", justification: "r", lastState: "broken", lastReason: "bad", lastFault: "bad" }],
    },
    ladder: {},
    claimForm: null,
  };
  const refolded = store.applyWork(staleDone,
    report([{ id: "a", kind: "algebra line", statement: "x = 1", justification: "r" }],
      [{ state: "broken", reason: "bad", fault: "bad" }]), 2000);
  check("L2 identical broken report on a done working clears done in a new store",
    refolded !== staleDone && refolded.doc.done === false,
    "same store " + (refolded === staleDone) + ", done " + refolded.doc.done);
}

console.log("\n" + pass + " passed, " + fail + " failed");
if (fail) process.exit(1);

/* Propagation first slice and derive store honesty, production
 * run 2026-11-29.
 *
 * Pins, against the real modules:
 *   The chain verdicts. A claim flatly contradicted by its citing
 *   sentences breaks the note resting on it and the step resting
 *   on the note, at descending offsets, each reason naming the
 *   chain in plain words. A split reception weakens the claim and
 *   cannot checks the chain. A line with a second support still
 *   holding cannot checks instead of breaking. A mend is a
 *   recheck that passes, and the chain closes with it.
 *   Claim wording does not move the verdict: the adapter reads
 *   counts, so several plain phrasings of the same claim break
 *   and mend identically.
 *   The store. Step kinds, sources, and edges survive a save.
 *   Scars and disputes ride the document. A state change earns a
 *   history entry with its reason and date; an unchanged state
 *   earns none. The starter flag clears on the first edit.
 *   Settings. The derive store joins the workspace document:
 *   planned, applied transactionally, and removed by the clear
 *   helper, in a fake storage, no DOM.
 */

import { readFileSync } from "node:fs";

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log("ok   " + name); }
  else { fail++; console.log("FAIL " + name); }
}

const { propagateChain, offsetAtDepth } = await import("../src/derive/propagate.mjs");
const store = await import("../src/derive/deriveStore.js");

/* The settings helpers are JSX adjacent, so they are exercised
   the way the export honesty suite exercises its machinery: the
   function sources are lifted out of settings.jsx and run in a
   bare VM with the two workspace helpers they call. */
import vm from "node:vm";
function liftSettings() {
  const src = readFileSync(new URL("../src/settings.jsx", import.meta.url), "utf8");
  const names = ["readWorkspaceDeriveState", "planWorkspaceDeriveState", "applyWorkspaceDeriveState", "clearWorkspaceDeriveState"];
  let code = "const WORKSPACE_DERIVE_KEY = \"cerebrum-derive-v1\";\n";
  code += "function workspaceIsPlainObject(v) { return !!v && typeof v === \"object\" && !Array.isArray(v); }\n";
  code += "let __storage = null;\nfunction workspaceReadJSON(key, fallback) { try { const raw = __storage.getItem(key); if (raw == null) return fallback; const v = JSON.parse(raw); return v == null ? fallback : v; } catch { return fallback; } }\n";
  for (const name of names) {
    const start = src.indexOf("export function " + name);
    if (start < 0) return null;
    const end = src.indexOf("\n}\n", start);
    if (end < 0) return null;
    code += src.slice(start, end + 3).replace("export function", "function") + "\n";
  }
  code += "module.exports = { readWorkspaceDeriveState, planWorkspaceDeriveState, applyWorkspaceDeriveState, clearWorkspaceDeriveState, setStorage(s) { __storage = s; } };\n";
  const sandbox = { module: { exports: {} }, localStorage: undefined };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.module.exports;
}
const settings = liftSettings();

/* A localStorage stand in, installed before any store call. */
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};

function chainSteps(claimText) {
  return [
    { id: "c1", kind: "claim", statement: claimText, restsOn: [] },
    { id: "n1", kind: "note", statement: "My note says the trials proved it.", restsOn: ["c1"] },
    { id: "w1", kind: "worked step", statement: "Plan built on the note.", restsOn: ["n1"] },
  ];
}
const CONTRADICTED = { state: "broken", domain: "claim" };
const SUPPORTED = { state: "supported", domain: "claim" };
const SPLIT = { state: "cannot check", reason: "The citing sentences are split." };

for (const wording of [
  "Sugar raises activity levels in children.",
  "Sweets send kids bouncing off the walls.",
  "Sugar makes children wild.",
  "Kids get hyper on sugar.",
]) {
  const out = propagateChain(chainSteps(wording), CONTRADICTED);
  check("contradicted claim breaks all three: " + wording,
    out[0].state === "broken" && out[1].state === "broken" && out[2].state === "broken");
  check("offsets descend 12, 9, 7: " + wording,
    out[0].offset === 12 && out[1].offset === 9 && out[2].offset === 7);
  const mended = propagateChain(chainSteps(wording), SUPPORTED);
  check("a passing recheck closes the whole chain: " + wording,
    mended.every((e) => e.state === "supported"));
}

{
  const out = propagateChain(chainSteps("Sugar raises activity levels in children."), SPLIT);
  check("split reception cannot checks the claim and the chain",
    out.every((e) => e.state === "cannot check"));
  check("split reasons name the doubt, not a break",
    /cannot be checked/.test(out[2].reason));
}
{
  /* The two support rule, spec 2.2 outcome 2: a note resting on a
     broken claim and on a second claim that still holds cannot be
     checked as written. It does not break, because doubt is not
     breakage, and it does not pass, because one of its supports
     is gone. */
  const steps = [
    { id: "c1", kind: "claim", statement: "Sugar raises activity levels in children.", restsOn: [] },
    { id: "c2", kind: "claim", statement: "Sleep loss raises next day activity in the ward study.", restsOn: [] },
    { id: "n1", kind: "note", statement: "A note resting on both claims.", restsOn: ["c1", "c2"] },
    { id: "w1", kind: "worked step", statement: "A step resting on the note.", restsOn: ["n1"] },
  ];
  const out = propagateChain(steps, { c1: CONTRADICTED, c2: SUPPORTED });
  check("one broken and one holding support cannot checks the note",
    out[2].state === "cannot check" && /another still holds/.test(out[2].reason));
  check("the step under a cannot check note cannot checks too",
    out[3].state === "cannot check");
  const held = propagateChain(chainSteps("Sugar raises activity levels in children."), SUPPORTED);
  check("supported claim holds the chain", held.every((e) => e.state === "supported"));
}
{
  const out = propagateChain(chainSteps("Sugar raises activity levels in children."), null);
  check("no verdict yet cannot checks everything",
    out.every((e) => e.state === "cannot check"));
  check("offset ladder floors at the smallest visible class",
    offsetAtDepth(0) === 12 && offsetAtDepth(9) === 3);
}

/* The store round trip. */
{
  mem.clear();
  let s = { doc: store.chainSeedDerivation(1000), ladder: {} };
  const work1 = {
    form: "chain",
    steps: s.doc.steps.map((x) => ({ ...x })),
    states: [
      { state: "broken", reason: "The citing sentences contradict this claim.", inheritedFrom: null },
      { state: "broken", reason: "Broken through the claim it rests on.", inheritedFrom: "chainclaim" },
      { state: "broken", reason: "Broken through the note it rests on.", inheritedFrom: "chainnote" },
    ],
    scars: [],
    disputes: [1],
  };
  s = store.applyWork(s, work1, 2000);
  check("claim and note kinds survive a save",
    s.doc.steps[0].kind === "claim" && s.doc.steps[1].kind === "note" && s.doc.steps[2].kind === "worked step");
  check("the claim source survives a save",
    s.doc.steps[0].source && s.doc.steps[0].source.doi === "10.1001/jama.1995.03530180054036");
  check("edges survive a save",
    JSON.stringify(s.doc.steps[1].restsOn) === JSON.stringify(["chainclaim"]));
  check("states and reasons persist per step",
    s.doc.steps[2].lastState === "broken" && /note/.test(s.doc.steps[2].lastReason));
  check("a state change earns a history entry with its date",
    s.doc.steps[0].history.length === 1 && s.doc.steps[0].history[0].at === 2000);
  check("disputes ride the document", JSON.stringify(s.doc.disputes) === JSON.stringify([1]));
  check("broken steps join the ladder", store.openBrokenSteps(s).length === 3);

  const work2 = {
    form: "chain",
    steps: s.doc.steps.map((x) => ({ ...x })),
    states: [
      { state: "supported", reason: "The citing sentences support this claim.", inheritedFrom: null },
      { state: "supported", reason: "Every line this rests on holds.", inheritedFrom: null },
      { state: "supported", reason: "Every line this rests on holds.", inheritedFrom: null },
    ],
    scars: [1, 2],
    disputes: [1],
  };
  const s2 = store.applyWork(s, work2, 3000);
  check("a mend closes the ladder records", store.openBrokenSteps(s2).length === 0);
  check("history keeps both directions",
    s2.doc.steps[0].history.length === 2 && s2.doc.steps[0].history[1].state === "supported");
  check("scars ride the document", JSON.stringify(s2.doc.scars) === JSON.stringify([1, 2]));
  const s3 = store.applyWork(s2, work2, 4000);
  check("an unchanged check earns no new history", s3 === s2 || s3.doc.steps[0].history.length === 2);

  const edited = {
    ...work2,
    steps: s2.doc.steps.map((x, i) => (i === 1 ? { ...x, statement: "My note, rewritten in my own words." } : { ...x })),
  };
  const s4 = store.applyWork(s2, edited, 5000);
  check("editing a starter line clears the starter flag", s4.doc.starter === false);
}

/* Panel wave store pins (2026-11-29): the fault sentence rides
   the broken step and its ladder record, so the desk and the
   bench can speak the break in the checker's own words, and a
   closed working stays closed through later work reports. */
{
  mem.clear();
  let s = { doc: store.blankDerivation(1000), ladder: {} };
  s.doc.steps = [
    { id: "a", kind: "algebra line", statement: "4x + 6 = 26", justification: "" },
    { id: "b", kind: "algebra line", statement: "4x = 26 + 6", justification: "" },
    { id: "c", kind: "algebra line", statement: "x = 8", justification: "" },
  ];
  const work = {
    form: "algebra",
    steps: s.doc.steps.map((x) => ({ ...x })),
    states: [
      { state: "supported", reason: "Starting line.", fault: "" },
      { state: "broken", reason: "At x equals 2, the line above holds.", fault: "The constant 6 crossed the equals sign and kept its sign." },
      { state: "cannot check", reason: "Step 2 in this working does not hold, so this line is unverified and has not been checked.", fault: "" },
    ],
    scars: [],
    disputes: [],
  };
  s = store.applyWork(s, work, 2000);
  check("the fault sentence rides the broken step",
    s.doc.steps[1].lastFault === "The constant 6 crossed the equals sign and kept its sign.");
  const recs = store.openBrokenSteps(s);
  check("the ladder record carries the fault",
    recs.length === 1 && recs[0].fault === "The constant 6 crossed the equals sign and kept its sign.");
  check("the ladder record comes due on the first rung",
    store.dueBrokenSteps(s, 2000 + 24 * 60 * 60 * 1000).length === 1);
  s.doc.done = true;
  const s2 = store.applyWork(s, work, 3000);
  check("a done working edited into a break no longer reads done", s2.doc.done === false);
  mem.clear();
}

/* Panel wave desk pins: the desk row speaks the break and reads
   its state in words, against the real desk data builder. */
{
  const deskData = await import("../src/desk/deskData.js");
  mem.clear();
  const doc = {
    id: "derive-x", form: "algebra", title: "A garden perimeter", starter: false, done: false,
    updatedAt: Date.now(),
    steps: [
      { id: "a", kind: "algebra line", statement: "4x + 6 = 26", lastState: "supported" },
      { id: "b", kind: "algebra line", statement: "4x = 26 + 6", lastState: "broken", lastFault: "The constant 6 crossed the equals sign and kept its sign." },
      { id: "c", kind: "algebra line", statement: "x = 8", lastState: "cannot check" },
    ],
    scars: [], disputes: [],
  };
  mem.set("cerebrum-derive-v1", JSON.stringify({ doc, ladder: {} }));
  const data = deskData.buildDeskData({ saved: [], history: [], collections: [] });
  const row = data.queue.find((q) => q.kind === "derivation");
  check("the desk row speaks the break, never the product of the broken line",
    !!row && row.material.startsWith("Broken at step 2.") &&
    row.material.includes("crossed the equals sign") && row.material !== "x = 8");
  check("the desk row state reads broken", !!row && row.state === "broken" && row.done === false);
  const doneDoc = { ...doc, done: true, steps: doc.steps.map((x) => ({ ...x, lastState: "supported" })) };
  mem.set("cerebrum-derive-v1", JSON.stringify({ doc: doneDoc, ladder: {} }));
  const data2 = deskData.buildDeskData({ saved: [], history: [], collections: [] });
  const row2 = data2.queue.find((q) => q.kind === "derivation");
  check("a closed working reads done on the desk", !!row2 && row2.state === "done" && row2.done === true);
  mem.clear();
}

/* Panel wave wiring pins, source level in the established style. */
{
  const deskSrc = readFileSync(new URL("../src/desk/TutorDesk.jsx", import.meta.url), "utf8");
  const appSrc = readFileSync(new URL("../src/CerebrumApp.jsx", import.meta.url), "utf8");
  const homeSrc = readFileSync(new URL("../src/derive/DeriveHome.jsx", import.meta.url), "utf8");
  const surfaceSrc = readFileSync(new URL("../src/derive/DerivationSurface.jsx", import.meta.url), "utf8");
  const benchSrc = readFileSync(new URL("../src/FieldNotesView.jsx", import.meta.url), "utf8");
  /* PIN UPDATED 2026-11-29 (checker words wave): the claim mode
     was renamed from the fragment "Claim against a paper" to the
     action "Check a claim", on the surface and the desk together.
     Intent intact: the desk offers New work with the two modes,
     in the surface's own words. */
  check("the desk offers New work with the two modes",
    deskSrc.includes("New work") && deskSrc.includes("onNewWork") &&
    deskSrc.includes("Algebra steps") && deskSrc.includes("Check a claim"));
  check("the shell wires New work into the derive view",
    appSrc.includes("handleDeskNewWork") && appSrc.includes("startRequest={deriveStartRequest}"));
  check("desk rows render their state word", deskSrc.includes("blState"));
  /* PIN UPDATED 2026-11-29 (checker words wave): the close
     control was renamed in plain words, steps for working.
     Intent intact: the checker can close the steps on the page. */
  check("the checker can close a working", homeSrc.includes("Mark these steps done"));
  check("steps can be removed and pasted lines land one per step",
    surfaceSrc.includes("Remove step") && surfaceSrc.includes("pasteSteps"));
  check("the surface marks lines under a break unverified",
    surfaceSrc.includes("Unverified") && surfaceSrc.includes("unverifiedAfterBreak"));
  /* PIN UPDATED 2026-11-29 (checker words wave): the counts
     line was rewritten in plain words, sentences from papers
     that cite this one, under an Evidence tag instead of Held.
     Intent intact: the claim surfaces state what is held for
     the paper, stance by stance. */
  check("claim surfaces state what the store holds",
    surfaceSrc.includes("EvidenceCounts") && surfaceSrc.includes("from papers that cite this one") &&
    surfaceSrc.includes("support this paper"));
  check("no Against label remains on the claim surfaces", !surfaceSrc.includes("Against:"));
  /* PIN UPDATED 2026-11-29 (checker words wave): the way back
     button was renamed in plain words, steps for working.
     Intent intact: the bench presents due broken steps with a
     way back into them. */
  check("the bench presents due broken steps with a way back",
    benchSrc.includes("BROKEN STEPS, BACK AROUND") && benchSrc.includes("dueBrokenSteps") &&
    benchSrc.includes("Open the steps"));
}

/* Settings: the derive store in the workspace document. */
check("settings module loads for the derive pins", !!settings);
if (settings) {
  const fake = {
    data: new Map(),
    getItem(k) { return this.data.has(k) ? this.data.get(k) : null; },
    setItem(k, v) { this.data.set(k, String(v)); },
    removeItem(k) { this.data.delete(k); },
  };
  const deriveDoc = { doc: { id: "d1", steps: [{ statement: "4x + 6 = 26" }], scars: [2] }, ladder: { k: { rung: 0 } } };
  const plan = settings.planWorkspaceDeriveState(deriveDoc);
  check("derive section plans from a stored shape", !!plan && plan.doc.steps.length === 1);
  check("a malformed derive section plans as absent", settings.planWorkspaceDeriveState({ doc: { steps: "no" } }) === null);
  const applied = settings.applyWorkspaceDeriveState(plan, fake);
  check("derive section applies to its one store",
    applied.ok && JSON.parse(fake.getItem("cerebrum-derive-v1")).doc.id === "d1");
  settings.setStorage(fake);
  const readBack = settings.readWorkspaceDeriveState();
  check("the derive reader returns the stored working in its shape",
    !!readBack && readBack.doc.id === "d1" && readBack.doc.scars[0] === 2);
  fake.setItem("cerebrum-desk-example-disputed", "1");
  settings.clearWorkspaceDeriveState(fake);
  check("the clear helper removes the derive store and the desk dispute record",
    fake.getItem("cerebrum-derive-v1") === null && fake.getItem("cerebrum-desk-example-disputed") === null);
}

/* Wave A audit fixes (usability audit, 2026-11-29). Source level
   pins in the style the export suite uses for component wiring:
   the checker has a door in the sidebar and the command palette,
   the Library offers Import papers to a user who has saved
   nothing yet, the Bench starts below the phone bar, the seeded
   problem states its question, and a claim check that has not
   come back says so instead of sitting silent. */
{
  const appSrc = readFileSync(new URL("../src/CerebrumApp.jsx", import.meta.url), "utf8");
  const benchSrc = readFileSync(new URL("../src/FieldNotesView.jsx", import.meta.url), "utf8");
  const surfaceSrc = readFileSync(new URL("../src/derive/DerivationSurface.jsx", import.meta.url), "utf8");
  /* PIN UPDATED 2026-11-29 (checker door wave): the row named the
     icon "scale", a case the Icon family never had, so the entry
     rendered an empty slot while every sibling carried a glyph.
     The row now names "stepcheck", the glyph drawn for it in
     designSystem.jsx. Intent intact: the sidebar carries a Step
     checker entry wired to the derive view, icon included. */
  check("the sidebar carries a Step checker entry wired to the derive view",
    appSrc.includes('["derive", "Step checker", "stepcheck"]'));
  check("the command palette carries a step checker command",
    appSrc.includes('"Open the step checker"'));
  check("the Library offers Import papers in its empty state actions",
    (appSrc.match(/Import papers<\/UIButton>/g) || []).length >= 2);
  check("the Bench shell starts below the phone bar at phone width",
    benchSrc.includes("useIsMobile()") && benchSrc.includes('"64px"'));
  check("the checker renders the problem statement in algebra mode",
    surfaceSrc.includes('mode === "algebra" && problem.prompt'));
  /* PIN UPDATED 2026-11-29 (checker words wave): the in flight
     line was rewritten in plain words. Intent intact: a claim
     check in flight and a failed one both say so. */
  check("a claim check in flight and a failed one both say so",
    surfaceSrc.includes("Reading what other papers say about this paper.") &&
    surfaceSrc.includes("The check did not come back, so nothing was decided about this claim."));
  check("the desk heading asks the opening question",
    readFileSync(new URL("../src/desk/deskData.js", import.meta.url), "utf8").includes("What are we figuring out?"));
}

/* Copy law over the new modules. */
const DASH = /[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/;
for (const f of ["../src/derive/propagate.mjs", "../src/derive/deriveStore.js"]) {
  const src = readFileSync(new URL(f, import.meta.url), "utf8");
  const strings = src.match(/"[^"\n]*"|'[^'\n]*'/g) || [];
  check("no dash characters in strings of " + f, strings.every((s) => !DASH.test(s)));
}

console.log("\n" + pass + " passed, " + fail + " failed");
if (fail) process.exit(1);

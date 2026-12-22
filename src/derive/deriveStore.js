/* Derivation store, Broken Line wave one integration.
 *
 * The guest local mirror for the derive working view, in the same
 * spirit as the Bench keys: one versioned localStorage document
 * holding the current working and the review ladder records for
 * its broken steps. Signed in project storage is a later wave; the
 * architecture keeps the local mirror readable either way.
 *
 * The ladder: a step the checker calls broken joins the ladder at
 * the first rung of the Bench cadence (1, 3, 7, 16, 35 days, from
 * fieldNotes.js) and comes due on the desk. A step that is checked
 * again and reads supported is mended: its record closes, and if
 * the same line breaks again it reopens at the first rung. Only a
 * supported verdict closes a record. A cannot check, an unchecked
 * line, or a report with no verdict at all leaves the record open
 * with its rung and due date untouched, so merely opening a
 * working, or a claim check that never came back, can never claim
 * a mend that did not happen. Records are keyed by the step's own
 * words, so a line the learner edits or removes in the report
 * being folded is a new line and the old record closes with it; a
 * record whose line was already gone before the report leaves
 * that record alone.
 *
 * Production run revision, 2026-11-29. Three things the first
 * version could not hold, now held:
 *   Step kinds survive a save. The first version rewrote every
 *   step's kind to algebra line on every write, which made claim
 *   and note steps unstorable and quietly capped the working at
 *   one kind of line.
 *   Every step keeps its last state, its last reason, and a short
 *   history of state changes with the dates of the checks that
 *   made them. The first version kept the checker's verdicts only
 *   in the surface's memory and threw them away on navigation, so
 *   a step that broke one week and mended the next left no record
 *   of either event.
 *   A working can be a chain: a claim step with the paper it came
 *   from, a note resting on the claim, and a worked step resting
 *   on the note (see propagate.mjs). Steps carry ids and restsOn
 *   edges inside the one working. Nothing here claims the graph
 *   exists anywhere else, or that a break arrived while the
 *   learner was away.
 */

import { plantedProblem } from "./deriveFixture.js";
import { ENTRY_REVIEW_STEPS_DAYS } from "../fieldNotes.js";

export const DERIVE_STORE_KEY = "cerebrum-derive-v1";
const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_CAP = 12;

function hashText(text) {
  let h = 5381;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return "s" + (h >>> 0).toString(36);
}

function stepId(step, index) {
  if (step && typeof step.id === "string" && step.id) return step.id;
  return "step" + (index + 1) + "x" + hashText(step ? step.statement : "");
}

/* One step in its stored shape. Kind, source, and edges survive;
   the check record (last state, last reason, what the state was
   inherited from, and the capped history) rides along. */
export function storedStep(step, index, prev) {
  const s = step && typeof step === "object" ? step : {};
  const out = {
    id: stepId(s, index),
    kind: typeof s.kind === "string" && s.kind ? s.kind : "algebra line",
    statement: typeof s.statement === "string" ? s.statement : "",
    justification: typeof s.justification === "string" ? s.justification : "",
  };
  if (s.source && typeof s.source === "object") {
    out.source = {
      doi: typeof s.source.doi === "string" ? s.source.doi : "",
      title: typeof s.source.title === "string" ? s.source.title : "",
    };
  }
  if (Array.isArray(s.restsOn) && s.restsOn.length) {
    out.restsOn = s.restsOn.filter((x) => typeof x === "string");
  }
  const p = prev && typeof prev === "object" ? prev : null;
  if (p) {
    if (typeof p.lastState === "string") out.lastState = p.lastState;
    if (typeof p.lastReason === "string") out.lastReason = p.lastReason;
    if (typeof p.lastFault === "string") out.lastFault = p.lastFault;
    if (typeof p.inheritedFrom === "string") out.inheritedFrom = p.inheritedFrom;
    if (Array.isArray(p.history)) out.history = p.history.slice(-HISTORY_CAP);
  }
  return out;
}

export function firstSeedDerivation(now = Date.now()) {
  const steps = plantedProblem.steps.map((s, i) => storedStep(s, i, null));
  return {
    id: "derive-first",
    form: "algebra",
    starter: true,
    seedStatements: steps.map((s) => s.statement),
    title: plantedProblem.title,
    prompt: plantedProblem.prompt,
    steps,
    scars: [],
    disputes: [],
    done: false,
    startedAt: now,
    updatedAt: now,
  };
}

export function blankDerivation(now = Date.now()) {
  return {
    id: "derive-" + now.toString(36),
    form: "algebra",
    title: "Untitled steps",
    prompt: "",
    steps: [
      storedStep({ kind: "algebra line", statement: "", justification: "" }, 0, null),
      storedStep({ kind: "algebra line", statement: "", justification: "" }, 1, null),
    ],
    scars: [],
    disputes: [],
    done: false,
    startedAt: now,
    updatedAt: now,
  };
}

/* The chain scaffold: one claim, one note resting on it, one
   worked step resting on the note, in the learner's own plain
   words. The claim is checked live against its paper's citing
   sentences whenever the working opens; the lines under it stand
   or break with that verdict (propagate.mjs). It is a starter,
   labelled as one until the learner edits its lines. */
export function chainSeedDerivation(now = Date.now()) {
  const claimId = "chainclaim";
  const noteId = "chainnote";
  const steps = [
    storedStep({
      id: claimId,
      kind: "claim",
      statement: "Sugar raises activity levels in children.",
      justification: "Written in my notes as the finding of the challenge trials.",
      source: { doi: "10.1001/jama.1995.03530180054036", title: "The effect of sugar on behavior or cognition in children" },
      restsOn: [],
    }, 0, null),
    storedStep({
      id: noteId,
      kind: "note",
      statement: "My note says the challenge trials proved sugar makes children more active.",
      justification: "",
      restsOn: [claimId],
    }, 1, null),
    storedStep({
      id: "chainstep",
      kind: "worked step",
      statement: "Classroom plan: expect the group given sugar to be rated more active after lunch.",
      justification: "",
      restsOn: [noteId],
    }, 2, null),
  ];
  return {
    id: "derive-chain-" + now.toString(36),
    form: "chain",
    starter: true,
    seedStatements: steps.map((s) => s.statement),
    title: "A claim and what rests on it",
    prompt: "",
    steps,
    scars: [],
    disputes: [],
    done: false,
    startedAt: now,
    updatedAt: now,
  };
}

export function emptyDeriveStore() {
  return { doc: null, ladder: {}, claimForm: null };
}

/* Load time shape guard (2026-12-14): checking only that steps is
   an array let a stored object title reach the surface as a React
   child, which crashed every checker open, and an object
   statement printed as garbage, with no cap on step count or
   length. Hostile shapes are cleaned here instead of refused,
   because this is the reader's own stored working: non object
   steps and ladder records drop, text fields keep only strings
   within the same caps the workspace import planner enforces
   (200 steps, 4000 characters a statement, 1000 a title), and
   everything else on a legitimate record rides through as
   stored. */
export const DERIVE_STEP_CAP = 200;
export const DERIVE_STATEMENT_CAP = 4000;
export const DERIVE_TITLE_CAP = 1000;

function deriveIsPlainObject(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
function deriveCappedString(v, cap) { return typeof v === "string" ? v.slice(0, cap) : ""; }

function cleanLoadedHistoryEntry(entry) {
  if (!deriveIsPlainObject(entry)) return null;
  const out = {
    state: deriveCappedString(entry.state, DERIVE_TITLE_CAP),
    reason: deriveCappedString(entry.reason, DERIVE_STATEMENT_CAP),
    at: typeof entry.at === "number" && Number.isFinite(entry.at) ? entry.at : null,
  };
  if (entry.recheck === true) out.recheck = true;
  return out;
}

function cleanLoadedStep(step) {
  if (!deriveIsPlainObject(step)) return null;
  const out = {
    ...step,
    statement: deriveCappedString(step.statement, DERIVE_STATEMENT_CAP),
    justification: deriveCappedString(step.justification, DERIVE_STATEMENT_CAP),
  };
  for (const k of ["id", "kind", "title", "lastState", "inheritedFrom"]) {
    if (out[k] != null) {
      if (typeof out[k] === "string") out[k] = out[k].slice(0, DERIVE_TITLE_CAP);
      else delete out[k];
    }
  }
  for (const k of ["lastReason", "lastFault"]) {
    if (out[k] != null) {
      if (typeof out[k] === "string") out[k] = out[k].slice(0, DERIVE_STATEMENT_CAP);
      else delete out[k];
    }
  }
  if (step.source != null) {
    if (deriveIsPlainObject(step.source)) {
      out.source = {
        doi: deriveCappedString(step.source.doi, DERIVE_STATEMENT_CAP),
        title: deriveCappedString(step.source.title, DERIVE_TITLE_CAP),
      };
    } else delete out.source;
  }
  if (step.restsOn != null) {
    if (Array.isArray(step.restsOn)) {
      out.restsOn = step.restsOn
        .filter((x) => typeof x === "string")
        .slice(0, DERIVE_STEP_CAP)
        .map((x) => x.slice(0, DERIVE_TITLE_CAP));
    } else delete out.restsOn;
  }
  if (step.history != null) {
    if (Array.isArray(step.history)) {
      out.history = step.history
        .map(cleanLoadedHistoryEntry)
        .filter(Boolean)
        .slice(-HISTORY_CAP);
    } else delete out.history;
  }
  return out;
}

/* Scars and disputes are step positions. Only whole numbers
   that point at a step the loaded working actually holds may
   stand, each once, in order. Anything else is corrupt record
   keeping and drops at load instead of marking a wrong line. */
function cleanLoadedPositions(value, stepCount) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  for (const i of value) {
    if (Number.isInteger(i) && i >= 0 && i < stepCount) seen.add(i);
  }
  return [...seen].sort((a, b) => a - b);
}

function cleanLoadedDoc(doc) {
  if (!deriveIsPlainObject(doc) || !Array.isArray(doc.steps)) return null;
  const steps = doc.steps.map(cleanLoadedStep).filter(Boolean).slice(0, DERIVE_STEP_CAP);
  const out = {
    ...doc,
    title: typeof doc.title === "string" && doc.title ? doc.title.slice(0, DERIVE_TITLE_CAP) : "Untitled steps",
    prompt: deriveCappedString(doc.prompt, DERIVE_STATEMENT_CAP),
    steps,
    scars: cleanLoadedPositions(doc.scars, steps.length),
    disputes: cleanLoadedPositions(doc.disputes, steps.length),
  };
  for (const k of ["id", "form"]) {
    if (out[k] != null && typeof out[k] !== "string") delete out[k];
  }
  if (doc.seedStatements != null) {
    if (Array.isArray(doc.seedStatements)) {
      out.seedStatements = doc.seedStatements
        .filter((x) => typeof x === "string")
        .slice(0, DERIVE_STEP_CAP)
        .map((x) => x.slice(0, DERIVE_STATEMENT_CAP));
    } else delete out.seedStatements;
  }
  return out;
}

function cleanLoadedLadder(ladder) {
  if (!deriveIsPlainObject(ladder)) return {};
  const out = {};
  for (const [key, rec] of Object.entries(ladder)) {
    if (!deriveIsPlainObject(rec)) continue;
    const clean = { ...rec };
    for (const k of ["statement", "fault"]) {
      if (clean[k] != null) clean[k] = deriveCappedString(clean[k], DERIVE_STATEMENT_CAP);
    }
    if (clean.title != null) clean.title = deriveCappedString(clean.title, DERIVE_TITLE_CAP);
    for (const k of ["brokenAt", "dueAt", "mendedAt"]) {
      if (clean[k] != null && !(typeof clean[k] === "number" && Number.isFinite(clean[k]))) clean[k] = null;
    }
    /* The rung indexes the review cadence. A corrupt rung
       outside it made the next due date NaN, so the record
       never came due. Clamp it back onto the ladder. */
    clean.rung = typeof clean.rung === "number" && Number.isFinite(clean.rung)
      ? Math.min(ENTRY_REVIEW_STEPS_DAYS.length - 1, Math.max(0, Math.floor(clean.rung)))
      : 0;
    out[key] = clean;
  }
  return out;
}

/* Claim mode form, kept beside the document (evening wave
 * Dec 19, lane B, item H3). The contract for the surface:
 * store.claimForm is null when no claim form has been saved or
 * the saved form was cleared, and only then may the surface
 * seed the worked example. A saved form is exactly four text
 * fields, statement, justification, doi, and title, the same
 * fields the claim form already holds. A form with every field
 * blank is still a saved form, because the reader left it that
 * way, and it must not read as no form. withClaimForm and
 * clearClaimForm fold a form into a store and return the same
 * store object when nothing changed, so callers can skip the
 * write and the render. cleanClaimForm is the one cleaner:
 * a plain object keeps its four fields as capped text and
 * drops everything else, and anything that is not a plain
 * object reads null. The caps match the surface: 4000
 * characters a statement or a reason, 300 a DOI, 1000 a title.
 * Saving the form is withClaimForm plus saveDeriveStore, the
 * same two steps every other store change takes, and the
 * surface calls it on the reader's edits, never for an example
 * it seeded itself. */
export const DERIVE_CLAIM_DOI_CAP = 300;

export function cleanClaimForm(form) {
  if (!deriveIsPlainObject(form)) return null;
  return {
    statement: deriveCappedString(form.statement, DERIVE_STATEMENT_CAP),
    justification: deriveCappedString(form.justification, DERIVE_STATEMENT_CAP),
    doi: deriveCappedString(form.doi, DERIVE_CLAIM_DOI_CAP),
    title: deriveCappedString(form.title, DERIVE_TITLE_CAP),
  };
}

function claimFormsEqual(a, b) {
  if (a === null || b === null) return a === b;
  return a.statement === b.statement &&
    a.justification === b.justification &&
    a.doi === b.doi && a.title === b.title;
}

export function withClaimForm(store, form) {
  const base = deriveIsPlainObject(store) ? store : emptyDeriveStore();
  const next = cleanClaimForm(form);
  const current = cleanClaimForm(base.claimForm);
  if (claimFormsEqual(current, next) &&
      JSON.stringify(base.claimForm) === JSON.stringify(next)) return base;
  return { ...base, claimForm: next };
}

/* Two shapes, one name, reconciled at merge. With a store
 * argument this folds and returns the next store, the shape the
 * store pins hold. With no argument it clears the kept form in
 * this browser and returns the save result, the shape the
 * surface calls on example load and start over. */
export function clearClaimForm(store) {
  if (store === undefined) {
    const loaded = loadDeriveStore();
    if (loaded.claimForm === null) return true;
    return saveDeriveStore({ ...loaded, claimForm: null });
  }
  const base = deriveIsPlainObject(store) ? store : emptyDeriveStore();
  if (base.claimForm === null) return base;
  return { ...base, claimForm: null };
}

/* The kept claim form, read and written beside the document
 * (hunter item H3). Saving folds the form into the stored
 * store so the working and ladder beside it stay untouched,
 * and returns the save result so a refused write can be named. */
export function loadClaimForm() {
  return loadDeriveStore().claimForm;
}

export function saveClaimForm(form) {
  const loaded = loadDeriveStore();
  const next = withClaimForm(loaded, form);
  if (next === loaded) return true;
  return saveDeriveStore(next);
}

export function loadDeriveStore() {
  try {
    const raw = localStorage.getItem(DERIVE_STORE_KEY);
    if (!raw) return emptyDeriveStore();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptyDeriveStore();
    return {
      doc: cleanLoadedDoc(parsed.doc),
      ladder: cleanLoadedLadder(parsed.ladder),
      claimForm: cleanClaimForm(parsed.claimForm),
    };
  } catch {
    return emptyDeriveStore();
  }
}

/* Returns true when the write landed and false when this
 * browser would not keep the working, whether the storage is
 * full, private mode refuses it, storage is missing, or the
 * store cannot be written as text. It never throws, and the
 * caller can tell the reader plainly when it reads false. */
export function saveDeriveStore(store) {
  try {
    localStorage.setItem(DERIVE_STORE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

/* Fold one work report from the surface into the store: the steps
 * as written (kinds, sources, and edges intact), the scar record,
 * the disputes standing on the working, the ladder movements the
 * latest check earns, and the per step check record. The report's
 * states array, when present, is the final per step state after
 * any propagation; without it the report's raw results are used.
 * A state that changed since the last stored check earns a
 * history entry carrying the reason and the date of this check.
 * Returns the same store object when nothing changed, so callers
 * can skip the write. */
export function applyWork(store, work, now = Date.now()) {
  if (!store || !store.doc || !work || !Array.isArray(work.steps)) return store;
  const prevSteps = Array.isArray(store.doc.steps) ? store.doc.steps : [];
  const states = Array.isArray(work.states) ? work.states : null;
  const results = Array.isArray(work.results) ? work.results : [];
  const stateAt = (i) => {
    const st = states ? states[i] : null;
    if (st && typeof st.state === "string") {
      return { state: st.state, reason: String(st.reason || ""), fault: String(st.fault || ""), inheritedFrom: st.inheritedFrom || null };
    }
    const r = results[i];
    if (r && typeof r.state === "string") return { state: r.state, reason: String(r.reason || ""), fault: "", inheritedFrom: null };
    return null;
  };
  /* A step keeps its check history by identity, never by
     position. Match the stored step by id first, then by its
     exact statement, each stored step claimed once. A line
     pasted or typed over another line is a new line with a
     fresh history, and a moved line carries its own record
     with it instead of inheriting the record of the line that
     used to sit in its place. */
  const claimedPrev = new Set();
  const matchedPrev = work.steps.map((s) => {
    const step = s && typeof s === "object" ? s : {};
    let idx = -1;
    if (typeof step.id === "string" && step.id) {
      idx = prevSteps.findIndex((p, j) => !claimedPrev.has(j) && p && p.id === step.id);
    }
    if (idx < 0 && typeof step.statement === "string") {
      idx = prevSteps.findIndex(
        (p, j) => !claimedPrev.has(j) && p && p.statement === step.statement
      );
    }
    if (idx < 0) return null;
    claimedPrev.add(idx);
    return prevSteps[idx];
  });
  const doc = {
    ...store.doc,
    form: typeof work.form === "string" ? work.form : store.doc.form,
    steps: work.steps.map((s, i) => {
      const kept = storedStep(s, i, matchedPrev[i]);
      const cur = stateAt(i);
      if (cur) {
        kept.lastState = cur.state;
        kept.lastReason = cur.reason;
        if (cur.fault) kept.lastFault = cur.fault;
        else delete kept.lastFault;
        if (cur.inheritedFrom) kept.inheritedFrom = cur.inheritedFrom;
        else delete kept.inheritedFrom;
        const prev = matchedPrev[i];
        if (!prev || prev.lastState !== cur.state) {
          const history = Array.isArray(kept.history) ? [...kept.history] : [];
          history.push({ state: cur.state, reason: cur.reason, at: now });
          kept.history = history.slice(-HISTORY_CAP);
        }
      }
      return kept;
    }),
    scars: Array.isArray(work.scars) ? [...work.scars] : store.doc.scars,
    disputes: Array.isArray(work.disputes) ? [...work.disputes] : (store.doc.disputes || []),
    updatedAt: now,
  };
  /* A starter stops being a starter the moment the learner edits
     one of its lines; until then surfaces label it as a starter. */
  if (doc.starter && Array.isArray(doc.seedStatements)) {
    const edited = doc.steps.some((s, i) => s.statement !== doc.seedStatements[i]);
    if (edited) doc.starter = false;
  }
  /* Done is a claim about the words as they stood. A report
     that changes any statement, adds or removes a step, or
     reads broken anywhere clears it, so a done working edited
     into a break no longer reads done on the desk while the
     checker shows the break. A reason only edit that holds
     leaves it standing. */
  const statementsChanged =
    doc.steps.length !== prevSteps.length ||
    doc.steps.some((s, i) =>
      s.statement !== (prevSteps[i] && typeof prevSteps[i].statement === "string"
        ? prevSteps[i].statement : ""));
  const anyBroken = doc.steps.some((s, i) => {
    const cur = stateAt(i);
    return Boolean(cur && cur.state === "broken");
  });
  if (doc.done && (statementsChanged || anyBroken)) doc.done = false;
  const ladder = { ...(store.ladder || {}) };
  let ladderChanged = false;
  const liveKeys = new Set();
  /* Ladder honesty (evening wave Dec 15, hunter item 1): a record
     closes only on a supported verdict for its own line. Cannot
     check, unchecked, a missing state, and a failed claim fetch
     all leave the record open exactly as it stood, rung and due
     date included. The one other close is a line the learner
     edited or removed in this very report, known because its key
     stood in the stored steps and no longer stands in the new
     ones. A record whose line was already absent before this
     report is a missing verdict, not a mend, and stays open. */
  const prevKeys = new Set(prevSteps.map((s) => hashText(s && s.statement)));
  /* Two identical lines share one record key, so a supported copy
     must not mend the record while a twin still stands broken,
     cannot check, or without a verdict in the same report,
     whichever order they sit in. Every live copy must read
     supported before the shared record closes. */
  const unmendedKeys = new Set();
  doc.steps.forEach((step, i) => {
    const cur = stateAt(i);
    if (!cur || cur.state !== "supported") unmendedKeys.add(hashText(step.statement));
  });
  doc.steps.forEach((step, i) => {
    const key = hashText(step.statement);
    liveKeys.add(key);
    const cur = stateAt(i);
    const rec = ladder[key];
    if (cur && cur.state === "broken") {
      const freshFault = cur.fault || cur.reason || "";
      if (!rec || rec.mendedAt) {
        ladder[key] = {
          key,
          statement: step.statement,
          title: doc.title,
          fault: freshFault,
          rung: 0,
          brokenAt: now,
          dueAt: now + ENTRY_REVIEW_STEPS_DAYS[0] * DAY_MS,
          mendedAt: null,
        };
        ladderChanged = true;
      } else if ((freshFault && freshFault !== rec.fault) || doc.title !== rec.title) {
        /* Still broken, but the fault may have moved. Refresh
           what the record says without touching its rung, its
           due date, or the day it first broke. */
        ladder[key] = {
          ...rec,
          title: doc.title,
          fault: freshFault || rec.fault || "",
        };
        ladderChanged = true;
      }
    } else if (cur && cur.state === "supported" && !unmendedKeys.has(key) && rec && !rec.mendedAt) {
      ladder[key] = { ...rec, mendedAt: now, dueAt: null };
      ladderChanged = true;
    }
  });
  for (const key of Object.keys(ladder)) {
    if (!liveKeys.has(key) && prevKeys.has(key) && ladder[key] && !ladder[key].mendedAt) {
      ladder[key] = { ...ladder[key], mendedAt: now, dueAt: null };
      ladderChanged = true;
    }
  }
  const stepsChanged = JSON.stringify(doc.steps) !== JSON.stringify(prevSteps);
  const scarsChanged = JSON.stringify(doc.scars) !== JSON.stringify(store.doc.scars || []);
  const disputesChanged = JSON.stringify(doc.disputes) !== JSON.stringify(store.doc.disputes || []);
  const formChanged = doc.form !== store.doc.form;
  const starterChanged = doc.starter !== store.doc.starter;
  const doneChanged = doc.done !== store.doc.done;
  if (!stepsChanged && !scarsChanged && !ladderChanged && !disputesChanged && !formChanged && !starterChanged && !doneChanged) return store;
  return { ...store, doc, ladder, claimForm: cleanClaimForm(store.claimForm) };
}

export function dueBrokenSteps(store, now = Date.now()) {
  if (!store || !store.ladder) return [];
  return Object.values(store.ladder)
    .filter((r) => r && !r.mendedAt && r.dueAt && r.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
}

export function openBrokenSteps(store) {
  if (!store || !store.ladder) return [];
  return Object.values(store.ladder).filter((r) => r && !r.mendedAt);
}

/* The Bench recheck (bench loop wave, 2026-11-29).
 *
 * The panel wave taught the Bench to present due broken steps,
 * but the review itself could only happen in the checker: the
 * ladder record never moved unless the learner opened the
 * working and the surface folded a fresh check there. This
 * module closes the loop on the Bench itself. A recheck here
 * runs the real checker over the stored working, exactly as the
 * surface runs it, folds the result through the same applyWork
 * the surface reports through, and then moves the one ladder
 * record the review was about:
 *
 *   Still broken: the rung advances one step along the Bench
 *   cadence, the next due date is set from the day of the
 *   review, and the record fault is replaced by the fresh fault
 *   the checker just named. The step history gains an entry for
 *   the recheck and its result.
 *   No longer broken: the record closes as mended, through
 *   applyWork, exactly the way a checker mend closes it, and
 *   the working keeps the scar the mend earns.
 *   Merely opening the working moves nothing. Only this
 *   explicit recheck touches the ladder.
 *
 * One source of truth: this module writes nothing the surface
 * does not also write. It builds the same work report the
 * surface builds (same checker, same display states, same scar
 * rule) and lets the store fold it, so the Bench, the checker,
 * the Desk, and the ladder all read the same records after.
 *
 * Claim workings are checked against their papers on the
 * server, so the caller fetches the claim verdicts first, the
 * same way the chain surface does, and hands them in. If any
 * claim verdict is missing, the recheck records nothing: a
 * check that did not come back must never mend or advance
 * anything.
 *
 * No string in this module contains a dash character.
 */

import { createStep, checkSequence } from "../../functions/lib/stepcheck.mjs";
import { faultSentence, nextScars, unverifiedAfterBreak } from "./brokenLine.mjs";
import { propagateChain } from "./propagate.mjs";
import { applyWork } from "./deriveStore.js";
import { ENTRY_REVIEW_STEPS_DAYS } from "../fieldNotes.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const HISTORY_CAP = 12;
const CLAIM_FAULT = "The citing papers go against this paper. That count does not compare the words of your claim with the paper.";

/* The indices the stored document last recorded as broken. The
 * surface earns scars by comparing its previous broken set with
 * the latest results; the stored last states are that previous
 * set, persisted. */
function storedBrokenIndices(doc) {
  const out = [];
  (Array.isArray(doc && doc.steps) ? doc.steps : []).forEach((s, i) => {
    if (s && s.lastState === "broken") out.push(i);
  });
  return out;
}

/* Run the real checker over the stored working and shape the
 * result as the work report the surface would send for the same
 * working on the same day. Algebra workings are checked locally
 * by the pure checker, word for word the surface path. Chain
 * workings take the claim verdicts the caller fetched and run
 * the same propagation the chain surface renders from. */
export function runWorkingCheck(doc, claimResults = null) {
  const steps = Array.isArray(doc && doc.steps) ? doc.steps : [];
  const prevBroken = storedBrokenIndices(doc);
  if (doc && doc.form === "chain") {
    const states = propagateChain(steps, claimResults);
    return {
      form: "chain",
      steps,
      results: null,
      states: states.map((st, i) => ({
        state: st.state,
        reason: st.reason,
        fault: st.state === "broken" && steps[i] && steps[i].kind === "claim" ? CLAIM_FAULT : "",
        inheritedFrom: st.inheritedFrom,
      })),
      scars: nextScars(doc.scars, prevBroken, states.map((st) => ({ state: st.state }))),
    };
  }
  const inputs = steps.map((s, i) =>
    createStep({ kind: "algebra line", statement: s.statement, justification: s.justification, position: i + 1 })
  );
  const results = checkSequence(inputs).results;
  const display = unverifiedAfterBreak(results);
  return {
    form: "algebra",
    steps,
    results,
    states: results.map((r, i) => ({
      state: display[i].state,
      reason: display[i].reason || "",
      fault: r.state === "broken" ? faultSentence(r) : "",
    })),
    scars: nextScars(doc.scars, prevBroken, results),
  };
}

/* True when every claim step in the working has a verdict to
 * check against. A single verdict object serves a one claim
 * working; a map serves each claim by step id, the same shapes
 * propagateChain accepts. */
function claimsCovered(doc, claimResults) {
  if (!claimResults) return false;
  const claims = (Array.isArray(doc && doc.steps) ? doc.steps : []).filter((s) => s && s.kind === "claim");
  if (!claims.length) return true;
  if (typeof claimResults.state === "string") return claims.length === 1;
  return claims.every((s) => claimResults[s.id] && typeof claimResults[s.id].state === "string");
}

/* Recheck one due broken step from the Bench.
 *
 * store: the derive store as loaded. key: the ladder record key
 * of the step being reviewed. claimResults: the claim verdicts
 * for a chain working, or null for an algebra working. now: the
 * time of the review.
 *
 * Returns { store, outcome }. The store is the same object when
 * nothing may move (no open record, the step is not in the
 * stored working, or a claim check did not come back). Outcome
 * is null in those cases except the missing verdict case, which
 * reports kind "unavailable" so the Bench can say plainly that
 * the check did not come back and nothing was recorded. */
export function benchRecheck(store, key, claimResults = null, now = Date.now()) {
  if (!store || !store.doc || !store.ladder) return { store, outcome: null };
  const rec = store.ladder[key];
  if (!rec || rec.mendedAt) return { store, outcome: null };
  const steps = Array.isArray(store.doc.steps) ? store.doc.steps : [];
  const idx = steps.findIndex((s) => s && s.statement === rec.statement);
  if (idx < 0) return { store, outcome: null };
  if (store.doc.form === "chain" && !claimsCovered(store.doc, claimResults)) {
    return { store, outcome: { kind: "unavailable", key } };
  }

  const report = runWorkingCheck(store.doc, claimResults);
  const fresh = report.states[idx] || { state: "cannot check", reason: "", fault: "" };
  const freshFault = fresh.fault || fresh.reason || "";

  let next = applyWork(store, report, now);
  const outcome = {
    key,
    kind: fresh.state === "broken" ? "still broken" : fresh.state === "supported" ? "mended" : "cannot check",
    state: fresh.state,
    reason: fresh.reason || "",
    fault: freshFault,
    rung: rec.rung,
    dueAt: rec.dueAt,
  };

  if (fresh.state === "broken") {
    /* The review happened and the fault is reconfirmed. Advance
     * the rung, set the next due date from today, and let the
     * fresh fault replace whatever the record carried. */
    const rung = Math.min((rec.rung || 0) + 1, ENTRY_REVIEW_STEPS_DAYS.length - 1);
    const dueAt = now + ENTRY_REVIEW_STEPS_DAYS[rung] * DAY_MS;
    const base = next && next.doc ? next : store;
    const docSteps = base.doc.steps.map((s, i) => {
      if (i !== idx) return s;
      const history = Array.isArray(s.history) ? [...s.history] : [];
      const last = history[history.length - 1];
      if (!(last && last.at === now)) {
        history.push({ state: fresh.state, reason: fresh.reason || "", at: now, recheck: true });
      }
      return { ...s, history: history.slice(-HISTORY_CAP) };
    });
    next = {
      doc: { ...base.doc, steps: docSteps },
      ladder: {
        ...base.ladder,
        [key]: {
          ...(base.ladder[key] || rec),
          fault: freshFault,
          rung,
          dueAt,
          mendedAt: null,
          lastReviewedAt: now,
          reviews: ((base.ladder[key] || rec).reviews || 0) + 1,
        },
      },
    };
    outcome.rung = rung;
    outcome.dueAt = dueAt;
  } else if (next === store) {
    /* The fold changed nothing the store can see, which cannot
     * happen for a step whose recorded state was broken, but the
     * outcome still reports what the checker said. */
    outcome.rung = rec.rung;
    outcome.dueAt = rec.dueAt;
  } else {
    /* Mended or no longer checkable as written: applyWork has
     * closed the record the way a checker mend closes it. Say
     * where the record stands now. */
    const closed = next.ladder && next.ladder[key];
    outcome.rung = closed ? closed.rung : rec.rung;
    outcome.dueAt = closed ? closed.dueAt : null;
  }
  /* The fold moves more than the clicked record (huge audit Dec 07,
   * wave 3): applyWork closes every ladder record whose step no
   * longer stands broken, and opens a record for any step that
   * newly breaks, so one recheck can silently close other due
   * records. The outcome names every other record the fold moved,
   * so the Bench can list them instead of leaving the reader to
   * find the quiet closures. The clicked record is the outcome
   * itself and is never listed here. */
  outcome.moved = movedLadderRecords(store.ladder, next.ladder, key);
  return { store: next, outcome };
}

/* Every ladder record the fold moved, other than the clicked one.
 * A record the fold closed reads mended; a record the fold opened
 * for a newly broken step reads broken. Rung and due date moves on
 * other records do not happen in the fold, so they are not listed. */
function movedLadderRecords(before, after, clickedKey) {
  const out = [];
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const k of keys) {
    if (k === clickedKey) continue;
    const oldRec = (before || {})[k];
    const newRec = (after || {})[k];
    if (!newRec) continue;
    if (newRec.mendedAt && !(oldRec && oldRec.mendedAt)) {
      out.push({ key: k, statement: newRec.statement || "", title: newRec.title || "", kind: "mended" });
    } else if (!newRec.mendedAt && !oldRec) {
      out.push({ key: k, statement: newRec.statement || "", title: newRec.title || "", kind: "broken" });
    }
  }
  return out;
}

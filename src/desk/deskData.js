/* Desk data, Broken Line wave one integration.
 *
 * The desk component reads one shape (deskFixture.js); this module
 * fills that shape from what the app actually holds: the Bench
 * facts over the reader's saved papers, history, and review state,
 * the derivation in the derive store, and the reader's collections
 * as project lines. Nothing here invents work: a reader with
 * nothing held gets the designed empty state, and every row on a
 * filled desk names a real thing they hold.
 */

import { benchFacts, BENCH_LAST_VISIT_KEY } from "../bench.js";
import { fieldNoteEntries } from "../fieldNotes.js";
import { deskEmpty } from "./deskFixture.js";
import { loadDeriveStore, dueBrokenSteps, openBrokenSteps } from "../derive/deriveStore.js";

const FN_READ_KEY = "cerebrum-fieldnotes-read";
const FN_REVIEW_KEY = "cerebrum-fieldnotes-reviews";

function loadJSON(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}

function loadStamp(key) {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

function startOfToday(now) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function firstSentence(text) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  const cut = s.search(/[.!?]\s/);
  return cut > 40 ? s.slice(0, cut + 1) : s.slice(0, 180);
}

export function buildDeskData({ saved = [], history = [], collections = [], away = [] } = {}) {
  const now = Date.now();
  const todayStart = startOfToday(now);
  const facts = benchFacts({
    saved,
    history,
    readIds: loadJSON(FN_READ_KEY, []),
    reviewState: loadJSON(FN_REVIEW_KEY, {}),
    entries: fieldNoteEntries(),
    lastVisitMs: loadStamp(BENCH_LAST_VISIT_KEY),
    nowMs: now,
  });

  const queue = [];

  if (facts.dueCount > 0) {
    const dueEntry = facts.onBenchWhy === "review" ? facts.onBench : null;
    queue.push({
      id: "review-bench",
      kind: "review",
      title: dueEntry ? dueEntry.title : "Reviews",
      material: facts.dueCount === 1
        ? "One review came back around."
        : facts.dueCount + " reviews came back around.",
      done: false,
      state: "open",
    });
  }

  const store = loadDeriveStore();
  if (store.doc) {
    const doc = store.doc;
    const written = [...doc.steps].reverse().find((s) => s && String(s.statement || "").trim());
    const isCurrent = openBrokenSteps(store).length > 0 || dueBrokenSteps(store, now).length > 0;
    /* The row's line is the most useful true thing about the
       working, in this order: the break, spoken first whenever
       any line in the working stands broken (panel wave,
       2026-11-29: a working that broke mid way used to carry its
       final line here as if it were a result, and the product of
       a broken line is not a result), then the starter label
       while the working is still the starter, and otherwise the
       learner's own last line. The break speaks with its step
       number and the fault sentence the checker named, or the
       inherited reason for a line broken through its support. */
    const steps = Array.isArray(doc.steps) ? doc.steps : [];
    const brokenIdx = steps.findIndex((s) => s && s.lastState === "broken");
    const brokenStep = brokenIdx >= 0 ? steps[brokenIdx] : null;
    let material;
    if (brokenStep) {
      const fault = brokenStep.lastFault || brokenStep.lastReason || "";
      material = "Broken at step " + (brokenIdx + 1) + "." + (fault ? " " + fault : "");
    } else if (doc.starter) material = "The example steps. Edit any step and they become yours.";
    else material = written ? written.statement : "No steps written yet.";
    /* The row's state in one word, as the work actually stands:
       broken while any line stands broken, done when the learner
       closed the working, checked when every written line has
       been checked and holds, and open otherwise. */
    const writtenSteps = steps.filter((s) => s && String(s.statement || "").trim());
    const allChecked = writtenSteps.length > 0 &&
      writtenSteps.every((s) => s.lastState === "supported");
    const rowState = brokenStep
      ? "broken"
      : doc.done
        ? "done"
        : allChecked
          ? "checked"
          : "open";
    queue.push({
      id: "derivation",
      kind: "derivation",
      title: doc.title,
      material,
      done: rowState === "done",
      state: rowState,
      current: isCurrent && !doc.done,
      carried: !isCurrent && !doc.done && doc.updatedAt < todayStart,
      /* The shipped example keeps its marker even when the row's
         line is the break (huge audit Dec 07, wave 3): the break
         used to replace the starter label, so the fixture read as
         the reader's own open work. */
      example: !!doc.starter,
    });
  }

  const savedRows = (Array.isArray(saved) ? saved : [])
    .filter((s) => s && String(s.title || "").trim())
    .sort((a, b) => (Number(b.savedAt || b.createdAt) || 0) - (Number(a.savedAt || a.createdAt) || 0));
  if (savedRows.length) {
    const top = savedRows[0];
    const meta = [top.journal, top.year].filter(Boolean).join(", ");
    const savedMs = Number(top.savedAt || top.createdAt) || 0;
    queue.push({
      id: "reading-top",
      kind: "reading",
      title: top.title,
      material: firstSentence(top.abstract || top.summary) || meta || "Saved to your library.",
      done: false,
      state: "open",
      carried: savedMs > 0 && savedMs < todayStart,
      ref: top,
    });
  }

  if (facts.repeatTitle) {
    queue.push({
      id: "exam-repeat",
      kind: "exam",
      title: facts.repeatTitle,
      material: "Asked " + facts.repeatCount + " times now. Try it cold.",
      done: false,
      state: "open",
    });
  }

  const projects = (Array.isArray(collections) ? collections : [])
    .filter((c) => c && String(c.name || c.title || "").trim())
    // 2026-12-07 (Wave 2, L1): the row has a styled count slot
    // (.blProjectOpen) that no data ever fed, so Desk project rows
    // showed bare names. The count is the papers in the collection.
    .map((c) => {
      const id = String(c.id || c.name || c.title);
      const count = (Array.isArray(saved) ? saved : []).filter((s) => s && String(s.collectionId) === id).length;
      return { id, name: c.name || c.title, unfinished: count === 1 ? "1 paper" : `${count} papers` };
    });

  /* Away news (propagation slice one, 2026-11-29): lines built by
     * awayChanges.js from the recorded evidence events, naming what
     * changed while the user was away and the work it touches. They
     * ride both desk shapes, filled and empty, because a user whose
     * queue is empty can still hold a working or a saved paper the
     * evidence moved under. Absent or empty, the desk is unchanged. */
  const awayLines = Array.isArray(away) ? away.filter((l) => l && l.title && l.material) : [];

  if (!queue.length && !projects.length) {
    return { queue: [], projects: [], intake: deskEmpty.intake, away: awayLines };
  }
  return {
    away: awayLines,
    heading: "What are we figuring out?",
    purpose: "Ask anything. Get a real answer, with the papers under it.",
    ask: {
      inputPlaceholder: "Why do axolotls regrow their hearts?",
      inputLabel: "Question, or the step you are stuck on",
      receivedNote: "Received. It joins today's desk.",
    },
    queue,
    projects,
  };
}

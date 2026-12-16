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
  const s = (typeof text === "string" ? text : "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  const cut = s.search(/[.!?]\s/);
  return cut > 40 ? s.slice(0, cut + 1) : s.slice(0, 180);
}

/* This module is the boundary between stored rows and React
   (evening wave Dec 15, hunter item 21): a saved title, a
   collection name, or an away line that storage or sync left as
   an object used to ride straight into a row, where React throws
   on an object child and prints object text for the rest. Only
   real strings reach a row now. A row with no readable title or
   name drops, and unreadable detail fields read as absent. */
function cleanText(v) {
  return typeof v === "string" ? v.trim() : "";
}
function isRow(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function cleanId(v, fallback) {
  if (typeof v === "string" && v.trim()) return v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return fallback;
}
function cleanYear(v) {
  if (typeof v === "number" && Number.isFinite(v) && v !== 0) return String(Math.trunc(v));
  return cleanText(v);
}

/* Saved stamps arrive in more than one shape (afternoon wave
   Dec 16, hunter item 7): epoch numbers from this app, ISO
   strings from sync and workspace import, and epoch numbers
   carried as strings. Sorting on Number(stamp) read every ISO
   stamp as 0, so an old epoch paper outranked a fresh ISO one
   and the reading row never read as carried. Parse like bench
   toMs, but stricter about garbage: only a positive finite
   number, a plain numeric string, an ISO date, or a date with
   a month name counts. Anything else (objects, arrays, booleans,
   NaN, zero, negatives, free text) reads as 0 and sorts last
   instead of poisoning the order, and a garbage savedAt no
   longer blocks a readable createdAt behind it. */
function stampMs(v) {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : 0;
  if (typeof v !== "string") return 0;
  const s = v.trim();
  if (!s) return 0;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return n > 0 ? n : 0;
  }
  if (!/^\d{4}-\d{2}-\d{2}([T ]|$)/.test(s) &&
      !/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(s)) return 0;
  const t = Date.parse(s);
  return Number.isFinite(t) && t > 0 ? t : 0;
}
function savedStampMs(row) {
  return stampMs(row.savedAt) || stampMs(row.createdAt);
}

export function buildDeskData({ saved = [], history = [], collections = [], away = [] } = {}) {
  const now = Date.now();
  const todayStart = startOfToday(now);
  /* The Bench facts read titles off these same stored rows, and
     their title cleaner stringifies what it is handed, so an
     object title came back as object text on the exam row. Hand
     the facts copies whose titles are strings or absent. */
  const factSaved = (Array.isArray(saved) ? saved : [])
    .filter(isRow)
    .map((s) => ({ ...s, title: cleanText(s.title) }));
  const factHistory = (Array.isArray(history) ? history : [])
    .filter(isRow)
    .map((h) => ({
      ...h,
      title: cleanText(h.title),
      turns: Array.isArray(h.turns)
        ? h.turns.map((t) => (isRow(t) ? { ...t, q: cleanText(t.q) } : t))
        : h.turns,
    }));
  const facts = benchFacts({
    saved: factSaved,
    history: factHistory,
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
      title: (dueEntry && cleanText(dueEntry.title)) || "Reviews",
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
    const steps = Array.isArray(doc.steps) ? doc.steps : [];
    const written = [...steps].reverse().find((s) => isRow(s) && cleanText(s.statement));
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
    const brokenIdx = steps.findIndex((s) => isRow(s) && s.lastState === "broken");
    const brokenStep = brokenIdx >= 0 ? steps[brokenIdx] : null;
    let material;
    if (brokenStep) {
      const fault = cleanText(brokenStep.lastFault) || cleanText(brokenStep.lastReason);
      material = "Broken at step " + (brokenIdx + 1) + "." + (fault ? " " + fault : "");
    } else if (doc.starter) material = "The example steps. Edit any step and they become yours.";
    else material = written ? cleanText(written.statement) : "No steps written yet.";
    /* The row's state in one word, as the work actually stands:
       broken while any line stands broken, done when the learner
       closed the working, checked when every written line has
       been checked and holds, and open otherwise. */
    const writtenSteps = steps.filter((s) => isRow(s) && cleanText(s.statement));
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
      title: cleanText(doc.title) || "Untitled steps",
      material,
      done: rowState === "done",
      state: rowState,
      current: isCurrent && !doc.done,
      carried: !isCurrent && !doc.done && stampMs(doc.updatedAt) > 0 && stampMs(doc.updatedAt) < todayStart,
      /* The shipped example keeps its marker even when the row's
         line is the break (huge audit Dec 07, wave 3): the break
         used to replace the starter label, so the fixture read as
         the reader's own open work. */
      example: !!doc.starter,
    });
  }

  const savedRows = (Array.isArray(saved) ? saved : [])
    .filter((s) => isRow(s) && cleanText(s.title))
    .sort((a, b) => savedStampMs(b) - savedStampMs(a));
  if (savedRows.length) {
    const top = savedRows[0];
    const meta = [cleanText(top.journal), cleanYear(top.year)].filter(Boolean).join(", ");
    const savedMs = savedStampMs(top);
    queue.push({
      id: "reading-top",
      kind: "reading",
      title: cleanText(top.title),
      material: firstSentence(top.abstract) || firstSentence(top.summary) || meta || "Saved to your library.",
      done: false,
      state: "open",
      carried: savedMs > 0 && savedMs < todayStart,
      ref: top,
    });
  }

  if (cleanText(facts.repeatTitle)) {
    queue.push({
      id: "exam-repeat",
      kind: "exam",
      title: cleanText(facts.repeatTitle),
      material: "Asked " + facts.repeatCount + " times now. Try it cold.",
      done: false,
      state: "open",
    });
  }

  const projects = (Array.isArray(collections) ? collections : [])
    .filter((c) => isRow(c) && (cleanText(c.name) || cleanText(c.title)))
    // 2026-12-07 (Wave 2, L1): the row has a styled count slot
    // (.blProjectOpen) that no data ever fed, so Desk project rows
    // showed bare names. The count is the papers in the collection.
    .map((c) => {
      const name = cleanText(c.name) || cleanText(c.title);
      const id = cleanId(c.id, name);
      const count = (Array.isArray(saved) ? saved : [])
        .filter((s) => isRow(s) && cleanId(s.collectionId, "") === id).length;
      return { id, name, unfinished: count === 1 ? "1 paper" : `${count} papers` };
    });

  /* Away news (propagation slice one, 2026-11-29): lines built by
     * awayChanges.js from the recorded evidence events, naming what
     * changed while the user was away and the work it touches. They
     * ride both desk shapes, filled and empty, because a user whose
     * queue is empty can still hold a working or a saved paper the
     * evidence moved under. Absent or empty, the desk is unchanged. */
  const awayLines = (Array.isArray(away) ? away : [])
    .filter((l) => isRow(l) && cleanText(l.title) && cleanText(l.material))
    .map((l, i) => ({
      ...l,
      id: typeof l.id === "number" && Number.isFinite(l.id) ? l.id : cleanId(l.id, "away-" + i),
      kind: cleanText(l.kind),
      title: cleanText(l.title),
      material: cleanText(l.material),
      state: cleanText(l.state),
      done: !!l.done,
      current: !!l.current,
      carried: !!l.carried,
      example: !!l.example,
    }));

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

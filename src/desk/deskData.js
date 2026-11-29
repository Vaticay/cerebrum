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

export function buildDeskData({ saved = [], history = [], collections = [] } = {}) {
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
    });
  }

  const store = loadDeriveStore();
  if (store.doc) {
    const doc = store.doc;
    const written = [...doc.steps].reverse().find((s) => s && String(s.statement || "").trim());
    const isCurrent = openBrokenSteps(store).length > 0 || dueBrokenSteps(store, now).length > 0;
    queue.push({
      id: "derivation",
      kind: "derivation",
      title: doc.title,
      material: written ? written.statement : "No lines written yet.",
      done: false,
      current: isCurrent,
      carried: !isCurrent && doc.updatedAt < todayStart,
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
    });
  }

  const projects = (Array.isArray(collections) ? collections : [])
    .filter((c) => c && String(c.name || c.title || "").trim())
    .map((c) => ({ id: String(c.id || c.name || c.title), name: c.name || c.title }));

  if (!queue.length && !projects.length) {
    return { queue: [], projects: [], intake: deskEmpty.intake };
  }
  return {
    heading: "Todays work",
    purpose: "Your open work, in the order it needs you. Open a line to pick it up.",
    queue,
    projects,
  };
}

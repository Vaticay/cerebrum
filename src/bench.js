/* The Bench (Nov 12, 2026). The memory and record helpers behind
 * Nova tab replacement: her bench in the lab, where the Field Notes
 * entries live on as records of sessions instead of the product
 * itself.
 *
 * The opening of a bench visit is memory driven, in the Her Rounds
 * sense: she notes what changed in the reader library and topics
 * since the last visit, from data the app actually holds on this
 * device. Saved papers (cb_saved), past answers (cb_history), the
 * notebook read and review state, and the last bench visit stamp.
 * Nothing here invents a paper, a finding, or a visit. When the
 * store holds nothing she can honestly name, the line says so.
 *
 * Pure functions only. The view feeds them parsed local state and
 * the suite pins them without a DOM or a network. Reading a bench
 * never calls the fleet: everything below runs on cached data.
 */

import { textMatchesEntry, examinedEntryIds, sameCalendarDay, entryAgeDays } from "./fieldNotes.js";

export const BENCH_TAGLINE = "Science, one spark at a time.";
/* A note older than this is archive, and the bench says so. Two
   weeks is past any honest reading of current for a notebook
   that was written in sittings days apart. */
export const BENCH_ARCHIVE_AFTER_DAYS = 14;
export const BENCH_LAST_VISIT_KEY = "cerebrum-bench-lastvisit";
export const BENCH_SESSIONS_KEY = "cerebrum-bench-sessions";

const DAY_MS = 86400000;

/* Stamp parsing aligned with stampMs in src/desk/deskData.js
 * (afternoon wave Dec 16, lane G handoff from lane E): a positive
 * finite number, a plain numeric string, an ISO date string, or a
 * date string carrying a month name. Everything else reads as no
 * stamp, so garbage like a negative or zero string can no longer
 * parse into a year 2000 or 2001 date and rank as a real save. */
export function toMs(v) {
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

function startOfDay(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/* Whole calendar days between two stamps, never negative. */
export function benchDaysAway(lastVisitMs, nowMs) {
  if (!lastVisitMs || !nowMs) return 0;
  return Math.max(0, Math.round((startOfDay(nowMs) - startOfDay(lastVisitMs)) / DAY_MS));
}

function cleanTitle(v) {
  const s = String(v || "").replace(/\s+/g, " ").trim();
  return s || null;
}

/* Her opening speaks a saved title out loud, so the spoken form
 * is capped (evening wave Dec 18, lane C, item L2). A corrupt
 * or hostile stored title cannot turn her first line into a
 * wall. Normal titles pass through whole. The cut lands on a
 * word boundary where one is near. */
export const BENCH_SPOKEN_TITLE_MAX = 160;
export function spokenTitle(v) {
  const s = cleanTitle(v);
  if (!s || s.length <= BENCH_SPOKEN_TITLE_MAX) return s;
  const cut = s.slice(0, BENCH_SPOKEN_TITLE_MAX);
  const space = cut.lastIndexOf(" ");
  return (space > BENCH_SPOKEN_TITLE_MAX - 40 ? cut.slice(0, space) : cut).trim() + "…";
}

/* The facts her opening is allowed to use, and nothing else.
 * saved: the cb_saved array (papers with title and savedAt).
 * history: the cb_history array (answers with title or a first
 * turn question, and a ts stamp).
 * Everything returned is either a count of real rows or a title
 * copied from a real row. No synthesis, no guessing. */
export function benchFacts({ saved = [], history = [], readIds = [], reviewState = {}, sessions = {}, entries = [], lastVisitMs = 0, nowMs = Date.now() } = {}) {
  const savedRows = (Array.isArray(saved) ? saved : []).filter((s) => s && cleanTitle(s.title));
  const histRows = (Array.isArray(history) ? history : []).filter((h) => h && (cleanTitle(h.title) || cleanTitle(h.turns && h.turns[0] && h.turns[0].q)));
  const since = lastVisitMs || 0;

  const newSaved = savedRows
    .filter((s) => since && (toMs(s.savedAt) || toMs(s.createdAt)) > since)
    .sort((a, b) => (toMs(b.savedAt) || toMs(b.createdAt)) - (toMs(a.savedAt) || toMs(a.createdAt)));

  const recentHist = [...histRows].sort((a, b) => toMs(b.ts) - toMs(a.ts));
  const lastHist = recentHist[0] || null;
  const lastQuestion = lastHist ? spokenTitle(lastHist.title) || spokenTitle(lastHist.turns && lastHist.turns[0] && lastHist.turns[0].q) : null;

  /* A topic she can honestly say the reader keeps coming back to:
   * the same question asked more than once in the held history. */
  const counts = new Map();
  for (const h of histRows) {
    const t = cleanTitle(h.title) || cleanTitle(h.turns && h.turns[0] && h.turns[0].q);
    if (t) counts.set(t.toLowerCase(), (counts.get(t.toLowerCase()) || 0) + 1);
  }
  let repeatTitle = null;
  let repeatCount = 0;
  for (const h of recentHist) {
    const t = cleanTitle(h.title) || cleanTitle(h.turns && h.turns[0] && h.turns[0].q);
    if (t && (counts.get(t.toLowerCase()) || 0) > repeatCount) { repeatCount = counts.get(t.toLowerCase()) || 0; repeatTitle = spokenTitle(t); }
  }
  if (repeatCount < 2) { repeatTitle = null; repeatCount = 0; }

  const entryRows = Array.isArray(entries) ? entries.filter((e) => e && e.id) : [];
  /* Examined reads the one derivation in fieldNotes.js, session
   * answers union read marks, and only ids that match a real
   * entry count. Ghost read ids left by a partial import or a
   * corrupt store name nothing she examined. */
  const entryIdSet = new Set(entryRows.map((e) => e.id));
  const read = new Set([...examinedEntryIds(readIds, sessions)].filter((id) => entryIdSet.has(id)));
  /* Due reviews in due order, most overdue first, so the
   * specimen on the bench is the one that waited longest. A
   * record with a broken due stamp counts as due at the epoch
   * instead of vanishing, matching dueEntryReviews. */
  const reviewRows = reviewState && typeof reviewState === "object" && !Array.isArray(reviewState) ? reviewState : {};
  const dueAtOf = (id) => {
    const n = Number(reviewRows[id] && reviewRows[id].dueAt);
    return Number.isFinite(n) ? n : 0;
  };
  const dueEntries = entryRows
    .filter((e) => {
      const rec = reviewRows[e.id];
      return rec && typeof rec === "object" && !Array.isArray(rec) && dueAtOf(e.id) <= nowMs;
    })
    .sort((a, b) => dueAtOf(a.id) - dueAtOf(b.id));

  /* What she puts on the bench. A due review first, because she
   * promised it would come back around. Then an entry whose marks
   * touch the reader own recent work, matched whole word the same
   * way the notebook line matches them, so been never counts as
   * bee and gutter never counts as gut. Then the newest unread
   * entry. Then the newest entry of all, because the bench is
   * never empty while the notebook holds anything. */
  let onBench = null;
  let onBenchWhy = null;
  if (dueEntries.length) { onBench = dueEntries[0]; onBenchWhy = "review"; }
  if (!onBench) {
    const hay = [
      ...savedRows.map((s) => String(s.title || "")),
      ...recentHist.slice(0, 5).map((h) => String(h.title || (h.turns && h.turns[0] && h.turns[0].q) || "")),
    ].join(" ");
    if (hay.trim()) {
      for (const e of entryRows) {
        if (textMatchesEntry(hay, e)) { onBench = e; onBenchWhy = "match"; break; }
      }
    }
  }
  if (!onBench) {
    /* Opened counts as examined here too. An entry the reader
     * already opened and backed out of is not offered again as
     * the unread specimen on the next visit. */
    const sessionRows = sessions && typeof sessions === "object" && !Array.isArray(sessions) ? sessions : {};
    const opened = (id) => {
      const rec = sessionRows[id];
      return !!(rec && typeof rec === "object" && !Array.isArray(rec) && Number.isFinite(Number(rec.openedAt)) && Number(rec.openedAt) > 0);
    };
    onBench = entryRows.find((e) => !read.has(e.id) && !opened(e.id)) || null;
    if (onBench) onBenchWhy = "unread";
  }
  if (!onBench && entryRows.length) { onBench = entryRows[0]; onBenchWhy = "latest"; }
  const newestNote = entryRows.length
    ? [...entryRows].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")))[0]
    : null;

  return {
    firstVisit: !lastVisitMs,
    daysAway: benchDaysAway(lastVisitMs, nowMs),
    savedCount: savedRows.length,
    newSavedCount: newSaved.length,
    newestSavedTitle: newSaved.length ? spokenTitle(newSaved[0].title) : null,
    lastQuestion,
    repeatTitle,
    repeatCount,
    dueCount: dueEntries.length,
    readCount: read.size,
    entryCount: entryRows.length,
    onBench,
    onBenchWhy,
    onBenchAgeDays: onBench ? entryAgeDays(onBench, nowMs) : null,
    newestNoteAgeDays: newestNote ? entryAgeDays(newestNote, nowMs) : null,
    notesStale: newestNote ? (entryAgeDays(newestNote, nowMs) ?? 0) > BENCH_ARCHIVE_AFTER_DAYS : false,
  };
}

/* Her opening, built only from the facts above. Two or three short
 * lines. The order is the Her Rounds discipline: what changed since
 * the last visit first, then what she has put on the bench. When
 * there is nothing to report she says exactly that, in her voice,
 * and offers the bench anyway. First visit lines never pretend a
 * past the app does not hold. */
export function benchOpeningLines(facts) {
  if (!facts) return ["Sit down. The bench is clear, and so is my notebook."];
  const lines = [];
  if (facts.firstVisit) {
    lines.push("First time at my bench. Mind the glassware.");
    if (!facts.savedCount && !facts.lastQuestion) lines.push("Nothing in your library yet. We start with what I have been reading.");
    
    
    
  } else {
    if (facts.daysAway >= 2) lines.push("There you are. " + facts.daysAway + " days since you last stood here.");
    else if (facts.daysAway === 1) lines.push("Back again. The bench barely cooled.");
    else lines.push("You again. The bench was still warm.");
    if (facts.newSavedCount > 0 && facts.newestSavedTitle) {
      lines.push("New in your library: " + spokenTitle(facts.newestSavedTitle) + ".");
    } else if (facts.repeatTitle) {
      lines.push("You keep coming back to " + spokenTitle(facts.repeatTitle) + ".");
    } else if (facts.lastQuestion) {
      lines.push("Still on my mind: " + spokenTitle(facts.lastQuestion) + ".");
    } else {
      
    }
    if (facts.dueCount > 0) lines.push(facts.dueCount === 1 ? "One specimen is due." : facts.dueCount + " specimens are due.");
  }
  if (facts.onBench) {
    const benchDate = facts.onBench.dateLabel || "";
    const benchWhen = benchDate ? " (" + benchDate + ")" : "";
    if (facts.onBenchWhy === "review") lines.push("On the bench again: " + facts.onBench.title + benchWhen + ".");
    else if ((facts.onBenchAgeDays ?? 0) > BENCH_ARCHIVE_AFTER_DAYS) {
      /* An old note is archive and she says so plainly, in her
         own dry register. Presenting a note from weeks ago as
         the current sitting was the stale bench a stranger met
         first. A due review above stays present tense, because
         that sitting really is happening now. */
      lines.push("From my notebook archive: " + facts.onBench.title + benchWhen + ". I have not written a new bench note since. We work with what is on the shelf.");
    }
    else lines.push("On the bench: " + facts.onBench.title + benchWhen + ".");
  }
  return lines;
}

/* One session record per examined entry, stamped when it happens.
 * Records are the bench form of the old read state: dated proof of
 * a visit, kept beside the read ids the notebook already stores. */
export function makeSessionRecord(prev, entryId, patch, nowMs = Date.now()) {
  const rows = prev && typeof prev === "object" && !Array.isArray(prev) ? prev : {};
  const held = rows[entryId];
  const base = held && typeof held === "object" && !Array.isArray(held) ? held : {};
  return { ...rows, [entryId]: { ...base, ...patch, updatedAt: nowMs } };
}

/* Cross tab session write (item M2). The caller passes the
 * store reread from local storage, and only this entry patch
 * merges onto it, so another tab sitting survives and a cleared
 * store gains only the new answer. The first outcome of the
 * day stands: a stale tab answering again cannot flip it. The
 * earliest opened stamp stands too. */
export function mergeSessionRecord(fresh, entryId, patch, nowMs = Date.now()) {
  const rows = fresh && typeof fresh === "object" && !Array.isArray(fresh) ? fresh : {};
  const held = rows[entryId];
  const base = held && typeof held === "object" && !Array.isArray(held) ? held : {};
  const next = { ...(patch && typeof patch === "object" ? patch : {}) };
  if (base.openedAt && next.openedAt) next.openedAt = Math.min(Number(base.openedAt) || next.openedAt, next.openedAt);
  if (base.answeredAt && next.answeredAt && sameCalendarDay(base.answeredAt, next.answeredAt)) {
    next.answeredAt = base.answeredAt;
    if ("correct" in base) next.correct = base.correct;
  }
  return makeSessionRecord(rows, entryId, next, nowMs);
}

export function sessionDateLabel(record) {
  const ms = record && (record.answeredAt || record.openedAt);
  if (!ms) return null;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return months[d.getMonth()] + " " + d.getDate() + ", " + d.getFullYear();
}

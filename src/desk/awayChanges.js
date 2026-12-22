/* Away changes: the Desk's news of what the evidence did while
 * the user was away (propagation slice one, 2026-11-29).
 *
 * The server records evidence changes in D1 as they are observed
 * (functions/lib/events.js): a claim's citing sentences changing
 * state, a paper's retraction verdict moving. This module is the
 * reader half. It holds the user's reading position in that log
 * (one localStorage document, the Bench stamp pattern), works out
 * which DOIs the user's own held work rests on, and turns the
 * events for those DOIs into plain lines that name the specific
 * fault and the work it touches.
 *
 * Honesty rules carried from the spec: the date on a line is the
 * date the evidence changed, never the date the app was opened;
 * a single channel retraction report weakens work to cannot
 * check and is never worded as a break; news is delivered once,
 * because the stamp and the seen ids move only after lines were
 * built from them, and never on a failed fetch.
 *
 * No string in this module contains a dash character.
 */

import { normalizeDoiBare } from "../doiNormalize.js";

export const AWAY_STORE_KEY = "cerebrum-away-v1";
const SEEN_CAP = 200;
const CHECKED_CAP = 5000;

/* The reading position is per DOI, not per visit (evening
   Dec 22, lane B, hunter item 4). The Desk is the home, so it
   mounts before the signed in pull merges account saved papers.
   A visit stamp advanced at mount moved past news for papers
   that arrived seconds later, and that news was never delivered
   on this device. checkedDois records when each DOI was last
   actually checked here. A DOI first seen on this device
   fetches from when the work was held, its saved stamp, so a
   late arriving account paper keeps its news. checkedSeeded
   marks that the per DOI record exists, so a store written
   before it can seed the DOIs present at the first new check
   at the old visit boundary instead of flooding old news. */
function cleanCheckedDois(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    const doi = normalizeDoiBare(typeof key === "string" ? key : "");
    const ms = Number(value);
    if (doi && Number.isFinite(ms) && ms > 0) out[doi] = Math.floor(ms);
  }
  const entries = Object.entries(out);
  if (entries.length <= CHECKED_CAP) return out;
  entries.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(entries.slice(0, CHECKED_CAP));
}

export function emptyAwayStore() {
  return { lastVisitMs: 0, seenIds: [] };
}

export function loadAwayStore() {
  try {
    const raw = localStorage.getItem(AWAY_STORE_KEY);
    if (!raw) return emptyAwayStore();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptyAwayStore();
    return {
      lastVisitMs: Number(parsed.lastVisitMs) || 0,
      seenIds: Array.isArray(parsed.seenIds) ? parsed.seenIds.filter((n) => Number.isFinite(Number(n))).map(Number) : [],
      checkedDois: cleanCheckedDois(parsed.checkedDois),
      checkedSeeded: parsed.checkedSeeded === true,
    };
  } catch {
    return emptyAwayStore();
  }
}

export function saveAwayStore(store) {
  try {
    const checkedDois = cleanCheckedDois(store && store.checkedDois);
    const seeded = !!(store && store.checkedSeeded);
    localStorage.setItem(AWAY_STORE_KEY, JSON.stringify({
      lastVisitMs: Number(store && store.lastVisitMs) || 0,
      seenIds: (store && Array.isArray(store.seenIds) ? store.seenIds : []).slice(-SEEN_CAP),
      ...(seeded || Object.keys(checkedDois).length
        ? { checkedDois, checkedSeeded: seeded }
        : {}),
    }));
  } catch {
    /* private mode: the news is rebuilt next visit, nothing breaks */
  }
}

/* The shared DOI rule (src/doiNormalize.js). This module used
   to carry a weaker copy that dropped a DOI typed with a doi
   label or a www link, so the paper never joined the held list
   and its away news never arrived. */
export function normalizeDoiClient(raw) {
  return normalizeDoiBare(typeof raw === "string" ? raw : "");
}

/* The DOIs the user's held work rests on: every claim step's
 * paper in the derive working, and every saved paper carrying a
 * DOI. Events for any other DOI are literature facts, not news
 * for this desk. */
export function heldDois(doc, saved) {
  const out = [];
  const seen = new Set();
  const add = (raw) => {
    const doi = normalizeDoiClient(raw);
    if (doi && !seen.has(doi)) { seen.add(doi); out.push(doi); }
  };
  const steps = doc && Array.isArray(doc.steps) ? doc.steps : [];
  for (const s of steps) if (s && s.source) add(s.source.doi);
  for (const s of Array.isArray(saved) ? saved : []) if (s) add(s.doi);
  return out;
}

/* When each held DOI started being held, as far as the records
   say: a saved paper carries its saved stamp, in milliseconds
   or as a date string. A claim step carries no stamp, so its
   DOI reads 0, unknown, and the check falls back to the visit
   boundary for it. The earliest stamp wins when both hold it. */
export function heldDoiSince(doc, saved) {
  const out = {};
  const stampOf = (raw) => {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
    const parsed = typeof raw === "string" ? Date.parse(raw) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  };
  const add = (rawDoi, rawStamp) => {
    const doi = normalizeDoiClient(rawDoi);
    if (!doi) return;
    const stamp = stampOf(rawStamp);
    if (!(doi in out) || (stamp > 0 && (out[doi] === 0 || stamp < out[doi]))) {
      out[doi] = stamp;
    }
  };
  const steps = doc && Array.isArray(doc.steps) ? doc.steps : [];
  for (const s of steps) if (s && s.source) add(s.source.doi, 0);
  for (const s of Array.isArray(saved) ? saved : []) {
    if (s) add(s.doi, s.savedAt || s.createdAt);
  }
  return out;
}

/* Plan one away check against the reading position. Returns
   the DOIs to fetch, the boundary each one fetches from, and
   the single earliest boundary the fetch itself can use, with
   filterAwayEvents applying each DOI boundary to the answer.
   A first visit fetches nothing and seeds what is present, the
   old silent stamp. A store from before per DOI checking
   fetches what is present from the old visit boundary, so old
   news does not flood back. After that, a checked DOI fetches
   from its own last check, and a DOI first seen here fetches
   from when the work was held. */
export function planAwayCheck(store, doc, saved, now) {
  const at = Number(now) || Date.now();
  const held = heldDoiSince(doc, saved);
  const dois = Object.keys(held);
  const lastVisitMs = Number(store && store.lastVisitMs) || 0;
  const seeded = !!(store && store.checkedSeeded);
  const checked = cleanCheckedDois(store && store.checkedDois);
  const sinceByDoi = {};
  if (!lastVisitMs && !seeded) {
    for (const doi of dois) sinceByDoi[doi] = at;
    return { dois: [], heldDois: dois, sinceByDoi, fetchSince: at, firstVisit: true };
  }
  for (const doi of dois) {
    if (!seeded) sinceByDoi[doi] = lastVisitMs;
    else if (checked[doi]) sinceByDoi[doi] = checked[doi];
    else sinceByDoi[doi] = held[doi] > 0 ? held[doi] : lastVisitMs;
  }
  const fetchSince = dois.length ? Math.min(...dois.map((d) => sinceByDoi[d])) : at;
  return { dois, heldDois: dois, sinceByDoi, fetchSince, firstVisit: false };
}

/* Keep only the events past their own DOI boundary. The fetch
   asks from the earliest boundary in the batch, so an event
   for a paper held only recently can arrive from before it
   was held, and an event for a DOI already checked can arrive
   from before that check. Neither is news. */
export function filterAwayEvents(events, sinceByDoi) {
  const since = sinceByDoi && typeof sinceByDoi === "object" ? sinceByDoi : {};
  return (Array.isArray(events) ? events : []).filter((event) => {
    if (!event) return false;
    const doi = normalizeDoiClient(event.doi);
    if (!doi || !(doi in since)) return false;
    return (Number(event.changedAt) || 0) > since[doi];
  });
}

/* Record a delivered check. Only the DOIs the plan held move,
   each to now, beside the visit stamp and the shown ids. The
   caller applies this only after the fetch landed whole, so a
   failed fetch advances nothing. */
export function applyAwayCheck(store, plan, lines, now) {
  const at = Number(now) || Date.now();
  const checkedDois = cleanCheckedDois(store && store.checkedDois);
  for (const doi of (plan && Array.isArray(plan.heldDois) ? plan.heldDois : [])) {
    checkedDois[doi] = at;
  }
  return {
    lastVisitMs: at,
    seenIds: [
      ...(store && Array.isArray(store.seenIds) ? store.seenIds : []),
      ...(Array.isArray(lines) ? lines.map((l) => l && l.id).filter((id) => id != null) : []),
    ],
    checkedDois: cleanCheckedDois(checkedDois),
    checkedSeeded: true,
  };
}

/* How many lines in the working rest on one step, counted through
 * the restsOn closure: a note on the claim counts, and so does a
 * worked step resting on that note. */
export function dependentsCount(doc, stepId) {
  const steps = doc && Array.isArray(doc.steps) ? doc.steps : [];
  const resting = new Set([stepId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of steps) {
      if (!s || resting.has(s.id)) continue;
      const edges = Array.isArray(s.restsOn) ? s.restsOn : [];
      if (edges.some((id) => resting.has(id))) { resting.add(s.id); grew = true; }
    }
  }
  return resting.size - 1;
}

function dateLabel(ms) {
  /* toLocaleDateString never throws on a bad date, it prints
     the words Invalid Date, so the value is checked first.
     A missing stamp arrives as 0 and an impossible one as a
     number no Date can hold. Both read as recently, which is
     all the line can honestly say. */
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "recently";
  const d = new Date(n);
  if (Number.isNaN(d.getTime())) return "recently";
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

/* Held counts are whole numbers that cannot go below zero.
   Anything else in the record is corrupt, and the line must
   not print it as fact. Floor, never round up, so a corrupt
   fraction never invents a sentence that is not held. */
function cleanCount(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

function countsText(counts) {
  const c = counts && typeof counts === "object" ? counts : {};
  const supporting = cleanCount(c.supporting);
  const contradicting = cleanCount(c.contradicting);
  const parts = [];
  parts.push(contradicting === 1 ? "1 contradicting" : contradicting + " contradicting");
  parts.push(supporting === 1 ? "1 supporting" : supporting + " supporting");
  return parts.join(", ");
}

function restingText(doc, claimStep) {
  if (!doc || !claimStep) return "";
  const n = dependentsCount(doc, claimStep.id);
  if (n === 1) return " One line in this working rests on it.";
  if (n > 1) return " " + n + " lines in this working rest on it.";
  return "";
}

/* A stored title reaches React as a child and the material as
   words, so only a real string with words in it may carry. An
   object title from a corrupt record used to ride the line whole
   and print as object text in the material (2026-12-15). */
function cleanTitle(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/* One line per event, or null when the event touches no held
 * work. target is { workTitle, claimStep, paperTitle }: the
 * working and its claim when the DOI is a claim's paper in the
 * working, otherwise the saved paper's title. */
export function awayLineFor(event, target) {
  if (!event || !target) return null;
  const when = " Changed " + dateLabel(event.changedAt) + ".";
  const detail = event.detail && typeof event.detail === "object" ? event.detail : {};
  const title = cleanTitle(target.workTitle) || cleanTitle(target.paperTitle) || "Held work";
  const statement = target.claimStep ? cleanTitle(target.claimStep.statement) : null;
  const claimQuote = statement ? "“" + statement + "”" : null;

  if (event.kind === "claim_state") {
    const after = detail.afterCounts || {};
    const counts = countsText(after);
    if (event.afterState === "broken") {
      return {
        id: event.id,
        title,
        state: "broken",
        material: claimQuote
          ? "The claim " + claimQuote + " is now contradicted by its citing sentences: " + counts + " are held." + restingText(target.doc, target.claimStep) + when
          : "The citing sentences held for this paper now contradict the claim they were checked against: " + counts + " are held." + when,
      };
    }
    if (event.afterState === "supported") {
      return {
        id: event.id,
        title,
        state: "supported",
        material: claimQuote
          ? "The claim " + claimQuote + (event.beforeState === "broken" ? " holds again: " : " can now be checked, and it holds: ") + counts + " are held." + restingText(target.doc, target.claimStep) + when
          : "The citing sentences held for this paper now support the claim they were checked against: " + counts + " are held." + when,
      };
    }
    /* cannot check: name which way it weakened. Split counts point
     * both ways; an emptied set lost the footing it was checked
     * against. Anything else is stated plainly as unsettled. */
    const total = cleanCount(after.supporting) + cleanCount(after.contradicting) + cleanCount(after.mentioning);
    const split = cleanCount(after.supporting) > 0 && cleanCount(after.contradicting) > 0;
    const why = split
      ? "the citing sentences now point both ways, " + counts
      : total === 0
        ? "the citing sentences it was checked against are no longer held"
        : "the held citing sentences mention the work without settling the claim";
    return {
      id: event.id,
      title,
      state: "cannot check",
      material: claimQuote
        ? "The claim " + claimQuote + " cannot be checked as written: " + why + "." + restingText(target.doc, target.claimStep) + when
        : "The claim checked against this paper cannot be checked as written: " + why + "." + when,
    };
  }

  if (event.kind === "retraction") {
    const paper = cleanTitle(target.paperTitle) || "the paper under this work";
    const namedBy = Array.isArray(detail.namedBy) && detail.namedBy.length ? detail.namedBy.join(" and ") : "the record";
    const notices = Array.isArray(detail.notices) ? detail.notices : [];
    const notice = notices.find((n) => n && (n.kind === "retraction" || n.kind === "withdrawal"));
    const noticeDate = notice && notice.date ? " The notice is dated " + notice.date + "." : "";
    if (event.afterState === "retracted") {
      return {
        id: event.id,
        title,
        state: "broken",
        material: "The paper under this work, " + paper + ", was retracted, reported by " + namedBy + "." + noticeDate +
          " A claim resting on a retracted paper breaks with it." + restingText(target.doc, target.claimStep) + when,
      };
    }
    if (event.afterState === "reported") {
      return {
        id: event.id,
        title,
        state: "cannot check",
        material: "One source, " + namedBy + ", reports a retraction of " + paper + ". One report is not settled fact, so the work resting on this paper now reads cannot check, not broken." + when,
      };
    }
    if (event.afterState === "concern") {
      return {
        id: event.id,
        title,
        state: "cannot check",
        material: "An expression of concern now stands on " + paper + ", named by " + namedBy + ". The work resting on this paper now reads cannot check while the concern stands." + when,
      };
    }
    if (event.afterState === "corrected") {
      return {
        id: event.id,
        title,
        state: "cannot check",
        material: "The notice on " + paper + " now reads as a correction rather than a retraction. What it corrects is not stated, so the work resting on this paper reads cannot check until it is reread." + when,
      };
    }
    /* A notice that stood no longer stands. */
    return {
      id: event.id,
      title,
      state: "supported",
      material: "The retraction notice that stood on " + paper + " no longer stands in the latest check." + when,
    };
  }

  return null;
}

/* Build the Desk's away lines from recorded events. Events are
 * literature wide; a line is built only for an event whose DOI
 * touches held work (a claim in the working first, then a saved
 * paper), and never for an event already seen. Order stays the
 * log's order, newest first. */
export function buildAwayLines(events, { doc = null, saved = [] } = {}, seenIds = []) {
  const seen = new Set(Array.isArray(seenIds) ? seenIds : []);
  const steps = doc && Array.isArray(doc.steps) ? doc.steps : [];
  const savedList = Array.isArray(saved) ? saved : [];
  const lines = [];
  for (const event of Array.isArray(events) ? events : []) {
    if (!event || seen.has(event.id)) continue;
    const doi = normalizeDoiClient(event.doi);
    if (!doi) continue;
    const claimStep = steps.find((s) => s && s.source && normalizeDoiClient(s.source.doi) === doi) || null;
    const savedPaper = savedList.find((s) => s && normalizeDoiClient(s.doi) === doi) || null;
    if (!claimStep && !savedPaper) continue;
    const target = {
      doc,
      claimStep,
      workTitle: claimStep ? (cleanTitle(doc.title) || "Your working") : null,
      paperTitle: claimStep
        ? (cleanTitle(claimStep.source.title) || (savedPaper && cleanTitle(savedPaper.title)) || null)
        : cleanTitle(savedPaper.title),
    };
    const line = awayLineFor(event, target);
    if (line) {
      lines.push(line);
      /* One line per event, inside this batch too. The seen
         set only held past visits, so the same event twice
         in one fetch printed twice. Mark it as the line is
         built, so a duplicate later in the batch is skipped.
         Events with no id cannot be told apart and are never
         marked, so distinct ones still print. */
      if (event.id != null) seen.add(event.id);
    }
  }
  return lines;
}

/* The endpoint keeps at most 20 DOIs per request and at most
 * 50 events per response. Both caps are mirrored here so the
 * reader never asks a question the answer can silently cut. */
const AWAY_DOIS_PER_REQUEST = 20;
const AWAY_EVENTS_PER_RESPONSE = 50;

/* One batch of at most 20 DOIs, sent in the POST body form so
 * a DOI holding a comma survives whole. The GET form joins on
 * commas, and the server decodes before it splits, so such a
 * DOI used to arrive as fragments matching nothing.
 *
 * A response sitting on the 50 event cap may be cut, and the
 * endpoint gives no sign either way, so the batch splits in
 * half and asks again until every answer sits under the cap
 * and completeness is proven. One DOI alone on the cap cannot
 * be proven complete, so it fails the fetch: the stamp holds
 * and the news waits, instead of advancing past a cut tail.
 * Any failure returns null, never a partial batch. */
async function fetchAwayBatch(dois, since, doFetch) {
  let events;
  try {
    const res = await doFetch("/api/events", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ dois, since: Number(since) || 0 }),
    });
    if (!res || !res.ok) return null;
    const j = await res.json();
    if (!Array.isArray(j && j.events)) return null;
    events = j.events;
  } catch {
    return null;
  }
  if (events.length < AWAY_EVENTS_PER_RESPONSE) return events;
  if (dois.length === 1) return null;
  const mid = Math.ceil(dois.length / 2);
  const first = await fetchAwayBatch(dois.slice(0, mid), since, doFetch);
  if (first === null) return null;
  const second = await fetchAwayBatch(dois.slice(mid), since, doFetch);
  if (second === null) return null;
  return [...first, ...second];
}

/* Fetch the log for the held DOIs since a stamp, in batches of
 * 20, because a library past 20 papers is the normal case and
 * the old single request dropped every DOI past the cap while
 * the caller still advanced the stamp, losing that news for
 * good. Batches run one at a time and merge newest first, the
 * log order the lines are built in. Any batch failing returns
 * null for the whole fetch, which the caller treats as no
 * delivery: the stamp must not advance past news nobody saw. */
export async function fetchAwayEvents(dois, since, fetchImpl) {
  if (!Array.isArray(dois) || !dois.length) return [];
  const doFetch = fetchImpl || (typeof fetch === "function" ? fetch : null);
  if (!doFetch) return null;
  const merged = [];
  const seen = new Set();
  for (let i = 0; i < dois.length; i += AWAY_DOIS_PER_REQUEST) {
    const batch = await fetchAwayBatch(dois.slice(i, i + AWAY_DOIS_PER_REQUEST), since, doFetch);
    if (batch === null) return null;
    for (const event of batch) {
      if (event && event.id != null) {
        if (seen.has(event.id)) continue;
        seen.add(event.id);
      }
      merged.push(event);
    }
  }
  merged.sort((a, b) => {
    const byWhen = (Number(b && b.changedAt) || 0) - (Number(a && a.changedAt) || 0);
    if (byWhen) return byWhen;
    const ai = a && a.id;
    const bi = b && b.id;
    if (Number.isFinite(Number(ai)) && Number.isFinite(Number(bi))) return Number(bi) - Number(ai);
    return String(bi == null ? "" : bi).localeCompare(String(ai == null ? "" : ai));
  });
  return merged;
}

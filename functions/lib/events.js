/* Evidence change event log (2026-11-29, propagation slice one).
 *
 * The memory the propagation spec (section 3.2) asks for: when the
 * ground under settled work moves, the move is recorded once, server
 * side, at the moment it is observed, so the Desk can tell the user
 * what changed while they were away, in words that name the fault
 * and the date the evidence changed.
 *
 * Two observers write here, and only on a real change:
 *   - The statements ingestion (functions/lib/statements.js), when a
 *     settle moves a DOI's claim state: the state the claim adapter
 *     in functions/lib/stepcheck.mjs derives from the held citing
 *     sentence counts (supporting only reads supported, contradicting
 *     only reads broken, everything else reads cannot check).
 *   - The retraction resolver (functions/api/retractions.js), when a
 *     fresh resolution moves a DOI's verdict versus the last verdict
 *     the cache recorded.
 *
 * Idempotency is structural, not hoped for: a writer compares the
 * state it is about to record against the state the store already
 * shows, and records nothing when they match, so a replayed settle
 * finds before equal to after and writes no second event. The
 * event_key UNIQUE constraint is the backstop, never the mechanism.
 *
 * Events are facts about the literature, shared across users, in
 * the spec's honesty shape: no silent flips (every change carries
 * its before, its after, its counts or its notices, and the date
 * the evidence changed), and uncertainty stated (a single channel
 * retraction report is recorded as reported, and the surfaces that
 * read it weaken work to cannot check; it never reads as a break).
 *
 * Nothing in this module may fail its caller. Ingestion and the
 * retraction endpoint keep their never a 500 discipline; a failed
 * event write is logged and swallowed, and the next settle that
 * observes the same change records it then.
 */

import { safeErr } from "./resilience.js";

export const EVIDENCE_EVENTS_RESPONSE_CAP = 50;

let tablesReady = false;
export async function ensureEventTables(env) {
  if (!env || !env.DB || tablesReady) return Boolean(env && env.DB);
  try {
    await env.DB.exec(
      "CREATE TABLE IF NOT EXISTS evidence_events (" +
      "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
      "doi TEXT NOT NULL, kind TEXT NOT NULL, source TEXT NOT NULL, " +
      "before_state TEXT, after_state TEXT NOT NULL, " +
      "detail TEXT, event_key TEXT NOT NULL UNIQUE, " +
      "changed_at INTEGER NOT NULL);" +
      "CREATE INDEX IF NOT EXISTS idx_evidence_events_doi ON evidence_events(doi, changed_at);"
    );
    tablesReady = true;
  } catch (e) {
    console.error("events ensure tables:", safeErr(e));
  }
  return tablesReady;
}

/* The claim state the checker derives from a held set's counts.
 * Mirrors checkClaimStep in functions/lib/stepcheck.mjs rule for
 * rule: supporting with none contradicting passes, contradicting
 * with none supporting breaks, and split, mention only, or nothing
 * held cannot be checked. Pure, exported for tests. */
export function claimStateFromCounts(counts) {
  const c = counts && typeof counts === "object" ? counts : {};
  const supporting = Number(c.supporting) || 0;
  const contradicting = Number(c.contradicting) || 0;
  const mentioning = Number(c.mentioning) || 0;
  if (supporting > 0 && contradicting === 0) return "supported";
  if (contradicting > 0 && supporting === 0) return "broken";
  return "cannot check";
}

export function countsSignature(counts) {
  const c = counts && typeof counts === "object" ? counts : {};
  return (Number(c.supporting) || 0) + "/" + (Number(c.contradicting) || 0) + "/" + (Number(c.mentioning) || 0);
}

function cleanCounts(counts) {
  const c = counts && typeof counts === "object" ? counts : {};
  return {
    supporting: Number(c.supporting) || 0,
    contradicting: Number(c.contradicting) || 0,
    mentioning: Number(c.mentioning) || 0,
  };
}

/* Record one claim evidence change. before and after are
 * { state, counts } shapes (state derived by claimStateFromCounts
 * when not handed in). Returns the recorded event summary, or null
 * when the states match and nothing was written. Never throws. */
export async function recordClaimEvidenceChange(env, { doi, before, after, changedAt } = {}) {
  try {
    if (!env || !env.DB || !doi) return null;
    const b = before && typeof before === "object" ? before : { counts: null };
    const a = after && typeof after === "object" ? after : { counts: null };
    const beforeState = typeof b.state === "string" ? b.state : claimStateFromCounts(b.counts);
    const afterState = typeof a.state === "string" ? a.state : claimStateFromCounts(a.counts);
    if (beforeState === afterState) return null;
    if (!(await ensureEventTables(env))) return null;
    const at = Number(changedAt) || Date.now();
    const detail = {
      beforeCounts: cleanCounts(b.counts),
      afterCounts: cleanCounts(a.counts),
    };
    const eventKey = doi + "|claim_state|" + beforeState + ":" + countsSignature(b.counts) +
      "|" + afterState + ":" + countsSignature(a.counts) + "|" + at;
    const res = await env.DB.prepare(
      "INSERT OR IGNORE INTO evidence_events (doi, kind, source, before_state, after_state, detail, event_key, changed_at) " +
      "VALUES (?1, 'claim_state', 'statements', ?2, ?3, ?4, ?5, ?6)"
    ).bind(doi, beforeState, afterState, JSON.stringify(detail), eventKey, at).run();
    const changes = res && res.meta ? Number(res.meta.changes) || 0 : 0;
    if (!changes) return null;
    return { doi, kind: "claim_state", beforeState, afterState, detail, changedAt: at };
  } catch (e) {
    console.error("events record claim change failed:", safeErr(e));
    return null;
  }
}

/* The retraction statuses a change may be recorded for. A fresh
 * resolution landing on one of these is news even with no previous
 * verdict on record; a move between any two distinct statuses in
 * the full vocabulary (retracted, reported, concern, corrected,
 * none) is recorded when a previous verdict exists. unknown never
 * moves the record: no channel answering is not a change. */
const RETRACTION_NEWS_STATUSES = new Set(["retracted", "reported", "concern"]);
const RETRACTION_KNOWN_STATUSES = new Set(["retracted", "reported", "concern", "corrected", "none"]);

/* Record one retraction verdict change. beforeStatus is the last
 * verdict the cache recorded for the DOI, or null when none was
 * recorded. verdict is the fresh combineRetractionSignals output
 * ({ status, namedBy, channels, notices }). Returns the recorded
 * event summary or null. Never throws. */
export async function recordRetractionChange(env, { doi, beforeStatus, verdict, changedAt } = {}) {
  try {
    if (!env || !env.DB || !doi || !verdict || typeof verdict !== "object") return null;
    const afterStatus = typeof verdict.status === "string" ? verdict.status : "unknown";
    if (!RETRACTION_KNOWN_STATUSES.has(afterStatus)) return null;
    const before = typeof beforeStatus === "string" && RETRACTION_KNOWN_STATUSES.has(beforeStatus)
      ? beforeStatus
      : null;
    if (before === afterStatus) return null;
    if (before === null && !RETRACTION_NEWS_STATUSES.has(afterStatus)) return null;
    if (!(await ensureEventTables(env))) return null;
    const at = Number(changedAt) || Date.now();
    const notices = Array.isArray(verdict.notices)
      ? verdict.notices.map((n) => ({
          kind: n && n.kind ? String(n.kind) : "other",
          date: n && n.date ? String(n.date) : null,
          via: n && n.via ? String(n.via) : null,
        }))
      : [];
    const detail = {
      namedBy: Array.isArray(verdict.namedBy) ? verdict.namedBy.map((x) => String(x)) : [],
      channels: Array.isArray(verdict.channels) ? verdict.channels.map((x) => String(x)) : [],
      notices,
    };
    const eventKey = doi + "|retraction|" + (before || "none recorded") + "|" + afterStatus + "|" + at;
    const res = await env.DB.prepare(
      "INSERT OR IGNORE INTO evidence_events (doi, kind, source, before_state, after_state, detail, event_key, changed_at) " +
      "VALUES (?1, 'retraction', 'retraction', ?2, ?3, ?4, ?5, ?6)"
    ).bind(doi, before, afterStatus, JSON.stringify(detail), eventKey, at).run();
    const changes = res && res.meta ? Number(res.meta.changes) || 0 : 0;
    if (!changes) return null;
    return { doi, kind: "retraction", beforeState: before, afterState: afterStatus, detail, changedAt: at };
  } catch (e) {
    console.error("events record retraction change failed:", safeErr(e));
    return null;
  }
}

/* Read the log for a set of DOIs since a timestamp. Newest first,
 * capped. Returns [] on any failure: a surface that cannot read
 * the log shows no news, never an error and never invented news. */
export async function readEvents(env, dois, since = 0, cap = EVIDENCE_EVENTS_RESPONSE_CAP) {
  if (!env || !env.DB || !Array.isArray(dois) || !dois.length) return [];
  if (!(await ensureEventTables(env))) return [];
  const list = dois.slice(0, 20);
  const placeholders = list.map((_, i) => "?" + (i + 1)).join(",");
  try {
    const rows = await env.DB.prepare(
      `SELECT id, doi, kind, source, before_state, after_state, detail, changed_at FROM evidence_events ` +
      `WHERE doi IN (${placeholders}) AND changed_at > ?${list.length + 1} ORDER BY changed_at DESC, id DESC LIMIT ?${list.length + 2}`
    ).bind(...list, Number(since) || 0, Math.max(1, Math.min(cap, EVIDENCE_EVENTS_RESPONSE_CAP))).all();
    return ((rows && rows.results) || []).map((r) => {
      let detail = null;
      try { detail = r.detail ? JSON.parse(r.detail) : null; } catch { detail = null; }
      return {
        id: Number(r.id) || 0,
        doi: r.doi,
        kind: r.kind,
        source: r.source,
        beforeState: r.before_state || null,
        afterState: r.after_state,
        detail,
        changedAt: Number(r.changed_at) || 0,
      };
    });
  } catch (e) {
    console.error("events read failed:", safeErr(e));
    return [];
  }
}

/* Citation statements pipeline (2026-11-06, statements lane, Scite audit
 * Standard build, phase 1).
 *
 * What this is: an off path, cached store of citation statements for the
 * papers Cerebrum cites. For each anchor DOI we hold the citing sentences
 * Semantic Scholar parsed out of citing papers' full text (contexts), the
 * citing paper for each sentence, S2's purpose label (intents), and our
 * own stance label from functions/lib/stance.js.
 *
 * Data flow, stated plainly because the budget depends on it:
 *
 *   answer path (functions/api/search.js)     NEVER touches this module.
 *                                             Zero added subrequests.
 *   client, after an answer renders           POSTs the bibliography's
 *                                             DOIs to /api/statements,
 *                                             exactly like /api/tallies.
 *   /api/statements                           reads D1 only. For DOIs
 *                                             that are missing or stale
 *                                             it schedules ingestion in
 *                                             waitUntil and answers
 *                                             "collecting" for them.
 *   ingestion (this module, off path)         one S2 citations call per
 *                                             anchor DOI, batched across
 *                                             requests, classified at
 *                                             write time, cached in D1
 *                                             for 30 days.
 *
 * Why never live per answer: S2 throttles hard. Verification on
 * 2026-11-06 hit HTTP 429 on unauthenticated calls seconds apart, and
 * production retrieval sees the same. A cached store is the only shape
 * that survives that; the repo's own plan (docs/citation-statements-
 * data-sources.md, 2026-10-09) says the same.
 *
 * Coverage honesty: contexts exist only where S2 parsed the citing
 * paper's full text. Many citations carry no sentence at all. The store
 * records how many citations S2 reports for the anchor and how many
 * sentences it actually holds, so the UI and the record can say what
 * share is real instead of implying full coverage.
 */

import { fetchWithTimeout, safeErr } from "./resilience.js";
import { classifyStatement } from "./stance.js";
import { recordClaimEvidenceChange } from "./events.js";

export const STATEMENTS_PER_ANCHOR_CAP = 120;
export const STATEMENTS_RESPONSE_CAP = 40;
export const STATEMENTS_FRESH_MS = 30 * 24 * 60 * 60 * 1000;
export const STATEMENTS_THROTTLE_RETRY_MS = 15 * 60 * 1000;
export const STATEMENTS_CLAIM_TTL_MS = 5 * 60 * 1000;
export const INGEST_PER_REQUEST_CAP = 5;

const S2_BASE = "https://api.semanticscholar.org/graph/v1";
const S2_FIELDS = "contexts,intents,isInfluential,citingPaper.paperId,citingPaper.title,citingPaper.year,citingPaper.externalIds";

/* The canonical DOI rule, shared word for word across every copy
 * that normalizes a DOI. The claim copy is normalizeClaimDoi in
 * functions/lib/stepcheck.mjs and the two read the same. Text
 * only. Outer whitespace trims. One wrapping parenthesis pair
 * comes off, and only one, so a double wrapped paste still
 * rejects while a balanced pair inside the DOI itself stays. A
 * leading doi label comes off. A doi.org link prefix comes off
 * with or without a scheme, with or without www, with or
 * without dx, and a link form loses its query string and
 * fragment. Percent encoded characters decode once, with a bad
 * escape falling back to the raw text. Any whitespace left
 * anywhere rejects, so a pasted reference line can never become
 * an anchor. Trailing citation punctuation trims, with a
 * balanced closing parenthesis kept as part of the DOI and an
 * unbalanced one trimmed as wrapping. The registrant shape must
 * hold and the suffix must stay nonempty after trims. The result
 * is lower case, or null. Evening wave Dec 19, item L3. */
export function normalizeDoi(raw) {
  let d = typeof raw === "string" ? raw.trim() : "";
  d = d.replace(/^doi:\s*/i, "");
  if (d.startsWith("(") && d.includes(")")) d = d.slice(1).trim();
  d = d.replace(/^doi:\s*/i, "");
  const link = /^(?:https?:\/\/)?(?:www\.)?(?:dx\.)?doi\.org\//i;
  if (link.test(d)) {
    d = d.replace(link, "");
    const cut = d.search(/[?#]/);
    if (cut >= 0) d = d.slice(0, cut);
  }
  try { d = decodeURIComponent(d); } catch { /* keep the raw text */ }
  if (/\s/.test(d)) return null;
  for (;;) {
    const last = d.charAt(d.length - 1);
    if (last && ".,;:!?/]".includes(last)) { d = d.slice(0, -1); continue; }
    if (last === ")") {
      const opens = (d.match(/\(/g) || []).length;
      const closes = (d.match(/\)/g) || []).length;
      if (closes > opens) { d = d.slice(0, -1); continue; }
    }
    break;
  }
  const m = /^10\.\d{4,9}\/(.+)$/.exec(d);
  return m && m[1] ? d.toLowerCase() : null;
}

let tablesReady = false;
export async function ensureStatementTables(env) {
  if (!env || !env.DB || tablesReady) return Boolean(env && env.DB);
  try {
    await env.DB.exec(
      "CREATE TABLE IF NOT EXISTS citation_statements (" +
      "anchor_doi TEXT NOT NULL, citing_id TEXT NOT NULL, ctx_idx INTEGER NOT NULL, " +
      "citing_doi TEXT, citing_title TEXT, citing_year INTEGER, " +
      "context TEXT NOT NULL, intents TEXT, influential INTEGER NOT NULL DEFAULT 0, " +
      "stance TEXT NOT NULL, section TEXT, " +
      "PRIMARY KEY (anchor_doi, citing_id, ctx_idx));" +
      "CREATE INDEX IF NOT EXISTS idx_citation_statements_anchor ON citation_statements(anchor_doi);" +
      "CREATE TABLE IF NOT EXISTS statement_ingest (" +
      "anchor_doi TEXT PRIMARY KEY, status TEXT NOT NULL, fetched_at INTEGER NOT NULL DEFAULT 0, " +
      "next_try INTEGER NOT NULL DEFAULT 0, citations_seen INTEGER NOT NULL DEFAULT 0, " +
      "statements_kept INTEGER NOT NULL DEFAULT 0, error TEXT);"
    );
    tablesReady = true;
  } catch (e) {
    console.error("statements ensure tables:", safeErr(e));
  }
  return tablesReady;
}

/* Pure decision, exported for tests: given the ingest row (or null) and
 * the clock, does this DOI need an ingestion run now? */
export function needsIngest(row, now) {
  if (!row) return true;
  if (row.status === "ready" || row.status === "empty") {
    return now - (row.fetched_at || 0) > STATEMENTS_FRESH_MS;
  }
  if (row.status === "throttled" || row.status === "error") {
    return now >= (row.next_try || 0);
  }
  /* "collecting" rows are owned by a live run, but a claim is a lease,
   * not a lock: if the runner died mid flight (a waitUntil budget cut
   * while Semantic Scholar stalled), the claim goes stale and a later
   * request reclaims the anchor instead of wedging it forever. Proven
   * live on the first production probe (2026-11-06): the DESeq2 anchor
   * sat at collecting with a frozen claim stamp while S2 stalled. */
  if (row.status === "collecting") {
    return now - (row.fetched_at || 0) > STATEMENTS_CLAIM_TTL_MS;
  }
  return false;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/* One S2 citations page for an anchor. Returns { ok, total, rows } or
 * { ok: false, throttled } / { ok: false, error }. Retries a 429 twice
 * with growing waits: ingestion runs off path in waitUntil, so it can
 * afford patience the answer path cannot. */
export async function fetchS2Citations(doi, env, fetchImpl) {
  const doFetch = fetchImpl || ((url, opts, ms) => fetchWithTimeout(url, opts, ms));
  const headers = { Accept: "application/json" };
  const key = env && env.SEMANTIC_SCHOLAR_KEY ? String(env.SEMANTIC_SCHOLAR_KEY) : "";
  if (key) headers["x-api-key"] = key;
  const url = S2_BASE + "/paper/DOI:" + encodeURIComponent(doi) +
    "/citations?fields=" + S2_FIELDS + "&limit=1000";
  const waits = [0, 2000, 5000];
  for (let attempt = 0; attempt < waits.length; attempt++) {
    if (waits[attempt]) await sleep(waits[attempt]);
    let res = null;
    try {
      res = await doFetch(url, { headers }, 12000);
    } catch (e) {
      if (attempt === waits.length - 1) return { ok: false, error: safeErr(e) };
      continue;
    }
    if (res && res.status === 429) {
      if (attempt === waits.length - 1) return { ok: false, throttled: true };
      continue;
    }
    if (!res || !res.ok) {
      return { ok: false, error: "s2 http " + (res ? res.status : "no response") };
    }
    let j = null;
    try { j = await res.json(); } catch { return { ok: false, error: "s2 bad json" }; }
    const rows = Array.isArray(j && j.data) ? j.data : [];
    /* The citations response carries no total, so the count of citations
     * S2 lists for the anchor comes from the paper record instead (see
     * fetchS2CitationCount). Null here means "page size is all we know". */
    return { ok: true, total: Number(j && j.total) || null, rows };
  }
  return { ok: false, throttled: true };
}

/* The anchor paper's own citationCount from S2, used for the coverage
 * line ("sentences held from N citing papers, of M citations listed").
 * One extra call at ingest time only; failure returns null and the
 * caller falls back to the fetched page size. */
export async function fetchS2CitationCount(doi, env, fetchImpl) {
  const doFetch = fetchImpl || ((url, opts, ms) => fetchWithTimeout(url, opts, ms));
  const headers = { Accept: "application/json" };
  const key = env && env.SEMANTIC_SCHOLAR_KEY ? String(env.SEMANTIC_SCHOLAR_KEY) : "";
  if (key) headers["x-api-key"] = key;
  try {
    const res = await doFetch(S2_BASE + "/paper/DOI:" + encodeURIComponent(doi) + "?fields=citationCount", { headers }, 8000);
    if (!res || !res.ok) return null;
    const j = await res.json();
    const n = Number(j && j.citationCount);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/* Turn one S2 citations payload into storable statement rows. Pure and
 * exported for tests: dedupe identical sentences from the same citing
 * paper, classify each at write time, order influential first then
 * newest citing paper, cap the store per anchor. */
export function shapeStatementRows(doi, payload) {
  const rows = [];
  const seen = new Set();
  const list = Array.isArray(payload && payload.rows) ? payload.rows : [];
  for (const edge of list) {
    const cp = (edge && edge.citingPaper) || {};
    const citingId = String(cp.paperId || (cp.externalIds && cp.externalIds.CorpusId) || "");
    if (!citingId) continue;
    const contexts = Array.isArray(edge.contexts) ? edge.contexts : [];
    const intents = Array.isArray(edge.intents) ? edge.intents.map((i) => String(i || "").toLowerCase()).filter(Boolean) : [];
    contexts.forEach((ctx, idx) => {
      const text = String(ctx || "").replace(/\s+/g, " ").trim();
      if (!text) return;
      const dedupeKey = citingId + "|" + text.toLowerCase();
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      const { stance } = classifyStatement(text, intents);
      rows.push({
        anchor_doi: doi,
        citing_id: citingId,
        ctx_idx: idx,
        citing_doi: cp.externalIds && cp.externalIds.DOI ? String(cp.externalIds.DOI).toLowerCase() : null,
        citing_title: cp.title ? String(cp.title).replace(/\s+/g, " ").trim().slice(0, 400) : null,
        citing_year: Number(cp.year) || null,
        context: text.slice(0, 1200),
        intents,
        influential: edge.isInfluential ? 1 : 0,
        stance,
        section: null,
      });
    });
  }
  rows.sort((a, b) => (b.influential - a.influential) || ((b.citing_year || 0) - (a.citing_year || 0)));
  if (rows.length <= STATEMENTS_PER_ANCHOR_CAP) return rows;
  /* The cap keeps stance balance (evening wave Dec 16, item 5).
   * Selection used to take the sorted head, so a heavily cited
   * paper with 130 influential mentioning sentences dropped its
   * one older contradicting sentence before counting ever saw it.
   * Now the cap is dealt round robin across the three stances,
   * contradicting first, then supporting, then mentioning, each
   * stance queue keeping the influential then newest order. Room
   * is reserved for contradicting and supporting rows before
   * mentioning rows fill what is left, plentiful stances share
   * the cap evenly, and scarce stances keep every row they have.
   * The kept set then sorts back to influential first for the
   * reader, so only selection changed, never presentation order. */
  const queues = { contradicting: [], supporting: [], mentioning: [] };
  for (const r of rows) (queues[r.stance] || queues.mentioning).push(r);
  const kept = [];
  while (kept.length < STATEMENTS_PER_ANCHOR_CAP) {
    let dealt = false;
    for (const stance of ["contradicting", "supporting", "mentioning"]) {
      if (kept.length >= STATEMENTS_PER_ANCHOR_CAP) break;
      const next = queues[stance].shift();
      if (next) { kept.push(next); dealt = true; }
    }
    if (!dealt) break;
  }
  kept.sort((a, b) => (b.influential - a.influential) || ((b.citing_year || 0) - (a.citing_year || 0)));
  return kept;
}

/* Ingest one anchor DOI end to end. Safe to call concurrently for
 * different DOIs, and now safe for the same DOI too (evening wave
 * Dec 16, item 11). The claim used to be an unconditional upsert,
 * so two runs that both passed the needsIngest recheck before
 * either claim landed both fetched, and the slower Semantic
 * Scholar answer won no matter how old it was. The claim is now
 * one conditional upsert that only lands while the row still
 * needs ingest, judged by the same rule needsIngest applies: a
 * ready or empty row past the fresh window, a throttled or error
 * row whose retry time has come, or a collecting claim past its
 * lease. The claim stamp is fetched_at, the existing timestamp
 * column the claim already wrote; the schema carries no separate
 * stamp column and none is added. Every settle write carries the
 * stamp and only lands while the row still reads collecting with
 * that exact stamp, so a run whose lease was reclaimed and
 * settled by a newer run refuses to settle over it, on the ready
 * path and the error path alike. opts.force is the explicit
 * refresh path for internal callers: it may reclaim a settled or
 * waiting row early, but it still cannot steal a live claim. */
export async function ingestAnchor(env, doi, opts = {}) {
  if (!env || !env.DB) return { doi, status: "unavailable" };
  await ensureStatementTables(env);
  const claimStamp = Date.now();
  const claimCondition = opts.force
    ? "(statement_ingest.status <> 'collecting' OR ?2 - statement_ingest.fetched_at > ?4)"
    : "((statement_ingest.status IN ('ready', 'empty') AND ?2 - statement_ingest.fetched_at > ?3) " +
      "OR (statement_ingest.status IN ('throttled', 'error') AND ?2 >= statement_ingest.next_try) " +
      "OR (statement_ingest.status = 'collecting' AND ?2 - statement_ingest.fetched_at > ?4))";
  let claimed = false;
  try {
    const claim = await env.DB.prepare(
      "INSERT INTO statement_ingest (anchor_doi, status, fetched_at, next_try) VALUES (?1, 'collecting', ?2, 0) " +
      "ON CONFLICT(anchor_doi) DO UPDATE SET status = 'collecting', fetched_at = excluded.fetched_at " +
      "WHERE " + claimCondition
    ).bind(doi, claimStamp, STATEMENTS_FRESH_MS, STATEMENTS_CLAIM_TTL_MS).run();
    claimed = !claim || !claim.meta || claim.meta.changes !== 0;
  } catch (e) {
    console.error("statements claim failed:", safeErr(e));
    return { doi, status: "error" };
  }
  if (!claimed) {
    let status = "collecting";
    try {
      const row = await env.DB.prepare(
        "SELECT status FROM statement_ingest WHERE anchor_doi = ?1"
      ).bind(doi).first();
      if (row && row.status) status = row.status;
    } catch {}
    return { doi, status, skipped: true };
  }
  const payload = await fetchS2Citations(doi, env, opts.fetchImpl);
  const doneAt = Date.now();
  if (!payload.ok) {
    const status = payload.throttled ? "throttled" : "error";
    let settled = false;
    try {
      const write = await env.DB.prepare(
        "UPDATE statement_ingest SET status = ?1, next_try = ?2, error = ?3 " +
        "WHERE anchor_doi = ?4 AND status = 'collecting' AND fetched_at = ?5"
      ).bind(status, doneAt + STATEMENTS_THROTTLE_RETRY_MS, payload.throttled ? "s2 429" : String(payload.error || "error"), doi, claimStamp).run();
      settled = !write || !write.meta || write.meta.changes !== 0;
    } catch {}
    return { doi, status: settled ? status : "superseded" };
  }
  const rows = shapeStatementRows(doi, payload);
  /* The evidence event log's before picture (propagation slice
   * one, 2026-11-29): the counts the store holds for this anchor
   * right before this settle replaces them. A settle that moves
   * the claim state those counts derive records one event, so the
   * Desk can say what changed while the user was away. A settle
   * that changes nothing records nothing, which is what makes a
   * replayed settle safe. Read failures leave the zero baseline,
   * the same picture an empty store gives the checker. */
  const beforeCounts = { supporting: 0, contradicting: 0, mentioning: 0 };
  try {
    const existing = await env.DB.prepare(
      "SELECT stance, COUNT(*) AS n FROM citation_statements WHERE anchor_doi = ?1 GROUP BY stance"
    ).bind(doi).all();
    for (const r of (existing && existing.results) || []) {
      if (beforeCounts[r.stance] != null) beforeCounts[r.stance] = Number(r.n) || 0;
    }
  } catch {}
  /* The ready state is written BEFORE the citationCount leg: if the
   * runner is cut after this point, the anchor is already served and
   * only the coverage total is approximate until the next refresh. */
  let citationsSeen = payload.total != null ? payload.total : payload.rows.length;
  /* The swap is one D1 batch: delete, inserts, and the ready
   * update land together or not at all (item 11). The delete used
   * to run on its own first, so a failed insert left zero rows and
   * an error status where held evidence had been serving verdicts.
   * Every statement in the batch also carries the claim stamp
   * guard, so a superseded run deletes and inserts nothing even
   * though its batch still executes. The ready update runs last
   * inside the batch because it is the write that moves the row
   * off the claim stamp the earlier guards check. */
  const stampGuard =
    "EXISTS (SELECT 1 FROM statement_ingest WHERE anchor_doi = ?1 " +
    "AND status = 'collecting' AND fetched_at = ?2)";
  try {
    const batch = [
      env.DB.prepare(
        "DELETE FROM citation_statements WHERE anchor_doi = ?1 AND " + stampGuard
      ).bind(doi, claimStamp),
    ];
    const stmt = env.DB.prepare(
      "INSERT OR REPLACE INTO citation_statements (anchor_doi, citing_id, ctx_idx, citing_doi, citing_title, citing_year, context, intents, influential, stance, section) " +
      "SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11 " +
      "WHERE EXISTS (SELECT 1 FROM statement_ingest WHERE anchor_doi = ?1 " +
      "AND status = 'collecting' AND fetched_at = ?12)"
    );
    for (const r of rows) {
      batch.push(stmt.bind(
        r.anchor_doi, r.citing_id, r.ctx_idx, r.citing_doi, r.citing_title, r.citing_year,
        r.context, JSON.stringify(r.intents), r.influential, r.stance, r.section, claimStamp
      ));
    }
    batch.push(env.DB.prepare(
      "UPDATE statement_ingest SET status = ?1, fetched_at = ?2, next_try = 0, citations_seen = ?3, statements_kept = ?4, error = NULL " +
      "WHERE anchor_doi = ?5 AND status = 'collecting' AND fetched_at = ?6"
    ).bind(rows.length ? "ready" : "empty", doneAt, citationsSeen, rows.length, doi, claimStamp));
    const results = await env.DB.batch(batch);
    const readyWrite = Array.isArray(results) ? results[results.length - 1] : null;
    if (readyWrite && readyWrite.meta && readyWrite.meta.changes === 0) {
      return { doi, status: "superseded" };
    }
  } catch (e) {
    console.error("statements store failed:", safeErr(e));
    try {
      await env.DB.prepare(
        "UPDATE statement_ingest SET status = 'error', next_try = ?1, error = ?2 " +
        "WHERE anchor_doi = ?3 AND status = 'collecting' AND fetched_at = ?4"
      ).bind(doneAt + STATEMENTS_THROTTLE_RETRY_MS, safeErr(e), doi, claimStamp).run();
    } catch {}
    return { doi, status: "error" };
  }
  /* Record the move, if this settle made one. The recorder
   * compares the derived states itself and swallows its own
   * failures, so this line can never fail an ingestion. */
  const afterCounts = { supporting: 0, contradicting: 0, mentioning: 0 };
  for (const r of rows) if (afterCounts[r.stance] != null) afterCounts[r.stance]++;
  await recordClaimEvidenceChange(env, {
    doi,
    before: { counts: beforeCounts },
    after: { counts: afterCounts },
    changedAt: doneAt,
  });
  const listed = await fetchS2CitationCount(doi, env, opts.fetchImpl);
  if (listed != null) {
    citationsSeen = listed;
    try {
      await env.DB.prepare(
        "UPDATE statement_ingest SET citations_seen = ?1 WHERE anchor_doi = ?2 AND fetched_at = ?3"
      ).bind(listed, doi, doneAt).run();
    } catch {}
  }
  return { doi, status: rows.length ? "ready" : "empty", kept: rows.length, total: citationsSeen };
}

/* Read the store for a set of DOIs. Returns, per DOI: the ingest state
 * plus up to STATEMENTS_RESPONSE_CAP statements and our own counts over
 * everything held (counts describe the full stored set, not the page). */
export async function readStatements(env, dois, now = Date.now()) {
  const out = {};
  if (!env || !env.DB || !dois.length) {
    for (const doi of dois) out[doi] = { status: "unavailable", counts: null, citingPapers: 0, totalCitations: 0, kept: 0, items: [] };
    return out;
  }
  await ensureStatementTables(env);
  const placeholders = dois.map((_, i) => "?" + (i + 1)).join(",");
  let ingestRows = [];
  let stmtRows = [];
  try {
    const a = await env.DB.prepare(
      `SELECT anchor_doi, status, fetched_at, next_try, citations_seen, statements_kept FROM statement_ingest WHERE anchor_doi IN (${placeholders})`
    ).bind(...dois).all();
    ingestRows = (a && a.results) || [];
    const b = await env.DB.prepare(
      `SELECT anchor_doi, citing_id, citing_doi, citing_title, citing_year, context, intents, influential, stance, section FROM citation_statements WHERE anchor_doi IN (${placeholders}) ORDER BY influential DESC, citing_year DESC`
    ).bind(...dois).all();
    stmtRows = (b && b.results) || [];
  } catch (e) {
    console.error("statements read failed:", safeErr(e));
    for (const doi of dois) out[doi] = { status: "unavailable", counts: null, citingPapers: 0, totalCitations: 0, kept: 0, items: [] };
    return out;
  }
  const ingestBy = new Map(ingestRows.map((r) => [r.anchor_doi, r]));
  const itemsBy = new Map();
  for (const r of stmtRows) {
    if (!itemsBy.has(r.anchor_doi)) itemsBy.set(r.anchor_doi, []);
    itemsBy.get(r.anchor_doi).push(r);
  }
  for (const doi of dois) {
    const ing = ingestBy.get(doi) || null;
    const all = itemsBy.get(doi) || [];
    const counts = { supporting: 0, contradicting: 0, mentioning: 0 };
    for (const r of all) if (counts[r.stance] != null) counts[r.stance]++;
    const citingPapers = new Set(all.map((r) => r.citing_id)).size;
    /* The page holds one sentence of each counted stance when the
     * store holds one (afternoon wave Dec 16, lane G). Counts cover
     * the full stored set while the page is capped, so a lone
     * supporting sentence past the cap left a supported verdict
     * with no supporting sentence anywhere the reader could see.
     * The swap takes the last page slot whose stance still has
     * another sentence on the page, so the influential first order
     * otherwise stands. */
    const page = all.slice(0, STATEMENTS_RESPONSE_CAP);
    for (const stance of ["supporting", "contradicting", "mentioning"]) {
      if (!counts[stance] || page.some((r) => r.stance === stance)) continue;
      const held = all.find((r) => r.stance === stance);
      if (!held) continue;
      for (let i = page.length - 1; i >= 0; i--) {
        if (page.filter((r) => r.stance === page[i].stance).length > 1) {
          page[i] = held;
          break;
        }
      }
    }
    const items = page.map((r) => {
      let intents = [];
      try { intents = JSON.parse(r.intents || "[]"); } catch {}
      return {
        sentence: r.context,
        stance: r.stance,
        intents,
        influential: Boolean(r.influential),
        section: r.section || null,
        citing: { title: r.citing_title || null, year: r.citing_year || null, doi: r.citing_doi || null },
      };
    });
    let status;
    if (!ing) status = "collecting";
    else if (ing.status === "ready") status = "ready";
    else if (ing.status === "empty") status = "empty";
    else if (ing.status === "collecting") status = "collecting";
    else status = "collecting"; /* throttled or error: a retry is due or running */
    /* A ready or empty row past the fresh window reads collecting
     * with its held rows still served (afternoon wave Dec 16, lane
     * G). Both endpoints schedule ingestion only for a collecting
     * read, so an aged row that kept reading ready never refreshed
     * and its counts froze at first ingest. The waitUntil runner
     * rechecks needsIngest before it runs, and a fresh row keeps
     * its settled status, so nothing churns inside the window.
     * The stale flag names why a held set reads collecting. */
    const stale = Boolean(ing) &&
      (ing.status === "ready" || ing.status === "empty") &&
      now - (Number(ing.fetched_at) || 0) > STATEMENTS_FRESH_MS;
    if (stale) status = "collecting";
    out[doi] = {
      status,
      ...(stale ? { stale: true } : {}),
      counts: all.length ? counts : null,
      citingPapers: all.length ? citingPapers : 0,
      totalCitations: ing ? Number(ing.citations_seen) || 0 : 0,
      kept: ing ? Number(ing.statements_kept) || 0 : all.length,
      fetchedAt: ing ? Number(ing.fetched_at) || null : null,
      items,
    };
  }
  return out;
}

import {
  corsHeaders, readOriginAllowed, requireTrustedOrigin, readJsonBody, clientIp, privacyKey,
} from "../lib/http.js";
import { checkRateLimit } from "../lib/rateLimit.js";
import { safeErr, jsonOk, jsonError, clampText } from "../lib/resilience.js";
import {
  normalizeDoi, readStatements, needsIngest, ingestAnchor,
  ensureStatementTables, INGEST_PER_REQUEST_CAP,
} from "../lib/statements.js";
import { checkSequence, normalizeKind } from "../lib/stepcheck.mjs";

// Step checking (2026-11-29, Broken Line wave one integration).
// POST /api/stepcheck { steps: [...] }
//
// The thin server endpoint the derivation surface's claim mode calls.
// The checker itself (functions/lib/stepcheck.mjs) is pure and shared:
// algebra lines are deterministic and the surface also runs them in
// the page, but claim steps read their evidence here, from the
// statements store in D1, so a browser never holds citation evidence
// it could invent. This endpoint reads D1 only on the request path;
// DOIs the store cannot serve yet are ingested in waitUntil, off
// path, exactly as /api/statements schedules them.
//
// Failures are quiet by design, same as /api/statements: an error
// returns an empty result set, which the surface renders as cannot
// check, never as an error state and never as a pass.

const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60000;
const MAX_STEPS = 50;
/* The result list is bounded on its own. The body cap alone
 * let twenty thousand empty steps inside 64 kilobytes come
 * back as over three megabytes of per step results. Two
 * hundred matches the working cap the surface keeps, and the
 * answer names the true submitted count beside a results
 * truncated flag, so the bound is never silent
 * (functionality wave Dec 30, lane B). */
const MAX_RESULTS = 200;

/* Only written words are words. clampText coerces, so an object
 * justification used to arrive as the text [object Object] and
 * pass the gate that requires a recorded reason. A field that
 * is present but not text makes the whole step unreadable, and
 * the caller answers it cannot check in its own position
 * instead of dropping it (morning wave Dec 16, lane C). */
function textField(value, max) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null;
  return clampText(value, max);
}

function cleanStep(raw, idx) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const kind = textField(raw.kind, 60);
  const statement = textField(raw.statement, 4000);
  const justification = textField(raw.justification, 4000);
  if (kind === null || statement === null || justification === null) return null;
  const step = {
    kind: kind || "algebra line",
    statement,
    justification,
    position: idx + 1,
  };
  if (typeof raw.id === "string" || typeof raw.id === "number") step.id = raw.id;
  if (raw.source !== undefined && raw.source !== null) {
    if (typeof raw.source !== "object" || Array.isArray(raw.source)) return null;
    const doi = textField(raw.source.doi, 300);
    const title = textField(raw.source.title, 500);
    if (doi === null || title === null) return null;
    step.source = {
      doi: normalizeDoi(doi) || doi,
      title,
    };
  }
  return step;
}

function unreadableResult(idx) {
  return {
    state: "cannot check",
    method: "none",
    rule: null,
    reason: "This step could not be read, so it cannot be checked.",
    position: idx + 1,
  };
}

function pastCapResult(idx) {
  return {
    state: "cannot check",
    method: "none",
    rule: null,
    reason: "This step was past the checker limit of " + MAX_STEPS +
      " steps in one request, so it was not checked.",
    position: idx + 1,
  };
}

export async function onRequest(context) {
  const { request, env } = context;
  const cors = corsHeaders(request, env, { methods: "POST, OPTIONS" });
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method !== "POST") {
    return jsonError(405, "method_not_allowed", "Method not allowed.", cors);
  }
  if (!readOriginAllowed(request, env)) {
    return jsonError(403, "origin_not_allowed", "Origin not allowed.", cors);
  }
  const rlKey = await privacyKey("stepcheck-ip", clientIp(request), env);
  if (!(await checkRateLimit(env, rlKey, RATE_LIMIT, RATE_WINDOW_MS))) {
    return jsonError(429, "rate_limited", "Too many requests. Please wait a moment and try again.", {
      ...cors, "Retry-After": "30",
    });
  }
  let submittedSteps = 0;
  try {
    const parsed = await readJsonBody(request, cors, 64 * 1024);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body || {};
    const rawSteps = Array.isArray(body.steps) ? body.steps : [];
    submittedSteps = rawSteps.length;
    /* One result per submitted step, in position, up to the
     * result bound above. The endpoint used to slice to the cap
     * and filter out unreadable steps, so results silently
     * shifted against the steps sent and the cap was never
     * named (evening wave Dec 15, low family). Readable steps
     * inside the cap are checked as one sequence exactly as
     * before; unreadable steps and steps past the cap answer
     * cannot check in their own positions. Past the result
     * bound the submitted count and the results truncated flag
     * name what was left out. */
    const cleaned = rawSteps.map((raw, idx) =>
      idx < MAX_STEPS ? cleanStep(raw, idx) : null);
    /* An unreadable step stays in the sequence as a placeholder
     * of a different kind, so it breaks algebra adjacency exactly
     * as it sits between the lines around it. Filtering it out
     * used to judge the next algebra line against a line further
     * up, across a step nobody could read. Its own answer is
     * still the unreadable answer in its own position below
     * (evening wave Dec 19, item M6). */
    const steps = cleaned
      .slice(0, MAX_STEPS)
      .map((step, idx) => step || {
        kind: "unreadable step", statement: "", justification: "", position: idx + 1,
      });

    /* Evidence is collected only for a claim with words written.
     * An algebra step, a step of any other kind, or an empty
     * claim carrying a DOI gets no evidence read and no
     * ingestion, so a DOI alone is not a lever on the citation
     * store (evening wave Dec 19, item M7). */
    const dois = [];
    const seen = new Set();
    for (const step of steps) {
      if (normalizeKind(step.kind) !== "claim against a paper") continue;
      if (!step.statement.trim()) continue;
      const doi = step.source ? normalizeDoi(step.source.doi) : null;
      if (doi && !seen.has(doi)) { seen.add(doi); dois.push(doi); }
    }

    const statements = dois.length ? await readStatements(env, dois) : {};
    const evidence = {};
    for (const doi of dois) {
      evidence[doi] = statements[doi] || { status: "unavailable", counts: null, items: [] };
    }

    const { results: checked } = checkSequence(steps, { statements: evidence });
    const results = [];
    rawSteps.slice(0, MAX_RESULTS).forEach((raw, idx) => {
      if (idx >= MAX_STEPS) {
        results.push(pastCapResult(idx));
      } else if (!cleaned[idx]) {
        results.push(unreadableResult(idx));
      } else {
        results.push({ ...checked[idx], position: idx + 1 });
      }
    });

    /* Schedule ingestion for whatever the store cannot serve yet,
     * off path, capped per request. Ingestion writes and spends
     * the citation budget, so it sits behind the trusted origin
     * gate for writes, while the evidence read above stays on
     * the read gate. A caller with no Origin can read what is
     * held for a written claim, and cannot start collection. */
    if (env && env.DB && dois.length && requireTrustedOrigin(request, env)) {
      const due = dois.filter((doi) => evidence[doi] && evidence[doi].status === "collecting")
        .slice(0, INGEST_PER_REQUEST_CAP);
      if (due.length && typeof context.waitUntil === "function") {
        context.waitUntil((async () => {
          await ensureStatementTables(env);
          for (const doi of due) {
            try {
              const rows = await env.DB.prepare(
                "SELECT status, fetched_at, next_try FROM statement_ingest WHERE anchor_doi = ?1"
              ).bind(doi).first();
              if (!needsIngest(rows, Date.now())) continue;
              await ingestAnchor(env, doi);
            } catch (e) {
              console.error("stepcheck ingest scheduling failed:", safeErr(e));
            }
            await new Promise((r) => setTimeout(r, 700));
          }
        })());
      }
    }

    return jsonOk({
      results,
      evidence,
      stepLimit: MAX_STEPS,
      submittedSteps,
      truncated: submittedSteps > MAX_STEPS,
      resultsTruncated: submittedSteps > MAX_RESULTS,
    }, cors);
  } catch (e) {
    console.error("Cerebrum stepcheck endpoint error:", safeErr(e));
    /* Never a 500. When the submitted count is known, every
     * submitted step still answers cannot check in position;
     * before the body is read there is nothing to align to. */
    const results = Array.from({ length: Math.min(submittedSteps, MAX_RESULTS) }, (_, idx) =>
      idx < MAX_STEPS ? unreadableResult(idx) : pastCapResult(idx));
    return jsonOk({
      results,
      evidence: {},
      stepLimit: MAX_STEPS,
      submittedSteps,
      truncated: submittedSteps > MAX_STEPS,
      resultsTruncated: submittedSteps > MAX_RESULTS,
    }, cors);
  }
}

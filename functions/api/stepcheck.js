import { corsHeaders, readOriginAllowed, readJsonBody, clientIp, privacyKey } from "../lib/http.js";
import { checkRateLimit } from "../lib/rateLimit.js";
import { safeErr, jsonOk, jsonError, clampText } from "../lib/resilience.js";
import {
  normalizeDoi, readStatements, needsIngest, ingestAnchor,
  ensureStatementTables, INGEST_PER_REQUEST_CAP,
} from "../lib/statements.js";
import { checkSequence } from "../lib/stepcheck.mjs";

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

function cleanStep(raw, idx) {
  if (!raw || typeof raw !== "object") return null;
  const step = {
    kind: clampText(raw.kind, 60) || "algebra line",
    statement: clampText(raw.statement, 4000),
    justification: clampText(raw.justification, 4000),
    position: idx + 1,
  };
  if (raw.source && typeof raw.source === "object") {
    step.source = {
      doi: normalizeDoi(clampText(raw.source.doi, 300)) || clampText(raw.source.doi, 300),
      title: clampText(raw.source.title, 500),
    };
  }
  return step;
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
  try {
    const parsed = await readJsonBody(request, cors, 64 * 1024);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body || {};
    const rawSteps = Array.isArray(body.steps) ? body.steps : [];
    const steps = rawSteps.slice(0, MAX_STEPS).map(cleanStep).filter(Boolean);

    const dois = [];
    const seen = new Set();
    for (const step of steps) {
      const doi = step.source ? normalizeDoi(step.source.doi) : null;
      if (doi && !seen.has(doi)) { seen.add(doi); dois.push(doi); }
    }

    const statements = dois.length ? await readStatements(env, dois) : {};
    const evidence = {};
    for (const doi of dois) {
      evidence[doi] = statements[doi] || { status: "unavailable", counts: null, items: [] };
    }

    const { results } = checkSequence(steps, { statements: evidence });

    /* Schedule ingestion for whatever the store cannot serve yet,
     * off path, capped per request, same discipline as statements. */
    if (env && env.DB && dois.length) {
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

    return jsonOk({ results, evidence }, cors);
  } catch (e) {
    console.error("Cerebrum stepcheck endpoint error:", safeErr(e));
    // Never a 500: missing results render as cannot check on the surface.
    return jsonOk({ results: [], evidence: {} }, cors);
  }
}

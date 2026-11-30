import { corsHeaders, readOriginAllowed, readJsonBody, clientIp, privacyKey } from "../lib/http.js";
import { checkRateLimit } from "../lib/rateLimit.js";
import { safeErr, jsonOk, jsonError, clampText } from "../lib/resilience.js";
import { normalizeDoi } from "../lib/statements.js";
import { readEvents, EVIDENCE_EVENTS_RESPONSE_CAP } from "../lib/events.js";

// Evidence change events per paper (2026-11-29, propagation
// slice one). GET /api/events?dois=<doi1,doi2>&since=<epoch ms>
// or POST {dois: [...], since: <epoch ms>}
//
// Serves the event log built by functions/lib/events.js: the
// recorded moments when a paper's claim evidence changed state
// or its retraction verdict moved, each with its before, its
// after, the counts or notices it rests on, and the date the
// evidence changed. The Desk reads it to tell the user what
// changed while they were away. This endpoint READS D1 only,
// exactly like /api/statements, and failures are silent by the
// same design: a missing log renders as no news, never an error
// state and never invented news.

const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60000;
const MAX_DOIS = 20;

export async function onRequest(context) {
  const { request, env } = context;
  const cors = corsHeaders(request, env);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method !== "GET" && request.method !== "POST") {
    return jsonError(405, "method_not_allowed", "Method not allowed.", cors);
  }
  if (!readOriginAllowed(request, env)) {
    return jsonError(403, "origin_not_allowed", "Origin not allowed.", cors);
  }
  const rlKey = await privacyKey("events-ip", clientIp(request), env);
  if (!(await checkRateLimit(env, rlKey, RATE_LIMIT, RATE_WINDOW_MS))) {
    return jsonError(429, "rate_limited", "Too many requests. Please wait a moment and try again.", {
      ...cors, "Retry-After": "30",
    });
  }
  try {
    let rawDois = [];
    let since = 0;
    if (request.method === "GET") {
      const url = new URL(request.url);
      const q = clampText(url.searchParams.get("dois"), 4000);
      rawDois = String(q || "").split(",").map((s) => s.trim()).filter(Boolean);
      since = Number(url.searchParams.get("since")) || 0;
    } else {
      const parsed = await readJsonBody(request, cors, 64 * 1024);
      if (!parsed.ok) return parsed.response;
      const body = parsed.body;
      rawDois = Array.isArray(body && body.dois) ? body.dois.map((s) => String(s || "").trim()).filter(Boolean) : [];
      since = Number(body && body.since) || 0;
    }

    const dois = [];
    const seen = new Set();
    for (const raw of rawDois) {
      const doi = normalizeDoi(raw);
      if (doi && !seen.has(doi)) { seen.add(doi); dois.push(doi); }
      if (dois.length >= MAX_DOIS) break;
    }

    const events = await readEvents(env, dois, since, EVIDENCE_EVENTS_RESPONSE_CAP);
    return jsonOk({ events }, cors);
  } catch (e) {
    console.error("Cerebrum events endpoint error:", safeErr(e));
    // Never a 500: a missing log renders as no news on the Desk.
    return jsonOk({ events: [] }, cors);
  }
}

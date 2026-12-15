/**
 * Canonical-host middleware.
 *
 * THE PROBLEM THIS SOLVES
 * The site is served on askcerebrum.org, but Cloudflare Pages also serves
 * every deployment on its *.pages.dev origin (e.g. cerebrum-2pz.pages.dev)
 * with no redirect and no noindex. The full site — same content, same
 * canonical tags — is reachable on two hosts, which splits ranking signals
 * and crawl budget between them. Canonical tags mitigate; they do not fix.
 *
 * This middleware redirects every request whose hostname is not the
 * canonical one, preserving path and query: 301 for GET and HEAD, and
 * 308 for every other method, because a 301 can let a client rewrite a
 * POST into a GET and drop its body while a 308 guarantees the method
 * and body survive the redirect (2026-10-20). Local development
 * hostnames (localhost, 127.0.0.1, ::1) are left alone so
 * `wrangler pages dev` keeps working.
 *
 * Safety properties (all covered by tests/seo-host-redirect.mjs):
 * - No redirect loops: the target is always the canonical host, and a
 *   request already on the canonical host is never redirected.
 * - /api/* on the canonical host passes straight through to the function
 *   handlers (context.next()); only the host redirect can reroute it.
 * - Static assets are unaffected on the canonical host: the middleware
 *   calls context.next() and Pages serves them normally.
 *
 * NOTE: this also redirects *.pages.dev preview deployments to production.
 * That is deliberate — previews were the duplicate-host problem.
 */

import { getRequestId, jsonLog } from "./lib/requestLog.js";
import { corsHeaders, withBaselineSecurityHeaders } from "./lib/http.js";

/* Converged error shape (2026-12-15): ok false, a stable code, and the
 * plain message at top level, with the error string kept byte for byte
 * for clients that already read it. */
const errRes = (message, status, code, headers) =>
  new Response(JSON.stringify({ ok: false, error: message, code, message }), { status, headers });

/* HEAD is GET with no body (RFC 9110). The API handlers only branch on
 * GET and POST, so a HEAD used to fall into their method refusal and
 * answer 405 on routes that plainly support GET. The middleware runs
 * the GET instead, through every origin, session, and rate gate the
 * GET meets, then strips the body here. Nothing is bypassed: a HEAD
 * costs exactly what the GET costs and learns exactly its headers.
 * JSON and text bodies are counted so Content-Length stays the length
 * the GET would have sent, never a misleading zero. Any other body is
 * cancelled unread and keeps whatever length the handler declared. */
async function headResponse(res) {
  let headers = res.headers;
  const stamp = (h) => {
    const allowMethods = h.get("Access-Control-Allow-Methods") || "";
    const lists = (name) => new RegExp("(^|,)\\s*" + name + "\\s*(,|$)").test(allowMethods);
    if (lists("GET") && !lists("HEAD")) {
      const withHead = allowMethods + ", HEAD";
      h.set("Access-Control-Allow-Methods", withHead);
      const allow = h.get("Allow");
      if (!allow) h.set("Allow", withHead);
      else if (!/(^|,)\s*HEAD\s*(,|$)/.test(allow)) h.set("Allow", allow + ", HEAD");
    }
  };
  try { stamp(headers); } catch { headers = new Headers(res.headers); stamp(headers); }
  const type = headers.get("Content-Type") || "";
  if (res.body && (type.includes("application/json") || type.startsWith("text/"))) {
    try {
      const buf = await res.arrayBuffer();
      try { headers.set("Content-Length", String(buf.byteLength)); }
      catch { headers = new Headers(headers); headers.set("Content-Length", String(buf.byteLength)); }
    } catch { /* a body that cannot be read keeps its declared length */ }
  } else if (res.body) {
    try { await res.body.cancel(); } catch { /* already gone */ }
  }
  return new Response(null, { status: res.status, statusText: res.statusText, headers });
}

const CANONICAL_HOST = "askcerebrum.org";
const DEV_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export async function onRequest(context) {
  // Nuance #30 — one request ID per request, generated centrally. A
  // client-supplied X-Request-ID wins (validated); otherwise we mint one.
  // It is stashed on context.data so route handlers log with the SAME id
  // instead of minting their own, and stamped on every response —
  // redirects, API routes, and static assets alike.
  const requestId = getRequestId(context.request);
  if (!context.data) context.data = {};
  context.data.requestId = requestId;
  const t0 = Date.now();
  const withId = (res) => {
    try {
      res.headers.set("X-Request-ID", requestId);
    } catch {
      // Immutable headers (e.g. a route's own redirect) — the id is still
      // in the logs; don't break the response to stamp it.
    }
    // Baseline security headers ride the same stamp. public/_headers
    // covers static responses only; Pages does not apply it to function
    // responses (proven against production 2026-11-29), so without this
    // every API response lacked HSTS and the one server rendered HTML
    // surface, the public record page, carried no security headers at
    // all. The helper only fills gaps, so a handler's own values win.
    return withBaselineSecurityHeaders(res);
  };
  let url;
  try {
    url = new URL(context.request.url);
  } catch {
    // Unparseable URL: do not invent a redirect, just continue.
    return withId(await context.next());
  }
  const host = url.hostname.toLowerCase();
  const method = context.request.method || "GET";
  const path = url.pathname;
  if (host !== CANONICAL_HOST && !DEV_HOSTS.has(host)) {
    const target = `https://${CANONICAL_HOST}${url.pathname}${url.search}`;
    // Method preserving status (2026-10-20): GET and HEAD keep 301,
    // since they carry no body and 301 is the long standing canonical
    // signal for them. Every other method gets 308, which guarantees
    // the redirected request keeps its method and body instead of
    // being rewritten into a GET with the body dropped.
    const status = method === "GET" || method === "HEAD" ? 301 : 308;
    jsonLog("info", "redirect_canonical", { requestId, method, path, from: host });
    // Built manually (not Response.redirect) so the headers stay mutable
    // and the request id rides along on the redirect too.
    return withId(new Response(null, { status, headers: { location: target } }));
  }
  jsonLog("info", "request_start", { requestId, method, path });
  const isApi = path.startsWith("/api/");
  // API HEAD runs as GET and loses its body below. Paths outside the
  // API keep the platform handler, which already knows HEAD for static
  // assets, and the canonical redirect above already answers HEAD.
  const isHead = isApi && method === "HEAD";
  let res;
  try {
    res = isHead
      ? await context.next(new Request(context.request, { method: "GET" }))
      : await context.next();
  } catch (e) {
    jsonLog("error", "request_error", {
      requestId, method, path,
      ms: Date.now() - t0,
      error: String((e && e.message) || e).slice(0, 200),
    });
    // API callers parse JSON. An uncaught handler throw must not leave
    // as the platform HTML error page. Non API paths keep the old
    // behavior and rethrow untouched.
    if (!isApi) throw e;
    res = errRes("Something went wrong. Please try again.", 500, "internal_error", corsHeaders(context.request, context.env));
  }
  jsonLog("info", "request_end", { requestId, method, path, status: res.status, ms: Date.now() - t0 });
  // Unknown API paths fall through to the static HTML 404. Convert only
  // that shape. A handler that returns its own 404 JSON passes through.
  // A 405 must carry Allow. Handlers build CORS with the exact methods
  // the route accepts, so the stamp copies Access-Control-Allow-Methods
  // rather than restating the list at every 405 site. A handler that
  // set its own Allow (mcp) keeps it.
  if (isApi && res.status === 405 && !res.headers.get("Allow")) {
    const allow = res.headers.get("Access-Control-Allow-Methods");
    if (allow) {
      try { res.headers.set("Allow", allow); } catch { /* immutable headers, response matters more */ }
    }
  }
  if (isApi && res.status === 404 && (res.headers.get("Content-Type") || "").includes("text/html")) {
    res = errRes("That endpoint does not exist.", 404, "not_found", corsHeaders(context.request, context.env));
  }
  if (isHead) res = await headResponse(res);
  return withId(res);
}

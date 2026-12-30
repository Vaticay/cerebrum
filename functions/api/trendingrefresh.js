// Manual refresh for the "Trending in Science" feed's D1 cache.
//
// History: this used to be called hourly by a GitHub Actions workflow.
// That cron is gone (Commit 89, see functions/api/trending.js): the
// read endpoint now keeps the cache warm itself with
// stale-while-revalidate, so no external clock is needed. This
// endpoint remains as a protected manual refresh: call it to rebuild
// the cache on demand, and it does the one thing that matters, fetch
// real articles and refresh the cache.
//
// Protected by a shared-secret bearer token (TRENDING_REFRESH_SECRET — set
// as a Cloudflare Pages environment variable, and as a GitHub Actions repo
// secret with the exact same value) so this can't be triggered by anyone
// who stumbles on the URL. It does a real outbound fetch and a database
// write on every call, which is exactly the kind of endpoint that
// shouldn't be left open to the public internet.

import { fetchTrendingFeed } from "../lib/trendingSource.js";
import { enrichTrendingMedia, withEditionTrend } from "./trending.js";
import { sha256Hex, timingSafeEqualHex } from "../lib/authHelpers.js";
import { corsHeaders, errorResponse, tooManyRequests, clientIp, privacyKey } from "../lib/http.js";
import { checkRateLimit } from "../lib/rateLimit.js";

let _tableEnsured = false;
async function ensureTable(env) {
  if (_tableEnsured) return;
  await env.DB.exec(
    "CREATE TABLE IF NOT EXISTS trending_cache (id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL, fetched_at INTEGER NOT NULL)"
  );
  _tableEnsured = true;
}

function json(data, status) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

export async function onRequest(context) {
  const { request, env } = context;

  const cors = corsHeaders(request, env, { methods: "POST, OPTIONS" });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return errorResponse(405, "method_not_allowed", "Method not allowed.", cors);

  // The comparison runs over SHA-256 digests with the shared timing
  // safe equality (2026-11-29), replacing a plain strict equality on
  // the raw secret. The old comment argued a shared deploy secret does
  // not need constant time handling; true enough that this was never
  // the soft spot, but the digest compare costs nothing, removes the
  // early exit timing signal entirely, and keeps the secret itself out
  // of the comparison. Every failure shape is unchanged: a missing
  // header, an unset secret, or a wrong token all get the same 401.
  /* Bearer guesses are rate limited by caller (2026-12-30).
     This endpoint was the one secret gated route with no cap
     at all on attempts. Ten a minute is far above a manual
     refresh and far below a guessing run. */
  const rlKey = await privacyKey("trending-refresh", clientIp(request), env);
  if (!(await checkRateLimit(env, rlKey, 10, 60000))) return tooManyRequests(cors, 60);
  const auth = request.headers.get("Authorization") || "";
  const expected = env.TRENDING_REFRESH_SECRET || "";
  const presented = auth.startsWith("Bearer ") ? auth.slice("Bearer ".length) : "";
  const secretOk = !!expected && !!presented &&
    timingSafeEqualHex(await sha256Hex(presented), await sha256Hex(expected));
  if (!secretOk) {
    return errorResponse(401, "unauthorized", "Unauthorized.", cors);
  }
  if (!env.DB) {
    return errorResponse(500, "unavailable", "Refresh is not available right now.", cors);
  }

  try {
    const feed = await fetchTrendingFeed();
    let items = feed.items;
    if (!items.length) {
      // The source returned nothing usable this run — leave whatever's
      // already cached in place rather than overwriting a good feed with
      // an empty one. The next hourly run gets another try.
      return errorResponse(502, "refresh_failed", "Source returned no usable articles. Existing cache left unchanged.", cors);
    }
    // Same trend history as the read endpoint's own refresh: a manual
    // rebuild must describe its items the same way, or the trend
    // record would reset to first day values on every manual run.
    items = await withEditionTrend(env, items, Date.now());
    // Same enrichment as the read endpoint's own refresh: writing raw
    // items here used to strip every resolved media slot from the cache
    // until the next background cycle put them back.
    items = await enrichTrendingMedia(env, items);
    const payload = JSON.stringify({ items, generatedAt: Date.now(), sourceHealth: feed.sourceHealth });
    await ensureTable(env);
    await env.DB.prepare(
      "INSERT INTO trending_cache (id, payload, fetched_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at"
    ).bind(payload, Date.now()).run();
    return json({ ok: true, count: items.length, generatedAt: Date.now() }, 200);
  } catch (e) {
    console.error("Cerebrum trending-refresh error:", e);
    // The upstream error text stays server-side: e.message can carry
    // provider internals (URLs, keys in query strings, stack frames).
    return errorResponse(502, "refresh_failed", "Refresh failed. Existing cache left unchanged.", cors);
  }
}

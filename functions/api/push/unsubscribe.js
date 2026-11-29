// POST /api/push/unsubscribe — remove a Web Push subscription.
//
// Body: { endpoint?: string }. With an endpoint, removes just that
// browser's subscription; without, removes all of the user's (e.g. the
// "disable on all devices" case). Always 200 — unsubscribing something
// already gone is not an error.

import { corsHeaders, readOriginAllowed, forbiddenOrigin, errorResponse, unauthorized, tooManyRequests, privacyKey } from "../../lib/http.js";
import { getSessionUser } from "../../lib/authHelpers.js";
import { checkRateLimit } from "../../lib/rateLimit.js";
import { PUSH_SUBSCRIPTIONS_DDL, removePushSubscription } from "../../lib/webpush.js";

export async function onRequest(context) {
  const { request, env } = context;
  const cors = corsHeaders(request, env, { methods: "POST, OPTIONS" });
  if (!readOriginAllowed(request, env)) return forbiddenOrigin(cors);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return errorResponse(405, "method_not_allowed", "Method not allowed.", cors);
  if (!env.DB) return errorResponse(503, "unavailable", "Push subscriptions are not available right now.", cors);

  const user = await getSessionUser(request, env).catch(() => null);
  if (!user) return unauthorized(cors);

  const rlKey = await privacyKey("push-unsub", user.id, env);
  if (!(await checkRateLimit(env, rlKey, 20, 60000))) {
    return tooManyRequests(cors, 30);
  }

  let endpoint = null;
  try {
    // Bounded read (2026-11-29), with this endpoint's tolerant contract
    // kept: an absent, malformed, or oversized body still means remove
    // all, exactly as a body that fails to parse did before. What
    // changed is only that an oversized body is no longer buffered
    // whole into worker memory on its way to being ignored.
    const declared = Number(request.headers.get("Content-Length") || 0);
    if (!(declared > 32 * 1024)) {
      const text = await request.text();
      if (new TextEncoder().encode(text).length <= 32 * 1024) {
        const body = JSON.parse(text || "{}");
        if (body && typeof body.endpoint === "string" && body.endpoint.length < 2000) {
          endpoint = body.endpoint;
        }
      }
    }
  } catch { /* no body — remove all */ }

  try {
    await env.DB.exec(PUSH_SUBSCRIPTIONS_DDL);
    await removePushSubscription(env.DB, user.id, endpoint);
  } catch (e) {
    console.error("push unsubscribe failed:", e);
    return errorResponse(500, "remove_failed", "Couldn't remove the subscription.", cors);
  }
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: cors });
}

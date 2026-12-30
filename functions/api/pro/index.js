// /api/pro — the Pro tier.
//
//   GET  /api/pro                              → subscription + quota status for the caller
//   POST /api/pro {action:"create-checkout"}   → Stripe Checkout Session URL (signed in)
//   POST /api/pro {action:"create-portal"}     → Stripe Customer Portal URL (signed in)
//   POST /api/pro {action:"verify-session"}    → close the paid-but-webhook-pending gap
//   POST /api/pro/webhook (+ Stripe-Signature) → Stripe webhook endpoint
//     (the URL configured in the Stripe Dashboard; delegates here — see
//     functions/api/pro/webhook.js — so there is one handler to audit)
//   POST /api/pro {action:"student-request-code"} → 6-digit code to a .edu email (signed in)
//   POST /api/pro {action:"student-verify-code"}  → confirm the code (signed in)
//   POST /api/pro {action:"grant"|"revoke"}   → founder-only lifetime Pro
//   POST /api/pro + Stripe-Signature header    → Stripe webhook (signature is the auth)
//
// Money only moves on Stripe's hosted pages. This endpoint never sees card
// numbers. Billing is inert until the Stripe env vars are set; every paid
// path fails closed with billing_not_configured instead of half-working.

import {
  corsHeaders, requireTrustedOrigin, forbiddenOrigin, errorResponse,
  tooManyRequests, unauthorized, json, readJsonBody, readBodyTextCapped, clientIp, privacyKey,
} from "../../lib/http.js";
import { checkRateLimit } from "../../lib/rateLimit.js";
import { getSessionUser } from "../../lib/authHelpers.js";
import { getTenantSpend } from "../../lib/requestLog.js";
import {
  FREE_AI_ANSWERS_PER_QUOTA_PERIOD, FREE_DOC_READS_PER_QUOTA_PERIOD, FREE_FLOWCHARTS_PER_QUOTA_PERIOD,
  LITE_AI_ANSWERS, LITE_DOC_READS, LITE_FLOWCHARTS,
  FREE_QUOTA_PERIOD_DAYS, periodKey, quotaResetsInMs,
  PRO_PLANS, isValidProPlan, isLiteRow, tierOfRow, capsForTier, tierForCheckoutPlan,
  ensureProTables, getUserProRow, resolveAiGate,
  getDocReads, getFlowchartCount,
  getPeriodUsage,
  verifyStripeWebhookSignature, verifyWebhookSignatureAny, applyStripeEvent, subscriptionTransition,
  normalizeEmail, validateGrantTarget,
  grantLifetimePro, revokeLifetimePro, listLifetimePros,
  stripeRequest, priceIdForPlan, buildCheckoutParams,
  intervalToPlan, subscriptionInterval,
  isStudentEmail, issueStudentCode, checkStudentCode,
  getUsableStudentVerification, consumeStudentVerificationForUser,
} from "../../lib/proEntitlement.js";

function isBillingConfigured(env) {
  return !!(
    env.STRIPE_SECRET_KEY &&
    env.STRIPE_PRICE_MONTHLY &&
    env.STRIPE_PRICE_ANNUAL
  );
}

/* Test mode never touches the real host (2026-12-30). The
   webhook accepted the test endpoint secret on the same URL,
   so a test checkout paid with a fake card granted a real
   tier on the production row, and a test secret key pasted
   into production would have sold fake payments to real
   people. On the canonical host a test key reads as billing
   not configured, a test mode event is acknowledged and
   ignored, and a test mode session grants nothing. A local
   host keeps the whole test path, which is where it belongs. */
function isRealHost(request) {
  try {
    const host = new URL(request.url).hostname.toLowerCase();
    return host === "askcerebrum.org" || host === "www.askcerebrum.org";
  } catch {
    return true;
  }
}
function testKeyOnRealHost(env, request) {
  const key = String((env && env.STRIPE_SECRET_KEY) || "");
  return isRealHost(request) && (key.startsWith("sk_test_") || key.startsWith("rk_test_"));
}
function billingUsable(env, request) {
  return isBillingConfigured(env) && !testKeyOnRealHost(env, request);
}

// Same founder gate as config.js / data.js: the FOUNDER_EMAIL env var is the
// entire allowlist, and the 403 shape is identical for signed-out, wrong-user,
// and unset — not probeable.
async function founderCheck(request, env) {
  const founderEmail = (env.FOUNDER_EMAIL || "").trim().toLowerCase();
  let user = null;
  try { user = await getSessionUser(request, env); } catch { user = null; }
  const isFounder =
    !!user && !!founderEmail &&
    String(user.email || "").trim().toLowerCase() === founderEmail;
  return { isFounder, user };
}

function publicPlans() {
  return {
    monthly: { usd: PRO_PLANS.monthly.usd, interval: "month", label: "Pro Monthly", tier: "pro" },
    annual: { usd: PRO_PLANS.annual.usd, interval: "year", label: "Pro Annual", perMonth: 12, tier: "pro" },
    student: {
      usd: PRO_PLANS.student.usd, interval: "month", label: "Pro Student", tier: "pro",
      couponMonths: PRO_PLANS.student.couponMonths,
      note: "Verified college students only. $7.99/mo for 12 months, then renews at the standard monthly price.",
    },
    // Pro Lite: the middle rung — 10x free usage, metered, none of Pro's perks.
    "lite-monthly": {
      usd: PRO_PLANS["lite-monthly"].usd, interval: "month", label: "Lite Monthly", tier: "lite",
      note: "10x the free usage. Not unlimited — and none of Pro's badge or theme.",
    },
    "lite-annual": {
      usd: PRO_PLANS["lite-annual"].usd, interval: "year", label: "Lite Annual", tier: "lite",
      perMonth: PRO_PLANS["lite-annual"].perMonth,
      note: "10x the free usage. Not unlimited — and none of Pro's badge or theme.",
    },
    freeAiCap: FREE_AI_ANSWERS_PER_QUOTA_PERIOD,
    freeDocReadsCap: FREE_DOC_READS_PER_QUOTA_PERIOD,
    freeFlowchartsCap: FREE_FLOWCHARTS_PER_QUOTA_PERIOD,
    liteAiCap: LITE_AI_ANSWERS,
    liteDocReadsCap: LITE_DOC_READS,
    liteFlowchartsCap: LITE_FLOWCHARTS,
  };
}

// ── GET: status ───────────────────────────────────────────────────────────

async function handleStatus(request, env, cors) {
  let user = null;
  try { user = await getSessionUser(request, env); } catch { user = null; }
  const base = { proConfigured: billingUsable(env, request), plans: publicPlans() };
  if (!user) {
    return json({ ...base, signedIn: false, kind: "anonymous", isPro: false, aiUsed: 0, aiCap: 0 }, 200, cors);
  }
  const gate = await resolveAiGate(env, user);
  const row = await getUserProRow(env, user.id);
  const tier = tierOfRow(row); // "pro" | "lite" | "free" — the single tier readout
  const isPro = tier === "pro";
  const isLite = tier === "lite";
  const caps = capsForTier(tier);
  // Metered buckets beyond AI answers: document reads and flowchart saves.
  // Pro reports null caps (unlimited) — but real used counts, so the Usage
  // page shows what Pro members actually burned. Transparency, not a cap.
  const proUsage = isPro ? await getPeriodUsage(env, user.id) : null;
  const docReads = isPro
    ? { used: proUsage.doc_reads, cap: null }
    : { used: await getDocReads(env, user.id), cap: caps.docs };
  const flowcharts = isPro
    ? { used: proUsage.flowcharts, cap: null }
    : { used: await getFlowchartCount(env, user.id), cap: caps.flowcharts };
  // Token spend for this UTC calendar month (prompt + completion, all AI
  // surfaces). Already recorded per user by recordLlmUsage — this just
  // surfaces it. Counts mix provider-reported tokens and character-count
  // estimates; the client labels them as estimates.
  let tokens = null;
  try {
    const t = await getTenantSpend(env, user.id);
    tokens = {
      period: t.period,
      calls: t.calls,
      promptTokens: t.promptTokens,
      completionTokens: t.completionTokens,
      totalTokens: t.promptTokens + t.completionTokens,
      estCostUsd: Math.round((t.estCostUsd || 0) * 100) / 100,
    };
  } catch { tokens = null; }
  return json({
    ...base,
    signedIn: true,
    kind: gate.kind,
    tier,
    isPro,
    isLite,
    proSource: gate.proSource,
    aiUsed: gate.aiUsed,
    // null cap = unlimited (Pro). The client renders "Unlimited".
    aiCap: isPro ? null : gate.aiCap,
    // Convenience shapes for the settings UI (same values, friendlier names).
    quota: { used: gate.aiUsed, cap: isPro ? null : gate.aiCap },
    docReads,
    flowcharts,
    tokens,
    // Free-quota refill info: every metered bucket refills together when this
    // countdown hits zero. Pro ignores it (unlimited).
    quotaPeriod: { days: FREE_QUOTA_PERIOD_DAYS, resetsInMs: quotaResetsInMs() },
    billing: {
      plan: gate.proSource === "lifetime" ? "lifetime" : intervalToPlan(row && row.pro_interval),
      tier,
      status: row && (row.plan === "pro" || row.plan === "lite") ? "active" : "none",
    },
    hasBilling: !!(row && row.stripe_customer_id),
  }, 200, cors);
}

// ── Stripe helpers ────────────────────────────────────────────────────────

async function findOrCreateCustomer(env, user, row) {
  if (row && row.stripe_customer_id) return row.stripe_customer_id;
  const customer = await stripeRequest(env, "POST", "/customers", {
    email: user.email,
    "metadata[user_id]": user.id,
  },
    // Two first checkouts racing in the same hour mint one
    // customer, not two with one orphaned (2026-12-30).
    { idempotencyKey: `customer:${user.id}:${Math.floor(Date.now() / 3600000)}` });
  if (!customer || !customer.id) throw new Error("stripe_error: customer create failed");
  // Claim atomically (2026-12-18, H2). Two concurrent first checkouts used
  // to mint two Stripe customers and the row kept whichever wrote last, so
  // one subscription had no portal cancel path. The conditional update
  // lets exactly one claim win; the loser rereads and uses the winner for
  // its session. The loser customer object stays empty in Stripe with no
  // subscription on it, which is harmless.
  const claimed = await env.DB.prepare(
    "UPDATE users SET stripe_customer_id = ? WHERE id = ? AND stripe_customer_id IS NULL"
  ).bind(customer.id, user.id).run();
  if (claimed && claimed.meta && claimed.meta.changes > 0) return customer.id;
  const winner = await getUserProRow(env, user.id);
  if (winner && winner.stripe_customer_id) return winner.stripe_customer_id;
  return customer.id;
}

// ── POST: create-checkout ─────────────────────────────────────────────────

const TIER_RANK = { free: 0, lite: 1, pro: 2 };

function alreadyCovered(cors, row, requestedTier) {
  const currentTier = tierOfRow(row);
  let message;
  if (row && row.pro_source === "lifetime") {
    message = "You already have Pro for life, so there is nothing to buy here.";
  } else if (currentTier === "pro" && requestedTier === "lite") {
    message = "You already have Pro, which covers more than Lite. Manage your plan from billing in Settings.";
  } else if (currentTier === "pro") {
    message = "You already have Pro. Manage your plan from billing in Settings.";
  } else {
    message = "You already have Lite. Manage your plan from billing in Settings.";
  }
  return errorResponse(409, "already_covered", message, cors);
}

// Lite to Pro is a price change on the subscription that already exists,
// never a second checkout charging in parallel (2026-12-18, H2). The Dec 17
// Lite upgrade buttons call create checkout with the annual plan, so this
// path has to work from that same action. The client caller navigates to
// r.url and nothing else, so a finished upgrade returns a same origin URL
// that reloads the app onto the new tier. Returns null when the row says
// Lite but Stripe shows no live subscription, so the caller falls through
// to one fresh checkout on the same customer instead of stranding them.
async function upgradeLiteSubscription({ request, env, cors, user, row, plan, priceId, couponId }) {
  if (!row || !row.stripe_customer_id) return alreadyCovered(cors, row, "pro");
  try {
    const listed = await stripeRequest(env, "GET",
      "/subscriptions?customer=" + encodeURIComponent(row.stripe_customer_id) + "&status=all&limit=100");
    const subs = listed && Array.isArray(listed.data) ? listed.data : [];
    const live = subs.filter((sub) => subscriptionTransition(sub && sub.status) === "grant");
    if (live.length === 0) return null;
    if (live.length > 1) return alreadyCovered(cors, row, "pro");
    const sub = live[0];
    const item = sub.items && Array.isArray(sub.items.data) ? sub.items.data[0] : null;
    if (!item || !item.id) throw new Error("stripe_error: subscription has no item");
    const params = {
      "items[0][id]": item.id,
      "items[0][price]": priceId,
      // Invoice the prorated difference now, with credit for unused Lite
      // time, and refuse the change outright if that payment cannot be
      // taken. Lite stays exactly as it was on a failed card.
      proration_behavior: "always_invoice",
      payment_behavior: "error_if_incomplete",
      "metadata[user_id]": user.id,
      "metadata[plan]": plan,
    };
    if (couponId) params["discounts[0][coupon]"] = couponId;
    const updated = await stripeRequest(env, "POST", "/subscriptions/" + encodeURIComponent(sub.id), params,
      // A double tap inside the same minute is one upgrade,
      // not two prorated invoices (2026-12-30). The minute
      // bucket keeps a later retry after a fixed card free.
      { idempotencyKey: `upgrade:${user.id}:${sub.id}:${plan}:${Math.floor(Date.now() / 60000)}` });
    if (!updated || subscriptionTransition(updated.status) !== "grant") {
      return errorResponse(409, "upgrade_incomplete",
        "Your card needs attention before that upgrade can finish. Open billing in Settings to sort it out.", cors);
    }
    await env.DB.prepare(
      "UPDATE users SET plan = ?, pro_source = 'subscription', " +
        "pro_interval = COALESCE(?, pro_interval) WHERE id = ? " +
        "AND (pro_source IS NULL OR pro_source = 'subscription')"
    ).bind("pro", plan === "annual" ? "year" : "month", user.id).run();
    if (plan === "student") await consumeStudentVerificationForUser(env, user.id);
    const origin = new URL(request.url).origin;
    return json({ url: origin + "/?pro=upgraded", upgraded: true, isPro: true, tier: "pro" }, 200, cors);
  } catch (e) {
    const msg = String((e && e.message) || "");
    if (msg.startsWith("stripe_not_configured") || msg.startsWith("stripe_error")) {
      console.error("pro upgrade:", msg.slice(0, 200));
      return errorResponse(502, "checkout_failed", "Could not finish that upgrade. Try again in a moment.", cors);
    }
    throw e;
  }
}

async function handleCreateCheckout(request, env, cors, body) {
  let user = null;
  try { user = await getSessionUser(request, env); } catch { user = null; }
  if (!user) return unauthorized(cors);
  const rlKey = await privacyKey("pro-checkout", user.id, env);
  if (!(await checkRateLimit(env, rlKey, 10, 60000))) return tooManyRequests(cors, 60);

  const plan = body && body.plan;
  if (!isValidProPlan(plan)) {
    return errorResponse(400, "invalid_plan", "Choose a plan: monthly, annual, lite-monthly, lite-annual, or student.", cors);
  }
  const isLitePlan = plan === "lite-monthly" || plan === "lite-annual";
  const liteConfigured = !!(env.STRIPE_PRICE_LITE_MONTHLY && env.STRIPE_PRICE_LITE_ANNUAL);
  if (!billingUsable(env, request)) {
    return errorResponse(503, "billing_not_configured", "Checkout isn't switched on yet.", cors);
  }
  if (isLitePlan && !liteConfigured) {
    return errorResponse(503, "billing_not_configured", "The Lite plan isn't switched on yet.", cors);
  }
  // Student perk: the monthly price with the student coupon applied. Requires
  // a verified, unused .edu verification bound to this account. The coupon
  // (60.05% off, repeating 12 months) comes from env, never from the client.
  let priceId = priceIdForPlan(env, plan);
  let couponId = null;
  if (plan === "student") {
    priceId = env.STRIPE_PRICE_MONTHLY || "";
    couponId = env.STRIPE_COUPON_STUDENT || "";
    if (!couponId) {
      return errorResponse(503, "billing_not_configured", "The student plan isn't switched on yet.", cors);
    }
  }
  if (!priceId) {
    return errorResponse(503, "billing_not_configured", "That plan has no price configured.", cors);
  }
  // Already subscribed guard (2026-12-18, H2). The modal hides buy buttons
  // for members, but the server is the money path: a stale tab or a direct
  // call must not mint a second subscription charging in parallel. Same
  // tier, lower tier, and lifetime are already covered and belong in the
  // portal. Lite asking for Pro upgrades the existing subscription above.
  const row = await getUserProRow(env, user.id);
  const currentTier = tierOfRow(row);
  const requestedTier = tierForCheckoutPlan(plan);
  if (row && row.pro_source === "lifetime") return alreadyCovered(cors, row, requestedTier);
  if (currentTier !== "free" && TIER_RANK[requestedTier] <= TIER_RANK[currentTier]) {
    return alreadyCovered(cors, row, requestedTier);
  }
  if (plan === "student") {
    const verification = await getUsableStudentVerification(env, user.id);
    if (!verification) {
      return errorResponse(403, "student_not_verified",
        "Verify your student email first. The discount unlocks after verification.", cors);
    }
    // M1: the verification is NOT consumed here. Abandoning this checkout
    // must leave the discount usable. It is consumed when payment lands,
    // in the webhook, in verify session, or in the upgrade path below.
  }
  if (currentTier === "lite" && requestedTier === "pro") {
    const upgraded = await upgradeLiteSubscription({ request, env, cors, user, row, plan, priceId, couponId });
    if (upgraded) return upgraded;
    // No live subscription behind the Lite row. Fall through to one fresh
    // checkout on the same customer.
  }
  try {
    const customerId = await findOrCreateCustomer(env, user, row);
    const origin = new URL(request.url).origin;
    const session = await stripeRequest(env, "POST", "/checkout/sessions",
      buildCheckoutParams({
        userId: user.id, email: user.email, customerId,
        priceId, plan, origin, couponId,
      }),
      // Nuance #26: a double-tapped "Upgrade" (or a retried request after a
      // dropped response) reuses the same Checkout Session within the hour
      // instead of minting a second one on Stripe's side.
      { idempotencyKey: `checkout:${user.id}:${plan}:${Math.floor(Date.now() / 3600000)}` });
    if (!session || !session.url) throw new Error("stripe_error: no checkout url");
    return json({ url: session.url }, 200, cors);
  } catch (e) {
    const msg = String((e && e.message) || "");
    if (msg.startsWith("stripe_not_configured") || msg.startsWith("stripe_error")) {
      console.error("pro checkout:", msg.slice(0, 200));
      return errorResponse(502, "checkout_failed", "Couldn't start checkout. Try again in a moment.", cors);
    }
    throw e;
  }
}

// ── POST: create-portal ───────────────────────────────────────────────────

async function handleCreatePortal(request, env, cors) {
  let user = null;
  try { user = await getSessionUser(request, env); } catch { user = null; }
  if (!user) return unauthorized(cors);
  const rlKey = await privacyKey("pro-portal", user.id, env);
  if (!(await checkRateLimit(env, rlKey, 10, 60000))) return tooManyRequests(cors, 60);
  if (!billingUsable(env, request)) {
    return errorResponse(503, "billing_not_configured", "Billing isn't switched on yet.", cors);
  }
  const row = await getUserProRow(env, user.id);
  if (!row || !row.stripe_customer_id) {
    return errorResponse(400, "no_subscription", "No billing account on file.", cors);
  }
  try {
    const origin = new URL(request.url).origin;
    const portal = await stripeRequest(env, "POST", "/billing_portal/sessions", {
      customer: row.stripe_customer_id,
      return_url: origin + "/#pro=portal",
    },
      // Nuance #26: same double-tap protection for portal sessions —
      // harmless to create twice, but pointless and noisy in Stripe logs.
      { idempotencyKey: `portal:${user.id}:${Math.floor(Date.now() / 60000)}` });
    if (!portal || !portal.url) throw new Error("stripe_error: no portal url");
    return json({ url: portal.url }, 200, cors);
  } catch (e) {
    console.error("pro portal:", String((e && e.message) || e).slice(0, 200));
    return errorResponse(502, "portal_failed", "Couldn't open billing management. Try again in a moment.", cors);
  }
}

// ── POST: verify-session ──────────────────────────────────────────────────
// Closes the "paid, but the webhook hasn't landed yet" gap: after Stripe
// redirects back to the success hash, the client calls this with the
// session_id and the SERVER asks Stripe whether that session actually paid.
// Never trust the redirect alone.
async function handleVerifySession(request, env, cors, body) {
  let user = null;
  try { user = await getSessionUser(request, env); } catch { user = null; }
  if (!user) return unauthorized(cors);
  const sessionId = body && typeof body.session_id === "string" ? body.session_id.trim() : "";
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
    return errorResponse(400, "invalid_session", "That checkout session doesn't look right.", cors);
  }
  /* Every call asks Stripe, so it is capped like checkout
     (2026-12-30). It was the one money path action with no
     rate limit at all. */
  const rlKey = await privacyKey("pro-verify-session", user.id, env);
  if (!(await checkRateLimit(env, rlKey, 10, 60000))) return tooManyRequests(cors, 60);
  if (!billingUsable(env, request)) {
    return errorResponse(503, "billing_not_configured", "Billing isn't switched on yet.", cors);
  }
  const gateState = async () => {
    const gate = await resolveAiGate(env, user);
    return json({ isPro: gate.kind === "pro", isLite: gate.kind === "lite", tier: gate.kind === "anonymous" ? "free" : gate.kind }, 200, cors);
  };
  try {
    const session = await stripeRequest(env, "GET",
      "/checkout/sessions/" + encodeURIComponent(sessionId) +
      "?expand[]=line_items.data.price&expand[]=subscription");
    const paid = session && session.payment_status === "paid";
    const forMe = session && session.metadata && session.metadata.user_id === user.id;
    if (!paid || !forMe) return gateState();
    /* A test mode session paid with a fake card grants
       nothing on the real host (2026-12-30). */
    if (session.livemode === false && isRealHost(request)) return gateState();
    // A paid session says paid forever, so paid alone can never grant
    // (2026-12-18, H1). Every checkout plan here is a subscription, and
    // lifetime is founder granted with no checkout at all, so a session
    // with no subscription behind it grants nothing. The subscription
    // must be live under the same semantics the webhook uses: active,
    // trialing, and past_due grant, terminal states do not. A canceled
    // subscription replayed from browser history returns the current
    // gate state and writes nothing.
    let subscription = session.subscription || null;
    if (typeof subscription === "string") {
      subscription = await stripeRequest(env, "GET", "/subscriptions/" + encodeURIComponent(subscription));
    }
    if (!subscription || subscriptionTransition(subscription.status) !== "grant") {
      return gateState();
    }
    const paidTier = tierForCheckoutPlan(session.metadata && session.metadata.plan);
    const row = await getUserProRow(env, user.id);
    // Never downgrade. A Lite session replayed over a later Pro row, and
    // any session replayed over a lifetime row, leaves the row exactly
    // as it stands and reports the tier the person actually holds.
    if (row && row.pro_source === "lifetime") return gateState();
    if (TIER_RANK[tierOfRow(row)] > TIER_RANK[paidTier]) return gateState();
    const customerId = typeof session.customer === "string" ? session.customer : (session.customer && session.customer.id);
    if (customerId) {
      await env.DB.prepare(
        "UPDATE users SET stripe_customer_id = ? WHERE id = ? AND (stripe_customer_id IS NULL OR stripe_customer_id = ?)"
      ).bind(customerId, user.id, customerId).run();
    }
    // The tier comes from the checkout metadata the server itself wrote.
    // Lifetime guard included: a hand granted row is never overwritten.
    // COALESCE keeps the webhook set interval when this check runs first.
    await env.DB.prepare(
      "UPDATE users SET plan = ?, pro_source = 'subscription', " +
        "pro_interval = COALESCE(?, pro_interval) WHERE id = ? " +
        "AND (pro_source IS NULL OR pro_source = 'subscription')"
    ).bind(paidTier, subscriptionInterval(session) || subscriptionInterval(subscription), user.id).run();
    // M1: a paid student session consumes the discount at grant time.
    if (session.metadata && session.metadata.plan === "student") {
      await consumeStudentVerificationForUser(env, user.id);
    }
    return json({ isPro: paidTier === "pro", isLite: paidTier === "lite", tier: paidTier }, 200, cors);
  } catch (e) {
    console.error("pro verify-session:", String((e && e.message) || e).slice(0, 200));
    return errorResponse(502, "verify_failed", "Couldn't confirm that payment yet. It usually lands within a minute.", cors);
  }
}

// ── Student verification ────────────────────────────────────────────────
// The college perk: $7.99/mo for 12 months, verified through a 6-digit code
// sent to the student's academic email via Resend (same sender as sign-in
// codes). One verified discount per account, one per academic email, codes
// expire in 15 minutes and die after 5 wrong guesses.

async function sendStudentCodeEmail(env, email, code) {
  if (!env.RESEND_API_KEY) {
    console.error("student-verify: RESEND_API_KEY is not configured — cannot deliver verification codes");
    return false;
  }
  const from = env.RESEND_FROM || "Cerebrum <noreply@askcerebrum.org>";
  const html = `<div style="background:#040508;padding:48px 24px;font-family:'Space Grotesk','Segoe UI',Helvetica,Arial,sans-serif;">
  <div style="max-width:420px;margin:0 auto;">
    <div style="font-size:20px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;margin-bottom:32px;">Cerebrum&#8482;</div>
    <div style="background:#0c0e14;border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:32px;">
      <div style="font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:rgba(255,255,255,0.45);margin-bottom:18px;">Your student verification code</div>
      <div style="font-size:38px;font-weight:700;letter-spacing:0.18em;color:#ffffff;font-family:'Space Grotesk',monospace;margin-bottom:18px;">${code}</div>
      <div style="font-size:14px;line-height:1.6;color:rgba(255,255,255,0.7);">Enter this in Cerebrum to unlock the student price — $7.99/mo for 12 months. This code expires in 15 minutes and can only be used once. If you didn't request this, you can safely ignore this email.</div>
    </div>
    <div style="font-size:12px;color:rgba(255,255,255,0.35);margin-top:24px;line-height:1.6;">Cerebrum is a research instrument that searches real scholarly databases. This is an automated message — replies aren't monitored.</div>
  </div>
</div>`;
  try {
    const { fetchWithTimeout } = await import("../../lib/resilience.js");
    const res = await fetchWithTimeout("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: email, subject: "Your Cerebrum student verification code", html }),
    }, 12000);
    if (!res.ok) {
      const detail = await res.text().catch(() => "<unreadable response body>");
      console.error("student code email rejected by Resend:", res.status, detail);
    }
    return res.ok;
  } catch (e) {
    console.error("student code email threw:", e);
    return false;
  }
}

async function handleStudentRequestCode(request, env, cors, body) {
  let user = null;
  try { user = await getSessionUser(request, env); } catch { user = null; }
  if (!user) return unauthorized(cors);
  const rlKey = await privacyKey("pro-student-code", user.id, env);
  if (!(await checkRateLimit(env, rlKey, 5, 3600000))) return tooManyRequests(cors, 3600);
  const email = body && typeof body.email === "string" ? body.email.trim() : "";
  if (!isStudentEmail(email)) {
    return errorResponse(400, "not_student_email",
      "That doesn't look like a college email — it needs to end in .edu (or .ac.uk).", cors);
  }
  if (!billingUsable(env, request)) {
    return errorResponse(503, "billing_not_configured", "Checkout isn't switched on yet.", cors);
  }
  const issued = await issueStudentCode(env, user.id, email);
  if (!issued.ok) {
    if (issued.reason === "already_verified") {
      return errorResponse(409, "already_verified",
        "That email already has its student discount — one per student email.", cors);
    }
    return errorResponse(409, "already_verified",
      "This account already has a verified student discount — one per account.", cors);
  }
  const sent = await sendStudentCodeEmail(env, normalizeEmail(email), issued.code);
  if (!sent) {
    return errorResponse(502, "code_send_failed",
      "Couldn't send the code. Check the address and try again in a moment.", cors);
  }
  return json({ ok: true, sentTo: normalizeEmail(email) }, 200, cors);
}

async function handleStudentVerifyCode(request, env, cors, body) {
  let user = null;
  try { user = await getSessionUser(request, env); } catch { user = null; }
  if (!user) return unauthorized(cors);
  const rlKey = await privacyKey("pro-student-verify", user.id, env);
  if (!(await checkRateLimit(env, rlKey, 10, 60000))) return tooManyRequests(cors, 60);
  const email = body && typeof body.email === "string" ? body.email.trim() : "";
  const code = body && typeof body.code === "string" ? body.code.trim() : "";
  if (!isStudentEmail(email) || !/^\d{6}$/.test(code)) {
    return errorResponse(400, "invalid_code", "Enter the 6-digit code we sent to your college email.", cors);
  }
  const result = await checkStudentCode(env, user.id, email, code);
  if (!result.ok) {
    const messages = {
      expired: "That code expired — request a fresh one.",
      too_many_attempts: "Too many wrong tries — request a fresh code.",
      wrong_code: "That code doesn't match — check and try again.",
      no_pending_code: "No active code for that email — request one first.",
    };
    const status = result.reason === "wrong_code" ? 400 : 410;
    return errorResponse(status, result.reason, messages[result.reason] || "Verification failed.", cors);
  }
  return json({ ok: true, verified: true }, 200, cors);
}

// ── POST: grant / revoke (founder only) ───────────────────────────────────

async function handleGrant(request, env, cors, body) {
  const { isFounder } = await founderCheck(request, env);
  if (!isFounder) {
    return new Response(JSON.stringify({ error: "Not authorized." }), { status: 403, headers: cors });
  }
  const rlKey = await privacyKey("pro-grant", clientIp(request), env);
  if (!(await checkRateLimit(env, rlKey, 20, 60000))) return tooManyRequests(cors, 60);
  const v = validateGrantTarget(body && body.email);
  if (!v.ok) return errorResponse(400, "invalid_email", v.message, cors);
  const result = await grantLifetimePro(env, v.email);
  if (!result.ok) return errorResponse(404, result.code, result.message, cors);
  const lifetime = await listLifetimePros(env);
  return json({ ok: true, email: v.email, already: result.already, lifetime }, 200, cors);
}

async function handleRevoke(request, env, cors, body) {
  const { isFounder } = await founderCheck(request, env);
  if (!isFounder) {
    return new Response(JSON.stringify({ error: "Not authorized." }), { status: 403, headers: cors });
  }
  const rlKey = await privacyKey("pro-grant", clientIp(request), env);
  if (!(await checkRateLimit(env, rlKey, 20, 60000))) return tooManyRequests(cors, 60);
  const v = validateGrantTarget(body && body.email);
  if (!v.ok) return errorResponse(400, "invalid_email", v.message, cors);
  const result = await revokeLifetimePro(env, v.email);
  if (!result.ok) return errorResponse(400, result.code, result.message, cors);
  const lifetime = await listLifetimePros(env);
  return json({ ok: true, email: v.email, lifetime }, 200, cors);
}

// ── Stripe webhook ────────────────────────────────────────────────────────

// Nuance #26 — the old handler verified, claimed the event id, applied the
// entitlement SYNCHRONOUSLY, and only then returned. Stripe's delivery clock
// runs during our D1 writes: a slow apply risks Stripe's timeout, and a
// duplicate delivery racing the first could only be contained by deleting an
// already-acknowledged claim row on failure — exactly the wrong shape once
// the 200 has gone out.
//
// New shape:
//   1. verify signature (HMAC is the auth — no origin gate, same as before)
//   2. atomically claim the event id (INSERT OR IGNORE — the race guard)
//   3. return 200 IMMEDIATELY
//   4. apply the entitlement in the background via context.waitUntil
//   5. the claim row carries a status (pending → processed | failed), so an
//      event that fails AFTER we acknowledged it is a visible dead letter,
//      not a silent drop — Stripe will never resend it.
//
// ensureStripeEventStatusColumn runs an idempotent ALTER TABLE so D1
// databases created before this column existed self-heal on first delivery.
async function ensureStripeEventStatusColumn(env) {
  for (const ddl of [
    "ALTER TABLE stripe_events ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'",
    "ALTER TABLE stripe_events ADD COLUMN error TEXT",
  ]) {
    try { await env.DB.prepare(ddl).run(); }
    catch (e) {
      // "duplicate column name" is the expected steady state — the column
      // already exists. Anything else is worth hearing about but must not
      // fail the webhook: the status writes below are best-effort.
      if (!/duplicate column/i.test(String((e && e.message) || e))) {
        console.error("pro webhook: stripe_events migration:", String((e && e.message) || e).slice(0, 200));
      }
    }
  }
}

async function handleWebhook(context, cors) {
  const { request, env } = context;
  if (!env.DB) {
    return errorResponse(503, "no_db", "No database.", cors);
  }
  const sig = request.headers.get("stripe-signature") || "";
  // Size cap before signature verification (2026-12-15): this read had
  // no ceiling at all, so an unsigned caller could make the worker
  // buffer any body size on its way to a 400. Stripe events are small
  // JSON, well under 256 KB. Under the cap the text is byte for byte
  // what request.text() returned, so verification is unchanged; over
  // the cap nothing is verified and nothing is applied.
  const read = await readBodyTextCapped(request, 256 * 1024);
  if (!read.ok) {
    return read.tooLarge
      ? errorResponse(413, "body_too_large", "That request is too large.", cors)
      : errorResponse(400, "bad_payload", "Bad payload.", cors);
  }
  const raw = read.text;
  // Stripe signs test-mode events with the test endpoint secret and live
  // events with the live one. Accept either configured secret so a single
  // endpoint serves both modes — a valid HMAC is still required.
  const secrets = [env.STRIPE_WEBHOOK_SECRET, env.STRIPE_WEBHOOK_SECRET_TEST].filter(Boolean);
  if (!(await verifyWebhookSignatureAny(raw, sig, secrets))) {
    return errorResponse(400, "bad_signature", "Bad signature.", cors);
  }
  let event;
  try { event = JSON.parse(raw); } catch {
    return errorResponse(400, "bad_payload", "Bad payload.", cors);
  }
  if (!event || !event.id) return errorResponse(400, "bad_payload", "Bad payload.", cors);
  /* A test mode event on the real host is acknowledged and
     ignored (2026-12-30): a fake card payment must never
     grant a real tier, and a 200 stops Stripe retrying an
     event this host will never apply. */
  if (event.livemode === false && isRealHost(request)) {
    return json({ received: true, ignored: "test_mode" }, 200, cors);
  }
  try {
    await ensureProTables(env);
    await ensureStripeEventStatusColumn(env);
    // Claim the event id FIRST: a retried delivery that arrives while the
    // first is still applying must not double-apply the transition.
    const claimed = await env.DB.prepare(
      "INSERT OR IGNORE INTO stripe_events (event_id, received_at, status) VALUES (?, ?, 'pending')"
    ).bind(event.id, Date.now()).run();
    const changes = claimed && claimed.meta ? claimed.meta.changes : 0;
    if (changes === 0) {
      // A concurrent duplicate, or a Stripe retry. One exception: an event
      // whose previous attempt FAILED is re-armed so the retry can actually
      // apply — swallowing it as "duplicate" would cement the failure.
      let priorStatus = null;
      try {
        const row = await env.DB.prepare(
          "SELECT status FROM stripe_events WHERE event_id = ?"
        ).bind(event.id).first();
        priorStatus = row && row.status;
      } catch (cbErr) { console.error("[Cerebrum] index.js if: const row = await env.DB.prepare(:", cbErr); }
      if (priorStatus !== "failed") {
        return json({ received: true, duplicate: true }, 200, cors);
      }
      try {
        await env.DB.prepare(
          "UPDATE stripe_events SET status = 'pending', error = NULL WHERE event_id = ?"
        ).bind(event.id).run();
      } catch (cbErr) { console.error("[Cerebrum] index.js if: await env.DB.prepare(:", cbErr); }
    }
    // The background settlement: apply the entitlement AFTER the 200.
    // Stripe's retry clock is the enemy here — the 200 below lands in
    // milliseconds while D1 does the real work on waitUntil time.
    const settle = (async () => {
      try {
        await applyStripeEvent(env, event);
        try {
          await env.DB.prepare(
            "UPDATE stripe_events SET status = 'processed', error = NULL WHERE event_id = ?"
          ).bind(event.id).run();
        } catch (cbErr) { console.error("[Cerebrum] index.js settle: await env.DB.prepare(:", cbErr); }
      } catch (applyErr) {
        // Stripe will NOT retry after the 200 we already sent, so a failure
        // here would be a silent drop without the dead letter below: the
        // claim row keeps the error, and this structured log is the alert.
        const errMsg = String((applyErr && applyErr.message) || applyErr).slice(0, 500);
        try {
          await env.DB.prepare(
            "UPDATE stripe_events SET status = 'failed', error = ? WHERE event_id = ?"
          ).bind(errMsg, event.id).run();
        } catch { /* best effort — the log below is the backstop */ }
        console.error(JSON.stringify({
          level: "error",
          kind: "stripe_webhook_dlq",
          event_id: event.id,
          event_type: event.type || null,
          error: errMsg.slice(0, 300),
          hint: "Reconcile via the Stripe Dashboard (resend event) or POST /api/pro {action:\"verify-session\"} for checkout events.",
        }));
      }
    })();
    if (context && typeof context.waitUntil === "function") {
      context.waitUntil(settle);
    } else {
      // Outside the worker runtime (tests, direct invocation) there is no
      // waitUntil — settle inline so behavior stays observable.
      await settle;
    }
    return json({ received: true }, 200, cors);
  } catch (e) {
    console.error("pro webhook:", String((e && e.message) || e).slice(0, 300));
    // 500 tells Stripe to retry; the idempotency claim above makes retries safe.
    return errorResponse(500, "webhook_failed", "Webhook failed.", cors);
  }
}

// ── Router ────────────────────────────────────────────────────────────────

export async function onRequest(context) {
  const { request, env } = context;
  const cors = corsHeaders(request, env, { methods: "GET, POST, OPTIONS" });
  if (request.method === "OPTIONS") {
    if (!requireTrustedOrigin(request, env)) return forbiddenOrigin(cors);
    return new Response(null, { status: 204, headers: cors });
  }

  // Webhooks arrive from Stripe's servers, not our origin. The HMAC signature
  // is the authentication here, so this branch deliberately skips the origin
  // gate — but it must come BEFORE any body parsing, because verification
  // needs the exact raw bytes.
  if (request.method === "POST" && request.headers.get("stripe-signature")) {
    return handleWebhook(context, cors);
  }

  // Method before origin for methods this route never accepts. GET and
  // POST keep the origin gate exactly as before, and the webhook branch
  // above still runs first on its signature alone.
  if (request.method !== "GET" && request.method !== "POST") {
    return errorResponse(405, "method_not_allowed", "Method not allowed.", cors);
  }
  if (!requireTrustedOrigin(request, env)) return forbiddenOrigin(cors);
  if (request.method === "GET") return handleStatus(request, env, cors);
  const parsed = await readJsonBody(request, cors, 32_000);
  if (!parsed.ok) return parsed.response;
  const action = parsed.body && parsed.body.action;

  switch (action) {
    case "create-checkout": return handleCreateCheckout(request, env, cors, parsed.body);
    case "create-portal": return handleCreatePortal(request, env, cors);
    case "verify-session": return handleVerifySession(request, env, cors, parsed.body);
    case "student-request-code": return handleStudentRequestCode(request, env, cors, parsed.body);
    case "student-verify-code": return handleStudentVerifyCode(request, env, cors, parsed.body);
    case "grant": return handleGrant(request, env, cors, parsed.body);
    case "revoke": return handleRevoke(request, env, cors, parsed.body);
    case "list-lifetime": return handleListLifetime(request, env, cors);
    case "flowchart-allow": return handleFlowchartAllow(request, env, cors);
    case "api-key-create": return handleApiKeyCreate(request, env, cors, parsed.body);
    case "api-key-list": return handleApiKeyList(request, env, cors);
    case "api-key-revoke": return handleApiKeyRevoke(request, env, cors, parsed.body);
    case "api-key-usage": return handleApiKeyUsage(request, env, cors);
    case "template-track": return handleTemplateTrack(request, env, cors, parsed.body);
    case "template-stats": return handleTemplateStats(request, env, cors);
    default:
      return errorResponse(400, "unknown_action", "Unknown action.", cors);
  }
}

// ── Pro API keys (Pro members only) ───────────────────────────────────────
// Minimal viable API access: mint bearer keys (cbk_…) that authenticate
// /api/search via `Authorization: Bearer`. Keys work only while the owner
// is Pro; the raw key is returned exactly once at creation.

/** Resolve the caller and require an active Pro subscription. */
async function requireProUser(request, env, cors) {
  let user = null;
  try { user = await getSessionUser(request, env); } catch { user = null; }
  if (!user) {
    return { response: errorResponse(401, "auth_required", "Sign in to manage API keys.", cors) };
  }
  const gate = await resolveAiGate(env, user);
  if (!gate || gate.kind !== "pro") {
    return { response: errorResponse(403, "pro_required", "API access is a Pro feature.", cors) };
  }
  return { user };
}

async function handleApiKeyCreate(request, env, cors, body) {
  const checked = await requireProUser(request, env, cors);
  if (checked.response) return checked.response;
  const rlKey = await privacyKey("pro-api-key-create", checked.user.id, env);
  if (!(await checkRateLimit(env, rlKey, 10, 60000))) return tooManyRequests(cors, 60);
  const { createApiKey, MAX_KEYS_PER_USER } = await import("../../lib/apiKeys.js");
  try {
    const created = await createApiKey(env, checked.user.id, body && body.name);
    return json({ ok: true, key: created }, 200, cors);
  } catch (e) {
    if (e && e.code === "key_limit") {
      return errorResponse(400, "key_limit", `You can have at most ${MAX_KEYS_PER_USER} active API keys. Revoke one first.`, cors);
    }
    console.error("[Cerebrum] pro api-key-create:", e);
    return errorResponse(500, "key_create_failed", "Couldn't create the API key. Try again.", cors);
  }
}

async function handleApiKeyList(request, env, cors) {
  const checked = await requireProUser(request, env, cors);
  if (checked.response) return checked.response;
  const { listApiKeys } = await import("../../lib/apiKeys.js");
  const keys = await listApiKeys(env, checked.user.id);
  return json({ ok: true, keys }, 200, cors);
}

async function handleApiKeyRevoke(request, env, cors, body) {
  const checked = await requireProUser(request, env, cors);
  if (checked.response) return checked.response;
  const id = body && typeof body.id === "string" ? body.id : "";
  if (!id) return errorResponse(400, "missing_id", "Key id is required.", cors);
  const { revokeApiKey } = await import("../../lib/apiKeys.js");
  const revoked = await revokeApiKey(env, checked.user.id, id);
  if (!revoked) return errorResponse(404, "key_not_found", "Key not found or already revoked.", cors);
  return json({ ok: true, revoked: true }, 200, cors);
}

// Per-key usage dashboard: totals + 7-day window per key, ownership
// enforced inside getApiKeyUsage (joins api_keys on user_id).
async function handleApiKeyUsage(request, env, cors) {
  const checked = await requireProUser(request, env, cors);
  if (checked.response) return checked.response;
  const { getApiKeyUsage } = await import("../../lib/apiKeys.js");
  const usage = await getApiKeyUsage(env, checked.user.id);
  return json({ ok: true, usage }, 200, cors);
}

// ── Template telemetry (Pro members only) ─────────────────────────────────
// template-track: fire-and-forget from the client when a Pro investigation
// template is started. template-stats: per-template totals + 30-day window
// for the dashboard. Only counts — no topics, no user content.

// Track is rate-limited per IP so a script can't inflate numbers; the
// allowlist in templateTelemetry.js drops unknown ids silently.
async function handleTemplateTrack(request, env, cors, body) {
  const checked = await requireProUser(request, env, cors);
  if (checked.response) return checked.response;
  const ip = clientIp(request);
  // privacyKey is async (2026-10-16, audit finding 22): the unawaited
  // call stringified a pending promise, so every caller shared one
  // constant limiter bucket. Await it with its three arguments, the
  // same shape every other call site in the tree uses; the returned
  // string already carries the prefix.
  const rlKey = await privacyKey("tmpltrack", ip, env);
  if (!(await checkRateLimit(env, rlKey, 60, 60000))) {
    return tooManyRequests(cors);
  }
  const templateId = body && typeof body.templateId === "string" ? body.templateId : "";
  const { recordTemplateStart, isKnownTemplate } = await import("../../lib/templateTelemetry.js");
  if (!isKnownTemplate(templateId)) return json({ ok: true, tracked: false }, 200, cors);
  // Single D1 upsert, never throws — await inline; no context.waitUntil is
  // threaded to these handlers and the write is a few ms.
  await recordTemplateStart(env, templateId);
  return json({ ok: true, tracked: true }, 200, cors);
}

async function handleTemplateStats(request, env, cors) {
  const checked = await requireProUser(request, env, cors);
  if (checked.response) return checked.response;
  const { getTemplateStats } = await import("../../lib/templateTelemetry.js");
  const stats = await getTemplateStats(env);
  return json({ ok: true, stats }, 200, cors);
}

// ── POST: flowchart-allow (signed in) ─────────────────────────────────────
// A door check only. It reads the count and spends nothing, because
// the meter binds to the account write in the data endpoint: a new
// diagram id the account has never held consumes there, in the same
// request that stores it, and a save that never lands spends
// nothing. Older clients still call this before saving, so it stays
// as an honest early answer about plan room.
async function handleFlowchartAllow(request, env, cors) {
  let user = null;
  try { user = await getSessionUser(request, env); } catch { user = null; }
  if (!user) {
    return errorResponse(401, "auth_required", "Sign in to save flowcharts.", cors);
  }
  const gate = await resolveAiGate(env, user);
  const tier = gate.kind === "pro" ? "pro" : gate.kind === "lite" ? "lite" : "free";
  const used = await getFlowchartCount(env, user.id);
  if (tier === "pro") {
    return json({ ok: true, allowed: true, pro: true, used, cap: null }, 200, cors);
  }
  const cap = capsForTier(tier).flowcharts;
  if (used >= cap) {
    return json({
      ok: true, allowed: false, used, cap, tier,
      message: tier === "lite"
        ? "You have used your 10 Lite diagrams for these 5 days. Pro saves unlimited diagrams."
        : "Free accounts can save 1 new diagram every 5 days. Lite saves 10 and Pro saves unlimited.",
    }, 200, cors);
  }
  return json({ ok: true, allowed: true, used, cap, tier }, 200, cors);
}

// ── POST: list-lifetime (founder only) ─────────────────────────────────────
async function handleListLifetime(request, env, cors) {
  const { isFounder } = await founderCheck(request, env);
  if (!isFounder) {
    return new Response(JSON.stringify({ error: "Not authorized." }), { status: 403, headers: cors });
  }
  return json({ lifetime: await listLifetimePros(env) }, 200, cors);
}

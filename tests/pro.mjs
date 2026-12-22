/**
 * Pro tier regressions (2026-09-15).
 *
 * The expensive mistakes live here: webhook signature verification, the
 * subscription → entitlement transitions, the lifetime-grant protection
 * clause, and the free-tier metering. Unit tests against the real exports
 * with a mock D1 — no server, no network, no Stripe.
 *
 * Run with: node tests/pro.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  FREE_AI_ANSWERS_PER_QUOTA_PERIOD,
  FREE_DOC_READS_PER_QUOTA_PERIOD,
  FREE_FLOWCHARTS_PER_QUOTA_PERIOD,
  LITE_AI_ANSWERS,
  LITE_DOC_READS,
  LITE_FLOWCHARTS,
  isLiteRow,
  tierOfRow,
  capsForTier,
  tierForCheckoutPlan,
  tierForPriceId,
  FREE_QUOTA_PERIOD_DAYS,
  periodKey,
  quotaResetsInMs,
  isValidProPlan,
  monthKey,
  isProRow,
  resolveAiGate,
  aiSynthesisAllowed,
  recordAiAnswer,
  consumeAiAnswer,
  getDocReads,
  recordDocRead,
  consumeDocRead,
  getFlowchartCount,
  recordFlowchart,
  consumeFlowchart,
  verifyStripeWebhookSignature,
  verifyWebhookSignatureAny,
  subscriptionTransition,
  subscriptionInterval,
  intervalToPlan,
  applyStripeEvent,
  normalizeEmail,
  validateGrantTarget,
  grantLifetimePro,
  revokeLifetimePro,
  listLifetimePros,
  priceIdForPlan,
  buildCheckoutParams,
  isStudentEmail,
  issueStudentCode,
  checkStudentCode,
  getUsableStudentVerification,
  consumeStudentVerification,
  PRO_PLANS,
} from "../functions/lib/proEntitlement.js";
import { webhookRequestFor } from "../functions/api/pro/webhook.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Monolith split: UI code lives across several files now. This reads all of
// them so static assertions survive extractions.
async function readUiSrc() {
  const files = ["src/CerebrumApp.jsx", "src/designSystem.jsx", "src/settings.jsx",
                 "src/inbox.jsx", "src/palettes.js", "src/appUtils.js"];
  let out = "";
  for (const f of files) {
    try { out += "\n" + await readFile(join(root, f), "utf8"); } catch {}
  }
  return out;
}

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

// ── Mock D1 ─────────────────────────────────────────────────────────────
// Handles exactly the SQL shapes functions/lib/proEntitlement.js issues.
// Anything else throws, so a query change that the mock doesn't know about
// fails loudly instead of silently passing.

function mockDB() {
  const users = new Map();
  const usage = new Map();
  const docReads = new Map();
  const flowcharts = new Map();
  const events = new Map(); // event_id -> { status, error } — the webhook inbox
  // student_verifications: id -> row; email uniqueness enforced like D1.
  const student = new Map();
  const studentByEmail = new Map();
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  return {
    _users: users,
    _usage: usage,
    _docReads: docReads,
    _flowcharts: flowcharts,
    _events: events,
    _student: student,
    addUser(row) {
      users.set(row.id, {
        plan: null, pro_source: null, pro_granted_at: null, pro_interval: null,
        stripe_customer_id: null, email_lower: (row.email || "").toLowerCase(),
        ...row,
      });
    },
    async exec() {},
    prepare(sql) {
      const q = norm(sql);
      return {
        bind(...args) {
          const first = async () => {
            if (q.startsWith("SELECT plan, pro_source, pro_interval, stripe_customer_id FROM users WHERE id = ?")) {
              const r = users.get(args[0]);
              return r ? { plan: r.plan, pro_source: r.pro_source, pro_interval: r.pro_interval, stripe_customer_id: r.stripe_customer_id } : null;
            }
            if (q.startsWith("SELECT ai_answers FROM pro_usage WHERE user_id = ? AND month = ?")) {
              const n = usage.get(args[0] + "|" + args[1]);
              return n == null ? null : { ai_answers: n };
            }
            if (q.startsWith("SELECT doc_reads FROM pro_usage WHERE user_id = ? AND month = ?")) {
              const n = docReads.get(args[0] + "|" + args[1]);
              return n == null ? null : { doc_reads: n };
            }
            if (q.startsWith("SELECT flowcharts FROM pro_usage WHERE user_id = ? AND month = ?")) {
              const n = flowcharts.get(args[0] + "|" + args[1]);
              return n == null ? null : { flowcharts: n };
            }
            if (q.startsWith("SELECT id FROM users WHERE stripe_customer_id = ?")) {
              for (const [id, r] of users) if (r.stripe_customer_id === args[0]) return { id };
              return null;
            }
            if (q.startsWith("SELECT plan FROM users WHERE id = ?")) {
              const r = users.get(args[0]);
              return r ? { plan: r.plan } : null;
            }
            if (q.startsWith("SELECT id, plan, pro_source FROM users WHERE email_lower = ?")) {
              for (const [id, r] of users) if (r.email_lower === args[0]) return { id, plan: r.plan, pro_source: r.pro_source };
              return null;
            }
            if (q.startsWith("INSERT INTO pro_usage") && q.includes("RETURNING ai_answers")) {
              const k = args[0] + "|" + args[1];
              const n = (usage.get(k) || 0) + 1;
              usage.set(k, n);
              return { ai_answers: n };
            }
            if (q.startsWith("INSERT INTO pro_usage") && q.includes("RETURNING doc_reads")) {
              const k = args[0] + "|" + args[1];
              const n = (docReads.get(k) || 0) + 1;
              docReads.set(k, n);
              return { doc_reads: n };
            }
            if (q.startsWith("INSERT INTO pro_usage") && q.includes("RETURNING flowcharts")) {
              const k = args[0] + "|" + args[1];
              const n = (flowcharts.get(k) || 0) + 1;
              flowcharts.set(k, n);
              return { flowcharts: n };
            }
            if (q.startsWith("SELECT id, verified_at, used_at FROM student_verifications WHERE email = ?")) {
              const id = studentByEmail.get(args[0]);
              const r = id && student.get(id);
              return r ? { id: r.id, verified_at: r.verified_at, used_at: r.used_at } : null;
            }
            if (q.startsWith("SELECT id FROM student_verifications WHERE user_id = ? AND verified_at IS NOT NULL AND used_at IS NULL")) {
              for (const r of student.values()) {
                if (r.user_id === args[0] && r.verified_at != null && r.used_at == null) return { id: r.id };
              }
              return null;
            }
            if (q.startsWith("SELECT id, code_hash, code_salt, attempts, expires_at, verified_at FROM student_verifications WHERE user_id = ? AND email = ?")) {
              const id = studentByEmail.get(args[1]);
              const r = id && student.get(id);
              if (!r || r.user_id !== args[0]) return null;
              return { id: r.id, code_hash: r.code_hash, code_salt: r.code_salt, attempts: r.attempts, expires_at: r.expires_at, verified_at: r.verified_at };
            }
            if (q.startsWith("SELECT id, email, verified_at FROM student_verifications WHERE user_id = ? AND verified_at IS NOT NULL AND used_at IS NULL")) {
              let best = null;
              for (const r of student.values()) {
                if (r.user_id === args[0] && r.verified_at != null && r.used_at == null) {
                  if (!best || r.verified_at > best.verified_at) best = r;
                }
              }
              return best ? { id: best.id, email: best.email, verified_at: best.verified_at } : null;
            }
            if (q.startsWith("SELECT status FROM stripe_events WHERE event_id = ?")) {
              const r = events.get(args[0]);
              return r ? { status: r.status } : null;
            }
            throw new Error("mockDB.first: unhandled: " + q.slice(0, 80));
          };
          const all = async () => {
            if (q.startsWith("SELECT email, pro_granted_at FROM users WHERE plan = 'pro'")) {
              return {
                results: [...users.values()]
                  .filter((r) => r.plan === "pro" && r.pro_source === "lifetime")
                  .map((r) => ({ email: r.email, pro_granted_at: r.pro_granted_at })),
              };
            }
            throw new Error("mockDB.all: unhandled: " + q.slice(0, 80));
          };
          const run = async () => {
            if (q === "UPDATE users SET plan = ?, pro_source = 'subscription', pro_interval = COALESCE(?, pro_interval) WHERE id = ? AND (pro_source IS NULL OR pro_source = 'subscription')") {
              const r = users.get(args[2]);
              if (r && (r.pro_source == null || r.pro_source === "subscription")) {
                r.plan = args[0]; r.pro_source = "subscription";
                if (args[1] != null) r.pro_interval = args[1];
              }
              return { meta: { changes: 1 } };
            }
            if (q === "UPDATE users SET plan = NULL, pro_source = NULL, pro_interval = NULL WHERE id = ? AND pro_source = 'subscription'") {
              const r = users.get(args[0]);
              if (r && r.pro_source === "subscription") { r.plan = null; r.pro_source = null; r.pro_interval = null; }
              return { meta: { changes: 1 } };
            }
            if (q === "UPDATE users SET stripe_customer_id = ? WHERE id = ?") {
              const r = users.get(args[1]);
              if (r) r.stripe_customer_id = args[0];
              return { meta: { changes: 1 } };
            }
            if (q === "UPDATE users SET plan = 'pro', pro_source = 'lifetime', pro_granted_at = ? WHERE id = ?") {
              const r = users.get(args[1]);
              if (r) { r.plan = "pro"; r.pro_source = "lifetime"; r.pro_granted_at = args[0]; }
              return { meta: { changes: 1 } };
            }
            if (q === "UPDATE users SET plan = NULL, pro_source = NULL, pro_granted_at = NULL WHERE id = ?") {
              const r = users.get(args[0]);
              if (r) { r.plan = null; r.pro_source = null; r.pro_granted_at = null; }
              return { meta: { changes: 1 } };
            }
            // 2026-09-20 (nuance #26): the webhook claims with a status now —
            // the inbox row tracks pending → processed | failed so a failure
            // after the 200 is a visible dead letter, not a silent drop.
            if (q === "INSERT OR IGNORE INTO stripe_events (event_id, received_at, status) VALUES (?, ?, 'pending')") {
              const added = !events.has(args[0]);
              if (added) events.set(args[0], { status: "pending", error: null, received_at: args[1] });
              return { meta: { changes: added ? 1 : 0 } };
            }
            if (q.startsWith("ALTER TABLE stripe_events ADD COLUMN")) {
              return { meta: { changes: 0 } }; // idempotent migration — no-op in the mock
            }
            if (q === "UPDATE stripe_events SET status = 'processed', error = NULL WHERE event_id = ?") {
              const r = events.get(args[0]);
              if (r) { r.status = "processed"; r.error = null; }
              return { meta: { changes: r ? 1 : 0 } };
            }
            if (q === "UPDATE stripe_events SET status = 'failed', error = ? WHERE event_id = ?") {
              const r = events.get(args[1]);
              if (r) { r.status = "failed"; r.error = args[0]; }
              return { meta: { changes: r ? 1 : 0 } };
            }
            if (q === "UPDATE stripe_events SET status = 'pending', error = NULL WHERE event_id = ?") {
              const r = events.get(args[0]);
              if (r) { r.status = "pending"; r.error = null; }
              return { meta: { changes: r ? 1 : 0 } };
            }
            if (q.startsWith("DELETE FROM student_verifications WHERE user_id = ? AND email = ? AND verified_at IS NULL")) {
              const id = studentByEmail.get(args[1]);
              const r = id && student.get(id);
              if (r && r.user_id === args[0] && r.verified_at == null) {
                student.delete(id); studentByEmail.delete(args[1]);
                return { meta: { changes: 1 } };
              }
              return { meta: { changes: 0 } };
            }
            if (q.startsWith("DELETE FROM student_verifications WHERE id = ?")) {
              const r = student.get(args[0]);
              if (r) { student.delete(args[0]); studentByEmail.delete(r.email); }
              return { meta: { changes: r ? 1 : 0 } };
            }
            if (q.startsWith("INSERT INTO student_verifications (id, user_id, email, code_hash, code_salt, attempts, expires_at, created_at)")) {
              if (studentByEmail.has(args[2])) throw new Error("UNIQUE constraint failed: student_verifications.email");
              const row = { id: args[0], user_id: args[1], email: args[2], code_hash: args[3], code_salt: args[4], attempts: 0, expires_at: args[5], verified_at: null, used_at: null, created_at: args[6] };
              student.set(args[0], row); studentByEmail.set(args[2], args[0]);
              return { meta: { changes: 1 } };
            }
            if (q.startsWith("UPDATE student_verifications SET attempts = attempts + 1 WHERE id = ?")) {
              const r = student.get(args[0]);
              if (r) r.attempts++;
              return { meta: { changes: r ? 1 : 0 } };
            }
            if (q.startsWith("UPDATE student_verifications SET verified_at = ? WHERE id = ?")) {
              const r = student.get(args[1]);
              if (r) r.verified_at = args[0];
              return { meta: { changes: r ? 1 : 0 } };
            }
            if (q.startsWith("UPDATE student_verifications SET used_at = ? WHERE id = ? AND used_at IS NULL")) {
              const r = student.get(args[1]);
              if (r && r.used_at == null) { r.used_at = args[0]; return { meta: { changes: 1 } }; }
              return { meta: { changes: 0 } };
            }
            if (q.startsWith("UPDATE student_verifications SET used_at = NULL WHERE id = ?")) {
              const r = student.get(args[0]);
              if (r) r.used_at = null;
              return { meta: { changes: r ? 1 : 0 } };
            }
            if (q.startsWith("INSERT INTO pro_usage (user_id, month, ")) {
              // Atomic consume: INSERT ... ON CONFLICT ... DO UPDATE SET
              // <col> = <col> + 1 WHERE <col> < ?. The read-modify-write runs
              // synchronously inside run(), modeling SQLite's write
              // serialization — concurrent consumes in tests race exactly
              // like production D1.
              const m = q.match(/^INSERT INTO pro_usage \(user_id, month, (\w+)\) VALUES \(\?, \?, 1\) ON CONFLICT \(user_id, month\) DO UPDATE SET \1 = \1 \+ 1 WHERE \1 < \?$/);
              if (!m) throw new Error("mockDB.run: unhandled: " + q.slice(0, 80));
              const store = m[1] === "ai_answers" ? usage
                : m[1] === "doc_reads" ? docReads
                : m[1] === "flowcharts" ? flowcharts : null;
              if (!store) throw new Error("mockDB.run: unknown quota column: " + m[1]);
              const k = args[0] + "|" + args[1];
              const cur = store.get(k) || 0;
              if (cur < args[2]) {
                store.set(k, cur + 1);
                return { meta: { changes: 1 } };
              }
              return { meta: { changes: 0 } };
            }
            throw new Error("mockDB.run: unhandled: " + q.slice(0, 80));
          };
          return { first, all, run };
        },
      };
    },
  };
}

const envOf = (db) => ({ DB: db });

// ── Pure helpers ──────────────────────────────────────────────────────────

await test("free cap is 50 AI answers per quota period", () => {
  assert.equal(FREE_AI_ANSWERS_PER_QUOTA_PERIOD, 50);
});

await test("free quota caps are exported with their quota period values", () => {
  assert.equal(FREE_AI_ANSWERS_PER_QUOTA_PERIOD, 50);
  assert.equal(FREE_DOC_READS_PER_QUOTA_PERIOD, 3);
  assert.equal(FREE_FLOWCHARTS_PER_QUOTA_PERIOD, 1);
  assert.deepEqual(capsForTier("free"), { ai: 50, docs: 3, flowcharts: 1 });
});

await test("no exported constant in proEntitlement is named PER_MONTH", async () => {
  const src = await readFile(join(root, "functions/lib/proEntitlement.js"), "utf8");
  const exported = [...src.matchAll(/export const ([A-Za-z0-9_]+)/g)].map((m) => m[1]);
  assert.ok(exported.length > 0, "expected exported constants to scan");
  assert.deepEqual(exported.filter((name) => name.includes("PER_MONTH")), []);
});

await test("monthKey is UTC YYYY-MM", () => {
  assert.match(monthKey(new Date("2026-09-15T10:00:00Z")), /^\d{4}-\d{2}$/);
  assert.equal(monthKey(new Date("2026-09-15T10:00:00Z")), "2026-09");
  assert.equal(monthKey(new Date("2026-01-01T00:30:00+05:00")), "2025-12");
});

await test("free quota period is 5 days on a fixed grid", () => {
  assert.equal(FREE_QUOTA_PERIOD_DAYS, 5);
  assert.match(periodKey(0), /^p0$/);
  assert.match(periodKey(Date.now()), /^p\d+$/);
  // Same instant -> same key (deterministic, not per-user).
  assert.equal(periodKey(1757950000000), periodKey(1757950000000));
  // Exactly one period apart -> key increments by exactly 1.
  const fiveDaysMs = 5 * 24 * 3600 * 1000;
  const a = 1757950000000;
  assert.equal(Number(periodKey(a + fiveDaysMs).slice(1)) - Number(periodKey(a).slice(1)), 1);
  // One millisecond before the boundary stays in the old period.
  const boundary = (Math.floor(a / fiveDaysMs) + 1) * fiveDaysMs;
  assert.equal(periodKey(boundary - 1), periodKey(a));
  assert.notEqual(periodKey(boundary), periodKey(a));
});

await test("quotaResetsInMs counts down to the next 5-day boundary", () => {
  const fiveDaysMs = 5 * 24 * 3600 * 1000;
  const now = 1757950000000;
  const remaining = quotaResetsInMs(now);
  assert.ok(remaining > 0 && remaining <= fiveDaysMs, `remaining=${remaining}`);
  // At the exact boundary instant the next full period lies ahead.
  const boundary = (Math.floor(now / fiveDaysMs) + 1) * fiveDaysMs;
  assert.equal(quotaResetsInMs(boundary), fiveDaysMs);
});

await test("plan enum is closed: monthly | annual | student | lite-* only", () => {
  assert.ok(isValidProPlan("monthly"));
  assert.ok(isValidProPlan("annual"));
  assert.ok(isValidProPlan("student"));
  assert.ok(isValidProPlan("lite-monthly"));
  assert.ok(isValidProPlan("lite-annual"));
  assert.ok(!isValidProPlan("price_123"));
  assert.ok(!isValidProPlan(""));
  assert.ok(!isValidProPlan(null));
});

await test("price IDs resolve server-side from env, never from the client", () => {
  const env = { STRIPE_PRICE_MONTHLY: "price_m", STRIPE_PRICE_ANNUAL: "price_a" };
  assert.equal(priceIdForPlan(env, "monthly"), "price_m");
  assert.equal(priceIdForPlan(env, "annual"), "price_a");
  assert.equal(priceIdForPlan(env, "price_123"), "");
  assert.equal(priceIdForPlan({}, "monthly"), "");
});

await test("checkout params carry no client-chosen price", () => {
  const p = buildCheckoutParams({
    userId: "u1", email: "a@b.c", customerId: "cus_1",
    priceId: "price_m", plan: "monthly", origin: "https://askcerebrum.org",
  });
  assert.equal(p["line_items[0][price]"], "price_m");
  assert.equal(p.mode, "subscription");
  assert.equal(p["metadata[user_id]"], "u1");
  assert.equal(p["subscription_data[metadata][user_id]"], "u1");
  assert.match(p.success_url, /^https:\/\/askcerebrum\.org\/#pro=success/);
  assert.ok(p.success_url.includes("{CHECKOUT_SESSION_ID}"));
  assert.ok(p.allow_promotion_codes);
});

await test("subscription status transitions: grace on past_due, revoke only when terminal", () => {
  assert.equal(subscriptionTransition("active"), "grant");
  assert.equal(subscriptionTransition("trialing"), "grant");
  assert.equal(subscriptionTransition("past_due"), "grant");
  assert.equal(subscriptionTransition("canceled"), "revoke");
  assert.equal(subscriptionTransition("unpaid"), "revoke");
  assert.equal(subscriptionTransition("incomplete_expired"), "revoke");
  assert.equal(subscriptionTransition("incomplete"), "ignore");
  assert.equal(subscriptionTransition("paused"), "ignore");
  assert.equal(subscriptionTransition("weird_future_status"), "ignore");
});

await test("grant email validation normalizes and rejects junk", () => {
  assert.deepEqual(validateGrantTarget("  Boss@Example.COM "), { ok: true, email: "boss@example.com" });
  assert.equal(normalizeEmail("A@B.C"), "a@b.c");
  assert.ok(!validateGrantTarget("not-an-email").ok);
  assert.ok(!validateGrantTarget("").ok);
  assert.ok(!validateGrantTarget(null).ok);
  assert.ok(!validateGrantTarget("a@b").ok);
});

// ── Webhook signature ─────────────────────────────────────────────────────

function stripeTestHeader(raw, secret, t) {
  const v1 = createHmac("sha256", secret).update(t + "." + raw).digest("hex");
  return `t=${t},v1=${v1}`;
}

await test("webhook signature verifies a genuine Stripe payload", async () => {
  const secret = "whsec_test_abc";
  const raw = JSON.stringify({ id: "evt_123", type: "invoice.paid" });
  const t = Math.floor(Date.now() / 1000);
  assert.equal(await verifyStripeWebhookSignature(raw, stripeTestHeader(raw, secret, t), secret), true);
});

await test("webhook signature rejects tampered body, wrong secret, replay", async () => {
  const secret = "whsec_test_abc";
  const raw = JSON.stringify({ id: "evt_123", type: "invoice.paid" });
  const t = Math.floor(Date.now() / 1000);
  const good = stripeTestHeader(raw, secret, t);
  assert.equal(await verifyStripeWebhookSignature(raw + "tampered", good, secret), false);
  assert.equal(await verifyStripeWebhookSignature(raw, good, "whsec_wrong"), false);
  const oldT = t - 3600;
  assert.equal(await verifyStripeWebhookSignature(raw, stripeTestHeader(raw, secret, oldT), secret), false);
  assert.equal(await verifyStripeWebhookSignature(raw, "t=abc", secret), false);
  assert.equal(await verifyStripeWebhookSignature(raw, good, ""), false);
});

await test("webhook signature accepts the test secret as fallback (test vs live mode)", async () => {
  const raw = JSON.stringify({ id: "evt_456", type: "invoice.paid" });
  const t = Math.floor(Date.now() / 1000);
  const liveSecret = "whsec_live_aaa";
  const testSecret = "whsec_test_bbb";
  // Signed with the live secret: first secret matches.
  assert.equal(
    await verifyWebhookSignatureAny(raw, stripeTestHeader(raw, liveSecret, t), [liveSecret, testSecret]),
    true
  );
  // Signed with the test secret (Stripe test-mode deliveries): fallback matches.
  assert.equal(
    await verifyWebhookSignatureAny(raw, stripeTestHeader(raw, testSecret, t), [liveSecret, testSecret]),
    true
  );
  // Signed with neither: still rejected. Empty list: rejected.
  assert.equal(
    await verifyWebhookSignatureAny(raw, stripeTestHeader(raw, "whsec_other", t), [liveSecret, testSecret]),
    false
  );
  assert.equal(await verifyWebhookSignatureAny(raw, stripeTestHeader(raw, liveSecret, t), []), false);
  assert.equal(await verifyWebhookSignatureAny(raw, stripeTestHeader(raw, liveSecret, t), [null, ""]), false);
});

await test("/api/pro/webhook rewrites to /api/pro, preserving method, headers, and body", async () => {
  const body = JSON.stringify({ id: "evt_789", type: "checkout.session.completed" });
  const original = new Request("https://askcerebrum.org/api/pro/webhook", {
    method: "POST",
    headers: { "stripe-signature": "t=1,v1=abc", "content-type": "application/json" },
    body,
  });
  const rewritten = webhookRequestFor(original);
  assert.equal(new URL(rewritten.url).pathname, "/api/pro");
  assert.equal(rewritten.method, "POST");
  assert.equal(rewritten.headers.get("stripe-signature"), "t=1,v1=abc");
  assert.equal(await rewritten.text(), body);
  // The original request is untouched.
  assert.equal(new URL(original.url).pathname, "/api/pro/webhook");
});

await test("webhook route exists and delegates to the single shared handler", async () => {
  const src = await readFile(join(root, "functions/api/pro/webhook.js"), "utf8");
  assert.match(src, /from "\.\/index\.js"/, "webhook.js must delegate to ./index.js, not duplicate the handler");
  assert.match(src, /webhookRequestFor/, "path-rewrite helper missing");
  const indexSrc = await readFile(join(root, "functions/api/pro/index.js"), "utf8");
  assert.match(indexSrc, /STRIPE_WEBHOOK_SECRET_TEST/, "handler must try the test endpoint secret");
  assert.match(indexSrc, /verifyWebhookSignatureAny/, "handler must verify against any configured secret");
});

// ── Entitlement reads + metering ──────────────────────────────────────────

await test("anonymous caller gets no AI", async () => {
  const db = mockDB();
  const gate = await resolveAiGate(envOf(db), null);
  assert.equal(gate.kind, "anonymous");
  assert.equal(aiSynthesisAllowed(gate), false);
});

await test("pro user is unlimited", async () => {
  const db = mockDB();
  db.addUser({ id: "u1", email: "pro@x.com", plan: "pro", pro_source: "subscription" });
  const gate = await resolveAiGate(envOf(db), { id: "u1", email: "pro@x.com" });
  assert.equal(gate.kind, "pro");
  assert.equal(gate.aiCap, Infinity);
  assert.equal(aiSynthesisAllowed(gate), true);
});

await test("lifetime pro is unlimited too", async () => {
  const db = mockDB();
  db.addUser({ id: "u9", email: "vip@x.com", plan: "pro", pro_source: "lifetime" });
  const gate = await resolveAiGate(envOf(db), { id: "u9", email: "vip@x.com" });
  assert.equal(gate.kind, "pro");
  assert.equal(gate.proSource, "lifetime");
  assert.equal(aiSynthesisAllowed(gate), true);
});

await test("free user meters against the quota period bucket, cap enforced", async () => {
  const db = mockDB();
  db.addUser({ id: "u2", email: "free@x.com" });
  const env = envOf(db);
  const me = { id: "u2", email: "free@x.com" };
  let gate = await resolveAiGate(env, me);
  assert.equal(gate.kind, "free");
  assert.equal(gate.aiUsed, 0);
  assert.equal(gate.aiCap, 50);
  assert.equal(aiSynthesisAllowed(gate), true);
  for (let i = 0; i < 50; i++) await recordAiAnswer(env, "u2");
  gate = await resolveAiGate(env, me);
  assert.equal(gate.aiUsed, 50);
  assert.equal(aiSynthesisAllowed(gate), false);
});

await test("usage buckets are per quota period: an old bucket does not count", async () => {
  const db = mockDB();
  db.addUser({ id: "u3", email: "m@x.com" });
  const env = envOf(db);
  db._usage.set("u3|2026-08", 99);
  const gate = await resolveAiGate(env, { id: "u3", email: "m@x.com" });
  assert.equal(gate.aiUsed, 0);
  assert.equal(aiSynthesisAllowed(gate), true);
});

await test("isProRow only trusts plan='pro'", () => {
  assert.ok(isProRow({ plan: "pro" }));
  assert.ok(!isProRow({ plan: "free" }));
  assert.ok(!isProRow({ plan: null }));
  assert.ok(!isProRow(null));
});

// ── Pro Lite ──────────────────────────────────────────────────────────────

await test("lite tier helpers: isLiteRow, tierOfRow, capsForTier", () => {
  assert.ok(isLiteRow({ plan: "lite" }));
  assert.ok(!isLiteRow({ plan: "pro" }));
  assert.ok(!isLiteRow({}));
  assert.ok(!isLiteRow(null));
  assert.equal(tierOfRow({ plan: "lite" }), "lite");
  assert.equal(tierOfRow({ plan: "pro" }), "pro");
  assert.equal(tierOfRow({ plan: null }), "free");
  assert.equal(tierOfRow(null), "free");
  assert.deepEqual(capsForTier("lite"), { ai: LITE_AI_ANSWERS, docs: LITE_DOC_READS, flowcharts: LITE_FLOWCHARTS });
  assert.equal(LITE_AI_ANSWERS, 500);
  assert.equal(LITE_DOC_READS, 30);
  assert.equal(LITE_FLOWCHARTS, 10);
  assert.equal(capsForTier("pro").ai, Infinity);
  assert.equal(capsForTier("free").ai, FREE_AI_ANSWERS_PER_QUOTA_PERIOD);
});

await test("checkout plan names map to the right paid tier", () => {
  assert.equal(tierForCheckoutPlan("lite-monthly"), "lite");
  assert.equal(tierForCheckoutPlan("lite-annual"), "lite");
  assert.equal(tierForCheckoutPlan("monthly"), "pro");
  assert.equal(tierForCheckoutPlan("annual"), "pro");
  assert.equal(tierForCheckoutPlan("student"), "pro");
  // Fail-safe default: an unknown plan name can never mint Lite.
  assert.equal(tierForCheckoutPlan("junk"), "pro");
});

await test("lite price IDs resolve server-side from env, never from the client", () => {
  const env = {
    STRIPE_PRICE_LITE_MONTHLY: "price_lm", STRIPE_PRICE_LITE_ANNUAL: "price_la",
    STRIPE_PRICE_MONTHLY: "price_m", STRIPE_PRICE_ANNUAL: "price_a",
  };
  assert.equal(priceIdForPlan(env, "lite-monthly"), "price_lm");
  assert.equal(priceIdForPlan(env, "lite-annual"), "price_la");
  assert.equal(priceIdForPlan({}, "lite-monthly"), "");
  assert.equal(tierForPriceId(env, "price_lm"), "lite");
  assert.equal(tierForPriceId(env, "price_la"), "lite");
  assert.equal(tierForPriceId(env, "price_m"), "pro");
  assert.equal(tierForPriceId(env, "price_a"), "pro");
  assert.equal(tierForPriceId(env, "price_unknown"), null);
  assert.equal(tierForPriceId(env, null), null);
});

await test("lite user meters at 500 AI answers, cap enforced", async () => {
  const db = mockDB();
  db.addUser({ id: "uL", email: "lite@x.com", plan: "lite", pro_source: "subscription" });
  const env = envOf(db);
  const me = { id: "uL", email: "lite@x.com" };
  let gate = await resolveAiGate(env, me);
  assert.equal(gate.kind, "lite");
  assert.equal(gate.aiCap, 500);
  assert.equal(gate.proSource, "subscription");
  assert.equal(aiSynthesisAllowed(gate), true);
  for (let i = 0; i < 500; i++) await recordAiAnswer(env, "uL");
  gate = await resolveAiGate(env, me);
  assert.equal(gate.aiUsed, 500);
  assert.equal(aiSynthesisAllowed(gate), false);
});

await test("lite never mints pro perks: isProRow stays false", () => {
  assert.ok(!isProRow({ plan: "lite" }));
});

await test("webhook: lite checkout grants plan='lite', never pro", async () => {
  const db = mockDB();
  db.addUser({ id: "u10", email: "litebuyer@x.com" });
  const out = await applyStripeEvent(envOf(db), {
    id: "evt_L1", type: "checkout.session.completed",
    data: { object: { payment_status: "paid", customer: "cus_L", metadata: { user_id: "u10", plan: "lite-monthly" } } },
  });
  assert.equal(out.applied, true);
  assert.equal(out.tier, "lite");
  assert.equal(db._users.get("u10").plan, "lite");
  assert.equal(db._users.get("u10").pro_source, "subscription");
});

await test("webhook: lite subscription.created grants lite with interval", async () => {
  const db = mockDB();
  db.addUser({ id: "u11", email: "litesub@x.com" });
  const out = await applyStripeEvent(envOf(db), {
    id: "evt_L2", type: "customer.subscription.created",
    data: { object: {
      customer: "cus_L2", status: "active", metadata: { user_id: "u11", plan: "lite-annual" },
      items: { data: [{ price: { recurring: { interval: "year" } } }] },
    } },
  });
  assert.equal(out.applied, true);
  const r = db._users.get("u11");
  assert.equal(r.plan, "lite");
  assert.equal(r.pro_interval, "year");
});

await test("webhook: invoice.paid with a lite price re-asserts lite, not pro", async () => {
  const db = mockDB();
  db.addUser({ id: "u12", email: "literenew@x.com", stripe_customer_id: "cus_L3" });
  const env = { DB: db, STRIPE_PRICE_LITE_MONTHLY: "price_lm" };
  const out = await applyStripeEvent(env, {
    id: "evt_L3", type: "invoice.paid",
    data: { object: { customer: "cus_L3", lines: { data: [{ price: { id: "price_lm" } }] } } },
  });
  assert.equal(out.applied, true);
  assert.equal(out.tier, "lite");
  assert.equal(db._users.get("u12").plan, "lite");
});

await test("webhook: subscription.deleted revokes lite too", async () => {
  const db = mockDB();
  db.addUser({ id: "u13", email: "litecancel@x.com", plan: "lite", pro_source: "subscription", stripe_customer_id: "cus_L4" });
  await applyStripeEvent(envOf(db), {
    id: "evt_L4", type: "customer.subscription.deleted",
    data: { object: { customer: "cus_L4", metadata: {} } },
  });
  assert.equal(db._users.get("u13").plan, null);
});

// ── Webhook → entitlement transitions ─────────────────────────────────────

await test("checkout.session.completed (paid) grants Pro and links the customer", async () => {
  const db = mockDB();
  db.addUser({ id: "u4", email: "buyer@x.com" });
  const out = await applyStripeEvent(envOf(db), {
    id: "evt_1", type: "checkout.session.completed",
    data: { object: { payment_status: "paid", customer: "cus_9", metadata: { user_id: "u4" } } },
  });
  assert.equal(out.applied, true);
  const r = db._users.get("u4");
  assert.equal(r.plan, "pro");
  assert.equal(r.pro_source, "subscription");
  assert.equal(r.stripe_customer_id, "cus_9");
});

await test("subscription.deleted revokes subscription Pro", async () => {
  const db = mockDB();
  db.addUser({ id: "u5", email: "cancel@x.com", plan: "pro", pro_source: "subscription", stripe_customer_id: "cus_5" });
  const out = await applyStripeEvent(envOf(db), {
    id: "evt_2", type: "customer.subscription.deleted",
    data: { object: { customer: "cus_5", metadata: {} } },
  });
  assert.equal(out.action, "revoke");
  const r = db._users.get("u5");
  assert.equal(r.plan, null);
});

await test("subscription.created records the billing interval", async () => {
  const db = mockDB();
  db.addUser({ id: "u7", email: "annual@x.com" });
  const out = await applyStripeEvent(envOf(db), {
    id: "evt_6", type: "customer.subscription.created",
    data: { object: {
      customer: "cus_7", status: "active", metadata: { user_id: "u7" },
      items: { data: [{ price: { recurring: { interval: "year" } } }] },
    } },
  });
  assert.equal(out.applied, true);
  const r = db._users.get("u7");
  assert.equal(r.plan, "pro");
  assert.equal(r.pro_interval, "year");
  assert.equal(intervalToPlan(r.pro_interval), "annual");
});

await test("interval survives event-order races via COALESCE", async () => {
  const db = mockDB();
  // Webhook arrives first with the interval…
  db.addUser({ id: "u8", email: "race@x.com" });
  await applyStripeEvent(envOf(db), {
    id: "evt_7", type: "customer.subscription.created",
    data: { object: {
      customer: "cus_8", status: "active", metadata: { user_id: "u8" },
      items: { data: [{ price: { recurring: { interval: "month" } } }] },
    } },
  });
  // …then checkout.session.completed lands with no interval: must not wipe it.
  await applyStripeEvent(envOf(db), {
    id: "evt_8", type: "checkout.session.completed",
    data: { object: { payment_status: "paid", customer: "cus_8", metadata: { user_id: "u8" } } },
  });
  const r = db._users.get("u8");
  assert.equal(r.pro_interval, "month");
  assert.equal(intervalToPlan(r.pro_interval), "monthly");
});

await test("subscription.deleted clears the interval too", async () => {
  const db = mockDB();
  db.addUser({ id: "u9", email: "gone@x.com", plan: "pro", pro_source: "subscription", pro_interval: "year", stripe_customer_id: "cus_9" });
  await applyStripeEvent(envOf(db), {
    id: "evt_9", type: "customer.subscription.deleted",
    data: { object: { customer: "cus_9", metadata: {} } },
  });
  const r = db._users.get("u9");
  assert.equal(r.plan, null);
  assert.equal(r.pro_interval, null);
});

await test("subscriptionInterval reads subscriptions, invoices, and sessions; rejects junk", () => {
  assert.equal(subscriptionInterval({ items: { data: [{ price: { recurring: { interval: "month" } } }] } }), "month");
  assert.equal(subscriptionInterval({ items: { data: [{ price: { recurring: { interval: "year" } } }] } }), "year");
  assert.equal(subscriptionInterval({ lines: { data: [{ price: { recurring: { interval: "year" } } }] } }), "year");
  assert.equal(subscriptionInterval({ line_items: { data: [{ price: { recurring: { interval: "month" } } }] } }), "month");
  assert.equal(subscriptionInterval({ items: { data: [{ price: { recurring: { interval: "week" } } }] } }), null);
  assert.equal(subscriptionInterval({}), null);
  assert.equal(subscriptionInterval(null), null);
  assert.equal(intervalToPlan("month"), "monthly");
  assert.equal(intervalToPlan("year"), "annual");
  assert.equal(intervalToPlan(null), null);
  assert.equal(intervalToPlan("week"), null);
});

await test("webhooks can NEVER touch a lifetime grant", async () => {
  const db = mockDB();
  db.addUser({ id: "u6", email: "vip@x.com", plan: "pro", pro_source: "lifetime" });
  const env = envOf(db);
  await applyStripeEvent(env, {
    id: "evt_3", type: "customer.subscription.deleted",
    data: { object: { customer: "cus_6", metadata: { user_id: "u6" } } },
  });
  await applyStripeEvent(env, {
    id: "evt_4", type: "customer.subscription.updated",
    data: { object: { customer: "cus_6", status: "canceled", metadata: { user_id: "u6" } } },
  });
  await applyStripeEvent(env, {
    id: "evt_5", type: "invoice.paid",
    data: { object: { customer: "cus_6" } },
  });
  const r = db._users.get("u6");
  assert.equal(r.plan, "pro");
  assert.equal(r.pro_source, "lifetime");
});

await test("invoice.payment_failed keeps Pro (grace, Stripe retries)", async () => {
  const db = mockDB();
  db.addUser({ id: "u7", email: "late@x.com", plan: "pro", pro_source: "subscription", stripe_customer_id: "cus_7" });
  const out = await applyStripeEvent(envOf(db), {
    id: "evt_6", type: "invoice.payment_failed",
    data: { object: { customer: "cus_7" } },
  });
  assert.equal(out.reason, "grace-period");
  assert.equal(db._users.get("u7").plan, "pro");
});

await test("invoice.paid re-asserts Pro after a missed subscription event", async () => {
  const db = mockDB();
  db.addUser({ id: "u8", email: "renew@x.com", stripe_customer_id: "cus_8" });
  await applyStripeEvent(envOf(db), {
    id: "evt_7", type: "invoice.payment_succeeded",
    data: { object: { customer: "cus_8" } },
  });
  const r = db._users.get("u8");
  assert.equal(r.plan, "pro");
  assert.equal(r.pro_source, "subscription");
});

await test("unknown webhook types are ignored, not fatal", async () => {
  const out = await applyStripeEvent(envOf(mockDB()), { id: "evt_8", type: "charge.refunded", data: { object: {} } });
  assert.equal(out.applied, false);
});

// ── Founder lifetime grants ───────────────────────────────────────────────

await test("founder can grant and revoke permanent Pro", async () => {
  const db = mockDB();
  db.addUser({ id: "u10", email: "friend@x.com" });
  const env = envOf(db);
  const g = await grantLifetimePro(env, "Friend@X.com");
  assert.equal(g.ok, true);
  assert.equal(db._users.get("u10").pro_source, "lifetime");
  const list = await listLifetimePros(env);
  assert.equal(list.length, 1);
  assert.equal(list[0].email, "friend@x.com");
  const r = await revokeLifetimePro(env, "friend@x.com");
  assert.equal(r.ok, true);
  assert.equal(db._users.get("u10").plan, null);
});

await test("grant fails cleanly for unknown email; revoke refuses subscription Pro", async () => {
  const db = mockDB();
  db.addUser({ id: "u11", email: "sub@x.com", plan: "pro", pro_source: "subscription" });
  const env = envOf(db);
  const g = await grantLifetimePro(env, "nobody@x.com");
  assert.equal(g.ok, false);
  assert.equal(g.code, "no-account");
  const r = await revokeLifetimePro(env, "sub@x.com");
  assert.equal(r.ok, false);
  assert.equal(r.code, "not-lifetime");
  assert.equal(db._users.get("u11").plan, "pro");
});

// ── Structural: the wiring exists where it must ───────────────────────────

await test("search.js gates all four AI waves on the Pro gate", async () => {
  const src = await readFile(join(root, "functions/api/search.js"), "utf8");
  const waveGuards = src.match(/if \(!aiOK && wavesAllowed[^\n]*\)/g) || [];
  // 2026-10-13 (fleet hardening): the delayed rescue is a fifth gated
  // AI stage (waves 1-3, the rescue, the delayed rescue). It burns
  // inference like every other wave, so it sits behind the same gate;
  // the pin now counts five and every one of them must stay gated.
  // 2026-10-14 (wave six, Job 2c): the guards read the wavesAllowed
  // lever, which is the Pro gate's aiSynthesisAllowed ANDed with the
  // serve gate (nothing citable means no synthesis at all). The Pro
  // gate still binds — the lever's definition is pinned below so the
  // rename cannot quietly unchain the waves from the authorization.
  // PIN UPDATED (2026-10-23, race budget lane): wave 1 now has a
  // sixth guard in the same gated shape, the named skip that
  // records the wave not firing when the synthesis window is too
  // small for a leg to answer in. It burns no inference and sits
  // behind the same lever, so the count is six and every one of
  // them must stay gated.
  // PIN UPDATED (2026-11-06, 100 percent answer success lane):
  // the park expiry rescue briefly made this seven gated guards;
  // it was reverted the same day on measured negative evidence
  // (two live batches, every park wait's retry re rate limited,
  // zero conversions), so the count stands at six again.
  // PIN UPDATED (2026-11-29, always answers lane): the final
  // sweep (wave 7) is a seventh gated guard in the same shape.
  // It burns inference like every other stage, so it sits behind
  // the same wavesAllowed lever; the count is seven and every
  // one of them must stay gated.
  assert.equal(waveGuards.length, 7, `expected 7 gated wave guards, found ${waveGuards.length}`);
  assert.ok(src.includes("const wavesAllowed = aiSynthesisAllowed && !serveGateNoEvidence;"),
    "the wave lever no longer derives from the Pro gate authorization");
  assert.match(src, /aiQuota:\s*\{/, "search response missing aiQuota");
  assert.match(src, /consumeAiAnswer\(env, aiGate\.userId, aiGate\.aiCap, ledger\)/, "AI answers not metered atomically");
  // Wave 4 (deterministic fallback) must stay ungated — everyone gets it.
  // The marker uses a spaced period since the dash sweep (ede6e38).
  assert.match(src, /WAVE 4 \. DETERMINISTIC EXTRACTIVE SYNTHESIS/, "wave 4 marker moved?");
});

await test("pro.js verifies webhooks before parsing the body, and gates grants on the founder", async () => {
  const src = await readFile(join(root, "functions/api/pro/index.js"), "utf8");
  const sigBranch = src.indexOf('request.headers.get("stripe-signature")');
  const bodyParse = src.indexOf("readJsonBody(request");
  assert.ok(sigBranch !== -1 && sigBranch < bodyParse, "webhook branch must precede body parsing");
  assert.match(src, /INSERT OR IGNORE INTO stripe_events/, "webhook idempotency claim missing");
  // 2026-09-20 (nuance #26): the webhook 200s BEFORE applying, so a failed
  // apply can no longer release the claim for a Stripe retry — instead the
  // claim row is marked failed (dead letter) and re-armed on retry.
  assert.match(src, /status = 'failed'/, "failed webhook applies must leave a dead-letter status, not delete the claim");
  assert.ok(!src.includes("DELETE FROM stripe_events WHERE event_id = ?"), "the old delete-the-claim-on-failure pattern must be gone");
  assert.match(src, /FOUNDER_EMAIL/, "founder gate missing");
  assert.match(src, /grantLifetimePro|revokeLifetimePro/, "lifetime grant wiring missing");
  assert.match(src, /case "list-lifetime"/, "list-lifetime action missing");
  assert.match(src, /listLifetimePros\(env\)/, "list-lifetime must call listLifetimePros(env)");
  assert.ok(!src.includes("isFounderEmail"), "undefined isFounderEmail must not be referenced");
});

await test("all three founder actions deny non-founders with 403", async () => {
  const src = await readFile(join(root, "functions/api/pro/index.js"), "utf8");
  for (const fn of ["handleGrant", "handleRevoke", "handleListLifetime"]) {
    const start = src.indexOf(`async function ${fn}`);
    assert.ok(start !== -1, fn + " missing");
    const next = src.indexOf("async function ", start + 1);
    const body = next === -1 ? src.slice(start) : src.slice(start, next);
    assert.match(body, /founderCheck/, `${fn} must use founderCheck`);
    assert.match(body, /403/, `${fn} must deny with 403`);
  }
});

await test("auth.js GET enriches the session with isPro + isFounder", async () => {
  const src = await readFile(join(root, "functions/api/auth.js"), "utf8");
  assert.match(src, /user\.isPro/, "isPro missing from auth GET");
  assert.match(src, /user\.isFounder/, "isFounder missing from auth GET");
});

await test("schema carries the Pro columns and tables", async () => {
  const schema = await readFile(join(root, "schema.sql"), "utf8");
  for (const col of ["plan", "pro_source", "pro_granted_at", "pro_interval", "stripe_customer_id"]) {
    assert.match(schema, new RegExp(col + "\\s+TEXT|INTEGER"), `users.${col} missing from schema.sql`);
  }
  assert.match(schema, /CREATE TABLE IF NOT EXISTS pro_usage/, "pro_usage missing");
  assert.match(schema, /CREATE TABLE IF NOT EXISTS stripe_events/, "stripe_events missing");
  const helpers = await readFile(join(root, "functions/lib/authHelpers.js"), "utf8");
  assert.match(helpers, /ADD COLUMN plan TEXT/, "self-healing ALTER for plan missing");
});

await test("frontend carries aiQuota from the search response into each turn", async () => {
  const src = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");
  assert.match(src, /aiQuota: data\.aiQuota \|\| null/, "turn construction drops aiQuota");
});

await test("answer footnote nudges gated users toward Pro or sign-in", async () => {
  const src = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");
  assert.match(src, /t\.aiQuota && t\.aiQuota\.gated === "free-cap"/, "free-cap nudge missing");
  assert.match(src, /t\.aiQuota && t\.aiQuota\.gated === "signin-required"/, "signin-required nudge missing");
  assert.match(src, /cb:open-pro/, "pro modal opener event missing");
  assert.match(src, /cb:open-auth/, "auth opener event missing");
});

await test("Pro palette exists and is gated to Pro members", async () => {
  const src = await readUiSrc();
  assert.match(src, /Pro:\s+\{ dark: true/, "Pro palette missing from PALETTES");
  assert.match(src, /"Pro Violet":\s+\{ dark: true/, "Pro Violet palette missing from PALETTES");
  assert.match(src, /"Pro Abyss":\s+\{ dark: true/, "Pro Abyss palette missing from PALETTES");
  assert.match(src, /"Pro Ember":\s+\{ dark: true/, "Pro Ember palette missing from PALETTES");
  assert.match(src, /const isProPalette = \(pn\) => PRO_PALETTE_NAMES\.indexOf\(pn\) !== -1/, "isProPalette helper missing");
  assert.match(src, /!isProPalette\(pn\) \|\| \(user && user\.isPro\)/, "theme picker does not gate the Pro palettes");
  assert.match(src, /isProPalette\(paletteName\) && !\(user && user\.isPro\) \? "Dark" : paletteName/, "P resolution does not fall back for non-Pro");
});

await test("Pro badge renders on profile and in the account menu", async () => {
  const src = await readUiSrc();
  assert.match(src, /function ProBadge/, "ProBadge component missing");
  // Render sites use local receiver shapes now (the badge renders at 8+
  // sites): the Usage/profile header reads a local isPro, the account
  // chip reads user.isPro, member rows read their row object.
  assert.match(src, /\{isPro && <ProBadge/, "profile badge wiring missing");
  assert.match(src, /\{user\.isPro && <ProBadge/, "account menu badge wiring missing");
  assert.match(src, /\{u\.isPro && <ProBadge/, "member-row badge wiring missing");
});

await test("workspace film is back without the Pro reel toggle", async () => {
  const src = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");
  const introSrc = await readFile(join(root, "src/intro.jsx"), "utf8");
  // 2026-10-05 (revised): the workspace reel is back, executed darker — but
  // the Pro reel toggle (members-only footage) stays retired.
  // 2026-10-08 (refreshed): Dusty asked for video back on intro + main page.
  // Two mounts: calm reel and workspace backdrop.
  // 2026-10-13 plate redesign superseded the intro mount (the door is
  // the DotField now): two mounts remain, calm reel and workspace.
  // 2026-10-13 (later, Dusty's directive): the old intro door is restored
  // and improved, so the intro mount is back: three mounts again (intro,
  // calm, workspace). Pin updated to the corrected contract.
  // 2026-10-16 (Dusty's directive): the intro is rebuilt in the app's
  // design language and mounts no reel; two mounts stand again (calm,
  // workspace). Pin updated to the corrected contract.
  // 2026-10-20 (Dusty's verdict on the ledger door): the cinematic
  // door is restored and the intro mount returns; three mounts stand
  // (intro, calm, workspace). Pin updated to the corrected contract.
  // 2026-10-28 (evening, the owner's material order): the door's
  // reel is retired and replaced by the authored IntroAtmosphere;
  // two mounts stand (calm, workspace). Pin updated to the
  // corrected contract.
  assert.ok(!/Pro cinematic reel/.test(src), "Pro reel setting still present in Settings");
  assert.ok(!/Pro cinematic reel/.test(introSrc), "Pro reel setting still present in intro");
  /* Correct fix (2026-11-02): no CinematicFilm mounts stand in
     the entered app or on the door; the incident found the reel
     among the wash layers, and its removal is the contract now.
     The Pro reel toggle stays retired either way. */
  const filmMounts = (src.match(/<CinematicFilm/g) || []).concat(introSrc.match(/<CinematicFilm/g) || []);
  assert.strictEqual(filmMounts.length, 0, `expected no CinematicFilm mounts, found ${filmMounts.length}`);
});

await test("settings account tab hosts the Pro section and founder grant panel", async () => {
  const src = await readUiSrc();
  assert.match(src, /<ProAccountSection/, "ProAccountSection not rendered in settings");
  assert.match(src, /user\.isFounder && \(/, "founder grant panel not gated on isFounder");
  assert.match(src, /<ProGrantPanel/, "ProGrantPanel not rendered");
  assert.match(src, /function ProModal/, "ProModal missing");
});

await test("pro.js GET exposes quota and billing shapes the UI reads", async () => {
  const src = await readFile(join(root, "functions/api/pro/index.js"), "utf8");
  assert.match(src, /quota: \{ used: gate\.aiUsed, cap:/, "quota shape missing from GET");
  assert.match(src, /billing: \{/, "billing shape missing from GET");
  assert.match(src, /intervalToPlan\(/, "intervalToPlan not used in GET");
});

await test("checkout return is verified server-side, never trusted", async () => {
  const src = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");
  assert.match(src, /#pro=/, "pro return hash handling missing");
  assert.match(src, /apiProPost\("verify-session"/, "verify-session not called on return");
});

await test("frontend grant panel reads the backend's { ok, email } shape", async () => {
  const src = await readUiSrc();
  assert.ok(!src.includes("${r.user.email}"), "grant panel must not interpolate r.user.email (backend returns r.email)");
  assert.match(src, /Permanent Pro granted to \$\{r\.email\}/, "grant success message must use r.email");
});

await test("search.js resolves the AI gate BEFORE every early AI path", async () => {
  const src = await readFile(join(root, "functions/api/search.js"), "utf8");
  const gateAt = src.indexOf("await proLib.resolveAiGate");
  assert.ok(gateAt !== -1, "gate resolution missing");
  for (const marker of ["respondFromContext", "await answerConversationally(", "earlyHit && earlyHit.answer", "describeImage(body.image"]) {
    const at = src.indexOf(marker);
    assert.ok(at !== -1, marker + " missing");
    assert.ok(gateAt < at, `gate must precede ${marker} (quota bypass)`);
  }
  assert.match(src, /const meterAiAnswer = async/, "meterAiAnswer helper missing");
  assert.match(src, /const aiQuotaPayload = \(\)/, "aiQuotaPayload helper missing");
});

await test("search.js early AI paths are gated and metered, never a bypass", async () => {
  const src = await readFile(join(root, "functions/api/search.js"), "utf8");
  // Cached answers: served only when allowed, metered when served.
  assert.match(src, /if \(earlyHit && earlyHit\.answer && aiSynthesisAllowed\)/, "early cache hit must check the gate");
  assert.match(src, /if \(cachedAnswer && cachedAnswer\.score >= 2 && aiSynthesisAllowed\)/, "pipeline cache hit must check the gate");
  // Follow-up transforms: the pure-formatting 'sources' action stays free; the rest gate + meter.
  assert.match(src, /burnsInference = action !== "sources"/, "context-action inference split missing");
  assert.match(src, /if \(burnsInference && !aiSynthesisAllowed\)/, "context follow-ups must gate");
  // Persona chat (both entry points) gates + meters.
  const personaGates = src.match(/if \(!aiSynthesisAllowed\) \{/g) || [];
  assert.ok(personaGates.length >= 2, `persona paths must gate (found ${personaGates.length})`);
  // Vision description is provider-backed AI: gated.
  assert.match(src, /openRouterKey\(env\) && aiSynthesisAllowed/, "describeImage must be gated");
});

await test("Pro badge is exposed on public identity surfaces", async () => {
  const dataSrc = await readFile(join(root, "functions/api/data.js"), "utf8");
  assert.match(dataSrc, /isPro: row\.plan === "pro"/, "public-profile must expose isPro");
  assert.match(dataSrc, /isPro: r\.plan === "pro"/, "people search must expose isPro");
  assert.match(dataSrc, /isPro: fr\.plan === "pro"/, "founder card must expose isPro");
  const uiSrc = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");
  assert.match(uiSrc, /\{u\.isPro && <ProBadge/, "PublicProfile must render the badge");
  assert.match(uiSrc, /\{r\.isPro && <ProBadge/, "people search cards must render the badge");
  // 2026-10-23 (huge audit redo): the founder card no longer renders in
  // people search at all, so there is no founder card badge left to pin.
  // The server founderCard above still carries isPro for any surface
  // that ever shows it again.
});

await test("founder is Pro by definition via a one-time self-grant", async () => {
  const src = await readFile(join(root, "functions/api/auth.js"), "utf8");
  assert.match(src, /pro_source = 'lifetime'/, "founder self-grant must be lifetime");
  assert.match(src, /plan != 'pro'/, "self-grant must be idempotent (no-op when already pro)");
  assert.match(src, /COALESCE\(pro_granted_at/, "self-grant must not clobber an existing grant timestamp");
});

await test("Pro surfaces stay inside 320px: no fixed-width traps", async () => {
  const src = await readUiSrc();
  // Grant panel input: fluid, wraps with its button.
  assert.ok(!src.includes('fontFamily: "var(--cb-body)", width: 200'), "grant email input must not be a fixed 200px");
  assert.match(src, /flex: "1 1 160px"[\s\S]{0,80}maxWidth: 260/, "grant input must flex within a max width");
  // Pricing plans on narrow screens: the desktop comparison table is
  // hidden and the plans render as a vertical stack of full-width tier
  // cards (.cb-usage-cards) — the old flex-basis card row is gone, and
  // with it the 200px basis this test used to pin.
  assert.match(src, /className="cb-usage-cards"/, "stacked plan cards missing");
  assert.match(src, /\.cb-usage-table-desktop \{ display: none; \}[\s\S]{0,120}\.cb-usage-cards \{ display: flex; flex-direction: column/, "plan cards must stack in a column on narrow screens");
  // Usage meter row: renders through the Row/UIRow anatomy (labels wrap via
  // overflowWrap:anywhere above) with a real progressbar and used-of-cap text.
  assert.match(src, /const meterRow = \(label, used, cap/, "usage meterRow helper missing");
  assert.match(src, /role="progressbar"[\s\S]*?aria-valuemax=\{cap\}/, "usage meter must be a real progressbar");
  // Theme picker: five palettes must wrap on 320px.
  assert.match(src, /flex: "1 1 100px"[\s\S]{0,220}PALETTES\[pn\]\.bg/, "theme swatches must wrap");
  // Settings rows: long emails wrap instead of pushing controls off-screen.
  assert.match(src, /overflowWrap: "anywhere"/, "UIRow labels must wrap long strings");
});

await test("in-app pricing surfaces present every tier, not just Free and Pro", async () => {
  const src = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");
  // Pricing page hero cards: Lite and Pro Student stand next to Free and
  // Cerebrum Pro, with the verified prices from proEntitlement/legalContent.
  // 2026-10-26 (AI feel purge): the stock persona labels ("For the
  // steady researcher" and friends) were removed from the tier cards;
  // the pins now match the card shape without them.
  assert.match(src, /name: "Pro Lite", price: "\$3\.99\/month or \$39\/year"/, "pricing hero cards missing the Pro Lite card");
  assert.match(src, /500 AI answers, 30 document reads, and 10 diagrams every 5 days/, "Pro Lite hero card must carry the real Lite allowances");
  assert.match(src, /name: "Pro Student", price: "\$7\.99\/month for the first 12 months"/, "pricing hero cards missing the Pro Student card");
  assert.match(src, /Full Cerebrum Pro at a student price/, "student hero card must say it grants full Pro");
  assert.match(src, /Renews at \$20 per month after the first 12 months/, "student hero card must state the renewal price");
  // The membership comment matches the entitlement constant (500, not 150).
  assert.ok(!src.includes("at 150/30/10"), "stale comment still claims Lite is 150 AI answers");
  assert.match(src, /Lite \$3\.99\/mo \+ \$39\/yr at 500\/30\/10/, "membership comment must carry the real Lite numbers");
  // Usage compare table: a Pro Student column with full Pro allowances,
  // and its action preselects the Student plan like Lite preselects Lite.
  assert.match(src, /\{ id: "student", name: "Pro Student", ai: "Unlimited", docs: "Unlimited", flow: "Unlimited", price: "\$7\.99\/mo for 12 months, then \$20\/mo" \}/, "compare table missing the Pro Student column");
  assert.match(src, /id === "student" \? "student" : undefined/, "compare table student action must preselect the Student plan");
  assert.match(src, /id === "student" \? "Get Student"/, "compare table student action label missing");
  // Usage upgrade panel: a student path next to the Pro and Lite buttons.
  assert.match(src, /Students: full Pro for \$7\.99\/mo/, "usage upgrade panel missing the student path");
  assert.match(src, /onOpenPro\("student"\)/, "usage upgrade panel student button must open the Student plan");
  // Settings membership section: Pro Student is named with its terms, and
  // its See plans control preselects the Student plan.
  const settings = await readFile(join(root, "src/settings.jsx"), "utf8");
  assert.match(settings, /label="Pro Student"/, "settings membership section missing the Pro Student row");
  assert.match(settings, /Full Pro for \$7\.99\/month for the first 12 months with a verified college email/, "settings student row must carry the verified student terms");
  assert.match(settings, /onOpenPro\("student"\)/, "settings student row must preselect the Student plan");
});

await test("lifetime list API speaks { email, granted_at }", async () => {
  const src = await readFile(join(root, "functions/lib/proEntitlement.js"), "utf8");
  assert.match(src, /granted_at: r\.pro_granted_at \|\| null/, "listLifetimePros must normalize the column to granted_at");
});

// ── Behavioral quota edges ──────────────────────────────────────────────

await test("free 49/50 allows one more; 50/50 denies (exact boundary)", async () => {
  const db = mockDB();
  db.addUser({ id: "u20", email: "edge@x.com" });
  const env = envOf(db);
  const me = { id: "u20", email: "edge@x.com" };
  for (let i = 0; i < 49; i++) await recordAiAnswer(env, "u20");
  let gate = await resolveAiGate(env, me);
  assert.equal(gate.aiUsed, 49);
  assert.equal(aiSynthesisAllowed(gate), true, "49/50 must still allow AI");
  await recordAiAnswer(env, "u20");
  gate = await resolveAiGate(env, me);
  assert.equal(gate.aiUsed, 50);
  assert.equal(aiSynthesisAllowed(gate), false, "50/50 must deny AI");
});

await test("concurrent recordAiAnswer calls never lose increments", async () => {
  const db = mockDB();
  db.addUser({ id: "u21", email: "race@x.com" });
  const env = envOf(db);
  await Promise.all(Array.from({ length: 60 }, () => recordAiAnswer(env, "u21")));
  const gate = await resolveAiGate(env, { id: "u21", email: "race@x.com" });
  assert.equal(gate.aiUsed, 60, "atomic upsert must not drop parallel increments");
  assert.equal(aiSynthesisAllowed(gate), false, "60/50 must be over the cap");
});

// ── Atomic quota consumption (2026-09-15) ─────────────────────────────────
// consume* folds the cap check into the increment: one D1 statement, so
// concurrent requests can never overshoot a cap or drive usage negative.

await test("20 concurrent consumes against cap 1 → exactly 1 allowed", async () => {
  const db = mockDB();
  db.addUser({ id: "u40", email: "race2@x.com" });
  const env = envOf(db);
  const results = await Promise.all(
    Array.from({ length: 20 }, () => consumeAiAnswer(env, "u40", 1))
  );
  const allowedCount = results.filter((r) => r.allowed).length;
  assert.equal(allowedCount, 1, `expected exactly 1 allowed, got ${allowedCount}`);
  const gate = await resolveAiGate(env, { id: "u40", email: "race2@x.com" });
  assert.equal(gate.aiUsed, 1, "bucket must hold exactly the one consumed unit");
  // Note: the gate's tier cap is 50 (free), while this test raced on an
  // explicit cap of 1 — the bucket count is what proves atomicity here.
});

await test("consume at exactly the cap is denied; one below is allowed", async () => {
  const db = mockDB();
  const env = envOf(db);
  for (let i = 1; i <= 3; i++) {
    const r = await consumeDocRead(env, "u41", 3);
    assert.ok(r.allowed, `consume ${i}/3 must be allowed`);
    assert.equal(r.used, i, `used must read ${i} after consume ${i}`);
  }
  const denied = await consumeDocRead(env, "u41", 3);
  assert.ok(!denied.allowed, "consume at exactly the cap must be denied");
  assert.equal(denied.used, 3, "denied consume reports the true count");
  assert.equal(await getDocReads(env, "u41"), 3, "denied consume must not move the bucket");
});

await test("hammering all three buckets never drives usage negative or past the cap", async () => {
  const db = mockDB();
  const env = envOf(db);
  const ai = await Promise.all(Array.from({ length: 60 }, () => consumeAiAnswer(env, "u42", 5)));
  const docs = await Promise.all(Array.from({ length: 60 }, () => consumeDocRead(env, "u42", 3)));
  const charts = await Promise.all(Array.from({ length: 60 }, () => consumeFlowchart(env, "u42", 1)));
  assert.equal(ai.filter((r) => r.allowed).length, 5, "ai bucket must allow exactly 5");
  assert.equal(docs.filter((r) => r.allowed).length, 3, "doc bucket must allow exactly 3");
  assert.equal(charts.filter((r) => r.allowed).length, 1, "flowchart bucket must allow exactly 1");
  const gate = await resolveAiGate(env, { id: "u42", email: "hammer@x.com" });
  assert.ok(gate.aiUsed >= 0 && gate.aiUsed <= 5, `aiUsed=${gate.aiUsed} out of [0,5]`);
  const d = await getDocReads(env, "u42");
  assert.ok(d >= 0 && d <= 3, `doc_reads=${d} out of [0,3]`);
  const f = await getFlowchartCount(env, "u42");
  assert.ok(f >= 0 && f <= 1, `flowcharts=${f} out of [0,1]`);
});

await test("lite cap 500 enforced atomically, not just free's 50", async () => {
  const db = mockDB();
  db.addUser({ id: "u43", email: "lite2@x.com", plan: "lite", pro_source: "subscription" });
  const env = envOf(db);
  const results = await Promise.all(
    Array.from({ length: 600 }, () => consumeAiAnswer(env, "u43", LITE_AI_ANSWERS))
  );
  assert.equal(results.filter((r) => r.allowed).length, 500, "exactly 500 of 600 concurrent consumes allowed");
  const gate = await resolveAiGate(env, { id: "u43", email: "lite2@x.com" });
  assert.equal(gate.kind, "lite");
  assert.equal(gate.aiUsed, 500);
  assert.equal(aiSynthesisAllowed(gate), false);
  const denied = await consumeAiAnswer(env, "u43", LITE_AI_ANSWERS);
  assert.ok(!denied.allowed, "501st lite consume must be denied");
});

await test("pro unlimited skips the consume: no DB write, always allowed", async () => {
  const db = mockDB();
  db.addUser({ id: "u44", email: "pro2@x.com", plan: "pro", pro_source: "subscription" });
  const env = envOf(db);
  const r = await consumeAiAnswer(env, "u44", Infinity);
  assert.ok(r.allowed, "pro (Infinity cap) must be allowed");
  assert.equal(r.used, 0);
  const r2 = await consumeDocRead(env, "u44", null);
  assert.ok(r2.allowed, "pro (null cap, the document.js shape) must be allowed");
  assert.equal(db._usage.size, 0, "pro consume must not write an ai_answers row");
  assert.equal(db._docReads.size, 0, "pro consume must not write a doc_reads row");
  assert.equal(db._flowcharts.size, 0, "pro consume must not write a flowcharts row");
});

await test("consumes in one quota period don't leak into another period", async () => {
  const db = mockDB();
  const env = envOf(db);
  const realNow = Date.now;
  try {
    for (let i = 0; i < FREE_AI_ANSWERS_PER_QUOTA_PERIOD; i++) {
      assert.ok((await consumeAiAnswer(env, "u45", FREE_AI_ANSWERS_PER_QUOTA_PERIOD)).allowed);
    }
    const full = await consumeAiAnswer(env, "u45", FREE_AI_ANSWERS_PER_QUOTA_PERIOD);
    assert.ok(!full.allowed, "full period must deny");
    assert.equal(full.used, FREE_AI_ANSWERS_PER_QUOTA_PERIOD);
    // One full quota period forward: the bucket is fresh again.
    Date.now = () => realNow() + FREE_QUOTA_PERIOD_DAYS * 24 * 3600 * 1000;
    const fresh = await consumeAiAnswer(env, "u45", FREE_AI_ANSWERS_PER_QUOTA_PERIOD);
    assert.ok(fresh.allowed, "new period must allow");
    assert.equal(fresh.used, 1, "new period starts at 1, not 16");
  } finally {
    Date.now = realNow;
  }
});

// ── Document-read + flowchart metering (2026-09-15: free 3 docs, 1 chart) ──

await test("free doc-read bucket: 0→3 increments, caps are 3 and 1", async () => {
  assert.equal(FREE_DOC_READS_PER_QUOTA_PERIOD, 3, "doc cap must be 3");
  assert.equal(FREE_FLOWCHARTS_PER_QUOTA_PERIOD, 1, "flowchart cap must be 1");
  const db = mockDB();
  db.addUser({ id: "u30", email: "doc@x.com" });
  const env = envOf(db);
  assert.equal(await getDocReads(env, "u30"), 0);
  assert.equal(await getFlowchartCount(env, "u30"), 0);
  for (let i = 1; i <= 3; i++) assert.equal(await recordDocRead(env, "u30"), i);
  assert.equal(await recordFlowchart(env, "u30"), 1);
  assert.equal(await getDocReads(env, "u30"), 3);
  assert.equal(await getFlowchartCount(env, "u30"), 1);
});

await test("doc reads and flowchart saves use separate buckets from AI answers", async () => {
  const db = mockDB();
  db.addUser({ id: "u31", email: "sep@x.com" });
  const env = envOf(db);
  await recordAiAnswer(env, "u31");
  await recordDocRead(env, "u31");
  await recordFlowchart(env, "u31");
  const gate = await resolveAiGate(env, { id: "u31", email: "sep@x.com" });
  assert.equal(gate.aiUsed, 1, "AI bucket must hold exactly the AI increments");
  assert.equal(await getDocReads(env, "u31"), 1, "doc bucket must hold exactly the doc increments");
  assert.equal(await getFlowchartCount(env, "u31"), 1, "flowchart bucket must hold exactly the chart increments");
});

await test("document endpoint gates: sign-in required, free 3 per quota period, quota in response", async () => {
  const src = await readFile(join(root, "functions/api/document.js"), "utf8");
  assert.match(src, /auth_required/, "document endpoint must require sign-in");
  assert.match(src, /FREE_DOC_READS_PER_QUOTA_PERIOD/, "document endpoint must use the free doc cap");
  assert.match(src, /doc_quota_exhausted/, "document endpoint must return a quota code at the cap");
  assert.match(src, /consumeDocRead\(env, docUser\.id, docCap\)/, "document endpoint must atomically consume the doc read at the gate");
  assert.match(src, /quota: docQuota\(\)/, "document responses must carry the quota shape");
});

await test("flowchart-allow peeks and the account write meters new charts", async () => {
  const src = await readFile(join(root, "functions/api/pro/index.js"), "utf8");
  assert.match(src, /case "flowchart-allow"/, "pro.js must route flowchart-allow");
  const allowStart = src.indexOf("async function handleFlowchartAllow");
  const allow = src.slice(allowStart, src.indexOf("// ── POST: list-lifetime", allowStart));
  assert.ok(!allow.includes("consumeFlowchart"), "the allow door spends nothing, a save that never lands is free");
  assert.match(allow, /getFlowchartCount/, "the allow door reads the true count");
  const dataSrc = await readFile(join(root, "functions/api/data.js"), "utf8");
  assert.match(dataSrc, /consumeFlowchart\(env, user\.id, cap\)/, "the data write atomically consumes for new diagram ids");
  assert.match(dataSrc, /user_flowchart_known_ids/, "the write compares ids with the known ledger");
  assert.match(src, /docReads,\n    flowcharts,/, "pro status must expose docReads and flowcharts");
});

await test("cached AI answers are gated and charged, never a quota bypass", async () => {
  const src = await readFile(join(root, "functions/api/search.js"), "utf8");
  const hit = src.indexOf("if (earlyHit && earlyHit.answer && aiSynthesisAllowed)");
  assert.ok(hit !== -1, "cache-hit serve must require aiSynthesisAllowed");
  const block = src.slice(hit, hit + 1200);
  assert.match(block, /await meterAiAnswer\(\)/, "served cache hit must charge the free bucket");
});

await test("context follow-ups (summary/explain/translate) are gated and metered", async () => {
  const src = await readFile(join(root, "functions/api/search.js"), "utf8");
  assert.match(src, /const burnsInference = action !== "sources"/, "follow-up burn classification missing");
  assert.match(src, /if \(burnsInference && !aiSynthesisAllowed\)/, "follow-ups must gate on the Pro gate");
});

await test("Wave 4 never throws on a missing query: searchQuery is hoisted (regression)", async () => {
  const src = await readFile(join(root, "functions/api/search.js"), "utf8");
  // The 2026-09-15 incident: searchQuery was block-scoped inside the
  // fresh-search branch, so Wave 4's no-results path threw ReferenceError
  // whenever the AI waves were skipped (anonymous gate) or all failed.
  assert.match(src, /let searchQuery = query;/, "searchQuery must be hoisted to function scope");
  assert.ok(!src.includes("let searchQuery = resolvedSearchQuery || query;"), "block-scoped shadow must be gone");
});

await test("lifetime Pro survives EVERY Stripe event type, not just three", async () => {
  const db = mockDB();
  db.addUser({ id: "u22", email: "vip2@x.com", plan: "pro", pro_source: "lifetime" });
  const env = envOf(db);
  const events = [
    { id: "evt_20", type: "checkout.session.completed", data: { object: { payment_status: "paid", metadata: { user_id: "u22" }, customer: "cus_22" } } },
    { id: "evt_21", type: "customer.subscription.created", data: { object: { status: "active", metadata: { user_id: "u22" } } } },
    { id: "evt_22", type: "customer.subscription.updated", data: { object: { status: "past_due", metadata: { user_id: "u22" } } } },
    { id: "evt_23", type: "customer.subscription.deleted", data: { object: { metadata: { user_id: "u22" } } } },
    { id: "evt_24", type: "invoice.paid", data: { object: { customer: "cus_22" } } },
    { id: "evt_25", type: "invoice.payment_failed", data: { object: { customer: "cus_22" } } },
  ];
  for (const e of events) await applyStripeEvent(env, e);
  const r = db._users.get("u22");
  assert.equal(r.plan, "pro");
  assert.equal(r.pro_source, "lifetime");
  const gate = await resolveAiGate(env, { id: "u22", email: "vip2@x.com" });
  assert.equal(gate.kind, "pro", "lifetime grant must keep unlimited AI after every webhook");
});

// ── Student perk (2026-09-15) ─────────────────────────────────────────────
// $7.99/mo for 12 months for verified college students: a Stripe coupon
// (60.05% off the $20 monthly price, repeating 12 months) applied at
// checkout, gated behind a 6-digit code sent to a .edu/.ac.uk email.

await test("student plan is in the closed plan enum", () => {
  assert.ok(isValidProPlan("student"));
  assert.equal(PRO_PLANS.student.usd, 7.99);
  assert.equal(PRO_PLANS.student.couponMonths, 12);
  assert.equal(PRO_PLANS.student.interval, "month");
});

await test("student coupon math: 60.05% off $20 is $7.99", () => {
  // The Stripe coupon lH69uzQn is percent_off=60.05, repeating 12 months.
  assert.equal(Math.round(2000 * (1 - 0.6005)), 799);
});

await test("isStudentEmail accepts academic domains only", () => {
  assert.ok(isStudentEmail("kid@stanford.edu"));
  assert.ok(isStudentEmail("kid@mail.harvard.edu"));
  assert.ok(isStudentEmail("KID@OX.AC.UK"));
  assert.ok(!isStudentEmail("kid@gmail.com"));
  assert.ok(!isStudentEmail("kid@edu.com"));
  assert.ok(!isStudentEmail("kid@fakeedu"));
  assert.ok(!isStudentEmail("not-an-email"));
  assert.ok(!isStudentEmail(""));
  assert.ok(!isStudentEmail(null));
});

await test("checkout params apply the student coupon only when given", () => {
  const withCoupon = buildCheckoutParams({
    userId: "u1", email: "a@b.c", customerId: "cus_1",
    priceId: "price_m", plan: "student", origin: "https://x", couponId: "lH69uzQn",
  });
  assert.equal(withCoupon["discounts[0][coupon]"], "lH69uzQn");
  assert.equal(withCoupon["line_items[0][price]"], "price_m");
  assert.equal(withCoupon["metadata[plan]"], "student");
  const plain = buildCheckoutParams({
    userId: "u1", email: "a@b.c", customerId: "cus_1",
    priceId: "price_m", plan: "monthly", origin: "https://x",
  });
  assert.ok(!("discounts[0][coupon]" in plain), "no coupon key without a coupon");
});

await test("student verification: issue → wrong code → right code → consume once", async () => {
  const db = mockDB();
  const env = envOf(db);
  const issued = await issueStudentCode(env, "u30", "kid@mit.edu");
  assert.ok(issued.ok, "issue should succeed");
  assert.match(issued.code, /^\d{6}$/);

  const wrong = await checkStudentCode(env, "u30", "kid@mit.edu", "000000");
  assert.ok(!wrong.ok && wrong.reason === "wrong_code");
  const row = db._student.get(db._student.keys().next().value);
  assert.equal(row.attempts, 1, "wrong guess increments attempts");

  const right = await checkStudentCode(env, "u30", "kid@mit.edu", issued.code);
  assert.ok(right.ok, "correct code verifies");

  const usable = await getUsableStudentVerification(env, "u30");
  assert.ok(usable && usable.email === "kid@mit.edu");

  assert.ok(await consumeStudentVerification(env, usable.id), "first consume wins");
  assert.ok(!(await consumeStudentVerification(env, usable.id)), "second consume loses");
  assert.equal(await getUsableStudentVerification(env, "u30"), null, "consumed verification is no longer usable");
});

await test("student verification: one discount per account and per email", async () => {
  const db = mockDB();
  const env = envOf(db);
  const a = await issueStudentCode(env, "u31", "a@college.edu");
  assert.ok(a.ok);
  assert.ok((await checkStudentCode(env, "u31", "a@college.edu", a.code)).ok);

  // Same account, different email → blocked (one per account).
  const b = await issueStudentCode(env, "u31", "b@college.edu");
  assert.ok(!b.ok && b.reason === "user_already_verified");

  // Same email, different account → blocked (one per academic email).
  const c = await issueStudentCode(env, "u32", "a@college.edu");
  assert.ok(!c.ok && c.reason === "already_verified");
});

await test("student verification: codes die after 5 wrong guesses", async () => {
  const db = mockDB();
  const env = envOf(db);
  const issued = await issueStudentCode(env, "u33", "c@college.edu");
  assert.ok(issued.ok);
  for (let i = 0; i < 5; i++) {
    const r = await checkStudentCode(env, "u33", "c@college.edu", "000000");
    assert.equal(r.reason, "wrong_code");
  }
  const dead = await checkStudentCode(env, "u33", "c@college.edu", "000000");
  assert.equal(dead.reason, "too_many_attempts");
  assert.equal(db._student.size, 0, "burned code row is deleted");
});

await test("student verification: re-issue replaces the pending code", async () => {
  const db = mockDB();
  const env = envOf(db);
  const first = await issueStudentCode(env, "u34", "d@college.edu");
  assert.ok(first.ok);
  const second = await issueStudentCode(env, "u34", "d@college.edu");
  assert.ok(second.ok, "re-issue before verification is allowed");
  const stale = await checkStudentCode(env, "u34", "d@college.edu", first.code);
  assert.ok(!stale.ok, "the old code no longer verifies");
  const fresh = await checkStudentCode(env, "u34", "d@college.edu", second.code);
  assert.ok(fresh.ok, "the new code verifies");
});

// ══════════════════════════════════════════════════════════════════════════
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

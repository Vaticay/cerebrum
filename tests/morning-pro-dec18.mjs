/**
 * Morning wave Dec 18 2026, lane A. Pins H1, H2, M1 from the Dec 17
 * evening lane E hunt. Real pro handlers, fake D1, stubbed Stripe fetch.
 * Run with: node tests/morning-pro-dec18.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pro = await import(join(root, "functions/api/pro/index.js"));
const ent = await import(join(root, "functions/lib/proEntitlement.js"));
const { signJWT } = await import(join(root, "functions/lib/authHelpers.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log("  ok " + name); }
  catch (e) { failures.push({ name, error: e }); console.log("  FAIL " + name + "\n      " + (e && e.message)); }
}

// Fake D1 covering the SQL shapes the pro handlers and entitlement lib use.
function fakeDB() {
  const users = new Map();
  const student = new Map();
  const rates = new Map();
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  return {
    _users: users, _student: student,
    addUser(row) {
      users.set(row.id, { plan: null, pro_source: null, pro_interval: null, stripe_customer_id: null, email_lower: (row.email || "").toLowerCase(), ...row });
    },
    addStudent(row) {
      student.set(row.id, { verified_at: Date.now(), used_at: null, attempts: 0, expires_at: Date.now() + 900000, ...row });
    },
    async exec() {},
    prepare(sql) {
      const q = norm(sql);
      return {
        bind(...args) {
          const first = async () => {
            if (q.startsWith("SELECT epoch, tombstoned_at FROM session_epochs")) return null;
            if (q.startsWith("SELECT id, email FROM users WHERE id = ?")) {
              const r = users.get(args[0]); return r ? { id: r.id, email: r.email } : null;
            }
            if (q.startsWith("SELECT plan, pro_source, pro_interval, stripe_customer_id FROM users WHERE id = ?")) {
              const r = users.get(args[0]);
              return r ? { plan: r.plan, pro_source: r.pro_source, pro_interval: r.pro_interval, stripe_customer_id: r.stripe_customer_id } : null;
            }
            if (q.startsWith("SELECT plan FROM users WHERE id = ?")) {
              const r = users.get(args[0]); return r ? { plan: r.plan } : null;
            }
            if (q.startsWith("SELECT id FROM users WHERE stripe_customer_id = ?")) {
              for (const [id, r] of users) if (r.stripe_customer_id === args[0]) return { id };
              return null;
            }
            if (q.startsWith("SELECT ai_answers FROM pro_usage")) return null;
            if (q.startsWith("SELECT count FROM rate_limits WHERE k = ?")) {
              const n = rates.get(args[0]); return n == null ? null : { count: n };
            }
            if (q.startsWith("SELECT id, email, verified_at FROM student_verifications WHERE user_id = ? AND verified_at IS NOT NULL AND used_at IS NULL")) {
              for (const r of student.values()) if (r.user_id === args[0] && r.verified_at != null && r.used_at == null) return { id: r.id, email: r.email, verified_at: r.verified_at };
              return null;
            }
            if (q.startsWith("SELECT id, verified_at, used_at FROM student_verifications WHERE email = ?")) {
              for (const r of student.values()) if (r.email === args[0]) return { id: r.id, verified_at: r.verified_at, used_at: r.used_at };
              return null;
            }
            if (q.startsWith("SELECT id FROM student_verifications WHERE user_id = ? AND verified_at IS NOT NULL AND used_at IS NULL")) {
              for (const r of student.values()) if (r.user_id === args[0] && r.verified_at != null && r.used_at == null) return { id: r.id };
              return null;
            }
            if (q.startsWith("SELECT status FROM stripe_events")) return null;
            throw new Error("fakeDB.first unhandled: " + q.slice(0, 90));
          };
          const all = async () => {
            if (q.includes("sqlite_master")) {
              return { results: [
                { name: "pro_usage", sql: "CREATE TABLE pro_usage (doc_reads INTEGER, flowcharts INTEGER)" },
                { name: "stripe_events", sql: "CREATE TABLE stripe_events (event_id TEXT)" },
                { name: "student_verifications", sql: "CREATE TABLE student_verifications (id TEXT)" },
              ] };
            }
            throw new Error("fakeDB.all unhandled: " + q.slice(0, 90));
          };
          const run = async () => {
            if (q === "UPDATE users SET plan = ?, pro_source = 'subscription', pro_interval = COALESCE(?, pro_interval) WHERE id = ? AND (pro_source IS NULL OR pro_source = 'subscription')") {
              const r = users.get(args[2]);
              if (r && (r.pro_source == null || r.pro_source === "subscription")) {
                r.plan = args[0]; r.pro_source = "subscription";
                if (args[1] != null) r.pro_interval = args[1];
                return { meta: { changes: 1 } };
              }
              return { meta: { changes: 0 } };
            }
            if (q === "UPDATE users SET plan = NULL, pro_source = NULL, pro_interval = NULL WHERE id = ? AND pro_source = 'subscription'") {
              const r = users.get(args[0]);
              if (r && r.pro_source === "subscription") { r.plan = null; r.pro_source = null; r.pro_interval = null; return { meta: { changes: 1 } }; }
              return { meta: { changes: 0 } };
            }
            if (q === "UPDATE users SET stripe_customer_id = ? WHERE id = ? AND stripe_customer_id IS NULL") {
              const r = users.get(args[1]);
              if (r && r.stripe_customer_id == null) { r.stripe_customer_id = args[0]; return { meta: { changes: 1 } }; }
              return { meta: { changes: 0 } };
            }
            if (q === "UPDATE users SET stripe_customer_id = ? WHERE id = ? AND (stripe_customer_id IS NULL OR stripe_customer_id = ?)") {
              const r = users.get(args[1]);
              if (r && (r.stripe_customer_id == null || r.stripe_customer_id === args[2])) { r.stripe_customer_id = args[0]; return { meta: { changes: 1 } }; }
              return { meta: { changes: 0 } };
            }
            if (q === "UPDATE users SET stripe_customer_id = ? WHERE id = ?") {
              const r = users.get(args[1]); if (r) r.stripe_customer_id = args[0];
              return { meta: { changes: r ? 1 : 0 } };
            }
            if (q.startsWith("UPDATE student_verifications SET used_at = ? WHERE id = ? AND used_at IS NULL")) {
              const r = student.get(args[1]);
              if (r && r.used_at == null) { r.used_at = args[0]; return { meta: { changes: 1 } }; }
              return { meta: { changes: 0 } };
            }
            if (q.startsWith("UPDATE student_verifications SET used_at = ? WHERE user_id = ? AND verified_at IS NOT NULL AND used_at IS NULL")) {
              let changes = 0;
              for (const r of student.values()) if (r.user_id === args[1] && r.verified_at != null && r.used_at == null) { r.used_at = args[0]; changes++; }
              return { meta: { changes } };
            }
            if (q.startsWith("UPDATE student_verifications SET used_at = NULL WHERE id = ?")) {
              const r = student.get(args[0]); if (r) r.used_at = null;
              return { meta: { changes: r ? 1 : 0 } };
            }
            if (q.startsWith("INSERT INTO rate_limits")) { rates.set(args[0], (rates.get(args[0]) || 0) + 1); return { meta: { changes: 1 } }; }
            if (q.startsWith("DELETE FROM rate_limits")) return { meta: { changes: 0 } };
            if (q.startsWith("INSERT OR IGNORE INTO stripe_events")) return { meta: { changes: 1 } };
            if (q.startsWith("UPDATE stripe_events")) return { meta: { changes: 1 } };
            if (q.startsWith("ALTER TABLE")) return { meta: { changes: 0 } };
            throw new Error("fakeDB.run unhandled: " + q.slice(0, 90));
          };
          return { first, all, run };
        },
      };
    },
  };
}

const BASE_ENV = {
  JWT_SECRET: "test_secret_dec18",
  // Fake shaped live key: test keys are refused on the canonical host.
  STRIPE_SECRET_KEY: "sk_live_x",
  STRIPE_PRICE_MONTHLY: "price_pro_month",
  STRIPE_PRICE_ANNUAL: "price_pro_year",
  STRIPE_PRICE_LITE_MONTHLY: "price_lite_month",
  STRIPE_PRICE_LITE_ANNUAL: "price_lite_year",
  STRIPE_COUPON_STUDENT: "coupon_student",
};
const envOf = (db) => ({ ...BASE_ENV, DB: db });

const realFetch = globalThis.fetch;
let stripeCalls = [];
function stubStripe(router) {
  stripeCalls = [];
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const params = new URLSearchParams(opts.body || "");
    const call = { method: opts.method || "GET", url: u, params };
    stripeCalls.push(call);
    const out = await router(call);
    const status = (out && out.__status) || 200;
    const body = { ...(out || {}) }; delete body.__status;
    return { ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) };
  };
}
const callsTo = (frag) => stripeCalls.filter((c) => c.url.includes(frag));

async function callPro(env, user, body) {
  const jwt = await signJWT({ sub: user.id, email: user.email, epoch: 0 }, env);
  const req = new Request("https://askcerebrum.org/api/pro", {
    method: "POST",
    headers: { Origin: "https://askcerebrum.org", "Content-Type": "application/json", Cookie: "cb_sess=" + jwt },
    body: JSON.stringify(body),
  });
  const res = await pro.onRequest({ request: req, env });
  return { status: res.status, body: await res.json() };
}
const noDash = (s) => assert.ok(!/[-–—]/.test(String(s || "")), "dash in copy: " + s);

function sessionRouter({ userId, plan = "annual", subStatus = "active", subId = "sub_1", customer = "cus_1", interval = "year" }) {
  return (call) => {
    if (call.url.includes("/checkout/sessions/")) {
      return {
        id: "cs_test_abc", payment_status: "paid", customer,
        metadata: { user_id: userId, plan },
        subscription: subId ? { id: subId, status: subStatus, items: { data: [{ id: "si_1", price: { recurring: { interval } } }] } } : null,
        line_items: { data: [{ price: { recurring: { interval } } }] },
      };
    }
    throw new Error("unexpected stripe call " + call.url);
  };
}

// ── H1 verify session ─────────────────────────────────────────────────────

await test("H1 canceled subscription replay grants nothing", async () => {
  const db = fakeDB(); const user = { id: "h1a", email: "h1a@x.com" };
  db.addUser({ ...user, plan: "pro", pro_source: "subscription", stripe_customer_id: "cus_1" });
  await ent.applyStripeEvent(envOf(db), { id: "evt_h1a", type: "customer.subscription.deleted", data: { object: { customer: "cus_1", metadata: { user_id: user.id } } } });
  assert.equal(db._users.get(user.id).plan, null);
  stubStripe(sessionRouter({ userId: user.id, subStatus: "canceled" }));
  const r = await callPro(envOf(db), user, { action: "verify-session", session_id: "cs_test_abc" });
  assert.equal(r.status, 200); assert.equal(r.body.isPro, false); assert.equal(r.body.tier, "free");
  assert.equal(db._users.get(user.id).plan, null);
});

for (const status of ["active", "trialing", "past_due"]) {
  await test("H1 live subscription status " + status + " grants", async () => {
    const db = fakeDB(); const user = { id: "h1_" + status, email: status + "@x.com" };
    db.addUser({ ...user });
    stubStripe(sessionRouter({ userId: user.id, subStatus: status }));
    const r = await callPro(envOf(db), user, { action: "verify-session", session_id: "cs_test_abc" });
    assert.equal(r.body.isPro, true); assert.equal(db._users.get(user.id).plan, "pro");
    assert.ok(callsTo("/checkout/sessions/")[0].url.includes("expand[]=subscription"), "subscription must be expanded");
  });
}

for (const status of ["unpaid", "incomplete", "incomplete_expired"]) {
  await test("H1 dead subscription status " + status + " grants nothing", async () => {
    const db = fakeDB(); const user = { id: "h1d_" + status, email: status + "d@x.com" };
    db.addUser({ ...user });
    stubStripe(sessionRouter({ userId: user.id, subStatus: status }));
    const r = await callPro(envOf(db), user, { action: "verify-session", session_id: "cs_test_abc" });
    assert.equal(r.body.isPro, false); assert.equal(db._users.get(user.id).plan, null);
  });
}

await test("H1 paid session with no subscription id grants nothing", async () => {
  const db = fakeDB(); const user = { id: "h1nosub", email: "nosub@x.com" };
  db.addUser({ ...user });
  stubStripe(sessionRouter({ userId: user.id, subId: null }));
  const r = await callPro(envOf(db), user, { action: "verify-session", session_id: "cs_test_abc" });
  assert.equal(r.body.isPro, false); assert.equal(db._users.get(user.id).plan, null);
});

await test("H1 lite session replay over pro subscription does not downgrade", async () => {
  const db = fakeDB(); const user = { id: "h1lite", email: "lite@x.com" };
  db.addUser({ ...user, plan: "pro", pro_source: "subscription", pro_interval: "year", stripe_customer_id: "cus_pro" });
  stubStripe(sessionRouter({ userId: user.id, plan: "lite-monthly", interval: "month", customer: "cus_old" }));
  const r = await callPro(envOf(db), user, { action: "verify-session", session_id: "cs_test_abc" });
  assert.equal(r.body.isPro, true); assert.equal(r.body.tier, "pro");
  const row = db._users.get(user.id);
  assert.equal(row.plan, "pro"); assert.equal(row.stripe_customer_id, "cus_pro");
});

await test("H1 session replay over lifetime leaves the row untouched", async () => {
  const db = fakeDB(); const user = { id: "h1life", email: "life@x.com" };
  db.addUser({ ...user, plan: "pro", pro_source: "lifetime", stripe_customer_id: null });
  stubStripe(sessionRouter({ userId: user.id, plan: "lite-monthly", interval: "month" }));
  const r = await callPro(envOf(db), user, { action: "verify-session", session_id: "cs_test_abc" });
  assert.equal(r.body.isPro, true);
  const row = db._users.get(user.id);
  assert.equal(row.plan, "pro"); assert.equal(row.pro_source, "lifetime"); assert.equal(row.stripe_customer_id, null);
});

await test("H1 dead subscription returns current gate state without writing", async () => {
  const db = fakeDB(); const user = { id: "h1gate", email: "gate@x.com" };
  db.addUser({ ...user, plan: "pro", pro_source: "subscription", stripe_customer_id: "cus_1" });
  stubStripe(sessionRouter({ userId: user.id, subStatus: "canceled" }));
  const r = await callPro(envOf(db), user, { action: "verify-session", session_id: "cs_test_abc" });
  assert.equal(r.body.isPro, true, "row still pro until webhook revokes, gate says so");
  assert.equal(db._users.get(user.id).plan, "pro");
});

// ── H2 checkout guard and upgrade ─────────────────────────────────────────

async function guardCase(id, row, plan) {
  const db = fakeDB(); const user = { id, email: id + "@x.com" };
  db.addUser({ ...user, ...row });
  stubStripe(() => { throw new Error("stripe must not be called"); });
  const r = await callPro(envOf(db), user, { action: "create-checkout", plan });
  assert.equal(r.status, 409, JSON.stringify(r.body));
  assert.equal(r.body.code, "already_covered");
  noDash(r.body.error);
  assert.equal(callsTo("/checkout/sessions").length, 0);
  return r;
}
await test("H2 pro subscription buying annual is already covered", async () => {
  await guardCase("h2pro", { plan: "pro", pro_source: "subscription", stripe_customer_id: "cus_1" }, "annual");
});
await test("H2 lifetime buying monthly is already covered", async () => {
  await guardCase("h2life", { plan: "pro", pro_source: "lifetime" }, "monthly");
});
await test("H2 pro buying lite is already covered", async () => {
  await guardCase("h2prolite", { plan: "pro", pro_source: "subscription", stripe_customer_id: "cus_1" }, "lite-monthly");
});
await test("H2 lite buying lite annual is already covered and points to billing", async () => {
  const r = await guardCase("h2lite", { plan: "lite", pro_source: "subscription", stripe_customer_id: "cus_1" }, "lite-annual");
  assert.match(r.body.error, /billing|Settings/i);
});
await test("H2 pro buying student is already covered before student checks", async () => {
  await guardCase("h2student", { plan: "pro", pro_source: "subscription", stripe_customer_id: "cus_1" }, "student");
});

function upgradeRouter({ subStatus = "active", updateStatus = "active", failUpdate = false } = {}) {
  return (call) => {
    if (call.method === "GET" && call.url.includes("/subscriptions?")) {
      return { data: [{ id: "sub_lite", status: subStatus, customer: "cus_1", metadata: { plan: "lite-annual" }, items: { data: [{ id: "si_lite", price: { id: "price_lite_year", recurring: { interval: "year" } } }] } }] };
    }
    if (call.method === "POST" && call.url.includes("/subscriptions/sub_lite")) {
      if (failUpdate) return { __status: 402, error: { message: "card declined" } };
      return { id: "sub_lite", status: updateStatus, items: { data: [{ id: "si_lite", price: { id: "price_pro_year", recurring: { interval: "year" } } }] } };
    }
    throw new Error("unexpected stripe call " + call.method + " " + call.url);
  };
}

await test("H2 lite to annual upgrades the existing subscription, no second checkout", async () => {
  const db = fakeDB(); const user = { id: "h2up", email: "up@x.com" };
  db.addUser({ ...user, plan: "lite", pro_source: "subscription", pro_interval: "year", stripe_customer_id: "cus_1" });
  stubStripe(upgradeRouter());
  const r = await callPro(envOf(db), user, { action: "create-checkout", plan: "annual" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.upgraded, true); assert.equal(r.body.tier, "pro");
  assert.ok(typeof r.body.url === "string" && r.body.url.startsWith("https://askcerebrum.org/"), "client navigates to r.url, must be a real same origin url");
  assert.equal(callsTo("/checkout/sessions").length, 0, "no second checkout session");
  const upd = callsTo("/subscriptions/sub_lite")[0];
  assert.equal(upd.params.get("items[0][id]"), "si_lite");
  assert.equal(upd.params.get("items[0][price]"), "price_pro_year");
  assert.ok(["create_prorations", "always_invoice"].includes(upd.params.get("proration_behavior")));
  assert.equal(upd.params.get("metadata[plan]"), "annual");
  const row = db._users.get(user.id);
  assert.equal(row.plan, "pro"); assert.equal(row.pro_interval, "year"); assert.equal(row.stripe_customer_id, "cus_1");
});

await test("H2 lite to student upgrades with coupon and consumes verification on success", async () => {
  const db = fakeDB(); const user = { id: "h2stu", email: "stu@x.com" };
  db.addUser({ ...user, plan: "lite", pro_source: "subscription", stripe_customer_id: "cus_1" });
  db.addStudent({ id: "stu_h2", user_id: user.id, email: "stu@college.edu" });
  stubStripe(upgradeRouter());
  const r = await callPro(envOf(db), user, { action: "create-checkout", plan: "student" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.upgraded, true);
  const upd = callsTo("/subscriptions/sub_lite")[0];
  assert.equal(upd.params.get("items[0][price]"), "price_pro_month");
  assert.equal(upd.params.get("discounts[0][coupon]"), "coupon_student");
  assert.equal(db._users.get(user.id).plan, "pro");
  assert.ok(db._student.get("stu_h2").used_at != null, "consumed after paid upgrade");
});

await test("H2 lite upgrade failure leaves lite and student verification intact", async () => {
  const db = fakeDB(); const user = { id: "h2fail", email: "fail@x.com" };
  db.addUser({ ...user, plan: "lite", pro_source: "subscription", stripe_customer_id: "cus_1" });
  db.addStudent({ id: "stu_fail", user_id: user.id, email: "fail@college.edu" });
  stubStripe(upgradeRouter({ failUpdate: true }));
  const r = await callPro(envOf(db), user, { action: "create-checkout", plan: "student" });
  assert.equal(r.status, 502); noDash(r.body.error);
  assert.equal(db._users.get(user.id).plan, "lite");
  assert.equal(db._student.get("stu_fail").used_at, null);
});

await test("H2 lite row with no live subscription falls through to one checkout", async () => {
  const db = fakeDB(); const user = { id: "h2stale", email: "stale@x.com" };
  db.addUser({ ...user, plan: "lite", pro_source: "subscription", stripe_customer_id: "cus_1" });
  stubStripe((call) => {
    if (call.method === "GET" && call.url.includes("/subscriptions?")) return { data: [{ id: "sub_old", status: "canceled", items: { data: [{ id: "si_old" }] } }] };
    if (call.url.includes("/checkout/sessions")) return { id: "cs_test_new", url: "https://checkout.stripe.com/x" };
    throw new Error("unexpected " + call.url);
  });
  const r = await callPro(envOf(db), user, { action: "create-checkout", plan: "annual" });
  assert.equal(r.status, 200); assert.equal(r.body.url, "https://checkout.stripe.com/x");
  assert.equal(callsTo("/checkout/sessions").length, 1);
  assert.equal(callsTo("/checkout/sessions")[0].params.get("customer"), "cus_1");
});

await test("H2 free checkout still mints a session", async () => {
  const db = fakeDB(); const user = { id: "h2free", email: "free@x.com" };
  db.addUser({ ...user, stripe_customer_id: "cus_1" });
  stubStripe((call) => {
    if (call.url.includes("/checkout/sessions")) return { id: "cs_test_f", url: "https://checkout.stripe.com/f" };
    throw new Error("unexpected " + call.url);
  });
  const r = await callPro(envOf(db), user, { action: "create-checkout", plan: "monthly" });
  assert.equal(r.status, 200); assert.equal(r.body.url, "https://checkout.stripe.com/f");
});

await test("H2 concurrent first checkouts share the winning customer", async () => {
  const db = fakeDB(); const user = { id: "h2race", email: "race@x.com" };
  db.addUser({ ...user });
  let created = 0;
  stubStripe(async (call) => {
    if (call.url.endsWith("/customers")) {
      created++;
      const id = "cus_" + created;
      await new Promise((res) => setTimeout(res, 15));
      return { id };
    }
    if (call.url.includes("/checkout/sessions")) return { id: "cs_test_r", url: "https://checkout.stripe.com/r" };
    throw new Error("unexpected " + call.url);
  });
  const env = envOf(db);
  const [a, b] = await Promise.all([
    callPro(env, user, { action: "create-checkout", plan: "monthly" }),
    callPro(env, user, { action: "create-checkout", plan: "annual" }),
  ]);
  assert.equal(a.status, 200, JSON.stringify(a.body)); assert.equal(b.status, 200, JSON.stringify(b.body));
  const sessions = callsTo("/checkout/sessions");
  assert.equal(sessions.length, 2);
  const customers = sessions.map((s) => s.params.get("customer"));
  assert.equal(customers[0], customers[1], "both sessions on the winner, got " + customers.join(","));
  assert.equal(db._users.get(user.id).stripe_customer_id, customers[0]);
});

// ── M1 student discount consumption ───────────────────────────────────────

await test("M1 abandoned student checkout leaves the discount usable", async () => {
  const db = fakeDB(); const user = { id: "m1abandon", email: "ab@x.com" };
  db.addUser({ ...user, stripe_customer_id: "cus_1" });
  db.addStudent({ id: "stu_m1", user_id: user.id, email: "ab@college.edu" });
  stubStripe((call) => {
    if (call.url.includes("/checkout/sessions")) return { id: "cs_test_s", url: "https://checkout.stripe.com/s" };
    throw new Error("unexpected " + call.url);
  });
  const env = envOf(db);
  const r1 = await callPro(env, user, { action: "create-checkout", plan: "student" });
  assert.equal(r1.status, 200);
  assert.equal(db._student.get("stu_m1").used_at, null, "session creation must not consume");
  const r2 = await callPro(env, user, { action: "create-checkout", plan: "student" });
  assert.equal(r2.status, 200, "second attempt after abandon works: " + JSON.stringify(r2.body));
  assert.equal(db._student.get("stu_m1").used_at, null);
  const sess = callsTo("/checkout/sessions")[0];
  assert.equal(sess.params.get("discounts[0][coupon]"), "coupon_student");
});

await test("M1 student checkout stripe failure leaves the discount usable", async () => {
  const db = fakeDB(); const user = { id: "m1fail", email: "m1f@x.com" };
  db.addUser({ ...user, stripe_customer_id: "cus_1" });
  db.addStudent({ id: "stu_m1f", user_id: user.id, email: "m1f@college.edu" });
  stubStripe(() => ({ __status: 500, error: { message: "boom" } }));
  const r = await callPro(envOf(db), user, { action: "create-checkout", plan: "student" });
  assert.equal(r.status, 502);
  assert.equal(db._student.get("stu_m1f").used_at, null);
});

await test("M1 verify grant on a paid student session consumes the discount", async () => {
  const db = fakeDB(); const user = { id: "m1verify", email: "mv@x.com" };
  db.addUser({ ...user });
  db.addStudent({ id: "stu_mv", user_id: user.id, email: "mv@college.edu" });
  stubStripe(sessionRouter({ userId: user.id, plan: "student", interval: "month" }));
  const r = await callPro(envOf(db), user, { action: "verify-session", session_id: "cs_test_abc" });
  assert.equal(r.body.isPro, true);
  assert.ok(db._student.get("stu_mv").used_at != null);
});

await test("M1 checkout completed webhook on a paid student session consumes the discount", async () => {
  const db = fakeDB(); const user = { id: "m1hook", email: "mh@x.com" };
  db.addUser({ ...user });
  db.addStudent({ id: "stu_mh", user_id: user.id, email: "mh@college.edu" });
  const out = await ent.applyStripeEvent(envOf(db), {
    id: "evt_m1", type: "checkout.session.completed",
    data: { object: { payment_status: "paid", customer: "cus_1", metadata: { user_id: user.id, plan: "student" } } },
  });
  assert.equal(out.applied, true);
  assert.equal(db._users.get(user.id).plan, "pro");
  assert.ok(db._student.get("stu_mh").used_at != null);
});

await test("M1 unpaid student webhook consumes nothing", async () => {
  const db = fakeDB(); const user = { id: "m1unpaid", email: "mu@x.com" };
  db.addUser({ ...user });
  db.addStudent({ id: "stu_mu", user_id: user.id, email: "mu@college.edu" });
  await ent.applyStripeEvent(envOf(db), {
    id: "evt_mu", type: "checkout.session.completed",
    data: { object: { payment_status: "unpaid", customer: "cus_1", metadata: { user_id: user.id, plan: "student" } } },
  });
  assert.equal(db._student.get("stu_mu").used_at, null);
  assert.equal(db._users.get(user.id).plan, null);
});

globalThis.fetch = realFetch;
console.log(`\nmorning-pro-dec18: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

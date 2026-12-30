/**
 * Functionality wave Dec 30 2026, lane D: data, security, checkout.
 * Proven defects only. Real handlers and lifted settings functions,
 * fake D1 and storage, stubbed Stripe fetch. No real checkout.
 * Run with: node tests/function-laneD-dec30.mjs
 */
import { strict as assert } from "node:assert";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log("  ok " + name); }
  catch (e) { failures.push(name); console.log("  FAIL " + name + "\n      " + (e && e.message)); }
}

/* Lift the workspace functions out of settings.jsx the way the
 * afternoon settings suite does, so the real code runs. */
function declChunks(src, names) {
  const ast = parse(src, { sourceType: "module", plugins: ["jsx"] });
  const chunks = [];
  for (const name of names) {
    let found = null;
    for (const node of ast.program.body) {
      const decl = node.type === "ExportNamedDeclaration" ? node.declaration : node;
      if (!decl) continue;
      if (decl.type === "FunctionDeclaration" && decl.id && decl.id.name === name) { found = decl; break; }
      if (decl.type === "VariableDeclaration" && decl.declarations.some((d) => d.id && d.id.name === name)) { found = decl; break; }
    }
    assert.ok(found, name + " must be declared at top level");
    chunks.push(src.slice(found.start, found.end));
  }
  return chunks.join("\n");
}
function liftSettings(storage) {
  const names = ["WORKSPACE_INBOX_DRAFTS_KEY", "WORKSPACE_INBOX_OUTBOX_KEY", "WORKSPACE_LEARN_KEYS",
    "WORKSPACE_BENCH_KEYS", "WORKSPACE_DERIVE_KEY", "WORKSPACE_AWAY_KEY", "workspaceIsPlainObject",
    "workspaceReadJSON", "readWorkspaceDeriveState", "buildWorkspaceDocument", "planWorkspacePreferences",
    "planWorkspaceBenchState", "workspaceCheckedDois", "planWorkspaceDeriveState", "applyWorkspaceDeriveState",
    "planWorkspaceAwayState", "planWorkspaceImport", "clearWorkspaceLocalRecords", "clearEverythingFailureCopy"];
  const code = declChunks(read("src/settings.jsx"), names);
  const exports = ["readWorkspaceDeriveState", "buildWorkspaceDocument", "planWorkspaceImport",
    "applyWorkspaceDeriveState", "clearWorkspaceLocalRecords", "clearEverythingFailureCopy"];
  const js = transformSync(code + "\n;globalThis.__x = { " + exports.join(", ") + " };", { loader: "jsx" }).code;
  const context = vm.createContext({
    localStorage: storage,
    READING_PROFILE_KEYS: ["dyslexia", "lowvision", "migraine", "focus"],
  });
  vm.runInContext(js, context);
  return context.__x;
}
function fakeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    _map: map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}
const plain = (v) => JSON.parse(JSON.stringify(v));

/* ── Claim form round trip ─────────────────────────────────────── */

await test("export reader carries a claim form held with no working", () => {
  const form = { statement: "X causes Y", justification: "Paper says so", doi: "10.1234/abc", title: "A paper" };
  const storage = fakeStorage({ "cerebrum-derive-v1": JSON.stringify({ doc: null, ladder: {}, claimForm: form }) });
  const ws = liftSettings(storage);
  const state = ws.readWorkspaceDeriveState();
  assert.ok(state, "derive state dropped a browser holding only a claim form");
  assert.deepEqual(plain(state.claimForm), form);
});

await test("import plans and applies the claim form, hostile fields refuse the file", () => {
  const form = { statement: "X causes Y", justification: "", doi: "10.1234/abc", title: "" };
  const ws = liftSettings(fakeStorage());
  const plan = ws.planWorkspaceImport({ saved: [], derive: { doc: null, ladder: {}, claimForm: form } });
  assert.equal(plan.ok, true, JSON.stringify(plan));
  assert.deepEqual(plain(plan.derive.claimForm), form);
  const storage = fakeStorage({ "cerebrum-derive-v1": JSON.stringify({ doc: null, ladder: {}, claimForm: { statement: "old", justification: "", doi: "", title: "" } }) });
  const applied = ws.applyWorkspaceDeriveState(plan.derive, storage);
  assert.equal(applied.ok, true);
  assert.deepEqual(JSON.parse(storage.getItem("cerebrum-derive-v1")).claimForm, form);
  const hostile = ws.planWorkspaceImport({ saved: [], derive: { doc: null, ladder: {}, claimForm: { statement: { bad: 1 } } } });
  assert.equal(hostile.ok, false, "object statement planned clean");
  const empty = ws.buildWorkspaceDocument({});
  assert.deepEqual(plain(empty.derive), { doc: null, ladder: {}, claimForm: null });
});

/* ── Clear leftovers ───────────────────────────────────────────── */

await test("clear local records removes zero result queries, the export log, and corrupt library backups", () => {
  const storage = fakeStorage({
    "cb_zero_results": "[]", "cb_export_log_v1": "[]",
    "cb_saved.corrupt": "x", "cb_history.corrupt": "y", "cb_composer_draft_v1": "draft",
  });
  const ws = liftSettings(storage);
  const failed = ws.clearWorkspaceLocalRecords(storage);
  assert.deepEqual(plain(failed), []);
  for (const key of ["cb_zero_results", "cb_export_log_v1", "cb_saved.corrupt", "cb_history.corrupt"]) {
    assert.equal(storage.getItem(key), null, key + " left standing");
  }
  const copy = ws.clearEverythingFailureCopy(["cb_zero_results"]);
  assert.ok(copy && copy.includes("search"), "failure copy does not name the record: " + copy);
  assert.ok(!/[-–—]/.test(copy), "dash in copy: " + copy);
});

await test("sign out and deletion clear the same leftovers one key at a time", () => {
  const src = read("src/CerebrumApp.jsx");
  for (const key of ["cb_zero_results", "cb_export_log_v1", "cb_watch_notified",
    "cb_saved.corrupt", "cb_history.corrupt", "cb_collections.corrupt",
    "cb_flowcharts.corrupt", "cb_profile.corrupt"]) {
    const hits = src.split('"' + key + '"').length - 1;
    assert.ok(hits >= 2, key + " named " + hits + " times, sign out and deletion both need it");
  }
  assert.ok(!src.includes('for (const key of ["cb_saved", "cb_history", "cb_flowcharts", "cb_flowcharts_account_ids", "cb_collections", "cb_inbox_drafts_v1", "cb_inbox_outbox_v1", "cb_composer_draft_v1"]) localStorage.removeItem(key);'),
    "one refused key still stops the rest of the sign out clear");
});

/* ── Corrupt store quarantine ──────────────────────────────────── */

await test("a corrupt local store is quarantined, not silently overwritten", async () => {
  const mod = await import(join(root, "src/localStore.js")).catch(() => null);
  assert.ok(mod && typeof mod.readLocalJsonStore === "function", "src/localStore.js reader missing");
  const storage = fakeStorage({ cb_saved: "{not json" });
  const value = mod.readLocalJsonStore(storage, "cb_saved", [], Array.isArray);
  assert.deepEqual(value, []);
  assert.equal(storage.getItem("cb_saved.corrupt"), "{not json");
  const wrongShape = fakeStorage({ cb_history: JSON.stringify({ nope: 1 }) });
  assert.deepEqual(mod.readLocalJsonStore(wrongShape, "cb_history", [], Array.isArray), []);
  assert.equal(wrongShape.getItem("cb_history.corrupt"), JSON.stringify({ nope: 1 }));
  const good = fakeStorage({ cb_saved: JSON.stringify([{ id: 1 }]) });
  assert.deepEqual(mod.readLocalJsonStore(good, "cb_saved", [], Array.isArray), [{ id: 1 }]);
  assert.equal(good.getItem("cb_saved.corrupt"), null);
  const app = read("src/CerebrumApp.jsx");
  for (const key of ["cb_collections", "cb_profile", "cb_flowcharts", "cb_history", "cb_saved"]) {
    assert.ok(app.includes('readLocalJsonStore(localStorage, "' + key + '"'), key + " initializer bypasses the quarantine reader");
  }
});

await test("composer draft and profile quota failures are named, not only logged", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(src.includes('noteStorageWrite("composerDraft", false'), "draft write failure stays silent");
  assert.ok(src.includes('noteStorageWrite("profile", false'), "profile write failure stays silent");
});

/* ── Origin, rate limits, config watch list ────────────────────── */

await test("push subscribe and unsubscribe demand a trusted origin on the write", () => {
  for (const file of ["functions/api/push/subscribe.js", "functions/api/push/unsubscribe.js"]) {
    const src = read(file);
    assert.ok(src.includes("requireTrustedOrigin"), file + " still uses the read gate on a write");
    assert.ok(!src.includes("readOriginAllowed"), file + " still imports the read gate");
  }
});

await test("trending refresh rate limits bearer guesses and answers preflight with CORS", async () => {
  const src = read("functions/api/trendingrefresh.js");
  assert.ok(src.includes("checkRateLimit"), "no rate limit on bearer attempts");
  const mod = await import(join(root, "functions/api/trendingrefresh.js"));
  const res = await mod.onRequest({
    request: new Request("https://askcerebrum.org/api/trendingrefresh", {
      method: "OPTIONS", headers: { Origin: "https://askcerebrum.org" },
    }),
    env: {},
  });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://askcerebrum.org");
});

await test("config watch list names the Stripe variables by presence only", async () => {
  const mod = await import(join(root, "functions/api/config.js"));
  const report = mod.buildConfigReport({});
  const names = report.vars.map((v) => v.name);
  for (const name of ["STRIPE_SECRET_KEY", "STRIPE_PRICE_MONTHLY", "STRIPE_PRICE_ANNUAL",
    "STRIPE_PRICE_LITE_MONTHLY", "STRIPE_PRICE_LITE_ANNUAL", "STRIPE_COUPON_STUDENT",
    "STRIPE_WEBHOOK_SECRET", "STRIPE_WEBHOOK_SECRET_TEST"]) {
    assert.ok(names.includes(name), name + " not watched");
  }
});

/* ── API key cap race ──────────────────────────────────────────── */

await test("api key creation enforces the cap inside the insert", async () => {
  const src = read("functions/lib/apiKeys.js");
  assert.ok(/INSERT INTO api_keys[^;]*SELECT[^;]*WHERE \(SELECT COUNT\(\*\)/s.test(src),
    "count then insert race still open");
  const proSrc = read("functions/api/pro/index.js");
  assert.ok(proSrc.includes('"pro-api-key-create"'), "api key creation has no rate limit");
});

/* ── Student code and email ────────────────────────────────────── */

await test("student email needs a real domain and the code is rejection sampled", async () => {
  const ent = await import(join(root, "functions/lib/proEntitlement.js"));
  assert.equal(ent.isStudentEmail("a@.edu"), false);
  assert.equal(ent.isStudentEmail("a@.ac.uk"), false);
  assert.equal(ent.isStudentEmail("a@state.edu"), true);
  assert.equal(ent.isStudentEmail("a@cs.state.edu"), true);
  const src = read("functions/lib/proEntitlement.js");
  assert.ok(src.includes("if (byte >= 250) continue;"), "student code is not rejection sampled");
});

/* ── Checkout and test mode ────────────────────────────────────── */

function fakeProDB() {
  const users = new Map();
  const rates = new Map();
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  return {
    _users: users,
    addUser(row) {
      users.set(row.id, { plan: null, pro_source: null, pro_interval: null, stripe_customer_id: null, email_lower: (row.email || "").toLowerCase(), ...row });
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
            if (q.startsWith("SELECT ai_answers FROM pro_usage")) return null;
            if (q.startsWith("SELECT count FROM rate_limits WHERE k = ?")) {
              const n = rates.get(args[0]); return n == null ? null : { count: n };
            }
            if (q.startsWith("SELECT status FROM stripe_events")) return null;
            throw new Error("fakeProDB.first unhandled: " + q.slice(0, 90));
          };
          const all = async () => {
            if (q.includes("sqlite_master")) {
              return { results: [
                { name: "pro_usage", sql: "CREATE TABLE pro_usage (doc_reads INTEGER, flowcharts INTEGER)" },
                { name: "stripe_events", sql: "CREATE TABLE stripe_events (event_id TEXT)" },
                { name: "student_verifications", sql: "CREATE TABLE student_verifications (id TEXT)" },
              ] };
            }
            throw new Error("fakeProDB.all unhandled: " + q.slice(0, 90));
          };
          const run = async () => {
            if (q.startsWith("UPDATE users SET plan = ?, pro_source = 'subscription'")) {
              const r = users.get(args[2]);
              if (r && (r.pro_source == null || r.pro_source === "subscription")) {
                r.plan = args[0]; r.pro_source = "subscription";
                if (args[1] != null) r.pro_interval = args[1];
                return { meta: { changes: 1 } };
              }
              return { meta: { changes: 0 } };
            }
            if (q.startsWith("UPDATE users SET stripe_customer_id = ?")) {
              const r = users.get(args[1]); if (r) r.stripe_customer_id = args[0];
              return { meta: { changes: r ? 1 : 0 } };
            }
            if (q.startsWith("INSERT INTO rate_limits")) { rates.set(args[0], (rates.get(args[0]) || 0) + 1); return { meta: { changes: 1 } }; }
            if (q.startsWith("DELETE FROM rate_limits")) return { meta: { changes: 0 } };
            if (q.startsWith("INSERT OR IGNORE INTO stripe_events")) return { meta: { changes: 1 } };
            if (q.startsWith("UPDATE stripe_events")) return { meta: { changes: 1 } };
            if (q.startsWith("ALTER TABLE")) return { meta: { changes: 0 } };
            throw new Error("fakeProDB.run unhandled: " + q.slice(0, 90));
          };
          return { first, all, run };
        },
        first: async () => null,
        all: async () => ({ results: [] }),
        run: async () => ({ meta: { changes: 0 } }),
      };
    },
  };
}

const pro = await import(join(root, "functions/api/pro/index.js"));
const { signJWT } = await import(join(root, "functions/lib/authHelpers.js"));
const BASE_ENV = {
  JWT_SECRET: "lane-d-test-secret",
  STRIPE_PRICE_MONTHLY: "price_pro_month",
  STRIPE_PRICE_ANNUAL: "price_pro_year",
  STRIPE_PRICE_LITE_MONTHLY: "price_lite_month",
  STRIPE_PRICE_LITE_ANNUAL: "price_lite_year",
  STRIPE_COUPON_STUDENT: "coupon_student",
};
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

await test("a test mode Stripe key cannot start checkout on the real host", async () => {
  const db = fakeProDB();
  const user = { id: "u1", email: "u1@x.com" };
  db.addUser(user);
  const env = { ...BASE_ENV, DB: db, STRIPE_SECRET_KEY: "sk_test_fake" };
  const realFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls++; throw new Error("network must not be reached"); };
  let out;
  try {
    out = await callPro(env, user, { action: "create-checkout", plan: "monthly" });
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(fetchCalls, 0, "test mode checkout reached Stripe");
  assert.equal(out.status, 503, JSON.stringify(out));
  assert.equal(out.body.code, "billing_not_configured");
});

await test("a test mode webhook event grants nothing on the real host", async () => {
  const db = fakeProDB();
  const user = { id: "u2", email: "u2@x.com" };
  db.addUser(user);
  const secret = "whsec_lane_d";
  const event = {
    id: "evt_test_1", type: "checkout.session.completed", livemode: false,
    data: { object: { payment_status: "paid", customer: "cus_2", metadata: { user_id: "u2", plan: "monthly" } } },
  };
  const raw = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(t + "." + raw).digest("hex");
  const env = { ...BASE_ENV, DB: db, STRIPE_SECRET_KEY: "sk_live_fake", STRIPE_WEBHOOK_SECRET_TEST: secret };
  const req = new Request("https://askcerebrum.org/api/pro/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "stripe-signature": "t=" + t + ",v1=" + sig },
    body: raw,
  });
  const res = await pro.onRequest({ request: req, env });
  assert.equal(res.status, 200);
  assert.equal(db._users.get("u2").plan, null, "test payment granted a real tier");
});

await test("verify session refuses a test mode session and is rate limited", async () => {
  const src = read("functions/api/pro/index.js");
  assert.ok(src.includes('"pro-verify-session"'), "verify session has no rate limit");
  const db = fakeProDB();
  const user = { id: "u3", email: "u3@x.com" };
  db.addUser(user);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true, status: 200,
    json: async () => ({
      id: "cs_test_abc", payment_status: "paid", livemode: false, customer: "cus_3",
      metadata: { user_id: "u3", plan: "monthly" },
      subscription: { id: "sub_3", status: "active", items: { data: [{ id: "si_3", price: { recurring: { interval: "month" } } }] } },
    }),
    text: async () => "{}",
  });
  try {
    const env = { ...BASE_ENV, DB: db, STRIPE_SECRET_KEY: "sk_live_fake" };
    const out = await callPro(env, user, { action: "verify-session", session_id: "cs_test_abc" });
    assert.equal(out.status, 200, JSON.stringify(out));
    assert.equal(db._users.get("u3").plan, null, "test session granted a real tier");
  } finally {
    globalThis.fetch = realFetch;
  }
});

await test("lite upgrade and customer creation carry idempotency keys", () => {
  const src = read("functions/api/pro/index.js");
  assert.ok(src.includes("idempotencyKey: `upgrade:"), "subscription upgrade has no idempotency key");
  assert.ok(src.includes("idempotencyKey: `customer:"), "customer creation has no idempotency key");
});

await test("dev OTP logging is gated to a local host in code, not only in the comment", () => {
  const src = read("functions/api/auth.js");
  assert.ok(/CEREBRUM_DEV_OTP[\s\S]{0,400}isLocalDev|isLocalDev[\s\S]{0,400}CEREBRUM_DEV_OTP/.test(src),
    "dev OTP flag works on a real hostname");
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exitCode = 1;

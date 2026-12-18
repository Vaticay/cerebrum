/**
 * Morning wave Dec 18 2026, lane B. Pins for lane E items M2, M3, L1.
 *
 * M2: delete-account refuses while pro_source is subscription, so a live
 *     Stripe subscription is never orphaned by deleting its account.
 *     Lifetime and founder rows delete fine. The settings dialog copy
 *     names the same rule.
 * M3: a real purge or anonymise failure stops deletion before the user
 *     row goes and before the session tombstone, returns the retryable
 *     delete_incomplete shape, and the same session can retry. A missing
 *     table on the deployment is still tolerated.
 * L1: passkey-remove answers 404 when no row was removed instead of
 *     claiming success.
 *
 * Real handler (functions/api/auth.js onRequest), fake D1, real JWT
 * session cookie. No network, no real secrets.
 *
 * Run with: node tests/morning-auth-dec18.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const auth = await import(join(root, "functions/api/auth.js"));
const { signJWT } = await import(join(root, "functions/lib/authHelpers.js"));

const failures = [];
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push(name); console.log("FAIL " + name + "\n     " + String((e && e.message) || e)); }
}
function group(name) { console.log("\n" + name); }

// One fake world per test: a user row, a tombstone slot, a passkey set,
// and failure rules the test can arm and clear. Every SQL statement the
// handler runs is recorded so tests can prove what did not happen.
function makeWorld({ plan = null, proSource = null, passkeys = [] } = {}) {
  const state = {
    user: { id: "u_1", email: "person@example.com", plan, pro_source: proSource },
    userDeleted: false,
    tombstone: null,
    passkeys: new Set(passkeys),
    failures: [],
    queries: [],
  };
  const maybeFail = (sql) => {
    const f = state.failures.find((r) => sql.includes(r.includes));
    if (f) throw new Error(f.message);
  };
  const runSql = async (sql, args) => {
    state.queries.push(sql);
    maybeFail(sql);
    if (sql.startsWith("INSERT INTO session_epochs")) {
      state.tombstone = { epoch: args[1], tombstoned_at: args[2] };
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith("DELETE FROM users")) {
      state.userDeleted = true;
      return { meta: { changes: 1 } };
    }
    if (sql.startsWith("DELETE FROM passkey_credentials WHERE user_id = ? AND credential_id")) {
      return { meta: { changes: state.passkeys.delete(args[1]) ? 1 : 0 } };
    }
    return { meta: { changes: 1 } };
  };
  const firstSql = async (sql) => {
    state.queries.push(sql);
    maybeFail(sql);
    if (sql.includes("FROM session_epochs")) {
      return state.tombstone
        ? { epoch: state.tombstone.epoch, tombstoned_at: state.tombstone.tombstoned_at }
        : null;
    }
    if (sql.includes("FROM users")) return state.userDeleted ? null : { ...state.user };
    return null;
  };
  const DB = {
    exec: async (sql) => { state.queries.push(sql); return {}; },
    prepare: (sql) => ({
      bind: (...args) => ({
        run: () => runSql(sql, args),
        first: () => firstSql(sql, args),
        all: async () => ({ results: [] }),
      }),
      run: () => runSql(sql, []),
      first: () => firstSql(sql, []),
      all: async () => ({ results: [] }),
    }),
  };
  return { state, env: { DB, JWT_SECRET: "test-secret" } };
}

async function call(world, body) {
  const token = await signJWT(
    { sub: world.state.user.id, email: world.state.user.email, epoch: 0 },
    world.env
  );
  const request = new Request("https://askcerebrum.org/api/auth", {
    method: "POST",
    headers: {
      Origin: "https://askcerebrum.org",
      "Sec-Fetch-Site": "same-origin",
      "Content-Type": "application/json",
      Cookie: `cb_sess=${token}`,
    },
    body: JSON.stringify(body),
  });
  const realError = console.error;
  console.error = () => {};
  try {
    const res = await auth.onRequest({ request, env: world.env });
    return { status: res.status, body: await res.json() };
  } finally {
    console.error = realError;
  }
}

const deleteAccount = (world) => call(world, { action: "delete-account", confirm: true });
const noDashes = (s) => !/[-–—]/.test(s);

// ══════════════════════════════════════════════════════════════════════════
group("M2 — deletion refuses while a subscription is live");

await test("pro subscription: refused, account and session untouched, no purge ran", async () => {
  const w = makeWorld({ plan: "pro", proSource: "subscription" });
  const r = await deleteAccount(w);
  assert.equal(r.status, 409, `expected 409, got ${r.status} ${JSON.stringify(r.body)}`);
  assert.equal(r.body.code, "subscription_active");
  assert.match(r.body.error, /billing portal/, "copy must send them to the billing portal");
  assert.match(r.body.error, /[Cc]ancel/, "copy must say to cancel first");
  assert.ok(noDashes(r.body.error), `copy carries a dash: ${r.body.error}`);
  assert.equal(w.state.userDeleted, false, "user row was deleted under a live subscription");
  assert.equal(w.state.tombstone, null, "session was tombstoned on a refused deletion");
  assert.ok(
    !w.state.queries.some((q) => q.startsWith("DELETE FROM messages")),
    "purges ran before the refusal"
  );
});

await test("lite subscription: refused the same way", async () => {
  const w = makeWorld({ plan: "lite", proSource: "subscription" });
  const r = await deleteAccount(w);
  assert.equal(r.status, 409, `expected 409, got ${r.status}`);
  assert.equal(r.body.code, "subscription_active");
  assert.equal(w.state.userDeleted, false);
});

await test("lifetime plan: deletion allowed", async () => {
  const w = makeWorld({ plan: "pro", proSource: "lifetime" });
  const r = await deleteAccount(w);
  assert.equal(r.status, 200, `expected 200, got ${r.status} ${JSON.stringify(r.body)}`);
  assert.equal(r.body.ok, true);
  assert.equal(w.state.userDeleted, true);
});

await test("founder source: deletion allowed", async () => {
  const w = makeWorld({ plan: "pro", proSource: "founder" });
  const r = await deleteAccount(w);
  assert.equal(r.status, 200, `expected 200, got ${r.status}`);
  assert.equal(w.state.userDeleted, true);
});

await test("free account: deletion allowed", async () => {
  const w = makeWorld({});
  const r = await deleteAccount(w);
  assert.equal(r.status, 200, `expected 200, got ${r.status}`);
  assert.equal(w.state.userDeleted, true);
});

await test("billing columns missing on the deployment: deletion still allowed", async () => {
  const w = makeWorld({});
  w.state.failures.push({
    includes: "SELECT plan, pro_source",
    message: "D1_ERROR: no such column: pro_source",
  });
  const r = await deleteAccount(w);
  assert.equal(r.status, 200, `expected 200, got ${r.status} ${JSON.stringify(r.body)}`);
  assert.equal(w.state.userDeleted, true);
});

await test("settings delete dialog copy names the server rule", () => {
  const src = readFileSync(join(root, "src/settings.jsx"), "utf8");
  const start = src.indexOf('<Dialog label="Delete account"');
  assert.ok(start > 0, "delete dialog not found in settings.jsx");
  const dialog = src.slice(start, start + 2000);
  assert.ok(!dialog.includes("Deletion doesn't stop billing"),
    "dialog still claims deletion does not stop billing, which the server rule makes false");
  assert.match(dialog, /will not delete/, "dialog must say the account will not be deleted while a subscription is live");
  assert.match(dialog, /billing portal/, "dialog must keep the billing portal route");
});

// ══════════════════════════════════════════════════════════════════════════
group("M3 — a real purge failure stops deletion and stays retryable");

await test("real purge failure: delete_incomplete, user row stands, no tombstone", async () => {
  const w = makeWorld({});
  w.state.failures.push({
    includes: "DELETE FROM messages WHERE sender_id",
    message: "D1_ERROR: network connection lost",
  });
  const r = await deleteAccount(w);
  assert.equal(r.status, 500, `expected 500, got ${r.status} ${JSON.stringify(r.body)}`);
  assert.equal(r.body.code, "delete_incomplete");
  assert.ok(noDashes(r.body.error), `copy carries a dash: ${r.body.error}`);
  assert.equal(w.state.userDeleted, false, "user row deleted despite a failed purge");
  assert.equal(w.state.tombstone, null, "session tombstoned, so retry would be refused");
});

await test("retry with the same session after the failure clears: deletion completes", async () => {
  const w = makeWorld({});
  w.state.failures.push({
    includes: "DELETE FROM messages WHERE sender_id",
    message: "D1_ERROR: network connection lost",
  });
  const first = await deleteAccount(w);
  assert.equal(first.status, 500);
  w.state.failures.length = 0;
  const second = await deleteAccount(w);
  assert.equal(second.status, 200, `retry got ${second.status} ${JSON.stringify(second.body)}`);
  assert.equal(second.body.ok, true);
  assert.equal(w.state.userDeleted, true);
  assert.ok(w.state.tombstone && w.state.tombstone.tombstoned_at, "tombstone written on the completed deletion");
});

await test("no such table purge failure: tolerated, deletion completes", async () => {
  const w = makeWorld({});
  w.state.failures.push({
    includes: "DELETE FROM messages WHERE sender_id",
    message: "D1_ERROR: no such table: messages",
  });
  const r = await deleteAccount(w);
  assert.equal(r.status, 200, `expected 200, got ${r.status} ${JSON.stringify(r.body)}`);
  assert.equal(w.state.userDeleted, true);
});

await test("real anonymise failure: delete_incomplete, user row stands, no tombstone", async () => {
  const w = makeWorld({});
  w.state.failures.push({
    includes: "UPDATE content_reports SET reporter_id",
    message: "D1_ERROR: network connection lost",
  });
  const r = await deleteAccount(w);
  assert.equal(r.status, 500, `expected 500, got ${r.status} ${JSON.stringify(r.body)}`);
  assert.equal(r.body.code, "delete_incomplete");
  assert.equal(w.state.userDeleted, false);
  assert.equal(w.state.tombstone, null);
});

await test("no such table anonymise failure: tolerated, deletion completes", async () => {
  const w = makeWorld({});
  w.state.failures.push({
    includes: "UPDATE content_reports SET reporter_id",
    message: "D1_ERROR: no such table: content_reports",
  });
  const r = await deleteAccount(w);
  assert.equal(r.status, 200, `expected 200, got ${r.status}`);
  assert.equal(w.state.userDeleted, true);
});

await test("real email purge failure: delete_incomplete, user row stands", async () => {
  const w = makeWorld({});
  w.state.failures.push({
    includes: "DELETE FROM otp_codes",
    message: "D1_ERROR: network connection lost",
  });
  const r = await deleteAccount(w);
  assert.equal(r.status, 500, `expected 500, got ${r.status} ${JSON.stringify(r.body)}`);
  assert.equal(r.body.code, "delete_incomplete");
  assert.equal(w.state.userDeleted, false);
  assert.equal(w.state.tombstone, null);
});

await test("real orphan sweep failure: delete_incomplete, user row stands", async () => {
  const w = makeWorld({});
  w.state.failures.push({
    includes: "DELETE FROM threads WHERE id NOT IN",
    message: "D1_ERROR: network connection lost",
  });
  const r = await deleteAccount(w);
  assert.equal(r.status, 500, `expected 500, got ${r.status} ${JSON.stringify(r.body)}`);
  assert.equal(r.body.code, "delete_incomplete");
  assert.equal(w.state.userDeleted, false);
  assert.equal(w.state.tombstone, null);
});

// ══════════════════════════════════════════════════════════════════════════
group("L1 — passkey remove tells the truth about zero rows");

await test("removing an existing passkey: ok", async () => {
  const w = makeWorld({ passkeys: ["cred_1"] });
  const r = await call(w, { action: "passkey-remove", credentialId: "cred_1" });
  assert.equal(r.status, 200, `expected 200, got ${r.status}`);
  assert.equal(r.body.ok, true);
  assert.equal(w.state.passkeys.size, 0);
});

await test("removing a passkey that is not there: 404, honest copy", async () => {
  const w = makeWorld({ passkeys: ["cred_1"] });
  const r = await call(w, { action: "passkey-remove", credentialId: "cred_gone" });
  assert.equal(r.status, 404, `expected 404, got ${r.status} ${JSON.stringify(r.body)}`);
  assert.equal(r.body.code, "passkey_not_found");
  assert.ok(noDashes(r.body.error), `copy carries a dash: ${r.body.error}`);
  assert.equal(w.state.passkeys.size, 1, "the real passkey must stay");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

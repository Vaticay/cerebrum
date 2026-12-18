/**
 * Evening Dec 17 lane B pins. Afternoon lane F items F3, F4 server
 * half, F5 and F12, all in functions/api/data.js.
 *
 * F3: an opted out account could not be blocked or unblocked even
 * inside an existing conversation or with a block row already there.
 * F4: thread, inbox and toggle payloads carried one directionless
 * blocked flag, so the client could not tell who blocked whom.
 * F5: a conduct report could name any account by attaching an
 * unrelated thread the reporter owns, and a message report never
 * checked the reported user against the message sender.
 * F12: Report this person on a stranger profile always failed.
 *
 * Real handler on an in memory SQLite fake D1, the pattern the inbox
 * and profiles suites use. Run with:
 * node tests/evening-data-block-dec17.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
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
function group(name) { console.log(`\n${name}`); }

const { DatabaseSync } = await import("node:sqlite");
const { createHash } = await import("node:crypto");
const { onRequest } = await import(join(root, "functions/api/data.js"));

const sqlite = new DatabaseSync(":memory:");
const wrapStmt = (sql) => {
  let vals = [];
  const stmt = {
    bind: (...v) => { vals = v; return stmt; },
    first: async () => { const r = sqlite.prepare(sql).get(...vals); return r === undefined ? null : r; },
    all: async () => ({ results: sqlite.prepare(sql).all(...vals) }),
    run: async () => { const info = sqlite.prepare(sql).run(...vals); return { success: true, meta: { changes: Number(info.changes || 0) } }; },
  };
  return stmt;
};
const db = {
  prepare: (sql) => wrapStmt(sql),
  exec: async (sql) => { sqlite.exec(sql); return { results: [] }; },
  batch: async (stmts) => { const out = []; for (const s of stmts) out.push(await s.run()); return out; },
};
const env = { DB: db };
const tokenFor = { usr_a: "token-alpha", usr_b: "token-bravo", usr_g: "token-golf" };
const call = async (userId, method, path, body) => {
  const headers = {};
  if (userId) headers.Cookie = "cb_sess=" + tokenFor[userId];
  if (method === "POST") { headers["Content-Type"] = "application/json"; headers.Origin = "https://askcerebrum.org"; }
  const req = new Request("https://askcerebrum.org/api/data" + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
  const res = await onRequest({ request: req, env, waitUntil: () => {} });
  return { status: res.status, json: await res.json().catch(() => ({})) };
};
const post = (userId, body) => call(userId, "POST", "", body);
const noDash = (res) => assert.ok(!/[-‐-―]/.test(res.json.error || ""), "refusal copy carries a dash: " + res.json.error);

sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, email_lower TEXT, username TEXT, name TEXT, affiliation TEXT, show_affiliation INTEGER, discoverable INTEGER, plan TEXT, created_at INTEGER)");
sqlite.exec("CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT, created_at INTEGER, expires_at INTEGER)");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const now = Date.now();
const people = [
  ["usr_a", "alice", "Alice", 1],
  ["usr_b", "bob", "Bob", 1],
  ["usr_c", "carol", "Carol", 1],
  ["usr_d", "dave", "Dave", 0],
  ["usr_e", "erin", "Erin", 0],
  ["usr_h", "heidi", "Heidi", 0],
  ["usr_i", "ivan", "Ivan", 0],
  ["usr_f", "frank", "Frank", 1],
  ["usr_g", "gina", "Gina", 1],
  ["usr_t1", "target1", "Target One", 1],
  ["usr_t2", "target2", "Target Two", 1],
  ["usr_t3", "target3", "Target Three", 1],
  ["usr_t4", "target4", "Target Four", 1],
  ["usr_t5", "target5", "Target Five", 1],
  ["usr_t6", "target6", "Target Six", 1],
];
for (const [id, username, name, discoverable] of people) {
  sqlite.prepare("INSERT INTO users (id, email, email_lower, username, name, show_affiliation, discoverable) VALUES (?, ?, ?, ?, ?, 1, ?)")
    .run(id, username + "@example.com", username + "@example.com", username, name, discoverable);
}
for (const [uid, tok] of Object.entries(tokenFor)) {
  sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(hash(tok), uid, now, now + 3600000);
}
// Warm up: the first call self creates the social tables.
await call("usr_a", "GET", "?resource=inbox");
const ins = (sql, ...v) => sqlite.prepare(sql).run(...v);
ins("INSERT INTO threads (id, kind, name, created_at) VALUES ('th_ab', 'dm', NULL, ?)", now);
ins("INSERT INTO threads (id, kind, name, created_at) VALUES ('th_ac', 'dm', NULL, ?)", now);
ins("INSERT INTO threads (id, kind, name, created_at) VALUES ('th_ad', 'dm', 'Dave chat', ?)", now);
ins("INSERT INTO threads (id, kind, name, created_at) VALUES ('th_grp', 'group', 'Gel club', ?)", now);
for (const [t, u] of [
  ["th_ab", "usr_a"], ["th_ab", "usr_b"],
  ["th_ac", "usr_a"], ["th_ac", "usr_c"],
  ["th_ad", "usr_a"], ["th_ad", "usr_d"],
  ["th_grp", "usr_a"], ["th_grp", "usr_b"], ["th_grp", "usr_c"],
]) ins("INSERT INTO thread_participants (thread_id, user_id) VALUES (?, ?)", t, u);
ins("INSERT INTO messages (id, thread_id, sender_id, text, created_at) VALUES ('m_bob', 'th_ab', 'usr_b', 'hello from bob', 1000)");
ins("INSERT INTO messages (id, thread_id, sender_id, text, created_at) VALUES ('m_alice', 'th_ab', 'usr_a', 'hello from alice', 2000)");
ins("INSERT INTO messages (id, thread_id, sender_id, text, created_at) VALUES ('m_carol', 'th_grp', 'usr_c', 'hello from carol', 3000)");

const blockRow = (a, b) => !!sqlite.prepare("SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?").get(a, b);
const setBlock = (a, b) => ins("INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)", a, b, now);
const clearBlocks = () => ins("DELETE FROM user_blocks");
const reportRows = () => sqlite.prepare("SELECT reporter_id, reported_user_id, thread_id, message_id, kind FROM content_reports ORDER BY created_at, id").all();
const clearReports = () => ins("DELETE FROM content_reports");

// ══════════════════════════════════════════════════════════════════════
group("F3 toggle block for an opted out account");

await test("shared thread: block and unblock a hidden account both work", async () => {
  clearBlocks();
  const on = await post("usr_a", { action: "toggle-block", target_id: "usr_d" });
  assert.equal(on.status, 200, JSON.stringify(on.json));
  assert.equal(on.json.blocked, true);
  assert.equal(on.json.blockedByMe, true);
  assert.equal(on.json.blockedByThem, false);
  assert.ok(blockRow("usr_a", "usr_d"), "no block row was written");
  const off = await post("usr_a", { action: "toggle-block", target_id: "usr_d" });
  assert.equal(off.status, 200, JSON.stringify(off.json));
  assert.equal(off.json.blocked, false);
  assert.equal(off.json.blockedByMe, false);
  assert.equal(off.json.blockedByThem, false);
  assert.ok(!blockRow("usr_a", "usr_d"), "the block row survived unblock");
});

await test("existing own block row: a hidden account can be unblocked with no shared thread", async () => {
  clearBlocks();
  setBlock("usr_a", "usr_e");
  const res = await post("usr_a", { action: "toggle-block", target_id: "usr_e" });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.blocked, false);
  assert.equal(res.json.blockedByMe, false);
  assert.ok(!blockRow("usr_a", "usr_e"));
});

await test("existing block against me: blocking back a hidden account works and tells the truth", async () => {
  clearBlocks();
  setBlock("usr_h", "usr_a");
  const res = await post("usr_a", { action: "toggle-block", target_id: "usr_h" });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.blocked, true);
  assert.equal(res.json.blockedByMe, true);
  assert.equal(res.json.blockedByThem, true);
  assert.ok(blockRow("usr_a", "usr_h") && blockRow("usr_h", "usr_a"));
});

await test("hidden stranger and missing account share the 404 and write nothing", async () => {
  clearBlocks();
  const hidden = await post("usr_a", { action: "toggle-block", target_id: "usr_i" });
  const missing = await post("usr_a", { action: "toggle-block", target_id: "usr_nope" });
  assert.equal(hidden.status, 404);
  assert.equal(missing.status, 404);
  assert.equal(hidden.json.code, "not_available");
  assert.equal(missing.json.code, hidden.json.code);
  assert.equal(missing.json.error, hidden.json.error);
  noDash(hidden);
  assert.ok(!blockRow("usr_a", "usr_i"));
});

// ══════════════════════════════════════════════════════════════════════
group("F4 block direction in thread, inbox and toggle payloads");

await test("they blocked me: inbox and thread say so, and say I did not", async () => {
  clearBlocks();
  setBlock("usr_b", "usr_a");
  const inbox = await call("usr_a", "GET", "?resource=inbox");
  const item = inbox.json.items.find((t) => t.id === "th_ab");
  assert.equal(item.blocked, true);
  assert.equal(item.blockedByMe, false);
  assert.equal(item.blockedByThem, true);
  const grp = inbox.json.items.find((t) => t.id === "th_grp");
  assert.equal(grp.blocked, false);
  assert.equal(grp.blockedByMe, false);
  assert.equal(grp.blockedByThem, false);
  const thread = await call("usr_a", "GET", "?resource=thread&thread_id=th_ab");
  assert.equal(thread.json.blocked, true);
  assert.equal(thread.json.blockedByMe, false);
  assert.equal(thread.json.blockedByThem, true);
});

await test("blocking back then undoing only mine never claims the block is gone", async () => {
  clearBlocks();
  setBlock("usr_b", "usr_a");
  const back = await post("usr_a", { action: "toggle-block", target_id: "usr_b" });
  assert.equal(back.status, 200);
  assert.deepEqual([back.json.blocked, back.json.blockedByMe, back.json.blockedByThem], [true, true, true]);
  const undo = await post("usr_a", { action: "toggle-block", target_id: "usr_b" });
  assert.equal(undo.status, 200);
  assert.deepEqual([undo.json.blocked, undo.json.blockedByMe, undo.json.blockedByThem], [true, false, true]);
  assert.ok(!blockRow("usr_a", "usr_b") && blockRow("usr_b", "usr_a"), "their row must survive my toggle");
});

await test("a named DM still names the other person and the block direction", async () => {
  clearBlocks();
  setBlock("usr_a", "usr_d");
  const thread = await call("usr_a", "GET", "?resource=thread&thread_id=th_ad");
  assert.equal(thread.json.name, "Dave chat");
  assert.equal(thread.json.otherId, "usr_d");
  assert.equal(thread.json.blocked, true);
  assert.equal(thread.json.blockedByMe, true);
  assert.equal(thread.json.blockedByThem, false);
  const inbox = await call("usr_a", "GET", "?resource=inbox");
  const item = inbox.json.items.find((t) => t.id === "th_ad");
  assert.deepEqual([item.blocked, item.blockedByMe, item.blockedByThem], [true, true, false]);
  clearBlocks();
});

// ══════════════════════════════════════════════════════════════════════
group("F5 a report must name a real participant and a real sender");

await test("attaching an unrelated own thread cannot name a stranger", async () => {
  clearReports();
  const res = await post("usr_a", { action: "file-report", kind: "user", reason: "harassment", reported_user_id: "usr_f", thread_id: "th_ac" });
  assert.equal(res.status, 403, JSON.stringify(res.json));
  noDash(res);
  assert.equal(reportRows().length, 0, "a poisoned report row landed");
});

await test("attaching an own thread cannot name someone outside that thread", async () => {
  clearReports();
  const res = await post("usr_a", { action: "file-report", kind: "user", reason: "harassment", reported_user_id: "usr_b", thread_id: "th_ac" });
  assert.equal(res.status, 403, JSON.stringify(res.json));
  assert.equal(reportRows().length, 0);
});

await test("a message report cannot name anyone but the sender", async () => {
  clearReports();
  const wrong = await post("usr_a", { action: "file-report", kind: "message", reason: "harassment", reported_user_id: "usr_c", thread_id: "th_ab", message_id: "m_bob" });
  assert.equal(wrong.status, 403, JSON.stringify(wrong.json));
  noDash(wrong);
  assert.equal(reportRows().length, 0);
  const groupWrong = await post("usr_a", { action: "file-report", kind: "message", reason: "harassment", reported_user_id: "usr_b", thread_id: "th_grp", message_id: "m_carol" });
  assert.equal(groupWrong.status, 403, "a participant who did not send the message was named: " + JSON.stringify(groupWrong.json));
  assert.equal(reportRows().length, 0);
  const right = await post("usr_a", { action: "file-report", kind: "message", reason: "harassment", reported_user_id: "usr_b", thread_id: "th_ab", message_id: "m_bob" });
  assert.equal(right.status, 200, JSON.stringify(right.json));
  assert.equal(reportRows().length, 1);
  assert.equal(reportRows()[0].reported_user_id, "usr_b");
});

await test("a group message report with no named user lands on the sender", async () => {
  clearReports();
  const res = await post("usr_a", { action: "file-report", kind: "message", reason: "spam", reported_user_id: null, thread_id: "th_grp", message_id: "m_carol" });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(reportRows().length, 1);
  assert.equal(reportRows()[0].reported_user_id, "usr_c");
});

await test("reporting my own message is refused and writes nothing", async () => {
  clearReports();
  const res = await post("usr_a", { action: "file-report", kind: "message", reason: "spam", reported_user_id: null, thread_id: "th_ab", message_id: "m_alice" });
  assert.equal(res.status, 403, JSON.stringify(res.json));
  noDash(res);
  assert.equal(reportRows().length, 0);
});

await test("a thread report naming a real participant still works", async () => {
  clearReports();
  const res = await post("usr_a", { action: "file-report", kind: "user", reason: "harassment", reported_user_id: "usr_b", thread_id: "th_ab" });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(reportRows().length, 1);
});

// ══════════════════════════════════════════════════════════════════════
group("F12 a profile report with no thread works, inside tight limits");

await test("a signed in reader can report a discoverable stranger from the profile", async () => {
  clearReports();
  const res = await post("usr_a", { action: "file-report", kind: "user", reason: "impersonation", reported_user_id: "usr_f", thread_id: null, message_id: null });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const rows = reportRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].reported_user_id, "usr_f");
  assert.equal(rows[0].thread_id, null);
});

await test("the same profile report again is a duplicate, even after a day", async () => {
  const again = await post("usr_a", { action: "file-report", kind: "user", reason: "impersonation", reported_user_id: "usr_f" });
  assert.equal(again.status, 429, JSON.stringify(again.json));
  noDash(again);
  ins("UPDATE content_reports SET created_at = ? WHERE reporter_id = 'usr_a' AND reported_user_id = 'usr_f'", Date.now() - 2 * 24 * 60 * 60 * 1000);
  const afterDay = await post("usr_a", { action: "file-report", kind: "user", reason: "spam", reported_user_id: "usr_f" });
  assert.equal(afterDay.status, 429, "a two day old profile report did not hold the per target limit");
  assert.equal(reportRows().length, 1);
});

await test("a hidden stranger and a missing account share one refusal and write nothing", async () => {
  clearReports();
  const hidden = await post("usr_a", { action: "file-report", kind: "user", reason: "spam", reported_user_id: "usr_i" });
  const missing = await post("usr_a", { action: "file-report", kind: "user", reason: "spam", reported_user_id: "usr_nope" });
  assert.equal(hidden.status, 403, JSON.stringify(hidden.json));
  assert.equal(missing.status, hidden.status);
  assert.equal(missing.json.code, hidden.json.code);
  assert.equal(missing.json.error, hidden.json.error);
  noDash(hidden);
  assert.equal(reportRows().length, 0);
});

await test("a hidden account I already share a thread with can still be reported", async () => {
  clearReports();
  const res = await post("usr_a", { action: "file-report", kind: "user", reason: "harassment", reported_user_id: "usr_d" });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(reportRows().length, 1);
});

await test("message and call reports with no thread are refused, not filed as profile reports", async () => {
  clearReports();
  const msg = await post("usr_a", { action: "file-report", kind: "message", reason: "spam", reported_user_id: "usr_f" });
  const callRes = await post("usr_a", { action: "file-report", kind: "call", reason: "spam", reported_user_id: "usr_f" });
  assert.equal(msg.status, 400, JSON.stringify(msg.json));
  assert.equal(callRes.status, 400, JSON.stringify(callRes.json));
  noDash(msg);
  noDash(callRes);
  assert.equal(reportRows().length, 0);
});

await test("profile reports stop at five a day for one reporter", async () => {
  clearReports();
  for (const id of ["usr_t1", "usr_t2", "usr_t3", "usr_t4", "usr_t5"]) {
    const res = await post("usr_g", { action: "file-report", kind: "user", reason: "spam", reported_user_id: id });
    assert.equal(res.status, 200, id + " " + JSON.stringify(res.json));
  }
  const sixth = await post("usr_g", { action: "file-report", kind: "user", reason: "spam", reported_user_id: "usr_t6" });
  assert.equal(sixth.status, 429, JSON.stringify(sixth.json));
  noDash(sixth);
  assert.equal(reportRows().filter((r) => r.reporter_id === "usr_g").length, 5);
});

await test("a signed out profile report is refused", async () => {
  clearReports();
  const res = await post(null, { action: "file-report", kind: "user", reason: "spam", reported_user_id: "usr_f" });
  assert.equal(res.status, 401, JSON.stringify(res.json));
  assert.equal(reportRows().length, 0);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);

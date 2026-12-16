/**
 * Afternoon Dec 16 lane A pins.
 *
 * Item 2 (HIGH): profile handles the route refuses were accepted and
 * saved, case variants of one handle could both exist, signup could
 * derive an invalid handle, and both copy links built the raw handle
 * into /people/. Item 7 half: Library recent sort subtracted raw
 * savedAt, so ISO stamps ordered arbitrarily.
 *
 * Real modules and the real data handler on an in memory sqlite
 * database where possible; source shape plus extracted logic for the
 * JSX half. Run with: node tests/afternoon-profiles-dec16.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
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

const { profilePathForHandle, classifyRoute } = await import(join(root, "src/routeClassify.js"));
const { isValidProfileHandle } = await import(join(root, "functions/api/data.js"));
const { deriveSignupUsername } = await import(join(root, "functions/api/auth.js"));

// ══════════════════════════════════════════════════════════════════════
group("Handle shape matches the profile route");

await test("valid handles pass and build a profile path", () => {
  for (const h of ["ab", "dusty", "mary.jane", "mary_jane2", "a".repeat(40), "Dusty"]) {
    assert.equal(isValidProfileHandle(h), true, h);
    assert.ok(profilePathForHandle(h), h);
  }
});
await test("handles the route 404s are refused by the server shape", () => {
  for (const h of ["mary-jane", "a", "_ab", "my handle", "dusty.", ".ab", "ab_", "a..b", "x.html", "a".repeat(41), "", null, undefined]) {
    assert.equal(isValidProfileHandle(h), false, String(h));
    if (typeof h === "string" && h) assert.equal(profilePathForHandle(h), null, h);
  }
});

// ══════════════════════════════════════════════════════════════════════
group("Signup derivation always produces a valid handle");

await test("short, underscore led, dot led and empty bases", () => {
  assert.equal(deriveSignupUsername("a@x.com"), "a1");
  assert.equal(deriveSignupUsername("_ab@x.com"), "ab");
  assert.equal(deriveSignupUsername(".ab@x.com"), "ab");
  assert.equal(deriveSignupUsername("-@x.com"), "user");
  assert.equal(deriveSignupUsername("___@x.com"), "user");
  assert.equal(deriveSignupUsername("@x.com"), "user");
  assert.equal(deriveSignupUsername(""), "user");
});
await test("derived handles are lowercase, valid, and suffix room stays inside 40", () => {
  const emails = [
    "Dusty@x.com", "mary-jane@x.com", "mary.jane@x.com", "_a_@x.com",
    "a".repeat(80) + "@x.com",
    "a".repeat(29) + "_bbbbbbbbbb@x.com",
    "9lives@x.com",
  ];
  for (const email of emails) {
    const base = deriveSignupUsername(email);
    assert.equal(base, base.toLowerCase(), email);
    assert.equal(isValidProfileHandle(base), true, email + " -> " + base);
    assert.equal(classifyRoute("/people/" + base).kind, "profile", base);
    const suffixed = base + "1234";
    assert.ok(suffixed.length <= 40, suffixed);
    assert.equal(isValidProfileHandle(suffixed), true, suffixed);
  }
});

// ══════════════════════════════════════════════════════════════════════
group("Case insensitive uniqueness in sqlite");

{
  const { DatabaseSync } = await import("node:sqlite");
  const schema = readFileSync(join(root, "schema.sql"), "utf8");

  await test("schema.sql carries the LOWER(username) unique index", () => {
    assert.ok(schema.includes("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users(LOWER(username))"));
  });
  await test("Dusty then dusty cannot both insert under the new scheme", () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT UNIQUE)");
    sqlite.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users(LOWER(username))");
    sqlite.prepare("INSERT INTO users VALUES (?, ?)").run("1", "Dusty");
    assert.throws(
      () => sqlite.prepare("INSERT INTO users VALUES (?, ?)").run("2", "dusty"),
      /UNIQUE constraint failed:.*idx_users_username_lower/
    );
    const rows = sqlite.prepare("SELECT id FROM users WHERE LOWER(username) = LOWER(?)").all("DUSTY");
    assert.equal(rows.length, 1);
    sqlite.close();
  });
  await test("cleared handles (NULL) never collide under the index", () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT UNIQUE)");
    sqlite.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users(LOWER(username))");
    sqlite.prepare("INSERT INTO users VALUES (?, NULL)").run("1");
    sqlite.prepare("INSERT INTO users VALUES (?, NULL)").run("2");
    sqlite.close();
  });
  await test("runtime ensure is guarded when case variant duplicates already exist", async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT UNIQUE)");
    sqlite.prepare("INSERT INTO users VALUES (?, ?)").run("1", "Dusty");
    sqlite.prepare("INSERT INTO users VALUES (?, ?)").run("2", "dusty");
    const env = { DB: { exec: async (sql) => { sqlite.exec(sql); return { results: [] }; } } };
    /* Fresh module instance so the per isolate memo starts unset, the
       way a new isolate meeting the duplicated database would. The
       ensure must log and swallow, never throw into the request. */
    const fresh = await import(join(root, "functions/api/data.js") + "?dup-guard=1");
    await fresh.ensureUsernameLowerIndex(env);
    const freshAuth = await import(join(root, "functions/api/auth.js") + "?dup-guard=1");
    await freshAuth.ensureUsernameLowerIndex(env);
    sqlite.close();
  });
  await test("runtime ensure creates the index on a clean database", async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT UNIQUE)");
    sqlite.prepare("INSERT INTO users VALUES (?, ?)").run("1", "Dusty");
    const env = { DB: { exec: async (sql) => { sqlite.exec(sql); return { results: [] }; } } };
    /* Fresh instance again, so the main module memo stays unset for the
       handler database below, which must create its own index. */
    const fresh = await import(join(root, "functions/api/data.js") + "?clean-ensure=1");
    await fresh.ensureUsernameLowerIndex(env);
    assert.throws(
      () => sqlite.prepare("INSERT INTO users VALUES (?, ?)").run("2", "dusty"),
      /UNIQUE constraint failed/
    );
    sqlite.close();
  });
}

// ══════════════════════════════════════════════════════════════════════
group("Real update profile handler on an in memory database");

{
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
  const tokenFor = { usr_seek: "token-seek", usr_holder: "token-holder", usr_legacy: "token-legacy" };
  const call = async (userId, body) => {
    const headers = { "Content-Type": "application/json", Origin: "https://askcerebrum.org" };
    if (userId) headers.Cookie = "cb_sess=" + tokenFor[userId];
    const req = new Request("https://askcerebrum.org/api/data", {
      method: "POST", headers, body: JSON.stringify(body),
    });
    const res = await onRequest({ request: req, env, waitUntil: () => {} });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  };
  const stored = (id) => sqlite.prepare("SELECT username FROM users WHERE id = ?").get(id)?.username;

  /* No UNIQUE on username here on purpose: the conflict check and the
     runtime LOWER index have to do the work, not the column. */
  sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, email_lower TEXT, username TEXT, name TEXT, affiliation TEXT, show_affiliation INTEGER, discoverable INTEGER, plan TEXT, created_at INTEGER)");
  sqlite.exec("CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT, created_at INTEGER, expires_at INTEGER)");
  const hash = (s) => createHash("sha256").update(s).digest("hex");
  const now = Date.now();
  sqlite.prepare("INSERT INTO users (id, email, email_lower, username) VALUES (?, ?, ?, ?)").run("usr_seek", "seek@example.com", "seek@example.com", "seeker");
  sqlite.prepare("INSERT INTO users (id, email, email_lower, username) VALUES (?, ?, ?, ?)").run("usr_holder", "holder@example.com", "holder@example.com", "Dusty");
  sqlite.prepare("INSERT INTO users (id, email, email_lower, username) VALUES (?, ?, ?, ?)").run("usr_legacy", "legacy@example.com", "legacy@example.com", "mary-jane");
  for (const [uid, tok] of Object.entries(tokenFor)) {
    sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(hash(tok), uid, now, now + 3600000);
  }

  await test("old invalid handles are refused in plain words and nothing saves", async () => {
    for (const h of ["mary-jane", "a", "_ab", "my handle", "dusty.", ".ab", "a..b", "x.html", "a".repeat(41)]) {
      const res = await call("usr_seek", { action: "update-profile", username: h });
      assert.equal(res.status, 400, h + " -> " + res.status);
      assert.ok(!/[-‐-―]/.test(res.json.error || ""), "refusal copy carries a dash: " + res.json.error);
      assert.equal(stored("usr_seek"), "seeker", h + " was saved");
    }
  });
  await test("a valid mixed case handle saves lowercase", async () => {
    const res = await call("usr_seek", { action: "update-profile", username: "@Mary.Jane_2" });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(stored("usr_seek"), "mary.jane_2");
  });
  await test("a case variant of a held handle is a conflict", async () => {
    for (const h of ["dusty", "DUSTY", "DuStY"]) {
      const res = await call("usr_seek", { action: "update-profile", username: h });
      assert.equal(res.status, 409, h + " -> " + res.status);
      assert.equal(stored("usr_seek"), "mary.jane_2");
    }
  });
  await test("the holder can restate their own handle in another case", async () => {
    const res = await call("usr_holder", { action: "update-profile", username: "DUSTY" });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(stored("usr_holder"), "dusty");
  });
  await test("the runtime index now blocks a direct case variant insert", () => {
    assert.throws(
      () => sqlite.prepare("INSERT INTO users (id, email, email_lower, username) VALUES (?, ?, ?, ?)").run("usr_new", "n@example.com", "n@example.com", "DUSTY"),
      /UNIQUE constraint failed/
    );
  });
  await test("a legacy invalid handle can be restated by profile sync but not changed to another invalid one", async () => {
    const restate = await call("usr_legacy", { action: "update-profile", username: "mary-jane", name: "Mary Jane" });
    assert.equal(restate.status, 200, JSON.stringify(restate.json));
    assert.equal(stored("usr_legacy"), "mary-jane");
    const change = await call("usr_legacy", { action: "update-profile", username: "mary jane" });
    assert.equal(change.status, 400);
    assert.equal(stored("usr_legacy"), "mary-jane");
    const fix = await call("usr_legacy", { action: "update-profile", username: "mary.jane" });
    assert.equal(fix.status, 200, JSON.stringify(fix.json));
    assert.equal(stored("usr_legacy"), "mary.jane");
  });
  await test("clearing the handle still stores NULL", async () => {
    const res = await call("usr_seek", { action: "update-profile", username: "" });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    assert.equal(stored("usr_seek"), null);
  });
  sqlite.close();
}

// ══════════════════════════════════════════════════════════════════════
group("Copy links and Library recent sort (JSX source shape, extracted logic)");

{
  const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");

  await test("both copy links build through profilePathForHandle, no raw handle link remains", () => {
    assert.ok(app.includes("profilePathForHandle } from \"./routeClassify.js\""), "import missing");
    assert.ok(app.includes("const ownProfilePath = profilePathForHandle(ownHandle)"), "ProfileView not routed");
    assert.ok(app.includes("const publicProfilePath = u ? profilePathForHandle(u.username) : null"), "PublicProfile not routed");
    assert.ok(!app.includes("/people/${"), "a raw handle profile link remains");
  });
  await test("no copy action is offered when the path is null", () => {
    assert.ok(app.includes("{!editing && profileLink && ("), "own profile copy button not gated");
    const gated = app.split("{profileLink && (").length - 1;
    assert.equal(gated, 2, "public copy buttons gated: " + gated);
  });
  await test("Library recent sort goes through toMs", () => {
    assert.ok(app.includes("return list.sort((x, y) => toMs(y.savedAt || y.createdAt) - toMs(x.savedAt || x.createdAt));"));
  });
  await test("extracted toMs orders ISO, epoch and numeric string stamps newest first", () => {
    const match = app.match(/function toMs\(v\) \{[\s\S]*?\n\}/);
    assert.ok(match, "toMs not found");
    const toMs = new Function(match[0] + "\nreturn toMs;")();
    const rows = [
      { id: "old", savedAt: "2024-01-01T00:00:00.000Z" },
      { id: "new", savedAt: "2026-01-01T00:00:00.000Z" },
      { id: "mid", savedAt: Date.parse("2025-01-01T00:00:00.000Z") },
      { id: "midnum", createdAt: String(Date.parse("2025-06-01T00:00:00.000Z")) },
      { id: "none" },
    ];
    const order = [...rows]
      .sort((x, y) => toMs(y.savedAt || y.createdAt) - toMs(x.savedAt || x.createdAt))
      .map((r) => r.id);
    assert.deepEqual(order, ["new", "midnum", "mid", "old", "none"]);
  });
}

console.log(`\nafternoon-profiles-dec16: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

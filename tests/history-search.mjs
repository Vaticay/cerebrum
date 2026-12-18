/**
 * Investigation history search tests.
 *
 * Handler level truth for M6 (afternoon wave Dec 18 2026): there is
 * no server history search endpoint. The old branch was unreachable
 * dead code inside the GET block, and this suite used to pin it with
 * static string assertions, so it stayed green while the endpoint
 * did nothing. Search runs over the list already on the device.
 * These tests drive the real onRequest handler against an in memory
 * SQLite database with a fake D1 wrapper, the same harness shape as
 * tests/morning-sync-dec17.mjs.
 *
 * Run with: node tests/history-search.mjs
 */

import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.log(`FAIL - ${name}: ${err.message}`);
  }
}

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

sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, email_lower TEXT, username TEXT, name TEXT, affiliation TEXT, show_affiliation INTEGER, discoverable INTEGER, plan TEXT, created_at INTEGER)");
sqlite.exec("CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT, created_at INTEGER, expires_at INTEGER)");
sqlite.exec("CREATE TABLE user_history (id TEXT NOT NULL PRIMARY KEY, user_id TEXT NOT NULL, title TEXT, turns_json TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const now = Date.now();
const tokens = {};
for (const id of ["usr_a", "usr_b"]) {
  sqlite.prepare("INSERT INTO users (id, email, email_lower, username, name, show_affiliation) VALUES (?, ?, ?, ?, ?, 1)")
    .run(id, `${id}@example.com`, `${id}@example.com`, id, id);
  tokens[id] = `token-${id}`;
  sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(hash(tokens[id]), id, now, now + 3600000);
}
const call = async (uid, method, path, body) => {
  const headers = { Cookie: "cb_sess=" + tokens[uid] };
  if (method === "POST") { headers["Content-Type"] = "application/json"; headers.Origin = "https://askcerebrum.org"; }
  const req = new Request("https://askcerebrum.org/api/data" + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
  const res = await onRequest({ request: req, env, waitUntil: () => {} });
  return { status: res.status, json: await res.json() };
};

await test("seed: history replace all stores the investigation", async () => {
  const save = await call("usr_a", "POST", "", {
    resource: "history", action: "replace-all", baseRevision: 0,
    items: [{
      title: "Sky colour", ts: now,
      turns: [{ id: "t1", q: "Why is the sky blue?", a: "Rayleigh scattering." }],
      allSources: [],
    }],
  });
  assert.equal(save.status, 200, JSON.stringify(save.json));
  assert.equal(save.json.count, 1);
});

await test("POST history search is an unknown action, not a search", async () => {
  const search = await call("usr_a", "POST", "", { resource: "history", action: "search", q: "Rayleigh" });
  assert.equal(search.status, 400, JSON.stringify(search.json));
  assert.equal(search.json.error, "Unknown resource/action.");
  assert.equal(search.json.items, undefined, "a refused search must not return items");
});

await test("POST history search with a short query is still just unknown", async () => {
  const search = await call("usr_a", "POST", "", { resource: "history", action: "search", q: "R" });
  assert.equal(search.status, 400, JSON.stringify(search.json));
  assert.equal(search.json.error, "Unknown resource/action.");
  assert.notEqual(search.json.code, "query_too_short", "the dead short query branch is back");
});

await test("the refused search deletes nothing and moves no revision", async () => {
  const load = await call("usr_a", "GET", "?resource=history");
  assert.equal(load.status, 200);
  assert.equal(load.json.items.length, 1);
  assert.equal(load.json.items[0].title, "Sky colour");
  assert.equal(load.json.revision, 1);
});

await test("GET history ignores a search query and returns the plain list", async () => {
  const load = await call("usr_a", "GET", "?resource=history&action=search&q=nomatchword");
  assert.equal(load.status, 200);
  assert.equal(load.json.items.length, 1, "GET history must stay the plain pull the sync client expects");
  assert.equal(load.json.items[0].turns[0].a, "Rayleigh scattering.");
});

await test("another account pulls none of this history", async () => {
  const load = await call("usr_b", "GET", "?resource=history");
  assert.equal(load.status, 200);
  assert.deepEqual(load.json.items, []);
});

await test("no dead history search branch remains in the handler source", async () => {
  const dataJs = await readFile(join(root, "functions/api/data.js"), "utf8");
  assert.ok(!dataJs.includes('resource === "history" && action === "search"'),
    "the unreachable history search branch is back");
  assert.ok(!dataJs.includes("query_too_short"), "the dead short query code is back");
});

if (failures.length > 0) {
  console.log(`\n${failures.length} FAILURES, ${passed} passed`);
  process.exit(1);
} else {
  console.log(`\n${passed} passed, 0 failed`);
}

/**
 * Afternoon wave Dec 18 2026, Lane A: server history.
 *
 * Items H1, M2, M5, M6 and L1 from the history hunt, server side only.
 * Drives the real onRequest handler from functions/api/data.js against
 * an in memory SQLite database with a fake D1 wrapper, the same
 * harness shape as tests/morning-sync-dec17.mjs.
 *
 * Run with: node tests/afternoon-history-server-dec18.mjs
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
for (const id of ["usr_h1", "usr_m2", "usr_m5", "usr_m6", "usr_l1"]) {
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
const inv = (n, extra = {}) => ({
  title: `Investigation ${n}`,
  ts: now - n * 1000,
  turns: [{ id: `t${n}`, q: `Question ${n}?`, a: `Answer ${n}` }],
  allSources: [],
  ...extra,
});

// H1: GET returns at least what replace all accepts. The account cap
// is 500, so a pull must never hand back a shorter list that the next
// whole list push then makes the account truth.
await test("H1: 250 stored investigations pull back whole and survive a push back", async () => {
  const items = Array.from({ length: 250 }, (_, i) => inv(i));
  const save = await call("usr_h1", "POST", "", { resource: "history", action: "replace-all", items, baseRevision: 0 });
  assert.equal(save.status, 200, JSON.stringify(save.json).slice(0, 200));
  assert.equal(save.json.count, 250);
  assert.equal(save.json.skipped, 0);
  const load = await call("usr_h1", "GET", "?resource=history");
  assert.equal(load.status, 200);
  assert.equal(load.json.items.length, 250, "GET history truncated the account list");
  // The next ordinary edit pushes the pulled list back whole.
  const pushedBack = load.json.items.map((h) => ({ ...h, ts: h.createdAt }));
  const again = await call("usr_h1", "POST", "", {
    resource: "history", action: "replace-all", items: pushedBack, baseRevision: load.json.revision,
  });
  assert.equal(again.status, 200, JSON.stringify(again.json).slice(0, 200));
  assert.equal(again.json.count, 250, "pushing the pulled list back deleted investigations");
  const reload = await call("usr_h1", "GET", "?resource=history");
  assert.equal(reload.json.items.length, 250);
});

await test("H1: a full account at the 500 cap pulls back all 500", async () => {
  const load0 = await call("usr_h1", "GET", "?resource=history");
  const items = Array.from({ length: 500 }, (_, i) => inv(i));
  const save = await call("usr_h1", "POST", "", {
    resource: "history", action: "replace-all", items, baseRevision: load0.json.revision,
  });
  assert.equal(save.status, 200, JSON.stringify(save.json).slice(0, 200));
  assert.equal(save.json.count, 500);
  const load = await call("usr_h1", "GET", "?resource=history");
  assert.equal(load.json.items.length, 500, "GET history returns less than replace all accepts");
});

// M2: kept and lastOpened ride the account blob and come back.
await test("M2: kept and lastOpened survive the account round trip", async () => {
  const opened = now - 123456;
  const items = [
    inv(1, { kept: true, lastOpened: opened }),
    inv(2),
    inv(3, { kept: false, lastOpened: null }),
  ];
  const save = await call("usr_m2", "POST", "", { resource: "history", action: "replace-all", items, baseRevision: 0 });
  assert.equal(save.status, 200, JSON.stringify(save.json));
  const load = await call("usr_m2", "GET", "?resource=history");
  const byTitle = new Map(load.json.items.map((h) => [h.title, h]));
  assert.equal(byTitle.get("Investigation 1").kept, true, "kept did not come back");
  assert.equal(byTitle.get("Investigation 1").lastOpened, opened, "lastOpened did not come back");
  assert.equal(byTitle.get("Investigation 2").kept, false, "an unpinned entry should read kept false");
  assert.equal(byTitle.get("Investigation 2").lastOpened, null, "a never opened entry should read lastOpened null");
  assert.equal(byTitle.get("Investigation 3").kept, false);
  assert.equal(byTitle.get("Investigation 3").lastOpened, null);
});

await test("M2: malformed kept and lastOpened coerce instead of echoing", async () => {
  const load0 = await call("usr_m2", "GET", "?resource=history");
  const items = [
    inv(4, { kept: "yes", lastOpened: "soon" }),
    inv(5, { kept: 1, lastOpened: -50 }),
    inv(6, { kept: true, lastOpened: now + 0.5 }),
  ];
  const save = await call("usr_m2", "POST", "", {
    resource: "history", action: "replace-all", items, baseRevision: load0.json.revision,
  });
  assert.equal(save.status, 200, JSON.stringify(save.json));
  const load = await call("usr_m2", "GET", "?resource=history");
  const byTitle = new Map(load.json.items.map((h) => [h.title, h]));
  assert.equal(byTitle.get("Investigation 4").kept, false);
  assert.equal(byTitle.get("Investigation 4").lastOpened, null);
  assert.equal(byTitle.get("Investigation 5").kept, false);
  assert.equal(byTitle.get("Investigation 5").lastOpened, null);
  assert.equal(byTitle.get("Investigation 6").kept, true);
  assert.ok(Number.isFinite(byTitle.get("Investigation 6").lastOpened));
});

// M5: one oversized investigation must not block all history sync.
await test("M5: an oversized investigation is skipped and counted, the rest syncs", async () => {
  const seed = await call("usr_m5", "POST", "", {
    resource: "history", action: "replace-all", baseRevision: 0,
    items: [inv(1), inv(2)],
  });
  assert.equal(seed.status, 200, JSON.stringify(seed.json));
  const oversized = inv(1, { turns: [{ id: "t1", q: "Question 1?", a: "x".repeat(600000) }] });
  const renamed = inv(2, { title: "Investigation 2 renamed" });
  const save = await call("usr_m5", "POST", "", {
    resource: "history", action: "replace-all", baseRevision: seed.json.revision,
    items: [oversized, renamed],
  });
  assert.equal(save.status, 200, `one oversized item blocked the whole sync: ${JSON.stringify(save.json).slice(0, 200)}`);
  assert.equal(save.json.count, 1, "the ordinary investigation did not sync");
  assert.equal(save.json.skipped, 1, "the oversized investigation was not counted skipped");
  assert.equal(save.json.revision, seed.json.revision + 1);
  const load = await call("usr_m5", "GET", "?resource=history");
  assert.deepEqual(load.json.items.map((h) => h.title), ["Investigation 2 renamed"],
    "the rename riding with the oversized item never reached the account");
});

await test("M5: cap skips and oversized skips add up in one honest count", async () => {
  const load0 = await call("usr_m5", "GET", "?resource=history");
  const items = Array.from({ length: 501 }, (_, i) => inv(i));
  items[0] = inv(0, { turns: [{ id: "t0", q: "Question 0?", a: "y".repeat(600000) }] });
  const save = await call("usr_m5", "POST", "", {
    resource: "history", action: "replace-all", items, baseRevision: load0.json.revision,
  });
  assert.equal(save.status, 200, JSON.stringify(save.json).slice(0, 200));
  assert.equal(save.json.count, 499);
  assert.equal(save.json.skipped, 2, "one past the cap plus one oversized should read skipped 2");
  const load = await call("usr_m5", "GET", "?resource=history");
  assert.equal(load.json.items.length, 499);
});

// M6: there is no server history search endpoint. Search over the
// list already on the device is the client job, so the server must
// say unknown action plainly instead of carrying a dead branch.
await test("M6: POST history search is an unknown action and deletes nothing", async () => {
  const seed = await call("usr_m6", "POST", "", {
    resource: "history", action: "replace-all", baseRevision: 0,
    items: [inv(1, { turns: [{ id: "t1", q: "Why is the sky blue?", a: "Rayleigh scattering." }] })],
  });
  assert.equal(seed.status, 200, JSON.stringify(seed.json));
  const search = await call("usr_m6", "POST", "", { resource: "history", action: "search", q: "Rayleigh" });
  assert.equal(search.status, 400, JSON.stringify(search.json));
  const load = await call("usr_m6", "GET", "?resource=history");
  assert.equal(load.json.items.length, 1, "the refused search touched account history");
});

// L1: non array turns and allSources coerce on write and on read.
await test("L1: a malformed row is stored and returned with array turns and sources", async () => {
  const save = await call("usr_l1", "POST", "", {
    resource: "history", action: "replace-all", baseRevision: 0,
    items: [{ title: "Broken shape", ts: now, turns: "not an array", allSources: { nope: true } }],
  });
  assert.equal(save.status, 200, JSON.stringify(save.json));
  const row = sqlite.prepare("SELECT turns_json FROM user_history WHERE user_id = ?").get("usr_l1");
  const stored = JSON.parse(row.turns_json);
  assert.deepEqual(stored.turns, [], "non array turns reached storage");
  assert.deepEqual(stored.allSources, [], "non array allSources reached storage");
  const load = await call("usr_l1", "GET", "?resource=history");
  assert.deepEqual(load.json.items[0].turns, []);
  assert.deepEqual(load.json.items[0].allSources, []);
});

await test("L1: a legacy malformed row already in storage reads back coerced", async () => {
  const insert = sqlite.prepare(
    "INSERT INTO user_history (id, user_id, title, turns_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
  );
  insert.run("hist_legacy1", "usr_l1", "Legacy broken", JSON.stringify({ turns: "oops", allSources: 42, kept: "yes", lastOpened: "soon" }), now - 2000, now - 2000);
  insert.run("hist_legacy2", "usr_l1", "Legacy scalar blob", JSON.stringify("just a string"), now - 3000, now - 3000);
  insert.run("hist_legacy3", "usr_l1", "Legacy kept", JSON.stringify({ turns: [], allSources: [], kept: true, lastOpened: now - 4000 }), now - 4000, now - 4000);
  const load = await call("usr_l1", "GET", "?resource=history");
  assert.equal(load.status, 200);
  const byTitle = new Map(load.json.items.map((h) => [h.title, h]));
  assert.deepEqual(byTitle.get("Legacy broken").turns, []);
  assert.deepEqual(byTitle.get("Legacy broken").allSources, []);
  assert.equal(byTitle.get("Legacy broken").kept, false);
  assert.equal(byTitle.get("Legacy broken").lastOpened, null);
  assert.deepEqual(byTitle.get("Legacy scalar blob").turns, []);
  assert.deepEqual(byTitle.get("Legacy scalar blob").allSources, []);
  assert.equal(byTitle.get("Legacy scalar blob").templatePlan, null);
  assert.equal(byTitle.get("Legacy kept").kept, true);
  assert.equal(byTitle.get("Legacy kept").lastOpened, now - 4000);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Morning wave Dec 17 2026, Lane A: library sync safety.
 *
 * Items 1, 2, 3 and the server and toast half of item 6 from
 * cerebrum-evening-dec16/laneG.md:
 *   1. A failed pull at sign in must not read as an empty account.
 *   2. Sign out clears the account library from this browser.
 *   3. Replace all sync carries a revision, conflicts merge three ways.
 *   6. Caps keep the newest end, oversized papers trim instead of drop.
 *
 * The server block drives the real onRequest handler from
 * functions/api/data.js against an in memory SQLite database with a
 * fake D1 wrapper, the same harness as tests/template-plan-sync.mjs.
 * Client behaviour that lives in JSX is pinned by source shape plus
 * the pure merge helper in src/librarySync.js.
 *
 * Run with: node tests/morning-sync-dec17.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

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

const dataSrc = await readFile(join(root, "functions/api/data.js"), "utf8");
const appSrc = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");

let syncLib = null;
try {
  syncLib = await import(join(root, "src/librarySync.js"));
} catch {
  syncLib = null;
}

// ── Merge helper (src/librarySync.js) ─────────────────────────────────

await test("merge helper module exists with the pure exports", () => {
  assert.ok(syncLib, "src/librarySync.js missing");
  assert.equal(typeof syncLib.mergeLibraryLists, "function");
  assert.equal(typeof syncLib.libraryItemKey, "function");
  assert.equal(typeof syncLib.SYNC_CONFLICT_MESSAGE, "string");
});

await test("saved identity mines the DOI from a doi.org url and lowercases it", () => {
  const a = syncLib.libraryItemKey("saved", { title: "One", doi: "10.1234/ABC" });
  const b = syncLib.libraryItemKey("saved", { title: "Other", url: "https://doi.org/10.1234/abc" });
  assert.equal(a, b);
});

await test("saved identity falls back to title plus year plus first author family", () => {
  const doe = syncLib.libraryItemKey("saved", { title: "Editorial", year: 2020, authors: "Jane Doe, John Smith" });
  const smith = syncLib.libraryItemKey("saved", { title: "Editorial", year: 2024, authors: "John Smith" });
  const doeAgain = syncLib.libraryItemKey("saved", { title: "  editorial ", year: "2020", authorsFull: ["Jane Doe"] });
  assert.notEqual(doe, smith, "same title different year and author must stay distinct");
  assert.equal(doe, doeAgain, "the same paper must key the same across copies");
});

await test("merge keeps server additions, local additions, and the local edit", () => {
  const base = [{ title: "A", doi: "10.1/a", rating: null }];
  const local = [
    { title: "A", doi: "10.1/a", rating: 5 },
    { title: "B", url: "https://doi.org/10.1/b" },
  ];
  const server = [
    { title: "A", doi: "10.1/a", rating: 2, savedId: "src_new" },
    { title: "C", doi: "10.1/c" },
  ];
  const merged = syncLib.mergeLibraryLists("saved", base, local, server);
  assert.deepEqual(merged.map((p) => p.title), ["A", "C", "B"]);
  assert.equal(merged[0].rating, 5, "a local edit since base wins over the server copy");
});

await test("merge honours a local deletion even when the server copy changed", () => {
  const base = [{ title: "A", doi: "10.1/a" }, { title: "B", doi: "10.1/b" }];
  const local = [{ title: "A", doi: "10.1/a" }];
  const server = [{ title: "A", doi: "10.1/a" }, { title: "B", doi: "10.1/b", rating: 4 }];
  const merged = syncLib.mergeLibraryLists("saved", base, local, server);
  assert.deepEqual(merged.map((p) => p.title), ["A"]);
});

await test("merge drops a server deletion when local is unchanged, keeps a local edit", () => {
  const base = [{ title: "A", doi: "10.1/a", rating: null }, { title: "B", doi: "10.1/b", rating: null }];
  const unchanged = [{ title: "A", doi: "10.1/a", rating: null }, { title: "B", doi: "10.1/b", rating: null }];
  const edited = [{ title: "A", doi: "10.1/a", rating: null }, { title: "B", doi: "10.1/b", rating: 3 }];
  const server = [{ title: "A", doi: "10.1/a", rating: null }];
  assert.deepEqual(
    syncLib.mergeLibraryLists("saved", base, unchanged, server).map((p) => p.title),
    ["A"],
    "deleted on another device and untouched here stays deleted",
  );
  const kept = syncLib.mergeLibraryLists("saved", base, edited, server);
  assert.deepEqual(kept.map((p) => p.title), ["A", "B"], "a local edit is work and survives");
  assert.equal(kept[1].rating, 3);
});

await test("merge uses the server copy when local did not touch the item", () => {
  const base = [{ title: "A", doi: "10.1/a", rating: null, savedId: "src_old" }];
  const local = [{ title: "A", doi: "10.1/a", rating: null, savedId: "src_old" }];
  const server = [{ title: "A", doi: "10.1/a", rating: 4, savedId: "src_new" }];
  const merged = syncLib.mergeLibraryLists("saved", base, local, server);
  assert.equal(merged[0].rating, 4);
  assert.equal(merged[0].savedId, "src_new", "row id churn must not fake a local edit");
});

await test("history identity survives row id churn and additions land newest first", () => {
  const base = [{ id: "hist_1", title: "Coffee", ts: 100, turns: [{ q: "Does coffee help?" }] }];
  const local = [
    { id: "local_new", title: "Tea", ts: 300, turns: [{ q: "Does tea help?" }] },
    { id: "hist_1", title: "Coffee", ts: 100, turns: [{ q: "Does coffee help?" }] },
  ];
  const server = [
    { id: "hist_9", title: "Coffee", ts: 100, turns: [{ q: "Does coffee help?" }] },
    { id: "hist_8", title: "Milk", ts: 200, turns: [{ q: "Does milk help?" }] },
  ];
  const merged = syncLib.mergeLibraryLists("history", base, local, server);
  assert.deepEqual(merged.map((h) => h.title), ["Tea", "Coffee", "Milk"]);
});

await test("flowcharts merge by id, local edit wins, most recent first", () => {
  const base = [{ id: "c1", title: "One", updatedAt: 100 }];
  const local = [{ id: "c1", title: "One edited here", updatedAt: 400 }, { id: "c2", title: "Two", updatedAt: 300 }];
  const server = [{ id: "c1", title: "One", updatedAt: 100 }, { id: "c3", title: "Three", updatedAt: 200 }];
  const merged = syncLib.mergeLibraryLists("flowcharts", base, local, server);
  assert.deepEqual(merged.map((c) => c.id), ["c1", "c2", "c3"]);
  assert.equal(merged[0].title, "One edited here");
});

await test("merge never mutates its inputs and tolerates missing lists", () => {
  const base = [{ title: "A", doi: "10.1/a" }];
  const local = [{ title: "A", doi: "10.1/a" }, { title: "B", doi: "10.1/b" }];
  const server = [{ title: "A", doi: "10.1/a" }];
  const snapshot = JSON.stringify([base, local, server]);
  syncLib.mergeLibraryLists("saved", base, local, server);
  assert.equal(JSON.stringify([base, local, server]), snapshot);
  assert.deepEqual(syncLib.mergeLibraryLists("saved", null, null, null), []);
  assert.deepEqual(syncLib.mergeLibraryLists("saved", undefined, [{ title: "B", doi: "10.1/b" }], undefined).map((p) => p.title), ["B"]);
});

// ── Client source shape pins ──────────────────────────────────────────

await test("item 1: handleAuthed tells a failed pull apart from an empty account per store", () => {
  for (const v of ["savedRes", "histRes", "colRes", "chartsRes", "inboxRes"]) {
    assert.ok(appSrc.includes(`${v} && Array.isArray(${v}.items)`), `${v} failure is not told apart from empty`);
  }
  assert.ok(!appSrc.includes("serverSaved.length > 0 || serverHist.length > 0"), "the old OR gate is still there");
  assert.ok(appSrc.includes("could not load from your account"), "a failed pull is not said in plain words");
  assert.ok(appSrc.includes("Syncing is paused"), "the paused sync state is not said in plain words");
});

await test("item 1: per store sync gates replace the one shared gate for library pushes", () => {
  assert.ok(appSrc.includes("storeSyncReady"), "no per store gate state");
  assert.ok(appSrc.includes("storeSyncReady.saved"), "saved push is not gated on its own pull");
  assert.ok(appSrc.includes("storeSyncReady.history"), "history push is not gated on its own pull");
  assert.ok(appSrc.includes("storeSyncReady.flowcharts"), "flowcharts push is not gated on its own pull");
});

await test("item 1: the guest import prompt is per store and skip clears only covered stores", () => {
  assert.ok(appSrc.includes("promptStores"), "prompt does not track which stores it covers");
  assert.ok(appSrc.includes('promptStores.includes("saved")'), "saved prompt decision is not per store");
  assert.ok(appSrc.includes('promptStores.includes("history")'), "history prompt decision is not per store");
  assert.ok(appSrc.includes("stores: promptStores"), "the prompt handlers do not receive the covered stores");
  assert.ok(appSrc.includes('importPrompt.stores.includes("saved")'), "skip does not clear only the covered saved store");
  assert.ok(appSrc.includes('importPrompt.stores.includes("history")'), "skip does not clear only the covered history store");
  assert.ok(!appSrc.includes("Attach it to your new account"), "prompt copy still claims the account is new");
});

await test("item 1: guest collections merge only when saved papers will be kept", () => {
  assert.ok(appSrc.includes("Guest collections merge into the account the way saved papers"), "merge block comment gone");
  assert.ok(
    appSrc.includes("serverCols.length === 0 && collections.length > 0 && savedOk && serverSaved.length === 0"),
    "guest collections can still merge when the saved pull failed or the account already holds papers",
  );
});

await test("item 2: sign out clears the account library and its browser keys", () => {
  const start = appSrc.indexOf("async function signOut()");
  assert.ok(start >= 0, "signOut not found");
  const signOut = appSrc.slice(start, appSrc.indexOf("function onAccountDeleted()", start));
  for (const call of ["setSaved([])", "setHistory([])", "setFlowcharts([])", "setCollections([])"]) {
    assert.ok(signOut.includes(call), `signOut does not call ${call}`);
  }
  for (const key of ["cb_saved", "cb_history", "cb_flowcharts", "cb_collections"]) {
    assert.ok(signOut.includes(key), `signOut does not clear ${key}`);
  }
  assert.ok(signOut.includes("resetLibrarySync()"), "signOut does not reset sync gates and revisions");
  assert.ok(signOut.includes('setView("search")'), "signOut no longer lands on search");
});

await test("item 2: persistence effects remove the key when a store empties instead of resurrecting it", () => {
  assert.ok(appSrc.includes('localStorage.removeItem("cb_flowcharts")'), "flowcharts key is never removed");
  assert.ok(appSrc.includes('localStorage.removeItem("cb_collections")'), "collections key is never removed");
  assert.ok(appSrc.includes("saved.length > 0"), "saved persistence does not check for an empty list");
  assert.ok(appSrc.includes("history.length > 0"), "history persistence does not check for an empty list");
});

await test("item 3: client keeps a base revision and snapshot per store and sends baseRevision", () => {
  assert.ok(appSrc.includes("libraryBaseRef"), "no base snapshot ref");
  assert.ok(appSrc.includes("baseRevision"), "replace all does not send baseRevision");
  assert.ok(appSrc.includes("savedRes.revision"), "saved pull revision is not kept");
  assert.ok(appSrc.includes("histRes.revision"), "history pull revision is not kept");
  assert.ok(appSrc.includes("chartsRes.revision"), "flowcharts pull revision is not kept");
  assert.ok(appSrc.includes("mergeLibraryLists"), "the conflict path does not three way merge");
  assert.ok(appSrc.includes("from \"./librarySync.js\""), "merge helper is not imported");
});

await test("item 3: a second conflict keeps local data and says so in plain words", () => {
  assert.ok(appSrc.includes("changed on another device again"), "second conflict has no plain toast");
  assert.ok(appSrc.includes("Your copy here is kept"), "second conflict toast does not say local data is kept");
});

await test("item 6: the saved sync toast no longer promises skipped papers stay safe here", () => {
  assert.ok(!appSrc.includes("still in this browser"), "the old toast promise is still there");
  assert.ok(appSrc.includes("not saved to your account"), "skipped papers are not named plainly");
});

await test("conflict message matches word for word on server and client", () => {
  assert.ok(syncLib, "src/librarySync.js missing");
  assert.ok(dataSrc.includes(syncLib.SYNC_CONFLICT_MESSAGE), "server conflict message differs from the client one");
  assert.ok(!/[-–—]/.test(syncLib.SYNC_CONFLICT_MESSAGE), "conflict message carries a dash");
});

// ── Server: the real handler against in memory SQLite ─────────────────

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

  sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, email_lower TEXT, username TEXT, name TEXT, affiliation TEXT, show_affiliation INTEGER, discoverable INTEGER, plan TEXT, created_at INTEGER)");
  sqlite.exec("CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT, created_at INTEGER, expires_at INTEGER)");
  sqlite.exec("CREATE TABLE user_saved_sources (id TEXT NOT NULL PRIMARY KEY, user_id TEXT NOT NULL, collection_id TEXT, source_json TEXT NOT NULL, rating INTEGER, created_at INTEGER NOT NULL)");
  sqlite.exec("CREATE TABLE user_collections (id TEXT NOT NULL PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, created_at INTEGER NOT NULL)");
  sqlite.exec("CREATE TABLE user_history (id TEXT NOT NULL PRIMARY KEY, user_id TEXT NOT NULL, title TEXT, turns_json TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)");
  const hash = (s) => createHash("sha256").update(s).digest("hex");
  const now = Date.now();
  const tokens = {};
  for (const id of ["usr_a", "usr_b", "usr_c"]) {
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
  const paper = (n, extra = {}) => ({ title: `Paper ${n}`, doi: `10.1/p${n}`, year: 2020, authors: "Jane Doe", ...extra });

  await test("server: GET saved, history, and flowcharts return revision 0 for a fresh account", async () => {
    for (const resource of ["saved", "history", "flowcharts"]) {
      const load = await call("usr_a", "GET", `?resource=${resource}`);
      assert.equal(load.status, 200, `${resource} GET failed: ${JSON.stringify(load.json)}`);
      assert.deepEqual(load.json.items, []);
      assert.equal(load.json.revision, 0, `${resource} GET carries no revision`);
    }
  });

  await test("server: saved replace all returns the new revision and GET agrees", async () => {
    const save = await call("usr_a", "POST", "", { resource: "saved", action: "replace-all", items: [paper(1)], baseRevision: 0 });
    assert.equal(save.status, 200, JSON.stringify(save.json));
    assert.equal(save.json.revision, 1);
    const load = await call("usr_a", "GET", "?resource=saved");
    assert.equal(load.json.revision, 1);
    assert.equal(load.json.items.length, 1);
  });

  await test("server: a stale saved baseRevision is refused with 409 and deletes nothing", async () => {
    const stale = await call("usr_a", "POST", "", { resource: "saved", action: "replace-all", items: [], baseRevision: 0 });
    assert.equal(stale.status, 409, JSON.stringify(stale.json));
    assert.equal(stale.json.code, "sync_conflict");
    assert.equal(stale.json.revision, 1);
    const load = await call("usr_a", "GET", "?resource=saved");
    assert.equal(load.json.items.length, 1, "the refused write deleted account papers");
    assert.equal(load.json.items[0].title, "Paper 1");
  });

  await test("server: saved replace all with the current baseRevision succeeds and increments", async () => {
    const save = await call("usr_a", "POST", "", { resource: "saved", action: "replace-all", items: [paper(1), paper(2)], baseRevision: 1 });
    assert.equal(save.status, 200, JSON.stringify(save.json));
    assert.equal(save.json.revision, 2);
  });

  await test("server: an old client with no baseRevision still writes and increments", async () => {
    const save = await call("usr_a", "POST", "", { resource: "saved", action: "replace-all", items: [paper(1), paper(2), paper(3)] });
    assert.equal(save.status, 200, JSON.stringify(save.json));
    assert.equal(save.json.revision, 3);
    const load = await call("usr_a", "GET", "?resource=saved");
    assert.equal(load.json.revision, 3);
    assert.equal(load.json.items.length, 3);
  });

  await test("server: history revision conflict refuses and preserves account history", async () => {
    const item = { title: "Coffee", ts: now, turns: [{ q: "Does coffee help?" }], allSources: [] };
    const save = await call("usr_a", "POST", "", { resource: "history", action: "replace-all", items: [item], baseRevision: 0 });
    assert.equal(save.status, 200, JSON.stringify(save.json));
    assert.equal(save.json.revision, 1);
    const stale = await call("usr_a", "POST", "", { resource: "history", action: "replace-all", items: [], baseRevision: 0 });
    assert.equal(stale.status, 409, JSON.stringify(stale.json));
    assert.equal(stale.json.code, "sync_conflict");
    assert.equal(stale.json.revision, 1);
    const load = await call("usr_a", "GET", "?resource=history");
    assert.equal(load.json.items.length, 1, "the refused write deleted account history");
    const again = await call("usr_a", "POST", "", { resource: "history", action: "replace-all", items: [item], baseRevision: 1 });
    assert.equal(again.json.revision, 2);
  });

  await test("server: flowcharts revision conflict refuses and preserves account diagrams", async () => {
    const chart = { id: "c1", title: "Map", nodes: [], edges: [], sources: [], direction: "down", updatedAt: now };
    const save = await call("usr_a", "POST", "", { resource: "flowcharts", action: "replace-all", items: [chart], baseRevision: 0 });
    assert.equal(save.status, 200, JSON.stringify(save.json));
    assert.equal(save.json.revision, 1);
    const stale = await call("usr_a", "POST", "", { resource: "flowcharts", action: "replace-all", items: [], baseRevision: 0 });
    assert.equal(stale.status, 409, JSON.stringify(stale.json));
    assert.equal(stale.json.code, "sync_conflict");
    assert.equal(stale.json.revision, 1);
    const load = await call("usr_a", "GET", "?resource=flowcharts");
    assert.equal(load.json.items.length, 1, "the refused write deleted account diagrams");
    const again = await call("usr_a", "POST", "", { resource: "flowcharts", action: "replace-all", items: [chart], baseRevision: 1 });
    assert.equal(again.json.revision, 2);
  });

  await test("server: revisions are per user and per resource", async () => {
    const load = await call("usr_b", "GET", "?resource=saved");
    assert.equal(load.json.revision, 0, "another account inherited a revision");
    const save = await call("usr_b", "POST", "", { resource: "saved", action: "replace-all", items: [paper(9)], baseRevision: 0 });
    assert.equal(save.json.revision, 1);
    const hist = await call("usr_b", "GET", "?resource=history");
    assert.equal(hist.json.revision, 0, "saved revision leaked into history");
  });

  await test("item 6 server: the saved cap keeps the newest papers, not the oldest", async () => {
    const items = Array.from({ length: 2005 }, (_, i) => paper(i));
    const save = await call("usr_c", "POST", "", { resource: "saved", action: "replace-all", items, baseRevision: 0 });
    assert.equal(save.status, 200, JSON.stringify(save.json).slice(0, 200));
    assert.equal(save.json.count, 2000);
    assert.equal(save.json.skipped, 5);
    const titles = new Set(sqlite.prepare("SELECT source_json FROM user_saved_sources WHERE user_id = ?").all("usr_c")
      .map((r) => JSON.parse(r.source_json).title));
    assert.ok(titles.has("Paper 2004"), "the newest paper was dropped by the cap");
    assert.ok(!titles.has("Paper 0"), "the oldest paper was kept over the newest");
  });

  await test("item 6 server: an oversized abstract trims down instead of dropping the paper", async () => {
    const big = paper(1, { abstract: "a".repeat(21000) });
    const save = await call("usr_b", "POST", "", { resource: "saved", action: "replace-all", items: [big, paper(2)], baseRevision: 1 });
    assert.equal(save.status, 200, JSON.stringify(save.json));
    assert.equal(save.json.count, 2, "the oversized paper was dropped whole");
    assert.equal(save.json.skipped, 0);
    const load = await call("usr_b", "GET", "?resource=saved");
    const trimmed = load.json.items.find((p) => p.title === "Paper 1");
    assert.ok(trimmed, "trimmed paper missing from the account");
    assert.ok(trimmed.abstract.length > 0 && trimmed.abstract.length < 21000, "abstract was not trimmed to fit");
  });

  await test("item 6 server: an oversized tldr trims and a record that still cannot fit is counted skipped", async () => {
    const bigTldr = paper(3, { tldr: "b".repeat(21000) });
    const hopeless = { title: "x".repeat(21000), doi: "10.1/hopeless" };
    const save = await call("usr_b", "POST", "", { resource: "saved", action: "replace-all", items: [bigTldr, hopeless], baseRevision: 2 });
    assert.equal(save.status, 200, JSON.stringify(save.json));
    assert.equal(save.json.count, 1);
    assert.equal(save.json.skipped, 1, "skipped count is not honest");
    const load = await call("usr_b", "GET", "?resource=saved");
    assert.equal(load.json.items.length, 1);
    assert.ok(load.json.items[0].tldr.length < 21000);
  });

  await test("item 6 server: savedId is stripped from the stored blob", async () => {
    const save = await call("usr_b", "POST", "", {
      resource: "saved", action: "replace-all", baseRevision: 3,
      items: [paper(4, { savedId: "src_stale" })],
    });
    assert.equal(save.status, 200, JSON.stringify(save.json));
    const row = sqlite.prepare("SELECT id, source_json FROM user_saved_sources WHERE user_id = ?").get("usr_b");
    assert.ok(row, "paper not stored");
    assert.ok(!("savedId" in JSON.parse(row.source_json)), "stale savedId rode into source_json");
    const load = await call("usr_b", "GET", "?resource=saved");
    assert.equal(load.json.items[0].savedId, row.id, "GET does not report the real row id");
  });

  await test("item 6 server: the history cap keeps the newest investigations", async () => {
    const items = Array.from({ length: 505 }, (_, i) => ({
      title: `Investigation ${i}`, ts: now - i * 1000, turns: [{ q: `Question ${i}?` }], allSources: [],
    }));
    const save = await call("usr_c", "POST", "", { resource: "history", action: "replace-all", items, baseRevision: 0 });
    assert.equal(save.status, 200, JSON.stringify(save.json).slice(0, 200));
    assert.equal(save.json.count, 500);
    assert.equal(save.json.skipped, 5);
    const titles = new Set(sqlite.prepare("SELECT title FROM user_history WHERE user_id = ?").all("usr_c").map((r) => r.title));
    assert.ok(titles.has("Investigation 0"), "the newest investigation was dropped");
    assert.ok(!titles.has("Investigation 504"), "the oldest investigation was kept over the newest");
  });

  await test("item 6 server: the flowcharts cap keeps the newest diagrams", async () => {
    /* The plan meter binds to the write now, so the count cap test
       runs on an account with plan room. Quota itself is pinned in
       tests/diagram-highs-dec22.mjs. */
    sqlite.prepare("UPDATE users SET plan = 'pro' WHERE id = ?").run("usr_c");
    const items = Array.from({ length: 205 }, (_, i) => ({
      id: `chart_${i}`, title: `Chart ${i}`, nodes: [], edges: [], sources: [], direction: "down", updatedAt: now - i * 1000,
    }));
    const save = await call("usr_c", "POST", "", { resource: "flowcharts", action: "replace-all", items, baseRevision: 0 });
    assert.equal(save.status, 200, JSON.stringify(save.json).slice(0, 200));
    assert.equal(save.json.count, 200);
    assert.equal(save.json.skipped, 5);
    const ids = new Set(sqlite.prepare("SELECT id FROM user_flowcharts WHERE user_id = ?").all("usr_c").map((r) => r.id));
    assert.ok(ids.has("chart_0"), "the newest diagram was dropped");
    assert.ok(!ids.has("chart_204"), "the oldest diagram was kept over the newest");
  });
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Afternoon wave Dec 17 2026, Lane E: morning residuals.
 *
 * 1. A failed profile pull must not push local profile fields over
 *    the account copy: the profile push gate stays shut and the
 *    reader hears about it once with the other failed stores.
 * 2. Collections create, rename, delete and the set rating endpoint
 *    move the saved revision, so a stale replace all push conflicts
 *    instead of overwriting those changes.
 * 3. Settings workspace import and Clear everything respect the
 *    vault locked and sync paused guards, same plain copy as the
 *    library guards.
 * 4. Excel export carries abstracts.
 *
 * The server block drives the real onRequest handler from
 * functions/api/data.js against in memory SQLite with a fake D1
 * wrapper, the same harness as tests/morning-sync-dec17.mjs. The
 * Excel block drives the real workbook builder. JSX behaviour is
 * pinned by source shape plus the extracted guard helper.
 *
 * Run with: node tests/afternoon-residuals-dec17.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSrc = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");
const settingsSrc = await readFile(join(root, "src/settings.jsx"), "utf8");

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

function sliceBetween(src, startNeedle, endNeedle) {
  const start = src.indexOf(startNeedle);
  assert.notEqual(start, -1, `missing start: ${startNeedle}`);
  const end = src.indexOf(endNeedle, start);
  assert.notEqual(end, -1, `missing end after ${startNeedle}: ${endNeedle}`);
  return src.slice(start, end);
}

// ── Item 1: failed profile pull keeps the push gate shut ─────────────

await test("item 1: handleAuthed tells a failed profile pull apart from a loaded profile", () => {
  assert.ok(
    appSrc.includes("const profileOk = !!(profileRes && profileRes.user);"),
    "profile pull success is not named",
  );
  assert.ok(
    appSrc.includes('if (!profileOk) failedStores.push("profile");'),
    "a failed profile pull does not join the plain failed stores toast",
  );
});

await test("item 1: no path opens the profile push gate unconditionally", () => {
  assert.ok(!appSrc.includes("setSyncReady(true)"), "a setSyncReady(true) still opens the profile gate without a pull");
  assert.ok(
    appSrc.includes("profileSyncOkRef.current = profileOk;"),
    "the profile pull result is not kept for the import prompt and vault paths",
  );
  assert.ok(
    appSrc.includes("setSyncReady(profileSyncOkRef.current);"),
    "a later path does not reopen the gate from the kept pull result",
  );
});

await test("item 1: resetLibrarySync shuts the profile gate and clears the kept pull result", () => {
  const body = sliceBetween(appSrc, "const resetLibrarySync = () => {", "const mapServerSaved");
  assert.ok(body.includes("setSyncReady(false);"), "reset does not shut the profile gate");
  assert.ok(body.includes("profileSyncOkRef.current = false;"), "reset does not clear the kept profile pull result");
});

await test("item 1: the debounced profile push stays gated on syncReady", () => {
  const body = sliceBetween(appSrc, "const profileSyncTimer = useRef(null);", "Collections CRUD");
  assert.ok(body.includes("if (!user || !syncReady) return;"), "profile push is not gated");
  assert.ok(body.indexOf("if (!user || !syncReady) return;") < body.indexOf('apiDataAction("update-profile"'), "gate is after the push");
});

await test("item 1: the failed stores toast stays plain and dash free with profile in it", () => {
  const at = appSrc.indexOf("could not load from your account");
  assert.notEqual(at, -1, "failed pull toast missing");
  const line = appSrc.slice(appSrc.lastIndexOf("toast(", at), appSrc.indexOf("\n", at));
  assert.ok(line.includes("Syncing is paused"), "toast does not say syncing is paused");
  assert.ok(line.includes("nothing here overwrites your account copy"), "toast does not say why");
  assert.ok(!line.includes("of your library"), "toast still calls the profile part of the library");
});

// ── Item 3: Settings guards reuse the library guard ──────────────────

await test("item 3: vaultCtl hands Settings the same library guard", () => {
  const body = sliceBetween(appSrc, "const vaultCtl = {", "const visibleHistory");
  assert.ok(body.includes("refuseChange: () => refuseSavedChange(),"), "vaultCtl does not expose the library guard");
});

await test("item 3: workspace import refuses before reading or applying the file", () => {
  const body = sliceBetween(settingsSrc, 'label="Import workspace"', 'label="Reset all settings"');
  const guard = body.indexOf("vaultCtl.refuseChange()");
  assert.notEqual(guard, -1, "import handler never asks the guard");
  assert.ok(guard < body.indexOf("new FileReader()"), "guard is after the file read starts");
  const apply = body.indexOf("applyWorkspaceStorageSections(plan, novaState, localStorage)");
  assert.notEqual(apply, -1, "apply call missing");
  const secondGuard = body.indexOf("vaultCtl.refuseChange()", guard + 1);
  assert.ok(secondGuard !== -1 && secondGuard < apply, "no second guard before the workspace is replaced");
  assert.ok(secondGuard < body.indexOf("window.confirm("), "guard is after the replace confirm");
});

await test("item 3: Clear everything refuses before clearing and keeps the dialog open", () => {
  const at = settingsSrc.indexOf(">Clear everything</UIButton>");
  assert.notEqual(at, -1, "Clear everything button missing");
  const handler = settingsSrc.slice(settingsSrc.lastIndexOf("onClick=", at), at);
  const guard = handler.indexOf("vaultCtl.refuseChange()");
  assert.notEqual(guard, -1, "Clear everything never asks the guard");
  assert.ok(guard < handler.indexOf("setSaved([])"), "guard is after the library is cleared");
  assert.ok(guard < handler.indexOf("clearWorkspaceBenchState"), "guard is after local records are cleared");
  assert.ok(guard < handler.indexOf("setClearOpen(false)"), "refusal still closes the dialog");
});

await test("item 3: the shared guard copy is the library copy, plain and dash free", () => {
  const m = appSrc.match(/const refuseSavedChange = \(\) => \{[\s\S]*?\n  \};/);
  assert.ok(m, "refuseSavedChange helper exists");
  const run = (localOnly, mode, transition) => {
    const toasts = [];
    const fn = new Function(
      "vaultLocalOnlyRef", "vaultModeRef", "vaultTransitionRef", "toast",
      `${m[0]}\nreturn refuseSavedChange;`,
    )({ current: localOnly }, { current: mode }, { current: transition }, (msg, opts) => toasts.push({ msg, opts }));
    return { refused: fn(), toasts };
  };
  const locked = run(false, "locked", false);
  assert.equal(locked.refused, true);
  assert.equal(locked.toasts[0].msg, "Private Vault is locked on this device. Confirm your recovery phrase in Settings to resume syncing.");
  const paused = run(true, "off", false);
  assert.equal(paused.refused, true);
  assert.equal(paused.toasts[0].msg, "Readable syncing is paused. Resume it in Settings to change your library.");
  assert.equal(run(false, "off", false).refused, false);
  assert.equal(run(false, "unlocked", false).refused, false);
  assert.equal(run(false, "off", true).refused, true);
});

// ── Item 4: Excel carries abstracts ──────────────────────────────────

{
  const { buildPapersWorkbook } = await import(join(root, "src/exportExcel.js"));
  const SUMMARY = "Sleep helps memory stick. People who slept remembered more.";

  await test("item 4: the sheet has an Abstract column carrying the summary", async () => {
    const { workbook } = await buildPapersWorkbook(
      [{ title: "Sleep and memory", authors: "Jane Doe", year: 2021, abstract: SUMMARY }],
      {},
    );
    const ws = workbook.getWorksheet("Top papers");
    assert.equal(ws.getRow(5).getCell(10).value, "Abstract");
    assert.equal(ws.getRow(6).getCell(10).value, SUMMARY);
    assert.equal(ws.getRow(6).getCell(10).alignment.wrapText, true, "abstract cell does not wrap");
  });

  await test("item 4: a messy abstract leaves as one clean line and a missing one stays empty", async () => {
    const { workbook } = await buildPapersWorkbook(
      [
        { title: "Messy", abstract: "  First line.\n\nSecond   line.  " },
        { title: "Bare" },
        { title: "Crafted", abstract: { text: "not a string" } },
      ],
      {},
    );
    const ws = workbook.getWorksheet("Top papers");
    assert.equal(ws.getRow(6).getCell(10).value, "First line. Second line.");
    assert.ok(!ws.getRow(7).getCell(10).value, "missing abstract invented text");
    assert.ok(!ws.getRow(8).getCell(10).value, "object abstract printed as text");
  });

  await test("item 4: title merge and autofilter cover the abstract column, link keeps its place", async () => {
    const { workbook } = await buildPapersWorkbook(
      [{ title: "T", url: "https://example.com/paper", abstract: SUMMARY }],
      {},
    );
    const ws = workbook.getWorksheet("Top papers");
    assert.equal(ws.autoFilter, "A5:J5");
    const merges = ws.model.merges || [];
    assert.ok(merges.includes("A2:J2"), `title merge does not cover J: ${merges}`);
    assert.ok(merges.includes("A3:J3"), `subtitle merge does not cover J: ${merges}`);
    assert.equal(ws.getRow(6).getCell(9).value.hyperlink, "https://example.com/paper");
  });
}

// ── Item 2: server, the real handler against in memory SQLite ────────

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
  const hash = (s) => createHash("sha256").update(s).digest("hex");
  const now = Date.now();
  sqlite.prepare("INSERT INTO users (id, email, email_lower, username, name, show_affiliation) VALUES (?, ?, ?, ?, ?, 1)")
    .run("usr_a", "usr_a@example.com", "usr_a@example.com", "usr_a", "usr_a");
  sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(hash("token-usr_a"), "usr_a", now, now + 3600000);
  const call = async (method, path, body) => {
    const headers = { Cookie: "cb_sess=token-usr_a" };
    if (method === "POST") { headers["Content-Type"] = "application/json"; headers.Origin = "https://askcerebrum.org"; }
    const req = new Request("https://askcerebrum.org/api/data" + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined,
    });
    const res = await onRequest({ request: req, env, waitUntil: () => {} });
    return { status: res.status, json: await res.json() };
  };
  const savedRevision = async () => (await call("GET", "?resource=saved")).json.revision;
  const paper = (n, extra = {}) => ({ title: `Paper ${n}`, doi: `10.1/p${n}`, year: 2020, authors: "Jane Doe", ...extra });

  await test("item 2 server: creating a collection moves the saved revision and a stale push conflicts", async () => {
    const save = await call("POST", "", { resource: "saved", action: "replace-all", items: [paper(1)], baseRevision: 0 });
    assert.equal(save.json.revision, 1);
    const created = await call("POST", "", { resource: "collections", action: "create", name: "Sleep" });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    assert.equal(created.json.revision, 2, "create does not report the moved saved revision");
    assert.equal(await savedRevision(), 2, "create did not move the saved revision");
    const stale = await call("POST", "", { resource: "saved", action: "replace-all", items: [], baseRevision: 1 });
    assert.equal(stale.status, 409, JSON.stringify(stale.json));
    const cols = await call("GET", "?resource=collections");
    assert.deepEqual(cols.json.items.map((c) => c.name), ["Sleep"], "the stale push lost the new collection");
    const load = await call("GET", "?resource=saved");
    assert.equal(load.json.items.length, 1, "the stale push deleted account papers");
  });

  await test("item 2 server: renaming a collection moves the saved revision and a stale push conflicts", async () => {
    const cols = await call("GET", "?resource=collections");
    const id = cols.json.items[0].id;
    const renamed = await call("POST", "", { resource: "collections", action: "rename", id, name: "Sleep and memory" });
    assert.equal(renamed.status, 200, JSON.stringify(renamed.json));
    assert.equal(renamed.json.revision, 3, "rename does not report the moved saved revision");
    assert.equal(await savedRevision(), 3, "rename did not move the saved revision");
    const stale = await call("POST", "", { resource: "saved", action: "replace-all", items: [], baseRevision: 2 });
    assert.equal(stale.status, 409, JSON.stringify(stale.json));
    const after = await call("GET", "?resource=collections");
    assert.deepEqual(after.json.items.map((c) => c.name), ["Sleep and memory"]);
  });

  await test("item 2 server: set rating moves the saved revision and a stale push cannot overwrite the rating", async () => {
    const load = await call("GET", "?resource=saved");
    const savedId = load.json.items[0].savedId;
    assert.ok(savedId, "saved row id missing");
    const rated = await call("POST", "", { resource: "saved", action: "set-rating", id: savedId, rating: 5 });
    assert.equal(rated.status, 200, JSON.stringify(rated.json));
    assert.equal(rated.json.revision, 4, "set rating does not report the moved saved revision");
    assert.equal(await savedRevision(), 4, "set rating did not move the saved revision");
    const stale = await call("POST", "", { resource: "saved", action: "replace-all", items: [paper(1, { rating: null })], baseRevision: 3 });
    assert.equal(stale.status, 409, JSON.stringify(stale.json));
    const after = await call("GET", "?resource=saved");
    assert.equal(after.json.items[0].rating, 5, "the stale push overwrote the rating");
  });

  await test("item 2 server: deleting a collection moves the saved revision and a stale push conflicts", async () => {
    const cols = await call("GET", "?resource=collections");
    const id = cols.json.items[0].id;
    const deleted = await call("POST", "", { resource: "collections", action: "delete", id });
    assert.equal(deleted.status, 200, JSON.stringify(deleted.json));
    assert.equal(deleted.json.revision, 5, "delete does not report the moved saved revision");
    assert.equal(await savedRevision(), 5, "delete did not move the saved revision");
    const stale = await call("POST", "", { resource: "saved", action: "replace-all", items: [], baseRevision: 4 });
    assert.equal(stale.status, 409, JSON.stringify(stale.json));
    const after = await call("GET", "?resource=collections");
    assert.deepEqual(after.json.items, []);
  });

  await test("item 2 server: refused collection and rating writes do not move the saved revision", async () => {
    const before = await savedRevision();
    const emptyCreate = await call("POST", "", { resource: "collections", action: "create", name: "   " });
    assert.equal(emptyCreate.status, 400);
    const emptyRename = await call("POST", "", { resource: "collections", action: "rename", id: "col_missing", name: "  " });
    assert.equal(emptyRename.status, 400);
    const badRating = await call("POST", "", { resource: "saved", action: "set-rating", id: "src_missing", rating: 9 });
    assert.equal(badRating.status, 400);
    const missingPaper = await call("POST", "", { resource: "saved", action: "set-rating", id: "src_missing", rating: 4 });
    assert.equal(missingPaper.status, 404);
    const missingRename = await call("POST", "", { resource: "collections", action: "rename", id: "col_missing", name: "Ghost" });
    assert.equal(missingRename.status, 200, JSON.stringify(missingRename.json));
    const missingDelete = await call("POST", "", { resource: "collections", action: "delete", id: "col_missing" });
    assert.equal(missingDelete.status, 200, JSON.stringify(missingDelete.json));
    assert.equal(await savedRevision(), before, "a refused or empty write moved the saved revision");
  });

  await test("item 2 server: a push on the moved revision still lands and increments", async () => {
    const save = await call("POST", "", { resource: "saved", action: "replace-all", items: [paper(1, { rating: 5 }), paper(2)], baseRevision: 5 });
    assert.equal(save.status, 200, JSON.stringify(save.json));
    assert.equal(save.json.revision, 6);
  });
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

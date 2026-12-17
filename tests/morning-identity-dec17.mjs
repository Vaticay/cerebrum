/**
 * Morning wave Dec 17 2026, lane B. Items 4 and 5 from the Dec 16
 * evening Library hunt.
 *
 * Item 4: title only identity collapsed different papers in the
 * Library, so removing one removed both, and a DOI held only inside
 * a doi.org url keyed apart from the same paper with a doi field.
 * savedKey is the Library record identity now: mined DOI first, else
 * title plus year plus first author family name, else url, else the
 * empty string so index fallbacks engage. sourceKey keeps the answer
 * side dedupe shape, with the DOI mined from a doi.org url and no
 * bare url key for a blank record.
 *
 * Item 5: GET saved let a stale savedId inside the stored blob
 * override the real row fields, and rating posted set rating with
 * that stale id. Row fields win in the GET now, and rating writes
 * local state only so the debounced replace all carries it.
 *
 * Real textUtils module, real data handler on an in memory sqlite
 * database with a fake D1 wrapper, and source shape pins for the JSX
 * call sites. Run with: node tests/morning-identity-dec17.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = await import(join(root, "src/textUtils.js"));
const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  FAIL ${name}\n       ${e.message}`);
  }
}
const slice = (src, from, to) => {
  const a = src.indexOf(from);
  assert.ok(a >= 0, `slice start not found: ${from}`);
  const b = src.indexOf(to, a);
  assert.ok(b > a, `slice end not found: ${to}`);
  return src.slice(a, b);
};

console.log("morning-identity-dec17:");

await test("savedKey is exported from textUtils", () => {
  assert.equal(typeof text.savedKey, "function");
});

await test("two Editorial papers, Doe 2020 and Smith 2024, key differently", () => {
  const doe = { title: "Editorial", authors: "Jane Doe", year: 2020 };
  const smith = { title: "Editorial", authors: "John Smith", year: 2024 };
  assert.notEqual(text.savedKey(doe), text.savedKey(smith));
  const kept = [doe, smith].filter((x) => text.savedKey(x) !== text.savedKey(doe));
  assert.deepEqual(kept, [smith], "removing the first by savedKey leaves the second");
});

await test("same title and year with a different first author keys differently", () => {
  const doe = { title: "Editorial", authors: "Doe J", year: 2020 };
  const smith = { title: "Editorial", authors: "Smith J", year: 2020 };
  assert.notEqual(text.savedKey(doe), text.savedKey(smith));
});

await test("first author family name reads the same across stored author shapes", () => {
  const base = { title: "Editorial", year: 2020 };
  const keys = [
    text.savedKey({ ...base, authors: "Jane Doe" }),
    text.savedKey({ ...base, authors: "Doe J et al." }),
    text.savedKey({ ...base, authors: "Doe, Jane" }),
    text.savedKey({ ...base, authorsFull: "Jane Doe, John Smith", authors: "Doe J et al." }),
  ];
  assert.ok(keys.every((k) => k && k === keys[0]), keys.join(" | "));
});

await test("a DOI held only in a doi.org url dedupes with the doi field form", () => {
  const inUrl = { title: "Same paper", url: "https://doi.org/10.1234/ABC" };
  const inField = { title: "Same paper", doi: "10.1234/abc" };
  assert.equal(text.sourceKey(inUrl), "doi:10.1234/abc");
  assert.equal(text.sourceKey(inUrl), text.sourceKey(inField));
  assert.equal(text.savedKey(inUrl), text.savedKey(inField));
  assert.equal(text.savedKey({ title: "Same paper", doi: "https://doi.org/10.1234/ABC" }), "doi:10.1234/abc");
});

await test("blank title and blank url key to empty, never a shared url key", () => {
  for (const blank of [{}, { title: "", url: "" }, { title: "  ", url: null }, null, undefined]) {
    assert.equal(text.sourceKey(blank), "", JSON.stringify(blank));
    assert.equal(text.savedKey(blank), "", JSON.stringify(blank));
  }
});

await test("sourceKey title and url shapes are otherwise unchanged", () => {
  assert.equal(text.sourceKey({ title: "Café Étude!" }), "title:cafe etude");
  assert.equal(text.sourceKey({ url: "https://Example.com/Paper" }), "url:https://example.com/paper");
  assert.equal(text.savedKey({ url: "https://Example.com/Paper" }), "url:https://example.com/paper");
});

await test("savedKey falls back to url only when there is no DOI and no title", () => {
  const a = { title: "Editorial", year: 2020, authors: "Jane Doe", url: "https://example.com/one" };
  const b = { title: "Editorial", year: 2020, authors: "Jane Doe", url: "https://example.com/two" };
  assert.equal(text.savedKey(a), text.savedKey(b), "url does not split a titled record");
  assert.notEqual(
    text.savedKey({ url: "https://example.com/one" }),
    text.savedKey({ url: "https://example.com/two" })
  );
});

// ── Item 5, endpoint half: row fields win over the stored blob ──────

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
  const hash = (s) => createHash("sha256").update(s).digest("hex");
  const now = Date.now();

  sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, email_lower TEXT, username TEXT, name TEXT, affiliation TEXT, show_affiliation INTEGER, discoverable INTEGER, plan TEXT, created_at INTEGER)");
  sqlite.exec("CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT, created_at INTEGER, expires_at INTEGER)");
  sqlite.exec("CREATE TABLE user_saved_sources (id TEXT PRIMARY KEY, user_id TEXT, collection_id TEXT, source_json TEXT, rating INTEGER, created_at INTEGER)");
  sqlite.prepare("INSERT INTO users (id, email, email_lower, username) VALUES (?, ?, ?, ?)").run("usr_lane_b", "b@example.com", "b@example.com", "laneb");
  sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(hash("token-lane-b"), "usr_lane_b", now, now + 3600000);
  const blob = {
    id: "source_orig",
    savedId: "src_stale",
    collectionId: "col_stale",
    rating: 1,
    createdAt: 999,
    title: "Editorial",
    authors: "Jane Doe",
    year: 2020,
  };
  sqlite.prepare("INSERT INTO user_saved_sources (id, user_id, collection_id, source_json, rating, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run("src_real", "usr_lane_b", "col_real", JSON.stringify(blob), 4, 123);

  await test("GET saved row fields win over a stale blob", async () => {
    const req = new Request("https://askcerebrum.org/api/data?resource=saved", {
      method: "GET",
      headers: { Origin: "https://askcerebrum.org", Cookie: "cb_sess=token-lane-b" },
    });
    const res = await onRequest({ request: req, env, waitUntil: () => {} });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.items.length, 1);
    const item = body.items[0];
    assert.equal(item.savedId, "src_real", "stale savedId must not override the row id");
    assert.equal(item.collectionId, "col_real");
    assert.equal(item.rating, 4);
    assert.equal(item.createdAt, 123);
    assert.equal(item.id, "source_orig", "the source id the record carries is kept");
    assert.equal(item.title, "Editorial");
  });
  sqlite.close();
}

// ── JSX call sites key on savedKey ──────────────────────────────────

await test("savedKey is imported into the app beside sourceKey", () => {
  assert.ok(app.includes("sourceKey, savedKey, sourceKeys"), "import line does not carry savedKey");
});

await test("CollectionsModal keys papers on savedKey with an index fallback", () => {
  const modal = slice(app, "function CollectionsModal(", "function CompareModal(");
  assert.ok(modal.includes("key={savedKey(s) || `idx-${i}`}"), "modal row key is not savedKey");
  assert.ok(!modal.includes("key={sourceKey(s)}"), "modal still keys on sourceKey");
});

await test("undo restore dedupe, rating, peek lookup, and move key on savedKey", () => {
  const undo = slice(app, "const undoLibDelete", "/* Star rating from the Library");
  assert.ok(undo.includes("savedKey(x) === savedKey(p)"), "undo dedupe is not savedKey");
  assert.ok(!undo.includes("sourceKey(x) === sourceKey(p)"), "undo dedupe still sourceKey");

  const rate = slice(app, "function rateSavedPaper", "/* Library bulk selection");
  assert.ok(rate.includes("const key = savedKey(sv)"), "rating does not key on savedKey");
  assert.ok(rate.includes("savedKey(x) === key"), "rating map is not savedKey");

  assert.ok(app.includes("saved.find((s) => savedKey(s) === peekSavedKey)"), "peek lookup is not savedKey");

  const move = slice(app, "function moveSourceToCollection", "function newSession()");
  assert.ok(move.includes("savedKey(s) === savedKey(source)"), "move does not key on savedKey");
  assert.ok(!move.includes("sourceKey"), "move still mentions sourceKey");
});

await test("rating writes local state only and keeps the vault locked refusal", () => {
  const rate = slice(app, "function rateSavedPaper", "/* Library bulk selection");
  assert.ok(!rate.includes("set-rating"), "rating still posts set rating");
  assert.ok(!rate.includes("apiDataAction"), "rating still calls the data endpoint");
  assert.ok(rate.includes("if (refuseSavedChange()) return;"), "vault locked refusal is gone");
  assert.ok(rate.includes("{ ...x, rating }"), "rating does not set local state");
  assert.ok(!app.includes("libRatingSaving"), "dead rating saving state remains");
});

await test("bulk select, export, move, and remove key on savedKey", () => {
  const prune = slice(app, "tail item 6: prune the bulk selection", "const [sessions, setSessions]");
  assert.ok(prune.includes("savedKey(s) || `idx-${i}`"), "prune keys are not savedKey");
  const bulk = slice(app, "{selectedSavedKeys.size > 0 && (", "The ledger: one row per paper");
  assert.ok(!bulk.includes("sourceKey"), "bulk bar still keys on sourceKey");
  assert.ok(bulk.includes("selectedSavedKeys.has(savedKey(s)"), "bulk actions are not savedKey");
  const header = slice(app, "label={visibleSaved.length > 0 && visibleSaved.every", "TITLE</span>");
  assert.ok(!header.includes("sourceKey"), "select all still keys on sourceKey");
  assert.ok(header.includes("savedKey(s) || `idx-${i}`"), "select all keys are not savedKey");
});

await test("row key and row remove key on savedKey, used in still reads sourceKey", () => {
  const rows = slice(app, "{visibleSaved.map((sv, i) => {", "Answers as Library records");
  assert.ok(rows.includes("const key = savedKey(sv) || `idx-${i}`;"), "row key is not savedKey");
  assert.ok(!rows.includes("sourceKey(x) !== key"), "row remove still filters on sourceKey");
  assert.ok(rows.includes("savedKey(x) !== key"), "row remove does not filter on savedKey");
  assert.ok(rows.includes("savedUsage.get(sourceKey(sv))"), "used in lookup must stay on the sourceKey map");
});

await test("peek picker and peek remove key on savedKey", () => {
  const peek = slice(app, "{peekSaved && (", "Citation import modal");
  assert.ok(!peek.includes("sourceKey"), "peek still keys on sourceKey");
  assert.ok(peek.includes("const k = savedKey(peekSaved)"), "peek picker is not savedKey");
  assert.ok(peek.includes("const k = savedKey(sv)"), "peek remove is not savedKey");
});

await test("toggleSave removes only one record, savedKey first then sourceKey", () => {
  const toggle = slice(app, "function toggleSave(s)", "function isPinned(s)");
  assert.ok(toggle.includes("const k = sourceKey(s)"), "toggleSave lost answer side sourceKey dedupe");
  assert.ok(toggle.includes("savedKey(s)"), "toggleSave does not prefer an exact savedKey match");
  assert.ok(toggle.includes("findIndex"), "toggleSave does not remove a single index");
  assert.ok(!toggle.includes("prev.filter((x) => sourceKey(x) !== k)"), "toggleSave still removes every match");
  const pins = slice(app, "function isPinned(s)", "const commands = [");
  assert.ok(pins.includes("sourceKey"), "pinned sources lost sourceKey");
  assert.ok(!pins.includes("savedKey"), "pinned sources should stay on sourceKey");
  assert.ok(app.includes("const isSaved = (s) => saved.some((x) => sourceKey(x) === sourceKey(s));"),
    "isSaved should stay on sourceKey");
});

console.log(`\nmorning-identity-dec17: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

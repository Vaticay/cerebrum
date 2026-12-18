/**
 * Evening Dec 17 lane C pins. Afternoon lane F items F6, F9 server
 * half, and F10, all in functions/api/data.js.
 *
 * F6: people search candidate pool crowding. A one letter token
 * flooded the unordered LIMIT 200 candidate cut and the exact person
 * never reached ranking.
 * F9: send message silently sliced text at 4000 and sliced the
 * attachment metadata JSON text at 4000, storing broken JSON.
 * F10: message search snippet claimed a text match when the match
 * lived in another metadata field.
 *
 * Real handler on an in memory sqlite fake D1.
 * Run with: node tests/evening-data-search-dec17.mjs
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
const tokenFor = { usr_seek: "token-seek", usr_peer: "token-peer" };
const call = async (userId, method, path, body) => {
  const headers = { Cookie: "cb_sess=" + tokenFor[userId] };
  if (method === "POST") { headers["Content-Type"] = "application/json"; headers.Origin = "https://askcerebrum.org"; }
  const req = new Request("https://askcerebrum.org/api/data" + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
  const res = await onRequest({ request: req, env, waitUntil: () => {} });
  return { status: res.status, json: await res.json().catch(() => ({})) };
};
const searchUsers = (q) => call("usr_seek", "GET", "?resource=search-users&q=" + encodeURIComponent(q));
const searchMessages = (q) => call("usr_seek", "GET", "?resource=search-messages&q=" + encodeURIComponent(q));
const send = (body) => call("usr_seek", "POST", "", { action: "send-message", thread_id: "th_dm", ...body });

sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, email_lower TEXT, username TEXT, name TEXT, affiliation TEXT, show_affiliation INTEGER, discoverable INTEGER, plan TEXT, created_at INTEGER)");
sqlite.exec("CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT, created_at INTEGER, expires_at INTEGER)");
const hash = (s) => createHash("sha256").update(s).digest("hex");
const now = Date.now();
sqlite.prepare("INSERT INTO users (id, email, email_lower, username, name, show_affiliation) VALUES ('usr_seek', 'seek@example.com', 'seek@example.com', 'seeker', 'Seeker', 1)").run();
sqlite.prepare("INSERT INTO users (id, email, email_lower, username, name, show_affiliation) VALUES ('usr_peer', 'peer@example.com', 'peer@example.com', 'peer', 'Peer', 1)").run();
for (const [uid, tok] of Object.entries(tokenFor)) {
  sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(hash(tok), uid, now, now + 3600000);
}
// Warm up: the first call self creates the social tables.
await call("usr_seek", "GET", "?resource=inbox");
const ins = (sql, ...v) => sqlite.prepare(sql).run(...v);
ins("INSERT INTO threads (id, kind, name, created_at) VALUES ('th_dm', 'dm', NULL, ?)", now);
ins("INSERT INTO thread_participants (thread_id, user_id) VALUES ('th_dm', 'usr_seek')");
ins("INSERT INTO thread_participants (thread_id, user_id) VALUES ('th_dm', 'usr_peer')");

// ══════════════════════════════════════════════════════════════════════
group("F6 people search candidate pool crowding");

/* The lane F repro shape: 260 accounts whose names contain the one
   letter token, seeded before the person being searched for, so an
   unordered LIMIT 200 cut never reaches her. */
for (let i = 0; i < 260; i++) {
  ins("INSERT INTO users (id, email, email_lower, username, name, show_affiliation, discoverable) VALUES (?, ?, ?, ?, ?, 1, 1)",
    "usr_sam" + i, "sam" + i + "@example.com", "sam" + i + "@example.com", "samperson" + i, "Sam Person " + i);
}
ins("INSERT INTO users (id, email, email_lower, username, name, show_affiliation, discoverable) VALUES ('usr_ann', 'ann@example.com', 'ann@example.com', 'asmith', 'Ann Smith', 1, 1)");

await test("first name plus surname initial finds her through the crowd", async () => {
  const res = await searchUsers("Ann S");
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.ok(res.json.items.some((u) => u.username === "asmith"),
    "Ann Smith missing from Ann S results: " + JSON.stringify(res.json.items.map((u) => u.username)));
});
await test("surname initial first also finds her", async () => {
  const res = await searchUsers("S Ann");
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.ok(res.json.items.some((u) => u.username === "asmith"),
    "Ann Smith missing from S Ann results: " + JSON.stringify(res.json.items.map((u) => u.username)));
});
await test("initial plus surname finds her", async () => {
  const res = await searchUsers("A Smith");
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.ok(res.json.items.some((u) => u.username === "asmith"),
    "Ann Smith missing from A Smith results: " + JSON.stringify(res.json.items.map((u) => u.username)));
});
await test("exact handle still finds her and ranks her first", async () => {
  const res = await searchUsers("asmith");
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.items[0] && res.json.items[0].username, "asmith");
});
await test("initials only still finds her, no longer token to carry it", async () => {
  const res = await searchUsers("A S");
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.ok(res.json.items.some((u) => u.username === "asmith"),
    "Ann Smith missing from A S results: " + JSON.stringify(res.json.items.map((u) => u.username)));
});
await test("a crowded plain name still returns matches, capped at 20", async () => {
  const res = await searchUsers("Sam Person");
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.items.length, 20);
});

// ══════════════════════════════════════════════════════════════════════
group("F9 long text refused plainly, metadata never sliced as JSON");

await test("text over 4000 is refused and nothing is stored", async () => {
  const before = sqlite.prepare("SELECT COUNT(*) AS n FROM messages").get().n;
  const res = await send({ text: "x".repeat(4500) });
  assert.notEqual(res.status, 200, "over length text was accepted: " + JSON.stringify(res.json).slice(0, 200));
  assert.ok(res.json.error, "refusal carries no plain error");
  assert.ok(!/[-‐-―]/.test(res.json.error), "refusal copy carries a dash: " + res.json.error);
  assert.ok(/4000/.test(res.json.error), "refusal does not name the limit: " + res.json.error);
  const after = sqlite.prepare("SELECT COUNT(*) AS n FROM messages").get().n;
  assert.equal(after, before, "a refused message was stored anyway");
});
await test("text at exactly 4000 still sends whole", async () => {
  const res = await send({ text: "y".repeat(4000) });
  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 200));
  assert.equal(res.json.message.text.length, 4000);
});
await test("long paper metadata stores valid JSON within the cap, fields trimmed not cut mid string", async () => {
  const res = await send({
    text: "",
    attachment_kind: "paper",
    attachment_title: "A paper",
    attachment_url: "https://doi.org/10.1000/xyz",
    attachment_meta: { journal: "Cell", year: 2024, authors: "A".repeat(5000), doi: "10.1000/xyz" },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 200));
  const row = sqlite.prepare("SELECT attachment_meta FROM messages WHERE id = ?").get(res.json.message.id);
  assert.ok(row.attachment_meta.length <= 4000, "stored meta over cap: " + row.attachment_meta.length);
  const meta = JSON.parse(row.attachment_meta);
  assert.equal(meta.journal, "Cell");
  assert.equal(meta.year, 2024);
  assert.equal(meta.doi, "10.1000/xyz");
  assert.ok(typeof meta.authors === "string" && meta.authors.length > 0 && meta.authors.length < 5000,
    "authors field was not trimmed to fit");
  assert.deepEqual(res.json.message.attachmentMeta, meta, "response meta differs from stored meta");
});
await test("a long voice transcript trims to valid JSON and stays searchable at its start", async () => {
  const res = await send({
    text: "",
    attachment_kind: "paper",
    attachment_title: "Voice note",
    attachment_meta: { transcript: "gel bands " + "z".repeat(6000), durationMs: 4000 },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 200));
  const row = sqlite.prepare("SELECT attachment_meta FROM messages WHERE id = ?").get(res.json.message.id);
  assert.ok(row.attachment_meta.length <= 4000, "stored meta over cap: " + row.attachment_meta.length);
  const meta = JSON.parse(row.attachment_meta);
  assert.ok(meta.transcript.startsWith("gel bands "), "transcript start was lost");
  assert.equal(meta.durationMs, 4000);
});

await test("nested oversize metadata still stores valid JSON within the cap", async () => {
  const res = await send({
    text: "",
    attachment_kind: "paper",
    attachment_title: "Nested paper",
    attachment_meta: { doi: "10.1000/nested", blob: { payload: "n".repeat(6000) } },
  });
  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 200));
  const row = sqlite.prepare("SELECT attachment_meta FROM messages WHERE id = ?").get(res.json.message.id);
  assert.ok(row.attachment_meta.length <= 4000, "stored meta over cap: " + row.attachment_meta.length);
  const meta = JSON.parse(row.attachment_meta);
  assert.equal(meta.doi, "10.1000/nested");
});
await test("metadata that is not a plain record is dropped, the message still sends", async () => {
  const res = await send({ text: "plain note", attachment_meta: "m".repeat(5000) });
  assert.equal(res.status, 200, JSON.stringify(res.json).slice(0, 200));
  assert.equal(res.json.message.attachmentMeta, null);
});

// ══════════════════════════════════════════════════════════════════════
group("F10 message search snippet says where the match lived");

ins("INSERT INTO messages (id, thread_id, sender_id, text, attachment_title, attachment_kind, attachment_meta, created_at) VALUES ('m_doi', 'th_dm', 'usr_peer', 'hello world unrelated', 'Some paper', 'paper', ?, 5000)",
  JSON.stringify({ journal: "Cell", doi: "10.1234/needlework" }));
ins("INSERT INTO messages (id, thread_id, sender_id, text, attachment_title, attachment_kind, attachment_meta, created_at) VALUES ('m_journal', 'th_dm', 'usr_peer', 'another plain note', 'Other paper', 'paper', ?, 6000)",
  JSON.stringify({ journal: "Journal of Quokka Studies", year: 1999 }));
ins("INSERT INTO messages (id, thread_id, sender_id, text, created_at) VALUES ('m_text', 'th_dm', 'usr_peer', 'the quokka slept well', 7000)");

await test("a DOI match in metadata is labeled attachment and shows the DOI", async () => {
  const res = await searchMessages("needlework");
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const hit = res.json.results.find((r) => r.messageId === "m_doi");
  assert.ok(hit, "DOI metadata hit missing");
  assert.equal(hit.matchedIn, "attachment", "metadata match labeled " + hit.matchedIn);
  assert.ok(hit.snippet.includes("needlework"), "snippet does not show the match: " + hit.snippet);
});
await test("a journal match in metadata is labeled attachment and shows the journal", async () => {
  const res = await searchMessages("Quokka Studies");
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const hit = res.json.results.find((r) => r.messageId === "m_journal");
  assert.ok(hit, "journal metadata hit missing");
  assert.equal(hit.matchedIn, "attachment", "metadata match labeled " + hit.matchedIn);
  assert.ok(hit.snippet.includes("Quokka Studies"), "snippet does not show the match: " + hit.snippet);
});
await test("a transcript match still labels transcript", async () => {
  const res = await searchMessages("gel bands");
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const hit = res.json.results.find((r) => r.matchedIn === "transcript");
  assert.ok(hit, "transcript hit missing or mislabeled: " + JSON.stringify(res.json.results));
  assert.ok(hit.snippet.includes("gel bands"), "snippet does not show the match: " + hit.snippet);
});
await test("a plain text match still labels text", async () => {
  const res = await searchMessages("quokka slept");
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const hit = res.json.results.find((r) => r.messageId === "m_text");
  assert.ok(hit, "text hit missing");
  assert.equal(hit.matchedIn, "text");
  assert.ok(hit.snippet.includes("quokka slept"), "snippet does not show the match: " + hit.snippet);
});

sqlite.close();
console.log(`\nevening-data-search-dec17: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

// Per-account data endpoint: GET /api/data?resource=saved|collections|history
// |profile|inbox|thread, and POST /api/data (action-multiplexed by
// { resource, action, ...payload } for saved/collections/history, or a bare
// { action, ...payload } for update-profile/toggle-follow/send-message — see
// the comment further down where those three are defined). This is what a
// signed-in user's Saved articles / Collections / History / Profile / Inbox
// switch to instead of localStorage or local-only component state — see
// apiDataGet/apiDataPost/apiDataAction in src/main.jsx for the client side.
//
// Every single handler below starts by resolving the session and rejecting
// with 401 if there isn't one — there is no "read someone else's data by
// guessing an id" path here, because every query is also scoped to
// `user_id = ?` on top of the row id, not just the row id alone.

import { getSessionUser, newId, ensureUserProfileColumns, ensureSocialTables, isBlockedPair } from "../lib/authHelpers.js";
import { checkRateLimit } from "../lib/rateLimit.js";
import { maybeSweep } from "../lib/retention.js";
import { safeUrl, cleanString, safeId, safeInt, LIMITS, ZK_KINDS, safeZkKind, safeZkBase64 } from "../lib/validate.js";
import {
  E2EE_ENVELOPE_VERSION,
  MAX_PREKEY_BATCH,
  isDeviceId,
  isBase64Key,
  isPrekeyEntry,
  parseCipherEnvelope,
  cleanDeviceLabel,
} from "../lib/e2eeValidate.js";
import { clientIp, privacyKey, requireTrustedOrigin, corsHeaders, readOriginAllowed, readJsonBody } from "../lib/http.js";
import { requireConfirmation } from "../lib/inputGuard.js";
import {
  getUserProRow, tierOfRow, capsForTier,
  consumeFlowchart, recordFlowchart, refundFlowcharts,
} from "../lib/proEntitlement.js";
import { sendPushToUsers, getPushDisplayName, buildNewMessagePushPayload } from "../lib/pushNotify.js";

const MAX_MESSAGE_LEN = 4000;
const MAX_NAME_LEN = 120;
const MAX_USERNAME_LEN = 40;
const MAX_AFFILIATION_LEN = 200;
const MAX_DEGREE_LEN = 120;
const MAX_GRAD_YEAR_LEN = 9; // "2024" or a range like "2020-2024"
// Commit 75 — profile fields.
const MAX_BIO_LEN = 400;
const MAX_LINK_LEN = 300;
// Covers are a fixed set of named designs, not free input — a profile
// cover is rendered on a public page, so the value has to be something the
// client can only choose from, never something it can compose.
const ALLOWED_COVERS = new Set([
  "aurora", "graphite", "ember", "abyss", "moss", "violet", "sandstone", "signal",
]);
const MAX_REPORT_REASON_LEN = 100;
const MAX_REPORT_NOTE_LEN = 1000;
// A 256x256 JPEG comes back from the client-side canvas compressor at
// roughly 15-50KB before base64's ~4/3 inflation, so this leaves generous
// headroom for a lower-quality/less-compressible image while still
// rejecting anything that isn't actually a compressed 256x256 thumbnail
// (a full-res photo someone points a hand-rolled client at, for instance).
const MAX_AVATAR_BASE64_LEN = 300000;
// Commit 56 — an attachment's blob rides on the message row as a base64
// data URL. A D1 row tops out around 1MB, so this is the ceiling that keeps
// a send from failing at the database rather than at the door: the client
// compresses images and caps voice-note length before it ever posts (see
// the composer in src/main.jsx), and anything still over this is refused
// with a message a person can act on instead of a 500.
const MAX_ATTACHMENT_DATA_LEN = 700000;
const MAX_ATTACHMENT_URL_LEN = 600;
const MAX_ATTACHMENT_META_LEN = 4000;
const ALLOWED_ATTACHMENT_KINDS = new Set(["image", "audio", "paper"]);

// The POST body is buffered in full before parsing. Whole-library syncs
// (saved/history replace-all) are legitimately large — up to ~2000 saved
// items — so this ceiling is generous, but it still stops a hostile client
// from OOMing the worker with an unbounded JSON body. readJsonBody checks
// Content-Length before buffering and measures the buffered text too.
const MAX_BODY_BYTES = 64 * 1024 * 1024;

// ---- consistent response shapes ----
// Every response from this endpoint carries `ok`. Failures are always
// { ok: false, error, code? } with a human-safe message; successes are
// { ok: true, ... }. `error` text and HTTP status are unchanged so existing
// clients keep working — `ok`/`code` are additive.
const okRes = (payload, status, headers) =>
  new Response(JSON.stringify({ ok: true, ...payload }), { status: status || 200, headers });
const errRes = (message, status, code, headers) =>
  new Response(JSON.stringify({ ok: false, error: message, code: code || "error" }), { status: status || 400, headers });
// Exported for unit tests (tests/content-endpoints.mjs).
export { okRes, errRes };

// D1 batches are a single transaction, but an unbounded statement list is
// not free — chunk large write sets so a 2000-item library sync can't hit
// statement/parameter limits in one batch. The first chunk carries the
// DELETE so a partial failure never leaves a half-synced table behind a
// completed delete... in practice D1 batch is atomic per batch() call, and
// chunking keeps each call well inside the limits.
async function batchedWrites(db, stmts, chunkSize) {
  const size = chunkSize || 100;
  for (let i = 0; i < stmts.length; i += size) {
    await db.batch(stmts.slice(i, i + size));
  }
}

// The live social tables declare their timestamp columns DATETIME DEFAULT
// CURRENT_TIMESTAMP (a SQLite string default), but every write this file
// makes supplies an explicit epoch-ms integer instead, matching the epoch
// convention every other table in this codebase already uses (otp_codes,
// sessions, user_history, …). That keeps rows THIS code writes consistent,
// but can't guarantee some row wasn't inserted a different way before this
// code ever ran (e.g. a manually seeded test row that fell through to the
// column's own string default). This normalizes either shape to a number
// so a stray ISO-string timestamp can't silently break a numeric sort.
// Commit 65 — watchlist support.
//
// A watched topic is stored as the user's own words, normalized only for
// whitespace and case-folding on the uniqueness index, so "CRISPR base
// editing" and "crispr base editing" don't become two rows the user has to
// manage separately.
const MAX_TOPIC_LEN = 120;
function normalizeTopic(raw) {
  return (raw || "").toString().replace(/\s+/g, " ").trim().slice(0, MAX_TOPIC_LEN);
}

// Self-healing for the flowchart table: schema.sql declares it, but
// production databases created before this endpoint existed don't have it.
// CREATE TABLE IF NOT EXISTS is a no-op once it exists — same pattern as
// the rating-column self-heal in the "saved" GET branch below.
async function ensureFlowchartTable(env) {
  await env.DB.exec(
    "CREATE TABLE IF NOT EXISTS user_flowcharts (" +
    "id TEXT NOT NULL, " +
    "user_id TEXT NOT NULL, " +
    "title TEXT, " +
    "chart_json TEXT NOT NULL, " +
    "created_at INTEGER NOT NULL, " +
    "updated_at INTEGER NOT NULL, " +
    "PRIMARY KEY (user_id, id))"
  );
  await env.DB.exec("CREATE INDEX IF NOT EXISTS idx_flowcharts_user ON user_flowcharts(user_id)");
  /* The known id ledger: every diagram id this account has ever
     held. The plan meter binds to the write by comparing incoming
     ids with this ledger, so a diagram the account already knows
     never meters again, and an imported or seeded id the account
     has never held meters like any new diagram. Rows the account
     already holds seed the ledger, so diagrams saved before the
     ledger existed are known, not new. */
  await env.DB.exec(
    "CREATE TABLE IF NOT EXISTS user_flowchart_known_ids (" +
    "user_id TEXT NOT NULL, " +
    "chart_id TEXT NOT NULL, " +
    "first_seen_at INTEGER NOT NULL DEFAULT 0, " +
    "PRIMARY KEY (user_id, chart_id))"
  );
}
async function seedKnownChartIds(env, userId) {
  await env.DB.prepare(
    "INSERT OR IGNORE INTO user_flowchart_known_ids (user_id, chart_id, first_seen_at) " +
    "SELECT user_id, id, updated_at FROM user_flowcharts WHERE user_id = ?"
  ).bind(userId).run();
}

/* Library sync revisions (Dec 17 2026, Lane A item 3). Whole array
 * replace all had no version check, so a stale tab could delete newer
 * account work by pushing its old list. Each readable library store
 * (saved, history, flowcharts) now carries a revision keyed by user
 * and resource. The pull returns it, replace all sends it back as
 * baseRevision, and a push built on a revision the account has moved
 * past is refused with 409 and deletes nothing. The client merges
 * three ways and pushes once more. A push with no baseRevision comes
 * from an old client: it still writes, and still increments, so a new
 * client elsewhere sees the account move. Self healing table, same
 * pattern as user_flowcharts above. The vault path never touches
 * this: encrypted rows carry their own revisions. */
const SYNC_CONFLICT_MESSAGE = "Your library changed on another device. Nothing was overwritten.";
async function ensureSyncRevisionTable(env) {
  await env.DB.exec(
    "CREATE TABLE IF NOT EXISTS user_sync_revisions (" +
    "user_id TEXT NOT NULL, " +
    "resource TEXT NOT NULL, " +
    "revision INTEGER NOT NULL DEFAULT 0, " +
    "updated_at INTEGER NOT NULL DEFAULT 0, " +
    "PRIMARY KEY (user_id, resource))"
  );
}
async function getSyncRevision(env, userId, resource) {
  await ensureSyncRevisionTable(env);
  const row = await env.DB.prepare(
    "SELECT revision FROM user_sync_revisions WHERE user_id = ? AND resource = ?"
  ).bind(userId, resource).first();
  return row ? Number(row.revision) || 0 : 0;
}
/* Claim the next revision before any row is deleted. The conditional
 * update is the check and the increment in one statement, so two
 * pushes racing on the same base cannot both pass: one claims the
 * revision, the other reads a moved account and is refused. Claiming
 * before the writes means a write that fails partway still moves the
 * revision, and the retry meets a conflict it can merge against
 * instead of silently overwriting. */
async function claimSyncRevision(env, userId, resource, baseRevision) {
  await ensureSyncRevisionTable(env);
  const now = Date.now();
  if (baseRevision === undefined) {
    const row = await env.DB.prepare(
      "INSERT INTO user_sync_revisions (user_id, resource, revision, updated_at) VALUES (?, ?, 1, ?) " +
      "ON CONFLICT(user_id, resource) DO UPDATE SET revision = revision + 1, updated_at = excluded.updated_at " +
      "RETURNING revision"
    ).bind(userId, resource, now).first();
    return { ok: true, revision: row ? Number(row.revision) || 0 : 0 };
  }
  if (!Number.isInteger(baseRevision) || baseRevision < 0) {
    return { ok: false, revision: await getSyncRevision(env, userId, resource) };
  }
  await env.DB.prepare(
    "INSERT OR IGNORE INTO user_sync_revisions (user_id, resource, revision, updated_at) VALUES (?, ?, 0, ?)"
  ).bind(userId, resource, now).run();
  const claimed = await env.DB.prepare(
    "UPDATE user_sync_revisions SET revision = revision + 1, updated_at = ? WHERE user_id = ? AND resource = ? AND revision = ?"
  ).bind(now, userId, resource, baseRevision).run();
  if (claimed.meta && claimed.meta.changes === 1) {
    return { ok: true, revision: baseRevision + 1 };
  }
  return { ok: false, revision: await getSyncRevision(env, userId, resource) };
}
/* Move a store revision for a write that is not a replace all
 * (Dec 17 2026, afternoon Lane E). Collections create, rename, and
 * delete and the set rating endpoint change what a saved list means
 * without going through replace all, so they used to leave the
 * saved revision standing and a stale tab could push its old list
 * over them. Bumping before the write, the same claim first shape
 * replace all uses, means a racing stale push meets the moved
 * revision and conflicts into a merge instead of overwriting.
 * Callers validate first, so a refused write never moves it. */
async function bumpSyncRevision(env, userId, resource) {
  const claim = await claimSyncRevision(env, userId, resource, undefined);
  return claim.revision;
}
function syncConflictRes(revision, cors) {
  return new Response(
    JSON.stringify({ ok: false, error: SYNC_CONFLICT_MESSAGE, code: "sync_conflict", revision }),
    { status: 409, headers: cors }
  );
}

/* Durable sends: the messages.client_msg_id column.
 *
 * A send used to be fire-and-forget from the client's side: this
 * endpoint generated the message id inline in the INSERT, never kept
 * it in a variable, and never returned it, so the client could not
 * reconcile its optimistic row against the row the server actually
 * holds. Worse, when a send landed but its response was lost, the
 * client had no way to know the message existed, and a retry posted
 * a second copy the reader saw twice.
 *
 * The client now stamps every send it initiates with its own
 * idempotency key (body.client_msg_id) and reuses that key verbatim
 * on every retry of the same send. This column records the key on
 * the row the send created, so a repeat send-message carrying the
 * same key from the same sender in the same thread returns the row
 * that is already there instead of inserting a duplicate. The
 * contract is the usual idempotency-key one: same key means same
 * send, so a key is never reused for a different message.
 *
 * Self-healing, the same pattern as ensureUserProfileColumns and the
 * rating column in this file: the ALTER is attempted once per
 * isolate and the duplicate-column failure swallowed, so this
 * deploys with no manual D1 work. The unique index is the backstop
 * for two retries racing each other — one INSERT wins, the other
 * fails on the constraint and falls back to returning the winner's
 * row. Keyless sends store NULL, and SQLite unique indexes never
 * treat two NULLs as equal, so sends from clients that predate the
 * key (or omit it) can never collide with each other. */
let _messageClientKeyEnsured = false;
async function ensureMessageClientKey(env) {
  if (_messageClientKeyEnsured) return;
  _messageClientKeyEnsured = true;
  try {
    await env.DB.exec("ALTER TABLE messages ADD COLUMN client_msg_id TEXT");
  } catch (e) {
    if (!/duplicate column/i.test(String(e && e.message || e))) throw e;
  }
  try {
    await env.DB.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client_key ON messages(thread_id, sender_id, client_msg_id)");
  } catch {
    /* If the index cannot be built, the lookup in send-message
       still covers the ordinary retry sequence; only the
       simultaneous-retry race loses its backstop. An index problem
       must never take message sending down with it. */
  }
}

/* Per participant conversation preferences: thread_participants.pinned_at
 * and thread_participants.muted.
 *
 * Pin and mute are the reader's own state about a conversation, not
 * the conversation's state, so they live on the participant row next
 * to last_read_at — one row per (thread, user), which is exactly the
 * granularity "pin this for me" and "stop notifying me about this"
 * mean. pinned_at is a timestamp rather than a boolean so pinned
 * conversations order by when they were pinned; NULL means unpinned.
 * muted is 1 while the reader has muted the conversation: the inbox
 * list still shows it and its unread count, but nothing notifies and
 * nothing rings — no web push (send-message and the call push in
 * callsignal.js both filter muted recipients out), no in app
 * notification from the client's list poll, and no call ringing,
 * because the incoming-calls resource never reports a call from a
 * muted thread.
 *
 * Self-healing, the same pattern as ensureMessageClientKey above and
 * the rating column in this file: each ALTER is attempted once per
 * isolate and the duplicate column failure swallowed, so this
 * deploys with no manual D1 work. */
let _threadPrefColumnsEnsured = false;
async function ensureThreadPrefColumns(env) {
  if (_threadPrefColumnsEnsured) return;
  _threadPrefColumnsEnsured = true;
  for (const ddl of [
    "ALTER TABLE thread_participants ADD COLUMN pinned_at INTEGER",
    "ALTER TABLE thread_participants ADD COLUMN muted INTEGER",
    "ALTER TABLE thread_participants ADD COLUMN archived_at INTEGER",
  ]) {
    try {
      await env.DB.exec(ddl);
    } catch (e) {
      if (!/duplicate column/i.test(String(e && e.message || e))) throw e;
    }
  }
}

/* Presence: users.last_active_at.
 *
 * There is no realtime channel in this architecture — clients poll
 * (the inbox list every 15s, an open thread every 5s) — so presence
 * is a heartbeat, not a socket: the client posts presence-ping while
 * the inbox is open, and readers see the peer's last heartbeat as
 * "Active now" or "Active 12m ago". It can be minutes stale and the
 * copy says "Active", never "online", because a heartbeat cannot
 * prove anyone is looking at the screen. Same self-healing ALTER
 * pattern as the columns above. */
let _presenceColumnEnsured = false;
async function ensurePresenceColumn(env) {
  if (_presenceColumnEnsured) return;
  _presenceColumnEnsured = true;
  try {
    await env.DB.exec("ALTER TABLE users ADD COLUMN last_active_at INTEGER");
  } catch (e) {
    if (!/duplicate column/i.test(String(e && e.message || e))) throw e;
  }
}

/* The send-message success body, built from a stored row's shape so
 * a fresh insert, an idempotency dedupe hit, and the thread GET all
 * describe a message identically — including the canonical id and
 * the client's idempotency key echoed back, the two identities the
 * client reconciles its optimistic rows against. */
function messagePayloadFromRow(m, userId) {
  return {
    id: m.id,
    text: m.text,
    attachmentTitle: m.attachment_title || null,
    attachmentKind: m.attachment_kind || null,
    attachmentData: m.attachment_data || null,
    attachmentUrl: m.attachment_url || null,
    attachmentMeta: (() => { try { return m.attachment_meta ? JSON.parse(m.attachment_meta) : null; } catch { return null; } })(),
    senderId: m.sender_id,
    createdAt: toEpochMs(m.created_at),
    mine: m.sender_id === userId,
    msgKind: m.msg_kind || "plaintext-legacy",
    senderDeviceId: m.sender_device_id || null,
    clientMsgId: m.client_msg_id || null,
  };
}

// How many papers Europe PMC has indexed on a topic since a given moment.
//
// Returns a number, or null if the upstream couldn't be reached — null and
// 0 mean genuinely different things here (null = "we don't know", 0 = "we
// checked and there's nothing new"), and the caller keeps them apart so a
// network blip never renders as "no new research."
//
// CREATION_DATE is the date Europe PMC first indexed the record, which is
// the right clock for "new since you last looked" — a paper's own
// publication date can be months earlier than the day it became findable.
// resultType=idlist + pageSize=1 makes this the cheapest possible query:
// all we read is hitCount.
async function countNewSince(topic, sinceMs) {
  const t = normalizeTopic(topic);
  if (!t) return null;
  const since = new Date(Math.max(0, sinceMs || 0));
  if (!Number.isFinite(since.getTime())) return null;
  const from = since.toISOString().slice(0, 10);
  const to = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  // Query shape matters a lot here. A bare multi-word topic is treated as
  // a loose OR by Europe PMC, which inflates every count into meaningless
  // hundreds; a quoted phrase on a long topic is so strict it returns zero
  // forever. So: short topics search as an exact phrase, longer ones as an
  // AND of their significant terms, which is what a person means when they
  // say they're watching "CRISPR base editing in sickle cell disease".
  const words = t.replace(/["()\[\]:]/g, " ").split(/\s+/).filter(Boolean);
  const STOP = new Set(["the", "a", "an", "of", "in", "on", "for", "and", "or", "to", "with", "how", "what", "why", "does", "do", "is", "are", "can"]);
  const terms = words.filter((w) => w.length > 2 && !STOP.has(w.toLowerCase())).slice(0, 6);
  const core = words.length <= 3
    ? `"${words.join(" ")}"`
    : (terms.length ? terms.map((w) => `"${w}"`).join(" AND ") : `"${words.slice(0, 3).join(" ")}"`);
  const q = `(${core}) AND (CREATION_DATE:[${from} TO ${to}])`;
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(q)}&format=json&resultType=idlist&pageSize=1`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    // Belt and braces: the abort signal is the real timeout, but racing a
    // timer too means a fetch that never settles at all can't hold the
    // whole watchlist response open behind it.
    const res = await Promise.race([
      fetch(url, { signal: ctl.signal, headers: { Accept: "application/json" } }),
      new Promise((resolve) => setTimeout(() => resolve(null), 6500)),
    ]);
    if (!res || !res.ok) return null;
    const json = await res.json();
    const n = Number(json && json.hitCount);
    return Number.isFinite(n) && n >= 0 ? n : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function toEpochMs(v) {
  if (typeof v === "number") return v;
  if (v == null) return 0;
  const n = Number(v);
  if (!Number.isNaN(n)) return n;
  const t = Date.parse(v);
  return Number.isNaN(t) ? 0 : t;
}

// D1's LIKE treats %, _, and \ as syntax, not literal characters — a search
// for "50_gene" or "100%" would otherwise silently turn into a wildcard
// match instead of the literal substring the user typed. Escaping before
// wrapping in %...% (search-users, below) keeps the query itself the only
// place wildcards get introduced.
function escapeLikeWildcards(s) {
  return s.replace(/[\\%_]/g, (c) => "\\" + c);
}

// People search helpers (2026-10-23, huge audit bugs 1, 9, 10 and the
// interest matching redo item). Pure functions so the ranking can be
// pinned in tests without a database.
//
// Usernames are stored with no leading at sign (update profile strips
// it), so a search typed the way the UI invites, with the sign, has to
// be stripped the same way here or it can never match anything.
export function normalizePeopleQuery(raw) {
  return String(raw || "").trim().replace(/^@+/, "").trim();
}

/* Profile handle shape, duplicated server side from HANDLE_PATTERN and
 * isValidHandle in src/routeClassify.js (the route classifier the shared
 * /people/<handle> link has to pass). The server cannot import from src,
 * so the shape lives here too with this pointer back to its source: 2 to
 * 40 letters, digits, dots or underscores, a letter or digit at both
 * ends, no consecutive dots, no .html ending. A handle outside this shape
 * saved fine before and its copied link 404ed. */
const HANDLE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._]{0,38}[A-Za-z0-9]$/;
export function isValidProfileHandle(handle) {
  return typeof handle === "string" && HANDLE_PATTERN.test(handle) && !handle.includes("..") && !/\.html$/i.test(handle);
}

/* Case insensitive handle uniqueness. users.username TEXT UNIQUE is case
 * sensitive under SQLite binary collation, while the public profile
 * lookups match LOWER(username), so Dusty and dusty could both exist and
 * the link resolved to whichever row came first. Writes now lowercase
 * and check LOWER(username) first, and this unique index on
 * LOWER(username) is the backstop, created at runtime on the normal
 * request path the same self healing way ensureUserProfileColumns
 * creates idx_users_email_lower. Guarded and memoized per isolate: if
 * case variant duplicates already exist the index cannot build, that
 * failure is logged and swallowed so no request crashes, the lowercase
 * write plus conflict check still stop new variants, and a later isolate
 * retries once the duplicates are resolved. */
let _usernameLowerIndexEnsured = false;
export async function ensureUsernameLowerIndex(env) {
  if (_usernameLowerIndexEnsured) return;
  _usernameLowerIndexEnsured = true;
  try {
    await env.DB.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users(LOWER(username))");
  } catch (e) {
    console.error("Could not create unique index on LOWER(users.username) (likely pre-existing case variant duplicates):", e);
  }
}

function peopleTokens(text) {
  return String(text || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

// Does one query token match a person? A token matches when it equals a
// name or handle token, is a prefix of one, or is a single letter that
// is the initial of a name token. That is what lets a first name plus a
// surname initial, in either order, find the same account.
function peopleTokenMatches(token, nameTokens, usernameLc) {
  if (!token) return false;
  if (usernameLc && (usernameLc === token || usernameLc.startsWith(token))) return true;
  return nameTokens.some((t) => t === token || t.startsWith(token) || (token.length === 1 && t.charAt(0) === token));
}

// Rank one candidate row for a normalized query. Lower is better:
//   0 exact handle
//   1 handle or name prefix
//   2 whole word in the name or handle
//   3 token match across the name (any order, initials allowed)
//   4 research interest match
//   5 plain substring
// Returns null when the row does not match at all. Follower count plays
// no part in the ordering.
export function peopleSearchRank(row, rawQuery) {
  const q = normalizePeopleQuery(rawQuery).toLowerCase();
  if (!q) return null;
  const usernameLc = String(row.username || "").toLowerCase();
  const nameLc = String(row.name || "").toLowerCase();
  const nameTokens = peopleTokens(row.name || "");
  const interestText = (Array.isArray(row.interests) ? row.interests : [])
    .map((v) => String(v).toLowerCase()).join(" ");
  const nameOrHandleHit = (usernameLc && (usernameLc.includes(q) || nameLc.includes(q))) || nameLc.includes(q);
  if (usernameLc && usernameLc === q) return { rank: 0, matchedInterest: false };
  if ((usernameLc && usernameLc.startsWith(q)) || nameLc.startsWith(q)) return { rank: 1, matchedInterest: false };
  const qTokens = peopleTokens(q);
  if (qTokens.length === 1 && (nameTokens.includes(q) || usernameLc === q)) {
    return { rank: 2, matchedInterest: false };
  }
  if (nameOrHandleHit && qTokens.length === 1 && (nameTokens.includes(q) || peopleTokens(usernameLc).includes(q))) {
    return { rank: 2, matchedInterest: false };
  }
  if (qTokens.length >= 2 && qTokens.every((t) => peopleTokenMatches(t, nameTokens, usernameLc))) {
    return { rank: 3, matchedInterest: false };
  }
  if (qTokens.length === 1 && peopleTokenMatches(q, nameTokens, usernameLc) && !nameOrHandleHit) {
    return { rank: 3, matchedInterest: false };
  }
  if (interestText && (interestText.includes(q) || qTokens.every((t) => interestText.includes(t)))) {
    return { rank: 4, matchedInterest: !nameOrHandleHit };
  }
  if (nameOrHandleHit) return { rank: 5, matchedInterest: false };
  return null;
}

// isBlockedPair now lives in functions/lib/authHelpers.js (Commit 50) — it
// gained a second caller (call-signal.js) and a duplicated copy of a
// security-relevant check is exactly the kind of thing that quietly drifts.
//
// Direction for the payloads a person reads. Enforcement stays mutual
// through isBlockedPair, but the inbox, the open thread and the toggle
// answer also carry who blocked whom. One directionless flag told a
// reader they had blocked someone who had in fact blocked them, and
// the Unblock it offered inserted a block they never chose.
async function blockDirections(env, meId, otherId) {
  if (!otherId) return { blocked: false, blockedByMe: false, blockedByThem: false };
  const rows = await env.DB.prepare(
    "SELECT blocker_id FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)"
  ).bind(meId, otherId, otherId, meId).all();
  let blockedByMe = false;
  let blockedByThem = false;
  for (const r of rows.results || []) {
    if (r.blocker_id === meId) blockedByMe = true;
    if (r.blocker_id === otherId) blockedByThem = true;
  }
  return { blocked: blockedByMe || blockedByThem, blockedByMe, blockedByThem };
}

// Origin policy lives in lib/http.js — one copy, one behaviour.

const DATA_RATE_LIMIT = 60;
const DATA_RATE_WINDOW_MS = 60000;

const MAX_SAVED_PER_USER = 2000;
const MAX_COLLECTIONS_PER_USER = 200;
const MAX_HISTORY_PER_USER = 500;
const MAX_FLOWCHARTS_PER_USER = 200;
const MAX_SOURCE_JSON_LEN = 20000;
const MAX_TURNS_JSON_LEN = 500000;
// A chart's { nodes, edges } blob. 250KB is generous — even a dense
// evidence map with long node labels stays well under it — while keeping
// one user's full replace-all sync bounded (200 charts x 250KB worst case
// is still far below D1's per-request limits in practice, and the write
// path skips oversized charts rather than failing the whole sync).
const MAX_CHART_JSON_LEN = 250000;

// Investigation template checklist (templatePlan). The client shape is
// { templateId, templateTitle, topic, questions, doneQuestions } — see
// startTemplateInvestigation and saveInvestigation in src/CerebrumApp.jsx.
// Built in templates carry 4 questions; the caps below leave wide headroom
// for longer topics while keeping one plan a small, bounded part of the
// turns_json blob it rides in (that blob as a whole is still capped by
// MAX_TURNS_JSON_LEN on the write path).
const MAX_TEMPLATE_PLAN_QUESTIONS = 50;
const MAX_TEMPLATE_PLAN_QUESTION_LEN = 2000;
const MAX_TEMPLATE_PLAN_JSON_LEN = 50000;

// Validate and normalize a templatePlan in either sync direction.
// Anything that is not a plan with a non empty list of question strings
// becomes null (no checklist), never a half shape the client would have
// to guess at. Question strings are never sliced: a checklist question
// only matches a turn when it is verbatim, so truncating one would
// corrupt the checklist instead of bounding it — an over long question
// or an over large plan drops the whole plan instead. Display only
// fields (templateId, templateTitle, topic) are sliced like the other
// title and topic fields in this file. doneQuestions is rebuilt as the
// deduped subset of questions, the same invariant the client maintains
// in saveInvestigation, so a stored plan can never claim a question
// outside its own list was asked.
function cleanTemplatePlan(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) return null;
  if (raw.questions.length > MAX_TEMPLATE_PLAN_QUESTIONS) return null;
  const questions = [];
  for (const q of raw.questions) {
    if (typeof q !== "string" || q.length === 0 || q.length > MAX_TEMPLATE_PLAN_QUESTION_LEN) return null;
    questions.push(q);
  }
  const questionSet = new Set(questions);
  const doneQuestions = [];
  if (Array.isArray(raw.doneQuestions)) {
    for (const q of raw.doneQuestions) {
      if (typeof q === "string" && questionSet.has(q) && !doneQuestions.includes(q)) doneQuestions.push(q);
    }
  }
  const plan = {
    templateId: typeof raw.templateId === "string" ? raw.templateId.slice(0, 80) : null,
    templateTitle: typeof raw.templateTitle === "string" ? raw.templateTitle.slice(0, 200) : "",
    topic: typeof raw.topic === "string" ? raw.topic.slice(0, 500) : "",
    questions,
    doneQuestions,
  };
  try {
    if (JSON.stringify(plan).length > MAX_TEMPLATE_PLAN_JSON_LEN) return null;
  } catch { return null; }
  return plan;
}
// Exported for unit tests (tests/template-plan-sync.mjs).
export { cleanTemplatePlan };

// Pin and last opened ride the history blob beside turns, allSources
// and templatePlan (M2). kept is a strict boolean and lastOpened is
// an epoch ms stamp or null, coerced the same way on write and on
// read so a malformed or legacy row can never echo a shape the
// client does not expect.
function cleanHistoryKept(raw) {
  return raw === true;
}
function cleanHistoryLastOpened(raw) {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : null;
}

// Commit 74 — the founder's account.
//
// Driven entirely by the FOUNDER_EMAIL environment variable, never by a
// hardcoded id and never by anything the client can send. The badge means
// "this is the person who actually runs Cerebrum", so the only thing
// allowed to confer it is a value the operator sets on the server. Anyone
// who could claim it by editing a request would make it worthless.
//
// Idempotent: INSERT OR IGNORE, so the badges keep the timestamp of the
// first time they were granted.
async function ensureFounderBadges(env, userId, emailLower) {
  const founderEmail = (env.FOUNDER_EMAIL || "").trim().toLowerCase();
  if (!founderEmail || !emailLower || emailLower !== founderEmail) return false;
  try {
    for (const badge of ["founder", "verified"]) {
      await env.DB.prepare(
        "INSERT OR IGNORE INTO accolades (id, user_id, badge_type, granted_at) VALUES (?, ?, ?, ?)"
      ).bind(newId("acc"), userId, badge, Date.now()).run();
    }
  } catch (cbErr) { console.error("[Cerebrum] data.js for: for (const badge of ['founder', 'verified']) {:", cbErr); }
  return true;
}
// Cortex Contributor: granted by the founder, by email, through
// /api/cortex (the cortex_creators table). The accolade lands here, on
// the profile read, so an account created after the grant still picks
// the badge up the first time its profile loads. INSERT OR IGNORE, so
// the badge keeps the timestamp of the first grant, and revoking
// creator access does not rewrite history: the badge records that the
// person was a contributor, the creators table decides whether they
// still are.
async function ensureContributorBadge(env, userId, emailLower) {
  if (!emailLower) return false;
  try {
    const row = await env.DB.prepare(
      "SELECT email FROM cortex_creators WHERE email = ?"
    ).bind(emailLower).first();
    if (!row) return false;
    await env.DB.prepare(
      "INSERT OR IGNORE INTO accolades (id, user_id, badge_type, granted_at) VALUES (?, ?, ?, ?)"
    ).bind(newId("acc"), userId, "cortex_contributor", Date.now()).run();
    return true;
  } catch { return false; }
}
async function founderRow(env) {
  const founderEmail = (env.FOUNDER_EMAIL || "").trim().toLowerCase();
  if (!founderEmail) return null;
  try {
    // Commit 75 — match on lower(email) as well as email_lower.
    // email_lower is backfilled by ensureUserProfileColumns, but that runs
    // on /api/data and this lookup can be the thing that needs it before
    // any code path has. Matching both means a row that has not been
    // backfilled yet still resolves instead of the founder silently not
    // existing.
    return await env.DB.prepare(
      "SELECT id, username, name, affiliation, degree, grad_year, plan, discoverable, show_affiliation FROM users WHERE email_lower = ? OR LOWER(email) = ?"
    ).bind(founderEmail, founderEmail).first();
  } catch { return null; }
}

/* Commit 100 — the founder card, factored out of search-users.

   With browse deleted, this is the only account the app ever surfaces
   without being asked for by name, and that is defensible for exactly one
   reason: it is the person who runs the service, volunteering their own
   contact, on their own product. It is not a sample of other users, and it
   is not a suggestion algorithm — it recommends one account and says plainly
   who it is and why. Everyone else has to be searched for. */
async function founderCard(env, user) {
  const fr = await founderRow(env);
  if (!fr || fr.id === user.id) return null;
  // The founder card is the one account the app surfaces unasked, so it
  // honours the founder's own privacy settings like every other surface:
  // opted out of discoverability means no card at all, and a hidden
  // affiliation stays hidden here too.
  if (fr.discoverable === 0) return null;
  const showAffiliation = fr.show_affiliation !== 0;
  try {
    const followers = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM follows WHERE following_id = ?"
    ).bind(fr.id).first();
    const isFollowing = await env.DB.prepare(
      "SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?"
    ).bind(user.id, fr.id).first();
    return {
      id: fr.id, username: fr.username, name: fr.name || fr.username || "Founder",
      affiliation: showAffiliation ? (fr.affiliation || null) : null, degree: fr.degree || null,
      gradYear: fr.grad_year || null,
      followers: (followers && followers.n) || 0,
      following: !!isFollowing,
      isFounder: true,
      isPro: fr.plan === "pro",
      prompt: "Have a question for the owner?",
    };
  } catch { return null; }
}

/* Commit 100 — may `senderId` open a NEW conversation with `targetId`?

   The default is "only people I follow", chosen deliberately over the old
   "anyone signed in". An unsolicited DM from a stranger is the single most
   common way a small network becomes unpleasant, and the person who pays for
   a permissive default is never the one who chose it.

   Two carve-outs, because a rule that blocks legitimate first contact just
   gets worked around:

     - The founder accepts from anyone. The Find People card invites you to
       ask them a question; that invitation has to actually work, and it is
       their own account extending it.
     - An account can opt back in to 'anyone' explicitly.

   This gates thread CREATION only. Once a conversation exists, both sides
   can speak in it — the recipient allowed it by replying, or it predates
   this rule, and retroactively silencing half of an open thread would be a
   worse surprise than the one this prevents. Blocking is still the control
   that ends an existing conversation. */
async function mayStartConversation(env, senderId, targetId) {
  let policy = "following";
  let founderEmail = (env.FOUNDER_EMAIL || "").trim().toLowerCase();
  try {
    const row = await env.DB.prepare(
      "SELECT dm_policy, email_lower, email FROM users WHERE id = ?"
    ).bind(targetId).first();
    if (row) {
      if (row.dm_policy === "anyone") policy = "anyone";
      const targetEmail = (row.email_lower || row.email || "").toLowerCase();
      if (founderEmail && targetEmail === founderEmail) policy = "anyone";
    }
  } catch {
    // A missing dm_policy column (an account older than this deploy, before
    // ensureUserProfileColumns has run) must not fail open into the
    // permissive branch — that is the whole failure mode this control
    // exists to prevent. Fall through with the strict default.
  }
  if (policy === "anyone") return true;
  try {
    const follows = await env.DB.prepare(
      "SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?"
    ).bind(targetId, senderId).first();
    return !!follows;
  } catch { return false; }
}

export async function onRequest(context) {
  // Opportunistic retention sweep. See lib/retention.js for why this is
  // not a cron. Runs in the background; never delays this response.
  maybeSweep(context);
  const { request, env } = context;
  const url = new URL(request.url);

  const cors = corsHeaders(request, env);

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  // Method before everything else: a DELETE used to meet the database
  // check first and answer 503, which reads as an outage, not a wrong
  // method. GET and POST keep every gate below in the same order.
  if (request.method !== "GET" && request.method !== "POST") {
    return errRes("Method not allowed.", 405, "method_not_allowed", cors);
  }

  /* CSRF on the write path. Reads may omit Origin (same-origin GETs do);
   * writes must prove they came from one of our pages, because a cookie
   * that is SameSite=Lax still rides along on a top-level cross-site POST. */
  if (request.method === "POST" && !requireTrustedOrigin(request, env)) {
    return errRes("Request blocked.", 403, "origin_not_allowed", cors);
  }
  if (!readOriginAllowed(request, env)) return errRes("Request blocked.", 403, "origin_not_allowed", cors);
  if (!env.DB) return errRes("Accounts are not configured on this deployment.", 503, "service_unavailable", cors);

  const user = await getSessionUser(request, env);

  /* ══════════════════════════════════════════════════════════════════
     Commit 100 — the one resource in this file that answers without a
     session, and the only one that ever should.

     A profile link that dies at a sign-in wall is not a profile link, so
     signed-out visitors get a card: display name, @username, avatar, bio.
     That is the whole payload. Everything a scraper would actually want is
     withheld — institution, degree, graduation year, follower and following
     counts, badges, links, activity — because those are the fields that make
     a harvested profile worth harvesting, and none of them are needed to
     decide whether to sign in and look properly.

     Three further constraints on this branch:

       - It requires an exact user id. There is no listing, no search, and no
         enumeration from here; you can only ask about an account you were
         already given a link to.
       - It honours `discoverable`. Someone who has opted out of being found
         is not reachable through a guessed link either.
       - It is rate limited per IP, harder than the signed-in budget, because
         this is the only unauthenticated door and it is the one an automated
         client would knock on.

     Signed-in visitors fall through to the full public-profile branch far
     below, which is a different and much richer response.
     ══════════════════════════════════════════════════════════════════ */
  if (!user && request.method === "GET" && url.searchParams.get("resource") === "public-profile") {
    // Hashed rate-limit key under a server secret; clientIp() deliberately
    // ignores the client-settable X-Forwarded-For.
    const rlAnon = await privacyKey("anonprofile-ip", clientIp(request), env);
    if (!(await checkRateLimit(env, rlAnon, 20, 60000))) {
      return errRes("Too many requests.", 429, "rate_limited", { ...cors, "Retry-After": "30" });
    }
    // Ids are opaque values we generated (newId) — safeId rejects anything
    // else outright, so junk never reaches a query bind and "missing" and
    // "malformed" share one clear 400.
    let targetId = safeId(url.searchParams.get("id"));
    // A shared profile link carries the handle (/people/<handle>), so the
    // link form resolves an exact handle to its account here. This is
    // still an exact identifier lookup, never a search: a handle that
    // matches nobody gets the same 404 as a junk id, and the
    // discoverable check below applies unchanged.
    const handleParam = normalizePeopleQuery(url.searchParams.get("username") || "").slice(0, MAX_USERNAME_LEN);
    if (!targetId && !handleParam) return errRes("Missing id.", 400, "missing_id", cors);
    try {
      await ensureUserProfileColumns(env);
      await ensureUsernameLowerIndex(env);
      if (!targetId && handleParam) {
        const byHandle = await env.DB.prepare(
          "SELECT id FROM users WHERE LOWER(username) = LOWER(?)"
        ).bind(handleParam).first();
        if (!byHandle) return errRes("Profile not found.", 404, "not_found", cors);
        targetId = byHandle.id;
      }
      const row = await env.DB.prepare(
        "SELECT id, username, name, avatar_base64, bio, discoverable, interests FROM users WHERE id = ?"
      ).bind(targetId).first();
      // Same 404 for "no such account" and "opted out", so this cannot be
      // used to confirm that a hidden account exists.
      if (!row || row.discoverable === 0) {
        return errRes("Profile not found.", 404, "not_found", cors);
      }
      let anonInterests = [];
      if (row.interests) {
        try {
          const parsed = JSON.parse(row.interests);
          if (Array.isArray(parsed)) anonInterests = parsed.filter((v) => typeof v === "string").slice(0, 8);
        } catch { /* keep the empty list */ }
      }
      return new Response(JSON.stringify({
        ok: true,
        limited: true,
        user: {
          id: row.id,
          username: row.username,
          name: row.name || row.username || "Researcher",
          avatar_base64: row.avatar_base64 || null,
          bio: row.bio || null,
          interests: anonInterests,
        },
      }), { status: 200, headers: cors });
    } catch {
      return errRes("Profile not found.", 404, "not_found", cors);
    }
  }

  if (!user) return errRes("Sign in first.", 401, "unauthenticated", cors);

  // Commit 56 — polling resources are exempt from the shared per-IP budget
  // and metered per user instead. This was a real, silent production
  // failure, not a tuning preference: DATA_RATE_LIMIT is 60 requests per
  // minute PER IP, and Commit 54's incoming-call poll alone spends 20 of
  // them (every 3s), with the open-thread poll spending 12 more (every 5s).
  // Two people testing a call from the same home or campus network share
  // one IP, so between them they blow the whole budget on polling before
  // anyone loads a page — and because apiDataGet treats a non-OK response
  // as "no data", a 429 arrived as a silent "nobody is calling you." That
  // is exactly the reported symptom: a call that rings on the caller's
  // screen and never reaches the person being called.
  //
  // Keyed on user id (not IP) so two people behind one router can't starve
  // each other, and sized to comfortably fit both poll loops plus headroom.
  const pollingResource = request.method === "GET" && ["incoming-calls", "thread", "inbox"].includes(url.searchParams.get("resource"));
  // The shared per-IP key is hashed under a server secret and ignores the
  // client-settable X-Forwarded-For, matching vote.js/report.js.
  const rateKey = pollingResource ? `data-poll:${user.id}` : await privacyKey("data-ip", clientIp(request), env);
  const rateLimit = pollingResource ? 240 : DATA_RATE_LIMIT;
  if (!(await checkRateLimit(env, rateKey, rateLimit, DATA_RATE_WINDOW_MS))) {
    return errRes("Too many requests. Please wait a moment.", 429, "rate_limited", { ...cors, "Retry-After": "20" });
  }


  try {
    // Self-healing, memoized per isolate after the first real call — see
    // the comment above these two in functions/lib/authHelpers.js. Cheap
    // to call unconditionally rather than threading it into only the
    // branches that need it, since every call after the first is a no-op.
    await ensureUserProfileColumns(env);
    await ensureUsernameLowerIndex(env);
    await ensureSocialTables(env);

    if (request.method === "GET") {
      const resource = url.searchParams.get("resource");
      if (resource === "saved") {
        // Self-healing: add the rating column if it doesn't exist yet.
        // (SQLite has no ADD COLUMN IF NOT EXISTS, so we try and swallow
        // the "duplicate column" error — same pattern as ensureUserProfileColumns.)
        try {
          await env.DB.exec("ALTER TABLE user_saved_sources ADD COLUMN rating INTEGER");
        } catch (e) {
          if (!/duplicate column/i.test(String(e && e.message || e))) throw e;
        }
        // Optional pagination via `?limit=` / `?offset=`. The client syncs
        // whole libraries through replace-all, so the default is the full
        // list — but nothing here is ever unbounded: the write path caps a
        // library at MAX_SAVED_PER_USER rows, and so does this read.
        const limit = safeInt(url.searchParams.get("limit"), { min: 1, max: MAX_SAVED_PER_USER, fallback: MAX_SAVED_PER_USER });
        const offset = safeInt(url.searchParams.get("offset"), { min: 0, max: 1000000, fallback: 0 });
        const rows = await env.DB.prepare(
          "SELECT id, collection_id, source_json, rating, created_at FROM user_saved_sources WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?"
        ).bind(user.id, limit, offset).all();
        const items = (rows.results || []).map((r) => {
          let source = {};
          try { source = JSON.parse(r.source_json); } catch (cbErr) { console.error("[Cerebrum] data.js: source = JSON.parse(r.source_json); }:", cbErr); }
          /* Row fields win over the stored blob (2026-12-17, Library
             item 5): a stale savedId, collectionId, rating, or
             createdAt inside source_json must never override the
             real row values. The source id the record itself
             carries is kept, as before. */
          return { ...source, id: source.id || r.id, savedId: r.id, collectionId: r.collection_id, createdAt: r.created_at, rating: r.rating };
        });
        return okRes({ items, revision: await getSyncRevision(env, user.id, "saved") }, 200, cors);
      }
      if (resource === "collections") {
        const rows = await env.DB.prepare(
          "SELECT id, name, created_at FROM user_collections WHERE user_id = ? ORDER BY created_at ASC"
        ).bind(user.id).all();
        return okRes({ items: rows.results || [] }, 200, cors);
      }
      // Your own profile: base row from `users` plus a computed follower
      // count and whatever accolades actually exist for you in the DB.
      // Deliberately "your own" only — a version of this that takes a
      // target user id would need its own thinking about which columns
      // are safe to expose about someone ELSE (email stays private to its
      // owner; username/name/affiliation are the public-profile fields),
      // which is a real design question the spec for this round didn't
      // raise, so it's not being guessed at here.
      if (resource === "profile") {
        const row = await env.DB.prepare(
          "SELECT id, email, email_lower, username, name, affiliation, degree, grad_year, avatar_base64, bio, cover, link_site, link_orcid, link_scholar, pinned, interests, terms_version, terms_accepted_at, discoverable, dm_policy, show_affiliation, reading_profile FROM users WHERE id = ?"
        ).bind(user.id).first();
        if (!row) return errRes("Account not found.", 404, "not_found", cors);
        const followerCount = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM follows WHERE following_id = ?"
        ).bind(user.id).first();
        // The profile's stats row shows followers AND following; both are
        // the same follows table read in the two directions.
        const followingCount = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?"
        ).bind(user.id).first();
        // Commit 74 — grant before reading, so the founder's badges exist
        // the first time they open their own profile rather than needing a
        // separate migration step.
        const isFounder = await ensureFounderBadges(env, row.id, (row.email_lower || row.email || "").toLowerCase());
        await ensureContributorBadge(env, row.id, (row.email_lower || row.email || "").toLowerCase());
        const badgeRows = await env.DB.prepare(
          "SELECT badge_type FROM accolades WHERE user_id = ? ORDER BY granted_at ASC"
        ).bind(user.id).all();
        // Pinned shelf: stored as a JSON array string; a corrupt value
        // degrades to an empty shelf, never a 500.
        let pinnedIds = [];
        if (row.pinned) {
          try {
            const parsed = JSON.parse(row.pinned);
            if (Array.isArray(parsed)) pinnedIds = parsed.filter((v) => typeof v === "string").slice(0, 4);
          } catch { /* keep the empty shelf */ }
        }
        // Interests: same JSON-array-string shape, same graceful degrade.
        let interestList = [];
        if (row.interests) {
          try {
            const parsed = JSON.parse(row.interests);
            if (Array.isArray(parsed)) interestList = parsed.filter((v) => typeof v === "string").slice(0, 8);
          } catch { /* keep the empty list */ }
        }
        return new Response(JSON.stringify({
          ok: true,
          user: { id: row.id, email: row.email, username: row.username, name: row.name, affiliation: row.affiliation, degree: row.degree || null, grad_year: row.grad_year || null, avatar_base64: row.avatar_base64 || null, bio: row.bio || null, cover: row.cover || null, link_site: row.link_site || null, link_orcid: row.link_orcid || null, link_scholar: row.link_scholar || null, pinned: pinnedIds, interests: interestList },
          followers: followerCount?.n || 0,
          followingCount: followingCount?.n || 0,
          badges: (badgeRows.results || []).map((b) => b.badge_type),
          // Commit 69 — lets the consent gate ask the ACCOUNT, not just
          // this browser. Someone who accepted on their laptop shouldn't be
          // re-prompted on their phone; someone who cleared their cookies
          // shouldn't lose a real acceptance.
          termsVersion: row.terms_version || null,
          termsAcceptedAt: row.terms_accepted_at || null,
          isFounder,
          /* Commit 100 — the privacy controls, resolved here rather than in
             the UI. NULL means "never set", and each has a defined default
             (see the column comments in authHelpers.js); doing that
             resolution in one place means the settings screen cannot show a
             switch in a position the server does not actually honour. */
          privacy: {
            discoverable: row.discoverable === null || row.discoverable === undefined ? true : row.discoverable === 1,
            showAffiliation: row.show_affiliation === null || row.show_affiliation === undefined ? true : row.show_affiliation === 1,
            dmPolicy: row.dm_policy === "anyone" ? "anyone" : "following",
          },
          // Reading Profiles — the roaming comfort bundle name. NULL means
          // never set; the client falls back to its cookie.
          readingProfile: ["dyslexia", "lowvision", "migraine", "focus", "none"].includes(row.reading_profile) ? row.reading_profile : null,
        }), { status: 200, headers: cors });
      }

      /* ══════════════════════════════════════════════════════════════
         Commit 100 — somebody else's profile, for a signed-in viewer.

         This did not exist. The old `profile` resource was your own account
         only, and its comment said so explicitly: a version taking a target
         id "would need its own thinking about which columns are safe to
         expose about someone ELSE ... which is a real design question the
         spec for this round didn't raise." This is that thinking.

         Safe to return: display name, @username, avatar, cover, bio, the
         three self-published links, degree and graduation year, follower and
         following counts, badges, and the viewer's own relationship to this
         account (following, blocked, may I message them).

         Never returned: email in any form, account age, last login, the
         accounts they follow or that follow them (a follower LIST is an
         enumeration primitive — the count is not), anything about their
         searches, saved papers, collections or history. A research question
         is often the most sensitive thing a person will type into this
         product, and none of it belongs on a public profile.

         Conditional: affiliation, only when show_affiliation has not been
         turned off. And nothing at all if the account has opted out of
         discovery or either side has blocked the other — with the same 404
         in every case, so this cannot be used to distinguish "no such
         person" from "hidden" from "they blocked you."
         ══════════════════════════════════════════════════════════════ */
      if (resource === "public-profile") {
        let targetId = safeId(url.searchParams.get("id"));
        // The shared link form carries the handle instead of the id;
        // resolve an exact handle the same way the signed out branch
        // does. An unknown handle shares the not found response below.
        const handleParam = normalizePeopleQuery(url.searchParams.get("username") || "").slice(0, MAX_USERNAME_LEN);
        if (!targetId && handleParam) {
          const byHandle = await env.DB.prepare(
            "SELECT id FROM users WHERE LOWER(username) = LOWER(?)"
          ).bind(handleParam).first();
          if (byHandle) targetId = byHandle.id;
        }
        if (!targetId) return errRes("Missing id.", 400, "missing_id", cors);
        if (targetId === user.id) {
          return errRes("Use resource=profile for your own account.", 400, "self", cors);
        }
        const row = await env.DB.prepare(
          `SELECT id, username, name, affiliation, show_affiliation, degree, grad_year,
                  avatar_base64, bio, link_site, link_orcid, link_scholar, discoverable, dm_policy, plan, interests
           FROM users WHERE id = ?`
        ).bind(targetId).first();
        const blocked = row ? await isBlockedPair(env, user.id, targetId) : false;
        const iFollow = row ? await env.DB.prepare(
          "SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?"
        ).bind(user.id, targetId).first() : null;
        // Huge audit bug 7: the settings copy has always said people who
        // already follow you keep seeing you when you opt out of search.
        // An existing follower is the one exception to the not found
        // response for a hidden account. Everyone else, and blocked
        // pairs in either direction, still get the shared 404.
        if (!row || blocked || (row.discoverable === 0 && !iFollow)) {
          return errRes("Profile not found.", 404, "not_found", cors);
        }
        const followers = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM follows WHERE following_id = ?"
        ).bind(targetId).first();
        const following = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?"
        ).bind(targetId).first();
        const followsMe = await env.DB.prepare(
          "SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?"
        ).bind(targetId, user.id).first();
        let publicInterests = [];
        if (row.interests) {
          try {
            const parsed = JSON.parse(row.interests);
            if (Array.isArray(parsed)) publicInterests = parsed.filter((v) => typeof v === "string").slice(0, 8);
          } catch { /* keep the empty list */ }
        }
        let badges = [];
        try {
          const badgeRows = await env.DB.prepare(
            "SELECT badge_type FROM accolades WHERE user_id = ? ORDER BY granted_at ASC"
          ).bind(targetId).all();
          badges = (badgeRows.results || []).map((b) => b.badge_type);
        } catch (cbErr) { console.error("[Cerebrum] data.js: const badgeRows = await env.DB.prepare(:", cbErr); }
        return new Response(JSON.stringify({
          ok: true,
          limited: false,
          user: {
            id: row.id,
            username: row.username,
            name: row.name || row.username || "Researcher",
            // Pro is a public badge, not private account state: a member's
            // Pro status is meant to be seen on their public profile.
            isPro: row.plan === "pro",
            affiliation: row.show_affiliation === 0 ? null : (row.affiliation || null),
            degree: row.degree || null,
            grad_year: row.grad_year || null,
            avatar_base64: row.avatar_base64 || null,
            bio: row.bio || null,
            interests: publicInterests,
            link_site: row.link_site || null,
            link_orcid: row.link_orcid || null,
            link_scholar: row.link_scholar || null,
          },
          followers: followers?.n || 0,
          followingCount: following?.n || 0,
          badges,
          // The viewer's relationship, which is what the profile's buttons
          // are made of. `followsMe` is shown as "Follows you", the same
          // signal every network gives you before you decide to follow back.
          isFollowing: !!iFollow,
          followsMe: !!followsMe,
          canMessage: await mayStartConversation(env, user.id, targetId),
        }), { status: 200, headers: cors });
      }

      // Inbox: every thread you're a participant in, with its most recent
      // message. N+1 queries (one per thread for the last message, plus
      // one more for a DM's display name) — genuinely worse than a single
      // join, but this stage of the Multiplayer Network has a handful of
      // threads per person at most, and clarity here beats a cleverer
      // query that's harder to verify against the actual schema. Worth
      // revisiting with a real join if thread counts ever grow.
      if (resource === "inbox") {
        // Commit 47: tp.last_read_at rides along so each thread's `unread`
        // flag (below) is real, not the "just means non-empty" placeholder
        // the badge used to fall back to — see the ALTER TABLE self-heal in
        // authHelpers.js's ensureSocialTables for where this column comes
        // from on a pre-existing live table.
        // Pin, mute, and presence columns ride along the same way; the
        // self-heals run first so the SELECTs below can name them on a
        // database nobody has pinned or pinged from since this deployed.
        await ensureThreadPrefColumns(env);
        await ensurePresenceColumn(env);
        const showArchived = url.searchParams.get("archived") === "1";
        const threadRows = await env.DB.prepare(
          `SELECT t.id, t.kind, t.name, tp.last_read_at, tp.pinned_at, tp.muted, tp.archived_at FROM threads t
           JOIN thread_participants tp ON tp.thread_id = t.id
           WHERE tp.user_id = ?`
        ).bind(user.id).all();
        // E2EE Phase 1 — which of my threads are encrypted, in one query.
        // Encrypted threads get NO text preview: the server hands back only
        // `{ encrypted: true, senderId, createdAt }` and the client decrypts
        // locally for display. A preview would be the server reading
        // content it must never read.
        const threadIds = (threadRows.results || []).map((t) => t.id);
        let encryptedSet = new Set();
        if (threadIds.length > 0) {
          const placeholders = threadIds.map(() => "?").join(",");
          const encRows = await env.DB.prepare(
            `SELECT thread_id FROM e2ee_threads WHERE thread_id IN (${placeholders})`
          ).bind(...threadIds).all();
          encryptedSet = new Set((encRows.results || []).map((r) => r.thread_id));
        }
        const items = [];
        for (const t of threadRows.results || []) {
          const isArchived = !!t.archived_at;
          if (showArchived ? !isArchived : isArchived) continue;
          const last = await env.DB.prepare(
            "SELECT id, sender_id, text, attachment_title, attachment_kind, created_at FROM messages WHERE thread_id = ? ORDER BY created_at DESC LIMIT 1"
          ).bind(t.id).first();
          const isEncrypted = encryptedSet.has(t.id);
          let displayName = t.name;
          let otherId = null;
          let otherUsername = null;
          let otherAffiliation = null;
          let otherLastActiveAt = null;
          if (t.kind === "dm") {
            const other = await env.DB.prepare(
              // Commit 100 — `u.email` selected here too, as the last fallback
              // for a thread's display name. An account with no display name
              // set would title the conversation with the other person's
              // email address. The username always exists (auth.js assigns
              // one at signup), so the fallback was unreachable in practice
              // and only a leak in waiting.
              `SELECT u.id, u.name, u.username, u.affiliation, u.show_affiliation, u.last_active_at FROM thread_participants tp
               JOIN users u ON u.id = tp.user_id
               WHERE tp.thread_id = ? AND tp.user_id != ?`
            ).bind(t.id, user.id).first();
            otherId = other ? other.id : null;
            otherUsername = other ? (other.username || null) : null;
            // Presence rides along for DMs: the peer's last heartbeat,
            // or null when they have never sent one (an older client,
            // or someone who has not opened the inbox since presence
            // shipped). Null renders as no claim at all, never as
            // "offline" — the server cannot know that.
            otherLastActiveAt = other && other.last_active_at ? toEpochMs(other.last_active_at) : null;
            // Same privacy rule as the thread payload: affiliation only
            // rides along when that person chose to show it.
            otherAffiliation = other && other.show_affiliation !== 0 ? (other.affiliation || null) : null;
            if (!displayName) displayName = other ? (other.name || other.username || "Conversation") : "Conversation";
          }
          // Commit 48: a DM with either direction of block in place is
          // flagged so the Inbox can disable its composer/huddle button —
          // history stays visible (blocking doesn't erase what was already
          // said), only sending/calling is gated. Groups aren't covered:
          // there's no group-membership-removal flow yet, so "block" for a
          // group would just be confusing half-measure moderation.
          // Direction rides beside the combined flag so the client can
          // word the banner and the menu from who actually blocked whom.
          const { blocked, blockedByMe, blockedByThem } = await blockDirections(env, user.id, otherId);
          const lastCreatedAt = last ? toEpochMs(last.created_at) : 0;
          // Unread means: the most recent message exists, isn't mine, and
          // landed after the last time I opened this thread (or I've never
          // opened it at all — last_read_at is NULL, toEpochMs(null) => 0,
          // so any real message counts as unread, which is the right
          // default for a thread you've never looked at).
          const unread = !!(last && last.sender_id !== user.id && lastCreatedAt > toEpochMs(t.last_read_at));
          // A boolean badge compresses one waiting message and forty
          // into the same dot. Count the real number so the list, the
          // tab badge, and the favicon can all say how much is waiting.
          const readAtMs = toEpochMs(t.last_read_at);
          // Count in SQL, not by hauling every message of the thread
          // into JS: the inbox cost should track unread volume, not
          // total history. created_at is epoch ms (see migration 0019).
          const countRow = await env.DB.prepare(
            "SELECT COUNT(*) AS n FROM messages WHERE thread_id = ? AND sender_id != ? AND created_at > ?"
          ).bind(t.id, user.id, readAtMs).first();
          const unreadCount = countRow ? (countRow.n || 0) : 0;
          // Group previews need a name: the latest message in a group
          // otherwise reads as unattributed text in the list.
          let lastSenderName = null;
          if (t.kind === "group" && last && last.sender_id !== user.id) {
            const sender = await env.DB.prepare("SELECT name, username FROM users WHERE id = ?").bind(last.sender_id).first();
            lastSenderName = sender ? (sender.name || sender.username || null) : null;
          }
          items.push({
            id: t.id,
            kind: t.kind,
            name: displayName || "Conversation",
            otherId,
            otherUsername,
            otherAffiliation,
            otherLastActiveAt,
            blocked,
            blockedByMe,
            blockedByThem,
            unread,
            unreadCount,
            pinned: !!t.pinned_at,
            pinnedAt: t.pinned_at ? toEpochMs(t.pinned_at) : null,
            muted: !!t.muted,
            archived: isArchived,
            archivedAt: t.archived_at ? toEpochMs(t.archived_at) : null,
            encrypted: isEncrypted,
            lastMessage: last ? (isEncrypted ? {
              id: last.id,
              encrypted: true,
              senderId: last.sender_id,
              createdAt: lastCreatedAt,
              mine: last.sender_id === user.id,
            } : {
              id: last.id,
              text: last.text,
              attachmentTitle: last.attachment_title || null,
              attachmentKind: last.attachment_kind || null,
              senderId: last.sender_id,
              senderName: lastSenderName,
              createdAt: lastCreatedAt,
              mine: last.sender_id === user.id,
            }) : null,
          });
        }
        // Pinned conversations sit at the top of the list (most
        // recently pinned first); everything else keeps the recency
        // order the list has always used.
        items.sort((a, b) => {
          if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
          if (a.pinned && b.pinned) return (b.pinnedAt || 0) - (a.pinnedAt || 0);
          return (b.lastMessage?.createdAt || 0) - (a.lastMessage?.createdAt || 0);
        });
        return okRes({ items }, 200, cors);
      }
      // Commit 54 — "is anyone calling me right now?", polled app-wide by
      // every signed-in client. This is what makes a video huddle actually
      // ring: before it, both people had to independently decide to click
      // the huddle button on the same thread at roughly the same moment,
      // which is why the reported symptom was both sides sitting on
      // "Waiting for X to join" forever. Nobody was doing anything wrong —
      // there was simply no path by which one person starting a call could
      // reach the other.
      //
      // Deliberately a heartbeat, not a stored "call state" row. The caller
      // re-posts a `ring` signal every few seconds for as long as it's
      // waiting (see VideoHuddle in main.jsx); this returns the most recent
      // one from the last few seconds. Hanging up, closing the tab, losing
      // the network, or the browser being killed all stop the heartbeat
      // identically, so the callee's ringing UI expires on its own with no
      // cleanup path to get wrong and no way to leave a phantom call
      // ringing forever. The cost is a few seconds of ring latency at
      // pickup; the thing it buys is that there is no such thing as a stuck
      // call.
      if (resource === "incoming-calls") {
        // A ring older than this is from a caller who has stopped ringing.
        const RING_WINDOW_MS = 9000;
        let row = null;
        try {
          // The muted term is the server half of the mute contract for
          // calls (owner ruling, 2026-10-14: a mute that still rings
          // is not a mute). The join already lands on the callee's own
          // participant row, so a thread the callee muted simply never
          // reports a call here — and this resource is the only feed
          // the client's ringing poll has, so the ringtone, the
          // incoming call card, and the "Incoming call" notification
          // all stay silent by construction. The push half of the
          // same contract lives in callsignal.js.
          row = await env.DB.prepare(
            `SELECT cs.thread_id, cs.sender_id, cs.created_at, cs.payload
             FROM call_signals cs
             JOIN thread_participants tp ON tp.thread_id = cs.thread_id
             WHERE tp.user_id = ? AND cs.sender_id != ? AND cs.type = 'ring' AND cs.created_at > ? AND COALESCE(tp.muted, 0) = 0
             ORDER BY cs.created_at DESC LIMIT 1`
          ).bind(user.id, user.id, Date.now() - RING_WINDOW_MS).first();
        } catch (e) {
          // call_signals is created by ensureSocialTables, but this endpoint
          // must never be the thing that takes the app down if that hasn't
          // run yet on a given isolate — "nobody is calling" is the correct
          // degraded answer.
          row = null;
        }
        if (!row) return okRes({ call: null }, 200, cors);
        if (await isBlockedPair(env, user.id, row.sender_id)) {
          return okRes({ call: null }, 200, cors);
        }
        // One shared resolver with the push path: name, then username,
        // then the email local part — never the full address. This
        // handler used to run its own lookup whose last resort was the
        // literal word "Someone", and that word is exactly what the
        // ringing sheet and the notification toast then showed.
        const fromName = await getPushDisplayName(env, row.sender_id);
        return new Response(JSON.stringify({
          ok: true,
          call: {
            threadId: row.thread_id,
            fromId: row.sender_id,
            fromName,
            at: row.created_at,
            // Commit 97 — the caller's ring payload says whether this is an
            // audio-only call. Without it the callee always answered with a
            // camera request, which hard-failed on any machine that hasn't
            // got one. Parsed defensively: an older client rings with an
            // empty payload and that must still mean "video".
            audioOnly: (() => {
              try { return !!(JSON.parse(row.payload || "{}").audioOnly); } catch { return false; }
            })(),
          },
        }), { status: 200, headers: cors });
      }
      // A single thread's full message history — get-inbox above only ever
      // returns the most recent message per thread (that's what a thread
      // list needs), so opening a conversation needs its own fetch. Same
      // membership guard as send-message: no row in thread_participants for
      // this thread and this user means a 403, not a peek at someone else's
      // conversation.
      if (resource === "thread") {
        const threadId = safeId(url.searchParams.get("thread_id"));
        if (!threadId) return errRes("Missing thread_id.", 400, "missing_id", cors);
        const membership = await env.DB.prepare(
          "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
        ).bind(threadId, user.id).first();
        if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
        // The message SELECTs below name client_msg_id (the durable
        // sends key); make sure the column exists before they run,
        // so a database nobody has sent into since this deployed
        // still opens its threads. Memoized per isolate.
        await ensureMessageClientKey(env);
        // Same reasoning for the caller's pin and mute state and the
        // peer's presence column, both read further down.
        await ensureThreadPrefColumns(env);
        await ensurePresenceColumn(env);
        // The read cursor as it stands when this fetch begins. The
        // client anchors its "New messages" divider to it: without the
        // pre-visit value, opening a conversation erases the one signal
        // that tells you where you left off. (A never opened thread has
        // a NULL cursor, which toEpochMs reports as 0 — a real anchor
        // meaning "everything here is unread", not a missing one.)
        let readBefore = null;
        // The caller's own pin and mute state for this conversation,
        // read from the same participant row as the cursor so the
        // open thread's options menu can label its toggles truthfully.
        let myPinned = false;
        let myMuted = false;
        let myArchived = false;
        try {
          const rr = await env.DB.prepare("SELECT last_read_at, pinned_at, muted, archived_at FROM thread_participants WHERE thread_id = ? AND user_id = ?")
            .bind(threadId, user.id).first();
          readBefore = rr ? toEpochMs(rr.last_read_at) : null;
          myPinned = !!(rr && rr.pinned_at);
          myMuted = !!(rr && rr.muted);
          myArchived = !!(rr && rr.archived_at);
        } catch (e) { console.error("Couldn't read thread cursor:", e); }
        // This fetch deliberately does NOT mark the thread read. It
        // used to (Commit 47), as part of this same GET — which meant
        // a fetch that failed, timed out, or landed on a screen the
        // reader never actually looked at still erased the unread
        // state, permanently: nothing anywhere could give it back.
        // The cursor now advances only when the client posts
        // mark-thread-read after the messages have loaded and rendered
        // (see that action below), so a failed or abandoned open
        // leaves last_read_at exactly where it was.
        const threadRow = await env.DB.prepare("SELECT id, kind, name FROM threads WHERE id = ?").bind(threadId).first();
        if (!threadRow) return errRes("That conversation no longer exists.", 404, "not_found", cors);
        // last_read_at rides along per participant so a DM can report
        // "Seen" on the read side's own last message — see otherLastReadAt
        // below. Groups get per-member lastReadAt on the members array
        // instead, so the client can render "Seen by N".
        /* Commit 100 — `u.email` and a raw `u.affiliation` used to be
           selected here and sent to the other participant's browser, where
           the Inbox printed them under the conversation title:
           "alice@utk.edu · University of Tennessee". Two problems.

           The email is the serious one. Nothing in this product asks you to
           share your email address with the people you talk to, and nobody
           agreed to it — opening a DM handed over a real, permanent contact
           address. It is also the exact identifier that makes a scraped
           user base worth something. It is not selected any more, so it
           cannot be printed by accident later.

           The affiliation was sent unconditionally, ignoring
           show_affiliation, so a person who had hidden their institution on
           their profile still leaked it to anyone who opened a conversation
           with them. A privacy switch with a hole in it is worse than no
           switch, because the person believes it holds.

           `username` stays: it is the public handle, it is how you found
           this person, and it is what disambiguates two people with the
           same display name. */
        const participantRows = await env.DB.prepare(
          `SELECT u.id, u.name, u.username, u.affiliation, u.show_affiliation, u.last_active_at, tp.last_read_at FROM thread_participants tp
           JOIN users u ON u.id = tp.user_id
           WHERE tp.thread_id = ?`
        ).bind(threadId).all();
        const participants = participantRows.results || [];
        const byId = new Map(participants.map((p) => [p.id, p]));
        const displayNameFor = (p) => (p ? (p.name || p.username || "Someone") : "Someone");
        let name = threadRow.name;
        let otherId = null;
        let otherUsername = null;
        let otherAffiliation = null;
        let otherLastReadAt = null;
        let otherLastActiveAt = null;
        if (threadRow.kind === "dm") {
          const other = participants.find((p) => p.id !== user.id);
          // Presence is read for every DM, named or not: a group
          // renamed into a DM-shaped title is impossible, but an
          // unnamed DM is the common case and it needs the heartbeat
          // exactly as much as a named one does.
          otherLastActiveAt = other && other.last_active_at ? toEpochMs(other.last_active_at) : null;
          // The other person is named for every DM, not only an unnamed
          // one. A named DM used to return no otherId at all, which also
          // made its blocked flag read false whatever the block rows said.
          otherId = other?.id || null;
          otherUsername = other?.username || null;
          otherAffiliation = other && other.show_affiliation !== 0 ? (other.affiliation || null) : null;
          otherLastReadAt = other ? toEpochMs(other.last_read_at) : null;
          if (!name) name = other ? displayNameFor(other) : "Conversation";
        }
        // Commit 48: same "either direction blocks" flag as the inbox list
        // (see isBlockedPair above) — this is what the Inbox composer and
        // Huddle button gate on once a conversation is actually open.
        // Direction rides beside it, as in the inbox list.
        const { blocked, blockedByMe, blockedByThem } = await blockDirections(env, user.id, otherId);
        // Every message's sender is guaranteed to be a thread participant
        // (send-message enforces that on the way in), so the participant
        // rows already fetched above double as the sender-lookup table —
        // no extra per-message query needed for the "who said this" label.
        //
        // Newest-first with a hard cap: an unbounded ASC fetch turns one
        // very active conversation into a multi-megabyte response. The cap
        // is generous — ordinary threads never notice it — and `truncated`
        // tells the client when it bit, instead of silently dropping the
        // oldest messages.
        const MAX_THREAD_MESSAGES = 1000;
        // Cursor pagination for history: `before` (epoch ms) plus
        // `before_id` fetch the page of messages older than the oldest
        // one the client already holds, so a long conversation's past
        // is reachable instead of silently capped at the newest 1000.
        const beforeTs = Number(url.searchParams.get("before")) || null;
        const beforeId = url.searchParams.get("before_id") || null;
        const messageRows = beforeTs
          ? await env.DB.prepare(
              "SELECT id, sender_id, text, attachment_title, attachment_kind, attachment_data, attachment_url, attachment_meta, created_at, msg_kind, sender_device_id, envelope_version, client_msg_id FROM messages WHERE thread_id = ? AND (created_at < ? OR (created_at = ? AND id < ?)) ORDER BY created_at DESC, id DESC LIMIT ?"
            ).bind(threadId, beforeTs, beforeTs, beforeId || "", MAX_THREAD_MESSAGES + 1).all()
          : await env.DB.prepare(
              "SELECT id, sender_id, text, attachment_title, attachment_kind, attachment_data, attachment_url, attachment_meta, created_at, msg_kind, sender_device_id, envelope_version, client_msg_id FROM messages WHERE thread_id = ? ORDER BY created_at DESC LIMIT ?"
            ).bind(threadId, MAX_THREAD_MESSAGES + 1).all();
        const fetchedMessages = messageRows.results || [];
        const truncated = fetchedMessages.length > MAX_THREAD_MESSAGES;
        const includeAttachmentData = url.searchParams.get("full") === "1";
        // E2EE Phase 1 — the thread's encryption flag rides along so the
        // client knows whether to run the decrypt pipeline. Ciphertext
        // passes through untouched: the server stores and returns it, and
        // never interprets it.
        const e2eeRow = await env.DB.prepare(
          "SELECT protocol, encrypted_since FROM e2ee_threads WHERE thread_id = ?"
        ).bind(threadId).first();
        const messages = fetchedMessages.slice(0, MAX_THREAD_MESSAGES).reverse().map((m) => ({
          id: m.id,
          senderId: m.sender_id,
          mine: m.sender_id === user.id,
          text: m.text,
          attachmentTitle: m.attachment_title || null,
          attachmentKind: m.attachment_kind || null,
          attachmentData: includeAttachmentData ? (m.attachment_data || null) : null,
          attachmentHasData: !!m.attachment_data,
          attachmentUrl: m.attachment_url || null,
          attachmentMeta: (() => { try { return m.attachment_meta ? JSON.parse(m.attachment_meta) : null; } catch { return null; } })(),
          createdAt: toEpochMs(m.created_at),
          who: displayNameFor(byId.get(m.sender_id)),
          msgKind: m.msg_kind || "plaintext-legacy",
          senderDeviceId: m.sender_device_id || null,
          envelopeVersion: m.envelope_version || 1,
          // The sender's idempotency key, echoed so the client can
          // reconcile an optimistic row whose send response was lost
          // against the server row that actually landed (see the
          // client_msg_id note at ensureMessageClientKey). Only the
          // sender's own client ever acts on it; it names no content.
          clientMsgId: m.client_msg_id || null,
        }));
        // Shared shelf counts, taken over the whole thread rather
        // than the page of messages above. The client only ever
        // holds the newest page (plus whatever history it paged in),
        // so counting on the client quietly understated any long
        // conversation. One grouped count here covers every message
        // the thread has ever exchanged. Keys match the client's
        // attachment kinds: paper, image, audio (voice notes).
        const sharedRows = await env.DB.prepare(
          "SELECT attachment_kind, COUNT(*) AS n FROM messages WHERE thread_id = ? AND attachment_kind IS NOT NULL AND attachment_kind != '' GROUP BY attachment_kind"
        ).bind(threadId).all();
        const sharedCounts = { paper: 0, image: 0, audio: 0 };
        for (const r of sharedRows.results || []) {
          if (sharedCounts[r.attachment_kind] != null) sharedCounts[r.attachment_kind] = r.n || 0;
        }
        return new Response(JSON.stringify({
          ok: true,
          id: threadRow.id,
          kind: threadRow.kind,
          name: name || "Conversation",
          memberCount: participants.length,
          // Group member roster — the client renders the member list and
          // per-message sender labels from this. DMs don't need it (the
          // peer is identified by otherId/otherUsername already).
          members: participants.map((p) => ({
            id: p.id,
            name: displayNameFor(p),
            username: p.username || null,
            mine: p.id === user.id,
            // Group read receipts: each member's last_read_at lets the
            // client compute "Seen by N" on your messages. DMs use
            // otherLastReadAt instead (single peer, simpler contract).
            lastReadAt: toEpochMs(p.last_read_at),
          })),
          otherId,
          otherUsername,
          otherAffiliation,
          otherLastReadAt,
          otherLastActiveAt,
          pinned: myPinned,
          muted: myMuted,
          archived: myArchived,
          blocked,
          blockedByMe,
          blockedByThem,
          encrypted: !!e2eeRow,
          e2eeProtocol: e2eeRow ? e2eeRow.protocol : null,
          messages,
          truncated,
          hasMore: truncated,
          readBefore,
          sharedCounts,
        }), { status: 200, headers: cors });
      }
      if (resource === "attachment") {
        const threadId = safeId(url.searchParams.get("thread_id"));
        const messageId = safeId(url.searchParams.get("message_id"));
        if (!threadId || !messageId) return errRes("Missing thread or message.", 400, "missing_id", cors);
        const membership = await env.DB.prepare(
          "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
        ).bind(threadId, user.id).first();
        if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
        const row = await env.DB.prepare(
          "SELECT id, attachment_kind, attachment_data, attachment_title FROM messages WHERE thread_id = ? AND id = ?"
        ).bind(threadId, messageId).first();
        if (!row) return errRes("That message no longer exists.", 404, "not_found", cors);
        return okRes({ id: row.id, attachmentKind: row.attachment_kind || null, attachmentTitle: row.attachment_title || null, attachmentData: row.attachment_data || null }, 200, cors);
      }
      // Message content search across the caller's own conversations.
      //
      // The conversation list search matched names only, so a reader
      // who remembered a sentence (or a line of a voice note
      // transcript) had no way back to it. This searches message text,
      // attachment titles, and attachment metadata — the transcript
      // of a voice note lives in attachment_meta, which is what makes
      // voice notes findable here.
      //
      // The encryption boundary is absolute. A thread in e2ee_threads
      // is excluded outright: the rows the server holds for it are
      // ciphertext, so a text match would be meaningless, and running
      // the query over ciphertext at all would pretend otherwise.
      // Cipher rows are excluded a second time by msg_kind, in case a
      // cipher row ever sits in a thread the e2ee_threads row does
      // not cover. Encrypted conversations are counted and reported
      // as `encryptedExcluded` so the client can say plainly that
      // they are searched only on the device, while open — never that
      // they were searched here. Only the caller's own threads are
      // ever in scope: membership comes from thread_participants.
      if (resource === "search-messages") {
        const q = (url.searchParams.get("q") || "").trim().slice(0, 80);
        if (q.length < 2) return okRes({ results: [], encryptedExcluded: 0 }, 200, cors);
        const myRows = await env.DB.prepare(
          `SELECT t.id, t.kind, t.name FROM threads t
           JOIN thread_participants tp ON tp.thread_id = t.id
           WHERE tp.user_id = ?`
        ).bind(user.id).all();
        const myThreads = myRows.results || [];
        if (myThreads.length === 0) return okRes({ results: [], encryptedExcluded: 0 }, 200, cors);
        const myIds = myThreads.map((t) => t.id);
        const idPlaceholders = myIds.map(() => "?").join(",");
        const encRows = await env.DB.prepare(
          `SELECT thread_id FROM e2ee_threads WHERE thread_id IN (${idPlaceholders})`
        ).bind(...myIds).all();
        const encryptedSet = new Set((encRows.results || []).map((r) => r.thread_id));
        const searchableIds = myIds.filter((id) => !encryptedSet.has(id));
        let found = [];
        if (searchableIds.length > 0) {
          // The needle is escaped so a reader searching for "100%"
          // finds the literal text, not every message ever written.
          const like = "%" + q.toLowerCase().replace(/[\\%_]/g, (c) => "\\" + c) + "%";
          const searchPlaceholders = searchableIds.map(() => "?").join(",");
          const mRows = await env.DB.prepare(
            `SELECT id, thread_id, sender_id, text, attachment_title, attachment_meta, created_at FROM messages
             WHERE thread_id IN (${searchPlaceholders}) AND COALESCE(msg_kind, '') != 'cipher'
             AND (LOWER(COALESCE(text, '')) LIKE ? ESCAPE '\\'
               OR LOWER(COALESCE(attachment_title, '')) LIKE ? ESCAPE '\\'
               OR LOWER(COALESCE(attachment_meta, '')) LIKE ? ESCAPE '\\')
             ORDER BY created_at DESC LIMIT 60`
          ).bind(...searchableIds, like, like, like).all();
          found = mRows.results || [];
        }
        // Display names: a named thread names itself; a DM takes the
        // other participant's name, the same rule the inbox list
        // uses. Names are identity, not content — resolving them here
        // reveals nothing about any message.
        const nameByThread = new Map(myThreads.map((t) => [t.id, t.name || null]));
        const dmIds = [...new Set(found.filter((m) => !nameByThread.get(m.thread_id)).map((m) => m.thread_id))];
        if (dmIds.length > 0) {
          const dmPlaceholders = dmIds.map(() => "?").join(",");
          const otherRows = await env.DB.prepare(
            `SELECT tp.thread_id, u.name, u.username FROM thread_participants tp
             JOIN users u ON u.id = tp.user_id
             WHERE tp.thread_id IN (${dmPlaceholders}) AND tp.user_id != ?`
          ).bind(...dmIds, user.id).all();
          for (const r of otherRows.results || []) {
            if (!nameByThread.get(r.thread_id)) nameByThread.set(r.thread_id, r.name || r.username || null);
          }
        }
        const kindByThread = new Map(myThreads.map((t) => [t.id, t.kind]));
        const needle = q.toLowerCase();
        const snippetFor = (m) => {
          // Say where the match lived and show the words around it:
          // a hit inside a voice note transcript is labeled as one,
          // so the reader knows what they are looking at.
          const candidates = [{ in: "text", body: m.text || "" }];
          let meta = null;
          try {
            meta = m.attachment_meta ? JSON.parse(m.attachment_meta) : null;
          } catch { meta = null; }
          const transcript = meta && typeof meta.transcript === "string" ? meta.transcript : null;
          if (transcript) candidates.push({ in: "transcript", body: transcript });
          if (m.attachment_title) candidates.push({ in: "attachment", body: m.attachment_title });
          // The SQL above also matches the whole metadata blob, so a
          // hit can live in a field past the transcript, like a paper
          // DOI or journal. Those fields are candidates too, labeled
          // attachment, or the fallback below would show the message
          // text and claim the match was there when it never was.
          if (meta && typeof meta === "object" && !Array.isArray(meta)) {
            for (const [field, value] of Object.entries(meta)) {
              if (field === "transcript") continue;
              if (typeof value === "string" && value) candidates.push({ in: "attachment", body: value });
              else if (typeof value === "number" || typeof value === "boolean") candidates.push({ in: "attachment", body: String(value) });
            }
          }
          for (const c of candidates) {
            const idx = c.body.toLowerCase().indexOf(needle);
            if (idx === -1) continue;
            const start = Math.max(0, idx - 50);
            const slice = c.body.slice(start, start + 150).replace(/\s+/g, " ").trim();
            return { matchedIn: c.in, snippet: (start > 0 ? "…" : "") + slice + (start + 150 < c.body.length ? "…" : "") };
          }
          // The match lived somewhere no candidate can show, like a
          // metadata key name or a legacy row whose metadata no
          // longer parses. Say attachment and show the title. Never
          // label it text, because the text did not match.
          return { matchedIn: "attachment", snippet: (m.attachment_title || "Attachment").slice(0, 150).replace(/\s+/g, " ").trim() };
        };
        const results = found.map((m) => {
          const s = snippetFor(m);
          return {
            threadId: m.thread_id,
            threadName: nameByThread.get(m.thread_id) || "Conversation",
            kind: kindByThread.get(m.thread_id) || "dm",
            messageId: m.id,
            senderId: m.sender_id,
            mine: m.sender_id === user.id,
            snippet: s.snippet,
            matchedIn: s.matchedIn,
            createdAt: toEpochMs(m.created_at),
          };
        });
        return okRes({ results, encryptedExcluded: encryptedSet.size }, 200, cors);
      }
      // Find People / the network directory. This used to be a hardcoded
      // MOCK_RESEARCHERS array in the frontend labeled "Preview — sample
      // results" — this is what makes it search real accounts. Same
      // public/private column split as `profile` above: username, name,
      // affiliation, and a computed follower count are fair game; email
      // never leaves a user's own profile fetch. `q` needs 2+ characters so
      // an empty or single-character box doesn't scan every account on each
      // keystroke.
      /* ══════════════════════════════════════════════════════════════
         Commit 100 — Find People, rebuilt around one rule: you find a
         person because you already know something about them, never by
         being handed a list.

         What this endpoint used to do, all of which is now gone:

         1. An empty query returned 20 accounts ordered by followers and
            last_login_at. Opening the tab handed any signed-in user a
            roster. Commit 57 added that deliberately, to solve "a social
            network that shows you nobody until you can name somebody has
            no way in" — a real problem, but the fix was to publish a
            directory, and the cost of that is borne by people who never
            asked to be in one. The founder card (below) solves the same
            cold-start problem without listing anyone else.

         2. It matched `u.email_lower LIKE '%q%'`. Email was never returned,
            but matching on it is the leak: type "@utk.edu" and you get
            everyone at that domain; type a guessed address and the presence
            or absence of a result confirms whether that person has an
            account. That is an email-enumeration oracle, and it was the
            most serious hole in this file. Gone entirely — email is not a
            search key.

         3. It matched `u.affiliation LIKE '%q%'`, and returned a `hubs`
            aggregation: every distinct institution with a headcount. Paired
            with the `hub` resource (deleted below), which returned up to 100
            named accounts for any affiliation string, that made the whole
            user base walkable institution by institution. Reported directly:
            "if I go to find people, it shows up University of Tennessee. I
            should not be able to view the people at University of Tennessee.
            That is not safe." It is not. An institution is not a profile and
            it is not a place you can browse.

         What remains: a match on name, username, or the research
         interests a member chose to publish, from accounts that have not
         opted out, rate limited so the remaining surface cannot be walked
         at speed. Email and affiliation are still never search keys.
         ══════════════════════════════════════════════════════════════ */
      if (resource === "search-users") {
        // Huge audit bug 1: the UI tells people to search with the at
        // sign, and usernames are stored without one, so the sign is
        // stripped here the same way update profile strips it.
        const q = normalizePeopleQuery(url.searchParams.get("q") || "");

        // No query, no people. This endpoint has no browse mode. The founder
        // card is still assembled below, because it is one named account
        // that has explicitly volunteered to be contacted — not a sample of
        // other people's.
        if (q.length < 2) {
          return okRes({ items: [], founder: await founderCard(env, user) }, 200, cors);
        }

        // Commit 100 — a search endpoint that returns real accounts is a
        // scraping target by definition. Two characters at a time, 20 rows a
        // shot, an attacker walks the alphabet; the limit is what makes that
        // cost real. Keyed to the account, not the IP, because the endpoint
        // already requires a session — so the budget follows whoever is
        // actually spending it.
        if (!(await checkRateLimit(env, `usersearch:${user.id}`, 30, 60000))) {
          return errRes("You're searching very quickly. Give it a few seconds.", 429, "rate_limited", { ...cors, "Retry-After": "20" });
        }

        // Candidate pass, deliberately wider than the old single
        // substring: the full query, or any one query token, may hit the
        // handle, the name, or the published research interests. The
        // ranking pass below (peopleSearchRank) then decides which of
        // these candidates truly match and in what order, so a reversed
        // name or a surname initial can match without the loose
        // candidates crowding out the person who was meant. The privacy
        // shape is unchanged: opted out accounts and blocked pairs are
        // excluded in the query, and email and affiliation are never
        // matched against.
        const qTokens = [...new Set(peopleTokens(q.toLowerCase()))].slice(0, 4);
        // One letter tokens stay out of the candidate LIKE terms
        // whenever a longer term can carry the search. A surname
        // initial matches a crowd, and that crowd used to fill the
        // unordered candidate cut below before the person named by
        // the longer token ever reached ranking, so a first name
        // plus surname initial found nobody. Ranking still sees the
        // initial and still matches on it. When every token is one
        // letter there is no longer term, so the initials stay and
        // the ordering below carries the cut instead.
        const longTokens = qTokens.filter((t) => t.length >= 2);
        const likeTerms = [...new Set([q, ...(longTokens.length ? longTokens : qTokens)])].filter((t) => t.length >= 1);
        const likeClauses = [];
        const likeBinds = [];
        for (const term of likeTerms) {
          const lk = "%" + escapeLikeWildcards(term) + "%";
          likeClauses.push("(u.username LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\' OR u.interests LIKE ? ESCAPE '\\')");
          likeBinds.push(lk, lk, lk);
        }
        // Exact and prefix hits sort ahead of the candidate cut, so
        // the limit can only drop loose token matches, never the
        // person the query names outright.
        const qPrefix = escapeLikeWildcards(q.toLowerCase()) + "%";
        const qContains = "%" + escapeLikeWildcards(q.toLowerCase()) + "%";
        const rows = await env.DB.prepare(
          `SELECT u.id, u.username, u.name, u.affiliation, u.show_affiliation, u.degree, u.grad_year, u.plan,
                  u.avatar_base64, u.interests,
                  (SELECT COUNT(*) FROM follows f2 WHERE f2.following_id = u.id) AS followers,
                  EXISTS(SELECT 1 FROM follows f3 WHERE f3.follower_id = ? AND f3.following_id = u.id) AS is_following
           FROM users u
           WHERE u.id != ?
             AND COALESCE(u.discoverable, 1) = 1
             AND (${likeClauses.join(" OR ")})
             AND NOT EXISTS (
               SELECT 1 FROM user_blocks b
               WHERE (b.blocker_id = u.id AND b.blocked_id = ?)
                  OR (b.blocker_id = ? AND b.blocked_id = u.id)
             )
           ORDER BY CASE
             WHEN LOWER(u.username) = LOWER(?) THEN 0
             WHEN LOWER(u.username) LIKE ? ESCAPE '\\' OR LOWER(u.name) LIKE ? ESCAPE '\\' THEN 1
             WHEN LOWER(u.username) LIKE ? ESCAPE '\\' OR LOWER(u.name) LIKE ? ESCAPE '\\' THEN 2
             ELSE 3 END, u.name, u.username
           LIMIT 200`
        ).bind(user.id, user.id, ...likeBinds, user.id, user.id, q, qPrefix, qPrefix, qContains, qContains).all();

        const ranked = [];
        for (const r of (rows.results || [])) {
          let interestList = [];
          if (r.interests) {
            try {
              const parsed = JSON.parse(r.interests);
              if (Array.isArray(parsed)) interestList = parsed.filter((v) => typeof v === "string").slice(0, 8);
            } catch { /* keep the empty list */ }
          }
          const verdict = peopleSearchRank({ username: r.username, name: r.name, interests: interestList }, q);
          if (verdict) ranked.push({ row: r, interestList, rank: verdict.rank, matchedInterest: verdict.matchedInterest });
        }
        // Huge audit bug 10: relevance first. Exact handle, then prefix,
        // then whole word, then token match, then interest, then plain
        // substring. Name breaks ties. Follower count no longer orders
        // the results at all.
        ranked.sort((a, b) => (a.rank - b.rank)
          || String(a.row.name || a.row.username || "").localeCompare(String(b.row.name || b.row.username || "")));
        const top = ranked.slice(0, 20);

        // Verification badges ride along on search results (one query for
        // all rows, not N+1): a checkmark that only appears on the profile
        // teaches people that search results cannot be trusted.
        const badgeMap = {};
        const foundIds = top.map((x) => x.row.id);
        if (foundIds.length) {
          const badgeRows = await env.DB.prepare(
            `SELECT user_id, badge_type FROM accolades WHERE user_id IN (${foundIds.map(() => "?").join(",")})`
          ).bind(...foundIds).all();
          for (const b of (badgeRows.results || [])) {
            (badgeMap[b.user_id] = badgeMap[b.user_id] || []).push(b.badge_type);
          }
        }

        const items = [];
        for (const x of top) {
          const r = x.row;
          items.push({
            id: r.id,
            username: r.username,
            name: r.name || r.username || "Researcher",
            // Honoured here as well as on the profile: a search result that
            // shows the institution of someone who hid it would hand back
            // exactly the field they chose to withhold.
            affiliation: (r.show_affiliation === 0 ? "" : (r.affiliation || "")),
            degree: r.degree || null,
            gradYear: r.grad_year || null,
            // Huge audit bug 9: rows carry the real avatar and the
            // published interests, so a person can be recognised in the
            // surface built for recognising them.
            avatar_base64: r.avatar_base64 || null,
            interests: x.interestList,
            matchedInterest: x.matchedInterest,
            followers: r.followers || 0,
            following: !!r.is_following,
            isPro: r.plan === "pro",
            badges: badgeMap[r.id] || [],
            // Huge audit bug 11: the row carries the same server side
            // message permission the public profile uses, so the Message
            // button can be honest before it is clicked.
            canMessage: await mayStartConversation(env, user.id, r.id),
          });
        }

        return okRes({ items, founder: await founderCard(env, user) }, 200, cors);
      }

      /* Commit 100 — the `hub` resource is deleted, not disabled.

         It took an affiliation string and returned up to 100 accounts at
         that institution: id, username, display name, degree, graduation
         year, follower count. No rate limit, and the institution strings to
         feed it were published by search-users' own `hubs` list, so the two
         together were a complete enumeration path over the user base.

         There is no privacy flag that makes an institutional roster safe,
         which is why this is a deletion rather than a `discoverable` filter:
         the feature IS the exposure. A request for it now 404s like any
         other unknown resource, and InstitutionModal is gone from the
         frontend. */

      if (resource === "history") {
        // The pull returns at least what replace all accepts (H1).
        // A smaller LIMIT here handed the client a truncated list,
        // and the next whole list push made that truncation the
        // account truth, deleting the rest on an ordinary edit.
        const rows = await env.DB.prepare(
          "SELECT id, title, turns_json, created_at, updated_at FROM user_history WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?"
        ).bind(user.id, MAX_HISTORY_PER_USER).all();
        const items = (rows.results || []).map((r) => {
          // turns_json actually holds { turns, allSources, templatePlan,
          // kept, lastOpened } — see the "history"/"replace-all" write
          // path below. Named for the original column purpose; kept
          // as-is rather than adding a migration for a rename that
          // doesn't change behavior.
          let blob = { turns: [], allSources: [], templatePlan: null };
          try { blob = JSON.parse(r.turns_json); } catch (cbErr) { console.error("[Cerebrum] data.js if: blob = JSON.parse(r.turns_json); }:", cbErr); }
          // A legacy or corrupt row coerces on read too (L1): the
          // client calls array methods on turns and allSources, so
          // one non array value must never reach it.
          if (!blob || typeof blob !== "object" || Array.isArray(blob)) blob = {};
          return {
            id: r.id,
            title: r.title,
            turns: Array.isArray(blob.turns) ? blob.turns : [],
            allSources: Array.isArray(blob.allSources) ? blob.allSources : [],
            templatePlan: cleanTemplatePlan(blob.templatePlan),
            kept: cleanHistoryKept(blob.kept),
            lastOpened: cleanHistoryLastOpened(blob.lastOpened),
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          };
        });
        return okRes({ items, revision: await getSyncRevision(env, user.id, "history") }, 200, cors);
      }
      // There is no server history search endpoint (M6). The branch
      // that used to sit here was unreachable dead code inside the
      // GET block, reading POST only variables after the plain
      // history branch had already returned. Search runs over the
      // list already on the device, so a POST history search falls
      // through to the unknown action answer below.
      // Evidence maps (Flowchart Studio). Same shape the client keeps in
      // localStorage: { id, title, nodes, edges, sources, direction,
      // updatedAt }. The blob holds { nodes, edges, sources, direction };
      // title is its own column for cheap listing. Sources ride along so
      // a reopened diagram keeps the papers its evidence steps cite,
      // exactly as saved (huge audit Bug 3, 2026 10 23).
      if (resource === "flowcharts") {
        await ensureFlowchartTable(env);
        await seedKnownChartIds(env, user.id);
        const rows = await env.DB.prepare(
          "SELECT id, title, chart_json, created_at, updated_at FROM user_flowcharts WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?"
        ).bind(user.id, MAX_FLOWCHARTS_PER_USER).all();
        const items = (rows.results || []).map((r) => {
          let blob = { nodes: [], edges: [] };
          try { blob = JSON.parse(r.chart_json); } catch (cbErr) { console.error("[Cerebrum] data.js if: blob = JSON.parse(r.chart_json); }:", cbErr); }
          return {
            id: r.id,
            title: r.title || "Untitled evidence map",
            nodes: Array.isArray(blob.nodes) ? blob.nodes : [],
            edges: Array.isArray(blob.edges) ? blob.edges : [],
            sources: Array.isArray(blob.sources) ? blob.sources : [],
            direction: blob.direction === "across" ? "across" : "down",
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          };
        });
        return okRes({ items, revision: await getSyncRevision(env, user.id, "flowcharts") }, 200, cors);
      }
      // Commit 65 — the watchlist. This is the retention mechanic, and it
      // is deliberately the honest version of one.
      //
      // The research behind it (arXiv 2511.18013, "Save, Revisit, Retain")
      // found that saving is the strongest single predictor of a user
      // coming back, but that it is the REVISIT of a saved thing — not the
      // save — that correlates with sustained activity a month out. So the
      // job of this endpoint is not to manufacture a reason to return; it
      // is to surface a real one. `newCount` below is a live hit count from
      // Europe PMC for literature indexed since the user last looked at
      // that topic. If no new papers exist, the number is 0 and the UI says
      // nothing. A badge in Cerebrum always means literature that actually
      // exists.
      if (resource === "watchlist") {
        const rows = await env.DB.prepare(
          "SELECT id, topic, created_at, last_seen_at, last_count FROM watched_topics WHERE user_id = ? ORDER BY created_at DESC LIMIT 40"
        ).bind(user.id).all();
        const watched = rows.results || [];
        // Only the most recent dozen get a live count: each one is a
        // network round trip, and a 40-topic watchlist would otherwise turn
        // one page load into 40 upstream requests. The rest render from
        // last_count (the number as of the last time it was checked),
        // which is honest — it was true when it was measured.
        const LIVE = 12;
        const counted = await Promise.all(watched.slice(0, LIVE).map(async (w) => {
          const n = await countNewSince(w.topic, toEpochMs(w.last_seen_at));
          return { ...w, live: n };
        }));
        const out = [];
        for (const w of counted) {
          const newCount = w.live == null ? (w.last_count || 0) : w.live;
          if (w.live != null && w.live !== w.last_count) {
            // Cache the fresh number so the next render has something true
            // to fall back on if Europe PMC is unreachable.
            try {
              await env.DB.prepare("UPDATE watched_topics SET last_count = ? WHERE id = ? AND user_id = ?").bind(w.live, w.id, user.id).run();
            } catch (cbErr) { console.error("[Cerebrum] data.js if: await env.DB.prepare('UPDATE watched_topics SET last_count = ? WHERE i:", cbErr); }
          }
          out.push({
            id: w.id, topic: w.topic, createdAt: toEpochMs(w.created_at),
            lastSeenAt: toEpochMs(w.last_seen_at), newCount,
            live: w.live != null,
          });
        }
        for (const w of watched.slice(LIVE)) {
          out.push({
            id: w.id, topic: w.topic, createdAt: toEpochMs(w.created_at),
            lastSeenAt: toEpochMs(w.last_seen_at), newCount: w.last_count || 0,
            live: false,
          });
        }
        const totalNew = out.reduce((s, w) => s + (w.newCount || 0), 0);
        return okRes({ items: out, totalNew }, 200, cors);
      }
      // Commit 69 — milestones.
      //
      // The honest version of achievements. Every milestone below is
      // computed from a real count in this database at request time —
      // sources you actually saved, topics you actually watch, people you
      // actually follow. Nothing is awarded for opening the app, for
      // consecutive days, or for any behaviour whose only value is that it
      // looks like engagement. If a number here is 12, there are twelve
      // rows.
      //
      // Progress toward the NEXT milestone is returned alongside the earned
      // ones, because "3 of 10" is the part that motivates; a wall of
      // locked badges with no distance marked is just a list of things you
      // don't have.
      //
      // Grants are written to `accolades` with INSERT OR IGNORE, so a
      // milestone is earned exactly once and its granted_at is the first
      // time the threshold was actually crossed.
      if (resource === "milestones") {
        const one = async (sql) => {
          try { const r = await env.DB.prepare(sql).bind(user.id).first(); return (r && r.n) || 0; }
          catch { return 0; }
        };
        const saved = await one("SELECT COUNT(*) AS n FROM user_saved_sources WHERE user_id = ?");
        const investigations = await one("SELECT COUNT(*) AS n FROM user_history WHERE user_id = ?");
        const watched = await one("SELECT COUNT(*) AS n FROM watched_topics WHERE user_id = ?");
        const following = await one("SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?");
        const collections = await one("SELECT COUNT(*) AS n FROM user_collections WHERE user_id = ?");

        const DEFS = [
          { key: "first_question", label: "First question", desc: "Ask Cerebrum something", need: 1, have: investigations, unit: "investigation" },
          { key: "ten_questions", label: "Ten investigations", desc: "Ten separate lines of enquiry", need: 10, have: investigations, unit: "investigation" },
          { key: "fifty_questions", label: "Fifty investigations", desc: "This is a research habit now", need: 50, have: investigations, unit: "investigation" },
          { key: "first_save", label: "First paper saved", desc: "Keep something worth returning to", need: 1, have: saved, unit: "paper" },
          { key: "ten_saves", label: "Ten papers saved", desc: "A reading list with weight", need: 10, have: saved, unit: "paper" },
          { key: "fifty_saves", label: "Fifty papers saved", desc: "A genuine personal library", need: 50, have: saved, unit: "paper" },
          { key: "first_collection", label: "First collection", desc: "Organize saved work by theme", need: 1, have: collections, unit: "collection" },
          { key: "first_watch", label: "First watched topic", desc: "Get told when new work lands", need: 1, have: watched, unit: "topic" },
          { key: "five_watches", label: "Five watched topics", desc: "A field of view, not a question", need: 5, have: watched, unit: "topic" },
          { key: "first_follow", label: "First researcher followed", desc: "Cerebrum has people in it too", need: 1, have: following, unit: "researcher" },
        ];

        // Grant anything newly crossed. INSERT OR IGNORE means the first
        // crossing keeps its timestamp forever, even if the count later
        // drops because something was deleted — you did do it.
        const earnedNow = DEFS.filter((d) => d.have >= d.need);
        for (const d of earnedNow) {
          try {
            await env.DB.prepare(
              "INSERT OR IGNORE INTO accolades (id, user_id, badge_type, granted_at) VALUES (?, ?, ?, ?)"
            ).bind(newId("acc"), user.id, d.key, Date.now()).run();
          } catch (cbErr) { console.error("[Cerebrum] data.js for: await env.DB.prepare(:", cbErr); }
        }
        const heldRows = await env.DB.prepare(
          "SELECT badge_type, granted_at FROM accolades WHERE user_id = ?"
        ).bind(user.id).all();
        const held = new Map((heldRows.results || []).map((r) => [r.badge_type, r.granted_at]));

        const items = DEFS.map((d) => ({
          key: d.key, label: d.label, desc: d.desc,
          need: d.need, have: Math.min(d.have, d.need), unit: d.unit,
          earned: held.has(d.key),
          earnedAt: held.has(d.key) ? toEpochMs(held.get(d.key)) : null,
        }));
        // The single most useful thing to show: the nearest unearned
        // milestone with real distance to it.
        const next = items
          .filter((i) => !i.earned)
          .sort((a2, b2) => (b2.have / b2.need) - (a2.have / a2.need))[0] || null;
        return new Response(JSON.stringify({
          ok: true,
          items,
          next,
          earnedCount: items.filter((i) => i.earned).length,
          total: items.length,
          // early_adopter is granted at signup by auth.js and isn't a
          // milestone anyone can work toward, so it is reported separately
          // rather than padding the count.
          earlyAdopter: held.has("early_adopter"),
        }), { status: 200, headers: cors });
      }

      // Commit 75 — why the founder badge isn't showing, answered in the
      // app instead of over a screenshot.
      //
      // The badge depends on a Cloudflare environment variable, and an
      // environment variable is NOT part of a git push — which is exactly
      // the failure this endpoint exists to make visible. It reports
      // whether FOUNDER_EMAIL is set at all, whether a user row matches it,
      // and (masked) what this account's own email actually is, so a
      // mismatched address is obvious at a glance rather than being
      // guessed at.
      if (resource === "founder-status") {
        const configured = !!(env.FOUNDER_EMAIL || "").trim();
        const mask = (e) => {
          const str = String(e || "");
          const at = str.indexOf("@");
          if (at < 1) return str ? "(set)" : "";
          const name = str.slice(0, at);
          return name.slice(0, 2) + "•".repeat(Math.max(1, name.length - 2)) + str.slice(at);
        };
        const me = await env.DB.prepare("SELECT email, email_lower FROM users WHERE id = ?").bind(user.id).first();
        const myEmail = ((me && (me.email_lower || me.email)) || "").toLowerCase();
        const target = (env.FOUNDER_EMAIL || "").trim().toLowerCase();
        const youAreFounder = !!(configured && myEmail && myEmail === target);

        /* This resource is a setup aid for the operator, and it was answering
         * everyone. Any signed-in account learned the founder's username (or
         * raw user id) and a mask that preserves the entire email domain —
         * config.js goes to real lengths to gate exactly this disclosure
         * behind the founder account, and this endpoint handed it out.
         *
         * Non-founders now learn only whether owner verification is
         * configured at all, which is what the UI needs to decide whether to
         * show a "not set up" hint, and nothing about who the owner is. */
        if (!youAreFounder) {
          return new Response(JSON.stringify({
            ok: true,
            configured,
            youAreFounder: false,
          }), { status: 200, headers: cors });
        }
        return new Response(JSON.stringify({
          ok: true,
          configured,
          configuredValue: configured ? mask(target) : null,
          yourEmail: mask(myEmail),
          youAreFounder: true,
        }), { status: 200, headers: cors });
      }

      return errRes("Unknown resource.", 400, "bad_request", cors);
    }

    if (request.method !== "POST") {
      return errRes("Method not allowed.", 405, "method_not_allowed", cors);
    }

    // Bounded body parse (see MAX_BODY_BYTES above): an unbounded
    // request.json() would buffer a body of any size into worker memory.
    // Malformed JSON gets an explicit 400 here instead of silently becoming
    // {} and failing later as a confusing "missing field" error.
    const parsedBody = await readJsonBody(request, cors, MAX_BODY_BYTES);
    if (!parsedBody.ok) return parsedBody.response;
    const body = parsedBody.body;
    const resource = body && body.resource;
    const action = body && body.action;

    /* Nuance #25 — Private Vault / E2EE endpoints get their own limiter.
     * These move key material and encrypted blobs; they previously shared
     * the generic per-IP data budget, so one chatty vault sync could eat
     * the budget — or one abusive client could hammer key endpoints inside
     * it. Per-USER burst (12/10s) + sustained (60/min) windows, with
     * Retry-After on 429 like every other limiter in this codebase. */
    if (typeof action === "string" && (action.startsWith("zk-") || action.startsWith("e2ee-"))) {
      const vaultKey = `vault:${user.id}`;
      const sustainedOk = await checkRateLimit(env, vaultKey, 60, 60000);
      const burstOk = sustainedOk ? await checkRateLimit(env, vaultKey + ":burst", 12, 10000) : false;
      if (!burstOk) {
        return errRes(
          "You're syncing the vault very quickly. Give it a few seconds and try again.",
          429, "rate_limited", { ...cors, "Retry-After": sustainedOk ? "10" : "30" }
        );
      }
    }

    // Whole-array sync used by the frontend's debounced "push local state to
    // my account" effect — simpler and more robust than diffing add/remove
    // client-side against server ids, and cheap at the scale one person's
    // saved-articles list actually reaches. Existing collection assignments
    // are preserved by id where the client still has that collectionId;
    // anything else lands uncategorized rather than erroring.
    if (resource === "saved" && action === "replace-all") {
      // Count what arrived before the cap slices it: papers past the
      // cap are skipped exactly like oversized records below, and the
      // response must say so by count so the client can tell the user
      // plainly instead of the papers vanishing at the next sign in.
      // The client list is append ordered, oldest first, so the cap
      // keeps the newest end. Slicing from the front kept the oldest
      // papers and dropped the ones just saved (item 6).
      const received = Array.isArray(body.items) ? body.items.length : 0;
      const items = Array.isArray(body.items) ? body.items.slice(-MAX_SAVED_PER_USER) : [];
      const now = Date.now();
      const validCollections = new Set(
        (await env.DB.prepare("SELECT id FROM user_collections WHERE user_id = ?").bind(user.id).all()).results?.map((r) => r.id) || []
      );
      const stmts = [env.DB.prepare("DELETE FROM user_saved_sources WHERE user_id = ?").bind(user.id)];
      let written = 0;
      for (const item of items) {
        // savedId is server row identity, minted fresh on every write
        // below. Letting a client copy ride into source_json made the
        // GET report a stale id that no longer names any row (item 5).
        const { collectionId, rating, savedId, ...source } = item || {};
        let sourceJson = JSON.stringify(source);
        if (sourceJson.length > MAX_SOURCE_JSON_LEN) {
          /* An oversized record trims its summary fields down until it
             fits instead of dropping the whole paper (item 6). The
             longer of abstract and tldr gives up the excess first, so
             both keep as much text as the limit allows. A record that
             still cannot fit with both emptied is skipped and counted. */
          const trimmed = { ...source };
          while (sourceJson.length > MAX_SOURCE_JSON_LEN) {
            const abstract = typeof trimmed.abstract === "string" ? trimmed.abstract : "";
            const tldr = typeof trimmed.tldr === "string" ? trimmed.tldr : "";
            if (!abstract && !tldr) break;
            const field = abstract.length >= tldr.length ? "abstract" : "tldr";
            const excess = sourceJson.length - MAX_SOURCE_JSON_LEN;
            const keep = Math.max(0, trimmed[field].length - excess - 16);
            trimmed[field] = trimmed[field].slice(0, keep);
            sourceJson = JSON.stringify(trimmed);
          }
          if (sourceJson.length > MAX_SOURCE_JSON_LEN) continue;
        }
        written++;
        // Rating is validated: null (unrated) or integer 1-5. Anything else
        // is dropped to null rather than rejected — a malformed rating
        // shouldn't fail the whole library sync.
        const cleanRating = (Number.isInteger(rating) && rating >= 1 && rating <= 5) ? rating : null;
        stmts.push(env.DB.prepare("INSERT INTO user_saved_sources (id, user_id, collection_id, source_json, rating, created_at) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(newId("src"), user.id, validCollections.has(collectionId) ? collectionId : null, sourceJson, cleanRating, now));
      }
      const claim = await claimSyncRevision(env, user.id, "saved", body.baseRevision);
      if (!claim.ok) return syncConflictRes(claim.revision, cors);
      // Chunked (see batchedWrites): a full-library sync is thousands
      // of statements, and one giant batch risks D1 statement/parameter
      // limits. Chunking trades the single-batch atomicity for bounded
      // batch sizes — a failed chunk leaves a partial sync, but the
      // client's debounced whole-array sync re-sends the full list on the
      // next change and heals it.
      await batchedWrites(env.DB, stmts);
      // Count what was actually written: oversized items are skipped above
      // and items past the cap never entered the loop, so the skipped
      // count is everything received that was not written. Reporting
      // items.length would claim a full sync that never happened.
      return new Response(JSON.stringify({ ok: true, count: written, skipped: received - written, revision: claim.revision }), { status: 200, headers: cors });
    }

    /* Paper ratings (Goodreads/Letterboxd-style, 1-5 stars, personal).
       Sets or clears the rating on a single saved paper. The paper must
       belong to the requesting user — otherwise 404 (not 403, to avoid
       leaking whether the ID exists for another user). */
    if (resource === "saved" && action === "set-rating") {
      // Ensure the column exists (same self-heal as the GET path).
      try {
        await env.DB.exec("ALTER TABLE user_saved_sources ADD COLUMN rating INTEGER");
      } catch (e) {
        if (!/duplicate column/i.test(String(e && e.message || e))) throw e;
      }
      const paperId = typeof body.id === "string" ? body.id.trim().slice(0, 64) : "";
      if (!paperId) return new Response(JSON.stringify({ ok: false, error: "missing id" }), { status: 400, headers: cors });
      // rating: null clears, 1-5 sets. Anything else is 400.
      const rating = body.rating;
      const cleanRating = rating === null ? null :
        (Number.isInteger(rating) && rating >= 1 && rating <= 5) ? rating : undefined;
      if (cleanRating === undefined) {
        return new Response(JSON.stringify({ ok: false, error: "rating must be null or an integer 1-5" }), { status: 400, headers: cors });
      }
      const held = await env.DB.prepare(
        "SELECT id FROM user_saved_sources WHERE id = ? AND user_id = ?"
      ).bind(paperId, user.id).first();
      if (!held) {
        return new Response(JSON.stringify({ ok: false, error: "not found" }), { status: 404, headers: cors });
      }
      const revision = await bumpSyncRevision(env, user.id, "saved");
      const result = await env.DB.prepare(
        "UPDATE user_saved_sources SET rating = ? WHERE id = ? AND user_id = ?"
      ).bind(cleanRating, paperId, user.id).run();
      if (!result.meta || result.meta.changes === 0) {
        return new Response(JSON.stringify({ ok: false, error: "not found" }), { status: 404, headers: cors });
      }
      return new Response(JSON.stringify({ ok: true, id: paperId, rating: cleanRating, revision }), { status: 200, headers: cors });
    }

    if (resource === "history" && action === "replace-all") {
      // The client list reads most recent first, so the cap keeps the
      // front of the list, which is the newest end (item 6).
      const received = Array.isArray(body.items) ? body.items.length : 0;
      const items = Array.isArray(body.items) ? body.items.slice(0, MAX_HISTORY_PER_USER) : [];
      const now = Date.now();
      const stmts = [env.DB.prepare("DELETE FROM user_history WHERE user_id = ?").bind(user.id)];
      let written = 0;
      for (const item of items) {
        // templatePlan rides in the same blob, validated by
        // cleanTemplatePlan: a malformed or oversized plan syncs as
        // null rather than stripping the whole investigation, and the
        // blob size check below still bounds the total, plan included.
        // kept and lastOpened ride the blob too (M2), and non array
        // turns and allSources coerce to empty arrays on write (L1),
        // the same shape the read path guarantees.
        const turnsJson = JSON.stringify({
          turns: Array.isArray(item?.turns) ? item.turns : [],
          allSources: Array.isArray(item?.allSources) ? item.allSources : [],
          templatePlan: cleanTemplatePlan(item?.templatePlan),
          kept: cleanHistoryKept(item?.kept),
          lastOpened: cleanHistoryLastOpened(item?.lastOpened),
        });
        // One oversized investigation skips and counts instead of
        // refusing the whole push (M5). The old 413 blocked every
        // rename, delete and new investigation behind it until the
        // big thread was deleted. Skipped joins the cap count below
        // so the response names the loss by number.
        if (turnsJson.length > MAX_TURNS_JSON_LEN) continue;
        written++;
        const title = (item?.title || "").toString().slice(0, 300);
        const ts = Number(item?.ts) || now;
        stmts.push(env.DB.prepare("INSERT INTO user_history (id, user_id, title, turns_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(newId("hist"), user.id, title, turnsJson, ts, ts));
      }
      const claim = await claimSyncRevision(env, user.id, "history", body.baseRevision);
      if (!claim.ok) return syncConflictRes(claim.revision, cors);
      // Chunked (see batchedWrites): a full-history sync is hundreds of
      // statements, and one giant batch risks D1 statement/parameter
      // limits. Chunking trades the single-batch atomicity for bounded
      // batch sizes — a failed chunk leaves a partial sync, but the
      // client's debounced whole-array sync re-sends the full list on the
      // next change and heals it.
      await batchedWrites(env.DB, stmts);
      // Count what was actually written: oversized items skip above
      // and items past the cap never entered the loop, so skipped is
      // everything received that was not written.
      return new Response(JSON.stringify({ ok: true, count: written, skipped: received - written, revision: claim.revision }), { status: 200, headers: cors });
    }

    /* Evidence maps (Flowchart Studio) — whole-array replace-all, the same
       sync shape as "saved" and "history". The client debounced push
       effect sends the full list; the table is the account copy. Node
       and edge objects are free-form (positions, labels, styles), so they
       ride as one opaque chart_json blob — same reasoning as source_json.

       The plan meter binds here, to the write itself (Dec 22 lane A,
       high 4). An incoming id the account has never held is a new
       diagram and consumes plan room in this request, whatever door
       it arrived through: studio save, workspace import, guest merge,
       or a seeded list. An id in the known ledger never meters
       again, so resaving, undoing a delete, and conflict merges are
       free. Diagrams past the plan room, past the count cap, past
       the size cap, duplicated in the list, or carrying an id
       another account holds are skipped by id and counted, never
       written and never metered, and the response names them so
       the client can say plainly what the account does not hold. */
    if (resource === "flowcharts" && action === "replace-all") {
      await ensureFlowchartTable(env);
      // The client list reads most recent first, so the cap keeps the
      // front of the list, which is the newest end (item 6).
      const received = Array.isArray(body.items) ? body.items.length : 0;
      const allItems = Array.isArray(body.items) ? body.items : [];
      const items = allItems.slice(0, MAX_FLOWCHARTS_PER_USER);
      const now = Date.now();
      const skippedIds = [];
      const sizeSkippedIds = [];
      const quotaSkippedIds = [];
      const chartIdOf = (item) =>
        typeof item?.id === "string" && item.id.trim() ? item.id.trim().slice(0, 128) : null;
      for (const item of allItems.slice(MAX_FLOWCHARTS_PER_USER)) {
        const id = chartIdOf(item);
        if (id) skippedIds.push(id);
      }
      const candidates = [];
      const seenIds = new Set();
      for (const item of items) {
        const id = chartIdOf(item) || newId("fc");
        if (seenIds.has(id)) { skippedIds.push(id); continue; }
        seenIds.add(id);
        const nodes = Array.isArray(item?.nodes) ? item.nodes : [];
        const edges = Array.isArray(item?.edges) ? item.edges : [];
        const sources = Array.isArray(item?.sources) ? item.sources : [];
        const direction = item?.direction === "across" ? "across" : "down";
        const chartJson = JSON.stringify({ nodes, edges, sources, direction });
        if (chartJson.length > MAX_CHART_JSON_LEN) {
          skippedIds.push(id);
          sizeSkippedIds.push(id);
          continue;
        }
        const title = typeof item?.title === "string" && item.title
          ? item.title.slice(0, 200)
          : Number.isFinite(item?.title) ? String(item.title).slice(0, 200)
          : "Untitled evidence map";
        const updatedAt = Number.isFinite(item?.updatedAt) ? item.updatedAt : now;
        candidates.push({ id, title, chartJson, updatedAt });
      }
      /* Claim the revision before metering or writing, so a push
         built on a stale base conflicts with nothing spent and
         nothing deleted. */
      const claim = await claimSyncRevision(env, user.id, "flowcharts", body.baseRevision);
      if (!claim.ok) return syncConflictRes(claim.revision, cors);
      await seedKnownChartIds(env, user.id);
      const knownRows = await env.DB.prepare(
        "SELECT chart_id FROM user_flowchart_known_ids WHERE user_id = ?"
      ).bind(user.id).all();
      const knownIds = new Set((knownRows.results || []).map((r) => String(r.chart_id)));
      /* An id another account holds can never be written here. On
         older tables the id alone is the primary key, so writing it
         would fail the whole batch or steal the row. Skip it. */
      const foreignIds = new Set();
      for (let at = 0; at < candidates.length; at += 50) {
        const chunk = candidates.slice(at, at + 50);
        const marks = chunk.map(() => "?").join(", ");
        const heldRows = await env.DB.prepare(
          `SELECT id, user_id FROM user_flowcharts WHERE id IN (${marks})`
        ).bind(...chunk.map((c) => c.id)).all();
        for (const row of heldRows.results || []) {
          if (row.user_id !== user.id) foreignIds.add(String(row.id));
        }
      }
      const writable = [];
      const fresh = [];
      for (const candidate of candidates) {
        if (foreignIds.has(candidate.id)) { skippedIds.push(candidate.id); continue; }
        writable.push(candidate);
        if (!knownIds.has(candidate.id)) fresh.push(candidate);
      }
      const tier = tierOfRow(await getUserProRow(env, user.id));
      const cap = capsForTier(tier).flowcharts;
      let metered = 0;
      const quotaSkipped = new Set();
      if (fresh.length && tier === "pro") {
        await recordFlowchart(env, user.id, fresh.length);
        metered = fresh.length;
      } else {
        for (const candidate of fresh) {
          const consumed = await consumeFlowchart(env, user.id, cap);
          if (!consumed.allowed) {
            quotaSkipped.add(candidate.id);
            quotaSkippedIds.push(candidate.id);
            skippedIds.push(candidate.id);
          } else {
            metered += 1;
          }
        }
      }
      const writtenCharts = writable.filter((c) => !quotaSkipped.has(c.id));
      const stmts = [env.DB.prepare("DELETE FROM user_flowcharts WHERE user_id = ?").bind(user.id)];
      for (const chart of writtenCharts) {
        stmts.push(env.DB.prepare(
          "INSERT INTO user_flowcharts (id, user_id, title, chart_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
        ).bind(chart.id, user.id, chart.title, chart.chartJson, now, chart.updatedAt));
        stmts.push(env.DB.prepare(
          "INSERT OR IGNORE INTO user_flowchart_known_ids (user_id, chart_id, first_seen_at) VALUES (?, ?, ?)"
        ).bind(user.id, chart.id, now));
      }
      try {
        // Chunked like saved/history: a full sync is hundreds of statements.
        await batchedWrites(env.DB, stmts);
      } catch (writeErr) {
        /* A save that did not land spends nothing. */
        if (metered > 0) {
          try { await refundFlowcharts(env, user.id, metered); } catch { /* the write error stands */ }
        }
        throw writeErr;
      }
      return new Response(JSON.stringify({
        ok: true,
        count: writtenCharts.length,
        skipped: received - writtenCharts.length,
        skippedIds,
        quotaSkipped: quotaSkippedIds.length,
        quotaSkippedIds,
        sizeSkippedIds,
        metered,
        revision: claim.revision,
      }), { status: 200, headers: cors });
    }

    if (resource === "collections" && action === "create") {
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM user_collections WHERE user_id = ?").bind(user.id).first();
      if ((count?.n || 0) >= MAX_COLLECTIONS_PER_USER) return errRes("Collection limit reached.", 400, "bad_request", cors);
      const name = (body.name || "").toString().trim().slice(0, 80);
      if (!name) return errRes("Name a collection first.", 400, "bad_request", cors);
      const id = newId("col");
      const revision = await bumpSyncRevision(env, user.id, "saved");
      await env.DB.prepare("INSERT INTO user_collections (id, user_id, name, created_at) VALUES (?, ?, ?, ?)")
        .bind(id, user.id, name, Date.now()).run();
      return okRes({ id, name, revision }, 200, cors);
    }

    if (resource === "collections" && (action === "rename" || action === "delete")) {
      // Both actions bind body.id straight into a D1 query — guard it here
      // once rather than in each branch. safeId also rejects the old
      // failure mode where an absent/non-string id reached .bind() as
      // `undefined` and D1 turned a simple "no id was sent" into an
      // opaque 500 instead of a clear 400.
      const collectionId = safeId(body.id);
      if (!collectionId) return errRes("Missing collection id.", 400, "missing_id", cors);

      if (action === "rename") {
        const name = (body.name || "").toString().trim().slice(0, 80);
        if (!name) return errRes("Name can't be empty.", 400, "bad_request", cors);
        const held = await env.DB.prepare(
          "SELECT id FROM user_collections WHERE id = ? AND user_id = ?"
        ).bind(collectionId, user.id).first();
        if (!held) {
          return new Response(JSON.stringify({ ok: true, revision: await getSyncRevision(env, user.id, "saved") }), { status: 200, headers: cors });
        }
        const revision = await bumpSyncRevision(env, user.id, "saved");
        await env.DB.prepare("UPDATE user_collections SET name = ? WHERE id = ? AND user_id = ?").bind(name, collectionId, user.id).run();
        return new Response(JSON.stringify({ ok: true, revision }), { status: 200, headers: cors });
      }

      // action === "delete" — sources that were in this collection become
      // uncategorized rather than being deleted along with it.
      const held = await env.DB.prepare(
        "SELECT id FROM user_collections WHERE id = ? AND user_id = ?"
      ).bind(collectionId, user.id).first();
      if (!held) {
        return new Response(JSON.stringify({ ok: true, revision: await getSyncRevision(env, user.id, "saved") }), { status: 200, headers: cors });
      }
      const revision = await bumpSyncRevision(env, user.id, "saved");
      await env.DB.batch([
        env.DB.prepare("UPDATE user_saved_sources SET collection_id = NULL WHERE collection_id = ? AND user_id = ?").bind(collectionId, user.id),
        env.DB.prepare("DELETE FROM user_collections WHERE id = ? AND user_id = ?").bind(collectionId, user.id),
      ]);
      return new Response(JSON.stringify({ ok: true, revision }), { status: 200, headers: cors });
    }

    // ═══════════════════════════════════════════════════════════════════
    // Multiplayer Academic Network — these three use a bare `action` field
    // (no `resource`), matching functions/api/auth.js's own dispatch shape
    // rather than the resource+action pairs above, since they're the same
    // single-verb actions a future frontend would call the same way it
    // already calls apiAuth("send-code", …).
    // ═══════════════════════════════════════════════════════════════════

    if (action === "update-profile") {
      const name = typeof body.name === "string" ? body.name.trim().slice(0, MAX_NAME_LEN) : undefined;
      // An empty string after trimming means "clear it" — stored as NULL,
      // never as "", since `username` is UNIQUE and SQLite only treats NULL
      // (not "") as exempt from that constraint. Two people both clearing
      // their username to "" would otherwise collide with each other.
      let username = typeof body.username === "string" ? body.username.trim().replace(/^@+/, "").toLowerCase() : undefined;
      if (username === "") username = null;
      /* Refuse a handle the profile route cannot carry, in plain words,
         instead of saving it and handing back a copied link that 404s.
         Stored lowercase so case variants cannot both exist. Clearing
         the handle (empty, stored NULL) stays allowed. */
      if (username !== undefined && username !== null && !isValidProfileHandle(username)) {
        /* One exception: restating the handle already stored on this
           account. The client profile sync resends the stored username
           with every profile edit, so refusing a legacy invalid handle
           outright would break every other profile save for that
           account and toast on load. Restating it claims nothing new;
           changing to any other invalid handle is refused. */
        const current = await env.DB.prepare("SELECT username FROM users WHERE id = ?").bind(user.id).first();
        const storedHandle = String((current && current.username) || "").trim().replace(/^@+/, "").toLowerCase();
        if (storedHandle !== username) {
          return errRes("Use 2 to 40 letters, numbers, dots or underscores. Start and end with a letter or number, and do not use two dots in a row.", 400, "bad_request", cors);
        }
      }
      const affiliation = typeof body.affiliation === "string" ? body.affiliation.trim().slice(0, MAX_AFFILIATION_LEN) : undefined;
      // Academic CV fields — free text, not validated against a controlled
      // vocabulary (a real degree/institution list would need its own
      // reference data this pass doesn't add), same trust level as name/
      // affiliation above. An empty string clears the field, same
      // convention as username above but via NULL directly since neither
      // column carries a uniqueness constraint.
      let degree = typeof body.degree === "string" ? body.degree.trim().slice(0, MAX_DEGREE_LEN) : undefined;
      if (degree === "") degree = null;
      let gradYear = typeof body.grad_year === "string" ? body.grad_year.trim().slice(0, MAX_GRAD_YEAR_LEN) : undefined;
      if (gradYear === "") gradYear = null;
      // `null` (explicit removal) is a valid value here too, so this can't
      // use the same `typeof === "string" ? … : undefined` shape as the
      // text fields above — `undefined` still means "leave it alone."
      let avatarBase64;
      if (body.avatar_base64 === null) {
        avatarBase64 = null;
      } else if (typeof body.avatar_base64 === "string") {
        if (body.avatar_base64.length > MAX_AVATAR_BASE64_LEN) {
          return errRes("Image is too large. Try a smaller photo.", 400, "bad_request", cors);
        }
        if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(body.avatar_base64)) {
          return errRes("Unsupported image format.", 400, "bad_request", cors);
        }
        avatarBase64 = body.avatar_base64;
      }
      // Commit 75 — bio, cover and links.
      //
      // The links are stored as free text but validated as URLs on the way
      // in: they are rendered as anchors on a public profile, so a
      // "javascript:" or "data:" value here would be a stored XSS vector
      // handed to every visitor. Only http/https is accepted, and an empty
      // string clears the field.
      let bio = typeof body.bio === "string" ? body.bio.trim().slice(0, MAX_BIO_LEN) : undefined;
      if (bio === "") bio = null;
      let cover = typeof body.cover === "string" ? body.cover.trim().slice(0, 40) : undefined;
      if (cover !== undefined && cover !== "" && !ALLOWED_COVERS.has(cover)) {
        return errRes("Unknown cover.", 400, "bad_request", cors);
      }
      if (cover === "") cover = null;
      // Pinned shelf: an array of up to 4 saved-paper IDs, stored as a JSON
      // string. The IDs are opaque client-side strings; we validate shape
      // (array, max 4, short non-empty strings), not membership — the paper
      // has to be in the user's own saved list to render, so a forged ID
      // simply matches nothing. `null` clears the shelf.
      let pinned;
      if (body.pinned === null) {
        pinned = null;
      } else if (body.pinned !== undefined) {
        if (!Array.isArray(body.pinned)) {
          return errRes("Pinned must be a list of papers.", 400, "bad_request", cors);
        }
        const ids = body.pinned
          .filter((v) => typeof v === "string" && v.length > 0 && v.length <= 200)
          .slice(0, 4);
        pinned = JSON.stringify(ids);
      }
      // Research interests: up to 8 short strings. `null`/empty clears.
      let interests;
      if (body.interests !== undefined) {
        if (body.interests === null) {
          interests = null;
        } else if (Array.isArray(body.interests)) {
          const list = body.interests
            .filter((v) => typeof v === "string")
            .map((v) => v.trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 8);
          interests = JSON.stringify(list);
        } else {
          return errRes("Interests must be a list of strings.", 400, "bad_request", cors);
        }
      }
      const safeUrl = (v) => {
        if (typeof v !== "string") return undefined;
        const t = v.trim();
        if (!t) return null;
        let u;
        try { u = new URL(t.startsWith("http") ? t : "https://" + t); } catch { return false; }
        if (u.protocol !== "http:" && u.protocol !== "https:") return false;
        return u.toString().slice(0, MAX_LINK_LEN);
      };
      const linkSite = safeUrl(body.link_site);
      const linkOrcid = safeUrl(body.link_orcid);
      const linkScholar = safeUrl(body.link_scholar);
      if (linkSite === false || linkOrcid === false || linkScholar === false) {
        return errRes("That doesn't look like a web address.", 400, "bad_request", cors);
      }

      const sets = [];
      const binds = [];
      if (bio !== undefined) { sets.push("bio = ?"); binds.push(bio); }
      if (cover !== undefined) { sets.push("cover = ?"); binds.push(cover); }
      if (pinned !== undefined) { sets.push("pinned = ?"); binds.push(pinned); }
      if (interests !== undefined) { sets.push("interests = ?"); binds.push(interests); }
      if (linkSite !== undefined) { sets.push("link_site = ?"); binds.push(linkSite); }
      if (linkOrcid !== undefined) { sets.push("link_orcid = ?"); binds.push(linkOrcid); }
      if (linkScholar !== undefined) { sets.push("link_scholar = ?"); binds.push(linkScholar); }
      if (name !== undefined) { sets.push("name = ?"); binds.push(name); }
      if (username !== undefined) { sets.push("username = ?"); binds.push(username); }
      if (affiliation !== undefined) { sets.push("affiliation = ?"); binds.push(affiliation); }
      if (degree !== undefined) { sets.push("degree = ?"); binds.push(degree); }
      if (gradYear !== undefined) { sets.push("grad_year = ?"); binds.push(gradYear); }
      if (avatarBase64 !== undefined) { sets.push("avatar_base64 = ?"); binds.push(avatarBase64); }

      /* Commit 100 — the three privacy controls, written through the same
         action as the rest of the profile.

         Each is parsed strictly rather than coerced: an unrecognised
         dm_policy is ignored outright instead of being truthy-cast into
         something, and the booleans only accept an actual boolean. A
         privacy setting that can be flipped by a malformed request is worse
         than no setting, because the person believes it holds. */
      if (typeof body.discoverable === "boolean") {
        sets.push("discoverable = ?"); binds.push(body.discoverable ? 1 : 0);
      }
      if (typeof body.show_affiliation === "boolean") {
        sets.push("show_affiliation = ?"); binds.push(body.show_affiliation ? 1 : 0);
      }
      if (body.dm_policy === "anyone" || body.dm_policy === "following") {
        sets.push("dm_policy = ?"); binds.push(body.dm_policy);
      }

      // Reading Profiles — validated against the fixed set, same strict
      // parsing as dm_policy above. "none" clears the roaming profile.
      if (typeof body.reading_profile === "string" && ["dyslexia", "lowvision", "migraine", "focus", "none"].includes(body.reading_profile)) {
        sets.push("reading_profile = ?"); binds.push(body.reading_profile);
      }

      if (!sets.length) return errRes("Nothing to update.", 400, "bad_request", cors);
      /* Case insensitive conflict check, so a case variant of a held
         handle is refused even on a database where the LOWER(username)
         index could not build over older duplicates. The index and the
         catch below cover the race between this check and the write. */
      if (username !== undefined && username !== null) {
        const holder = await env.DB.prepare(
          "SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id <> ?"
        ).bind(username, user.id).first();
        if (holder) return errRes("That username is already taken.", 409, "conflict", cors);
      }
      binds.push(user.id);
      try {
        await env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).bind(...binds).run();
      } catch (e) {
        if (username !== undefined && username !== null && /UNIQUE constraint failed:.*(users\.username|idx_users_username_lower)/i.test(String(e && e.message))) {
          return errRes("That username is already taken.", 409, "conflict", cors);
        }
        throw e;
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: cors });
    }

    if (action === "toggle-follow") {
      // Wire format keeps `target_id` (matching the original spec) even
      // though the live column is `following_id` — that's a DB-shape
      // detail, not something the frontend needs to know about.
      const targetId = safeId(body.target_id);
      if (!targetId) return errRes("Missing target_id.", 400, "missing_id", cors);
      // Not in the literal spec, but following yourself isn't a real
      // action — worth rejecting outright rather than letting it silently
      // inflate your own follower count.
      if (targetId === user.id) return errRes("You can't follow yourself.", 400, "bad_request", cors);
      /* Three fixes in one guard.
       *
       * Blocks: every sibling action (send-message, start-thread,
       * incoming-calls) consults isBlockedPair; this one did not, so a person
       * you had blocked could still follow you and appear in the follow graph
       * the DM policy is built on.
       *
       * Discoverability: an account that opted out of being found was still
       * confirmable here.
       *
       * Oracle: "That account doesn't exist" (404) versus a 200 told you
       * whether any id was real. public-profile deliberately returns an
       * identical 404 for missing, hidden and blocked — this now matches, so
       * the three states cannot be told apart from outside. */
      const target = await env.DB.prepare("SELECT id, discoverable FROM users WHERE id = ?").bind(targetId).first();
      const blockedPair = target ? await isBlockedPair(env, user.id, targetId) : false;
      const existing = await env.DB.prepare(
        "SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?"
      ).bind(user.id, targetId).first();
      // Huge audit bug 7: the discoverable check used to run before the
      // existing follow was ever looked at, so a follower of an account
      // that later opted out could never unfollow it. An existing follow
      // may always be removed. Starting a new follow of a hidden account
      // still gets the shared not available response.
      if (!target || blockedPair || (target.discoverable === 0 && !existing)) {
        return errRes("That account isn't available.", 404, "not_available", cors);
      }
      if (existing) {
        await env.DB.prepare("DELETE FROM follows WHERE follower_id = ? AND following_id = ?").bind(user.id, targetId).run();
      } else {
        // OR IGNORE closes a real race: two concurrent toggles can both pass
        // the existence check above, and the second INSERT used to die on
        // the UNIQUE constraint as a 500. The outcome is identical either
        // way (the row exists), so ignoring the conflict is correct.
        await env.DB.prepare("INSERT OR IGNORE INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)").bind(user.id, targetId, Date.now()).run();
      }
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM follows WHERE following_id = ?").bind(targetId).first();
      return okRes({ following: !existing, followers: count?.n || 0 }, 200, cors);
    }

    if (action === "send-message") {
      const threadId = safeId(body.thread_id);
      const text = typeof body.text === "string" ? body.text.trim() : "";
      // Over length text is refused plainly. It used to be sliced
      // at the cap, so the end vanished while the send succeeded.
      if (text.length > MAX_MESSAGE_LEN) {
        return errRes("That message is too long. Keep it under 4000 characters.", 413, "message_too_long", cors);
      }
      // attachment_title wasn't in the original spec — it's a real column
      // on the live `messages` table this code wasn't using at all, and it
      // maps directly onto the paper-attachment card the Inbox preview in
      // main.jsx already renders (INITIAL_INBOX_THREADS' Dr. Chen message).
      // Optional: a message can carry text, an attachment, or both, but
      // not neither.
      const attachmentTitle = typeof body.attachment_title === "string" ? body.attachment_title.trim().slice(0, 300) : "";
      // Commit 56 — image / voice note / shared paper.
      const attachmentKind = ALLOWED_ATTACHMENT_KINDS.has(body.attachment_kind) ? body.attachment_kind : "";
      const attachmentData = attachmentKind === "image" || attachmentKind === "audio"
        ? (typeof body.attachment_data === "string" ? body.attachment_data : "") : "";
      /* This was a bare trim+slice, so `javascript:` and `data:text/html`
       * were stored verbatim and handed to every member of the thread — while
       * the profile link fields three hundred lines below went through a
       * real scheme check. Same validator both places now. */
      const attachmentUrl = safeUrl(body.attachment_url, MAX_ATTACHMENT_URL_LEN) || "";
      let attachmentMeta = "";
      try {
        // Fields trim before stringifying, never the JSON text
        // after. Slicing the string stored broken JSON, so a long
        // transcript vanished while the send reported success. A
        // shape that is not a plain record is dropped, the
        // forgiving treatment this field has always had.
        const rawMeta = body.attachment_meta;
        if (rawMeta && typeof rawMeta === "object" && !Array.isArray(rawMeta)) {
          const meta = {};
          for (const [field, value] of Object.entries(rawMeta).slice(0, 20)) {
            if (field === "__proto__" || field === "constructor" || field === "prototype") continue;
            meta[field.slice(0, 64)] = value;
          }
          let encoded = JSON.stringify(meta);
          while (encoded.length > MAX_ATTACHMENT_META_LEN) {
            // Largest field first. A large string trims, keeping
            // its start. A large nested value goes whole, so a
            // short DOI is never trimmed away for bulk.
            const fields = Object.keys(meta);
            if (!fields.length) break;
            fields.sort((a, b) => JSON.stringify(meta[b] ?? null).length - JSON.stringify(meta[a] ?? null).length);
            const largest = fields[0];
            if (typeof meta[largest] === "string" && meta[largest].length > 0) {
              const cut = Math.min(meta[largest].length, encoded.length - MAX_ATTACHMENT_META_LEN);
              meta[largest] = meta[largest].slice(0, meta[largest].length - cut);
            } else {
              delete meta[largest];
            }
            encoded = JSON.stringify(meta);
          }
          attachmentMeta = encoded;
        }
      } catch { attachmentMeta = ""; }
      // Durable sends: the client's idempotency key for this exact
      // send (see ensureMessageClientKey). Optional — a client that
      // sends none gets the old fire-and-forget behavior — and a
      // malformed one is ignored rather than failed, the same
      // forgiving treatment attachment_meta gets above: the message
      // matters more than the bookkeeping, and the client we ship
      // always sends a well-formed key. safeId caps it at LIMITS.ID
      // characters over the id alphabet, which the key the client
      // generates (and its per-device envelope variants) fits.
      const clientMsgId = safeId(body.client_msg_id) || "";
      if (attachmentData) {
        // Refused explicitly rather than left to fail as a D1 row-size
        // error, so the composer can tell someone their file is too big
        // instead of showing them a generic send failure.
        if (attachmentData.length > MAX_ATTACHMENT_DATA_LEN) {
          return errRes("That attachment is too large to send. Try a smaller image or a shorter voice note.", 413, "too_large", cors);
        }
        // Only ever a self-contained data URL of the kind claimed — this is
        // rendered straight into an <img>/<audio> src on someone else's
        // screen, so a remote or javascript: URL smuggled through here would
        // be an injection vector, not merely a wrong file.
        const expected = attachmentKind === "image" ? /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/ : /^data:audio\/(webm|ogg|mp4|mpeg|wav)(;codecs=[a-z0-9.,=]+)?;base64,[A-Za-z0-9+/=]+$/;
        if (!expected.test(attachmentData)) {
          return errRes("That attachment format isn't supported.", 400, "bad_request", cors);
        }
      }
      if (!threadId || (!text && !attachmentTitle && !attachmentData)) {
        return errRes("Missing thread_id, or a message needs text or an attachment.", 400, "bad_request", cors);
      }
      // Not in the literal spec, but load-bearing: without this, any
      // signed-in user who knew or guessed a thread_id could post into a
      // conversation they were never part of. Every other endpoint in this
      // file scopes its query to `user_id = ?` for the same reason — this
      // is that same rule applied to a table shaped differently (membership
      // via a join table instead of a user_id column on the row itself).
      const membership = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
      // Durable sends: the column the INSERT below writes exists
      // before anything reads or writes it (memoized per isolate).
      await ensureMessageClientKey(env);
      // The push fan-out below reads each recipient's muted flag;
      // that column exists before the fan-out runs, same reasoning.
      await ensureThreadPrefColumns(env);
      // A retry of a send whose response was lost arrives with the
      // same idempotency key as the send that already landed. The
      // row it created is the answer: return it verbatim (canonical
      // id included) and create nothing — no second row for the
      // reader, no second push for the other participants, who were
      // already woken by the original send. The lookup is scoped to
      // this sender in this thread, so a key can only ever match a
      // message its own author already sent here. It runs before the
      // gates below on purpose: those govern NEW messages, and this
      // is not one — it passed every gate when it was stored.
      if (clientMsgId) {
        const dupe = await env.DB.prepare(
          "SELECT id, sender_id, text, attachment_title, attachment_kind, attachment_data, attachment_url, attachment_meta, created_at, msg_kind, sender_device_id, client_msg_id FROM messages WHERE thread_id = ? AND sender_id = ? AND client_msg_id = ?"
        ).bind(threadId, user.id, clientMsgId).first();
        if (dupe) {
          return new Response(JSON.stringify({ ok: true, message: messagePayloadFromRow(dupe, user.id) }), { status: 200, headers: cors });
        }
      }
      // Commit 48 enforcement: a blocked DM stops accepting new messages
      // from either side — history stays visible (the GET above never
      // hides it), this just closes the door on adding to it. Groups are
      // deliberately untouched, same scope note as user_blocks in
      // schema.sql (no group-membership-removal flow to pair it with yet).
      const threadMeta = await env.DB.prepare("SELECT kind FROM threads WHERE id = ?").bind(threadId).first();
      if (threadMeta?.kind === "dm") {
        const other = await env.DB.prepare(
          "SELECT user_id FROM thread_participants WHERE thread_id = ? AND user_id != ?"
        ).bind(threadId, user.id).first();
        if (other && (await isBlockedPair(env, user.id, other.user_id))) {
          return errRes("You can't message this person.", 403, "forbidden", cors);
        }
      }
      const now = Date.now();
      // E2EE Phase 1 — the fail-closed gate. A thread listed in e2ee_threads
      // accepts ONLY ciphertext envelopes; a client bug (or a malicious
      // client) sending plaintext here gets a 400, not a stored row. The
      // server validates shape only — it never decrypts. Conversely, a
      // ciphertext envelope sent to a non-encrypted thread is rejected too:
      // storing it would render as garbage to a client with no reason to
      // try decrypting.
      const e2eeThread = await env.DB.prepare(
        "SELECT protocol, encrypted_since FROM e2ee_threads WHERE thread_id = ?"
      ).bind(threadId).first();
      let msgKind = "plaintext-legacy";
      let senderDeviceId = null;
      if (e2eeThread) {
        const envelope = parseCipherEnvelope(text);
        if (!envelope) {
          return errRes("This conversation is encrypted — your message must be encrypted first.", 400, "e2ee_plaintext_rejected", cors);
        }
        senderDeviceId = typeof body.sender_device_id === "string" ? body.sender_device_id : "";
        if (!isDeviceId(senderDeviceId)) {
          return errRes("This conversation is encrypted — the sending device isn't identified.", 400, "e2ee_bad_device", cors);
        }
        const ownDevice = await env.DB.prepare(
          "SELECT identity_key FROM e2ee_devices WHERE user_id = ? AND device_id = ? AND revoked_at IS NULL"
        ).bind(user.id, senderDeviceId).first();
        if (!ownDevice) {
          return errRes("This conversation is encrypted — the sending device isn't registered.", 403, "e2ee_unknown_device", cors);
        }
        // The envelope's claimed sender key must be the identity key
        // registered for that device (2026-10-20). Shape alone was
        // checked before (any well formed 32 byte key passed), so a
        // client could claim one device while presenting another
        // device's key, or a key no device holds, and the envelope
        // was stored anyway.
        if (envelope.sk !== ownDevice.identity_key) {
          return errRes("This conversation is encrypted. The sender key does not match the sending device.", 400, "e2ee_sender_key_mismatch", cors);
        }
        // Phase 1 is text-only for encrypted threads: attachments get
        // their own data-key flow in 1.7. Accepting a plaintext attachment
        // here would punch a hole in the encryption guarantee, so it's a
        // clear error instead of a silent downgrade.
        if (attachmentTitle || attachmentKind || attachmentData || attachmentUrl || attachmentMeta) {
          return errRes("Attachments aren't supported in encrypted conversations yet.", 400, "e2ee_attachments_unsupported", cors);
        }
        // The envelope's claimed sender device must be the device actually
        // sending — otherwise a compromised client could attribute its
        // ciphertext to someone else's device and confuse session lookup.
        if (envelope.sd !== senderDeviceId) {
          return errRes("This conversation is encrypted — device mismatch.", 400, "e2ee_device_mismatch", cors);
        }
        msgKind = "cipher";
      } else if (parseCipherEnvelope(text)) {
        return errRes("This conversation isn't encrypted.", 400, "e2ee_unexpected_cipher", cors);
      }
      // messages.id is a plain TEXT primary key on the live table (no
      // autoincrement) — has to be generated here, same as accolades.id in
      // auth.js's verify-code. It is kept in a variable now: the response
      // below returns it as the message's canonical id, so the client can
      // reconcile its optimistic row against this exact row (and the poll
      // merge can dedupe by identity) instead of guessing from shape.
      const messageId = newId("msg");
      try {
        await env.DB.prepare(
          "INSERT INTO messages (id, thread_id, sender_id, text, attachment_title, attachment_kind, attachment_data, attachment_url, attachment_meta, created_at, msg_kind, sender_device_id, envelope_version, client_msg_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        ).bind(
          messageId, threadId, user.id, text || null, attachmentTitle || null,
          attachmentKind || null, attachmentData || null, attachmentUrl || null, attachmentMeta || null, now,
          msgKind, senderDeviceId, msgKind === "cipher" ? E2EE_ENVELOPE_VERSION : 1, clientMsgId || null
        ).run();
      } catch (insertErr) {
        // The one expected failure: two retries carrying the same
        // idempotency key raced past the lookup above, and the unique
        // index stopped the second INSERT. The winner's row is the
        // truth — return it exactly as the dedupe path above does.
        // Anything else is a real error and keeps failing loudly.
        if (!clientMsgId || !/unique constraint/i.test(String(insertErr && insertErr.message || insertErr))) throw insertErr;
        const winner = await env.DB.prepare(
          "SELECT id, sender_id, text, attachment_title, attachment_kind, attachment_data, attachment_url, attachment_meta, created_at, msg_kind, sender_device_id, client_msg_id FROM messages WHERE thread_id = ? AND sender_id = ? AND client_msg_id = ?"
        ).bind(threadId, user.id, clientMsgId).first();
        if (!winner) throw insertErr;
        return new Response(JSON.stringify({ ok: true, message: messagePayloadFromRow(winner, user.id) }), { status: 200, headers: cors });
      }
      // Wake the other participants' closed tabs. The payload never carries
      // message content — E2EE threads are unreadable server-side anyway,
      // and plaintext threads stay private by choice. Fire-and-forget: the
      // message is stored, push must never block the response.
      {
        const senderId = user.id;
        const isEncrypted = msgKind === "cipher";
        const pushWork = (async () => {
          try {
            // A recipient who muted this conversation gets no push:
            // mute would be a lie if the server kept waking their
            // closed tabs for it. The flag is read per recipient from
            // their own participant row, so one person's mute never
            // silences anyone else's.
            const others = await env.DB.prepare(
              "SELECT user_id FROM thread_participants WHERE thread_id = ? AND user_id != ? AND COALESCE(muted, 0) = 0"
            ).bind(threadId, senderId).all();
            const otherIds = (others.results || []).map((r) => r.user_id).filter(Boolean);
            if (!otherIds.length) return;
            const senderName = await getPushDisplayName(env, senderId);
            await sendPushToUsers(env, otherIds, () =>
              buildNewMessagePushPayload({ threadId, senderName, encrypted: isEncrypted }));
          } catch { /* push never breaks messaging */ }
        })();
        if (context && typeof context.waitUntil === "function") context.waitUntil(pushWork);
        else pushWork.catch(() => {});
      }
      // Built by the same helper the dedupe paths use, from the
      // values just stored, so a fresh send's response is identical
      // in shape to the row a poll or a deduped retry returns —
      // canonical id and echoed idempotency key included.
      return new Response(JSON.stringify({
        ok: true,
        message: messagePayloadFromRow({
          id: messageId, sender_id: user.id, text: text || null,
          attachment_title: attachmentTitle || null, attachment_kind: attachmentKind || null,
          attachment_data: attachmentData || null, attachment_url: attachmentUrl || null,
          attachment_meta: attachmentMeta || null, created_at: now,
          msg_kind: msgKind, sender_device_id: senderDeviceId, client_msg_id: clientMsgId || null,
        }, user.id),
      }), { status: 200, headers: cors });
    }

    // ══════════════════════════════════════════════════════════════════
    // E2EE Phase 1 — device directory + key distribution + thread upgrade.
    //
    // The server's job here is deliberately narrow: store PUBLIC keys,
    // hand out each one-time prekey at most once, and record which threads
    // are encrypted. It never sees private keys, never decrypts, and never
    // vouches for key ownership beyond "this device row belongs to this
    // signed-in user" — device authenticity is peer-to-peer via safety
    // numbers in the client (see src/e2ee/). A server that wanted to MITM
    // would be caught by out-of-band verification, which is exactly why
    // the client shows it.
    // ══════════════════════════════════════════════════════════════════

    // Publish (or refresh) this device's public keys + upload one-time
    // prekeys. Idempotent — the client calls it on every inbox launch.
    // Returns the user's full device list (so other devices can notice a
    // revocation) and the remaining unclaimed prekey count (so the client
    // knows when to top up).
    if (action === "e2ee-publish-device") {
      const deviceId = typeof body.device_id === "string" ? body.device_id : "";
      const identityKey = typeof body.identity_key === "string" ? body.identity_key : "";
      const signingKey = typeof body.signing_key === "string" ? body.signing_key : "";
      const signedPrekey = typeof body.signed_prekey === "string" ? body.signed_prekey : "";
      const prekeySig = typeof body.prekey_sig === "string" ? body.prekey_sig : "";
      const fallbackKey = typeof body.fallback_key === "string" ? body.fallback_key : "";
      const fallbackSig = typeof body.fallback_sig === "string" ? body.fallback_sig : "";
      const label = cleanDeviceLabel(body.label);
      const prekeys = Array.isArray(body.one_time_prekeys) ? body.one_time_prekeys : [];
      if (!isDeviceId(deviceId)) return errRes("Bad device_id.", 400, "bad_request", cors);
      if (!isBase64Key(identityKey, 32) || !isBase64Key(signingKey, 32)) {
        return errRes("Bad identity keys.", 400, "bad_request", cors);
      }
      if (!isBase64Key(signedPrekey, 32) || !isBase64Key(prekeySig, 64)) {
        return errRes("Bad signed prekey.", 400, "bad_request", cors);
      }
      // The signature's FORMAT is checked; its cryptographic validity is
      // NOT verified here on purpose. Verifying it server-side would prove
      // nothing against the threat model — a malicious server can lie
      // about the result — while giving clients a false sense of
      // server-vouched authenticity. Key authenticity is established
      // peer-to-peer via safety numbers.
      if (fallbackKey && (!isBase64Key(fallbackKey, 32) || !isBase64Key(fallbackSig, 64))) {
        return errRes("Bad fallback key.", 400, "bad_request", cors);
      }
      if (prekeys.length > MAX_PREKEY_BATCH || !prekeys.every(isPrekeyEntry)) {
        return errRes("Bad one-time prekeys.", 400, "bad_request", cors);
      }
      const now = Date.now();
      await env.DB.prepare(
        `INSERT INTO e2ee_devices (user_id, device_id, identity_key, signing_key, signed_prekey, prekey_sig, fallback_key, fallback_sig, created_at, last_seen_at, revoked_at, label)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
         ON CONFLICT(user_id, device_id) DO UPDATE SET
           identity_key = excluded.identity_key, signing_key = excluded.signing_key,
           signed_prekey = excluded.signed_prekey, prekey_sig = excluded.prekey_sig,
           fallback_key = excluded.fallback_key, fallback_sig = excluded.fallback_sig,
           last_seen_at = excluded.last_seen_at, label = excluded.label`
           /* NOTE: revoked_at is deliberately NOT cleared here. Revocation
              is sticky: a stolen device re-publishing its own device id
              must never resurrect it. Only a brand-new device id (created
              by explicit user action) becomes usable again. */
      ).bind(user.id, deviceId, identityKey, signingKey, signedPrekey, prekeySig,
        fallbackKey || null, fallbackSig || null, now, now, label || null).run();
      // INSERT OR IGNORE: retries and overlapping publishes converge
      // instead of erroring on the primary key.
      for (const pk of prekeys) {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO e2ee_one_time_prekeys (user_id, device_id, key_id, pubkey, claimed_at) VALUES (?, ?, ?, ?, NULL)"
        ).bind(user.id, deviceId, pk.id, pk.pubkey).run();
      }
      const devices = await env.DB.prepare(
        "SELECT device_id, identity_key, signing_key, created_at, last_seen_at, revoked_at, label FROM e2ee_devices WHERE user_id = ? ORDER BY last_seen_at DESC"
      ).bind(user.id).all();
      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM e2ee_one_time_prekeys WHERE user_id = ? AND device_id = ? AND claimed_at IS NULL"
      ).bind(user.id, deviceId).first();
      return okRes({
        device_id: deviceId,
        revoked: !!(devices.results || []).find((d) => d.device_id === deviceId)?.revoked_at,
        devices: (devices.results || []).map((d) => ({
          deviceId: d.device_id,
          identityKey: d.identity_key,
          signingKey: d.signing_key,
          createdAt: d.created_at,
          lastSeenAt: d.last_seen_at,
          revokedAt: d.revoked_at,
          label: d.label,
        })),
        prekeyCount: countRow?.n || 0,
      }, 200, cors);
    }

    // Top up one-time prekeys when the pool runs low. Own devices only.
    if (action === "e2ee-topup-prekeys") {
      const deviceId = typeof body.device_id === "string" ? body.device_id : "";
      const prekeys = Array.isArray(body.one_time_prekeys) ? body.one_time_prekeys : [];
      if (!isDeviceId(deviceId)) return errRes("Bad device_id.", 400, "bad_request", cors);
      const own = await env.DB.prepare(
        "SELECT 1 FROM e2ee_devices WHERE user_id = ? AND device_id = ? AND revoked_at IS NULL"
      ).bind(user.id, deviceId).first();
      if (!own) return errRes("Unknown device.", 404, "not_found", cors);
      if (prekeys.length === 0 || prekeys.length > MAX_PREKEY_BATCH || !prekeys.every(isPrekeyEntry)) {
        return errRes("Bad one-time prekeys.", 400, "bad_request", cors);
      }
      for (const pk of prekeys) {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO e2ee_one_time_prekeys (user_id, device_id, key_id, pubkey, claimed_at) VALUES (?, ?, ?, ?, NULL)"
        ).bind(user.id, deviceId, pk.id, pk.pubkey).run();
      }
      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM e2ee_one_time_prekeys WHERE user_id = ? AND device_id = ? AND claimed_at IS NULL"
      ).bind(user.id, deviceId).first();
      return okRes({ prekeyCount: countRow?.n || 0 }, 200, cors);
    }

    // How many unclaimed one-time prekeys this device has left. Own only.
    if (action === "e2ee-prekey-count") {
      const deviceId = typeof body.device_id === "string" ? body.device_id : "";
      if (!isDeviceId(deviceId)) return errRes("Bad device_id.", 400, "bad_request", cors);
      const own = await env.DB.prepare(
        "SELECT 1 FROM e2ee_devices WHERE user_id = ? AND device_id = ? AND revoked_at IS NULL"
      ).bind(user.id, deviceId).first();
      if (!own) return errRes("Unknown device.", 404, "not_found", cors);
      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM e2ee_one_time_prekeys WHERE user_id = ? AND device_id = ? AND claimed_at IS NULL"
      ).bind(user.id, deviceId).first();
      return okRes({ prekeyCount: countRow?.n || 0 }, 200, cors);
    }

    // Revoke one of my devices: it stops being offered for new sessions,
    // its unclaimed one-time prekeys are destroyed, and my other devices
    // learn about it from the next e2ee-publish-device response.
    if (action === "e2ee-revoke-device") {
      // Nuance #28 — revocation is sticky and irreversible: a misclick or a
      // forged cross-site POST must never kill a device. Server-side gate.
      const conf0 = requireConfirmation(body, "e2ee-revoke-device");
      if (conf0) return errRes(conf0.message, conf0.status, conf0.code, cors);
      const deviceId = typeof body.device_id === "string" ? body.device_id : "";
      if (!isDeviceId(deviceId)) return errRes("Bad device_id.", 400, "bad_request", cors);
      const own = await env.DB.prepare(
        "SELECT device_id FROM e2ee_devices WHERE user_id = ? AND device_id = ? AND revoked_at IS NULL"
      ).bind(user.id, deviceId).first();
      if (!own) return errRes("Unknown device.", 404, "not_found", cors);
      const now = Date.now();
      await env.DB.prepare(
        "UPDATE e2ee_devices SET revoked_at = ? WHERE user_id = ? AND device_id = ?"
      ).bind(now, user.id, deviceId).run();
      await env.DB.prepare(
        "DELETE FROM e2ee_one_time_prekeys WHERE user_id = ? AND device_id = ? AND claimed_at IS NULL"
      ).bind(user.id, deviceId).run();
      return okRes({ revoked: true, deviceId }, 200, cors);
    }

    // List my own devices (settings → device management). Revoked devices
    // are included with revokedAt set so the UI can show them as removed
    // rather than pretending they never existed.
    if (action === "e2ee-list-devices") {
      const rows = await env.DB.prepare(
        "SELECT device_id, label, identity_key, signing_key, created_at, last_seen_at, revoked_at FROM e2ee_devices WHERE user_id = ? ORDER BY last_seen_at DESC"
      ).bind(user.id).all();
      return okRes({
        devices: (rows.results || []).map((d) => ({
          deviceId: d.device_id,
          label: d.label || "Device",
          // Public keys only — needed so the client can derive symmetric
          // safety numbers (union of both users' active device keys).
          identityKey: d.identity_key,
          signingKey: d.signing_key,
          createdAt: d.created_at,
          lastSeenAt: d.last_seen_at,
          revokedAt: d.revoked_at || null,
        })),
      }, 200, cors);
    }

    // Zero-knowledge backup bundle: store the opaque object the client
    // built with recovery.js (AES-GCM under Argon2id(recovery phrase)).
    // One row per (user, device) — a second device never silently
    // overwrites the first's backup. The server validates SHAPE and SIZE
    // only — it must never decrypt, parse the plaintext of, or otherwise
    // interpret the bundle.
    if (action === "e2ee-backup-put") {
      const b = body && body.bundle;
      const deviceId = typeof body.device_id === "string" ? body.device_id : "";
      if (!isDeviceId(deviceId)) return errRes("Bad device_id.", 400, "bad_request", cors);
      const okShape = b && typeof b === "object" &&
        b.v === 1 && b.kdf === "argon2id" &&
        typeof b.salt === "string" && typeof b.iv === "string" &&
        typeof b.ciphertext === "string";
      if (!okShape) return errRes("Bad backup bundle.", 400, "bad_request", cors);
      const raw = JSON.stringify(b);
      if (raw.length > 32768) return errRes("Backup bundle too large.", 413, "too_large", cors);
      // Bound rows per user: a malicious client could otherwise mint
      // unlimited device ids and fill the table. Updating an EXISTING
      // device's row is always allowed; only NEW rows count against the cap.
      const MAX_BACKUPS_PER_USER = 10;
      const existing = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM e2ee_backups WHERE user_id = ? AND device_id != ?"
      ).bind(user.id, deviceId).first();
      if ((existing?.n || 0) >= MAX_BACKUPS_PER_USER) {
        return errRes("Too many backed-up devices. Remove one in settings first.", 413, "too_many_backups", cors);
      }
      const now = Date.now();
      await env.DB.prepare(
        "INSERT INTO e2ee_backups (user_id, device_id, label, bundle, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, device_id) DO UPDATE SET label = excluded.label, bundle = excluded.bundle, updated_at = excluded.updated_at"
      ).bind(user.id, deviceId, cleanDeviceLabel(body.label), raw, now).run();
      return okRes({ stored: true, updatedAt: now }, 200, cors);
    }

    // Fetch my backup bundles (opaque — handed to the client, which
    // decrypts the chosen one locally with the recovery phrase). The list
    // carries labels + timestamps so the restore UI can say "iPhone —
    // backed up Sep 16". Empty list is a 200, not a 404.
    if (action === "e2ee-backup-get") {
      const rows = await env.DB.prepare(
        "SELECT device_id, label, bundle, updated_at FROM e2ee_backups WHERE user_id = ? ORDER BY updated_at DESC"
      ).bind(user.id).all();
      const backups = [];
      for (const row of rows.results || []) {
        let bundle = null;
        try { bundle = JSON.parse(row.bundle); } catch { continue; }
        backups.push({ deviceId: row.device_id, label: row.label || "Device", updatedAt: row.updated_at, bundle });
      }
      return okRes({ backups }, 200, cors);
    }

    // ═══════════════════════════════════════════════════════════════
    // Zero-knowledge saved work ("Private Vault", Phase 1, 2026-09-16).
    //
    // BLIND-STORAGE CONTRACT: the server stores opaque ciphertext and
    // never reads it. wrapped_dek and item `data` are validated for SHAPE
    // and SIZE only — never decrypted, never parsed for content, never
    // logged. The recovery phrase, the KEK, and the DEK never reach this
    // endpoint in any form.
    //
    // FAIL-CLOSED dek_id GATE: zk_data_vault holds the user's current key
    // generation. Every zk-put-items row must carry that exact dek_id;
    // anything else (a rotation happened on another device, or a
    // compromised device writing under a revoked generation) is rejected
    // with 409/stale_dek and the whole batch is dropped — nothing is
    // ever partially stored.
    // ═══════════════════════════════════════════════════════════════

    // Store the opaque wrapped-DEK envelope. One row per user; a new
    // generation overwrites the old row outright (rotation), which is what
    // makes stale-dek writes fail afterwards. The envelope carries its own
    // KDF salt — the server stores it, never uses it.
    if (action === "zk-put-vault") {
      const dekId = safeId(body.dek_id, LIMITS.ZK_DEK_ID);
      const raw = typeof body.wrapped_dek === "string" ? body.wrapped_dek : "";
      if (!dekId) return errRes("Bad dek_id.", 400, "bad_request", cors);
      if (raw.length === 0 || raw.length > LIMITS.ZK_VAULT_JSON) {
        return errRes("Bad vault envelope.", 400, "bad_request", cors);
      }
      // Shape check only — v/kdf/salt/nonce/data must be present and
      // well-formed. The envelope's *content* is opaque: this endpoint
      // cannot unwrap it and must not try.
      let envParsed = null;
      try { envParsed = JSON.parse(raw); } catch { /* falls through to the 400 */ }
      const okShape = envParsed && envParsed.v === 1 && envParsed.kdf === "argon2id" &&
        safeZkBase64(envParsed.salt, 128) && safeZkBase64(envParsed.nonce, LIMITS.ZK_NONCE) &&
        safeZkBase64(envParsed.data, LIMITS.ZK_VAULT_JSON);
      if (!okShape) return errRes("Bad vault envelope.", 400, "bad_request", cors);
      const now = Date.now();
      await env.DB.prepare(
        "INSERT INTO zk_data_vault (user_id, dek_id, wrapped_dek, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET dek_id = excluded.dek_id, wrapped_dek = excluded.wrapped_dek, updated_at = excluded.updated_at"
      ).bind(user.id, dekId, raw, now).run();
      return okRes({ stored: true, dekId, updatedAt: now }, 200, cors);
    }

    // Fetch my vault row (opaque — the client unwraps it locally with the
    // recovery phrase). A missing vault is a 200 with row: null, not a 404.
    if (action === "zk-get-vault") {
      const row = await env.DB.prepare(
        "SELECT dek_id, wrapped_dek, updated_at FROM zk_data_vault WHERE user_id = ?"
      ).bind(user.id).first();
      return okRes({ row: row ? { dekId: row.dek_id, wrappedDek: row.wrapped_dek, updatedAt: row.updated_at } : null }, 200, cors);
    }

    // Batch upsert of encrypted item rows. Fail-closed: with no vault row,
    // or ANY row carrying a dek_id that isn't the vault's current one, the
    // entire batch is rejected with 409 and nothing is written. Conflict
    // rule is last-writer-wins on updated_at per item — an older write can
    // never clobber a newer row.
    if (action === "zk-put-items") {
      // Oversized batches are rejected, never silently truncated: a
      // truncated rotation would strand rows under a dead dek_id.
      if (Array.isArray(body.items) && body.items.length > LIMITS.ZK_BATCH) {
        return errRes("Batch too large.", 413, "too_large", cors);
      }
      const items = Array.isArray(body.items) ? body.items.slice(0, LIMITS.ZK_BATCH) : [];
      if (items.length === 0) return errRes("No items.", 400, "bad_request", cors);
      const vault = await env.DB.prepare(
        "SELECT dek_id FROM zk_data_vault WHERE user_id = ?"
      ).bind(user.id).first();
      if (!vault) return errRes("No vault. Enable Private Vault first.", 409, "no_vault", cors);
      const now = Date.now();
      const stmts = [];
      for (const it of items) {
        const id = safeId(it && it.id);
        const kind = safeZkKind(it && it.kind);
        const dekId = safeId(it && (it.dek_id || it.dekId), LIMITS.ZK_DEK_ID);
        const nonce = safeZkBase64(it && it.nonce, LIMITS.ZK_NONCE);
        const data = safeZkBase64(it && it.data, LIMITS.ZK_DATA);
        const updatedAt = safeInt(it && (it.updated_at ?? it.updatedAt), { min: 1, max: now + 86400000, fallback: 0 });
        const rev = safeInt(it && it.rev, { min: 0, max: 2147483647, fallback: 0 });
        let collectionId = null;
        if (it && it.collection_id != null && it.collection_id !== "") {
          collectionId = safeId(it.collection_id);
          if (!collectionId) return errRes("Bad item envelope.", 400, "bad_request", cors);
        }
        if (!id || !kind || !dekId || !nonce || !data || !updatedAt) {
          return errRes("Bad item envelope.", 400, "bad_request", cors);
        }
        // The generation gate: one stale row kills the whole batch.
        if (dekId !== vault.dek_id) {
          return errRes("This vault key is no longer current. Re-enable Private Vault to continue syncing.", 409, "stale_dek", cors);
        }
        stmts.push(env.DB.prepare(
          `INSERT INTO zk_saved_items (id, user_id, collection_id, kind, dek_id, nonce, data, rev, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, id) DO UPDATE SET
             collection_id = excluded.collection_id,
             kind = excluded.kind,
             dek_id = excluded.dek_id,
             nonce = excluded.nonce,
             data = excluded.data,
             rev = excluded.rev,
             updated_at = excluded.updated_at
           WHERE excluded.updated_at >= zk_saved_items.updated_at`
        ).bind(id, user.id, collectionId, kind, dekId, nonce, data, rev, now, updatedAt));
      }
      // Chunked (see batchedWrites): a full-library first sync is hundreds
      // of statements. The stale-dek gate above runs before any write, so a
      // rejected batch never leaves a partial sync behind.
      await batchedWrites(env.DB, stmts);
      return okRes({ stored: stmts.length }, 200, cors);
    }

    // Fetch my encrypted rows (opaque — decrypted client-side). Paginated
    // by updated_at for incremental sync; `since` is an epoch-ms cursor.
    if (action === "zk-get-items") {
      const since = safeInt(body.since, { min: 0, max: Date.now(), fallback: 0 });
      const limit = safeInt(body.limit, { min: 1, max: LIMITS.ZK_BATCH, fallback: LIMITS.ZK_BATCH });
      const rows = await env.DB.prepare(
        "SELECT id, collection_id, kind, dek_id, nonce, data, rev, created_at, updated_at FROM zk_saved_items WHERE user_id = ? AND updated_at > ? ORDER BY updated_at ASC LIMIT ?"
      ).bind(user.id, since, limit).all();
      return okRes({
        items: (rows.results || []).map((r) => ({
          id: r.id, collectionId: r.collection_id, kind: r.kind, dekId: r.dek_id,
          nonce: r.nonce, data: r.data, rev: r.rev,
          createdAt: r.created_at, updatedAt: r.updated_at,
        })),
      }, 200, cors);
    }

    // Delete one encrypted row. Idempotent — a missing row is still ok:true.
    if (action === "zk-delete-item") {
      const id = safeId(body.id);
      if (!id) return errRes("Missing id.", 400, "missing_id", cors);
      await env.DB.prepare("DELETE FROM zk_saved_items WHERE user_id = ? AND id = ?").bind(user.id, id).run();
      return okRes({ deleted: true }, 200, cors);
    }

    // Drop the whole vault: all ciphertext rows plus the wrapped-DEK row.
    // Used by "Turn off Private Vault". The plaintext tables are untouched —
    // writing plaintext back is a separate, explicitly-consented client
    // action, never a side effect of disabling.
    if (action === "zk-drop-vault") {
      // Nuance #28 — drops every ciphertext row the user owns. Same
      // server-side confirmation gate as the other irreversible actions.
      const conf1 = requireConfirmation(body, "zk-drop-vault");
      if (conf1) return errRes(conf1.message, conf1.status, conf1.code, cors);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM zk_saved_items WHERE user_id = ?").bind(user.id),
        env.DB.prepare("DELETE FROM zk_data_vault WHERE user_id = ?").bind(user.id),
      ]);
      return okRes({ dropped: true }, 200, cors);
    }

    // Verified deletes of the legacy PLAINTEXT saved-work rows, used by the
    // Private Vault migration AFTER the client has uploaded ciphertext for
    // everything. Requires explicit confirm:true — there is no silent path.
    // Returns per-table counts so the client can verify nothing was left.
    if (action === "zk-purge-legacy") {
      if (!body || body.confirm !== true) return errRes("Confirmation required.", 400, "bad_request", cors);
      // Table names are fixed literals here, never user input — the only
      // user-scoping is the bound user.id.
      const delFrom = async (table) => {
        const r = await env.DB.prepare(`DELETE FROM ${table} WHERE user_id = ?`).bind(user.id).run();
        return (r.meta && r.meta.changes) || 0;
      };
      const deleted = {
        saved: await delFrom("user_saved_sources"),
        history: await delFrom("user_history"),
        collections: await delFrom("user_collections"),
      };
      return okRes({ purged: true, deleted }, 200, cors);
    }

    // Public device directory: who the peer IS, without spending their
    // one-time keys. Readiness checks, safety numbers, and the send path's
    // session inventory all use this — e2ee-claim-keys is reserved for the
    // moment a NEW outbound session actually needs a fresh one-time key.
    // Revoked devices are included WITH their revokedAt so clients fail
    // closed on them and safety numbers detect the change. Consumes
    // nothing, so polling it is cheap and safe.
    //
    // Anti-enumeration: a missing user, an undiscoverable user, a blocked
    // pair, and a user with no E2EE devices ALL return the identical
    // `{ devices: [] }` shape. There is no 404-vs-200 delta to probe.
    if (action === "e2ee-peer-devices") {
      if (!(await checkRateLimit(env, `e2ee-dir:${user.id}`, 60, 60000))) {
        return errRes("Too many requests. Please wait a moment.", 429, "rate_limited", { ...cors, "Retry-After": "60" });
      }
      const targetId = safeId(body.target_user_id);
      const empty = () => okRes({ devices: [] }, 200, cors);
      if (!targetId || targetId === user.id) return empty();
      const target = await env.DB.prepare("SELECT id, discoverable FROM users WHERE id = ?").bind(targetId).first();
      if (!target || target.discoverable === 0) return empty();
      if (await isBlockedPair(env, user.id, targetId)) return empty();
      const deviceRows = await env.DB.prepare(
        "SELECT device_id, label, identity_key, signing_key, last_seen_at, revoked_at FROM e2ee_devices WHERE user_id = ? ORDER BY last_seen_at DESC"
      ).bind(targetId).all();
      return okRes({
        devices: (deviceRows.results || []).map((d) => ({
          deviceId: d.device_id,
          label: d.label || "Device",
          identityKey: d.identity_key,
          signingKey: d.signing_key,
          lastSeenAt: d.last_seen_at,
          revokedAt: d.revoked_at || null,
        })),
      }, 200, cors);
    }

    // Claim the key bundle needed to start Olm sessions with another user:
    // every active device's identity + signed prekey, plus ONE unclaimed
    // one-time prekey per device (claimed atomically — the UPDATE's
    // `claimed_at IS NULL` guard plus the changes check closes the race
    // where two concurrent claims grab the same key). When the pool is
    // empty the device's fallback key is returned instead (Olm fallback
    // semantics: reusable until rotated, unlike one-time keys).
    //
    // `device_ids` (optional): claim ONLY for these devices. The send path
    // uses the non-consuming e2ee-peer-devices directory for its session
    // inventory and claims here solely for devices that need a NEW
    // session — so a send to N known devices consumes ZERO one-time keys.
    //
    // Anti-enumeration: a missing user, an undiscoverable user, a blocked
    // pair, and a user with no E2EE devices ALL return the identical
    // `{ devices: [] }` shape. There is no 404-vs-200 delta to probe.
    if (action === "e2ee-claim-keys") {
      if (!(await checkRateLimit(env, `e2ee-claim:${user.id}`, 30, 60000))) {
        return errRes("Too many requests. Please wait a moment.", 429, "rate_limited", { ...cors, "Retry-After": "60" });
      }
      const targetId = safeId(body.target_user_id);
      const empty = () => okRes({ devices: [] }, 200, cors);
      if (!targetId || targetId === user.id) return empty();
      const target = await env.DB.prepare("SELECT id, discoverable FROM users WHERE id = ?").bind(targetId).first();
      if (!target || target.discoverable === 0) return empty();
      if (await isBlockedPair(env, user.id, targetId)) return empty();
      let onlyIds = null;
      if (body.device_ids !== undefined) {
        if (!Array.isArray(body.device_ids) || body.device_ids.length === 0 || body.device_ids.length > 32) {
          return errRes("Bad device_ids.", 400, "bad_request", cors);
        }
        onlyIds = new Set();
        for (const id of body.device_ids) {
          if (!isDeviceId(id)) return errRes("Bad device_ids.", 400, "bad_request", cors);
          onlyIds.add(id);
        }
      }
      const deviceRows = await env.DB.prepare(
        "SELECT device_id, identity_key, signing_key, signed_prekey, prekey_sig, fallback_key, fallback_sig FROM e2ee_devices WHERE user_id = ? AND revoked_at IS NULL"
      ).bind(targetId).all();
      const now = Date.now();
      const devices = [];
      for (const d of deviceRows.results || []) {
        if (onlyIds && !onlyIds.has(d.device_id)) continue;
        let oneTimeKey = null;
        // Two attempts: if we lose a concurrent-claim race on the first,
        // try once more before falling back to the fallback key.
        for (let attempt = 0; attempt < 2 && !oneTimeKey; attempt++) {
          const otk = await env.DB.prepare(
            "SELECT key_id, pubkey FROM e2ee_one_time_prekeys WHERE user_id = ? AND device_id = ? AND claimed_at IS NULL LIMIT 1"
          ).bind(targetId, d.device_id).first();
          if (!otk) break;
          const upd = await env.DB.prepare(
            "UPDATE e2ee_one_time_prekeys SET claimed_at = ? WHERE user_id = ? AND device_id = ? AND key_id = ? AND claimed_at IS NULL"
          ).bind(now, targetId, d.device_id, otk.key_id).run();
          if (upd.meta && upd.meta.changes > 0) {
            oneTimeKey = { id: otk.key_id, pubkey: otk.pubkey };
          }
        }
        devices.push({
          deviceId: d.device_id,
          identityKey: d.identity_key,
          signingKey: d.signing_key,
          signedPrekey: d.signed_prekey,
          prekeySig: d.prekey_sig,
          oneTimeKey,
          // Only when the pool is exhausted. The client uses this in place
          // of a one-time key; it is NOT consumed server-side.
          fallbackKey: oneTimeKey ? null : d.fallback_key,
          fallbackSig: oneTimeKey ? null : d.fallback_sig,
        });
      }
      return okRes({ devices }, 200, cors);
    }

    // Flip a DM to encrypted. Both participants must have at least one
    // active E2EE device — the server refuses to strand someone in a
    // thread whose ciphertext they can't read. After this, send-message
    // rejects anything but ciphertext in both directions.
    if (action === "e2ee-upgrade-thread") {
      const threadId = safeId(body.thread_id);
      if (!threadId) return errRes("Missing thread_id.", 400, "bad_request", cors);
      const membership = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
      const threadMeta = await env.DB.prepare("SELECT kind FROM threads WHERE id = ?").bind(threadId).first();
      if (!threadMeta || threadMeta.kind !== "dm") {
        return errRes("Only one-to-one conversations can be encrypted in Phase 1.", 400, "bad_request", cors);
      }
      const already = await env.DB.prepare("SELECT 1 FROM e2ee_threads WHERE thread_id = ?").bind(threadId).first();
      if (already) return okRes({ upgraded: true, already: true }, 200, cors);
      const other = await env.DB.prepare(
        "SELECT user_id FROM thread_participants WHERE thread_id = ? AND user_id != ?"
      ).bind(threadId, user.id).first();
      if (!other) return errRes("That conversation has no one else in it.", 400, "bad_request", cors);
      const peerDevices = await env.DB.prepare(
        "SELECT 1 FROM e2ee_devices WHERE user_id = ? AND revoked_at IS NULL LIMIT 1"
      ).bind(other.user_id).first();
      if (!peerDevices) {
        return errRes("The other person hasn't set up encrypted messaging yet.", 409, "e2ee_peer_not_ready", cors);
      }
      const ownDevices = await env.DB.prepare(
        "SELECT 1 FROM e2ee_devices WHERE user_id = ? AND revoked_at IS NULL LIMIT 1"
      ).bind(user.id).first();
      if (!ownDevices) {
        return errRes("Set up encrypted messaging on this device first.", 409, "e2ee_self_not_ready", cors);
      }
      await env.DB.prepare(
        "INSERT INTO e2ee_threads (thread_id, protocol, encrypted_since, upgraded_by) VALUES (?, 'olm-v1', ?, ?)"
      ).bind(threadId, Date.now(), user.id).run();
      return okRes({ upgraded: true }, 200, cors);
    }

    // The "Message" button in Find People used to just open the Inbox with
    // a disclosure toast ("isn't a real account yet") because there was
    // nowhere real to send it. This is the find-or-create half of making
    // that real: reuse an existing DM with this person if one's already
    // there, otherwise create one, and hand back a thread_id the frontend
    // can open straight into and send-message against.
    if (action === "start-thread") {
      const targetId = safeId(body.target_id);
      if (!targetId) return errRes("Missing target_id.", 400, "missing_id", cors);
      if (targetId === user.id) return errRes("You can't message yourself.", 400, "bad_request", cors);
      const target = await env.DB.prepare("SELECT id, discoverable FROM users WHERE id = ?").bind(targetId).first();
      if (!target) return errRes("That account isn't available.", 404, "not_available", cors);
      // Commit 48 enforcement: blocked in either direction means no new
      // conversation gets started or reopened via this path — including
      // finding-and-returning an existing thread just below, since that
      // would otherwise be a quiet backdoor back into a conversation the
      // block was meant to close.
      if (await isBlockedPair(env, user.id, targetId)) {
        return errRes("You can't message this person.", 403, "forbidden", cors);
      }
      // A DM thread has exactly two participants, so "a thread both of us
      // are in, that's a DM" is unambiguous — no need to also check that
      // membership is exclusive to just the two of us.
      const existing = await env.DB.prepare(
        `SELECT t.id FROM threads t
         JOIN thread_participants tp1 ON tp1.thread_id = t.id AND tp1.user_id = ?
         JOIN thread_participants tp2 ON tp2.thread_id = t.id AND tp2.user_id = ?
         WHERE t.kind = 'dm'
         LIMIT 1`
      ).bind(user.id, targetId).first();
      if (existing) {
        return okRes({ thread_id: existing.id, created: false }, 200, cors);
      }
      // Huge audit bug 7: opting out of search closes new contact, not a
      // conversation that already exists. The discoverable check sits
      // after the existing thread lookup for that reason; a hidden
      // account with no existing thread still shares the not available
      // response, so this cannot be used to confirm a hidden account.
      if (target.discoverable === 0) return errRes("That account isn't available.", 404, "not_available", cors);
      /* Commit 100 — the recipient's DM policy gates NEW conversations. This
         check sits after the find-existing lookup on purpose: an open thread
         stays open regardless of what the policy says today, so tightening
         the setting never strands a conversation someone is already having.
         See mayStartConversation for the rule and its two carve-outs.

         The message is written to be useful rather than accusatory — the
         sender has done nothing wrong, they just have not been let in yet,
         and following is not the answer (it is the recipient's follow that
         matters). */
      if (!(await mayStartConversation(env, user.id, targetId))) {
        return errRes("This person only accepts messages from people they follow. Follow them and they may follow you back, which opens a conversation.", 403, "dm_not_allowed", cors);
      }
      // Double-click race fix (previously documented but unfixed): two
      // requests can both pass the `existing` check above before either
      // commits. After inserting, re-check for a sibling DM thread for the
      // same pair. The winner is deterministic — the lexicographically
      // smaller thread id — so every concurrent loser deletes its own
      // just-created thread and returns the winner's id instead. Exactly
      // one thread survives no matter how many requests raced.
      const threadId = newId("thr");
      const now = Date.now();
      await env.DB.prepare("INSERT INTO threads (id, kind, name, created_at) VALUES (?, 'dm', NULL, ?)").bind(threadId, now).run();
      await env.DB.prepare("INSERT INTO thread_participants (thread_id, user_id, joined_at) VALUES (?, ?, ?)").bind(threadId, user.id, now).run();
      await env.DB.prepare("INSERT INTO thread_participants (thread_id, user_id, joined_at) VALUES (?, ?, ?)").bind(threadId, targetId, now).run();
      const sibling = await env.DB.prepare(
        `SELECT t.id FROM threads t
         JOIN thread_participants tp1 ON tp1.thread_id = t.id AND tp1.user_id = ?
         JOIN thread_participants tp2 ON tp2.thread_id = t.id AND tp2.user_id = ?
         WHERE t.kind = 'dm' AND t.id != ?
         LIMIT 1`
      ).bind(user.id, targetId, threadId).first();
      if (sibling && sibling.id < threadId) {
        await env.DB.batch([
          env.DB.prepare("DELETE FROM thread_participants WHERE thread_id = ?").bind(threadId),
          env.DB.prepare("DELETE FROM threads WHERE id = ?").bind(threadId),
        ]);
        return okRes({ thread_id: sibling.id, created: false }, 200, cors);
      }
      // E2EE Phase 1 — new DMs are born encrypted when both sides are
      // ready (each has ≥1 active E2EE device). Either side missing keys
      // means a plaintext thread the pair can upgrade later via
      // e2ee-upgrade-thread — never ciphertext someone can't read.
      let encrypted = false;
      const [meReady, peerReady] = await Promise.all([
        env.DB.prepare("SELECT 1 FROM e2ee_devices WHERE user_id = ? AND revoked_at IS NULL LIMIT 1").bind(user.id).first(),
        env.DB.prepare("SELECT 1 FROM e2ee_devices WHERE user_id = ? AND revoked_at IS NULL LIMIT 1").bind(targetId).first(),
      ]);
      if (meReady && peerReady) {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO e2ee_threads (thread_id, protocol, encrypted_since, upgraded_by) VALUES (?, 'olm-v1', ?, ?)"
        ).bind(threadId, now, user.id).run();
        encrypted = true;
      }
      return okRes({ thread_id: threadId, created: true, encrypted }, 200, cors);
    }

    // Group messaging — creation. Groups are plaintext (no E2EE: multiparty
    // Olm sessions are a separate project). The creator is always a member.
    // Every invited member must be a real, discoverable account, with no
    // block on any pairing the group creates and with a message policy
    // that lets the creator reach them. A group is not a way around a
    // block or a message policy.
    if (action === "start-group-thread") {
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
      const rawIds = Array.isArray(body.member_ids) ? body.member_ids : [];
      const memberIds = [...new Set(rawIds.map((x) => safeId(x)).filter(Boolean))].filter((id) => id !== user.id);
      if (!name) return errRes("Give the group a name.", 400, "missing_name", cors);
      if (memberIds.length < 2) return errRes("Add at least 2 people to start a group.", 400, "too_few_members", cors);
      if (memberIds.length > 49) return errRes("Groups are capped at 50 people.", 400, "too_many_members", cors);
      // Validate every invitee before creating anything.
      for (const mid of memberIds) {
        const target = await env.DB.prepare("SELECT id, discoverable FROM users WHERE id = ?").bind(mid).first();
        if (!target || target.discoverable === 0) {
          return errRes("One of the people you added isn't available.", 404, "not_available", cors);
        }
        if (await isBlockedPair(env, user.id, mid)) {
          return errRes("One of the people you added can't be messaged.", 403, "forbidden", cors);
        }
        // 2026-10-16, audit finding 23: placing someone in a group is
        // unsolicited contact, so the invitee message policy that gates
        // a new DM (mayStartConversation) gates group placement too.
        if (!(await mayStartConversation(env, user.id, mid))) {
          return errRes("One of the people you added only accepts messages from people they follow.", 403, "dm_not_allowed", cors);
        }
      }
      // 2026-10-16, finding 23: the insert also creates pairings between
      // the invitees themselves. A block in either direction on any of
      // those pairings stops the creation, same as a creator pairing.
      for (let i = 0; i < memberIds.length; i++) {
        for (let j = i + 1; j < memberIds.length; j++) {
          if (await isBlockedPair(env, memberIds[i], memberIds[j])) {
            return errRes("One of the people you added can't be messaged.", 403, "forbidden", cors);
          }
        }
      }
      // Huge audit Bug 3: the policy check above covers only the
      // creator reaching each invitee. A group gives every member
      // access to every other member, so each invitee is also checked
      // against the other invitees in both directions. Someone who
      // would refuse a direct thread from a fellow member must not be
      // placed in a room with them, and a fellow member must not be
      // handed access the invitee never granted.
      for (let i = 0; i < memberIds.length; i++) {
        for (let j = i + 1; j < memberIds.length; j++) {
          if (!(await mayStartConversation(env, memberIds[i], memberIds[j]))) {
            return errRes("One of the people you added only accepts messages from people they follow.", 403, "dm_not_allowed", cors);
          }
          if (!(await mayStartConversation(env, memberIds[j], memberIds[i]))) {
            return errRes("One of the people you added only accepts messages from people they follow.", 403, "dm_not_allowed", cors);
          }
        }
      }
      const threadId = newId("thr");
      const now = Date.now();
      await env.DB.prepare("INSERT INTO threads (id, kind, name, created_at) VALUES (?, 'group', ?, ?)").bind(threadId, name, now).run();
      const stmts = [env.DB.prepare("INSERT INTO thread_participants (thread_id, user_id, joined_at) VALUES (?, ?, ?)").bind(threadId, user.id, now)];
      for (const mid of memberIds) {
        stmts.push(env.DB.prepare("INSERT INTO thread_participants (thread_id, user_id, joined_at) VALUES (?, ?, ?)").bind(threadId, mid, now));
      }
      await env.DB.batch(stmts);
      return okRes({ thread_id: threadId, created: true, kind: "group", name }, 200, cors);
    }

    // Group member management — add-group-members, remove-group-member,
    // rename-group. Every one of these starts with the same guard: the
    // thread must exist, must be kind='group', and the caller must be a
    // member. There are no admin roles yet, so any member can rename the
    // group and any member can remove any other member — the Inbox UI says
    // both of those plainly so nobody is surprised. Groups are plaintext
    // (no multiparty E2EE): nothing here changes that, it just edits the
    // roster and the name.
    //
    // The guard is inlined in each action (three small copies) rather than
    // a helper, matching this file's style: each action's auth check sits
    // right next to the SQL it gates so a reader can audit one action at
    // a time.
    if (action === "add-group-members") {
      const threadId = safeId(body.thread_id);
      if (!threadId) return errRes("Missing thread_id.", 400, "missing_id", cors);
      const thread = await env.DB.prepare("SELECT kind FROM threads WHERE id = ?").bind(threadId).first();
      if (!thread || thread.kind !== "group") return errRes("That's not a group.", 404, "not_group", cors);
      const callerMember = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!callerMember) return errRes("You're not part of that group.", 403, "not_member", cors);
      const rawIds = Array.isArray(body.member_ids) ? body.member_ids : [];
      const memberIds = [...new Set(rawIds.map((x) => safeId(x)).filter(Boolean))].filter((id) => id !== user.id);
      if (memberIds.length === 0) return errRes("Pick at least one person to add.", 400, "missing_ids", cors);
      // Same 50-person cap as creation, checked before the pairwise
      // validation below.
      const countRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM thread_participants WHERE thread_id = ?").bind(threadId).first();
      const currentCount = countRow?.cnt || 0;
      if (currentCount + memberIds.length > 50) {
        return errRes("Groups are capped at 50 people.", 400, "too_many_members", cors);
      }
      // Validate every invitee before adding anyone: same rules as
      // start-group-thread — real account, discoverable, no block in
      // either direction with the adder, and not already in the group.
      // A block with the *adder* (not just the creator) blocks the add:
      // an existing member can't pull in someone who blocked them, or
      // someone they blocked, as a way around that block.
      for (const mid of memberIds) {
        const target = await env.DB.prepare("SELECT id, discoverable FROM users WHERE id = ?").bind(mid).first();
        if (!target || target.discoverable === 0) {
          return errRes("One of the people you added isn't available.", 404, "not_available", cors);
        }
        if (await isBlockedPair(env, user.id, mid)) {
          return errRes("One of the people you added can't be messaged.", 403, "forbidden", cors);
        }
        const already = await env.DB.prepare(
          "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
        ).bind(threadId, mid).first();
        if (already) return errRes("One of those people is already in the group.", 409, "already_member", cors);
        // 2026-10-16, audit finding 23: the added person message policy
        // gates unsolicited group placement, as it does a new DM.
        if (!(await mayStartConversation(env, user.id, mid))) {
          return errRes("One of the people you added only accepts messages from people they follow.", 403, "dm_not_allowed", cors);
        }
      }
      // 2026-10-16, finding 23: the insert creates pairings between each
      // added person and every existing member, and between the added
      // people themselves. Check every one for a block before inserting.
      const existingRows = await env.DB.prepare(
        "SELECT user_id FROM thread_participants WHERE thread_id = ?"
      ).bind(threadId).all();
      const existingIds = (existingRows.results || []).map((r) => r.user_id);
      for (const mid of memberIds) {
        for (const existingId of existingIds) {
          if (existingId === user.id || existingId === mid) continue;
          if (await isBlockedPair(env, mid, existingId)) {
            return errRes("One of the people you added can't be messaged.", 403, "forbidden", cors);
          }
        }
      }
      for (let i = 0; i < memberIds.length; i++) {
        for (let j = i + 1; j < memberIds.length; j++) {
          if (await isBlockedPair(env, memberIds[i], memberIds[j])) {
            return errRes("One of the people you added can't be messaged.", 403, "forbidden", cors);
          }
        }
      }
      // Huge audit Bug 3: the same pairings are checked against the
      // consent policy, not only for blocks. An added person gains
      // access to every existing member and every existing member
      // gains access to them, so both directions must pass for every
      // pairing the add creates, including pairings among the added
      // people themselves.
      for (const mid of memberIds) {
        for (const existingId of existingIds) {
          if (existingId === mid) continue;
          if (!(await mayStartConversation(env, existingId, mid))) {
            return errRes("One of the people you added only accepts messages from people they follow.", 403, "dm_not_allowed", cors);
          }
          if (!(await mayStartConversation(env, mid, existingId))) {
            return errRes("One of the people you added only accepts messages from people they follow.", 403, "dm_not_allowed", cors);
          }
        }
      }
      for (let i = 0; i < memberIds.length; i++) {
        for (let j = i + 1; j < memberIds.length; j++) {
          if (!(await mayStartConversation(env, memberIds[i], memberIds[j]))) {
            return errRes("One of the people you added only accepts messages from people they follow.", 403, "dm_not_allowed", cors);
          }
          if (!(await mayStartConversation(env, memberIds[j], memberIds[i]))) {
            return errRes("One of the people you added only accepts messages from people they follow.", 403, "dm_not_allowed", cors);
          }
        }
      }
      const now = Date.now();
      await env.DB.batch(memberIds.map((mid) =>
        env.DB.prepare("INSERT INTO thread_participants (thread_id, user_id, joined_at) VALUES (?, ?, ?)").bind(threadId, mid, now)
      ));
      return okRes({ thread_id: threadId, added: memberIds, member_count: currentCount + memberIds.length }, 200, cors);
    }

    // remove-group-member — `member_id` is the person being removed. When
    // it's the caller's own id this is "Leave group"; anyone can leave on
    // their own. Removing someone else is allowed for any member (no admin
    // roles yet — the UI says this plainly). The membership guard runs
    // first so a non-member can neither kick nor evict themselves from a
    // group they aren't in.
    if (action === "remove-group-member") {
      const threadId = safeId(body.thread_id);
      if (!threadId) return errRes("Missing thread_id.", 400, "missing_id", cors);
      const thread = await env.DB.prepare("SELECT kind FROM threads WHERE id = ?").bind(threadId).first();
      if (!thread || thread.kind !== "group") return errRes("That's not a group.", 404, "not_group", cors);
      const callerMember = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!callerMember) return errRes("You're not part of that group.", 403, "not_member", cors);
      // No member_id means "me" — this is how "Leave group" works without
      // the client needing to know its own id.
      const memberId = safeId(body.member_id) || user.id;
      const targetMember = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, memberId).first();
      if (!targetMember) return errRes("They're not in this group.", 404, "target_not_member", cors);
      await env.DB.prepare(
        "DELETE FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, memberId).run();
      const countRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM thread_participants WHERE thread_id = ?").bind(threadId).first();
      return okRes({ thread_id: threadId, removed: memberId, left: memberId === user.id, member_count: countRow?.cnt || 0 }, 200, cors);
    }

    // rename-group — any member can rename. 80-char cap, same as creation.
    if (action === "rename-group") {
      const threadId = safeId(body.thread_id);
      const name = typeof body.name === "string" ? body.name.trim().slice(0, 80) : "";
      if (!threadId) return errRes("Missing thread_id.", 400, "missing_id", cors);
      if (!name) return errRes("Give the group a name.", 400, "missing_name", cors);
      const thread = await env.DB.prepare("SELECT kind FROM threads WHERE id = ?").bind(threadId).first();
      if (!thread || thread.kind !== "group") return errRes("That's not a group.", 404, "not_group", cors);
      const callerMember = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!callerMember) return errRes("You're not part of that group.", 403, "not_member", cors);
      await env.DB.prepare("UPDATE threads SET name = ? WHERE id = ?").bind(name, threadId).run();
      return okRes({ thread_id: threadId, name }, 200, cors);
    }

    // Read cursor, client-acknowledged. The thread GET used to advance
    // last_read_at as a side effect of fetching (Commit 47), so a load
    // that failed, timed out, or was abandoned still marked the thread
    // read — and nothing could restore the unread state afterwards.
    // The cursor now moves only when the client posts this action after
    // the messages have loaded and rendered, carrying `up_to`: the
    // created_at of the newest message it actually put on screen. A
    // reader can only vouch for what reached their screen, so the
    // server honors exactly that claim — clamped to now (a skewed
    // client clock can't mark the future read) and monotonic (the
    // conditional WHERE means a late or replayed ack can never rewind
    // the cursor, in particular it cannot undo a mark-thread-unread
    // that landed after the ack was sent).
    if (action === "mark-thread-read") {
      const threadId = safeId(body.thread_id);
      if (!threadId) return errRes("Missing thread_id.", 400, "missing_id", cors);
      const membership = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
      const now = Date.now();
      let upTo = Number(body.up_to);
      if (!Number.isFinite(upTo) || upTo <= 0) upTo = now;
      if (upTo > now) upTo = now;
      await env.DB.prepare(
        "UPDATE thread_participants SET last_read_at = ? WHERE thread_id = ? AND user_id = ? AND (last_read_at IS NULL OR last_read_at < ?)"
      ).bind(upTo, threadId, user.id, upTo).run();
      const row = await env.DB.prepare(
        "SELECT last_read_at FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      return okRes({ thread_id: threadId, last_read_at: row ? toEpochMs(row.last_read_at) : upTo }, 200, cors);
    }

    // Mark as unread: rewind the caller's own cursor to just before
    // the most recent message someone else sent, so that message (and
    // the badge count over it) counts as unread again. There is no
    // separate "unread" flag to keep in sync — unread is derived from
    // this cursor everywhere it is shown (inbox list, counts, the
    // divider on the next open), so rewinding the cursor is the whole
    // operation and it cannot drift. Only the caller's participant row
    // moves; everyone else's read receipts are untouched. A thread
    // where nobody else has ever written has nothing to un-read: the
    // cursor goes back to NULL (never opened) and the recomputed count
    // honestly comes back 0 rather than a dot pretending otherwise.
    if (action === "mark-thread-unread") {
      const threadId = safeId(body.thread_id);
      if (!threadId) return errRes("Missing thread_id.", 400, "missing_id", cors);
      const membership = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
      const latestRow = await env.DB.prepare(
        "SELECT MAX(created_at) AS latest FROM messages WHERE thread_id = ? AND sender_id != ?"
      ).bind(threadId, user.id).first();
      const latestIncoming = latestRow ? toEpochMs(latestRow.latest) : 0;
      const cursor = latestIncoming > 0 ? latestIncoming - 1 : null;
      if (cursor == null) {
        await env.DB.prepare(
          "UPDATE thread_participants SET last_read_at = NULL WHERE thread_id = ? AND user_id = ?"
        ).bind(threadId, user.id).run();
      } else {
        await env.DB.prepare(
          "UPDATE thread_participants SET last_read_at = ? WHERE thread_id = ? AND user_id = ?"
        ).bind(cursor, threadId, user.id).run();
      }
      // Recompute exactly what the inbox list will show for this
      // thread (same two derivations, same SQL counted count), so the
      // client mirrors the server's truth instead of guessing whether
      // the rewind took effect.
      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM messages WHERE thread_id = ? AND sender_id != ? AND created_at > ?"
      ).bind(threadId, user.id, cursor || 0).first();
      const lastRow = await env.DB.prepare(
        "SELECT sender_id, created_at FROM messages WHERE thread_id = ? ORDER BY created_at DESC LIMIT 1"
      ).bind(threadId).first();
      const unread = !!(lastRow && lastRow.sender_id !== user.id && toEpochMs(lastRow.created_at) > (cursor || 0));
      return okRes({
        thread_id: threadId,
        last_read_at: cursor,
        unread,
        unread_count: countRow ? (countRow.n || 0) : 0,
      }, 200, cors);
    }

    // Pin a conversation to the top of the caller's own list. The
    // state lives on the caller's participant row (see
    // ensureThreadPrefColumns): pinning is personal, so the other
    // participants' lists never move, and there is nothing to keep
    // in sync beyond this one row. pinned_at is a timestamp so the
    // list can order pinned conversations by when they were pinned;
    // unpinning writes NULL.
    if (action === "set-thread-pinned") {
      const threadId = safeId(body.thread_id);
      if (!threadId) return errRes("Missing thread_id.", 400, "missing_id", cors);
      await ensureThreadPrefColumns(env);
      const membership = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
      const pinned = !!body.pinned;
      const pinnedAt = pinned ? Date.now() : null;
      await env.DB.prepare(
        "UPDATE thread_participants SET pinned_at = ? WHERE thread_id = ? AND user_id = ?"
      ).bind(pinnedAt, threadId, user.id).run();
      return okRes({ thread_id: threadId, pinned, pinned_at: pinnedAt }, 200, cors);
    }

    // Mute a conversation for the caller: the thread stays in the
    // list with its unread count, but nothing notifies and nothing
    // rings — send-message and callsignal filter muted recipients
    // out of their web push, the incoming-calls resource never
    // reports a call from a muted thread, and the client's polls
    // skip muted threads when they raise notifications. Same
    // participant-row storage and membership guard as pinning.
    if (action === "set-thread-muted") {
      const threadId = safeId(body.thread_id);
      if (!threadId) return errRes("Missing thread_id.", 400, "missing_id", cors);
      await ensureThreadPrefColumns(env);
      const membership = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
      const muted = !!body.muted;
      await env.DB.prepare(
        "UPDATE thread_participants SET muted = ? WHERE thread_id = ? AND user_id = ?"
      ).bind(muted ? 1 : 0, threadId, user.id).run();
      return okRes({ thread_id: threadId, muted }, 200, cors);
    }

    // Archive a conversation for the caller. The thread leaves the
    // normal list and can be brought back from the archived list.
    // Only the caller's participant row changes.
    if (action === "set-thread-archived") {
      const threadId = safeId(body.thread_id);
      if (!threadId) return errRes("Missing thread_id.", 400, "missing_id", cors);
      await ensureThreadPrefColumns(env);
      const membership = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
      const archived = !!body.archived;
      const archivedAt = archived ? Date.now() : null;
      await env.DB.prepare(
        "UPDATE thread_participants SET archived_at = ? WHERE thread_id = ? AND user_id = ?"
      ).bind(archivedAt, threadId, user.id).run();
      return okRes({ thread_id: threadId, archived, archived_at: archivedAt }, 200, cors);
    }

    // Delete a conversation for the caller. Their participant row is
    // removed, so the thread leaves their list and their account no
    // longer has access to it. Other participants keep their copies
    // and the messages stay for them.
    if (action === "delete-thread") {
      const threadId = safeId(body.thread_id);
      if (!threadId) return errRes("Missing thread_id.", 400, "missing_id", cors);
      const membership = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
      await env.DB.prepare(
        "DELETE FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).run();
      return okRes({ thread_id: threadId, deleted: true }, 200, cors);
    }

    // Delete one of the caller's own messages. Nobody can delete a
    // message someone else sent.
    if (action === "delete-message") {
      const threadId = safeId(body.thread_id);
      const messageId = safeId(body.message_id);
      if (!threadId || !messageId) return errRes("Missing thread or message.", 400, "missing_id", cors);
      const membership = await env.DB.prepare(
        "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
      ).bind(threadId, user.id).first();
      if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
      const row = await env.DB.prepare(
        "SELECT sender_id FROM messages WHERE thread_id = ? AND id = ?"
      ).bind(threadId, messageId).first();
      if (!row) return errRes("That message no longer exists.", 404, "not_found", cors);
      if (row.sender_id !== user.id) return errRes("You can only delete your own messages.", 403, "forbidden", cors);
      await env.DB.prepare(
        "DELETE FROM messages WHERE thread_id = ? AND id = ?"
      ).bind(threadId, messageId).run();
      return okRes({ thread_id: threadId, message_id: messageId, deleted: true }, 200, cors);
    }

    // Presence heartbeat. The client posts this while the inbox is
    // open (on mount, on a slow timer, and when the tab becomes
    // visible again); readers see it as the peer's last_active_at on
    // the inbox list and the open thread. Throttled at the write: a
    // heartbeat inside the freshness window moves nothing, so a
    // client pinging eagerly costs one no-op UPDATE at most. This is
    // the whole presence system — there is no socket to upgrade it
    // with in this architecture, and the client copy ("Active", never
    // "online") is written to match what a heartbeat can prove.
    if (action === "presence-ping") {
      await ensurePresenceColumn(env);
      const now = Date.now();
      await env.DB.prepare(
        "UPDATE users SET last_active_at = ? WHERE id = ? AND (last_active_at IS NULL OR last_active_at < ?)"
      ).bind(now, user.id, now - 20000).run();
      return okRes({ last_active_at: now }, 200, cors);
    }

    // Commit 48: block/unblock the other person in a DM. Storage is
    // directional (user_blocks.blocker_id/blocked_id, see schema.sql).
    // Unblock removes ONLY the caller's own row: if they blocked me, their
    // row survives and they stay blocked against me. A blocked user must
    // never be able to dissolve the block against them by pressing
    // "Unblock" on a directionless toggle.
    if (action === "toggle-block") {
      const targetId = safeId(body.target_id);
      if (!targetId) return errRes("Missing target_id.", 400, "missing_id", cors);
      if (targetId === user.id) return errRes("You can't block yourself.", 400, "bad_request", cors);
      const target = await env.DB.prepare("SELECT id, discoverable FROM users WHERE id = ?").bind(targetId).first();
      const myRow = target ? await env.DB.prepare(
        "SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?"
      ).bind(user.id, targetId).first() : null;
      const theirRow = target ? await env.DB.prepare(
        "SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?"
      ).bind(targetId, user.id).first() : null;
      // Opting out of discovery used to refuse here before any existing
      // relationship was looked at, so the safety control inside a live
      // conversation was dead and a block already in place could never
      // be lifted. The same exception shape as toggle-follow: a block
      // row in either direction, or a shared thread, keeps the toggle
      // working. A hidden stranger still shares the missing account 404,
      // so this cannot confirm a hidden account exists.
      let sharedThread = null;
      if (target && target.discoverable === 0 && !myRow && !theirRow) {
        sharedThread = await env.DB.prepare(
          `SELECT 1 FROM thread_participants a
             JOIN thread_participants b ON a.thread_id = b.thread_id
            WHERE a.user_id = ? AND b.user_id = ? LIMIT 1`
        ).bind(user.id, targetId).first();
      }
      if (!target || (target.discoverable === 0 && !myRow && !theirRow && !sharedThread)) {
        return errRes("That account isn't available.", 404, "not_available", cors);
      }
      if (myRow) {
        await env.DB.prepare(
          "DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?"
        ).bind(user.id, targetId).run();
      } else {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)"
        ).bind(user.id, targetId, Date.now()).run();
      }
      const blockedByMe = !myRow;
      const blockedByThem = !!theirRow;
      return okRes({ blocked: blockedByMe || blockedByThem, blockedByMe, blockedByThem }, 200, cors);
    }

    // Commit 48: user/message/call conduct reports, filed from the Inbox
    // (block/report menu on a DM's header), a single message's hover
    // actions, or a Video Huddle's controls. Deliberately separate from
    // functions/api/report.js's `reports` table, which is for bad AI
    // answers/citations, not user-to-user conduct — see content_reports in
    // schema.sql. No admin/review UI exists yet: rows land here for an
    // operator to query directly in D1 until one is built, same honest
    // limitation as `reports` itself.
    // Conduct reports (user behavior). Deliberately separate from
    // functions/api/report.js (`reports` table), which is for bad AI
    // answers/citations: different reporters, targets, and triage.
    if (action === "file-report") {
      const kind = (body.kind || "").toString();
      if (!["message", "user", "call"].includes(kind)) {
        return errRes("Invalid report type.", 400, "bad_request", cors);
      }
      const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, MAX_REPORT_REASON_LEN) : "";
      const note = typeof body.note === "string" ? body.note.trim().slice(0, MAX_REPORT_NOTE_LEN) : "";
      if (!reason) return errRes("Pick a reason.", 400, "bad_request", cors);
      // Optional ids, but when present they must look like ids we generated —
      // a 40KB string in reported_user_id previously rode straight into a
      // query bind.
      let reportedUserId = body.reported_user_id == null ? null : safeId(body.reported_user_id);
      const threadId = body.thread_id == null ? null : safeId(body.thread_id);
      const messageId = body.message_id == null ? null : safeId(body.message_id);
      if ((body.reported_user_id != null && !reportedUserId) ||
          (body.thread_id != null && !threadId) ||
          (body.message_id != null && !messageId)) {
        return errRes("Invalid report target.", 400, "invalid_id", cors);
      }
      if (!reportedUserId && !threadId) {
        return errRes("Nothing to report.", 400, "empty_report", cors);
      }
      if (reportedUserId === user.id) {
        return errRes("You can't report yourself.", 400, "self_report", cors);
      }
      // A message or call report is about a conversation, so it has to
      // name one, and a message report has to name the message. Only a
      // person report may stand on its own, which is the profile shape
      // below. Without this, a message report with no thread could ride
      // the profile path and file against a stranger with no message
      // behind it at all.
      if ((kind === "message" || kind === "call" || messageId) && !threadId) {
        return errRes("That report is missing the conversation it is about.", 400, "bad_request", cors);
      }
      if (kind === "message" && !messageId) {
        return errRes("That report is missing the message it is about.", 400, "bad_request", cors);
      }

      /* SECURITY: the membership guard below only ran when a thread_id was
       * supplied. A report naming only reported_user_id skipped every check,
       * so any signed-in account could file unlimited reports against any
       * user id — including ids it had no connection to and ids that did not
       * exist. That is a report-bombing primitive and a way to poison a
       * moderation queue against a chosen target.
       *
       * That guard then overshot. Report this person on a public profile
       * names no thread, so a stranger reached through People search hit a
       * report flow that could only fail. A profile is an encounter: a
       * signed in reader may report a discoverable account with no thread
       * named, inside the tight limits further down. A hidden account
       * still needs a real relationship, a shared conversation or a follow
       * edge in either direction, and a hidden stranger shares one refusal
       * with a missing account so this cannot confirm a hidden account
       * exists. You can report someone you have actually encountered, not
       * an id you guessed. */
      const profileReport = !threadId;
      if (profileReport) {
        const target = await env.DB.prepare(
          "SELECT id, discoverable FROM users WHERE id = ?"
        ).bind(reportedUserId).first();
        const related = target ? await env.DB.prepare(
          `SELECT 1 FROM thread_participants a
             JOIN thread_participants b ON a.thread_id = b.thread_id
            WHERE a.user_id = ? AND b.user_id = ?
            UNION ALL
           SELECT 1 FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)
            LIMIT 1`
        ).bind(user.id, reportedUserId, user.id, reportedUserId, reportedUserId, user.id).first() : null;
        if (!target || (target.discoverable === 0 && !related)) {
          return errRes("You can only report someone you've interacted with.", 403, "no_relationship", cors);
        }
      }

      // Same membership guard as send-message/thread: reporting a
      // conversation (or a message/call inside one) you're not actually
      // part of isn't a real report. The reported person has to be part
      // of it too. Only the reporter membership was checked before, so
      // attaching any own thread named any account at all, which walked
      // straight around the relationship guard above and poisoned the
      // queue against a chosen target, one report per thread pair.
      if (threadId) {
        const membership = await env.DB.prepare(
          "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
        ).bind(threadId, user.id).first();
        if (!membership) return errRes("You're not part of that conversation.", 403, "forbidden", cors);
        if (reportedUserId) {
          const reportedMembership = await env.DB.prepare(
            "SELECT 1 FROM thread_participants WHERE thread_id = ? AND user_id = ?"
          ).bind(threadId, reportedUserId).first();
          if (!reportedMembership) {
            return errRes("That person is not part of that conversation.", 403, "forbidden", cors);
          }
        }
      }
      // A reported message has to actually belong to the reported thread —
      // otherwise thread_id and message_id could point at two unrelated
      // conversations and the report would misfile. The person named has
      // to be the sender. A group message report names no user from the
      // client, so the sender fills that in and the queue row names a
      // real person instead of nobody.
      if (messageId) {
        const msgRow = await env.DB.prepare("SELECT thread_id, sender_id FROM messages WHERE id = ?").bind(messageId).first();
        if (!msgRow || msgRow.thread_id !== threadId) {
          return errRes("That message couldn't be found in that conversation.", 400, "bad_request", cors);
        }
        if (msgRow.sender_id === user.id) {
          return errRes("You can't report your own message.", 403, "self_report", cors);
        }
        if (reportedUserId && reportedUserId !== msgRow.sender_id) {
          return errRes("That message was not sent by the person you named.", 403, "forbidden", cors);
        }
        if (!reportedUserId) reportedUserId = msgRow.sender_id;
      }

      // One open report per target per reporter. Without this, the guard
      // above still allows a thousand duplicates from a genuine contact.
      // The target is the (user, thread) pair, NULL-safe: a report naming
      // only a thread must not collide with a report against a different
      // thread just because both have reported_user_id NULL (NULL IS NULL
      // is true in SQLite, so the old single-column check 429'd distinct
      // thread-only reports as duplicates of each other).
      const dupe = await env.DB.prepare(
        "SELECT 1 FROM content_reports WHERE reporter_id = ? AND reported_user_id IS ? AND thread_id IS ? AND created_at > ? LIMIT 1"
      ).bind(user.id, reportedUserId, threadId, Date.now() - 24 * 60 * 60 * 1000).first().catch(() => null);
      if (dupe) {
        return errRes("You've already reported this. We're looking at it.", 429, "duplicate_report", { ...cors, "Retry-After": "86400" });
      }
      // Profile reports carry no thread and no message, so the pair
      // dedupe above is not enough on its own. It allowed the same
      // target again every day, and any number of distinct targets up
      // to the shared request budget. Two tighter limits close that
      // without touching thread reports, where a new incident in a real
      // conversation stays reportable: one profile report per reporter
      // per target in seven days, counting a thread report against the
      // same person inside that week too, and five profile reports per
      // reporter in a day across all targets.
      if (profileReport) {
        const recentTarget = await env.DB.prepare(
          "SELECT 1 FROM content_reports WHERE reporter_id = ? AND reported_user_id = ? AND created_at > ? LIMIT 1"
        ).bind(user.id, reportedUserId, Date.now() - 7 * 24 * 60 * 60 * 1000).first().catch(() => null);
        if (recentTarget) {
          return errRes("You've already reported this. We're looking at it.", 429, "duplicate_report", { ...cors, "Retry-After": "86400" });
        }
        const todayCount = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM content_reports WHERE reporter_id = ? AND thread_id IS NULL AND created_at > ?"
        ).bind(user.id, Date.now() - 24 * 60 * 60 * 1000).first().catch(() => null);
        if (todayCount && todayCount.n >= 5) {
          return errRes("You have sent a lot of reports today. Please wait a bit before sending more.", 429, "rate_limited", { ...cors, "Retry-After": "86400" });
        }
      }
      await env.DB.prepare(
        "INSERT INTO content_reports (id, reporter_id, reported_user_id, thread_id, message_id, kind, reason, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
      ).bind(newId("rpt"), user.id, reportedUserId, threadId, messageId, kind, reason, note || null, Date.now()).run();
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: cors });
    }

    // Commit 65 — watch / unwatch / mark-seen for a topic.
    //
    // "Watch this topic" is offered at the end of an answer, which is the
    // one moment we know the user cared about the subject. Unwatching is a
    // single click from the same places watching is — a retention feature
    // that's hard to leave is just a trap, and a trap doesn't survive
    // contact with a scientist.
    if (action === "watch-topic" || action === "unwatch-topic") {
      const topic = normalizeTopic(body.topic);
      if (!topic) return errRes("Missing topic.", 400, "bad_request", cors);
      if (action === "unwatch-topic") {
        await env.DB.prepare(
          "DELETE FROM watched_topics WHERE user_id = ? AND lower(topic) = lower(?)"
        ).bind(user.id, topic).run();
        return okRes({ watching: false, topic }, 200, cors);
      }
      const existing = await env.DB.prepare(
        "SELECT id FROM watched_topics WHERE user_id = ? AND lower(topic) = lower(?)"
      ).bind(user.id, topic).first();
      if (existing) return okRes({ watching: true, topic }, 200, cors);
      // A cap, because a 200-topic watchlist produces a number nobody
      // reads and a page nobody opens twice.
      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM watched_topics WHERE user_id = ?"
      ).bind(user.id).first();
      if ((countRow && countRow.n) >= 40) {
        return errRes("You're watching 40 topics already — remove one to add another.", 400, "bad_request", cors);
      }
      const now = Date.now();
      // last_seen_at starts at now, so the first count is "published since
      // you started watching" rather than the whole back catalogue.
      await env.DB.prepare(
        "INSERT INTO watched_topics (id, user_id, topic, created_at, last_seen_at, last_count) VALUES (?, ?, ?, ?, ?, 0)"
      ).bind(newId("wt"), user.id, topic, now, now).run();
      return okRes({ watching: true, topic }, 200, cors);
    }

    // Called when the user actually opens a watched topic's new results.
    // This is the only thing that clears the badge — it can't be dismissed
    // without looking, and it doesn't clear itself on a page view.
    if (action === "watchlist-seen") {
      const topic = normalizeTopic(body.topic);
      if (!topic) return errRes("Missing topic.", 400, "bad_request", cors);
      await env.DB.prepare(
        "UPDATE watched_topics SET last_seen_at = ?, last_count = 0 WHERE user_id = ? AND lower(topic) = lower(?)"
      ).bind(Date.now(), user.id, topic).run();
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: cors });
    }

    // Commit 69 — record that this account accepted a specific version of
    // the Terms, Privacy Policy and Disclosures. Called by the consent gate
    // in src/main.jsx after the person ticks the box; the cookie gates the
    // UI, this row is the durable evidence. Idempotent: accepting the same
    // version twice just refreshes the timestamp.
    if (action === "accept-terms") {
      const version = (body.version || "").toString().trim().slice(0, 40);
      // A version string is a date-like identifier we generate, not free
      // text from the client — validate the shape so a hostile client
      // can't write arbitrary content into an audit column.
      if (!/^[0-9A-Za-z._-]{1,40}$/.test(version)) {
        return errRes("Invalid version.", 400, "bad_request", cors);
      }
      await env.DB.prepare(
        "UPDATE users SET terms_version = ?, terms_accepted_at = ? WHERE id = ?"
      ).bind(version, Date.now(), user.id).run();
      return new Response(JSON.stringify({ ok: true, version }), { status: 200, headers: cors });
    }

    // Founder-only: grant or revoke the "verified" badge for institutions,
    // famous/renowned researchers, and other accounts Dusty personally
    // verifies. The badge renders as the green checkmark (VerifiedCheck).
    // Only the founder (FOUNDER_EMAIL match) can grant this - it cannot be
    // requested or purchased.
    if (action === "set-verified") {
      const founderEmail = (env.FOUNDER_EMAIL || "").trim().toLowerCase();
      const userEmail = ((user.email_lower || user.email || "") + "").toLowerCase();
      if (!founderEmail || userEmail !== founderEmail) {
        return errRes("Only the owner can verify accounts.", 403, "forbidden", cors);
      }
      const targetId = safeId(body.target_id);
      const grant = body.grant !== false; // default true, set false to revoke
      if (!targetId) return errRes("Missing target user.", 400, "bad_request", cors);
      // A grant to a nonexistent id used to succeed silently, landing a row
      // in accolades for an id with no user behind it.
      const targetRow = await env.DB.prepare("SELECT email_lower, email FROM users WHERE id = ?").bind(targetId).first();
      if (!targetRow) return errRes("That account isn't available.", 404, "not_available", cors);
      // Don't let anyone revoke the founder's own verified badge
      {
        const targetEmail = ((targetRow.email_lower || targetRow.email || "") + "").toLowerCase();
        if (targetEmail === founderEmail && !grant) {
          return errRes("Cannot revoke the owner's verification.", 400, "bad_request", cors);
        }
      }
      if (grant) {
        await env.DB.prepare(
          "INSERT OR IGNORE INTO accolades (id, user_id, badge_type, granted_at) VALUES (?, ?, ?, ?)"
        ).bind(newId("acc"), targetId, "verified", Date.now()).run();
      } else {
        await env.DB.prepare(
          "DELETE FROM accolades WHERE user_id = ? AND badge_type = ?"
        ).bind(targetId, "verified").run();
      }
      return new Response(JSON.stringify({ ok: true, granted: grant }), { status: 200, headers: cors });
    }

    return errRes("Unknown resource/action.", 400, "bad_request", cors);
  } catch (e) {
    console.error("Cerebrum data endpoint error:", e);
    return errRes("Something went wrong. Please try again.", 500, "internal_error", cors);
  }
}

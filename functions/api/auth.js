// Stateless auth endpoint for Cloudflare Pages Functions.
import { requireConfirmation } from "../lib/inputGuard.js";
//
// Primary sign-in path: a 6-digit one-time code emailed via Resend. Nobody
// chooses or types a password on this path — proving you can read one email
// is the entire credential. That closes off the single most common real-world
// account-takeover vector (a password reused from some other, unrelated
// breach) by never asking for a long-lived secret in the first place.
//
// Legacy paths (email+password, magic link) are left in place underneath for
// any account created before this shipped — the frontend no longer renders
// UI for them, but nothing about an existing password-holding account
// breaks by leaving the code serving it intact.
//
// Three-tier storage for pending OTP state (a hash of the code, a hash of a
// paired flow-cookie value, an attempt counter, an expiry), best available
// first: the `otp_codes` D1 table when env.DB is configured (one row per
// email, replaced wholesale on every new request so only the most recently
// issued code is ever valid; the table is created on first use if schema.sql
// hasn't been run against the live database yet — see ensureOtpTable below,
// added after a missing-table 503 turned out to be exactly what "sign-in
// doesn't work" looked like in practice); the shared limiter in
// lib/rateLimit.js (D1-backed when env.DB is configured, per-isolate
// in-memory Map otherwise — the same honest tradeoff already documented
// there, kept purely so the flow still works end-to-end with nothing
// provisioned, with no guarantee a pending code survives a request landing
// on a different edge isolate mid-flow).
//
// Security properties of the OTP path specifically:
//   - The 6-digit code is drawn from crypto.getRandomValues with rejection
//     sampling per digit (never Math.random, never modulo-biased).
//   - The raw code is never stored anywhere, in memory or in D1 — only
//     SHA-256(email + ":" + code) is kept, the same "hash only, ever" rule
//     applied to session tokens and magic-link tokens elsewhere in this file.
//   - A `cb_pending_auth` cookie carries a random opaque token that must
//     ALSO match (as a hash) before a code guess is even considered. An
//     attacker who never called send-code for a given address — and so never
//     received that cookie — cannot attempt a single guess against
//     verify-code for it, regardless of how many requests they send.
//   - Five wrong guesses burns the pending code outright. A 6-digit space is
//     only one million possibilities; without a hard per-code ceiling on
//     attempts, "rate limited" is theater, not an actual bound.
//
// Security model (legacy full mode): passwords are PBKDF2-hashed (100k
// iterations, Cloudflare workerd max) with a unique random salt per account.
// Sessions are HMAC-SHA256-signed JWTs in an HttpOnly cookie. Magic-link
// tokens stored as SHA-256 hashes only.

const ALLOWED_ORIGINS = [
  "https://askcerebrum.org",
  "https://www.askcerebrum.org",
  "https://cerebrum-2pz.pages.dev",
];
const PAGES_PREVIEW_RE = /^https:\/\/[a-z0-9-]+\.cerebrum-2pz\.pages\.dev$/i;

function originAllowed(origin) {
  if (!origin) return true;
  return ALLOWED_ORIGINS.some((o) => origin === o) || PAGES_PREVIEW_RE.test(origin);
}

// Single shared default "from" address for every Resend send in this file.
// This used to be two separately-typed literals — sendOtpEmail's fallback
// had a hyphen ("no-reply@"), sendMagicLinkEmail's didn't ("noreply@") — and
// Resend rejects a send outright if the "from" address isn't a sender/domain
// actually verified on the account. Whichever of the two happened to be the
// real verified one, the OTHER path was silently guaranteed to fail with
// exactly the "couldn't send" 503 being reported. One constant now; set
// env.RESEND_FROM in the Pages project to override it for both paths at
// once instead of two places that can drift apart again.
const RESEND_FROM_DEFAULT = "Cerebrum <noreply@askcerebrum.org>";

// Accepts either a plain header object (existing call sites) or a Headers
// instance. The Headers path is what lets verify-code attach TWO Set-Cookie
// values to one response (the new session cookie plus clearing the spent
// pending-auth cookie) — a plain object literal can't hold two entries under
// the same key, but Headers.append() can, and Cloudflare's runtime correctly
// serializes each as its own Set-Cookie line rather than comma-joining them.
function json(data, status, headers) {
  const h = headers instanceof Headers ? headers : new Headers(headers || {});
  if (!h.has("Content-Type")) h.set("Content-Type", "application/json");
  /* Converged error shape (2026-12-15), applied in this one place so no
   * error site in this file can drift from it again: ok false, a stable
   * code, and the plain message at top level. The error string stays
   * byte for byte because the client throws it at the user verbatim
   * (apiAuth in src/appUtils.js), and a code a site already sets keeps
   * its exact value. Sites that set no code get the plain status word.
   * Success bodies pass through untouched. No gate moves. */
  if (status >= 400 && data && typeof data.error === "string") {
    const fallbackCode = {
      400: "bad_request", 401: "unauthenticated", 403: "forbidden",
      404: "not_found", 409: "conflict", 429: "rate_limited",
      500: "internal_error", 503: "auth_unavailable",
    }[status] || "error";
    data = {
      ...data,
      ok: false,
      code: typeof data.code === "string" && data.code ? data.code : fallbackCode,
      message: typeof data.message === "string" && data.message ? data.message : data.error,
    };
  }
  return new Response(JSON.stringify(data), { status, headers: h });
}

/* The bounded body reader refusal already carries ok, error, and code.
 * Add the top level message beside it so it reads the same way as
 * every other error body from this route. */
async function withMessageField(res) {
  try {
    const body = await res.clone().json();
    if (body && typeof body.error === "string" && !("message" in body)) {
      return new Response(JSON.stringify({ ...body, ok: false, message: body.error }), {
        status: res.status, headers: res.headers,
      });
    }
  } catch { /* not JSON, pass the refusal through untouched */ }
  return res;
}

function isValidEmail(email) {
  return (
    typeof email === "string" &&
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

// ── Lightweight session cookie for the fallback path ──────────────────
// When D1 isn't available, we still need to give the frontend a working
// auth loop. This produces a plain base64url-encoded JSON payload in the
// cookie — NOT cryptographically signed (no secret available), so it is
// NOT tamper-proof. That's an honest, documented limitation of running
// without secrets configured. The moment JWT_SECRET is set, the real JWT
// path takes over.

const COOKIE_NAME = "cb_sess";
const THIRTY_DAYS = 60 * 60 * 24 * 30;

/* SECURITY INVARIANT: there is no session this server cannot verify.
 *
 * What used to be here was a "fallback mode": when env.DB was unbound, the
 * endpoint issued `cb_sess` as base64url(JSON({email, ts})) with no signature
 * and no secret, and readFallbackToken() trusted whatever came back. Three
 * separate full-authentication bypasses followed from it — forge the cookie
 * directly, POST login with any non-empty password, or POST signup for an
 * address you do not own — and they activated on nothing more than a missing
 * or renamed D1 binding. A deployment could be silently downgraded from real
 * sessions to "trust the client" by an infrastructure change.
 *
 * Authentication now fails closed. If the database is unavailable, this
 * endpoint returns 503 and nobody is signed in. An outage that logs everyone
 * out is a bad afternoon; an outage that lets anyone log in as anyone is
 * unrecoverable.
 *
 * Session issuance lives entirely in functions/lib/authHelpers.js: a signed
 * JWT when JWT_SECRET is set, otherwise an opaque random token stored hashed
 * in D1. Both are verifiable. Neither can be minted by a client.
 */

// ── Pending-auth cookie (OTP flow only) ─────────────────────────────────
// Short-lived, holds a random opaque token — never anything derived from the
// email or the code, so there is nothing in it for a client to compute or
// forge. verify-code hashes it and compares against the hash stored
// alongside the pending code; see the file-level comment for why this
// matters.

const PENDING_COOKIE = "cb_pending_auth";
const OTP_TTL_MS = 15 * 60 * 1000;
// Hard ceiling on wrong guesses per issued code. A 6-digit space is only one
// million possibilities; without a per-code bound, "rate limited" is theater.
const OTP_MAX_ATTEMPTS = 5;

// Module-local constant-time hex comparison, shared by the exported OTP
// decision logic below and the verify-code handler, so the unit tests in
// tests/auth-security.mjs exercise the exact primitive the live path uses.
function otpHexEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ── OTP attempt decision (pure; exported for unit tests) ──────────────
 *
 * Decides what a verification attempt MEANS without touching storage, so
 * the rules — expiry, single-use, attempt burn, cookie pairing — can be
 * tested without a database. The handler in onRequest binds these decisions
 * to D1 transitions via runOtpAttempt's `store` argument.
 *
 * Check order is load-bearing:
 *   expired > exhausted > no_cookie > bad_flow > bad_code > valid
 * "exhausted" is evaluated BEFORE the cookie pairing check, matching the
 * handler's historical order: a burned code is burned regardless of which
 * cookie (if any) arrived with the request.
 */
export function decideOtpAttempt(row, { codeHash, flowHash, now = Date.now() } = {}) {
  if (!row) return "no_row";
  if (typeof row.expires_at === "number" && row.expires_at <= now) return "expired";
  if ((row.attempts | 0) >= OTP_MAX_ATTEMPTS) return "exhausted";
  if (!flowHash) return "no_cookie";
  if (!otpHexEqual(flowHash, String(row.flow_hash))) return "bad_flow";
  if (!otpHexEqual(codeHash, String(row.code_hash))) return "bad_code";
  return "valid";
}

/* Applies an OTP attempt against a storage backend.
 *
 * `store` is the only thing that touches persistence:
 *   getOtpRow(emailLower)    -> the pending row, or null
 *   consumeOtpRow(emailLower) -> delete the pending row (single-use burn)
 *   bumpOtpAttempts(emailLower) -> increment the wrong-guess counter
 *
 * Transitions:
 *   valid     -> consume (a correct code can never be replayed)
 *   bad_code  -> bump attempts; the NEXT wrong guess after the 5th finds a
 *                burned row, because "exhausted" consumes too
 *   expired / exhausted -> consume (dead rows are swept, never left live)
 *   no_row / no_cookie / bad_flow -> no state change; the attacker learns
 *                nothing and the legitimate pending code is untouched
 *
 * Returns the decision string; the handler maps anything but "valid" to the
 * same generic response so the reason never becomes an oracle.
 */
export async function runOtpAttempt(store, emailLower, { codeHash, flowHash, now = Date.now() } = {}) {
  const row = await store.getOtpRow(emailLower);
  const decision = decideOtpAttempt(row, { codeHash, flowHash, now });
  if (decision === "valid" || decision === "expired" || decision === "exhausted") {
    await store.consumeOtpRow(emailLower);
  } else if (decision === "bad_code") {
    await store.bumpOtpAttempts(emailLower);
  }
  return decision;
}

/* Signup handle derivation. The derived handle has to pass the profile
 * route shape in src/routeClassify.js (HANDLE_PATTERN there, duplicated
 * in functions/api/data.js): 2 to 40 letters, digits, dots or
 * underscores, a letter or digit at both ends. The old derivation only
 * stripped to letters, digits and underscores, so a@x.com got the one
 * letter handle a and _ab@x.com got _ab, and both copied profile links
 * 404ed. Now: lowercase, strip to letters digits underscores (dots and
 * hyphens in the local part go, as before), trim underscores off both
 * ends, fall back to user when nothing usable is left, pad a single
 * character, and cap at 30 so the four digit collision suffix below
 * stays valid and inside 40. Exported for unit tests. */
export function deriveSignupUsername(emailLower) {
  let base = String(emailLower || "").split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "");
  base = base.replace(/^_+|_+$/g, "").slice(0, 30).replace(/_+$/g, "");
  if (!base) base = "user";
  if (base.length === 1) base = base + "1";
  return base;
}

/* Case insensitive handle uniqueness backstop, the same guarded runtime
 * index functions/api/data.js ensures: CREATE UNIQUE INDEX on
 * LOWER(username), memoized per isolate, failure logged and swallowed
 * so pre-existing case variant duplicates cannot crash signup. The
 * lowercase derivation plus the LOWER(username) conflict check in the
 * signup loop stop new variants even where the index cannot build yet,
 * and a later isolate retries the index. */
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

function pendingCookieHeader(token, isSecure) {
  return `${PENDING_COOKIE}=${token}; Path=/; Max-Age=${Math.floor(OTP_TTL_MS / 1000)}; HttpOnly; SameSite=Lax${isSecure ? "; Secure" : ""}`;
}
function clearPendingCookieHeader(isSecure) {
  return `${PENDING_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${isSecure ? "; Secure" : ""}`;
}
function getPendingCookie(request) {
  const raw = request.headers.get("Cookie") || "";
  const match = raw.match(new RegExp(`(?:^|;\\s*)${PENDING_COOKIE}=([^;]+)`));
  return match ? match[1] : null;
}

// otp_codes is a NEW table — it did not exist before this OTP flow shipped,
// which means it only exists in a live D1 database once someone has
// actually run schema.sql against it (a separate, manual `wrangler d1
// execute` step from deploying this file). Forgetting that step looks
// EXACTLY like "sign in doesn't work": env.DB is bound, so fullMode is true
// and every code path below assumes the table is there, but the INSERT a
// few lines down throws "no such table: otp_codes", the catch around it
// returns a generic "temporarily unavailable" 503, and nothing about that
// experience tells anyone what actually went wrong. Rather than depend on a
// migration step someone has to remember to run separately, this creates
// the table itself, once per isolate, the moment it's first needed —
// CREATE TABLE IF NOT EXISTS is a no-op once schema.sql (or this) has
// already created it, so this is always safe to call.
let _otpTableEnsured = false;
async function ensureOtpTable(env) {
  if (_otpTableEnsured) return;
  await env.DB.exec(
    "CREATE TABLE IF NOT EXISTS otp_codes (email_lower TEXT NOT NULL PRIMARY KEY, code_hash TEXT NOT NULL, flow_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)"
  );
  _otpTableEnsured = true;
}

// Passkeys (WebAuthn). Two tables, both created idempotently on first use:
//
// passkey_credentials — one row per registered authenticator. The public
// key is stored as a JWK JSON string (only ES256 P-256 is accepted, so the
// shape is fixed). sign_count tracks the authenticator's counter for
// clone detection. credential_id is the lookup key and globally unique.
//
// passkey_challenges — single-use ceremony challenges. A challenge is
// bound to either a user_id (registration, which requires a session) or
// an email_lower (authentication, pre-session). Rows expire after 5
// minutes and are deleted when consumed; a challenge that never gets used
// simply rots until the next sweep deletes it.
let _passkeyTablesEnsured = false;
async function ensurePasskeyTables(env) {
  if (_passkeyTablesEnsured) return;
  await env.DB.exec(
    "CREATE TABLE IF NOT EXISTS passkey_credentials (id TEXT NOT NULL PRIMARY KEY, user_id TEXT NOT NULL, credential_id TEXT NOT NULL UNIQUE, public_key_jwk TEXT NOT NULL, sign_count INTEGER NOT NULL DEFAULT 0, label TEXT, created_at INTEGER NOT NULL, last_used_at INTEGER)"
  );
  await env.DB.exec(
    "CREATE INDEX IF NOT EXISTS idx_passkey_credentials_user ON passkey_credentials (user_id)"
  );
  await env.DB.exec(
    "CREATE TABLE IF NOT EXISTS passkey_challenges (challenge TEXT NOT NULL PRIMARY KEY, user_id TEXT, email_lower TEXT, purpose TEXT NOT NULL, rp_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)"
  );
  _passkeyTablesEnsured = true;
}

// The relying party ID is the registrable domain the ceremony runs on.
// Derived from the request Origin (falling back to the Host header),
// because the same code serves askcerebrum.org and preview deployments,
// and a hardcoded RP ID would break passkeys on every preview URL.
// Localhost is allowed for development; anything else must be a plain
// hostname (no port, no scheme) or the ceremony is refused.
function rpIdForRequest(request, corsOrigin) {
  const fromOrigin = (corsOrigin || "").startsWith("http")
    ? (() => { try { return new URL(corsOrigin).hostname; } catch { return ""; } })()
    : "";
  const host = fromOrigin || (request.headers.get("Host") || "").split(":")[0] || "";
  if (!/^[a-z0-9]([a-z0-9\-\.]*[a-z0-9])?$/i.test(host)) return null;
  return host.toLowerCase();
}

function expectedOriginFor(rpId, request) {
  if (rpId === "localhost" || rpId === "127.0.0.1" || rpId === "[::1]") return `http://${rpId}`;
  // Pages serves the real site over https; preview deployments too.
  // The Origin header on the ceremony request is the source of truth —
  // but it must match the RP ID's registrable domain, which the caller
  // verifies before invoking this.
  const proto = request.headers.get("X-Forwarded-Proto") || "https";
  return `${proto}://${rpId}`;
}

// Pending OTP codes live in D1 (otp_codes). There is no secondary store:
// a code this server cannot verify against durable storage is a code it
// must not accept.
// Six random digits, rejection-sampled so every digit is uniformly 0-9 (a
// plain `byte % 10` is very slightly biased toward 0-5 since 256 isn't a
// multiple of 10 — not a large bias, but there's no reason to accept even a
// small one for something guarding account access). Never Math.random,
// which is not a CSPRNG and has no business generating anything
// security-relevant.
function randomOtp() {
  let out = "";
  for (let i = 0; i < 6; i++) {
    let byte;
    do {
      byte = crypto.getRandomValues(new Uint8Array(1))[0];
    } while (byte >= 250); // 250 = 25 * 10, the largest multiple of 10 under 256
    out += String(byte % 10);
  }
  return out;
}

async function sendOtpEmail(env, email, code, isLocalDev) {
  if (!env.RESEND_API_KEY) {
    /* SECURITY: this used to write the live sign-in code and the address it
     * belonged to into the log stream in plaintext, and then return TRUE —
     * so send-code reported success, no email was ever sent, and every
     * outstanding credential sat in the logs. It failed open on a single
     * missing environment variable, which is exactly the condition a
     * misconfigured production deploy is in.
     *
     * Local development gets the code through the same door, but only when
     * the operator has deliberately opted in by setting CEREBRUM_DEV_OTP=1
     * in .dev.vars, and never on a real hostname. The hostname half of
     * that sentence was comment only until 2026-12-30: the flag alone
     * logged live codes on any host it was set on. The caller passes
     * the local host fact it already computed from the request URL.
     * Missing config is now an outage, which is visible, rather than a
     * silent credential leak. */
    if (isLocalDev && String(env.CEREBRUM_DEV_OTP || "") === "1") {
      console.log("OTP_DEV (dev-only, CEREBRUM_DEV_OTP=1):", code);
      return true;
    }
    console.error("send-code: RESEND_API_KEY is not configured — cannot deliver sign-in codes");
    return false;
  }
  const from = env.RESEND_FROM || RESEND_FROM_DEFAULT;
  const html = `<div style="background:#040508;padding:48px 24px;font-family:'Space Grotesk','Segoe UI',Helvetica,Arial,sans-serif;">
  <div style="max-width:420px;margin:0 auto;">
    <div style="font-size:20px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;margin-bottom:32px;">Cerebrum&#8482;</div>
    <div style="background:#0c0e14;border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:32px;">
      <div style="font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:rgba(255,255,255,0.45);margin-bottom:18px;">Your secure sign-in code</div>
      <div style="font-size:38px;font-weight:700;letter-spacing:0.18em;color:#ffffff;font-family:'Space Grotesk',monospace;margin-bottom:18px;">${code}</div>
      <div style="font-size:14px;line-height:1.6;color:rgba(255,255,255,0.7);">This code expires in 15 minutes and can only be used once. If you didn't request this, you can safely ignore this email — no account changes without it.</div>
    </div>
    <div style="font-size:12px;color:rgba(255,255,255,0.35);margin-top:24px;line-height:1.6;">Cerebrum is a research instrument that searches real scholarly databases. This is an automated message — replies aren't monitored.</div>
  </div>
</div>`;
  try {
    // 12s hard timeout: a Resend edge that accepts and never answers must
    // not hold the sign-in request open until the platform kills it.
    const { fetchWithTimeout } = await import("../lib/resilience.js");
    const res = await fetchWithTimeout("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: email, subject: "Your Cerebrum sign-in code", html }),
    }, 12000);
    if (!res.ok) {
      // Read and log Resend's actual rejection reason — "domain not
      // verified", "invalid from address", "API key revoked", etc. This
      // never goes in the response to the browser (this endpoint is
      // unauthenticated; anyone on the internet can call it, so third-party
      // API internals don't belong in a public response body) but it does
      // go to Cloudflare's real-time log stream (Pages project → Functions
      // → Logs, or `wrangler pages deployment tail`), which is exactly
      // where to look right after reproducing this.
      const detail = await res.text().catch(() => "<unreadable response body>");
      console.error("OTP email send rejected by Resend:", res.status, detail);
    }
    return res.ok;
  } catch (e) {
    console.error("OTP email send threw:", e);
    return false;
  }
}

// ── Full-mode helpers (only loaded when DB + JWT_SECRET exist) ─────────

let _fullAuth = null;
async function fullAuth() {
  if (!_fullAuth) {
    _fullAuth = await import("../lib/authHelpers.js");
  }
  return _fullAuth;
}

let _rateLimit = null;
async function rateLimit() {
  if (!_rateLimit) {
    _rateLimit = await import("../lib/rateLimit.js");
  }
  return _rateLimit;
}

// Builds the final signed-in response: sets the real session cookie (JWT if
// JWT_SECRET is configured, legacy DB session otherwise) and, when called
// from verify-code, also clears the now-spent pending-auth cookie in the
// SAME response rather than needing a second round trip.
async function issueSession(env, user, isSecure, cors, extraSetCookies = []) {
  const auth = await fullAuth();
  // username/name/affiliation are only ever present on `user` objects the
  // OTP path builds (it selects/inserts them explicitly); the legacy
  // signup/login/magic-verify paths below still pass a plain {id, email}
  // and get `null` for all three here rather than a thrown error — their
  // own SELECT queries weren't touched, so this is what "not fetched on
  // THIS request" looks like, not a bug. A subsequent get-profile call
  // (functions/api/data.js) picks up the real values regardless of path.
  const payload = {
    id: user.id,
    email: user.email,
    username: user.username ?? null,
    name: user.name ?? null,
    affiliation: user.affiliation ?? null,
  };
  const headers = new Headers(cors);
  for (const c of extraSetCookies) headers.append("Set-Cookie", c);
  if (env.JWT_SECRET) {
    // Stamp the account's current session epoch into the token so it can be
    // revoked later (logout, account deletion). See bumpSessionEpoch.
    const { epoch } = await auth.currentSessionEpoch(env, user.id);
    const jwt = await auth.signJWT({ sub: user.id, email: user.email, epoch }, env);
    headers.append("Set-Cookie", auth.jwtCookieHeader(jwt, isSecure));
  } else {
    const token = await auth.createSession(env, user.id);
    headers.append("Set-Cookie", auth.sessionCookieHeader(token, isSecure));
  }
  // The sign-in response is installed directly as client user state
  // (handleAuthed), so it must carry the Pro flags — otherwise every
  // user.isPro gate (Pro themes, Pro features) evaluates false until the
  // next page load re-fetches via GET /api/auth.
  try {
    await auth.ensureUserProfileColumns(env);
    const founderEmail = (env.FOUNDER_EMAIL || "").trim().toLowerCase();
    const isFounder =
      !!founderEmail &&
      String(user.email || "").trim().toLowerCase() === founderEmail;
    if (isFounder) {
      try {
        await env.DB.prepare(
          "UPDATE users SET plan = 'pro', pro_source = 'lifetime', pro_granted_at = COALESCE(pro_granted_at, ?) WHERE id = ? AND (plan IS NULL OR plan != 'pro')"
        ).bind(Date.now(), user.id).run();
      } catch (cbErr) { console.error("[Cerebrum] auth.js if: await env.DB.prepare(:", cbErr); }
    }
    const row = await env.DB.prepare(
      "SELECT plan, pro_source FROM users WHERE id = ?"
    ).bind(user.id).first();
    payload.isPro = !!row && row.plan === "pro";
    payload.proSource = (row && row.pro_source) || null;
    payload.isFounder = isFounder;
  } catch {
    payload.isPro = false;
    payload.proSource = null;
    payload.isFounder = false;
  }
  return json({ success: true, user: payload }, 200, headers);
}

// ══════════════════════════════════════════════════════════════════════
// Request handler
// ══════════════════════════════════════════════════════════════════════

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  /* Whether the session cookie carries `Secure`.
   *
   * This was derived purely from the request URL's protocol, so anything
   * terminating TLS upstream and forwarding http:// produced a session cookie
   * with no Secure flag — under the same cookie name, which meant it was then
   * also sent on the real https origin. Localhost is the one legitimate
   * http case; everything else gets Secure whatever the protocol says. */
  const hostname = url.hostname;
  const isLocalDev = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  const isSecure = !isLocalDev;

  const reqOrigin = request.headers.get("Origin") || "";
  const corsOrigin =
    ALLOWED_ORIGINS.includes(reqOrigin) || PAGES_PREVIEW_RE.test(reqOrigin)
      ? reqOrigin
      : "https://askcerebrum.org";
  const cors = {
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin",
  };

  /* Origin is checked BEFORE the preflight is answered. The old order replied
   * 204 with Allow-Credentials to origins it was about to reject. */
  if (!originAllowed(reqOrigin)) return json({ error: "Request blocked.", code: "origin_not_allowed" }, 403, cors);
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: cors });

  /* CSRF: every action on this endpoint mutates authentication state, so a
   * POST must prove it came from one of our own pages. `originAllowed`
   * deliberately permits a MISSING Origin (same-origin GETs omit it), which
   * makes it useless as a write-path control on its own — SameSite=Lax was
   * carrying that load alone, and Lax does not cover a top-level cross-site
   * form POST. Sec-Fetch-Site is browser-set and unspoofable by page script;
   * an allowlisted Origin is the other acceptable proof. */
  if (request.method === "POST") {
    const site = request.headers.get("Sec-Fetch-Site") || "";
    const originOk = reqOrigin && (ALLOWED_ORIGINS.includes(reqOrigin) || PAGES_PREVIEW_RE.test(reqOrigin));
    if (!originOk && site !== "same-origin") {
      return json({ error: "Request blocked.", code: "origin_not_allowed" }, 403, cors);
    }
  }

  /* Fail closed. Every branch below assumes a verifiable session store; if
   * there isn't one, we say so rather than inventing a weaker one. 503 (not
   * 500) because this is availability, not a client error, and Retry-After
   * tells a well-behaved client to come back. */
  if (!env || !env.DB) {
    console.error("auth: D1 binding missing — refusing to authenticate");
    return json(
      { error: "Sign-in is temporarily unavailable. Please try again shortly.", code: "auth_unavailable" },
      503,
      { ...cors, "Retry-After": "30" }
    );
  }

  // ── Rate limiting (both modes) ──────────────────────────────────────
  // Used to only run in full mode; moved outside that gate because a
  // deployment can have RESEND_API_KEY configured (and so can actually send
  // OTP emails) before D1 is provisioned, and an unthrottled send-code in
  // that state is a free way to spam an arbitrary inbox or burn Resend
  // sending quota. checkRateLimit() itself is DB-independent — it prefers
  // env.DB and falls back to a per-isolate in-memory counter — so
  // calling it here has no dependency on fullMode either.
  {
    const { checkRateLimit } = await rateLimit();
    const { clientIp, privacyKey } = await import("../lib/http.js");
    /* X-Forwarded-For is no longer consulted. It is a client-settable header,
     * so honouring it let anyone rotate their own rate-limit bucket by
     * changing a string — which is the same as having no limiter. On
     * Cloudflare, CF-Connecting-IP is set at the edge and cannot be spoofed.
     *
     * The key is hashed under a server secret before it reaches storage:
     * rate-limit rows are long-lived, and `authip:203.0.113.7` is a durable
     * record of who tried to sign in and when. */
    const ipKey = await privacyKey("authip", clientIp(request), env);
    if (!(await checkRateLimit(env, ipKey, 40, 60000))) {
      return json(
        { error: "Too many requests. Please wait a moment." },
        429,
        { ...cors, "Retry-After": "30" }
      );
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // GET — session check ("who am I?")
  // ═══════════════════════════════════════════════════════════════════
  if (request.method === "GET") {
    try {
      const auth = await fullAuth();
      const user = await auth.getSessionUser(request, env);
      if (user) {
        // Pro tier (2026-09-15): the client needs to know the caller's plan
        // (badge, gated palettes/backgrounds) and whether this session is
        // the founder (grant-Pro panel). One indexed lookup; failures keep
        // the signed-in user but report non-Pro, never a broken session.
        try {
          await auth.ensureUserProfileColumns(env);
          const founderEmail = (env.FOUNDER_EMAIL || "").trim().toLowerCase();
          const isFounder =
            !!founderEmail &&
            String(user.email || "").trim().toLowerCase() === founderEmail;
          // The founder is Pro by definition: a one-time self-grant on
          // first sight (idempotent — after the first grant plan is 'pro'
          // and this never writes again). A failed grant must never break
          // the session; the worst case is the founder grants themselves
          // from the Pro panel instead.
          if (isFounder) {
            try {
              await env.DB.prepare(
                "UPDATE users SET plan = 'pro', pro_source = 'lifetime', pro_granted_at = COALESCE(pro_granted_at, ?) WHERE id = ? AND (plan IS NULL OR plan != 'pro')"
              ).bind(Date.now(), user.id).run();
            } catch (cbErr) { console.error("[Cerebrum] auth.js if: await env.DB.prepare(:", cbErr); }
          }
          const row = await env.DB.prepare(
            "SELECT plan, pro_source FROM users WHERE id = ?"
          ).bind(user.id).first();
          user.isPro = !!row && row.plan === "pro";
          user.proSource = (row && row.pro_source) || null;
          user.isFounder = isFounder;
        } catch {
          user.isPro = false;
          user.proSource = null;
        }
      }
      return json({ user }, 200, cors);
    } catch (e) {
      // A failure here means we could not VERIFY a session, which is not the
      // same as "no session" — but the safe rendering of an unverifiable
      // session is signed out.
      console.error("Auth GET error:", e);
      return json({ user: null }, 200, cors);
    }
  }

  if (request.method !== "POST") {
    return json({ ok: false, error: "Method not allowed.", code: "method_not_allowed" }, 405, cors);
  }

  // 2026-09-12: bounded body read — request.json() alone buffers any size.
  const { readJsonBody } = await import("../lib/http.js");
  const parsed = await readJsonBody(request, cors, 64 * 1024);
  if (!parsed.ok) return withMessageField(parsed.response);
  const body = parsed.body;
  const action = body && typeof body.action === "string" ? body.action : "";

  try {
    const { checkRateLimit } = await rateLimit();

    // ═════════════════════════════════════════════════════════════════
    // send-code / verify-code — the OTP flow, both modes share the shape,
    // only where the pending state lives differs (D1 row vs. in-memory).
    // ═════════════════════════════════════════════════════════════════

    if (action === "send-code") {
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (!isValidEmail(email))
        return json({ error: "Enter a valid email address." }, 400, cors);
      const emailLower = email.toLowerCase();
      /* Two dimensions, because one was not enough. The per-email cap stopped
       * one address being bombarded, but nothing capped a single caller
       * requesting codes for MANY addresses — a mail-bombing primitive and a
       * way to burn the email provider's quota, throttled only by the 40/min
       * global. Both keys are hashed so neither an address nor an IP is
       * stored in plaintext. */
      const { clientIp: _ip, privacyKey: _pk } = await import("../lib/http.js");
      const sendIpKey = await _pk("otp-send-ip", _ip(request), env);
      if (!(await checkRateLimit(env, sendIpKey, 12, 15 * 60000))) {
        return json({ error: "Too many sign-in codes requested. Please wait a few minutes.", code: "rate_limited" }, 429, { ...cors, "Retry-After": "300" });
      }
      const sendKey = await _pk("otp-send", emailLower, env);
      if (!(await checkRateLimit(env, sendKey, 5, 15 * 60000))) {
        return json(
          { error: "Too many codes requested for this email. Try again later." },
          429,
          { ...cors, "Retry-After": "900" }
        );
      }
      /* Mail-bombing backstop: the 5-per-15-minutes cap stops a burst, but a
       * caller rotating IPs — or simply waiting out each window — could still
       * drip-feed unwanted OTP emails into a victim's inbox all day (5 per
       * 15 minutes is ~480 a day). Nobody legitimately needs more than a
       * couple of sign-in codes a day, so each address gets 10 sends per
       * rolling 24 hours on top of the burst cap. This is the per-email
       * backoff the abuse review called for: no CAPTCHA friction on the
       * sign-in form, but the endpoint stops being a usable mail-bombing
       * primitive. */
      const sendDayKey = await _pk("otp-send-day", emailLower, env);
      if (!(await checkRateLimit(env, sendDayKey, 10, 24 * 3600000))) {
        return json(
          { error: "Too many codes requested for this email. Try again tomorrow." },
          429,
          { ...cors, "Retry-After": "3600" }
        );
      }

      const auth = await fullAuth(); // pure crypto helpers — no DB/JWT dependency
      const code = randomOtp();
      const flowToken = auth.randomToken(24);
      const codeHash = await auth.hashOtp(env, emailLower, code);
      const flowHash = await auth.sha256Hex(flowToken);
      const now = Date.now();

      {
        try {
          await ensureOtpTable(env);
          await env.DB.prepare(
            "INSERT OR REPLACE INTO otp_codes (email_lower, code_hash, flow_hash, attempts, created_at, expires_at) VALUES (?, ?, ?, 0, ?, ?)"
          )
            .bind(emailLower, codeHash, flowHash, now, now + OTP_TTL_MS)
            .run();
        } catch (e) {
          // ensureOtpTable() above should make this unreachable in practice,
          // but fail closed rather than silently pretending a code was
          // issued that verify-code could never check against.
          console.error("send-code DB write failed:", e);
          return json(
            { error: "Sign-in is temporarily unavailable. Please try again shortly." },
            503,
            cors
          );
        }
      }

      const sent = await sendOtpEmail(env, email, code, isLocalDev);
      if (!sent) {
        return json(
          { error: "Couldn't send the sign-in code right now. Please try again shortly." },
          503,
          cors
        );
      }
      return json({ ok: true }, 200, { ...cors, "Set-Cookie": pendingCookieHeader(flowToken, isSecure) });
    }

    if (action === "verify-code") {
      const email = typeof body.email === "string" ? body.email.trim() : "";
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const emailLower = email.toLowerCase();
      // Client always sees the same generic message — telling an attacker
      // WHY a guess failed (wrong code vs. no pending code vs. expired vs.
      // missing cookie) is a free enumeration/timing oracle. The reason
      // still goes to the server log, since "sign-in doesn't work" reports
      // are otherwise impossible to diagnose after the fact.
      const fail = (reason) => {
        console.error("verify-code rejected:", reason, "email:", emailLower);
        return json({ error: "Invalid or expired code." }, 401, cors);
      };

      if (!isValidEmail(email) || !/^\d{6}$/.test(code)) return fail("malformed email or code in request body");
      const { privacyKey: _pk2 } = await import("../lib/http.js");
      const verifyKey = await _pk2("otp-verify", emailLower, env);
      if (!(await checkRateLimit(env, verifyKey, 8, 15 * 60000))) {
        return json({ error: "Too many attempts. Please wait a moment." }, 429, { ...cors, "Retry-After": "300" });
      }

      const auth = await fullAuth();
      const flowToken = getPendingCookie(request);

      {
        await ensureOtpTable(env);
        await auth.ensureUserProfileColumns(env);
        await ensureUsernameLowerIndex(env);
        await auth.ensureSocialTables(env);
        // Computed unconditionally, even when no row exists: a uniform cost
        // here means the presence or absence of a pending code does not leak
        // through timing.
        const codeHash = await auth.hashOtp(env, emailLower, code);
        const flowHash = flowToken ? await auth.sha256Hex(flowToken) : null;
        const store = {
          getOtpRow: (e) => env.DB.prepare("SELECT * FROM otp_codes WHERE email_lower = ?").bind(e).first(),
          consumeOtpRow: (e) => env.DB.prepare("DELETE FROM otp_codes WHERE email_lower = ?").bind(e).run(),
          bumpOtpAttempts: (e) => env.DB.prepare("UPDATE otp_codes SET attempts = attempts + 1 WHERE email_lower = ?").bind(e).run(),
        };
        const decision = await runOtpAttempt(store, emailLower, { codeHash, flowHash });
        /* Every non-"valid" decision returns the same generic response. This
         * used to answer a burned code with a distinct 429, which let anyone
         * probe whether a sign-in code was currently pending for an address
         * they do not own (and whether five guesses had already landed on
         * it). The reason still goes to the server log, where it belongs. */
        if (decision !== "valid") return fail(`otp decision: ${decision}`);

        // email_lower, not email, is the lookup key here — same as every
        // other query in this file — so "Foo@x.com" and "foo@x.com" resolve
        // to the same account instead of silently creating two.
        let user = await env.DB.prepare("SELECT id, email, username, name, affiliation FROM users WHERE email_lower = ?")
          .bind(emailLower)
          .first();
        if (!user) {
          const id = auth.newId("u");
          const nowTs = Date.now();
          // users.username carries a real UNIQUE constraint on the live
          // table, and the default here is just the email's local part —
          // two different domains can easily share one ("info@", "admin@",
          // "contact@"), so the plain derived value WILL collide sooner or
          // later. Retry with a short random suffix on that specific
          // failure rather than letting a collision surface as a raw 500
          // on what should be a routine signup.
          const baseUsername = deriveSignupUsername(emailLower);
          let username = baseUsername;
          let inserted = false;
          for (let attempt = 0; attempt < 6 && !inserted; attempt++) {
            /* Case insensitive conflict check first: a held handle in
               any case counts as taken, even where the LOWER(username)
               index could not build over older duplicates. Suffixing
               the capped base keeps the result valid and inside 40. */
            const holder = await env.DB.prepare(
              "SELECT id FROM users WHERE LOWER(username) = LOWER(?)"
            ).bind(username).first();
            if (holder) {
              if (attempt === 5) throw new Error("Could not pick a free username at signup.");
              username = `${baseUsername}${Math.floor(1000 + Math.random() * 9000)}`;
              continue;
            }
            try {
              await env.DB.prepare(
                "INSERT INTO users (id, email, email_lower, username, name, affiliation, created_at, last_login_at) VALUES (?, ?, ?, ?, NULL, NULL, ?, ?)"
              )
                .bind(id, email, emailLower, username, nowTs, nowTs)
                .run();
              inserted = true;
            } catch (e) {
              if (attempt === 5 || !/UNIQUE constraint failed:.*(users\.username|idx_users_username_lower)/i.test(String(e && e.message))) throw e;
              username = `${baseUsername}${Math.floor(1000 + Math.random() * 9000)}`;
            }
          }
          user = { id, email, username, name: null, affiliation: null };
          // Genuinely true for anyone whose account is being created during
          // this preview phase — see PROFILE_BADGES' own comment in
          // main.jsx for why the other two badges (peer reviewer, published
          // author) are NOT auto-granted: there's no verification behind
          // them yet, so granting them to everyone would turn an honest
          // "not implemented" gap into a false claim. accolades.id is a
          // plain TEXT primary key on the live table (no autoincrement), so
          // it has to be generated here rather than left for the database.
          await env.DB.prepare("INSERT OR IGNORE INTO accolades (id, user_id, badge_type, granted_at) VALUES (?, ?, 'early_adopter', ?)")
            .bind(auth.newId("acc"), id, nowTs)
            .run();
        } else {
          await env.DB.prepare("UPDATE users SET last_login_at = ? WHERE id = ?")
            .bind(Date.now(), user.id)
            .run();
        }

        return issueSession(env, user, isSecure, cors, [clearPendingCookieHeader(isSecure)]);
      }

    }

    // ═════════════════════════════════════════════════════════════════
    // FULL MODE — legacy DB-backed password / magic-link auth. Kept for any
    // account created before the OTP flow shipped; the frontend no longer
    // has UI for these, but nothing served by them is removed.
    // ═════════════════════════════════════════════════════════════════
    const auth = await fullAuth();

    /* ── logout ────────────────────────────────────────────────────────
     * This used to clear the browser cookie and stop. destroySessionByToken()
     * existed in authHelpers.js and was never called from anywhere, so a
     * captured DB session token stayed valid for its full 30 days after the
     * user pressed "sign out" — on a shared computer, that is the whole point
     * of the button failing.
     *
     * Both session kinds are now revoked. The opaque DB token is deleted. A
     * JWT cannot be deleted (that is what stateless means), so the account's
     * session epoch is bumped instead: getSessionUser refuses any JWT issued
     * before the current epoch, which invalidates every outstanding token for
     * this account at once. That is deliberately "sign out everywhere" rather
     * than "sign out here" — for a research account reached by email code, the
     * safer default is the broader one. */
    // ═════════════════════════════════════════════════════════════════
    // Passkeys (WebAuthn) — "skip codes next time."
    //
    // Registration requires a live session (the OTP flow bootstraps the
    // account; a passkey is then bound to that proven identity). Sign-in
    // via passkey is pre-session: the challenge is bound to the email
    // address, and a successful ceremony issues a session through the same
    // issueSession() path as OTP, so Pro flags and epoch handling are
    // identical.
    //
    // The crypto lives in functions/lib/webauthn.js. This file owns the
    // ceremony state machine: challenge issuance, single-use consumption,
    // credential storage, and clone detection via sign_count.
    // ═════════════════════════════════════════════════════════════════

    if (action === "passkey-status") {
      const me = await auth.getSessionUser(request, env);
      if (!me) return json({ error: "Sign in first.", code: "unauthenticated" }, 401, cors);
      await ensurePasskeyTables(env);
      const rows = await env.DB.prepare(
        "SELECT credential_id, label, created_at, last_used_at FROM passkey_credentials WHERE user_id = ? ORDER BY created_at ASC"
      ).bind(me.id).all();
      return json({ ok: true, credentials: (rows.results || []).map((r) => ({ id: r.credential_id, label: r.label || null, createdAt: r.created_at, lastUsedAt: r.last_used_at || null })) }, 200, cors);
    }

    if (action === "passkey-register-begin") {
      const me = await auth.getSessionUser(request, env);
      if (!me) return json({ error: "Sign in first.", code: "unauthenticated" }, 401, cors);
      const rpId = rpIdForRequest(request, corsOrigin);
      if (!rpId) return json({ error: "Could not determine this site's domain.", code: "bad_rp_id" }, 400, cors);
      await ensurePasskeyTables(env);
      const { randomChallengeB64 } = await import("../lib/webauthn.js");
      const challenge = randomChallengeB64();
      const now = Date.now();
      // Sweep expired challenges opportunistically; a challenge that never
      // gets used rots here otherwise.
      await env.DB.prepare("DELETE FROM passkey_challenges WHERE expires_at < ?").bind(now).run().catch(() => {});
      await env.DB.prepare(
        "INSERT INTO passkey_challenges (challenge, user_id, email_lower, purpose, rp_id, created_at, expires_at) VALUES (?, ?, NULL, 'register', ?, ?, ?)"
      ).bind(challenge, me.id, rpId, now, now + 5 * 60 * 1000).run();
      const existing = await env.DB.prepare(
        "SELECT credential_id FROM passkey_credentials WHERE user_id = ?"
      ).bind(me.id).all();
      return json({
        ok: true,
        challenge,
        rpId,
        user: { id: me.id, name: me.email, displayName: me.email },
        excludeCredentials: (existing.results || []).map((r) => r.credential_id),
      }, 200, cors);
    }

    if (action === "passkey-register-finish") {
      const me = await auth.getSessionUser(request, env);
      if (!me) return json({ error: "Sign in first.", code: "unauthenticated" }, 401, cors);
      const rpId = rpIdForRequest(request, corsOrigin);
      if (!rpId) return json({ error: "Could not determine this site's domain.", code: "bad_rp_id" }, 400, cors);
      const { attestationObject, clientDataJSON, label } = body || {};
      if (typeof attestationObject !== "string" || typeof clientDataJSON !== "string" ||
          attestationObject.length > 20000 || clientDataJSON.length > 8000) {
        return json({ error: "That registration didn't look right. Try again.", code: "bad_request" }, 400, cors);
      }
      await ensurePasskeyTables(env);
      const now = Date.now();
      // Find this session's unconsumed registration challenge. The newest
      // one wins; older ones are left to expire.
      const chal = await env.DB.prepare(
        "SELECT challenge, rp_id FROM passkey_challenges WHERE user_id = ? AND purpose = 'register' AND expires_at > ? ORDER BY created_at DESC LIMIT 1"
      ).bind(me.id, now).first();
      if (!chal) return json({ error: "That registration expired. Start again.", code: "challenge_expired" }, 400, cors);
      if (chal.rp_id !== rpId) return json({ error: "That registration didn't look right. Try again.", code: "rp_mismatch" }, 400, cors);
      const { verifyRegistration, rpIdHashB64 } = await import("../lib/webauthn.js");
      let verified;
      try {
        verified = verifyRegistration({
          attestationObjectB64: attestationObject,
          clientDataJSONB64: clientDataJSON,
          expectedChallengeB64: chal.challenge,
          expectedRpId: rpId,
          expectedOrigin: expectedOriginFor(rpId, request),
        });
      } catch (e) {
        return json({ error: "That registration didn't look right. Try again.", code: "verification_failed" }, 400, cors);
      }
      // Verify the rpIdHash the authenticator signed matches this RP.
      const expectedHash = await rpIdHashB64(rpId);
      if (verified.rpIdHash !== expectedHash) {
        return json({ error: "That registration didn't look right. Try again.", code: "rp_mismatch" }, 400, cors);
      }
      const cleanLabel = typeof label === "string" ? label.trim().slice(0, 60) : null;
      try {
        await env.DB.prepare(
          "INSERT INTO passkey_credentials (id, user_id, credential_id, public_key_jwk, sign_count, label, created_at, last_used_at) VALUES (?, ?, ?, ?, 0, ?, ?, NULL)"
        ).bind(auth.newId("pk"), me.id, verified.credentialIdB64url, JSON.stringify(verified.publicKeyJwk), cleanLabel || null, now).run();
      } catch (e) {
        if (/UNIQUE constraint failed/i.test(String(e && e.message))) {
          return json({ error: "This device is already registered.", code: "already_registered" }, 409, cors);
        }
        throw e;
      } finally {
        // Single-use: the challenge is consumed whether verification
        // succeeded or not, so a captured challenge can't be replayed.
        await env.DB.prepare("DELETE FROM passkey_challenges WHERE challenge = ?").bind(chal.challenge).run().catch(() => {});
      }
      return json({ ok: true, credentialId: verified.credentialIdB64url }, 200, cors);
    }

    if (action === "passkey-auth-begin") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!email || !isValidEmail(email)) return json({ error: "Enter your email first.", code: "bad_request" }, 400, cors);
      const rpId = rpIdForRequest(request, corsOrigin);
      if (!rpId) return json({ error: "Could not determine this site's domain.", code: "bad_rp_id" }, 400, cors);
      await ensurePasskeyTables(env);
      const user = await env.DB.prepare("SELECT id FROM users WHERE email_lower = ?").bind(email).first();
      // Unknown email: return the same shape with no credentials rather
      // than a distinct error, so the existence of an account can't be
      // probed through this endpoint.
      const { randomChallengeB64 } = await import("../lib/webauthn.js");
      const challenge = randomChallengeB64();
      const now = Date.now();
      await env.DB.prepare("DELETE FROM passkey_challenges WHERE expires_at < ?").bind(now).run().catch(() => {});
      await env.DB.prepare(
        "INSERT INTO passkey_challenges (challenge, user_id, email_lower, purpose, rp_id, created_at, expires_at) VALUES (?, ?, ?, 'auth', ?, ?, ?)"
      ).bind(challenge, user ? user.id : null, email, rpId, now, now + 5 * 60 * 1000).run();
      let allowCredentials = [];
      if (user) {
        const rows = await env.DB.prepare(
          "SELECT credential_id FROM passkey_credentials WHERE user_id = ?"
        ).bind(user.id).all();
        allowCredentials = (rows.results || []).map((r) => r.credential_id);
      }
      return json({ ok: true, challenge, rpId, allowCredentials }, 200, cors);
    }

    if (action === "passkey-auth-finish") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const { credentialId, authenticatorData, clientDataJSON, signature } = body || {};
      if (!email || !isValidEmail(email) ||
          typeof credentialId !== "string" || typeof authenticatorData !== "string" ||
          typeof clientDataJSON !== "string" || typeof signature !== "string" ||
          credentialId.length > 2000 || authenticatorData.length > 8000 ||
          clientDataJSON.length > 8000 || signature.length > 2000) {
        return json({ error: "That sign-in didn't look right. Try again.", code: "bad_request" }, 400, cors);
      }
      const rpId = rpIdForRequest(request, corsOrigin);
      if (!rpId) return json({ error: "Could not determine this site's domain.", code: "bad_rp_id" }, 400, cors);
      await ensurePasskeyTables(env);
      const now = Date.now();
      const user = await env.DB.prepare("SELECT id, email, username, name, affiliation FROM users WHERE email_lower = ?").bind(email).first();
      if (!user) return json({ error: "That sign-in didn't look right. Try again.", code: "verification_failed" }, 400, cors);
      const cred = await env.DB.prepare(
        "SELECT public_key_jwk, sign_count FROM passkey_credentials WHERE user_id = ? AND credential_id = ?"
      ).bind(user.id, credentialId).first();
      if (!cred) return json({ error: "That sign-in didn't look right. Try again.", code: "verification_failed" }, 400, cors);
      const chal = await env.DB.prepare(
        "SELECT challenge, rp_id FROM passkey_challenges WHERE email_lower = ? AND purpose = 'auth' AND expires_at > ? ORDER BY created_at DESC LIMIT 1"
      ).bind(email, now).first();
      if (!chal || chal.rp_id !== rpId) {
        return json({ error: "That sign-in expired. Start again.", code: "challenge_expired" }, 400, cors);
      }
      const { verifyAuthentication, rpIdHashB64 } = await import("../lib/webauthn.js");
      let newSignCount;
      try {
        newSignCount = await verifyAuthentication({
          publicKeyJwk: JSON.parse(cred.public_key_jwk),
          authenticatorDataB64: authenticatorData,
          clientDataJSONB64: clientDataJSON,
          signatureB64: signature,
          expectedChallengeB64: chal.challenge,
          expectedRpIdHashB64: await rpIdHashB64(rpId),
          storedSignCount: cred.sign_count || 0,
        });
      } catch (e) {
        await env.DB.prepare("DELETE FROM passkey_challenges WHERE challenge = ?").bind(chal.challenge).run().catch(() => {});
        return json({ error: "That sign-in didn't look right. Try again.", code: "verification_failed" }, 400, cors);
      }
      await env.DB.prepare("DELETE FROM passkey_challenges WHERE challenge = ?").bind(chal.challenge).run().catch(() => {});
      await env.DB.prepare(
        "UPDATE passkey_credentials SET sign_count = ?, last_used_at = ? WHERE user_id = ? AND credential_id = ?"
      ).bind(newSignCount, now, user.id, credentialId).run().catch(() => {});
      await env.DB.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").bind(now, user.id).run().catch(() => {});
      return issueSession(env, user, isSecure, cors);
    }

    if (action === "passkey-remove") {
      const me = await auth.getSessionUser(request, env);
      if (!me) return json({ error: "Sign in first.", code: "unauthenticated" }, 401, cors);
      const { credentialId } = body || {};
      if (typeof credentialId !== "string" || !credentialId) {
        return json({ error: "Pick a passkey to remove.", code: "bad_request" }, 400, cors);
      }
      await ensurePasskeyTables(env);
      const removed = await env.DB.prepare("DELETE FROM passkey_credentials WHERE user_id = ? AND credential_id = ?")
        .bind(me.id, credentialId).run();
      // Zero rows means the credential was already gone (a stale list, a
      // second tab). Claiming success would toast "Passkey removed" for
      // a removal that never happened, so say so plainly instead.
      if (removed && removed.meta && removed.meta.changes === 0) {
        return json({ error: "That passkey was already gone. Refresh the list and check again.", code: "passkey_not_found" }, 404, cors);
      }
      return json({ ok: true }, 200, cors);
    }

    if (action === "logout") {
      try {
        const raw = auth.readSessionCookie(request);
        if (raw) await auth.destroySessionByToken(env, raw);
        const current = await auth.getSessionUser(request, env);
        if (current) await auth.bumpSessionEpoch(env, current.id);
      } catch (e) {
        // Best effort: the cookie is cleared regardless, so the user is signed
        // out of this browser even if revocation failed. Logged, not hidden.
        console.error("logout revocation failed:", e);
      }
      return json({ ok: true }, 200, {
        ...cors,
        "Set-Cookie": auth.clearSessionCookieHeader(isSecure),
      });
    }

    /* ── delete-account ────────────────────────────────────────────────
     * Deletion has to be true, because the Privacy page says it is.
     *
     * The previous version removed five tables: saved sources, collections,
     * history, sessions and the user row. Everything else the account had
     * created stayed in D1 — direct messages including their base64
     * attachment blobs, thread membership, follows in both directions,
     * blocks, accolades, watched topics, call signalling rows, magic links
     * and pending OTP codes. All of it keyed to a user id whose row was gone,
     * so it was not even reachable to delete later.
     *
     * Two records are deliberately kept and anonymised rather than removed:
     * reports this account FILED against other people (deleting your account
     * should not erase a moderation trail others depend on) and reports filed
     * ABOUT it. Both have their user references nulled, so nothing links back
     * to a person. That is stated plainly in the Privacy Center rather than
     * described as complete erasure.
     *
     * The JWT problem is real and handled: with JWT_SECRET set, getSessionUser
     * never touches the database, so a deleted user's cookie would keep
     * authenticating a ghost until it expired. bumpSessionEpoch writes the
     * epoch to a tombstone the verifier checks, and getSessionUser also now
     * confirms the account row still exists.
     *
     * 2026-11-06 (site wide debug, account lane): the purge above still
     * missed every store added after it was written: the Private Vault
     * and its saved items, the e2ee device keys, one time prekeys and
     * backup bundles, push subscriptions, the Pro usage ledger, student
     * verifications, answer votes, document job rows, and the per user
     * budget and usage ledgers. All are purged below now, and
     * tests/account-delete-coverage.mjs enumerates every user keyed
     * table in schema.sql and the code created tables and fails until
     * this handler deals with each one, so the next new table cannot
     * silently orphan data the way these did. Three stores keep their
     * rows but lose the person: reports (a moderation and feedback
     * trail, like content_reports), e2ee_threads (the row is the
     * ciphertext only switch for a thread other people still use;
     * deleting it would silently downgrade them, so only the
     * upgraded_by reference is blanked), and cortex_catalog (published
     * catalog entries stay; the creator email on them is blanked).
     * session_epochs is the one deliberate residue: the tombstone row
     * written below is what refuses this account's outstanding JWTs,
     * and it holds nothing but the id, an epoch counter, and a
     * timestamp. */
    if (action === "delete-account") {
      const current0 = await auth.getSessionUser(request, env);
      if (!current0) return json({ error: "Sign in first.", code: "unauthenticated" }, 401, cors);
      // Nuance #28 — irreversible: the server refuses unless the caller
      // explicitly confirmed. A CSRF-adjacent POST (or a misclick that the
      // client forgot to gate) must never delete an account.
      const conf = requireConfirmation(body, "delete-account");
      if (conf) return json({ error: conf.message, code: conf.code }, conf.status, cors);
      const current = current0;
      const uid = current.id;
      const emailLower = String(current.email || "").toLowerCase();

      // A live subscription must never be orphaned by deleting the
      // account that manages it: the Stripe subscription would keep
      // charging a card with no account left to cancel it from, and
      // signing up again with the same email would not reconnect it.
      // Refuse while pro_source is subscription and send them to the
      // billing portal first. Lifetime and founder rows carry no
      // billing, so they delete fine.
      let billing = null;
      try {
        billing = await env.DB.prepare("SELECT plan, pro_source FROM users WHERE id = ?").bind(uid).first();
      } catch (e) {
        // Billing columns absent means billing was never provisioned on
        // this deployment, so no subscription can exist to orphan. Any
        // other failure blocks deletion rather than guessing.
        if (!/no such (table|column)/i.test(String((e && e.message) || e))) throw e;
      }
      if (billing && billing.pro_source === "subscription") {
        return json(
          { error: "You still have a live subscription. Cancel it in the billing portal first, then delete your account. Deleting now would leave the subscription charging with no account left to manage it from.", code: "subscription_active" },
          409,
          cors
        );
      }

      // Every step below is attempted, but only a missing table is
      // tolerated. Any real failure is collected and stops the deletion
      // before the user row goes and before the session is tombstoned,
      // so the person is still signed in and can simply retry. The old
      // shape logged failures and deleted anyway, orphaning whatever
      // the failed purge left behind with no way back in.
      const failed = [];
      const noteFailure = (label, e) => {
        if (/no such table/i.test(String((e && e.message) || e))) {
          console.error("delete-account step skipped, table absent:", label, e);
          return;
        }
        failed.push(label);
        console.error("delete-account step failed:", label, e);
      };
      const deleteIncomplete = () => json(
        { error: "We could not finish deleting your account. Your account is still here and you are still signed in, so please try again in a bit.", code: "delete_incomplete" },
        500,
        cors
      );

      // Anonymise first, so a failure part-way through never leaves a report
      // pointing at a user row that has already gone.
      const anonymise = [
        ["content_reports_reporter", "UPDATE content_reports SET reporter_id = NULL WHERE reporter_id = ?"],
        ["content_reports_reported", "UPDATE content_reports SET reported_user_id = NULL WHERE reported_user_id = ?"],
        // Feedback reports carry a nullable user_id in the code created
        // shape; the report stays (it is the product's feedback trail),
        // the person on it does not.
        ["reports", "UPDATE reports SET user_id = NULL WHERE user_id = ?"],
        // The row is the thread's ciphertext only switch; blanking the
        // reference severs the link without downgrading the thread for
        // the people still in it.
        ["e2ee_threads", "UPDATE e2ee_threads SET upgraded_by = '' WHERE upgraded_by = ?"],
      ];
      for (const [label, sql] of anonymise) {
        try { await env.DB.prepare(sql).bind(uid).run(); } catch (e) { noteFailure(label, e); }
      }
      // Email keyed references on rows that stay: published catalog
      // entries keep their place in the catalog with the creator email
      // blanked, and creator grants no longer name this account as the
      // grantor.
      for (const [label, sql] of [
        ["cortex_catalog", "UPDATE cortex_catalog SET created_by = '' WHERE created_by = ?"],
        ["cortex_creators_grantor", "UPDATE cortex_creators SET granted_by = '' WHERE granted_by = ?"],
      ]) {
        try { await env.DB.prepare(sql).bind(emailLower).run(); } catch (e) { noteFailure(label, e); }
      }

      // Every table that holds a reference to this account. Each is attempted
      // independently: a table that does not exist on this deployment must not
      // abort the deletion of the ones that do.
      const purges = [
        ["messages",           "DELETE FROM messages WHERE sender_id = ?"],
        ["thread_participants","DELETE FROM thread_participants WHERE user_id = ?"],
        ["call_signals",       "DELETE FROM call_signals WHERE sender_id = ?"],
        ["follows_out",        "DELETE FROM follows WHERE follower_id = ?"],
        ["follows_in",         "DELETE FROM follows WHERE following_id = ?"],
        ["user_blocks_out",    "DELETE FROM user_blocks WHERE blocker_id = ?"],
        ["user_blocks_in",     "DELETE FROM user_blocks WHERE blocked_id = ?"],
        ["accolades",          "DELETE FROM accolades WHERE user_id = ?"],
        ["watched_topics",     "DELETE FROM watched_topics WHERE user_id = ?"],
        ["user_saved_sources", "DELETE FROM user_saved_sources WHERE user_id = ?"],
        ["user_collections",   "DELETE FROM user_collections WHERE user_id = ?"],
        ["user_history",       "DELETE FROM user_history WHERE user_id = ?"],
        ["user_flowcharts",    "DELETE FROM user_flowcharts WHERE user_id = ?"],
        ["user_flowchart_known_ids", "DELETE FROM user_flowchart_known_ids WHERE user_id = ?"],
        ["user_sync_revisions","DELETE FROM user_sync_revisions WHERE user_id = ?"],
        // api_key_usage is keyed by the key id, not the user: clear the
        // usage rows for this account's keys before the keys themselves
        // go, or they orphan against ids that no longer exist.
        ["api_key_usage",      "DELETE FROM api_key_usage WHERE key_id IN (SELECT id FROM api_keys WHERE user_id = ?)"],
        ["api_keys",           "DELETE FROM api_keys WHERE user_id = ?"],
        ["passkey_credentials","DELETE FROM passkey_credentials WHERE user_id = ?"],
        ["passkey_challenges", "DELETE FROM passkey_challenges WHERE user_id = ?"],
        ["sessions",           "DELETE FROM sessions WHERE user_id = ?"],
        // The stores the 2026-11-06 account audit found still standing:
        // the Private Vault and everything in it, the e2ee key material,
        // push endpoints, and every per user ledger.
        ["zk_data_vault",      "DELETE FROM zk_data_vault WHERE user_id = ?"],
        ["zk_saved_items",     "DELETE FROM zk_saved_items WHERE user_id = ?"],
        ["e2ee_devices",       "DELETE FROM e2ee_devices WHERE user_id = ?"],
        ["e2ee_one_time_prekeys", "DELETE FROM e2ee_one_time_prekeys WHERE user_id = ?"],
        ["e2ee_backups",       "DELETE FROM e2ee_backups WHERE user_id = ?"],
        ["push_subscriptions", "DELETE FROM push_subscriptions WHERE user_id = ?"],
        ["pro_usage",          "DELETE FROM pro_usage WHERE user_id = ?"],
        ["student_verifications", "DELETE FROM student_verifications WHERE user_id = ?"],
        ["answer_votes",       "DELETE FROM answer_votes WHERE user_id = ?"],
        ["doc_jobs",           "DELETE FROM doc_jobs WHERE user_id = ?"],
        ["doc_dlq",            "DELETE FROM doc_dlq WHERE user_id = ?"],
        ["tenant_budgets",     "DELETE FROM tenant_budgets WHERE user_id = ?"],
        ["llm_usage",          "DELETE FROM llm_usage WHERE user_id = ?"],
      ];
      for (const [label, sql] of purges) {
        try { await env.DB.prepare(sql).bind(uid).run(); }
        catch (e) { noteFailure(label, e); }
      }
      // Email-keyed rows.
      for (const [label, sql] of [
        ["otp_codes", "DELETE FROM otp_codes WHERE email_lower = ?"],
        ["magic_links", "DELETE FROM magic_links WHERE email_lower = ?"],
        // Pending passkey challenges carry the email with a NULL user_id
        // (they exist before sign in completes), so the user_id purge
        // above never reaches them.
        ["passkey_challenges_email", "DELETE FROM passkey_challenges WHERE email_lower = ?"],
        // A creator grant is keyed by the email itself: without this,
        // the same address signing up again would silently regain
        // creator status the deleted account held.
        ["cortex_creators", "DELETE FROM cortex_creators WHERE email = ?"],
      ]) {
        try { await env.DB.prepare(sql).bind(emailLower).run(); } catch (e) { noteFailure(label, e); }
      }

      // Threads left with no participants are orphans; remove them and any
      // messages still attached so a conversation does not survive both
      // parties leaving.
      try {
        await env.DB.prepare(
          "DELETE FROM messages WHERE thread_id IN (SELECT id FROM threads WHERE id NOT IN (SELECT thread_id FROM thread_participants))"
        ).run();
        await env.DB.prepare(
          "DELETE FROM threads WHERE id NOT IN (SELECT thread_id FROM thread_participants)"
        ).run();
      } catch (e) { noteFailure("orphan_sweep", e); }

      // A real failure anywhere above stops here, before the tombstone
      // and before the user row: the account still exists, the session
      // still works, and retrying reruns the same idempotent steps.
      if (failed.length) {
        console.error("delete-account stopped, retryable:", failed.join(","));
        return deleteIncomplete();
      }

      // Tombstone before the row goes, so any JWT still in flight is refused.
      // If the tombstone write itself fails, stop the same way: the row
      // still stands and the session was not tombstoned, so retry works.
      try { await auth.bumpSessionEpoch(env, uid, { tombstone: true }); }
      catch (e) { console.error("delete-account tombstone:", e); return deleteIncomplete(); }

      try {
        await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(uid).run();
      } catch (e) {
        // If the account row itself cannot be removed, do NOT report success.
        // Claiming deletion that did not happen is worse than an error. The
        // tombstone above already landed, so this session cannot retry;
        // the copy says to email us rather than promising a retry.
        console.error("delete-account: users row delete failed:", e);
        return json(
          { error: "We could not finish deleting your account. Please email us so we can finish it for you.", code: "delete_incomplete" },
          500,
          cors
        );
      }
      return json({ ok: true }, 200, {
        ...cors,
        "Set-Cookie": auth.clearSessionCookieHeader(isSecure),
      });
    }

    return json({ error: "Unknown action.", code: "unknown_action" }, 400, cors);
  } catch (e) {
    console.error("Auth endpoint error:", action, e);
    return json(
      {
        error: "Something went wrong. Please try again.",
        code: "INTERNAL_ERROR",
      },
      500,
      cors
    );
  }
}

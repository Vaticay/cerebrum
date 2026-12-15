/**
 * Afternoon wave Dec 15 2026, lane C. Pins: non 405 local error bodies
 * in callsignal, config, and auth converge on ok false plus top level
 * code and message with the error string clients already read kept
 * byte for byte, and HEAD on API routes answers like GET with no body
 * through the middleware while every gate still applies. Local handler
 * calls only, no network, no real secrets.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const mw = await import(join(root, "functions/_middleware.js"));
const callsignal = await import(join(root, "functions/api/callsignal.js"));
const config = await import(join(root, "functions/api/config.js"));
const auth = await import(join(root, "functions/api/auth.js"));
const vote = await import(join(root, "functions/api/vote.js"));

const failures = [];
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push(name); console.log("FAIL " + name + "\n     " + String(e && e.message || e)); }
}
const req = (path, method, body, headers = {}) => new Request("https://askcerebrum.org" + path, {
  method,
  headers: { Origin: "https://askcerebrum.org", "Content-Type": "application/json", ...headers },
  body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
});
const fakeDb = {
  exec: async () => ({}),
  prepare: () => ({
    bind: () => ({ first: async () => null, all: async () => ({ results: [] }), run: async () => ({ meta: { changes: 1 } }) }),
    first: async () => null, all: async () => ({ results: [] }), run: async () => ({ meta: { changes: 1 } }),
  }),
};
// Production path: the middleware, with next honoring a swapped request
// the way Pages does.
const throughMw = (request, handler, env = {}) =>
  mw.onRequest({ request, env, data: {}, next: (r) => handler({ request: r || request, env }) });

// The converged shape. error stays the exact string old clients read,
// message repeats it for clients that read the shape B field, code is
// the stable machine word, ok is false.
function assertShape(body, code, message) {
  assert.equal(body.ok, false, "ok false");
  assert.equal(body.code, code, "code");
  assert.equal(body.message, message, "message");
  assert.equal(body.error, message, "error string kept");
}

await test("callsignal origin refusal carries the converged shape", async () => {
  const res = await callsignal.onRequest({
    request: req("/api/callsignal", "GET", undefined, { Origin: "https://evil.example" }), env: {},
  });
  assert.equal(res.status, 403);
  assertShape(await res.json(), "origin_not_allowed", "Origin not allowed.");
});
await test("callsignal without a database carries the converged shape", async () => {
  const res = await callsignal.onRequest({ request: req("/api/callsignal", "GET"), env: {} });
  assert.equal(res.status, 503);
  assertShape(await res.json(), "signal_unavailable", "Call signaling is not available right now.");
});
await test("callsignal signed out carries the converged shape", async () => {
  const res = await callsignal.onRequest({ request: req("/api/callsignal", "GET"), env: { DB: fakeDb } });
  assert.equal(res.status, 401);
  assertShape(await res.json(), "unauthenticated", "Sign in required.");
});
await test("config origin refusal carries the converged shape", async () => {
  const res = await config.onRequest({
    request: req("/api/config", "GET", undefined, { Origin: "https://evil.example" }), env: {},
  });
  assert.equal(res.status, 403);
  assertShape(await res.json(), "origin_not_allowed", "Request blocked.");
});
await test("config signed out carries the converged shape and stays vague", async () => {
  const res = await config.onRequest({ request: req("/api/config", "GET"), env: {} });
  assert.equal(res.status, 403);
  assertShape(await res.json(), "not_authorized", "Not authorized.");
});
await test("auth origin refusal carries the converged shape", async () => {
  const res = await auth.onRequest({
    request: req("/api/auth", "POST", { action: "send-code" }, { Origin: "https://evil.example" }), env: {},
  });
  assert.equal(res.status, 403);
  assertShape(await res.json(), "origin_not_allowed", "Request blocked.");
});
await test("auth without a database carries the converged shape", async () => {
  const res = await auth.onRequest({
    request: req("/api/auth", "POST", { action: "send-code", email: "a@example.com" }), env: {},
  });
  assert.equal(res.status, 503);
  assertShape(await res.json(), "auth_unavailable", "Sign-in is temporarily unavailable. Please try again shortly.");
});
await test("auth bad email gains a code beside the kept error string", async () => {
  const res = await auth.onRequest({
    request: req("/api/auth", "POST", { action: "send-code", email: "not an email" }), env: { DB: fakeDb },
  });
  assert.equal(res.status, 400);
  assertShape(await res.json(), "bad_request", "Enter a valid email address.");
});
await test("auth unknown action carries the converged shape", async () => {
  const res = await auth.onRequest({
    request: req("/api/auth", "POST", { action: "nope" }), env: { DB: fakeDb },
  });
  assert.equal(res.status, 400);
  assertShape(await res.json(), "unknown_action", "Unknown action.");
});
await test("auth malformed body refusal carries the converged shape", async () => {
  const res = await auth.onRequest({
    request: req("/api/auth", "POST", "{oops"), env: { DB: fakeDb },
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.equal(body.code, "invalid_json");
  assert.equal(typeof body.error, "string");
  assert.equal(body.message, body.error);
});
await test("auth whoami success body is untouched", async () => {
  const res = await auth.onRequest({ request: req("/api/auth", "GET"), env: { DB: fakeDb } });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { user: null });
});
await test("no local error literal in callsignal or config skips the helper", async () => {
  for (const f of ["functions/api/callsignal.js", "functions/api/config.js"]) {
    const src = readFileSync(join(root, f), "utf8");
    assert.ok(!src.includes("JSON.stringify({ error:"), f + " still builds an error body by hand");
    assert.ok(!src.includes("JSON.stringify({\n          error:"), f + " still builds an error body by hand");
  }
});
await test("middleware unknown api path error carries the converged shape", async () => {
  const res = await throughMw(req("/api/nope", "GET"), async () =>
    new Response("<html>not found</html>", { status: 404, headers: { "Content-Type": "text/html" } }));
  assert.equal(res.status, 404);
  assertShape(await res.json(), "not_found", "That endpoint does not exist.");
});
await test("middleware handler throw error carries the converged shape", async () => {
  const res = await throughMw(req("/api/nope", "GET"), async () => { throw new Error("boom"); });
  assert.equal(res.status, 500);
  assertShape(await res.json(), "internal_error", "Something went wrong. Please try again.");
});

await test("HEAD config answers like GET with no body and the gate intact", async () => {
  const get = await throughMw(req("/api/config", "GET"), config.onRequest);
  const getLen = new TextEncoder().encode(await get.text()).length;
  const head = await throughMw(req("/api/config", "HEAD"), config.onRequest);
  assert.equal(head.status, 403);
  assert.equal(await head.text(), "");
  assert.equal(Number(head.headers.get("content-length")), getLen);
  assert.ok((head.headers.get("allow") || "").includes("HEAD"), "Allow names HEAD");
});
await test("HEAD auth whoami answers 200 with no body", async () => {
  const get = await throughMw(req("/api/auth", "GET"), auth.onRequest, { DB: fakeDb });
  const getLen = new TextEncoder().encode(await get.text()).length;
  const head = await throughMw(req("/api/auth", "HEAD"), auth.onRequest, { DB: fakeDb });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  assert.equal(Number(head.headers.get("content-length")), getLen);
});
await test("HEAD callsignal meets the database gate, not a 405", async () => {
  const head = await throughMw(req("/api/callsignal", "HEAD"), callsignal.onRequest);
  assert.equal(head.status, 503);
  assert.equal(await head.text(), "");
});
await test("HEAD on a POST only route stays 405 with Allow and no body", async () => {
  const head = await throughMw(req("/api/vote", "HEAD"), vote.onRequest);
  assert.equal(head.status, 405);
  assert.equal(head.headers.get("allow"), "POST, OPTIONS");
  assert.equal(await head.text(), "");
  assert.ok(Number(head.headers.get("content-length")) > 0, "length of the GET refusal body");
});
await test("HEAD unknown api path is a bodiless 404", async () => {
  const head = await throughMw(req("/api/nope", "HEAD"), async () =>
    new Response("<html>not found</html>", { status: 404, headers: { "Content-Type": "text/html" } }));
  assert.equal(head.status, 404);
  assert.equal(await head.text(), "");
});
await test("HEAD keeps both Set-Cookie headers the GET sent", async () => {
  const head = await throughMw(req("/api/x", "HEAD"), async () => {
    const h = new Headers({ "Content-Type": "application/json", "Access-Control-Allow-Methods": "GET, OPTIONS" });
    h.append("Set-Cookie", "a=1; Path=/; HttpOnly");
    h.append("Set-Cookie", "b=2; Path=/; HttpOnly");
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: h });
  });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  assert.deepEqual(head.headers.getSetCookie(), ["a=1; Path=/; HttpOnly", "b=2; Path=/; HttpOnly"]);
});
await test("HEAD outside the api is left to the platform handler", async () => {
  let seenMethod = null;
  const res = await throughMw(req("/desk", "HEAD"), async ({ request }) => {
    seenMethod = request.method;
    return new Response(null, { status: 200, headers: { "Content-Type": "text/html" } });
  });
  assert.equal(res.status, 200);
  assert.equal(seenMethod, "HEAD");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

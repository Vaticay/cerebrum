/**
 * Morning wave Dec 15 2026, lane D. Pins: error shape convergence
 * (additive only), streaming body cap, pro webhook read cap with
 * signature verification intact under the cap, Allow on 405 through
 * the middleware, and method check ordering ahead of origin and
 * database gates. Local handler calls only.
 */
import { strict as assert } from "node:assert";
import { createHmac } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const http = await import(join(root, "functions/lib/http.js"));
const { jsonError } = await import(join(root, "functions/lib/resilience.js"));
const mw = await import(join(root, "functions/_middleware.js"));
const events = await import(join(root, "functions/api/events.js"));
const vote = await import(join(root, "functions/api/vote.js"));
const report = await import(join(root, "functions/api/report.js"));
const cortex = await import(join(root, "functions/api/cortex.js"));
const pro = await import(join(root, "functions/api/pro/index.js"));
const data = await import(join(root, "functions/api/data.js"));
const callsignal = await import(join(root, "functions/api/callsignal.js"));
const tts = await import(join(root, "functions/api/tts.js"));
const config = await import(join(root, "functions/api/config.js"));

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
const noOrigin = (path, method) => new Request("https://askcerebrum.org" + path, { method });
const fakeDb = {
  exec: async () => ({}),
  prepare: () => ({
    bind: () => ({ first: async () => null, all: async () => ({ results: [] }), run: async () => ({ meta: { changes: 1 } }) }),
    first: async () => null, all: async () => ({ results: [] }), run: async () => ({ meta: { changes: 1 } }),
  }),
};
// Run a handler response through the middleware, the production path.
const throughMw = (request, handler, env = {}) =>
  mw.onRequest({ request, env, data: {}, next: () => handler({ request, env }) });

await test("errorResponse carries ok false beside error and code", async () => {
  const body = await http.errorResponse(400, "x_code", "Plain words.", {}).json();
  assert.deepEqual(body, { ok: false, error: "Plain words.", code: "x_code" });
});
await test("jsonError keeps nested error and adds top level code and message", async () => {
  const body = await jsonError(400, "x_code", "Plain words.", {}).json();
  assert.deepEqual(body, {
    ok: false, code: "x_code", message: "Plain words.",
    error: { code: "x_code", message: "Plain words." },
  });
});
await test("shape B endpoint and its parser refusal share ok and code reads", async () => {
  const wrong = await (await events.onRequest({ request: req("/api/events", "PUT"), env: {} })).json();
  assert.equal(wrong.ok, false);
  assert.equal(wrong.code, "method_not_allowed");
  assert.equal(wrong.error.code, "method_not_allowed");
  const malformed = await (await events.onRequest({ request: req("/api/events", "POST", "{oops"), env: {} })).json();
  assert.equal(malformed.ok, false);
  assert.equal(malformed.code, "invalid_json");
  assert.equal(typeof malformed.error, "string");
});
await test("chunked oversized body is cancelled near the cap, not buffered whole", async () => {
  let pulled = 0;
  const chunk = new Uint8Array(65536).fill(120);
  const stream = new ReadableStream({
    pull(c) { pulled += chunk.length; if (pulled > 5_000_000) c.close(); else c.enqueue(chunk); },
  });
  const r = new Request("https://askcerebrum.org/api/x", {
    method: "POST", body: stream, duplex: "half", headers: { "Content-Type": "application/json" },
  });
  const parsed = await http.readJsonBody(r, {}, 1024);
  assert.equal(parsed.ok, false);
  assert.equal(parsed.response.status, 413);
  assert.ok(pulled <= 65536 * 3, "pulled " + pulled + " bytes before refusal");
});
await test("body under the cap reads back exact, multibyte included", async () => {
  const payload = JSON.stringify({ note: "café ☕ ".repeat(50) });
  const parsed = await http.readJsonBody(req("/api/x", "POST", payload), {}, 100000);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.body.note, "café ☕ ".repeat(50));
  const read = await http.readBodyTextCapped(req("/api/x", "POST", payload), 100000);
  assert.equal(read.text, payload);
});
await test("declared oversized body refused before any read", async () => {
  const r = req("/api/x", "POST", "x".repeat(5000));
  const parsed = await http.readJsonBody(r, {}, 1024);
  assert.equal(parsed.response.status, 413);
  assert.equal((await parsed.response.json()).code, "body_too_large");
});
await test("webhook over the cap is 413 before signature work", async () => {
  const res = await pro.onRequest({
    request: req("/api/pro", "POST", "x".repeat(300_000), { "stripe-signature": "t=1,v1=deadbeef" }),
    env: { DB: fakeDb, STRIPE_WEBHOOK_SECRET: "whsec_test" },
  });
  assert.equal(res.status, 413);
  assert.equal((await res.json()).code, "body_too_large");
});
await test("signed webhook under the cap still verifies and is received", async () => {
  const secret = "whsec_test_lane_d";
  const raw = JSON.stringify({ id: "evt_lane_d_1", type: "ping", data: { object: {} } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", secret).update(t + "." + raw).digest("hex");
  const res = await pro.onRequest({
    request: req("/api/pro", "POST", raw, { "stripe-signature": `t=${t},v1=${v1}` }),
    env: { DB: fakeDb, STRIPE_WEBHOOK_SECRET: secret },
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).received, true);
});
await test("signed webhook with a tampered body still fails verification", async () => {
  const secret = "whsec_test_lane_d";
  const raw = JSON.stringify({ id: "evt_lane_d_2", type: "ping", data: { object: {} } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", secret).update(t + "." + raw).digest("hex");
  const res = await pro.onRequest({
    request: req("/api/pro", "POST", raw.replace("ping", "pong"), { "stripe-signature": `t=${t},v1=${v1}` }),
    env: { DB: fakeDb, STRIPE_WEBHOOK_SECRET: secret },
  });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).code, "bad_signature");
});
await test("405 through middleware carries Allow matching the route methods", async () => {
  const v = await throughMw(req("/api/vote", "GET"), vote.onRequest);
  assert.equal(v.status, 405);
  assert.equal(v.headers.get("allow"), "POST, OPTIONS");
  const t = await throughMw(req("/api/tts", "GET"), tts.onRequest);
  assert.equal(t.status, 405);
  assert.equal(t.headers.get("allow"), "POST, OPTIONS");
  const c = await throughMw(req("/api/config", "POST", {}), config.onRequest);
  assert.equal(c.status, 405);
  assert.equal(c.headers.get("allow"), "GET, OPTIONS");
  const e = await throughMw(req("/api/events", "PUT"), events.onRequest);
  assert.equal(e.status, 405);
  assert.equal(e.headers.get("allow"), "GET, POST, OPTIONS");
});
await test("wrong method answers 405 ahead of the origin gate", async () => {
  for (const [path, handler, method] of [
    ["/api/vote", vote.onRequest, "GET"],
    ["/api/report", report.onRequest, "GET"],
    ["/api/cortex", cortex.onRequest, "DELETE"],
    ["/api/pro", pro.onRequest, "DELETE"],
  ]) {
    const res = await handler({ request: noOrigin(path, method), env: {} });
    assert.equal(res.status, 405, path);
    assert.equal((await res.json()).code, "method_not_allowed", path);
  }
});
await test("wrong method answers 405 ahead of the database gate", async () => {
  for (const [path, handler] of [["/api/data", data.onRequest], ["/api/callsignal", callsignal.onRequest]]) {
    const res = await handler({ request: req(path, "DELETE"), env: {} });
    assert.equal(res.status, 405, path);
    assert.equal((await res.json()).code, "method_not_allowed", path);
  }
});
await test("valid methods keep their old gates", async () => {
  // POST vote with no trusted origin still meets the origin gate.
  const v = await vote.onRequest({ request: noOrigin("/api/vote", "POST"), env: {} });
  assert.equal(v.status, 403);
  // GET data with no database still answers 503, not 405.
  const d = await data.onRequest({ request: req("/api/data", "GET"), env: {} });
  assert.equal(d.status, 503);
  // GET cortex with no origin still meets the origin gate as before.
  const c = await cortex.onRequest({ request: noOrigin("/api/cortex", "GET"), env: {} });
  assert.equal(c.status, 403);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

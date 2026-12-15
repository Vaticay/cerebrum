/**
 * Security wave tests (2026-11-29).
 *
 * Covers the gap this wave closed: public/_headers is not applied to
 * Pages Functions responses (proven against production: /api/config
 * answered with no HSTS and no X-Frame-Options, and the public record
 * page answered with no security headers at all), so the middleware
 * now stamps a baseline set on function responses and the site CSP on
 * any that serve HTML. Also pinned here: the record page carrying no
 * inline style or script and refusing non web source links, the
 * bounded body reads on the last endpoints that parsed raw JSON, the
 * trending refresh secret compare, and crypto sourced API key ids.
 *
 * Unit tests against the real modules: no server, no network. The one
 * outbound shaped call (trending refresh with a correct secret) is
 * never made; only its refusal paths are exercised.
 *
 * Run with: node tests/security-headers-nov29.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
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

function group(name) {
  console.log(`\n${name}`);
}

// ══════════════════════════════════════════════════════════════════
group("Baseline security headers for function responses");

const { SITE_CSP, BASELINE_SECURITY_HEADERS, withBaselineSecurityHeaders } = await import(
  join(root, "functions/lib/http.js")
);
const { onRequest: middleware } = await import(join(root, "functions/_middleware.js"));

await test("the middleware CSP and the _headers CSP are the same string", () => {
  const headersFile = readFileSync(join(root, "public/_headers"), "utf8");
  const line = headersFile.split("\n").find((l) => l.trim().startsWith("Content-Security-Policy:"));
  assert.ok(line, "public/_headers carries no CSP line");
  assert.equal(line.trim().slice("Content-Security-Policy:".length).trim(), SITE_CSP);
});

await test("a bare HTML response gains the full baseline and the CSP", () => {
  const res = withBaselineSecurityHeaders(new Response("<p>x</p>", {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  }));
  for (const [name, value] of Object.entries(BASELINE_SECURITY_HEADERS)) {
    assert.equal(res.headers.get(name), value, `missing or wrong ${name}`);
  }
  assert.equal(res.headers.get("Content-Security-Policy"), SITE_CSP);
});

await test("a JSON response gains the baseline but no CSP", () => {
  const res = withBaselineSecurityHeaders(new Response("{}", {
    headers: { "Content-Type": "application/json; charset=utf-8" },
  }));
  assert.equal(res.headers.get("Strict-Transport-Security"), BASELINE_SECURITY_HEADERS["Strict-Transport-Security"]);
  assert.equal(res.headers.get("X-Frame-Options"), "DENY");
  assert.equal(res.headers.get("Content-Security-Policy"), null);
});

await test("a handler set value is never overwritten", () => {
  const res = withBaselineSecurityHeaders(new Response("{}", {
    headers: { "Content-Type": "application/json", "Referrer-Policy": "no-referrer" },
  }));
  assert.equal(res.headers.get("Referrer-Policy"), "no-referrer");
});

await test("the middleware stamps a function HTML response end to end", async () => {
  const res = await middleware({
    request: new Request("https://askcerebrum.org/record/abc12345"),
    data: {},
    next: async () => new Response("<p>page</p>", { headers: { "Content-Type": "text/html; charset=utf-8" } }),
  });
  assert.equal(res.headers.get("Content-Security-Policy"), SITE_CSP);
  assert.equal(res.headers.get("X-Frame-Options"), "DENY");
  assert.ok(res.headers.get("X-Request-ID"), "request id stamp was lost");
});

// ══════════════════════════════════════════════════════════════════
group("The public record page under its own policy");

const recordRoute = await import(join(root, "functions/record/[id].js"));
const recordRouteSrc = readFileSync(join(root, "functions/record/[id].js"), "utf8");
const baselineJs = readFileSync(join(root, "public/record-baseline.js"), "utf8");
const recordCss = readFileSync(join(root, "public/record.css"), "utf8");

const RECORD = {
  id: "abc12345",
  question: "can wood frogs survive being frozen",
  sources: [
    { n: 1, title: "Freeze tolerance in the wood frog", year: 2021, doi: "10.1000/frog1", url: "https://doi.org/10.1000/frog1", cited: true },
    { n: 2, title: "A stored hostile link", year: 2020, doi: null, url: "javascript:alert(1)", cited: false },
  ],
};
const dbWith = (row) => ({ prepare: () => ({ bind: () => ({ first: async () => row }) }) });
const callRecord = (env, suffix = "") => recordRoute.onRequestGet({
  request: new Request("https://askcerebrum.org/record/" + RECORD.id + suffix),
  env,
  params: { id: RECORD.id },
});

await test("the page links its stylesheet and script instead of inlining them", async () => {
  const res = await callRecord({ DB: dbWith({ record: JSON.stringify(RECORD) }) });
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes('<link rel="stylesheet" href="/record.css">'), "stylesheet link missing");
  assert.ok(html.includes('<script src="/record-baseline.js"></script>'), "external script missing");
  assert.ok(!html.includes("<style>"), "an inline style element is still emitted");
  assert.ok(!/<script>(?!<)/.test(html), "an inline script block is still emitted");
  assert.ok(recordCss.includes(".rerun"), "the moved stylesheet lost the rerun rule");
});

await test("the baseline key in the static script matches the key the route documents", () => {
  assert.ok(baselineJs.includes('"cb_record_baseline_v1"'), "the static script writes a different baseline key");
  assert.ok(recordRouteSrc.includes('"cb_record_baseline_v1"'), "the route no longer documents the baseline key");
});

await test("a stored javascript: source URL never renders as a link", async () => {
  const res = await callRecord({ DB: dbWith({ record: JSON.stringify(RECORD) }) });
  const html = await res.text();
  assert.ok(!html.includes('href="javascript:'), "a javascript: URL reached an href");
  assert.ok(html.includes('href="https://doi.org/10.1000/frog1"'), "the honest DOI link was lost");
});

// ══════════════════════════════════════════════════════════════════
group("Bounded body reads on the last raw JSON endpoints");

const resolveIdentifier = await import(join(root, "functions/api/resolve-identifier.js"));
const subscribeSrc = readFileSync(join(root, "functions/api/push/subscribe.js"), "utf8");
const unsubscribeSrc = readFileSync(join(root, "functions/api/push/unsubscribe.js"), "utf8");

await test("resolve-identifier refuses an oversized declared body before parsing", async () => {
  const res = await resolveIdentifier.onRequest({
    request: new Request("https://askcerebrum.org/api/resolve-identifier", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": String(64 * 1024) },
      body: "{}",
    }),
    env: {},
  });
  assert.equal(res.status, 413);
  const payload = await res.json();
  assert.equal(payload.code, "body_too_large");
});

await test("resolve-identifier still answers a small junk body with its own 400", async () => {
  const res = await resolveIdentifier.onRequest({
    request: new Request("https://askcerebrum.org/api/resolve-identifier", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "DOI", value: "not a doi" }),
    }),
    env: {},
  });
  assert.equal(res.status, 400);
  const payload = await res.json();
  assert.equal(payload.code, "bad_identifier");
});

await test("push subscribe parses through the bounded reader, not request.json()", () => {
  assert.ok(subscribeSrc.includes("readJsonBody(request, cors, 32 * 1024)"), "subscribe is not on the bounded reader");
  assert.ok(!subscribeSrc.includes("await request.json()"), "subscribe still buffers raw JSON");
});

await test("push unsubscribe bounds the body it reads before ignoring it", () => {
  assert.ok(unsubscribeSrc.includes("readBodyTextCapped(request, 32 * 1024)"), "unsubscribe has no capped reader");
  assert.ok(!unsubscribeSrc.includes("await request.json()"), "unsubscribe still buffers raw JSON");
});

// ══════════════════════════════════════════════════════════════════
group("Trending refresh secret and API key ids");

const trendingRefresh = await import(join(root, "functions/api/trendingrefresh.js"));
const refreshCall = (env, auth) => trendingRefresh.onRequest({
  request: new Request("https://askcerebrum.org/api/trendingrefresh", {
    method: "POST",
    headers: auth ? { Authorization: auth } : {},
  }),
  env,
});

await test("trending refresh refuses when no secret is configured", async () => {
  const res = await refreshCall({}, "Bearer anything");
  assert.equal(res.status, 401);
});

await test("trending refresh refuses a wrong bearer token", async () => {
  const res = await refreshCall({ TRENDING_REFRESH_SECRET: "the real secret value" }, "Bearer the real secret valu");
  assert.equal(res.status, 401);
});

await test("trending refresh refuses a missing bearer token", async () => {
  const res = await refreshCall({ TRENDING_REFRESH_SECRET: "the real secret value" }, null);
  assert.equal(res.status, 401);
});

const { createApiKey } = await import(join(root, "functions/lib/apiKeys.js"));
const fakeKeyDb = {
  exec: async () => ({}),
  prepare: () => ({
    bind: () => ({
      first: async () => ({ n: 0 }),
      run: async () => ({ meta: { changes: 1 } }),
    }),
  }),
};

await test("minted API key ids are crypto sourced handles, unique per key", async () => {
  const a = await createApiKey({ DB: fakeKeyDb }, "user-1", "one");
  const b = await createApiKey({ DB: fakeKeyDb }, "user-1", "two");
  assert.match(a.id, /^ak_[A-Za-z0-9_-]{12,}$/, "key id shape changed");
  assert.notEqual(a.id, b.id, "two minted keys share an id");
  assert.ok(a.key.startsWith("cbk_"), "the credential prefix changed");
});

// ══════════════════════════════════════════════════════════════════
console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

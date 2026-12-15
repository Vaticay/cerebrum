/**
 * Evening hostile input wave, Dec 14 2026. Pins: checker parser caps
 * and malformed decimals, empty claim refusal, doi prefix form,
 * witness length, middleware JSON errors for api paths, auth field
 * types, document missing job id, citation import cap, and source
 * pins for the import planner and surface DOI lookup.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { checkSequence, checkClaimStep, createStep } = await import(join(root, "functions/lib/stepcheck.mjs"));
const { normalizeDoi } = await import(join(root, "functions/lib/statements.js"));
const mw = await import(join(root, "functions/_middleware.js"));
const auth = await import(join(root, "functions/api/auth.js"));
const doc = await import(join(root, "functions/api/document.js"));
const { parseBibTeX } = await import(join(root, "src/importCitations.js"));

const failures = [];
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push(name); console.log("FAIL " + name + "\n     " + String(e && e.message || e)); }
}
const J = "a reason";
const seq = (a, b) => checkSequence([
  { kind: "algebra line", statement: a, justification: J },
  { kind: "algebra line", statement: b, justification: J },
]).results;
const req = (path, method, body) => new Request("https://askcerebrum.org" + path, {
  method,
  headers: { Origin: "https://askcerebrum.org", "Content-Type": "application/json" },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const fakeDb = {
  prepare: () => ({ bind: () => ({ first: async () => null, all: async () => ({ results: [] }), run: async () => ({ meta: { changes: 1 } }) }) }),
};

await test("deep nesting answers cannot check, no throw", () => {
  const r = seq("(".repeat(5000) + "x" + ")".repeat(5000) + " = 1", "x = 1");
  assert.equal(r[0].state, "cannot check");
});
await test("long sign chain answers cannot check, no throw", () => {
  const r = seq("-".repeat(10000) + "x = 1", "x = 1");
  assert.equal(r[0].state, "cannot check");
});
await test("ordinary nesting still checks", () => {
  const r = seq("((x + 1)) = 3", "x = 2");
  assert.equal(r[1].state, "supported");
});
await test("malformed decimal 1.2.3 is not read as 1.2", () => {
  const r = seq("x = 1.2.3", "x = 1.2");
  assert.equal(r[0].state, "cannot check");
});
await test("malformed decimal 1..9 is not read as 1", () => {
  const r = seq("x = 1..9", "x = 1");
  assert.equal(r[0].state, "cannot check");
});
await test("plain decimal still checks", () => {
  const r = seq("x = 1.25", "x = 1.25");
  assert.equal(r[1].state, "supported");
});
await test("huge decimal witness reason stays short", () => {
  const r = seq("x = 0." + "9".repeat(5000), "x = 1");
  assert.ok(r[1].reason.length < 500, "reason chars " + r[1].reason.length);
});
await test("empty claim refuses a verdict under supporting counts", () => {
  const evidence = { status: "ready", counts: { supporting: 3, contradicting: 0, mentioning: 0 }, items: [] };
  for (const statement of ["", "   "]) {
    const r = checkClaimStep(createStep({ kind: "claim against a paper", statement, justification: "notes", source: { doi: "10.1001/x" } }), evidence);
    assert.equal(r.state, "cannot check");
  }
});
await test("doi prefix form normalizes", () => {
  assert.equal(normalizeDoi("doi:10.1001/jama.1995.03530180054036"), "10.1001/jama.1995.03530180054036");
  assert.equal(normalizeDoi("https://doi.org/10.1001/JAMA.1995.03530180054036"), "10.1001/jama.1995.03530180054036");
});
await test("middleware turns api throw into JSON 500", async () => {
  const res = await mw.onRequest({ request: req("/api/search", "POST", {}), env: {}, data: {}, next: async () => { throw new TypeError("boom internal detail"); } });
  assert.equal(res.status, 500);
  assert.match(res.headers.get("content-type") || "", /json/);
  const body = await res.json();
  assert.equal(body.code, "internal_error");
  assert.ok(!JSON.stringify(body).includes("boom"));
});
await test("middleware turns unknown api HTML 404 into JSON 404", async () => {
  const res = await mw.onRequest({ request: req("/api/whatever", "GET"), env: {}, data: {}, next: async () => new Response("<html>not found</html>", { status: 404, headers: { "Content-Type": "text/html" } }) });
  assert.equal(res.status, 404);
  assert.match(res.headers.get("content-type") || "", /json/);
  assert.equal((await res.json()).code, "not_found");
});
await test("middleware leaves non api HTML 404 alone", async () => {
  const res = await mw.onRequest({ request: req("/nope", "GET"), env: {}, data: {}, next: async () => new Response("<html>not found</html>", { status: 404, headers: { "Content-Type": "text/html" } }) });
  assert.equal(res.status, 404);
  assert.match(await res.text(), /not found/);
});
await test("auth non string email is a client error, not 500", async () => {
  for (const body of [{ action: "send-code", email: 123 }, { action: "send-code", email: { x: 1 } }, { action: "passkey-auth-begin", email: ["a@b.co"] }]) {
    const res = await auth.onRequest({ request: req("/api/auth", "POST", body), env: { DB: fakeDb } });
    assert.ok(res.status < 500, body.action + " gave " + res.status);
  }
});
await test("document GET with no job id is 400", async () => {
  const res = await doc.onRequest({ request: req("/api/document", "GET"), env: {} });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).code, "missing_job_id");
});
await test("citation cap stops at 500 with one cap error", () => {
  const bib = Array.from({ length: 600 }, (_, i) => `@article{k${i}, title={Paper ${i}}, year={2020}}`).join("\n");
  const { papers, errors } = parseBibTeX(bib);
  assert.equal(papers.length, 500);
  assert.equal(errors.length, 1);
});
await test("exactly 500 citations import with no cap error", () => {
  const bib = Array.from({ length: 500 }, (_, i) => `@article{k${i}, title={Paper ${i}}, year={2020}}`).join("\n");
  const { papers, errors } = parseBibTeX(bib);
  assert.equal(papers.length, 500);
  assert.equal(errors.length, 0);
});
await test("import planner validates entries in source", () => {
  const src = readFileSync(join(root, "src/settings.jsx"), "utf8");
  assert.match(src, /planWorkspaceImport/);
  assert.ok(src.includes("plain object") || src.includes("isPlainObject") || src.includes("plainObject"), "entry shape guard present");
});
await test("surface normalizes typed DOI before evidence lookup in source", () => {
  const src = readFileSync(join(root, "src/derive/DerivationSurface.jsx"), "utf8");
  assert.ok(/normalize/i.test(src), "normalize helper present on surface");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

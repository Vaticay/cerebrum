/* Morning wave Dec 16, lane C: checker engine pins.
 * Items 10, 12 engine, 13 engine gate, and the low family in
 * laneE.md: digit space digit, per claim verdicts, prototype
 * kinds, endpoint alignment and cap, hostile module inputs, and
 * checker copy slips. Runs the real modules and the real
 * endpoint handler with an empty env, no network. */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sc = await import(join(root, "functions/lib/stepcheck.mjs"));
const { propagateChain } = await import(join(root, "src/derive/propagate.mjs"));
const endpoint = await import(join(root, "functions/api/stepcheck.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push(name); console.log("FAIL " + name + "\n     " + String((e && e.message) || e)); }
}

const J = "a reason written by the reader";
const alg = (statement, justification = J) => ({ kind: "algebra line", statement, justification });
const seq = (...lines) => sc.checkSequence(lines.map((l) => alg(l))).results;
const claimStep = (extra = {}) => sc.createStep({
  kind: "claim against a paper",
  statement: "The treatment helps.",
  justification: J,
  source: { doi: "10.1000/paper" },
  ...extra,
});
const noDash = (s) => assert.ok(!/[-‐-―−]/.test(String(s)), "dash in copy: " + s);

/* Item 10: a space inside a number must not merge it. */
await test("digit space digit reads cannot check, never supported", () => {
  assert.equal(seq("x = 23", "x = 2 3")[1].state, "cannot check");
  assert.equal(seq("2 3x = 69", "x = 3")[0].state, "cannot check");
  assert.equal(seq("x = 23", "x =\t2\n3")[1].state, "cannot check");
  assert.equal(seq("x = 2.3", "x = 2 .3")[1].state, "cannot check");
  assert.equal(seq("x = 2.3", "x = 2. 3")[1].state, "cannot check");
  assert.equal(seq("x = 0.3", "x = . 3")[1].state, "cannot check");
  noDash(seq("x = 23", "x = 2 3")[1].reason);
});
await test("ordinary spaces still check", () => {
  assert.equal(seq("2 x = 6", "x = 3")[1].state, "supported");
  assert.equal(seq("x = 23", "x = 23")[1].state, "supported");
  assert.equal(seq("x + 1 = 3", "x = 2")[1].state, "supported");
});

/* Item 12 engine: one verdict must not serve every claim. */
const twoClaims = [
  { id: "c1", kind: "claim", statement: "Claim one.", source: { doi: "10.1000/a" }, restsOn: [] },
  { id: "c2", kind: "claim", statement: "Claim two.", source: { doi: "10.1000/b" }, restsOn: [] },
  { id: "n1", kind: "note", statement: "A note.", restsOn: ["c2"] },
];
await test("a single verdict handed to two claims checks neither", () => {
  const out = propagateChain(twoClaims, { state: "broken" });
  assert.deepEqual(out.map((e) => e.state), ["cannot check", "cannot check", "cannot check"]);
  out.forEach((e) => noDash(e.reason));
});
await test("a single verdict still serves a one claim working", () => {
  const out = propagateChain([twoClaims[0], { id: "n1", kind: "note", statement: "A note.", restsOn: ["c1"] }],
    { state: "supported" });
  assert.deepEqual(out.map((e) => e.state), ["supported", "supported"]);
});
await test("verdict map by step id serves each claim its own verdict", () => {
  const out = propagateChain(twoClaims, { c1: { state: "supported" }, c2: { state: "broken" } });
  assert.deepEqual(out.map((e) => e.state), ["supported", "broken", "broken"]);
});
await test("verdict map by DOI key serves each claim its own verdict", () => {
  const out = propagateChain(twoClaims, {
    "https://doi.org/10.1000/A": { state: "supported" },
    "10.1000/b": { state: "broken" },
  });
  assert.deepEqual(out.map((e) => e.state), ["supported", "broken", "broken"]);
});
await test("a claim missing from the verdict map reads cannot check", () => {
  const out = propagateChain(twoClaims, { c1: { state: "supported" } });
  assert.deepEqual(out.map((e) => e.state), ["supported", "cannot check", "cannot check"]);
});
await test("a verdict tagged for another paper or claim reads cannot check", () => {
  const byDoi = propagateChain(twoClaims, {
    c1: { state: "broken", doi: "10.1000/b" },
    c2: { state: "supported", doi: "10.1000/b" },
  });
  assert.deepEqual(byDoi.map((e) => e.state), ["cannot check", "supported", "supported"]);
  const byId = propagateChain(twoClaims, {
    c1: { state: "broken", stepId: "c2" },
    c2: { state: "supported", stepId: "c2" },
  });
  assert.deepEqual(byId.map((e) => e.state), ["cannot check", "supported", "supported"]);
  const byWords = propagateChain(twoClaims, {
    c1: { state: "broken", statement: "Some other claim entirely." },
    c2: { state: "supported", statement: "Claim two." },
  });
  assert.deepEqual(byWords.map((e) => e.state), ["cannot check", "supported", "supported"]);
});
await test("an unknown verdict state reads cannot check and holds nothing up", () => {
  const out = propagateChain(twoClaims, { c1: { state: "disputed" }, c2: { state: "supported" } });
  assert.deepEqual(out.map((e) => e.state), ["cannot check", "supported", "supported"]);
  const resting = propagateChain(
    [twoClaims[0], { id: "n1", kind: "note", statement: "A note.", restsOn: ["c1"] }],
    { state: "unchecked" });
  assert.deepEqual(resting.map((e) => e.state), ["cannot check", "cannot check"]);
});
await test("prototype keys and null steps do not leak or throw in propagate", () => {
  const steps = [
    { id: "constructor", kind: "claim", statement: "Claim.", source: { doi: "10.1000/a" }, restsOn: [] },
    null,
    { id: "n1", kind: "note", statement: "A note.", restsOn: ["constructor"] },
  ];
  const out = propagateChain(steps, {});
  assert.deepEqual(out.map((e) => e.state), ["cannot check", "cannot check", "cannot check"]);
  const own = propagateChain(steps, { constructor: { state: "supported" } });
  assert.equal(own[0].state, "supported");
});

/* Item 13 engine: the justification gate stays, and only real
 * written words pass it. */
await test("supported still requires a written justification", () => {
  assert.equal(seq("x = 3")[0].state, "supported");
  const bare = sc.checkSequence([{ kind: "algebra line", statement: "x = 3", justification: "  " }]);
  assert.equal(bare.results[0].state, "cannot check");
  const claim = sc.checkClaimStep(claimStep({ justification: "" }),
    { counts: { supporting: 2, contradicting: 0, mentioning: 0 } });
  assert.equal(claim.state, "cannot check");
});
await test("an object justification does not pass the gate", () => {
  const algebra = sc.checkSequence([
    { kind: "algebra line", statement: "x = 3", justification: { words: "trust me" } },
  ]);
  assert.equal(algebra.results[0].state, "cannot check");
  const claim = sc.checkClaimStep(
    { ...claimStep(), justification: ["trust", "me"] },
    { counts: { supporting: 2, contradicting: 0, mentioning: 0 } });
  assert.equal(claim.state, "cannot check");
});

/* Low family: prototype kinds and raw kind echo. */
await test("prototype kind names normalize to plain strings", () => {
  for (const kind of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
    assert.equal(typeof sc.normalizeKind(kind), "string", kind);
    const r = sc.checkStep({ kind, statement: "x = 3", justification: J });
    assert.equal(r.state, "cannot check");
    noDash(r.reason);
    assert.ok(!r.reason.includes("native code"), kind + " leaked into copy");
  }
});
await test("a raw unknown kind is never echoed into copy", () => {
  const r = sc.checkStep({ kind: "foo-bar baz", statement: "x = 3", justification: J });
  assert.equal(r.state, "cannot check");
  assert.ok(!r.reason.includes("foo"), "raw kind echoed: " + r.reason);
  noDash(r.reason);
});
await test("a known kind may still be named plainly", () => {
  const r = sc.checkStep({ kind: "proof inference", statement: "therefore", justification: J });
  assert.equal(r.state, "cannot check");
  assert.ok(r.reason.includes("proof inference"), r.reason);
  noDash(r.reason);
});

/* Low family: hostile module inputs. */
await test("null and non object steps read cannot check, never throw", () => {
  assert.equal(sc.checkStep(null).state, "cannot check");
  assert.equal(sc.checkStep(undefined).state, "cannot check");
  assert.equal(sc.checkStep("x = 3").state, "cannot check");
  const out = sc.checkSequence([null, alg("x = 3"), "junk", alg("x = 3")]);
  assert.deepEqual(out.results.map((r) => r.state),
    ["cannot check", "supported", "cannot check", "supported"]);
  assert.equal(sc.createStep(null).statement, "");
});
await test("fractional, negative, or non finite claim counts read cannot check", () => {
  for (const counts of [
    { supporting: 0.5, contradicting: 0, mentioning: 0 },
    { supporting: 0, contradicting: -2, mentioning: 0 },
    { supporting: Number.NaN, contradicting: 0, mentioning: 0 },
    { supporting: Number.POSITIVE_INFINITY, contradicting: 0, mentioning: 0 },
    { supporting: "2", contradicting: 0, mentioning: 0 },
  ]) {
    const r = sc.checkClaimStep(claimStep(), { counts });
    assert.equal(r.state, "cannot check", JSON.stringify(counts));
    noDash(r.reason);
  }
  const good = sc.checkClaimStep(claimStep(),
    { counts: { supporting: 2, contradicting: 0, mentioning: 1 } });
  assert.equal(good.state, "supported");
});
await test("a claim verdict carries the paper it belongs to", () => {
  const r = sc.checkClaimStep(claimStep({ id: "c9" }),
    { counts: { supporting: 2, contradicting: 0, mentioning: 0 } });
  assert.equal(r.doi, "10.1000/paper");
  assert.equal(r.stepId, "c9");
});
await test("evidence keyed to another DOI does not settle this claim", () => {
  const r = sc.checkStep(claimStep(), {
    statements: { "10.1000/other": { counts: { supporting: 3, contradicting: 0, mentioning: 0 } } },
  });
  assert.equal(r.state, "cannot check");
  const own = sc.checkStep(claimStep(), {
    statements: { "10.1000/paper": { counts: { supporting: 3, contradicting: 0, mentioning: 0 } } },
  });
  assert.equal(own.state, "supported");
});

/* Low family: checker copy slips. */
await test("a huge coefficient term keeps its space before the variable", () => {
  const huge = "9".repeat(41);
  const r = seq(huge + "x = 10", "-" + huge + "x = 10")[1];
  assert.equal(r.state, "broken");
  assert.ok(r.errorTerm.includes("41 digits x"), "term reads: " + r.errorTerm);
  assert.ok(!r.tutorCard.question.includes("digitsx"), r.tutorCard.question);
});
await test("an in place sign flip is not worded as crossing the equals sign", () => {
  const inplace = seq("2(x + 3) = 14", "2x - 6 = 14")[1];
  assert.equal(inplace.errorKind, "sign flip");
  assert.equal(inplace.errorMoved, false);
  assert.ok(!inplace.tutorCard.nextMove.includes("moves across"), inplace.tutorCard.nextMove);
  const moved = seq("4x + 6 = 26", "4x = 26 + 6")[1];
  assert.equal(moved.errorKind, "sign flip");
  assert.equal(moved.errorMoved, true);
  assert.ok(moved.tutorCard.nextMove.includes("moves across"), moved.tutorCard.nextMove);
});

/* Low family: the endpoint answers one result per submitted
 * step, names its cap, and never drops a step silently. */
const post = async (steps) => {
  const request = new Request("https://askcerebrum.org/api/stepcheck", {
    method: "POST",
    headers: { Origin: "https://askcerebrum.org", "Content-Type": "application/json" },
    body: JSON.stringify({ steps }),
  });
  const res = await endpoint.onRequest({ request, env: {}, waitUntil: () => {} });
  return { status: res.status, body: await res.json() };
};
await test("endpoint returns one result per submitted step, dropped ones cannot check", async () => {
  const { status, body } = await post([
    { kind: "claim against a paper", statement: "Claim A.", justification: J, source: { doi: "10.1000/a" } },
    null,
    "junk",
    { kind: "claim against a paper", statement: "Claim B.", justification: J, source: { doi: "10.1000/b" } },
  ]);
  assert.equal(status, 200);
  assert.equal(body.results.length, 4);
  assert.deepEqual(body.results.map((r) => r.position), [1, 2, 3, 4]);
  assert.equal(body.results[1].state, "cannot check");
  assert.equal(body.results[2].state, "cannot check");
  noDash(body.results[1].reason);
});
await test("endpoint names its cap instead of silently truncating", async () => {
  const steps = Array.from({ length: 60 }, (_, i) => alg("x = " + i));
  const { status, body } = await post(steps);
  assert.equal(status, 200);
  assert.equal(body.results.length, 60);
  assert.equal(body.stepLimit, 50);
  assert.equal(body.submittedSteps, 60);
  assert.equal(body.truncated, true);
  assert.equal(body.results[50].state, "cannot check");
  assert.ok(body.results[50].reason.includes("50"), body.results[50].reason);
  noDash(body.results[50].reason);
  const small = await post([alg("x = 3")]);
  assert.equal(small.body.truncated, false);
  assert.equal(small.body.results.length, 1);
  assert.equal(small.body.results[0].state, "supported");
});
await test("endpoint does not let an object justification pass as words", async () => {
  const { body } = await post([
    { kind: "algebra line", statement: "x = 3", justification: { words: "trust me" } },
  ]);
  assert.equal(body.results.length, 1);
  assert.equal(body.results[0].state, "cannot check");
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

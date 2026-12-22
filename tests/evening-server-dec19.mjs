/* Evening wave Dec 19 2026, lane A pins. Server half of M1 and M5,
 * plus M6, M7, and the server half of L3 from the afternoon hunter
 * report. Real shipped modules and the real endpoint handler.
 * Run with node tests/evening-server-dec19.mjs from the worktree. */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stepcheck = await import(join(root, "functions/lib/stepcheck.mjs"));
const { checkSequence, checkStep, checkClaimStep } = stepcheck;
const { normalizeDoi } = await import(join(root, "functions/lib/statements.js"));
const { onRequest } = await import(join(root, "functions/api/stepcheck.js"));

const failures = [];
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push(name); console.log("FAIL " + name + "\n     " + String(e && e.message || e)); }
}

const alg = (statement, justification = "reason") => ({ kind: "algebra line", statement, justification });
const seq = (lines) => checkSequence(lines.map((s) => alg(s))).results;
const states = (rs) => rs.map((r) => r.state).join(",");
const reasons = [];
function collect(rs) { for (const r of [].concat(rs)) if (r && r.reason) reasons.push(r.reason); return rs; }

function fakeDb() {
  return {
    async exec() {},
    prepare() {
      return {
        bind() {
          return {
            async all() { return { results: [] }; },
            async first() { return { count: 0, status: "ready", fetched_at: Date.now(), next_try: 0 }; },
            async run() { return { meta: { changes: 1 } }; },
          };
        },
      };
    },
  };
}

async function post(body, { headers = {}, env = {} } = {}) {
  const waits = [];
  const res = await onRequest({
    request: new Request("https://askcerebrum.org/api/stepcheck", {
      method: "POST", headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
    env,
    waitUntil(p) { waits.push(Promise.resolve(p)); },
  });
  const json = await res.json();
  await Promise.all(waits);
  return { status: res.status, json, waitCount: waits.length };
}

const readyEvidence = { status: "ready", counts: { supporting: 1, contradicting: 0, mentioning: 0 }, items: [] };

/* M1. A starting line that can never hold, or always holds. */
await test("M1 contradiction starting line reads cannot check", () => {
  const rs = collect(seq(["x = x + 1", "2x = 2x + 2"]));
  assert.equal(states(rs), "cannot check,cannot check", states(rs));
  assert.match(rs[0].reason, /can never hold/);
  assert.match(rs[1].reason, /can never hold/);
});

await test("M1 identity starting line reads cannot check", () => {
  const rs = collect(seq(["x = x", "2x = 2x"]));
  assert.equal(states(rs), "cannot check,cannot check", states(rs));
  assert.match(rs[0].reason, /true for every value of x/);
});

await test("M1 normal starting line keeps current behaviour", () => {
  const rs = collect(seq(["2x + 3 = 11", "2x = 8", "x = 4"]));
  assert.equal(states(rs), "supported,supported,supported", states(rs));
  assert.match(rs[0].reason, /taken as given/);
});

await test("M1 a line checked against a contradiction above reads cannot check", () => {
  const r = collect(checkStep(alg("2x = 2x + 2"), { previousStatement: "x = x + 1" }));
  assert.equal(r.state, "cannot check", r.state + " " + r.reason);
  assert.match(r.reason, /above can never hold/);
});

/* M5. Ordinary notation. */
await test("M5 middle dot multiplication is read", () => {
  const rs = collect(seq(["2\u00b7x = 10", "x = 5"]));
  assert.equal(states(rs), "supported,supported", states(rs) + " " + rs.map((r) => r.reason).join(" / "));
});

await test("M5 en dash and em dash pasted as minus are read", () => {
  assert.equal(states(collect(seq(["x \u2013 3 = 2", "x = 5"]))), "supported,supported");
  assert.equal(states(collect(seq(["x \u2014 3 = 2", "x = 5"]))), "supported,supported");
});

await test("M5 leading step numbers are stripped", () => {
  const rs = collect(seq(["1. 2x + 3 = 11", "2) 2x = 8", "Step 3: x = 4"]));
  assert.equal(states(rs), "supported,supported,supported", states(rs) + " " + rs.map((r) => r.reason).join(" / "));
});

await test("M5 scientific notation is read as a number", () => {
  assert.equal(states(collect(seq(["x = 1000", "x = 1e3"]))), "supported,supported");
  assert.equal(states(collect(seq(["x = 1.5e2", "x = 150"]))), "supported,supported");
  assert.equal(states(collect(seq(["x = 5e-1", "x = 0.5"]))), "supported,supported");
});

await test("M5 a huge power of ten reads cannot check and names the limit", () => {
  const rs = collect(seq(["x = 1e999999"]));
  assert.equal(rs[0].state, "cannot check", states(rs));
  assert.match(rs[0].reason, /power of ten/);
});

await test("M5 a unit suffix is read when the unit stays the same", () => {
  const rs = collect(seq(["2x = 10 cm", "x = 5 cm", "x = 5"]));
  assert.equal(states(rs), "supported,supported,supported", states(rs) + " " + rs.map((r) => r.reason).join(" / "));
});

await test("M5 different units on two lines read cannot check naming units", () => {
  const rs = collect(seq(["x = 5 cm", "x = 5 m"]));
  assert.equal(rs[1].state, "cannot check", states(rs));
  assert.match(rs[1].reason, /unit/);
});

await test("M5 an unknown word after a number names the unit limit", () => {
  const rs = collect(seq(["x = 5 furlongs"]));
  assert.equal(rs[0].state, "cannot check", states(rs));
  assert.match(rs[0].reason, /unit or word after the number/);
});

await test("M5 problem statement first line is named and the next equation starts the checking", () => {
  const rs = collect(seq(["Find x", "2x = 10", "x = 5"]));
  assert.equal(states(rs), "cannot check,supported,supported", states(rs));
  assert.match(rs[0].reason, /problem statement/);
  assert.match(rs[1].reason, /starts a new run/);
});

await test("M5 decimal coefficient is not read as a step number", () => {
  assert.equal(states(collect(seq(["1.5x = 3", "x = 2"]))), "supported,supported");
});

await test("M5 the letter e still works as the variable", () => {
  assert.equal(states(collect(seq(["2e = 10", "e = 5"]))), "supported,supported");
});

/* M6. Adjacency breaks. */
await test("M6 claim line between algebra lines breaks adjacency in checkSequence", () => {
  const rs = collect(checkSequence([
    alg("x = 1"),
    { kind: "claim against a paper", statement: "A claim.", justification: "reason", source: { doi: "10.1234/abc" } },
    alg("x = 2"),
  ], { statements: { "10.1234/abc": readyEvidence } }).results);
  assert.equal(states(rs), "supported,supported,supported", states(rs));
  assert.match(rs[2].reason, /starts a new run/);
  assert.match(rs[2].reason, /not checked against the step above/);
});

await test("M6 unreadable algebra line breaks adjacency in checkSequence", () => {
  const rs = collect(seq(["x = 1", "x + = 2", "x = 2"]));
  assert.equal(states(rs), "supported,cannot check,supported", states(rs));
  assert.match(rs[2].reason, /starts a new run/);
});

await test("M6 unknown kind step breaks adjacency in checkSequence", () => {
  const rs = collect(checkSequence([
    alg("x = 1"),
    { kind: "proof inference", statement: "Therefore it holds.", justification: "reason" },
    alg("x = 2"),
  ]).results);
  assert.equal(rs[1].state, "cannot check", states(rs));
  assert.equal(rs[2].state, "supported", states(rs));
  assert.match(rs[2].reason, /starts a new run/);
});

await test("M6 endpoint unreadable step breaks adjacency", async () => {
  const { status, json } = await post({ steps: [
    alg("x = 1"),
    { kind: "algebra line", statement: "x = 999", justification: { bad: 1 } },
    alg("x = 2"),
  ]});
  assert.equal(status, 200);
  assert.equal(json.results.map((r) => r.state).join(","), "supported,cannot check,supported",
    JSON.stringify(json.results));
  assert.match(json.results[2].reason, /starts a new run/);
});

await test("M6 endpoint claim step breaks algebra adjacency", async () => {
  const { json } = await post({ steps: [
    alg("x = 1"),
    { kind: "claim against a paper", statement: "A claim.", justification: "reason", source: { doi: "10.1234/abc" } },
    alg("x = 2"),
  ]});
  assert.equal(json.results[2].state, "supported", JSON.stringify(json.results));
  assert.match(json.results[2].reason, /starts a new run/);
});

await test("M6 blank algebra line still does not break adjacency", () => {
  const rs = collect(seq(["x = 1", "", "x = 1"]));
  assert.equal(states(rs), "supported,unchecked,supported", states(rs));
  assert.match(rs[2].reason, /rearranged/);
});

/* M7. DOI collection and ingestion only for a written claim. */
await test("M7 algebra step carrying a DOI gets no evidence and no ingest", async () => {
  const { json, waitCount } = await post(
    { steps: [{ ...alg("x = 1"), source: { doi: "10.1234/abc", title: "t" } }] },
    { headers: { Origin: "https://askcerebrum.org" }, env: { DB: fakeDb() } });
  assert.deepEqual(Object.keys(json.evidence || {}), [], JSON.stringify(json.evidence));
  assert.equal(waitCount, 0);
});

await test("M7 unknown kind step carrying a DOI gets no evidence", async () => {
  const { json, waitCount } = await post(
    { steps: [{ kind: "proof inference", statement: "Therefore.", justification: "reason", source: { doi: "10.1234/abc" } }] },
    { headers: { Origin: "https://askcerebrum.org" }, env: { DB: fakeDb() } });
  assert.deepEqual(Object.keys(json.evidence || {}), [], JSON.stringify(json.evidence));
  assert.equal(waitCount, 0);
});

await test("M7 empty claim carrying a DOI gets no evidence and no ingest", async () => {
  const { json, waitCount } = await post(
    { steps: [{ kind: "claim against a paper", statement: "  ", justification: "reason", source: { doi: "10.1234/abc" } }] },
    { headers: { Origin: "https://askcerebrum.org" }, env: { DB: fakeDb() } });
  assert.deepEqual(Object.keys(json.evidence || {}), [], JSON.stringify(json.evidence));
  assert.equal(waitCount, 0);
});

await test("M7 written claim carrying a DOI still gets evidence", async () => {
  const { json } = await post({ steps: [
    { kind: "claim against a paper", statement: "A claim.", justification: "reason", source: { doi: "10.1234/abc" } },
  ]});
  assert.ok(json.evidence && json.evidence["10.1234/abc"], JSON.stringify(json.evidence));
});

await test("M7 ingest scheduling needs a trusted origin while evidence reading does not", async () => {
  const step = { kind: "claim against a paper", statement: "A claim.", justification: "reason", source: { doi: "10.1234/abc" } };
  const noOrigin = await post({ steps: [step] }, { env: { DB: fakeDb() } });
  assert.ok(noOrigin.json.evidence["10.1234/abc"], "evidence read still answers");
  assert.equal(noOrigin.waitCount, 0, "no origin must not schedule ingestion");
  const trusted = await post({ steps: [step] },
    { headers: { Origin: "https://askcerebrum.org" }, env: { DB: fakeDb() } });
  assert.equal(trusted.waitCount, 1, "trusted origin schedules ingestion");
});

/* L3. Empty DOI words and the canonical DOI rule. */
await test("L3 empty DOI is named in its own words", () => {
  for (const doi of ["", "   "]) {
    const r = collect(checkClaimStep(
      { statement: "A claim.", justification: "reason", source: { doi } }, readyEvidence));
    assert.equal(r.state, "cannot check", r.state);
    assert.match(r.reason, /No DOI is written/);
    assert.doesNotMatch(r.reason, /does not look complete/);
  }
});

await test("L3 canonical DOI rule strips one wrapping pair and schemeless link forms in both copies", () => {
  assert.equal(typeof stepcheck.normalizeClaimDoi, "function", "stepcheck exports normalizeClaimDoi");
  const cases = [
    ["(10.1234/abc)", "10.1234/abc"],
    ["doi.org/10.1234/abc", "10.1234/abc"],
    ["www.doi.org/10.1234/abc", "10.1234/abc"],
    ["dx.doi.org/10.1234/abc", "10.1234/abc"],
    ["www.dx.doi.org/10.1234/abc", "10.1234/abc"],
    ["doi.org/10.1234/abc?from=mail", "10.1234/abc"],
    ["(https://doi.org/10.1234/abc)", "10.1234/abc"],
    ["(doi.org/10.1234/abc)", "10.1234/abc"],
    ["((10.1234/abc))", null],
    ["(10.1234/(abc))", "10.1234/(abc)"],
    ["https://www.doi.org/10.1234/ABC?from=mail", "10.1234/abc"],
    ["https://dx.doi.org/10.1234/abc.", "10.1234/abc"],
    ["doi: 10.1234/abc", "10.1234/abc"],
    ["10.1234/abc(def)", "10.1234/abc(def)"],
    ["10.1234/abc)", "10.1234/abc"],
    ["10.1234/abc Smith 2020", null],
    ["", null],
  ];
  for (const [input, expected] of cases) {
    assert.equal(normalizeDoi(input), expected, "statements " + JSON.stringify(input));
    assert.equal(stepcheck.normalizeClaimDoi(input), expected, "stepcheck " + JSON.stringify(input));
  }
});

await test("L3 claim step accepts parenthesised and schemeless DOI forms", () => {
  for (const doi of ["(10.1234/abc)", "doi.org/10.1234/abc"]) {
    const r = collect(checkClaimStep(
      { statement: "A claim.", justification: "reason", source: { doi } }, readyEvidence));
    assert.equal(r.state, "supported", doi + " " + r.reason);
    assert.equal(r.doi, "10.1234/abc");
  }
});

await test("L3 endpoint collects evidence for a parenthesised claim DOI", async () => {
  const { json } = await post({ steps: [
    { kind: "claim against a paper", statement: "A claim.", justification: "reason", source: { doi: "(10.1234/abc)" } },
  ]});
  assert.ok(json.evidence && json.evidence["10.1234/abc"], JSON.stringify(json.evidence));
});

await test("generated reasons carry no dash characters", () => {
  const bad = reasons.filter((r) => /[-\u2013\u2014]/.test(r));
  assert.deepEqual(bad, [], bad.join(" | "));
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

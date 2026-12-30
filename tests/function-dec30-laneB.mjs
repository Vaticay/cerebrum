/* Functionality wave Dec 30, lane B pins.
 * Cold demo routes, hostile inputs, checker logic, claim stance
 * counts, DOI handling, and the stepcheck endpoint guards.
 * Every case here was a proven defect at 6895f85 before the fix:
 * percent read as a dropped unit, a changed constant named one
 * side only, DOI copies on the surface and in propagation reading
 * a different rule from the endpoint, a double negated stance
 * sentence counted contradicting, a huge step list answered with
 * megabytes, and a guessed hash view path dead ending at the 404
 * with no pointer to the address the app itself writes. */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkSequence, normalizeClaimDoi } from "../functions/lib/stepcheck.mjs";
import { classifyStatement } from "../functions/lib/stance.js";
import { propagateChain } from "../src/derive/propagate.mjs";
import { classifyRoute, viewFromHash } from "../src/routeClassify.js";
import { onRequest } from "../functions/api/stepcheck.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("ok   " + name);
  } catch (e) {
    failures.push(name);
    console.log("FAIL " + name + "\n     " + String(e && e.message || e));
  }
}
const seq = (...lines) => checkSequence(lines.map((statement) => ({
  kind: "algebra line", statement, justification: "the reason is written",
}))).results;

/* Percent is a value, not a unit that can be dropped. Fifty
 * percent is one half. Reading it as fifty passed a wrong step
 * and broke the right one. */
await test("percent converts to its value in both written forms", () => {
  assert.equal(seq("x = 50%", "x = 0.5")[1].state, "supported");
  assert.equal(seq("x = 50%", "x = 50")[1].state, "broken");
  assert.equal(seq("x = 50 percent", "x = 1/2")[1].state, "supported");
  assert.equal(seq("2x = 100%", "x = 0.5")[1].state, "supported");
  assert.equal(seq("x = (20 + 30)%", "x = 0.5")[1].state, "supported");
  /* A real unit still drops to a bare final answer, as pinned
   * by the Dec 19 wave. Percent is the only conversion. */
  assert.equal(seq("x = 5 cm", "x = 5")[1].state, "supported");
});

/* A changed constant is an arithmetic slip, whichever side it
 * sits on. The scaling branch used to claim a pure constant side
 * as one side only, so the tutor card told the reader to balance
 * a copying error. A scaled side carrying the variable stays
 * one side only. */
await test("a changed constant is named an arithmetic slip on either side", () => {
  for (const [a, b] of [
    ["x = 5", "x = 6"],
    ["2x = 10", "2x = 12"],
    ["x + 5 = 10", "x + 5 = 12"],
    ["5 = x", "6 = x"],
  ]) {
    const r = seq(a, b)[1];
    assert.equal(r.state, "broken", a + " to " + b);
    assert.equal(r.errorKind, "arithmetic slip", a + " to " + b + " read " + r.errorKind);
  }
  assert.equal(seq("2x = 10", "4x = 10")[1].errorKind, "one side only");
  assert.equal(seq("x + 3 = 10", "2x + 6 = 10")[1].errorKind, "one side only");
  assert.equal(seq("4x = 20", "4x + 3 = 20")[1].errorKind, "one side only");
});

/* One DOI rule in every copy. The surface lookup and the
 * propagation key each read a weaker rule than the endpoint, so
 * a DOI typed with a label in front of a link, or a label in
 * front of a wrapped DOI, found no evidence and matched no
 * verdict even though the endpoint accepted it. A bare DOI
 * suffix carrying a fragment mark is part of the DOI in the
 * canonical rule and must key the same way in propagation. */
function extractFunction(src, name) {
  const start = src.indexOf("function " + name + "(");
  assert.ok(start >= 0, name + " exists");
  let depth = 0;
  let quote = null;
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return new Function(src.slice(start, i + 1) + "\nreturn " + name + ";")();
      }
    }
  }
  throw new Error(name + " body not closed");
}
await test("the surface DOI lookup reads the canonical rule", () => {
  const surfaceSrc = readFileSync(join(root, "src/derive/DerivationSurface.jsx"), "utf8");
  const lookup = extractFunction(surfaceSrc, "normalizeDoiForLookup");
  const forms = [
    "10.1234/abc",
    "doi:10.1234/abc",
    "doi:(10.1234/abc)",
    "(doi:10.1234/abc)",
    "doi:https://doi.org/10.1234/abc",
    "doi: doi.org/10.1234/abc",
    "(https://doi.org/10.1234/abc)",
    "https://doi.org/10.1234/abc?utm_source=chat",
    "10.1234/abc(def)",
    "10.1234/abc.",
    "10.1234/abc def",
    "10.123/abc",
  ];
  for (const form of forms) {
    assert.equal(lookup(form), normalizeClaimDoi(form), form);
  }
});
await test("propagation matches a verdict under every DOI form the endpoint accepts", () => {
  const stepsFor = (doi) => [
    { id: "c1", kind: "claim", statement: "The claim.", source: { doi } },
    { id: "n1", kind: "note", statement: "A note.", restsOn: ["c1"] },
  ];
  for (const doi of [
    "doi:(10.1234/abc)",
    "doi:https://doi.org/10.1234/abc",
    "10.1234/abc#frag",
  ]) {
    const verdict = { state: "broken", doi: normalizeClaimDoi(doi), reason: "held" };
    const out = propagateChain(stepsFor(doi), verdict);
    assert.equal(out[0].state, "broken", doi + " claim read " + out[0].state);
    assert.equal(out[1].state, "broken", doi + " note read " + out[1].state);
  }
});

/* A double negation is not a contradiction. Did not fail to
 * replicate means the replication held, and counting it against
 * the paper flips the stance counts the claim verdict rests on.
 * The plain negated support shapes stay contradicting. */
await test("double negated replication is never counted contradicting", () => {
  for (const s of [
    "We did not fail to replicate Smith (2020).",
    "We never failed to confirm the findings of Smith.",
    "We were not unable to replicate the result.",
    "The team did not fail to reproduce the effect reported by Smith (2020).",
  ]) {
    assert.notEqual(classifyStatement(s, []).stance, "contradicting", s);
  }
  assert.equal(
    classifyStatement("We failed to replicate Smith (2020).", []).stance,
    "contradicting");
  assert.equal(
    classifyStatement("Our data do not support Smith (2020).", []).stance,
    "contradicting");
  assert.equal(
    classifyStatement("Not only did we fail to replicate Smith (2020), the effect reversed.", []).stance,
    "contradicting");
});

/* The endpoint body is capped at 64 kilobytes, but twenty
 * thousand empty steps inside that cap used to come back as
 * over three megabytes of per step results. The answer now
 * carries a bounded result list and names the true submitted
 * count and the truncation in fields, never silently. The
 * sixty step shape the Dec 16 wave pinned still answers one
 * result per submitted step. */
await test("a huge step list gets a bounded answer that names the truncation", async () => {
  const post = async (steps) => {
    const request = new Request("https://askcerebrum.org/api/stepcheck", {
      method: "POST",
      headers: { Origin: "https://askcerebrum.org", "Content-Type": "application/json" },
      body: JSON.stringify({ steps }),
    });
    const res = await onRequest({ request, env: {}, waitUntil: () => {} });
    const text = await res.text();
    return { status: res.status, bytes: text.length, body: JSON.parse(text) };
  };
  const huge = await post(Array.from({ length: 20000 }, () => ({})));
  assert.equal(huge.status, 200);
  assert.equal(huge.body.submittedSteps, 20000);
  assert.equal(huge.body.truncated, true);
  assert.equal(huge.body.resultsTruncated, true);
  assert.ok(huge.body.results.length <= 200,
    "results bounded, got " + huge.body.results.length);
  assert.ok(huge.bytes < 200000, "answer bounded, got " + huge.bytes + " bytes");
  const sixty = await post(Array.from({ length: 60 }, (_, i) => ({
    kind: "algebra line", statement: "x = " + i, justification: "written",
  })));
  assert.equal(sixty.body.results.length, 60);
  assert.equal(sixty.body.resultsTruncated, false);
});

/* The app writes Nova, Library, and Settings into the hash, so
 * those paths are not routes and a direct load honestly 404s.
 * A stranger guessing the plain path still deserves the pointer
 * to the address the app itself writes, from the 404 view. */
await test("plain surface paths boot the app and the hash address still works", () => {
  for (const slug of ["nova", "library", "settings"]) {
    assert.equal(classifyRoute("/" + slug).kind, "app", slug);
    assert.ok(viewFromHash("#view=" + slug), slug + " hash view exists");
  }
  const mainSrc = readFileSync(join(root, "src/main.jsx"), "utf8");
  assert.ok(mainSrc.includes("HASH_VIEWS"), "404 suggestion reads the hash view set");
  assert.ok(mainSrc.includes("#view="), "404 suggestion links the hash address");
});

/* Hostile shapes that must keep answering cannot check or
 * unchecked in position, never a pass and never a crash. */
await test("hostile checker inputs stay honest", () => {
  const xss = seq("<script>alert(1)</script> = x", "x = 1");
  assert.equal(xss[0].state, "cannot check");
  assert.ok(!xss[0].reason.includes("<script>"), "input never echoed");
  const nul = seq("x = 5\u0000", "x = 5");
  assert.equal(nul[0].state, "cannot check");
  const huge = seq("x = " + "1".repeat(5000), "x = 1");
  assert.equal(huge[0].state, "cannot check");
  const nested = seq("x = " + "(".repeat(400) + "1" + ")".repeat(400), "x = 1");
  assert.equal(nested[0].state, "cannot check");
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

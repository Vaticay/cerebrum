/**
 * Morning wave Dec 15 2026, lane A pins. Claim verdict copy claims
 * only what stance counts prove, which is how citing sentences
 * stand toward the paper. The checker does not compare claim
 * wording with the paper and the copy says so. A DOI that does not
 * normalize is named plainly instead of collecting forever. The
 * checker surface caps pasted steps and line length in line with
 * the store caps, with a plain note when a paste is cut.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { checkClaimStep, createStep } = await import(join(root, "functions/lib/stepcheck.mjs"));
const store = await import(join(root, "src/derive/deriveStore.js"));
const surfaceSrc = readFileSync(join(root, "src/derive/DerivationSurface.jsx"), "utf8");

const failures = [];
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push(name); console.log("FAIL " + name + "\n     " + String(e && e.message || e)); }
}

const ev = (supporting, contradicting, mentioning = 0) => ({
  status: "ready",
  counts: { supporting, contradicting, mentioning },
  items: [],
});
const claim = (statement, doi) => createStep({
  kind: "claim against a paper",
  statement,
  justification: "notes",
  source: { doi },
});
const NOTE = "The checker has not compared the words of your claim with the paper.";
const noDash = (text) => assert.ok(!/[-‐-―]/.test(text), "dash in copy: " + text);

await test("supporting counts speak about the paper, not the claim wording", () => {
  const r = checkClaimStep(claim("Sugar does not raise activity levels in children.", "10.1001/jama.1995.03530180054036"), ev(3, 0));
  assert.equal(r.state, "supported");
  assert.ok(r.reason.includes("support this paper"), r.reason);
  assert.ok(r.reason.includes(NOTE), r.reason);
  assert.ok(!r.reason.includes("support the claim"), r.reason);
  noDash(r.reason);
});

await test("contradicting counts speak about the paper, tutor card too", () => {
  const r = checkClaimStep(claim("The moon is made of cheese.", "10.1001/x"), ev(0, 2));
  assert.equal(r.state, "broken");
  assert.ok(r.reason.includes("go against this paper"), r.reason);
  assert.ok(r.reason.includes(NOTE), r.reason);
  assert.ok(!r.reason.includes("against the claim"), r.reason);
  assert.ok(r.tutorCard.why.includes("go against this paper"), r.tutorCard.why);
  assert.ok(!r.tutorCard.why.includes("against the claim"), r.tutorCard.why);
  noDash(r.reason);
  noDash(r.tutorCard.why);
  noDash(r.tutorCard.nextMove);
});

await test("split counts and mentioning only stay honest about the paper", () => {
  const split = checkClaimStep(claim("Anything at all.", "10.1001/x"), ev(2, 1));
  assert.equal(split.state, "cannot check");
  assert.ok(split.reason.includes("point both ways on this paper"), split.reason);
  assert.ok(split.reason.includes("1 goes against it"), split.reason);
  assert.ok(split.reason.includes(NOTE), split.reason);
  const mention = checkClaimStep(claim("Anything at all.", "10.1001/x"), ev(0, 0, 4));
  assert.equal(mention.state, "cannot check");
  assert.ok(mention.reason.includes("support this paper"), mention.reason);
  assert.ok(mention.reason.includes(NOTE), mention.reason);
  noDash(split.reason);
  noDash(mention.reason);
});

await test("a DOI that does not normalize is named plainly, never collecting", () => {
  for (const doi of ["", "   ", "not a doi", "10.12/short", "doi:not a doi"]) {
    const r = checkClaimStep(claim("A claim.", doi), ev(0, 0));
    assert.equal(r.state, "cannot check", JSON.stringify(doi));
    assert.equal(r.reason, "That DOI does not look complete. Check it and try again.");
    noDash(r.reason);
  }
  const withCounts = checkClaimStep(claim("A claim.", "not a doi"), ev(3, 0));
  assert.equal(withCounts.state, "cannot check");
  assert.ok(withCounts.reason.includes("does not look complete"), withCounts.reason);
});

await test("DOI forms that normalize still reach the counts", () => {
  for (const doi of [
    "10.1001/jama.1995.03530180054036",
    "doi:10.1001/jama.1995.03530180054036",
    "https://doi.org/10.1001/JAMA.1995.03530180054036",
    " 10.1001/jama.1995.03530180054036. ",
  ]) {
    const r = checkClaimStep(claim("A claim.", doi), ev(3, 0));
    assert.equal(r.state, "supported", doi);
  }
  const none = checkClaimStep(claim("A claim.", "10.1001/x"), ev(0, 0));
  assert.equal(none.state, "cannot check");
  assert.ok(none.reason.includes("nothing to check this paper against"), none.reason);
});

await test("evidence counts copy is about the paper and names a bad DOI", () => {
  assert.ok(surfaceSrc.includes("support this paper"), "counts copy");
  assert.ok(!surfaceSrc.includes("support the claim"), "old counts copy gone");
  assert.ok(surfaceSrc.includes("No evidence can be collected until the DOI is complete."));
  assert.ok(surfaceSrc.includes("doi={claimForm.doi}"), "claim mode passes its DOI");
  assert.ok(surfaceSrc.includes("claimStep.source.doi"), "chain mode passes its DOI");
  assert.ok(surfaceSrc.includes("The checker has not compared the words of your claim with the paper."));
});

await test("surface caps match the store caps", () => {
  assert.equal(store.DERIVE_STEP_CAP, 200);
  assert.equal(store.DERIVE_STATEMENT_CAP, 4000);
  assert.ok(surfaceSrc.includes("const STEP_CAP = 200;"));
  assert.ok(surfaceSrc.includes("const STATEMENT_CAP = 4000;"));
  assert.ok(surfaceSrc.includes("const DOI_CAP = 300;"));
});

await test("paste is capped by step count and line length with plain copy", () => {
  assert.ok(surfaceSrc.includes("STEP_CAP - (steps.length - 1)"), "paste room");
  assert.ok(surfaceSrc.includes("lines.slice(0, room)"), "paste line cap");
  assert.ok(surfaceSrc.includes("l.slice(0, STATEMENT_CAP)"), "paste length cap");
  assert.ok(surfaceSrc.includes("A working holds 200 steps at most."));
  assert.ok(surfaceSrc.includes("Lines longer than 4000 characters were shortened to 4000."));
  assert.ok(surfaceSrc.includes("only the first 4000 were kept"));
  assert.ok(surfaceSrc.includes("This working holds 200 steps, which is the most it can hold."));
});

await test("inputs carry caps and long lines cannot ask for a wall of rows", () => {
  const maxLengths = surfaceSrc.match(/maxLength=\{(STATEMENT_CAP|DOI_CAP)\}/g) || [];
  assert.ok(maxLengths.length >= 6, "maxLength count " + maxLengths.length);
  assert.ok(surfaceSrc.includes("Math.min(8,"), "rows capped");
  assert.ok(!surfaceSrc.includes("rows={Math.max(1, Math.ceil"), "uncapped rows gone");
  assert.ok(surfaceSrc.includes("prev.length >= STEP_CAP ? prev"), "add step cap");
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

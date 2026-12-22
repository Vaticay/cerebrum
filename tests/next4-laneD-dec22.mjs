import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");
const S = await import(join(root, "functions/api/search.js"));
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Lane D, next4 Dec 22 2026. Fact check not running.
   Measured on saved payloads (next3 probesB factCheck true,
   night probesD no setting sent, next3 probes after, next
   probes after): 16 written ai answers, 0 with a real claim
   check. Skip reasons: off 9, no time 5, tiers failed 1,
   stage absent 1. Extractive answers ran their wording trace
   6 of 7, so the panel existing proves nothing about the
   written path. */

await test("absent factCheck setting defaults on, explicit false stays off", () => {
  assert.equal(typeof S.factCheckEnabledForSettings, "function", "helper missing");
  assert.equal(S.factCheckEnabledForSettings({}), true);
  assert.equal(S.factCheckEnabledForSettings(undefined), true);
  assert.equal(S.factCheckEnabledForSettings({ factCheck: true }), true);
  assert.equal(S.factCheckEnabledForSettings({ factCheck: false }), false);
  assert.match(src, /settings\.factCheck = factCheckEnabledForSettings\(settings\)/,
    "handler does not normalize the setting at parse time");
});

await test("a late rescue winner still gets a fact check stage window", () => {
  assert.equal(typeof S.factCheckStageWindow, "function", "window helper missing");
  const t0 = 1000000;
  const deadline = t0 + 19000;
  // probesB q01 shape: synthesis stage 32883ms, answer exists
  // long past the 19s request deadline, gate read no time.
  const late = S.factCheckStageWindow(t0 + 40719, deadline);
  assert.equal(late.admit, true, "late written answer refused a check window");
  assert.ok(late.deadlineMs > t0 + 40719, "stage deadline not in the future");
  assert.ok(late.deadlineMs - (t0 + 40719) <= S.FACT_CHECK_RESERVE_MS,
    "stage window exceeds its reserve");
  // Normal early answer keeps the same reserve from stage start.
  const early = S.factCheckStageWindow(t0 + 8000, deadline);
  assert.equal(early.admit, true);
  assert.equal(early.deadlineMs, t0 + 8000 + S.FACT_CHECK_RESERVE_MS);
  // Past the absolute ceiling the stage still refuses honestly.
  const ceiling = deadline + S.DELAYED_RESCUE_OVERRUN_MS + S.FACT_CHECK_RESERVE_MS;
  assert.equal(S.factCheckStageWindow(ceiling + 1, deadline).admit, false);
  assert.equal(S.factCheckStageWindow(ceiling - 1000, deadline).admit, false,
    "a sub second window is not a real chance and must not burn tiers");
});

await test("handler gate reads the stage window, not msLeft against the request deadline", () => {
  assert.ok(!/msLeft\(\) > FACT_CHECK_RESERVE_MS/.test(src),
    "old msLeft gate still present");
  assert.match(src, /factCheckStageWindow\(Date\.now\(\), requestDeadline\)/,
    "handler does not compute the stage window");
});

await test("rescue paths hold subrequests for the check without starving the answer", () => {
  assert.equal(typeof S.factCheckRescueAllowance, "function", "allowance helper missing");
  assert.equal(S.FACT_CHECK_SUBREQUEST_RESERVE, 3);
  // Roomy ledger: three held back for three independent tiers.
  assert.equal(S.factCheckRescueAllowance(10, true), 7);
  assert.equal(S.factCheckRescueAllowance(4, true), 1);
  // Tight ledger: the answer still gets one leg, the check
  // keeps whatever the winner leaves.
  assert.equal(S.factCheckRescueAllowance(2, true), 1);
  assert.equal(S.factCheckRescueAllowance(1, true), 1);
  assert.equal(S.factCheckRescueAllowance(0, true), 0);
  // Check off: rescue spends exactly as before.
  assert.equal(S.factCheckRescueAllowance(10, false), 10);
  for (const plan of ["rescuePlan", "delayedWavePlan", "sweepWavePlan"]) {
    assert.match(src, new RegExp(plan + " = planWaveLegs\\([^;]*factCheckRescueAllowance"),
      plan + " still plans against the whole remaining ledger");
  }
});

await test("checker prompt carries cited sources only, original numbering kept", () => {
  assert.equal(typeof S.buildFactCheckSourceBlock, "function", "source block not exported");
  const papers = Array.from({ length: 12 }, (_, i) => ({
    title: "Paper " + (i + 1),
    abstract: ("Abstract " + (i + 1) + " ").repeat(80),
  }));
  const block = S.buildFactCheckSourceBlock(papers, [2, 5]);
  assert.match(block, /\[2\] Paper 2/);
  assert.match(block, /\[5\] Paper 5/);
  assert.ok(!block.includes("Paper 1"), "uncited source still in prompt");
  assert.ok(!block.includes("Paper 12"), "uncited source still in prompt");
  assert.ok(block.length < 2600, "cited block still oversized: " + block.length);
  // No citation information: historic block stands.
  const all = S.buildFactCheckSourceBlock(papers, []);
  assert.match(all, /\[1\] Paper 1/);
});

await test("empty claim inventory burns no checker tier", async () => {
  const trace = [];
  let fetches = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { fetches++; throw new Error("must not fire"); };
  try {
    const out = await S.deepFactCheck(
      "A plain answer with no citation markers at all in it.",
      [{ title: "P", abstract: "Some abstract text here." }],
      { GEMINI_KEY: "x", OPENROUTER_KEY: "y" },
      null, trace, Date.now() + 6000, { inventory: [] });
    assert.equal(out, null);
    assert.equal(fetches, 0, "a tier fired with nothing to verdict");
    assert.ok(trace.some((t) => t.outcome === "nothing-to-verify"),
      "empty inventory not named in trace: " + JSON.stringify(trace));
  } finally { globalThis.fetch = realFetch; }
});

await test("checker asks for short justifications so tiers finish inside their caps", () => {
  assert.ok(!/3-4 full sentences minimum/.test(src),
    "prompt still demands long justifications");
  assert.ok(!/max_tokens: 1900/.test(src), "checker still asks for 1900 tokens");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

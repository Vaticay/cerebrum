/**
 * Lane C cold demo phone hunt, evening Dec 22 2026.
 * Local renders at 390 and 1440, stranger path: door, agreement,
 * ask, read, follow up, diagram from the answer, edit, save,
 * studio standalone, add a step. Pure helpers run for real;
 * component wiring is pinned by source shape.
 * Run with: node tests/hunter-dec22-laneC.mjs
 */
import { strict as assert } from "node:assert";
import fs from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  FAIL ${name}\n      ${e.message}`); }
}

const appSrc = fs.readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const studioSrc = fs.readFileSync(join(root, "src/flowcharts.jsx"), "utf8");
const designSrc = fs.readFileSync(join(root, "src/designSystem.jsx"), "utf8");
const { fcExtractSteps, fcSplitSentences } = await import(join(root, "src/fcLabel.js"));

const ANSWER = [
  "## Short answer",
  "",
  "Plants lose water through tiny pores in their leaves, and that loss pulls water up from the roots. [1]",
  "",
  "## Why it matters",
  "",
  "In *Arabidopsis thaliana*, plants that kept their pores open longer grew faster in wet soil. [2]",
].join("\n");

await test("diagram steps never carry the answer heading words", () => {
  const steps = fcExtractSteps(ANSWER, 7, 2);
  assert.ok(steps.length >= 2, JSON.stringify(steps));
  for (const s of steps) {
    assert.ok(!/short answer|why it matters/i.test(s.text), s.text);
  }
});

await test("diagram steps never carry markdown italic stars", () => {
  const steps = fcExtractSteps(ANSWER, 7, 2);
  for (const s of steps) assert.ok(!s.text.includes("*"), s.text);
  assert.ok(steps.some((s) => s.text.includes("Arabidopsis thaliana")), JSON.stringify(steps));
});

await test("sentence picker never carries heading words or italic stars", () => {
  const sents = fcSplitSentences(ANSWER, 2);
  assert.ok(sents.length >= 2, JSON.stringify(sents));
  for (const s of sents) {
    assert.ok(!/short answer|why it matters/i.test(s.text), s.text);
    assert.ok(!s.text.includes("*"), s.text);
  }
});

await test("sign in sheet clears a standard dialog it was opened from", () => {
  const z = (key) => {
    const m = designSrc.match(new RegExp(`${key}:\\s*(\\d+)`));
    assert.ok(m, key);
    return Number(m[1]);
  };
  assert.ok(z("dialogAuth") > z("dialog"), `auth ${z("dialogAuth")} dialog ${z("dialog")}`);
  assert.ok(z("dialogAuth") > z("dialogPlus"), `auth ${z("dialogAuth")} plus ${z("dialogPlus")}`);
  assert.ok(z("dialogAuth") < z("consent"), "consent gate stays above sign in");
});

await test("phone touch floor never stretches the inline citation mark", () => {
  const block = appSrc.match(/@media \(max-width: 900px\) \{([\s\S]*?)\n\}/);
  assert.ok(block, "phone touch block present");
  assert.ok(/a:not\(\.cb-cite\)/.test(block[1]), block[1].slice(0, 300));
});

await test("studio steps panel can shrink inside the phone dialog", () => {
  assert.ok(/order: isMobile \? 1 : 2, width: isMobile \? "auto" : 360, flexShrink: 0, minWidth: 0, maxWidth: "100%"/.test(studioSrc));
});

await test("adding a step puts the cursor in the new step", () => {
  const add = studioSrc.match(/const addStep = \(\) => \{([\s\S]*?)\n  \};/);
  assert.ok(add, "addStep present");
  assert.ok(/ds-step-/.test(add[1]) && /focus\(\)/.test(add[1]), add[1]);
});

await test("follow up placeholder reads whole on a phone", () => {
  assert.ok(!/placeholder=\{followUpTopicQ\(turns\) \? `Follow up on/.test(appSrc));
  assert.ok(/placeholder="Ask a follow up"/.test(appSrc));
});

await test("string suggestions never render as blank chips", () => {
  assert.ok(/typeof s === "string" \? \{ label: s, query: s \} : s/.test(appSrc));
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

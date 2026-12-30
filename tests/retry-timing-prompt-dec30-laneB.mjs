/**
 * Lane B, answers wave seven, Dec 30 2026. Specimens ears eyes
 * legs sky soda kids extractive after wave six, synthesis five
 * of twelve. Audit findings pinned here:
 * 1. The compact system prompt measured 9135 chars plain and
 *    10646 mechanism shaped (contract 3880, structure 3477,
 *    mechanism 1472) against a 12000 clamp that truncates the
 *    user message tail first, so mechanism legs saw about
 *    1354 chars of evidence and never saw the question or the
 *    citation instruction at the tail.
 * 2. The delayed rescue waited a fixed 20000 ms even when the
 *    chosen legs were unparked per model pool legs that could
 *    fire at once, burning the overrun the final sweep and the
 *    pinned race needed. A rate limit park runs 60000 ms, so a
 *    leg that limited in this request is never the leg the wait
 *    frees inside 20000 ms.
 * 3. Weak legs (pollinations anonymous, small Workers AI) raced
 *    the full compact or bulletproof prompt and only got a slim
 *    shape after a 413 refusal burned a subrequest.
 * Run with: node tests/retry-timing-prompt-dec30-laneB.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const T0 = 1_700_000_000_000;
const GROQ_429 = "groq:openai/gpt-oss-120b: HTTP 429 . rate limit reached for model";

await test("delayed rescue fires at once when chosen legs are unparked per model legs", () => {
  S.resetLegHealth();
  // The preferred leg limited in this request and sits in its
  // 60000 ms park. The chosen sibling shares the provider name
  // but not the per model pool, and is unparked right now.
  S.recordLegOutcome("groq:openai/gpt-oss-120b", false, GROQ_429, T0);
  const plan = S.planDelayedRescue(
    [{ wave: 1, model: "groq:openai/gpt-oss-120b", ok: false, error: GROQ_429 }],
    {
      rosterLabels: ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b", "gemini:gemini-3.8-flash"],
      preferredLabel: "groq:openai/gpt-oss-120b",
      nowMs: T0 + 10000,
      requestDeadlineMs: T0 + 19000,
    });
  assert.equal(plan.action, "wait", JSON.stringify(plan));
  assert.ok(!plan.chosen.includes("groq:openai/gpt-oss-120b"), "parked leg chosen");
  assert.equal(plan.waitMs, 0, "unparked chosen legs still waited: " + plan.waitMs);
  S.resetLegHealth();
});

await test("delayed rescue waits only until a cooling chosen leg lapses, plus margin", () => {
  S.resetLegHealth();
  S.recordLegOutcome("groq:openai/gpt-oss-120b", false, GROQ_429, T0);
  const plan = S.planDelayedRescue(
    [{ wave: 1, model: "groq:openai/gpt-oss-120b", ok: false, error: GROQ_429 }],
    {
      rosterLabels: ["groq:openai/gpt-oss-120b", "gemini:gemini-3.8-flash"],
      preferredLabel: "groq:openai/gpt-oss-120b",
      // Park lapses at T0 + 60000, eight seconds from now.
      nowMs: T0 + 52000,
      requestDeadlineMs: T0 + 120000,
    });
  assert.equal(plan.action, "wait", JSON.stringify(plan));
  assert.equal(plan.chosen[0], "groq:openai/gpt-oss-120b");
  assert.equal(plan.waitMs, 13000, "wait not sized to the lapse: " + plan.waitMs);
  S.resetLegHealth();
});

await test("delayed rescue keeps a bounded refill wait for a shared bucket limit", () => {
  S.resetLegHealth();
  const or429 = "google/gemma-4-31b-it:free: HTTP 429 . rate limit";
  const plan = S.planDelayedRescue(
    [{ wave: 1, model: "google/gemma-4-31b-it:free", ok: false, error: or429 }],
    {
      rosterLabels: ["nvidia/nemotron-3-super-120b-a12b:free", "gemini:gemini-3.8-flash"],
      preferredLabel: null,
      nowMs: T0,
      requestDeadlineMs: T0 + 19000,
    });
  assert.equal(plan.action, "wait", JSON.stringify(plan));
  assert.ok(plan.chosen.includes("nvidia/nemotron-3-super-120b-a12b:free"), JSON.stringify(plan.chosen));
  assert.ok(plan.waitMs > 0 && plan.waitMs <= 5000,
    "shared bucket wait not bounded to a refill beat: " + plan.waitMs);
  S.resetLegHealth();
});

await test("sized wait leaves the sweep and pinned race a real window inside the overrun", () => {
  S.resetLegHealth();
  S.recordLegOutcome("groq:openai/gpt-oss-120b", false, GROQ_429, T0);
  // Waves and rescue failed by 13 s into a 19 s request. The old
  // fixed wait fired the retry at 33 s and the sweep and pinned
  // race starved at the 49 s bound.
  const plan = S.planDelayedRescue(
    [{ wave: 5, model: "groq:openai/gpt-oss-120b", ok: false, error: GROQ_429 }],
    {
      rosterLabels: ["groq:openai/gpt-oss-120b", "groq:openai/gpt-oss-20b", "gemini:gemini-3.8-flash"],
      preferredLabel: "groq:openai/gpt-oss-120b",
      nowMs: T0 + 13000,
      requestDeadlineMs: T0 + 19000,
    });
  assert.equal(plan.waitMs, 0);
  const retryEnds = T0 + 13000 + plan.waitMs + S.DELAYED_RESCUE_RETRY_MS;
  const bound = T0 + 19000 + S.DELAYED_RESCUE_OVERRUN_MS;
  assert.ok(bound - retryEnds >= 20000,
    "sweep plus pinned window after the retry: " + (bound - retryEnds));
  S.resetLegHealth();
});

await test("compact structure keeps the five headers at a fraction of the full prose", () => {
  assert.equal(typeof S.COMPACT_STRUCTURE_TEXT, "string", "compact structure missing");
  for (const h of ["## The short answer", "## What the research shows",
    "## Where researchers disagree", "## How solid is this?",
    "## What would change this (hypothetical)"]) {
    assert.ok(S.COMPACT_STRUCTURE_TEXT.includes(h), "header lost: " + h);
  }
  assert.ok(S.COMPACT_STRUCTURE_TEXT.length < 900,
    "compact structure still prose sized: " + S.COMPACT_STRUCTURE_TEXT.length);
  assert.ok(!/[-—–]/.test(S.COMPACT_STRUCTURE_TEXT.replace(/##/g, "")),
    "compact structure carries a dash character");
});

await test("mechanism compact system plus evidence and question fit the 12000 clamp", () => {
  const system = S.buildCompactSystemPrompt({
    id: S.CEREBRUM_SYSTEM_v1.ID,
    mechanismShape: true,
    lengthHint: "LENGTH: a full answer.",
    structure: S.COMPACT_STRUCTURE_TEXT,
    existenceRule: "x".repeat(380),
  });
  // Evidence budget 4800 with mechanism abstracts capped at
  // 900 in the handler leaves roughly 3100 chars of evidence
  // for three shown papers, plus fence, question, and the
  // citation tail at roughly 800.
  assert.ok(system.length + 3100 + 800 <= 12000,
    "mechanism compact prompt still busts the clamp: system " + system.length);
  const plain = S.buildCompactSystemPrompt({
    id: S.CEREBRUM_SYSTEM_v1.ID,
    mechanismShape: false,
    lengthHint: "LENGTH: a full answer.",
    structure: S.COMPACT_STRUCTURE_TEXT,
    existenceRule: "x".repeat(380),
  });
  assert.ok(plain.length + 4800 + 800 <= 12000,
    "plain compact prompt still busts the clamp: system " + plain.length);
});

await test("compact user fit preserves the question tail and cuts the evidence middle", () => {
  assert.equal(typeof S.fitCompactUserText, "function", "fit helper missing");
  const tail = "\n\nThe person's question: Why do my ears pop on a plane?\n" +
    "Cite at least two different papers. Every factual sentence ends with its citation marker.";
  const user = "EVIDENCE HEAD [1] first paper abstract. " + "middle abstract text ".repeat(400) + tail;
  const fitted = S.fitCompactUserText(7800, user, 12000);
  assert.ok(7800 + fitted.length <= 12000, "fitted user busts the clamp: " + fitted.length);
  assert.ok(fitted.includes("Why do my ears pop on a plane?"), "question tail cut");
  assert.ok(fitted.includes("Cite at least two"), "citation tail cut");
  assert.ok(fitted.startsWith("EVIDENCE HEAD"), "evidence head cut");
  const small = S.fitCompactUserText(6000, "short user", 12000);
  assert.equal(small, "short user", "a user text that fits was rewritten");
});

await test("weak legs are named and strong legs keep the compact prompt", () => {
  assert.equal(typeof S.isWeakSynthesisLeg, "function", "weak leg predicate missing");
  for (const label of ["pollinations:openai-fast", "@cf/meta/llama-3.2-3b-instruct",
    "@cf/meta/llama-3.1-8b-instruct-fp8", "@cf/meta/llama-4-scout-17b-16e-instruct",
    "@cf/mistralai/mistral-small-3.1-24b-instruct", "nvidia:qwen/qwen2.5-7b-instruct"]) {
    assert.equal(S.isWeakSynthesisLeg(label), true, label + " not weak");
  }
  for (const label of ["groq:openai/gpt-oss-120b", "gemini:gemini-3.8-flash",
    "@cf/openai/gpt-oss-20b", "google/gemma-4-31b-it:free"]) {
    assert.equal(S.isWeakSynthesisLeg(label), false, label + " wrongly weak");
  }
});

await test("weak leg prompt keeps mechanism and multiple citations under 6500 chars", () => {
  const papers = [1, 2, 3].map((i) => ({
    title: "Middle ear pressure study " + i, journal: "J Test", year: 2018 + i,
    abstract: "Cabin pressure changes. The eustachian tube opens on swallowing and air moves until pressure matches. ".repeat(10),
  }));
  const msgs = S.buildPinnedSynthesisRetryMessages({
    query: "Why do my ears pop on a plane?", papers,
  });
  const total = msgs.reduce((n, m) => n + String(m.content).length, 0);
  assert.ok(total < 6500, "weak prompt too large: " + total);
  assert.match(msgs[0].content, /mechanism first/i);
  assert.match(msgs[1].content, /cite at least two/i);
  assert.ok(msgs[1].content.includes("Why do my ears pop"), "question missing");
});

await test("handler wiring: short structure, tail fit, weak prompt, sized waits", () => {
  assert.ok(src.includes("COMPACT_STRUCTURE_TEXT"), "handler does not use the compact structure");
  assert.ok(src.includes("fitCompactUserText(compactSystem.length, compactUser, 12000)"),
    "handler does not fit the compact user text before the clamp");
  assert.ok(src.includes("weakMessagesFor"), "weak legs do not get the small prompt");
  assert.ok(src.includes("isWeakSynthesisLeg"), "weak leg predicate not wired");
  assert.ok(!/try again later|we are busy|service is busy/i.test(src),
    "busy or try again wording on the answer path");
});

await test("late pinned race may use a longer close when the overrun window allows", () => {
  const late = S.planPinnedSynthesisRetry({
    evidenceCount: 8, msLeftMs: 20000, factCheckOn: true, maxCloseMs: 8000,
  });
  assert.equal(late.fire, true);
  assert.equal(late.closeMs, 8000, "late pinned close still capped at the retry close");
  const early = S.planPinnedSynthesisRetry({
    evidenceCount: 8, msLeftMs: 20000, factCheckOn: true,
  });
  assert.equal(early.closeMs, 5000, "early pinned close grew into the rescue window");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

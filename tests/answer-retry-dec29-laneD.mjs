/**
 * Lane D Dec 29: no fresh answer path ends in assembled text, an
 * empty answer, a busy message, or a manual retry request when the
 * cause is transient. True quota, true auth, permanent faults, and
 * honest no evidence stay plain and do not loop.
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const learn = readFileSync(join(root, "src/LearnView.jsx"), "utf8");
const derive = readFileSync(join(root, "src/derive/DerivationSurface.jsx"), "utf8");
const { classifyAnswerPayload, documentFailure, answerRetryDelayMs } =
  await import(join(root, "src/answerRetry.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log("  ok " + name); }
  catch (e) { failures.push(name); console.log("  FAIL " + name + "\n      " + e.message); }
}

await test("written AI answer is accepted even when degraded diagnostics ride along", () => {
  assert.equal(classifyAnswerPayload({ answer: "Written.", synthesisMode: "ai", degraded: true }).action, "accept");
});
await test("assembled extractive payload retries instead of landing as the answer", () => {
  const r = classifyAnswerPayload({ answer: "Passage.", synthesisMode: "extractive", sources: [{}] });
  assert.equal(r.action, "retry"); assert.equal(r.reason, "assembled");
});
await test("none mode with papers retries", () => {
  assert.equal(classifyAnswerPayload({ answer: "Papers.", synthesisMode: "none", sources: [{}] }).action, "retry");
});
await test("empty answer retries", () => {
  assert.equal(classifyAnswerPayload({ answer: "  ", synthesisMode: "ai" }).action, "retry");
});
await test("missing synthesis mode is not trusted as written", () => {
  assert.equal(classifyAnswerPayload({ answer: "Text." }).action, "retry");
});
await test("true quota gate is accepted plainly and never loops", () => {
  for (const gated of ["free-cap", "lite-cap", "signin-required"]) {
    const r = classifyAnswerPayload({ answer: "Passage.", synthesisMode: "extractive", aiQuota: { gated } });
    assert.equal(r.action, "accept", gated); assert.equal(r.reason, "quota", gated);
  }
});
await test("genuine no results is honest and accepted", () => {
  const r = classifyAnswerPayload({ answer: "No citable literature surfaced.", synthesisMode: "none", responseKind: "no-results", sources: [], stageHealth: [{ name: "retrieval", ok: true }] });
  assert.equal(r.action, "accept"); assert.equal(r.reason, "no-evidence");
});
await test("request failure dressed as no results retries", () => {
  const r = classifyAnswerPayload({ answer: "No results.", synthesisMode: "none", responseKind: "no-results", degraded: true, sources: [], stageHealth: [{ name: "request", ok: false }] });
  assert.equal(r.action, "retry"); assert.equal(r.reason, "request-failed");
});
await test("context follow up with written text is accepted", () => {
  assert.equal(classifyAnswerPayload({ answer: "From the thread.", responseKind: "context", synthesisMode: "ai" }).action, "accept");
});
await test("persona and identifier replies are complete and accepted", () => {
  assert.equal(classifyAnswerPayload({ answer: "Hello.", source: "Cerebrum", sources: [] }).action, "accept");
  assert.equal(classifyAnswerPayload({ answer: "No work found.", source: "DOI lookup", sources: [] }).action, "accept");
});
await test("retry delay honors Retry After and backs off", () => {
  assert.equal(answerRetryDelayMs(1, 0), 5000);
  assert.equal(answerRetryDelayMs(2, 0), 15000);
  assert.equal(answerRetryDelayMs(1, 90000), 90000);
  assert.equal(answerRetryDelayMs(99, 0), 60000);
});
await test("document transient codes retry, auth and quota and permanent do not", () => {
  for (const code of ["provider_unavailable", "upstream_timeout", "upstream_rate_limited", "analysis_failed", "incomplete_stream", "timeout", "empty"]) {
    assert.equal(documentFailure(code).retry, true, code);
  }
  for (const code of ["auth_required", "doc_quota_exhausted", "token_budget_exhausted", "aborted"]) {
    assert.equal(documentFailure(code).retry, false, code);
  }
  for (const code of ["provider_unavailable", "upstream_rate_limited", "analysis_failed", "incomplete_stream", "timeout", "empty", "unknown"]) {
    assert.ok(!/try again|busy|unavailable|could not respond|no ai/i.test(documentFailure(code).message), code + ": " + documentFailure(code).message);
    assert.ok(!/[-–—]/.test(documentFailure(code).message), code + " has a dash");
  }
});
await test("main ask classifies payload before it can land or clear retries", () => {
  const at = app.indexOf("classifyAnswerPayload(data)");
  assert.ok(at > 0, "classifier not wired");
  assert.ok(at < app.indexOf("clearAutoRetry();\n      const nextTurns"), "classification must precede landing");
  assert.ok(app.includes('failSearch("writing",'), "writing stage failure kind missing");
});
await test("server error text is never shown verbatim on transient search failure", () => {
  assert.ok(!app.includes('body: clean || "Something on our end stumbled.'), "raw server message still shown");
  assert.ok(!app.includes('body: clean || "The search hit a snag.'), "raw server message still shown");
});
await test("document paths retry inside the request and carry no manual retry copy", () => {
  for (const banned of [
    "The analysis service is briefly unavailable. Try again in a moment.",
    "The analysis took too long. Try again in a moment.",
    "The analysis didn't complete. Try again in a moment.",
    "The answer came back empty. Try asking again.",
    "The answer did not finish. Try asking again.",
    "The answer took too long. Try asking again.",
    "Something went wrong. Try asking again.",
    "The comparison came back empty. Try again.",
    "The comparison took too long. Try again in a moment.",
    "Something went wrong. Try again in a moment.",
    "No answer was saved for this question. Ask it again.",
  ]) assert.ok(!app.includes(banned), "still carries: " + banned);
  assert.ok(app.includes("runDocumentWithRetry"), "document retry helper not wired");
});
await test("Nova course build retries and carries no busy dead end", () => {
  for (const banned of [
    "The service is busy right now. Wait a minute and try again.",
    "so try again in a little while",
    "Try again in a moment.\");\n      else setBuildError(\"The search did not come back.",
  ]) assert.ok(!learn.includes(banned), "still carries: " + banned);
  assert.ok(learn.includes("classifyAnswerPayload"), "course build does not classify payload");
});
await test("simplify retries transient failure before its toast", () => {
  assert.ok(app.includes("simplifyWithRetry"), "simplify retry missing");
  assert.ok(!app.includes('toast("Couldn\'t simplify this answer right now."'), "simplify dead end toast remains");
});
await test("checker rate limit polls on its own and cannot check stays honest", () => {
  assert.ok(!derive.includes("Wait a bit, then check again."));
  assert.ok(derive.includes("This check runs again on its own."));
  assert.ok(derive.includes('failureKind === "rate limit" ? 60000 : 25000'));
  assert.ok(derive.includes("Cannot check"));
});
await test("stress inconclusive copy no longer says no model answered", () => {
  assert.ok(!app.includes("no model answered on that run"));
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

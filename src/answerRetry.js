/**
 * Client answer acceptance and retry policy (Dec 29 2026, Lane D).
 *
 * A 200 response is not automatically an answer. When the writing
 * stage produced assembled passages, no synthesis, or no text at
 * all, and no true quota gate explains it, the payload is a
 * transient failure wearing a success status. The client keeps the
 * question in its working state and runs it again on its own clock.
 * It never lands that payload as the final answer and never asks
 * the reader to press anything.
 *
 * Honest endings stay endings. A true quota or sign in gate, a
 * genuine no evidence result, a context reply, a persona reply, and
 * a direct identifier lookup are accepted as they are. A request
 * failure dressed in no results clothing is not honest, so it
 * retries.
 */

const QUOTA_GATES = new Set(["free-cap", "lite-cap", "signin-required"]);

export function answerRetryDelayMs(count, retryAfterMs = 0) {
  const delays = [5000, 15000, 30000, 60000];
  const n = Math.min(Math.max(Number(count) || 1, 1), delays.length);
  return Math.max(delays[n - 1], Number(retryAfterMs) || 0);
}

export function classifyAnswerPayload(data) {
  if (!data || typeof data !== "object") return { action: "retry", reason: "unreadable" };
  const answer = typeof data.answer === "string" ? data.answer.trim() : "";
  const gated = data.aiQuota && typeof data.aiQuota === "object" ? data.aiQuota.gated : null;
  if (QUOTA_GATES.has(gated)) return { action: "accept", reason: "quota" };
  const stageHealth = Array.isArray(data.stageHealth) ? data.stageHealth : [];
  const requestFailed = stageHealth.some((s) => s && s.name === "request" && s.ok === false);
  if (requestFailed) return { action: "retry", reason: "request-failed" };
  if (data.responseKind === "no-results") return { action: "accept", reason: "no-evidence" };
  if (!answer) return { action: "retry", reason: "empty" };
  if (data.synthesisMode === "ai") return { action: "accept", reason: "written" };
  if (data.responseKind === "context") return { action: "accept", reason: "context" };
  /* Persona replies and direct identifier lookups carry no
     synthesis mode today. They are complete replies with no paper
     shelf, not research answers that lost their writer. Naming
     them here keeps small talk and a pasted identifier from
     looping. Server stamping these modes is noted as overlap. */
  if (!data.synthesisMode && (data.source === "Cerebrum" || data.source === "DOI lookup")) {
    return { action: "accept", reason: "direct" };
  }
  if (data.synthesisMode === "extractive") return { action: "retry", reason: "assembled" };
  if (data.synthesisMode === "none") return { action: "retry", reason: "not-written" };
  return { action: "retry", reason: "unrecorded-mode" };
}

/**
 * Document failure policy. Transient codes retry inside the same
 * request experience. Auth, quota, a document that is too long,
 * and a reader cancel stay plain and stop. The message is the
 * stage wording shown while work continues, or the plain ending
 * for a stop. Server message text is never passed through here.
 */
export function documentFailure(code) {
  switch (String(code || "")) {
    case "auth_required":
      return { retry: false, message: "Sign in to continue. Your document stays on this page while you do." };
    case "doc_quota_exhausted":
      return { retry: false, message: "Document reads are used up for this period." };
    case "token_budget_exhausted":
      return { retry: false, message: "That document is too long for one pass. A shorter excerpt will fit." };
    case "aborted":
      return { retry: false, message: "Stopped." };
    case "empty":
    case "empty_answer":
      return { retry: true, message: "Still working. That run came back with no text, so it is running once more on its own." };
    case "network_error":
      return { retry: true, message: "Still working. The connection dropped, so this is running once more on its own." };
    case "incomplete_stream":
      return { retry: true, message: "Still working. That run was cut off before it finished, so it is running once more on its own." };
    case "timeout":
    case "upstream_timeout":
      return { retry: true, message: "Still working. That run ran long, so it is running once more on its own." };
    case "upstream_rate_limited":
      return { retry: true, message: "Still working. This run is waiting its turn and starts on its own." };
    case "provider_unavailable":
    case "analysis_failed":
    default:
      return { retry: true, message: "Still working. Something on our end stumbled, so this is running once more on its own." };
  }
}

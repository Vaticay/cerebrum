/* Broken Line surface logic, round two (2026 11 24).
 *
 * The pure decisions the derivation surface renders from, kept out
 * of the component so the surface test can pin them directly:
 *
 *   offsetForResult  how far the line steps out of true below a
 *                    broken transition, in pixels. Geometry carries
 *                    the break, not colour: a sign flip nudges the
 *                    line a little, a dropped term more, and a
 *                    claim flatly contradicted by its paper throws
 *                    it furthest. Rust is emphasis only.
 *   faultSentence    the one sentence that sits in the margin at a
 *                    break. It names the specific fault from the
 *                    checker's own fields, dry and short, and never
 *                    narrates state the line already shows.
 *   nextScars        the memory of mends. A transition that was
 *                    broken and now reads supported leaves a scar
 *                    on the line, and a scar, once earned, is not
 *                    erased by later clean work.
 *
 * No string in this module contains a dash character.
 */

const ALGEBRA_OFFSETS = {
  "sign flip": 3,
  "arithmetic slip": 5,
  "one side only": 7,
  "term dropped": 9,
};

export const CLAIM_OFFSET = 12;

export function offsetForResult(result) {
  if (!result || result.state !== "broken") return 0;
  if (result.domain === "claim") return CLAIM_OFFSET;
  return Object.hasOwn(ALGEBRA_OFFSETS, result.errorKind)
    ? ALGEBRA_OFFSETS[result.errorKind]
    : 7;
}

function capitalise(text) {
  const t = String(text || "");
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

/* The witness numbers, when the checker found one (wave five,
 * 2026-12-07): the margin sentence is the one the reader sees
 * without clicking, so for arithmetic the fault is the numbers,
 * and they belong in the sentence itself. result.reason already
 * carries the witness text ("At x equals 5, the step above holds
 * with both sides equal to 20 ..."); when it does, it rides
 * along after the short fault lead. When there is no witness the
 * lead stands alone. Verdicts are untouched: this is copy only. */
function witnessClause(result) {
  const r = typeof result.reason === "string" ? result.reason : "";
  return r.indexOf("At ") === 0 ? " " + r : "";
}

export function faultSentence(result) {
  if (!result || result.state !== "broken") return "";
  if (result.domain === "claim") {
    return "The citing papers go against this paper. That count does not compare the words of your claim with the paper.";
  }
  const term = result.errorTerm || "a term";
  switch (result.errorKind) {
    case "sign flip":
      return result.errorMoved
        ? capitalise(term) + " crossed the equals sign and kept its sign."
        : "The sign on " + term + " flipped.";
    case "term dropped":
      return capitalise(term) + " is missing from this step.";
    case "one side only":
      return "Only the " + (result.errorSide || "one") + " side changed." + witnessClause(result);
    case "arithmetic slip":
      return "The arithmetic in this step is wrong." + witnessClause(result);
    default:
      return "This step does not follow from the step above." + witnessClause(result);
  }
}

/* The states a surface may honestly show for one checked
 * sequence (panel wave, 2026-11-29). The checker judges each
 * algebra line against the line directly above it, so a line
 * written under a broken line can pass its local check while
 * resting on a result the working has already disowned. The
 * surface must not present such a line as verified: every step
 * after the first broken step reads as unverified, in the
 * checker's own cannot check vocabulary, with the break named.
 * Steps at and before the break keep the checker's own state
 * and reason untouched. The checker itself is not changed by
 * this: it still reports the local verdict, and this module
 * decides what the working may claim from it. */
export function unverifiedAfterBreak(results) {
  const list = Array.isArray(results) ? results : [];
  const brokenIdx = list.findIndex((r) => r && r.state === "broken");
  return list.map((r, i) => {
    /* A blank line under a break stays silent. It was never
       checked, so it carries no verdict and no scolding note. */
    if (brokenIdx < 0 || i <= brokenIdx || !r || r.state === "unchecked") {
      return { state: r ? r.state : "unchecked", reason: r ? r.reason || "" : "" };
    }
    return {
      state: "cannot check",
      reason:
        "Step " + (brokenIdx + 1) + " above is wrong, so this step is unverified and has not been checked.",
    };
  });
}

/* current: scarred transition indices already on record.
 * previouslyBroken: step indices the last check but one called
 * broken. results: the latest check, index aligned with steps.
 * Only a supported verdict is a mend. Cannot check, unchecked,
 * and a missing result earn no scar, because nothing was
 * rechecked and found to hold. */
export function nextScars(current, previouslyBroken, results) {
  const out = new Set(Array.isArray(current) ? current : []);
  for (const i of previouslyBroken || []) {
    const r = results ? results[i] : null;
    if (r && r.state === "supported") out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}

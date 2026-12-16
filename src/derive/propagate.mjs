/* Propagation inside one working, the local first slice of the
 * propagation spec (production run, 2026-11-29).
 *
 * A working can hold a chain: a claim step read against the paper
 * it came from, a note step resting on the claim, and a worked
 * step resting on the note. The claim's verdict arrives from the
 * live checker (the citing sentences the store holds today). This
 * module decides what that verdict does to the lines under the
 * claim, in the open, with no model calls and no invented dates:
 *
 *   A line whose only support broke is broken with it, one offset
 *   class down per hop, so the break is heaviest at the source.
 *   A line with another support still holding cannot be checked
 *   as written. Doubt is not breakage.
 *   A line whose supports cannot be checked cannot be checked
 *   either. Nothing downstream of doubt reads as sound.
 *   When the claim is rechecked and holds, the lines under it are
 *   rechecked by this same run and close only because they pass
 *   here, never by decree. The store keeps the scars and the
 *   history of both directions.
 *
 * What this module never claims: that a break arrived while the
 * learner was away, or the date the evidence changed. It knows
 * the verdict it was handed and the date of this check, and its
 * reasons say only that.
 *
 * No string in this module contains a dash character.
 */

export const OFFSET_LADDER = [12, 9, 7, 5, 3];

export function offsetAtDepth(depth) {
  const d = Math.max(0, Math.min(depth, OFFSET_LADDER.length - 1));
  return OFFSET_LADDER[d];
}

function kindName(step) {
  if (!step) return "a line above";
  if (step.kind === "claim") return "the claim it rests on";
  if (step.kind === "note") return "the note it rests on";
  return "the step it rests on";
}

/* steps: the working's steps in order, each with id, kind, and
 * restsOn (an array of step ids, all earlier in the working).
 * claimResult: the checker's result for the working's claim step,
 * or null while no verdict has arrived. A working with more than
 * one claim step hands a map from step id to that claim's result.
 * Returns one entry per step: { state, reason, inheritedFrom,
 * depth, offset }. States are the checker's own vocabulary:
 * supported, broken, cannot check. */
export function propagateChain(steps, claimResult) {
  const list = Array.isArray(steps) ? steps : [];
  const verdictFor = (step) => {
    if (!claimResult) return null;
    if (typeof claimResult.state === "string") return claimResult;
    const v = claimResult[step.id];
    return v && typeof v.state === "string" ? v : null;
  };
  const byId = new Map();
  const out = [];
  list.forEach((step, i) => {
    const entry = { state: "cannot check", reason: "", inheritedFrom: null, depth: 0, offset: 0 };
    if (step.kind === "claim") {
      const claimResultForStep = verdictFor(step);
      if (claimResultForStep) {
        const claimResult = claimResultForStep;
        /* Only the checker's own three states are verdicts. Any
           other word arriving here is a missing verdict wearing a
           label, and it reads cannot check, so nothing resting on
           it can read supported (evening wave Dec 15, item 1). */
        entry.state = ["supported", "broken", "cannot check"].includes(claimResult.state)
          ? claimResult.state
          : "cannot check";
        entry.reason = claimResult.state === "broken"
          ? "The citing papers go against this paper. That count does not compare the words of your claim with the paper."
          : claimResult.state === "supported"
            ? "The citing papers support this paper. That count does not compare the words of your claim with the paper."
            : (claimResult.reason || "The citing papers do not settle this claim.");
        entry.offset = entry.state === "broken" ? offsetAtDepth(0) : 0;
      } else {
        entry.reason = "The citing papers have not been read yet.";
      }
    } else {
      const supportIds = (Array.isArray(step.restsOn) ? step.restsOn : [])
        .filter((id) => byId.has(id));
      const supports = supportIds.map((id) => ({ step: list[byId.get(id)], entry: out[byId.get(id)] }));
      if (!supports.length) {
        entry.reason = "This step does not say what it rests on, so it cannot be checked.";
      } else {
        const broken = supports.filter((s) => s.entry.state === "broken");
        const holding = supports.filter((s) => s.entry.state === "supported");
        const doubtful = supports.filter((s) => s.entry.state === "cannot check");
        if (broken.length && holding.length) {
          entry.state = "cannot check";
          entry.reason = "One step this rests on is broken and another still holds, so this step cannot be checked as written.";
          entry.inheritedFrom = broken[0].step.id;
          entry.depth = broken[0].entry.depth + 1;
        } else if (broken.length) {
          entry.state = "broken";
          entry.inheritedFrom = broken[0].step.id;
          entry.depth = broken[0].entry.depth + 1;
          entry.offset = offsetAtDepth(entry.depth);
          entry.reason = "Broken through " + kindName(broken[0].step) + ". " +
            (broken[0].step.kind === "claim"
              ? "The citing papers go against this paper, and this step rests on nothing else."
              : "That step is broken, and this step rests on nothing else.");
        } else if (doubtful.length) {
          entry.state = "cannot check";
          entry.reason = "A step this rests on cannot be checked, so this one cannot be checked either.";
          entry.inheritedFrom = doubtful[0].step.id;
          entry.depth = doubtful[0].entry.depth + 1;
        } else {
          entry.state = "supported";
          entry.reason = "Every step this rests on holds.";
          entry.depth = 0;
        }
      }
    }
    byId.set(step.id, i);
    out.push(entry);
  });
  return out;
}

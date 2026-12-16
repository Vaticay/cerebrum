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
  const n = Number.isFinite(depth) ? Math.floor(depth) : 0;
  const d = Math.max(0, Math.min(n, OFFSET_LADDER.length - 1));
  return OFFSET_LADDER[d];
}

function kindName(step) {
  if (!step) return "a line above";
  if (step.kind === "claim") return "the claim it rests on";
  if (step.kind === "note") return "the note it rests on";
  return "the step it rests on";
}

function textOf(value) {
  return typeof value === "string" ? value : "";
}

function normalizeDoiKey(raw) {
  const d = textOf(raw)
    .trim()
    .replace(/^doi:\s*/i, "")
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/\/+$/, "")
    .trim()
    .replace(/[.,;:!?)\]]+$/, "");
  return /^10\.\d{4,9}\//.test(d) ? d.toLowerCase() : null;
}

function stepDoi(step) {
  if (!step || typeof step !== "object") return null;
  const raw = step.source && typeof step.source === "object" ? step.source.doi : step.doi;
  return normalizeDoiKey(raw);
}

/* A verdict that names the claim it belongs to, by step id, by
 * paper, or by the claim words, serves only that claim. A tag
 * that does not match this step, or that this step cannot
 * answer, is a mismatched verdict and reads cannot check. An
 * untagged verdict is matched by how it was handed in: the map
 * key, or being the one verdict for a one claim working. */
function verdictMatchesStep(verdict, step) {
  const taggedId = verdict.stepId != null ? verdict.stepId
    : verdict.claimId != null ? verdict.claimId : null;
  if (taggedId != null) {
    if (step.id == null || String(taggedId) !== String(step.id)) return false;
  }
  const taggedDoiRaw = verdict.doi != null ? verdict.doi
    : verdict.source && typeof verdict.source === "object" ? verdict.source.doi : null;
  if (taggedDoiRaw != null) {
    const taggedDoi = normalizeDoiKey(taggedDoiRaw);
    if (!taggedDoi || taggedDoi !== stepDoi(step)) return false;
  }
  const taggedWords = verdict.statement != null ? verdict.statement
    : verdict.claimStatement != null ? verdict.claimStatement : null;
  if (taggedWords != null) {
    if (typeof taggedWords !== "string" ||
        taggedWords.trim() !== textOf(step.statement).trim()) return false;
  }
  return true;
}

/* steps: the working's steps in order, each with id, kind, and
 * restsOn (an array of step ids, all earlier in the working).
 * claimResult: the checker's result for the working's claim step,
 * or null while no verdict has arrived. A working with more than
 * one claim step hands a map from step id, or from DOI, to that
 * claim's result: one verdict must not serve every claim step
 * blindly, and a claim with no verdict of its own, an unknown
 * verdict state, or a verdict tagged for another claim reads
 * cannot check (evening wave Dec 15, item 12; morning wave
 * Dec 16, lane C). A single untagged verdict serves only a
 * working with exactly one claim step, which is the shape the
 * chain surface hands in today.
 * Returns one entry per step: { state, reason, inheritedFrom,
 * depth, offset }. States are the checker's own vocabulary:
 * supported, broken, cannot check. */
export function propagateChain(steps, claimResult) {
  const list = Array.isArray(steps) ? steps : [];
  const claimCount = list.filter((s) => s && typeof s === "object" && s.kind === "claim").length;
  const lookup = (key) => {
    if (key == null) return undefined;
    if (claimResult instanceof Map) {
      return claimResult.has(key) ? claimResult.get(key)
        : claimResult.has(String(key)) ? claimResult.get(String(key)) : undefined;
    }
    if (claimResult && typeof claimResult === "object" &&
        Object.hasOwn(claimResult, String(key))) {
      return claimResult[String(key)];
    }
    return undefined;
  };
  /* Returns { verdict } or { problem } with the plain reason the
   * claim cannot be checked from what was handed in. */
  const verdictFor = (step) => {
    if (!claimResult || typeof claimResult !== "object") {
      return { problem: "The citing papers have not been read yet." };
    }
    let verdict = null;
    if (typeof claimResult.state === "string") {
      if (claimCount !== 1) {
        return { problem: "One claim verdict was handed in for more than one claim, so this claim cannot be checked from it." };
      }
      verdict = claimResult;
    } else {
      const doi = stepDoi(step);
      const rawDoi = step.source && typeof step.source === "object"
        ? textOf(step.source.doi).trim() : textOf(step.doi).trim();
      /* Map keys may be the step id, the normalized DOI, or a DOI
       * written as a link. Own keys only, so a step id that names
       * a prototype member reads missing, never inherited. */
      const candidates = [step.id, doi, rawDoi, rawDoi.toLowerCase()];
      for (const key of candidates) {
        const found = lookup(key);
        if (found && typeof found === "object" && typeof found.state === "string") {
          verdict = found;
          break;
        }
        if (found !== undefined) {
          return { problem: "The citing papers have not been read yet." };
        }
      }
      if (!verdict && doi) {
        /* A DOI key written as a link or in capitals names the
         * same paper once normalized. */
        const entries = claimResult instanceof Map
          ? [...claimResult.entries()]
          : Object.entries(claimResult);
        for (const [key, found] of entries) {
          if (normalizeDoiKey(key) !== doi) continue;
          if (found && typeof found === "object" && typeof found.state === "string") {
            verdict = found;
          }
          break;
        }
      }
      if (!verdict) return { problem: "The citing papers have not been read yet." };
    }
    if (!verdictMatchesStep(verdict, step)) {
      return { problem: "The claim verdict handed in belongs to a different claim, so this claim cannot be checked from it." };
    }
    return { verdict };
  };
  const byId = new Map();
  const out = [];
  list.forEach((rawStep, i) => {
    const step = rawStep && typeof rawStep === "object" ? rawStep : null;
    const entry = { state: "cannot check", reason: "", inheritedFrom: null, depth: 0, offset: 0 };
    if (!step) {
      entry.reason = "This step could not be read, so it cannot be checked.";
    } else if (step.kind === "claim") {
      const { verdict, problem } = verdictFor(step);
      if (verdict) {
        /* Only the checker's own three states are verdicts. Any
           other word arriving here is a missing verdict wearing a
           label, and it reads cannot check, so nothing resting on
           it can read supported (evening wave Dec 15, item 1). */
        entry.state = ["supported", "broken", "cannot check"].includes(verdict.state)
          ? verdict.state
          : "cannot check";
        const heldReason = typeof verdict.reason === "string" &&
          !/[-\u2010-\u2015\u2212]/.test(verdict.reason)
          ? verdict.reason : "";
        entry.reason = verdict.state === "broken"
          ? "The citing papers go against this paper. That count does not compare the words of your claim with the paper."
          : verdict.state === "supported"
            ? "The citing papers support this paper. That count does not compare the words of your claim with the paper."
            : verdict.state === "cannot check" && heldReason
              ? heldReason
              : "The citing papers do not settle this claim.";
        entry.offset = entry.state === "broken" ? offsetAtDepth(0) : 0;
      } else {
        entry.reason = problem || "The citing papers have not been read yet.";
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
    if (step && step.id != null) byId.set(step.id, i);
    out.push(entry);
  });
  return out;
}

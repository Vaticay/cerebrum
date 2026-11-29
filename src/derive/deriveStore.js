/* Derivation store, Broken Line wave one integration.
 *
 * The guest local mirror for the derive working view, in the same
 * spirit as the Bench keys: one versioned localStorage document
 * holding the current derivation and the review ladder records for
 * its broken steps. Signed in project storage is a later wave; the
 * architecture keeps the local mirror readable either way.
 *
 * The ladder: a step the checker calls broken joins the ladder at
 * the first rung of the Bench cadence (1, 3, 7, 16, 35 days, from
 * fieldNotes.js) and comes due on the desk. A step that is checked
 * again and no longer broken is mended: its record closes, and if
 * the same line breaks again it reopens at the first rung. Records
 * are keyed by the step's own words, so an edited line is a new
 * record and the old one closes as mended.
 */

import { plantedProblem } from "./deriveFixture.js";
import { ENTRY_REVIEW_STEPS_DAYS } from "../fieldNotes.js";

export const DERIVE_STORE_KEY = "cerebrum-derive-v1";
const DAY_MS = 24 * 60 * 60 * 1000;

function hashText(text) {
  let h = 5381;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return "s" + (h >>> 0).toString(36);
}

export function firstSeedDerivation(now = Date.now()) {
  return {
    id: "derive-first",
    title: plantedProblem.title,
    prompt: plantedProblem.prompt,
    steps: plantedProblem.steps.map((s) => ({ ...s })),
    scars: [],
    startedAt: now,
    updatedAt: now,
  };
}

export function blankDerivation(now = Date.now()) {
  return {
    id: "derive-" + now.toString(36),
    title: "Untitled working",
    prompt: "",
    steps: [
      { kind: "algebra line", statement: "", justification: "" },
      { kind: "algebra line", statement: "", justification: "" },
    ],
    scars: [],
    startedAt: now,
    updatedAt: now,
  };
}

export function emptyDeriveStore() {
  return { doc: null, ladder: {} };
}

export function loadDeriveStore() {
  try {
    const raw = localStorage.getItem(DERIVE_STORE_KEY);
    if (!raw) return emptyDeriveStore();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptyDeriveStore();
    const doc = parsed.doc && Array.isArray(parsed.doc.steps) ? parsed.doc : null;
    const ladder = parsed.ladder && typeof parsed.ladder === "object" ? parsed.ladder : {};
    return { doc, ladder };
  } catch {
    return emptyDeriveStore();
  }
}

export function saveDeriveStore(store) {
  try {
    localStorage.setItem(DERIVE_STORE_KEY, JSON.stringify(store));
  } catch {
    /* private mode: the working view still works, nothing persists */
  }
}

/* Fold one work report from the surface into the store: the steps
 * as written, the scar record, and the ladder movements the latest
 * check earns. Returns the same store object when nothing changed,
 * so callers can skip the write. */
export function applyWork(store, work, now = Date.now()) {
  if (!store || !store.doc || !work || !Array.isArray(work.steps)) return store;
  const doc = {
    ...store.doc,
    steps: work.steps.map((s) => ({
      kind: "algebra line",
      statement: String((s && s.statement) || ""),
      justification: String((s && s.justification) || ""),
    })),
    scars: Array.isArray(work.scars) ? [...work.scars] : store.doc.scars,
    updatedAt: now,
  };
  const ladder = { ...(store.ladder || {}) };
  let ladderChanged = false;
  const results = Array.isArray(work.results) ? work.results : [];
  const liveKeys = new Set();
  doc.steps.forEach((step, i) => {
    const key = hashText(step.statement);
    liveKeys.add(key);
    const result = results[i];
    const rec = ladder[key];
    if (result && result.state === "broken") {
      if (!rec || rec.mendedAt) {
        ladder[key] = {
          key,
          statement: step.statement,
          title: doc.title,
          rung: 0,
          brokenAt: now,
          dueAt: now + ENTRY_REVIEW_STEPS_DAYS[0] * DAY_MS,
          mendedAt: null,
        };
        ladderChanged = true;
      }
    } else if (rec && !rec.mendedAt) {
      ladder[key] = { ...rec, mendedAt: now, dueAt: null };
      ladderChanged = true;
    }
  });
  for (const key of Object.keys(ladder)) {
    if (!liveKeys.has(key) && !ladder[key].mendedAt) {
      ladder[key] = { ...ladder[key], mendedAt: now, dueAt: null };
      ladderChanged = true;
    }
  }
  const stepsChanged = JSON.stringify(doc.steps) !== JSON.stringify(store.doc.steps);
  const scarsChanged = JSON.stringify(doc.scars) !== JSON.stringify(store.doc.scars || []);
  if (!stepsChanged && !scarsChanged && !ladderChanged) return store;
  return { doc, ladder };
}

export function dueBrokenSteps(store, now = Date.now()) {
  if (!store || !store.ladder) return [];
  return Object.values(store.ladder)
    .filter((r) => r && !r.mendedAt && r.dueAt && r.dueAt <= now)
    .sort((a, b) => a.dueAt - b.dueAt);
}

export function openBrokenSteps(store) {
  if (!store || !store.ladder) return [];
  return Object.values(store.ladder).filter((r) => r && !r.mendedAt);
}

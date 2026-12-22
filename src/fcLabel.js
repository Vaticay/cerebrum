/**
 * Flowchart label language — compress answer prose into terse node labels.
 *
 * Two pure, deterministic helpers used by FlowchartStudio's "Draft from
 * answer":
 *
 *   fcExtractSteps(text, maxSteps) -> [{ text, cites }]
 *     Pulls the answer's own steps (list items, then sequence markers,
 *     then plain sentences) without inventing any. Each step keeps the
 *     1-based citation indices it carried in the answer text so the draft
 *     can ground nodes to real papers.
 *
 *   fcCompressStep(sentence, maxChars) -> string
 *     Shrinks one step to a few words by deleting words: leading
 *     filler phrases and definitional parenthetical asides. Scope
 *     is never deleted: a parenthetical or adjunct phrase that
 *     bounds who, where, or under what condition the claim holds
 *     makes the sentence incompressible, so it passes whole when
 *     it fits the budget and yields no label when it does not.
 *     Deletion is NOT meaning preserving in general (corrected
 *     2026-10-23, logic audit L5-15): a deleted parenthetical or
 *     trailing clause can carry a negation, a qualifier, or a
 *     contrast that limits the claim, and deleting it would
 *     widen what the label asserts. So any sentence carrying a
 *     negation, a qualifier, or a contrast marker is refused:
 *     it passes through whole, uncompressed, however long it
 *     is. Only marker free sentences take the deletion path
 *     below, and for them the last resort is a word-boundary
 *     cut (never mid-word, never mid-thought by slicing
 *     characters); truncation with "…" is gone.
 *
 * No network, no model, no randomness: the same answer always drafts the
 * same chart.
 */

/* Suggest and indicate leads are not filler. They are the hedge,
   and stripping them turns a hedged finding into a plain claim in
   the box (Dec 22 lane A, medium 9). Found and showed are stronger
   verbs, so those leads still strip. */
const LEAD_FILLER_RES = [
  /^(?:the|this|these|those)\s+(?:study|studies|trial|trials|data|evidence|analysis|analyses|review|meta-analysis|findings|results)\s+(?:found|showed|show|demonstrate[sd]?|reveal[ed]?|confirm[ed]?|report[ed]?)\s+that\s+/i,
  /^(?:researchers?|authors?|investigators?|scientists?|clinicians?)\s+(?:found|observed|reported|concluded|showed|demonstrate[sd]?|note[sd]?)\s+that\s+/i,
  /^it\s+was\s+(?:found|observed|shown|reported|concluded|demonstrate[sd]?)\s+that\s+/i,
  /^(?:in\s+summary|overall|in\s+conclusion|taken\s+together|collectively|in\s+short)[,:]?\s+/i,
  /^this\s+(?:means?|demonstrates?)\s+that\s+/i,
  /* Sequence words are redundant on the canvas — the step numeral kicker
     already owns the ordering. */
  /^(?:first|next|then|after that|finally|lastly)[,:]?\s+/i,
];

const TRAIL_FILLER_RES = [
  /\s+(?:according to the authors?|in this study|in these studies|in the trial|in the trials|as reported|as noted above)\.?$/i,
  /\s+et al\.?$/i,
];

const TRAIL_ADJUNCT_RE =
  /\s+(?:in|for|with|without|among|across|between|during|over|at|under|within|before|after|following|versus|vs\.?|compared\s+(?:with|to)|relative\s+to)\s+[^,;—–()]{3,}$/i;

const STRONG_BREAK_RES = [/[;—–]/, /,\s*which\s+/i, /,\s*that\s+/i, /\s+while\s+/i, /\s+whereas\s+/i];

function cap1(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/* Scope markers (2026-10-23, logic audit L5-15): a sentence
 * carrying any of these is incompressible. Negations and
 * contrast markers are where scope limits live ("no benefit
 * in children", "while raising risk in older adults"), and
 * qualifiers bound how far the claim reaches; deleting words
 * around any of them can assert more than the sentence did. */
const FC_NEGATION_RE =
  /\b(no|not|never|none|neither|nor|without|cannot|can't|doesn't|didn't|isn't|aren't|won't|don't|hardly|rarely|no longer)\b/i;
const FC_QUALIFIER_RE =
  /\b(only|just|may|might|could|possibly|probably|likely|unlikely|almost|nearly|sometimes|in some|in certain|at least|at most|up to)\b/i;
const FC_CONTRAST_RE =
  /\b(but|however|although|though|whereas|while|yet|despite|in contrast|on the other hand|versus|vs\.)\b/i;

/* Scope phrases (morning Dec 16, lane E item 3): deleting a
 * parenthetical or adjunct that bounds the claim widens it, so a
 * sentence carrying one is incompressible. A definitional aside
 * with no scope words in it, such as a drug class in brackets,
 * may still drop. Any other parenthetical is treated as scope,
 * since the safe reading is the narrow one. */
const FC_SCOPE_TERMS_RE =
  /\b(children|child|adults?|men|women|males?|females?|patients?|people|participants?|infants?|adolescents?|older|young|elderly|pregnan\w*|mice|mouse|rats?|animals?|cells?|culture|vitro|vivo|cohort|population|subgroup|disease|diabetes|hypertension|cancer|syndrome|impairment|kidney|renal|dose|daily|weekly|aged|years?|months?|weeks?)\b/i;
const FC_SCOPE_PREP_RE = /\b(in|among|for|with|without|during|over|at|under|within|between|across|versus|vs\.?|compared|relative|before|after|following)\b/i;

export function fcSentenceHasScope(sentence) {
  const t = String(sentence || "").replace(/\s+/g, " ").trim();
  if (!t) return false;
  for (const m of t.matchAll(/\(([^()]*)\)/g)) {
    const content = m[1].trim();
    if (!content) continue;
    const definitional = /^(a|an|the)\b/i.test(content)
      && !FC_SCOPE_TERMS_RE.test(content)
      && !FC_SCOPE_PREP_RE.test(content)
      && !/\d/.test(content)
      && !FC_NEGATION_RE.test(content)
      && !FC_QUALIFIER_RE.test(content)
      && !FC_CONTRAST_RE.test(content);
    if (!definitional) return true;
  }
  /* Trailing filler about the study itself is provenance, not scope. */
  let core = t.replace(/[.;:]+$/, "");
  for (const re of TRAIL_FILLER_RES) core = core.replace(re, "").trim();
  if (TRAIL_ADJUNCT_RE.test(core)) return true;
  if (/^(?:in|among|for|during|within)\s+[^,;]{3,},/i.test(core)) return true;
  if (/,\s*(?:in|among|for|with|during)\s+[^,;]{3,},/i.test(core)) return true;
  /* A clause after a strong break can carry the scope the head
     clause lacks, so keeping only the head would widen it. */
  const tail = core.split(/[;—–]|,\s*(?:which|that)\s+/i).slice(1).join(" ");
  if (tail && (FC_SCOPE_TERMS_RE.test(tail) || FC_SCOPE_PREP_RE.test(tail))) return true;
  return false;
}

export function fcSentenceIncompressible(sentence) {
  const t = String(sentence || "");
  return FC_NEGATION_RE.test(t) || FC_QUALIFIER_RE.test(t) || FC_CONTRAST_RE.test(t)
    || fcSentenceHasScope(t);
}

/* The whole sentence with only provenance filler removed. Scope,
   qualifiers, and every content word stay exactly as written. */
function fcWholeSentence(raw) {
  let s = String(raw || "").replace(/\s+/g, " ").trim().replace(/[.;:]+$/, "");
  let prev;
  do {
    prev = s;
    for (const re of LEAD_FILLER_RES) s = s.replace(re, "");
    s = s.trim();
  } while (s !== prev);
  for (const re of TRAIL_FILLER_RES) s = s.replace(re, "");
  return s.trim().replace(/[.;:]+$/, "").trim();
}

/**
 * Compress one sentence to at most `max` characters by deleting words.
 * Never invents, never cuts mid-word.
 */
/* Compression safety (2026-10-23, L7-13): a label may not be produced
   from a sentence carrying a contrast marker, a negation, or a
   comparator adjunct unless the qualifier would survive compression.
   Compression here deletes exactly those qualifiers, so it never
   survives: such a sentence yields no label at all and the step is
   skipped, not shortened. Returning an empty string is the skip
   signal; fcExtractSteps drops empty labels. */
const CONTRAST_MARKER_RE = /\b(while|whereas|but|despite|however|although|though|yet)\b/i;
const NEGATION_RE = /\b(no|not|never|without|fails? to|failed to|does not|did not|do not|cannot|can't|won't|isn't|aren't|wasn't|weren't)\b/i;
const COMPARATOR_ADJUNCT_RE = /\b(compared (?:with|to)|relative to|versus|vs\.?)\b/i;

export function fcCompressionUnsafe(raw) {
  const s = String(raw || "");
  return CONTRAST_MARKER_RE.test(s) || NEGATION_RE.test(s) || COMPARATOR_ADJUNCT_RE.test(s);
}

export function fcCompressStep(raw, max = 52) {
  // L7-13 (2026-10-23): unsafe sentences are skipped, not shortened.
  if (fcCompressionUnsafe(raw)) return "";
  // L5-15 composed at the Wave 3 S5 landing (2026-10-23): the
  // broader incompressible classes (qualifiers and the wider
  // negation forms) pass through whole, the fallback L5-15
  // allows and L7-13 does not govern.
  if (fcSentenceIncompressible(raw)) {
    const whole = fcWholeSentence(raw);
    /* Scope alone does not earn a long label: when the whole
       scoped sentence cannot fit the budget, the step is skipped
       rather than widened. Qualifier sentences keep the older
       whole pass through, since the qualifier is the claim. */
    const budget = Number.isFinite(max) ? max : 52;
    if (fcSentenceHasScope(raw) && !FC_QUALIFIER_RE.test(String(raw || ""))
        && whole.length > budget) return "";
    return cap1(whole);
  }
  let s = String(raw || "")
    .replace(/\([^()]*\)/g, " ") // parenthetical asides carry detail, not the point
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.;:]+$/, "");

  // 1) Strip leading filler phrases ("the study found that …") — repeat
  //    until stable, since fillers can stack ("Overall, the data show that …").
  let prev;
  do {
    prev = s;
    for (const re of LEAD_FILLER_RES) s = s.replace(re, "");
    s = s.trim();
  } while (s !== prev);

  // 2) Strip trailing filler ("… according to the authors").
  for (const re of TRAIL_FILLER_RES) s = s.replace(re, "");
  s = s.trim().replace(/[.;:]+$/, "").trim();

  if (s.length <= max) return cap1(s);

  // 3) Keep the first clause across strong breaks ("A; B" / "A, which B").
  for (const re of STRONG_BREAK_RES) {
    const head = s.split(re)[0].trim().replace(/[.;:,]+$/, "");
    if (head.length >= 24 && head.length < s.length) {
      s = head;
      break;
    }
  }
  if (s.length <= max) return cap1(s);

  // 4) Drop trailing adjunct phrases ("… in adults with diabetes" →
  //    "… in adults"), stopping before the label would lose its core.
  let m;
  while (s.length > max && (m = s.match(TRAIL_ADJUNCT_RE))) {
    const next = s.slice(0, m.index).trim().replace(/[.;:,]+$/, "");
    if (next.length < 24) break;
    s = next;
  }
  if (s.length <= max) return cap1(s);

  // 5) Last resort: word-boundary cut. Still no mid-word slice, and no
  //    dangling "…" — the label is a compressed phrase, not a truncation.
  //    A cut can still strand a function word ("…cholesterol by an"): drop
  //    trailing danglers so the label always reads as a whole thought.
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  s = (sp > max * 0.55 ? cut.slice(0, sp) : cut).trim().replace(/[.;:,-]+$/, "");
  let dm;
  const DANGLER_RE = /\s+(a|an|the|by|to|of|in|for|with|on|at|from|and|or|via|vs\.?|versus|than|as)$/i;
  while (s.length > 20 && (dm = s.match(DANGLER_RE))) s = s.slice(0, dm.index);
  return cap1(s);
}

const CITE_RE = /\[(\d+(?:\s*[-–—]\s*\d+)?(?:\s*,\s*\d+(?:\s*[-–—]\s*\d+)?)*)\]/g;

/* Citation indices a piece of text carried, ranges expanded.
   A range wider than a hundred papers is capped at a hundred
   entries so a corrupt marker cannot blow up the step. A reversed
   range keeps its two endpoints only, never the papers between
   them, because the answer never cited those. When the caller
   knows how many sources exist, a bracketed number past that
   count is not a citation at all, so a year in brackets stays in
   the step text where it belongs (Dec 22 lane A, medium 11). */
function fcCiteBracketOk(inner, maxCite) {
  if (!Number.isInteger(maxCite) || maxCite <= 0) return true;
  return inner.split(",").every((part) =>
    part.split(/[-–—]/).every((x) => {
      const n = parseInt(x.trim(), 10);
      return n >= 1 && n <= maxCite;
    }));
}
function fcParseCites(rawStr, maxCite) {
  const cites = [];
  for (const m of String(rawStr || "").matchAll(CITE_RE)) {
    if (!fcCiteBracketOk(m[1], maxCite)) continue;
    for (const part of m[1].split(",")) {
      const bits = part.split(/[-–—]/).map((x) => parseInt(x.trim(), 10));
      if (!bits.length || !(bits[0] > 0)) continue;
      if (bits.length > 1 && bits[1] > 0 && bits[1] < bits[0]) {
        for (const n of bits) {
          if (!cites.includes(n) && cites.length < 100) cites.push(n);
        }
        continue;
      }
      const hi = Math.min(bits[1] || bits[0], bits[0] + 99);
      for (let n = bits[0]; n <= hi && cites.length < 100; n += 1) {
        if (!cites.includes(n)) cites.push(n);
      }
    }
  }
  return cites;
}
function fcStripCites(rawStr, maxCite) {
  return String(rawStr || "").replace(CITE_RE, (whole, inner) =>
    fcCiteBracketOk(inner, maxCite) ? "" : whole);
}

/**
 * Extract the answer's own steps. Returns at most `maxSteps` entries of
 * { text, cites } where cites are the 1-based citation indices the step
 * carried (deduped, in order of appearance).
 */
/* Answer markdown comes off before any step is cut from it. Heading
   lines drop whole: keeping their words glued the heading onto the
   first sentence under it, so step one read "Short answer Plants
   lose water" in the studio (cold demo hunt, Dec 22 2026). Italic
   stars come off the same way bold stars already did, so a species
   name never reaches a step wearing its markup. */
function fcCleanAnswerText(text) {
  return String(text || "")
    .replace(/^#{1,4}\s+(.*)$/gm, (m, head) =>
      /^(references|bibliography|sources cited)\s*:?\s*$/i.test(head.trim()) ? head.trim() : "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^\s*][^*\n]*[^\s*]|[^\s*])\*/g, "$1");
}

export function fcExtractSteps(text, maxSteps = 7, sourceCount) {
  const maxCite = Number.isInteger(sourceCount) && sourceCount > 0 ? sourceCount : undefined;
  const clean = fcCleanAnswerText(text);
  const steps = [];
  const seen = new Set();
  const push = (raw) => {
    const rawStr = String(raw || "");
    const cites = fcParseCites(rawStr, maxCite);
    const s = fcStripCites(rawStr, maxCite)
      .replace(/\s+/g, " ")
      .trim()
      .replace(/[.;:]+$/, "");
    if (s.length >= 8 && s.length <= 160 && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      steps.push({ text: s, cites });
    }
  };

  /* Pass 1: explicit list items. A list under a references heading
     is the papers themselves, not the process, so drafting stops
     there instead of turning citations into steps (medium 8). */
  let inReferences = false;
  for (const ln of clean.split("\n")) {
    if (/^\s*(references|bibliography|sources cited)\s*:?\s*$/i.test(ln)) inReferences = true;
    if (inReferences) continue;
    const m = ln.match(/^\s*(?:\d{1,2}[.)]|[-•*–])\s+(.+)$/);
    if (m) push(m[1]);
    if (steps.length >= maxSteps) break;
  }
  // Pass 2: sequence markers ("First, … Then, …").
  if (steps.length < 2) {
    /* Decimal aware: a point between digits is part of a number,
       never the end of the step, so a dose keeps its fraction. */
    const seqRe = /(?:^|[.!?]\s+)(first|next|then|after that|finally|lastly)[,:]?\s+((?:[^.!?]|\.(?=\d)){12,140})/gi;
    let m;
    while ((m = seqRe.exec(clean)) && steps.length < maxSteps) push(m[2]);
  }
  // Pass 3: plain sentences as a last resort.
  if (steps.length < 2) {
    const sents = clean
      .replace(/\n+/g, " ")
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 24 && s.length <= 160);
    for (const s of sents.slice(0, 5)) push(s);
  }
  return steps;
}

/* ════════════════════════════════════════════════════════════════
   Diagram step model (2026 10 23, huge audit fix, Diagram Studio lane)

   A step is one object that owns its label, kind, detail, and source
   index. Every edit, move, insert, and delete works on that object as
   a unit, so a citation can never slide onto a step it did not come
   from. These helpers are pure so the grounding contract is testable
   without a browser.
   ════════════════════════════════════════════════════════════════ */

export const FC_LABEL_MAX = 120;

/* Word wrap a label into lines of about maxChars each. A single
   word longer than the budget is broken across lines, so no line
   can spill out of its box however the label was written. */
export function fcWrapText(label, maxChars) {
  const budget = Number.isFinite(maxChars) ? Math.max(1, Math.floor(maxChars)) : 24;
  const words = String(label || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (let w of words) {
    while (w.length > budget) {
      if (cur) { lines.push(cur); cur = ""; }
      lines.push(w.slice(0, budget));
      w = w.slice(budget);
    }
    if (!w) continue;
    const next = cur ? cur + " " + w : w;
    if (next.length > budget && cur) { lines.push(cur); cur = w; }
    else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

/* Wrap with a hard line budget. Text past the budget is cut at a word
   boundary and the last kept line carries an ellipsis, so a label can
   never spill out of a box of a known height. */
export function fcWrapBounded(label, maxChars, maxLines) {
  const budget = Number.isFinite(maxChars) ? Math.max(1, Math.floor(maxChars)) : 24;
  const lines = fcWrapText(label, budget);
  const lineBudget = Number.isFinite(maxLines) ? Math.max(1, Math.floor(maxLines)) : 1;
  if (lines.length <= lineBudget) return lines;
  const kept = lines.slice(0, lineBudget);
  let last = kept[kept.length - 1];
  if (last.length > budget - 1) last = last.slice(0, Math.max(0, budget - 1)).trim();
  kept[kept.length - 1] = last + "…";
  return kept;
}

/* The Decision kind is gone until the model can hold two labelled
   exits (huge audit Bug 6). Existing decision steps load as process. */
export function fcCoerceStepType(t) {
  return t === "evidence" ? "evidence" : "process";
}

/* Corrupt stored fields coerce to safe values on load: label and
   detail are strings or empty, never an object reaching an input,
   and a source index counts only as a nonnegative integer. */
function fcStringField(v) {
  if (typeof v === "string") return v;
  if ((typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean") return String(v);
  return "";
}
function fcSourceIdxField(v) {
  return Number.isInteger(v) && v >= 0 ? v : undefined;
}
function fcIdField(v, fallback) {
  if (typeof v === "string" && v) return v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return fallback;
}

/* Every citation a step carried, cleaned to whole paper numbers.
   The box grounds to one paper, but the record keeps them all, so
   a second paper that qualifies the step is never dropped in
   silence (Dec 22 lane A, medium 11). */
function fcCitesField(v) {
  if (!Array.isArray(v)) return undefined;
  const out = [];
  for (const n of v) {
    if (Number.isInteger(n) && n >= 1 && !out.includes(n) && out.length < 100) out.push(n);
  }
  return out.length ? out : undefined;
}

/* A paper record counts only when it names something a reader can
   check: a title, a DOI, or a URL. An index landing on a null or
   empty record grounds nothing (medium 12). */
export function fcSourceRecordOk(source) {
  if (!source || typeof source !== "object") return false;
  return ["title", "doi", "url"].some(
    (k) => typeof source[k] === "string" && source[k].trim().length > 0);
}

export function fcStepFromNode(n, fallbackId) {
  const sourceIdx = fcSourceIdxField(n && n.sourceIdx);
  const type = fcCoerceStepType(n && n.type);
  const cites = fcCitesField(n && n.cites);
  return {
    id: fcIdField(n && n.id, fcIdField(fallbackId, "step")),
    label: fcStringField(n && n.label),
    /* Evidence with no paper behind it is a plain step. */
    type: type === "evidence" && sourceIdx === undefined ? "process" : type,
    detail: fcStringField(n && n.detail),
    sourceIdx,
    ...(cites ? { cites } : {}),
  };
}

/* Order chart nodes along their edges from a root, a node with no
   incoming edge. Anything the walk cannot reach falls back to sorting
   by y then x. Start and end nodes are skipped. */
export function fcStepsFromChart(chart, makeId) {
  if (!chart || !Array.isArray(chart.nodes)) return [];
  const all = chart.nodes.filter((n) => n && fcIdField(n.id, ""));
  const edges = Array.isArray(chart.edges) ? chart.edges : [];
  /* Edge targets resolve to the first node carrying an id. Later
     duplicates still load as their own steps below, with deduped
     ids, instead of vanishing into the map. */
  const byId = new Map();
  for (const n of all) {
    const key = String(n.id);
    if (!byId.has(key)) byId.set(key, n);
  }
  const incoming = new Set();
  const outMap = new Map();
  for (const e of edges) {
    if (!e || !byId.has(String(e.from)) || !byId.has(String(e.to))) continue;
    incoming.add(String(e.to));
    if (!outMap.has(String(e.from))) outMap.set(String(e.from), []);
    outMap.get(String(e.from)).push(String(e.to));
  }
  const pos = (v) => (Number.isFinite(v) ? v : 0);
  const byPos = (a, b) => pos(a.y) - pos(b.y) || pos(a.x) - pos(b.x);
  const roots = all.filter((n) => !incoming.has(String(n.id))).sort(byPos);
  const ordered = [];
  const visited = new Set();
  const visit = (startNode) => {
    const queue = [startNode];
    const queued = new Set([startNode]);
    for (let qi = 0; qi < queue.length; qi += 1) {
      const node = queue[qi];
      if (!node || visited.has(node)) continue;
      visited.add(node);
      ordered.push(node);
      for (const outId of outMap.get(String(node.id)) || []) {
        const target = byId.get(outId);
        if (target && !visited.has(target) && !queued.has(target)) {
          queued.add(target);
          queue.push(target);
        }
      }
    }
  };
  for (const root of roots) visit(root);
  const rest = all.filter((n) => !visited.has(n)).sort(byPos);
  for (const n of rest) ordered.push(n);
  const chartSources = fcChartSources(chart);
  const sourceCount = chartSources.length;
  const steps = ordered
    .filter((n) => n.type !== "start" && n.type !== "end")
    .map((n) => fcStepFromNode(n, makeId ? makeId() : undefined));
  const seenIds = new Set();
  for (const step of steps) {
    /* A source index that does not resolve inside the chart own
       sources grounds nothing: the step loads plain and the stale
       index is dropped rather than pointing at the wrong paper. */
    if (step.sourceIdx !== undefined
        && (step.sourceIdx >= sourceCount || !fcSourceRecordOk(chartSources[step.sourceIdx]))) {
      step.sourceIdx = undefined;
      if (step.type === "evidence") step.type = "process";
    }
    if (seenIds.has(step.id)) {
      let k = 2;
      while (seenIds.has(`${step.id}#${k}`)) k += 1;
      step.id = `${step.id}#${k}`;
    }
    seenIds.add(step.id);
  }
  return steps;
}

/* The sources a chart was saved with, and nothing else. A missing or
   malformed sources field means an empty list, never a borrowed one
   (huge audit Bug 2). */
export function fcChartSources(chart) {
  return chart && Array.isArray(chart.sources) ? chart.sources : [];
}

/* A save or an export needs at least one step with words on it. */
export function fcHasLabelledStep(list) {
  return Array.isArray(list) && list.some((s) => s && s.type !== "start" && s.type !== "end" && String(s.label || "").trim().length > 0);
}

/* Move one step as a unit. The step object itself travels, so its
   detail and source index travel with it. */
export function fcMoveStep(steps, id, delta) {
  const arr = Array.isArray(steps) ? [...steps] : [];
  const i = arr.findIndex((s) => s && s.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= arr.length) return arr;
  const [item] = arr.splice(i, 1);
  arr.splice(j, 0, item);
  return arr;
}

/* Older or corrupt charts the step model cannot hold without loss:
   edges that are not a simple chain, edge labels, input and output
   kinds, cycles, self loops, duplicate node ids, and edges that
   point at a node that is not there. These open read only with a
   conversion offer instead of being silently rewritten (huge
   audit Bug 7, morning Dec 16 lane E item 8). */
export function fcChartNeedsConversion(chart) {
  if (!chart || !Array.isArray(chart.nodes)) return false;
  const nodes = chart.nodes.filter((n) => n && fcIdField(n.id, ""));
  if (nodes.some((n) => n.type === "io")) return true;
  const ids = new Set();
  for (const n of nodes) {
    const key = String(n.id);
    if (ids.has(key)) return true;
    ids.add(key);
  }
  if (chart.edges != null && !Array.isArray(chart.edges)) return true;
  const edges = Array.isArray(chart.edges) ? chart.edges : [];
  const outCount = {};
  const inCount = {};
  const adjacency = new Map([...ids].map((id) => [id, []]));
  const indegree = new Map([...ids].map((id) => [id, 0]));
  for (const e of edges) {
    if (!e || !ids.has(String(e.from)) || !ids.has(String(e.to))) return true;
    if (String(e.from) === String(e.to)) return true;
    if (e.label && String(e.label).trim()) return true;
    outCount[e.from] = (outCount[e.from] || 0) + 1;
    inCount[e.to] = (inCount[e.to] || 0) + 1;
    adjacency.get(String(e.from)).push(String(e.to));
    indegree.set(String(e.to), indegree.get(String(e.to)) + 1);
  }
  if (Object.values(outCount).some((c) => c > 1)) return true;
  if (Object.values(inCount).some((c) => c > 1)) return true;
  /* A Start box with an arrow into it, or an End box with an arrow
     out of it, sits in the middle of the chain. The step list drops
     terminals, so saving would draw an arrow across the dropped
     box that nobody drew (Dec 22 lane A, high 2). */
  for (const n of nodes) {
    if (n.type === "start" && (inCount[n.id] || 0) > 0) return true;
    if (n.type === "end" && (outCount[n.id] || 0) > 0) return true;
  }
  /* A cycle is structure the step list cannot hold. Kahn walk:
     nodes left with incoming edges after peeling roots sit on one. */
  const queue = [...ids].filter((id) => indegree.get(id) === 0);
  let peeled = 0;
  for (let qi = 0; qi < queue.length; qi += 1) {
    peeled += 1;
    for (const next of adjacency.get(queue[qi])) {
      indegree.set(next, indegree.get(next) - 1);
      if (indegree.get(next) === 0) queue.push(next);
    }
  }
  if (peeled < ids.size) return true;
  /* Separate chains and stray boxes are structure too. The step
     list joins every box in order, so two components would gain an
     arrow between them on save or export. More than one connected
     component opens read only, like a branch already does. */
  if (ids.size > 1) {
    const undirected = new Map([...ids].map((id) => [id, []]));
    for (const e of edges) {
      undirected.get(String(e.from)).push(String(e.to));
      undirected.get(String(e.to)).push(String(e.from));
    }
    const seen = new Set();
    const stack = [[...ids][0]];
    while (stack.length) {
      const id = stack.pop();
      if (seen.has(id)) continue;
      seen.add(id);
      for (const next of undirected.get(id)) stack.push(next);
    }
    if (seen.size < ids.size) return true;
  }
  return false;
}

/* Split source text into plain sentences, keeping the citation
   indices each sentence carried. Used to show the user the exact
   text an extraction worked from when it found too little. */
export function fcSplitSentences(text, sourceCount) {
  const maxCite = Number.isInteger(sourceCount) && sourceCount > 0 ? sourceCount : undefined;
  /* Abbreviations carry points that end no sentence. Park them
     behind a placeholder while splitting, then restore them, so
     the picker offers whole sentences instead of fragments. List
     markers come off first for the same reason (medium 10). */
  const ABBREV_RE = /\b(e\.g|i\.e|fig|figs|dr|mr|mrs|ms|prof|vs|approx|no|vol|pp|al)\./gi;
  const clean = fcCleanAnswerText(text)
    .replace(/^\s*(?:\d{1,2}[.)]|[-•*])\s+/gm, "")
    .replace(ABBREV_RE, (m) => m.replace(/\./g, "\u0001"))
    .replace(/\n+/g, " ");
  const out = [];
  const parts = clean.split(/(?<=[.!?])\s+/);
  for (const part of parts) {
    const restored = part.replace(/\u0001/g, ".");
    const cites = fcParseCites(restored, maxCite);
    const s = fcStripCites(restored, maxCite).replace(/\s+/g, " ").trim().replace(/[.;:]+$/, "");
    if (s.length >= 8) out.push({ text: s, cites });
  }
  return out;
}

/* Which picker sentences the drafted steps already came from
   (evening Dec 22, lane B, hunter item 6). When extraction
   found exactly one step, the picker opened with nothing marked
   used, so the sentence that step came from was offered again
   and tapping it duplicated the step. A step carries its source
   sentence as its detail, or as its label when the sentence
   needed no shortening, so both are read, folded the way the
   sentence split folds them. One step marks at most one
   sentence, the first unmarked match. */
export function fcUsedSentenceIndexes(sentences, steps) {
  const fold = (v) => String(v || "").replace(/\s+/g, " ").trim().replace(/[.;:]+$/, "").toLowerCase();
  const list = Array.isArray(sentences) ? sentences : [];
  const used = [];
  for (const step of Array.isArray(steps) ? steps : []) {
    if (!step || typeof step !== "object") continue;
    const wanted = [fold(step.detail), fold(step.label)].filter(Boolean);
    if (!wanted.length) continue;
    const idx = list.findIndex((sent, i) => !used.includes(i) && wanted.includes(fold(sent && sent.text)));
    if (idx >= 0) used.push(idx);
  }
  return used.sort((a, b) => a - b);
}

/* A label for a sentence a user picked by hand: compressed when that
   is safe, whole when scope or a qualifier makes it incompressible
   and it fits the label limit, and empty when no honest label fits.
   Empty is the skip signal every caller already honors. */
export function fcLabelFromSentence(text) {
  /* Unsafe sentences yield no label at all, so every caller skips
     the step. There is no raw cut fallback: a cut label is exactly
     how a scope limit at the end of a sentence used to vanish. */
  if (fcCompressionUnsafe(text)) return "";
  if (fcSentenceIncompressible(text)) {
    const whole = fcWholeSentence(text);
    return whole && whole.length <= FC_LABEL_MAX ? cap1(whole) : "";
  }
  return fcCompressStep(text) || "";
}

/* Turn steps into the node and edge chain the canvas and the exports
   share. makeNode(type, x, y, label, extra) supplies the geometry of
   one node; this builder grows each box to fit its wrapped label, and
   node and edge ids derive from step ids and chain position so they
   stay steady while the steps stay the same. */
export function fcBuildChain(steps, direction, makeNode, sources) {
  const list = Array.isArray(steps) ? steps : [];
  /* When the caller passes the active sources, an evidence step
     keeps that kind only while its index resolves to a real paper
     in the list. Without a list, a valid index is taken as given. */
  const sourceCount = Array.isArray(sources) ? sources.length : null;
  const nodes = [];
  const seenNodeIds = new Set();
  let cursor = 40;
  list.forEach((rawStep, i) => {
    const step = rawStep && typeof rawStep === "object" ? rawStep : {};
    const label = fcStringField(step.label);
    const detail = fcStringField(step.detail);
    let sourceIdx = fcSourceIdxField(step.sourceIdx);
    if (sourceCount !== null && sourceIdx !== undefined
        && (sourceIdx >= sourceCount || !fcSourceRecordOk(sources[sourceIdx]))) {
      sourceIdx = undefined;
    }
    let type = fcCoerceStepType(step.type);
    if (type === "evidence" && sourceIdx === undefined) type = "process";
    const lines = fcWrapBounded(label, 24, 99);
    const extra = {};
    if (detail) extra.detail = detail;
    if (sourceIdx !== undefined) extra.sourceIdx = sourceIdx;
    const cites = fcCitesField(step.cites);
    if (cites) extra.cites = cites;
    const across = direction === "across";
    const node = makeNode(type, across ? cursor : 420, across ? 120 : cursor, label, extra);
    node.type = type;
    if (sourceIdx === undefined) delete node.sourceIdx;
    if (!cites) delete node.cites;
    /* Duplicate step ids still build distinct nodes, so the chain
       edge joins two steps instead of pointing at itself. */
    let nodeId = "dsn-" + fcIdField(step.id, `step${i + 1}`);
    if (seenNodeIds.has(nodeId)) {
      let k = 2;
      while (seenNodeIds.has(`${nodeId}#${k}`)) k += 1;
      nodeId = `${nodeId}#${k}`;
    }
    seenNodeIds.add(nodeId);
    node.id = nodeId;
    node.h = Math.max(Number.isFinite(node.h) ? node.h : 0, lines.length * 18 + 36);
    nodes.push(node);
    cursor += across ? (Number.isFinite(node.w) ? node.w : 200) + 100 : node.h + 84;
  });
  const edges = [];
  for (let i = 0; i + 1 < nodes.length; i += 1) {
    edges.push({ id: "dse-" + i, from: nodes[i].id, to: nodes[i + 1].id, label: "" });
  }
  return { nodes, edges };
}

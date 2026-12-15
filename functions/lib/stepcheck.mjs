/* Step checker, first slice (2026-11-24, Tutor Desk redesign wave).
 *
 * Governing spec: ~/workspace/cerebrum-derive-teardown-nov24/
 * step-checker-spec-nov24.md. One step is one checkable move, stored
 * as an object. A check returns one of five honest states: unchecked,
 * supported, broken, disputed, cannot check. Cannot check is a real
 * state and is never folded into supported.
 *
 * This slice checks two kinds, deterministically, with no model call:
 *
 *   1. Algebra lines for linear equations in one variable. Each line
 *      is parsed into an exact rational linear form and checked for
 *      equivalence with the line above. The first broken line is
 *      flagged with the specific reason when one can be identified
 *      (a sign flip, a dropped term, a change applied to one side
 *      only, an arithmetic slip), otherwise with the sample value
 *      that proves the two lines disagree.
 *
 *   2. Claims against a paper. An adapter over the statements
 *      pipeline shapes (functions/lib/statements.js readStatements
 *      output, or the raw stored rows). The stance counts describe
 *      how citing sentences stand toward the paper. They do not
 *      compare the words of the claim with the paper, and the copy
 *      says so plainly instead of claiming a wording check.
 *
 * Every other kind returns cannot check, plainly. No generated
 * string in this module contains a dash character, per the copy
 * law in the pick record; negative numbers are spelled out with
 * the word negative.
 */

export const STEP_STATES = ["unchecked", "supported", "broken", "disputed", "cannot check"];

export const STEP_KINDS = [
  "algebra line",
  "proof inference",
  "unit conversion",
  "statistics choice",
  "chemistry mechanism",
  "biology pathway",
  "code line",
  "logic inference",
  "method move",
  "claim against a paper",
];

const KIND_ALIASES = {
  "algebra": "algebra line",
  "algebra line": "algebra line",
  "claim": "claim against a paper",
  "claim against paper": "claim against a paper",
  "claim against a paper": "claim against a paper",
};

export function normalizeKind(kind) {
  const k = String(kind || "").trim().toLowerCase();
  return KIND_ALIASES[k] || k;
}

export function createStep(input = {}) {
  return {
    id: input.id != null ? String(input.id) : null,
    projectId: input.projectId != null ? String(input.projectId) : null,
    position: Number.isFinite(input.position) ? input.position : null,
    kind: normalizeKind(input.kind),
    statement: String(input.statement || ""),
    justification: String(input.justification || ""),
    source: input.source || null,
    evidence: input.evidence || null,
    state: "unchecked",
    history: [],
  };
}

export function disputeStep(step, note) {
  return {
    ...step,
    state: "disputed",
    history: [
      ...(Array.isArray(step.history) ? step.history : []),
      { action: "dispute", note: String(note || ""), previousState: step.state || "unchecked" },
    ],
  };
}

/* ------------------------------------------------------------------
 * Exact rational arithmetic on BigInt fractions.
 * ------------------------------------------------------------------ */

function bgcd(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) { const t = a % b; a = b; b = t; }
  return a === 0n ? 1n : a;
}

function frac(n, d = 1n) {
  n = BigInt(n); d = BigInt(d);
  if (d === 0n) throw new Error("fraction with zero denominator");
  if (d < 0n) { n = -n; d = -d; }
  const g = bgcd(n, d);
  return { n: n / g, d: d / g };
}

const F0 = frac(0n);
const F1 = frac(1n);

function fadd(a, b) { return frac(a.n * b.d + b.n * a.d, a.d * b.d); }
function fsub(a, b) { return frac(a.n * b.d - b.n * a.d, a.d * b.d); }
function fmul(a, b) { return frac(a.n * b.n, a.d * b.d); }
function fdiv(a, b) { return frac(a.n * b.d, a.d * b.n); }
function fneg(a) { return frac(-a.n, a.d); }
function feq(a, b) { return a.n === b.n && a.d === b.d; }
function fzero(a) { return a.n === 0n; }

/* Spelled out so no dash character ever appears in a shown string.
 * A huge exact value is named by its size instead of printed digit
 * by digit, so one pasted line with tens of thousands of digits
 * cannot turn a witness reason into a wall of digits. Ordinary
 * values print exactly as before. */
export function formatFraction(f) {
  if (f.n === 0n) return "0";
  const mag = f.n < 0n ? -f.n : f.n;
  const top = String(mag);
  const bottom = String(f.d);
  if (top.length > 40 || bottom.length > 40) {
    const sign = f.n < 0n ? "negative " : "";
    const digits = (n) => n + (n === 1 ? " digit" : " digits");
    if (f.d === 1n) return "a " + sign + "number with " + digits(top.length);
    return "a " + sign + "fraction with " + digits(top.length) + " on top and " + digits(bottom.length) + " below";
  }
  const body = f.d === 1n ? top : top + "/" + bottom;
  return f.n < 0n ? "negative " + body : body;
}

function numberToFraction(text) {
  const t = String(text);
  if (t.includes(".")) {
    const [whole, part] = t.split(".");
    const scale = 10n ** BigInt(part.length);
    const w = BigInt(whole || "0");
    return frac(w * scale + BigInt(part || "0"), scale);
  }
  return frac(BigInt(t));
}

/* ------------------------------------------------------------------
 * Linear form parsing. A side of an equation is a times the variable
 * plus b, with exact rational coefficients. Anything outside that
 * shape raises CannotCheck with a plain reason.
 * ------------------------------------------------------------------ */

export class CannotCheck extends Error {}

/* Size caps (hostile inputs wave, 2026-12-14). Pasted working with
 * thousands of nested brackets or leading signs used to overflow
 * the call stack and take the whole app down. Past these caps the
 * line answers cannot check instead. Ordinary algebra sits far
 * inside all three. */
const MAX_STATEMENT_LENGTH = 2000;
const MAX_BRACKET_DEPTH = 100;
const MAX_SIGN_CHAIN = 100;
const TOO_TANGLED = "This step is too tangled for the checker to read yet.";

function tokenize(side) {
  const s = String(side)
    .replace(/−/g, "-")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/\s+/g, "")
    .toLowerCase();
  if (s.includes("^")) throw new CannotCheck("This checker cannot read powers yet.");
  if (/[^0-9a-z.+*\/()\-]/.test(s)) throw new CannotCheck("This step uses symbols the checker cannot read yet.");
  const raw = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(s[i + 1] || ""))) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      const num = s.slice(i, j);
      /* One dot at most. A run like 1.2.3 or 1..9 used to be read
       * as its first part alone and could pass as a number nobody
       * wrote. */
      if (!/^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/.test(num)) {
        throw new CannotCheck("This step has a number the checker cannot read yet.");
      }
      raw.push({ t: "num", v: num });
      i = j;
    } else if (/[a-z]/.test(c)) {
      raw.push({ t: "var", v: c });
      i++;
    } else {
      raw.push({ t: c, v: c });
      i++;
    }
  }
  /* Implicit multiplication: a value token followed by a variable or
   * an opening bracket, or a closing bracket followed by a value. */
  const out = [];
  for (const tok of raw) {
    const prev = out[out.length - 1];
    if (prev && (prev.t === "num" || prev.t === "var" || prev.t === ")") &&
        (tok.t === "var" || tok.t === "(" || (tok.t === "num" && prev.t === ")"))) {
      out.push({ t: "*", v: "*" });
    }
    out.push(tok);
  }
  return out;
}

function parseSide(side, ctx) {
  const toks = tokenize(side);
  let pos = 0;
  const peek = () => toks[pos];
  const next = () => toks[pos++];

  function parseExpr(depth) {
    let left = parseTerm(depth);
    while (peek() && (peek().t === "+" || peek().t === "-")) {
      const op = next().t;
      const right = parseTerm(depth);
      left = op === "+" ? { a: fadd(left.a, right.a), b: fadd(left.b, right.b) }
                        : { a: fsub(left.a, right.a), b: fsub(left.b, right.b) };
    }
    return left;
  }

  function parseTerm(depth) {
    let left = parseFactor(depth, 0);
    while (peek() && (peek().t === "*" || peek().t === "/")) {
      const op = next().t;
      const right = parseFactor(depth, 0);
      if (op === "*") {
        if (!fzero(left.a) && !fzero(right.a)) {
          throw new CannotCheck("This step multiplies two parts that both contain the variable. The checker cannot read that yet.");
        }
        left = fzero(left.a)
          ? { a: fmul(right.a, left.b), b: fmul(right.b, left.b) }
          : { a: fmul(left.a, right.b), b: fmul(left.b, right.b) };
      } else {
        if (!fzero(right.a)) throw new CannotCheck("This step divides by a part that contains the variable. The checker cannot read that yet.");
        if (fzero(right.b)) throw new CannotCheck("This step divides by zero, so it cannot be checked.");
        left = { a: fdiv(left.a, right.b), b: fdiv(left.b, right.b) };
      }
    }
    return left;
  }

  function parseFactor(depth, signs) {
    const tok = next();
    if (!tok) throw new CannotCheck("This step ends in the middle of an expression, so it cannot be checked.");
    if (tok.t === "-" || tok.t === "+") {
      if (signs >= MAX_SIGN_CHAIN) throw new CannotCheck(TOO_TANGLED);
      const f = parseFactor(depth, signs + 1);
      return tok.t === "-" ? { a: fneg(f.a), b: fneg(f.b) } : f;
    }
    if (tok.t === "num") return { a: F0, b: numberToFraction(tok.v) };
    if (tok.t === "var") {
      if (ctx.variable && ctx.variable !== tok.v) {
        throw new CannotCheck("This step uses more than one variable. The checker reads one variable at a time.");
      }
      ctx.variable = tok.v;
      return { a: F1, b: F0 };
    }
    if (tok.t === "(") {
      if (depth >= MAX_BRACKET_DEPTH) throw new CannotCheck(TOO_TANGLED);
      const inner = parseExpr(depth + 1);
      const close = next();
      if (!close || close.t !== ")") throw new CannotCheck("This step has a bracket that never closes, so it cannot be checked.");
      return inner;
    }
    throw new CannotCheck("This step could not be read. The checker reads simple equations in one variable.");
  }

  const form = parseExpr(0);
  if (pos !== toks.length) throw new CannotCheck("This step could not be read. The checker reads simple equations in one variable.");
  return form;
}

/* Parse one equation line into { variable, L, R } linear forms. */
export function parseEquationLine(statement) {
  const text = String(statement || "").trim();
  if (text.length > MAX_STATEMENT_LENGTH) {
    throw new CannotCheck("This step is too long for the checker to read yet.");
  }
  const parts = text.split("=");
  if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
    throw new CannotCheck("This step is not one equation with one equals sign, so it cannot be checked.");
  }
  const ctx = { variable: null };
  const L = parseSide(parts[0], ctx);
  const R = parseSide(parts[1], ctx);
  if (!ctx.variable) throw new CannotCheck("This step has no variable in it, so there is no algebra to check.");
  return { variable: ctx.variable, L, R };
}

function normalized(line) {
  return { A: fsub(line.L.a, line.R.a), B: fsub(line.L.b, line.R.b) };
}

function equationClass(A, B) {
  if (fzero(A) && fzero(B)) return "identity";
  if (fzero(A)) return "contradiction";
  return "normal";
}

function linesEquivalent(p, c) {
  const pn = normalized(p);
  const cn = normalized(c);
  const pc = equationClass(pn.A, pn.B);
  const cc = equationClass(cn.A, cn.B);
  if (pc !== cc) return false;
  if (pc !== "normal") return true;
  return feq(fmul(pn.A, cn.B), fmul(cn.A, pn.B));
}

function evalSide(sideForm, x) { return fadd(fmul(sideForm.a, x), sideForm.b); }

/* Find a sample value where the two lines disagree about holding. */
function findWitness(p, c) {
  const pn = normalized(p);
  const cn = normalized(c);
  const candidates = [];
  if (!fzero(pn.A)) candidates.push(fdiv(fneg(pn.B), pn.A));
  if (!fzero(cn.A)) candidates.push(fdiv(fneg(cn.B), cn.A));
  for (const v of [0n, 1n, 2n, -1n, 3n, -2n, 10n]) candidates.push(frac(v));
  for (const x of candidates) {
    const pHolds = fzero(fadd(fmul(pn.A, x), pn.B));
    const cHolds = fzero(fadd(fmul(cn.A, x), cn.B));
    if (pHolds !== cHolds) {
      return {
        x,
        prevHolds: pHolds,
        currHolds: cHolds,
        prevLeft: evalSide(p.L, x),
        prevRight: evalSide(p.R, x),
        currLeft: evalSide(c.L, x),
        currRight: evalSide(c.R, x),
      };
    }
  }
  return null;
}

function cloneLine(line) {
  return { variable: line.variable, L: { ...line.L }, R: { ...line.R } };
}

function sideEqual(s1, s2) { return feq(s1.a, s2.a) && feq(s1.b, s2.b); }

function termPhrase(line, side, term, value) {
  if (term === "a") {
    const coef = feq(value, F1) ? "" : formatFraction(value);
    return "the term " + coef + line.variable;
  }
  return "the constant " + formatFraction(value);
}

/* Try to name the single slip that turns the line above into this
 * line. Returns { kind, term } or null when no single slip fits. */
function identifyError(prev, curr) {
  const sides = ["L", "R"];
  const terms = ["a", "b"];

  for (const side of sides) {
    const other = side === "L" ? "R" : "L";
    for (const term of terms) {
      const value = prev[side][term];
      if (fzero(value)) continue;
      const cand = cloneLine(prev);
      cand[other][term] = fadd(cand[other][term], value);
      cand[side][term] = F0;
      if (linesEquivalent(cand, curr)) {
        return { kind: "sign flip", term: termPhrase(prev, side, term, value), moved: true };
      }
    }
  }

  for (const side of sides) {
    for (const term of terms) {
      const value = prev[side][term];
      if (fzero(value)) continue;
      const cand = cloneLine(prev);
      cand[side][term] = fneg(value);
      if (linesEquivalent(cand, curr)) {
        return { kind: "sign flip", term: termPhrase(prev, side, term, value), moved: false };
      }
    }
  }

  for (const side of sides) {
    for (const term of terms) {
      const value = prev[side][term];
      if (fzero(value)) continue;
      const cand = cloneLine(prev);
      cand[side][term] = F0;
      if (linesEquivalent(cand, curr)) {
        return { kind: "term dropped", term: termPhrase(prev, side, term, value) };
      }
    }
  }

  /* One side only, in the two shapes that are really an operation
   * applied to one side: a brand new term appears on one side while
   * the other side is untouched, or one whole side is scaled while
   * the other side is untouched. A changed value on an existing
   * term is an arithmetic slip instead, and falls through. */
  let diffs = 0;
  let diffSpot = null;
  for (const side of sides) for (const term of terms) {
    if (!feq(curr[side][term], prev[side][term])) { diffs++; diffSpot = { side, term }; }
  }
  if (diffs === 1 && diffSpot && fzero(prev[diffSpot.side][diffSpot.term])) {
    return { kind: "one side only", side: diffSpot.side === "L" ? "left" : "right" };
  }
  for (const side of sides) {
    const other = side === "L" ? "R" : "L";
    if (!sideEqual(curr[other], prev[other])) continue;
    const p = prev[side];
    const c = curr[side];
    let k = null;
    if (!fzero(p.a)) k = fdiv(c.a, p.a);
    else if (!fzero(p.b)) k = fdiv(c.b, p.b);
    if (k && !feq(k, F1) && feq(c.a, fmul(k, p.a)) && feq(c.b, fmul(k, p.b))) {
      return { kind: "one side only", side: side === "L" ? "left" : "right" };
    }
  }

  if (diffs === 1) return { kind: "arithmetic slip" };

  const solvedSide = (s, o) => feq(s.a, F1) && fzero(s.b) && fzero(o.a);
  if (solvedSide(curr.L, curr.R) || solvedSide(curr.R, curr.L)) {
    return { kind: "arithmetic slip" };
  }

  return null;
}

function witnessText(w, variable) {
  if (!w) return "The two steps do not give the same answer.";
  const at = "At " + (variable || "x") + " equals " + formatFraction(w.x) + ", ";
  if (w.prevHolds) {
    return at + "the step above holds with both sides equal to " + formatFraction(w.prevLeft) +
      ", while this step gives " + formatFraction(w.currLeft) + " on the left and " +
      formatFraction(w.currRight) + " on the right.";
  }
  return at + "this step holds with both sides equal to " + formatFraction(w.currLeft) +
    ", while the step above gives " + formatFraction(w.prevLeft) + " on the left and " +
    formatFraction(w.prevRight) + " on the right.";
}

/* ------------------------------------------------------------------
 * Tutor card. Order is fixed by the spec: guiding question first,
 * why second, next move third, dispute always available.
 * ------------------------------------------------------------------ */

export function buildTutorCard(step, result) {
  if (!result || result.state !== "broken") return null;
  let question;
  let why;
  let nextMove;

  if (result.domain === "claim") {
    const sentence = result.citingContext && result.citingContext.sentence
      ? String(result.citingContext.sentence).slice(0, 240)
      : "";
    question = "What do the papers that cite this paper actually say?";
    why = "Papers that cite this one go against this paper. That count does not compare the words of your claim with the paper." +
      (sentence ? " One of them reads: " + sentence : "");
    nextMove = "Read the citing sentences below. Then decide whether this paper still backs the claim as you wrote it, or choose a paper the citing papers back up.";
  } else if (result.errorKind === "sign flip" && result.errorTerm) {
    question = "What sign should " + result.errorTerm + " carry in this step?";
    why = witnessText(result.witnessRaw, result.witnessVariable) + " The mistake is the sign on " + result.errorTerm + ".";
    nextMove = result.errorMoved
      ? "Rewrite this step from the step above. As " + result.errorTerm + " moves across the equals sign, its sign flips. Then carry on."
      : "Rewrite this step from the step above with the sign of " + result.errorTerm + " flipped back. Then carry on.";
  } else if (result.errorKind === "term dropped" && result.errorTerm) {
    question = "Where did " + result.errorTerm + " from the step above go in this step?";
    why = witnessText(result.witnessRaw, result.witnessVariable) + " That term is missing here, so the two steps no longer say the same thing.";
    nextMove = "Put " + result.errorTerm + " back into this step, then read the step against the one above again.";
  } else if (result.errorKind === "one side only") {
    question = "If one side of an equation changes, what must happen to the other side to keep the equation balanced?";
    why = witnessText(result.witnessRaw, result.witnessVariable) + " Only the " + (result.errorSide || "one") + " side changed from the step above.";
    nextMove = "Do the same change to the other side of this step, or undo the change. Then check again.";
  } else if (result.errorKind === "arithmetic slip") {
    question = "Can you redo the arithmetic in this step from the step above, one move at a time?";
    why = witnessText(result.witnessRaw, result.witnessVariable);
    nextMove = "Work this step out again, slowly, from the step above, and fix the number that changed.";
  } else {
    question = "Does this step still give exactly the same answer as the step above?";
    why = witnessText(result.witnessRaw, result.witnessVariable);
    nextMove = "Go back to the step above and change one thing at a time until this step follows from it.";
  }

  return {
    question,
    why,
    nextMove,
    dispute: { available: true, label: "This step is right, dispute this check" },
  };
}

/* ------------------------------------------------------------------
 * Result plumbing. A supported verdict requires a recorded
 * justification, per the spec: optional on entry, required before
 * a check can pass a step as supported.
 * ------------------------------------------------------------------ */

function finalize(step, result) {
  if (result.state === "supported" && !String(step.justification || "").trim()) {
    return {
      ...result,
      state: "cannot check",
      rule: result.rule,
      reason: "This step has no reason written under it yet. Write the rule or reason for the move, then check again.",
    };
  }
  if (result.state === "broken" && !result.tutorCard) {
    result = { ...result, tutorCard: buildTutorCard(step, result) };
  }
  return result;
}

function cannotCheck(reason, method) {
  return { state: "cannot check", method: method || "none", rule: null, reason };
}

/* ------------------------------------------------------------------
 * Algebra check: this line against the line above.
 * ------------------------------------------------------------------ */

function checkAlgebraStep(step, previousStep) {
  if (!previousStep || !String(previousStep.statement || "").trim()) {
    return cannotCheck("There is no step above this one to check it against.", "deterministic rule");
  }
  let prev;
  let curr;
  try {
    prev = parseEquationLine(previousStep.statement);
  } catch (e) {
    if (e instanceof CannotCheck || e instanceof RangeError) {
      return cannotCheck("The step above could not be read as an equation, so this step cannot be checked against it.", "deterministic rule");
    }
    throw e;
  }
  try {
    curr = parseEquationLine(step.statement);
  } catch (e) {
    if (e instanceof CannotCheck) return cannotCheck(e.message, "deterministic rule");
    if (e instanceof RangeError) return cannotCheck(TOO_TANGLED, "deterministic rule");
    throw e;
  }
  if (prev.variable !== curr.variable) {
    return cannotCheck("This step uses a different variable from the step above, so the two cannot be checked against each other.", "deterministic rule");
  }

  if (linesEquivalent(prev, curr)) {
    return finalize(step, {
      state: "supported",
      domain: "algebra",
      method: "deterministic rule",
      rule: "equivalent linear equations keep the same solution",
      reason: "This step is the step above rearranged, so it gives the same answer.",
    });
  }

  const witness = findWitness(prev, curr);
  const err = identifyError(prev, curr);
  const result = {
    state: "broken",
    domain: "algebra",
    method: "deterministic rule",
    rule: "equivalent linear equations keep the same solution",
    reason: witnessText(witness, curr.variable),
    witness: witness
      ? {
          x: formatFraction(witness.x),
          prevHolds: witness.prevHolds,
          currHolds: witness.currHolds,
        }
      : null,
    witnessRaw: witness,
    witnessVariable: curr.variable,
    errorKind: err ? err.kind : "not equivalent",
    errorTerm: err ? err.term || null : null,
    errorMoved: err ? Boolean(err.moved) : false,
    errorSide: err ? err.side || null : null,
  };
  result.tutorCard = buildTutorCard(step, result);
  /* The raw witness carries BigInt fractions for the card builder.
   * The card is built, so drop the raw form: what leaves this module
   * in a result must stay safe to serialize as JSON. */
  delete result.witnessRaw;
  delete result.witnessVariable;
  return finalize(step, result);
}

/* ------------------------------------------------------------------
 * Claim against a paper: adapter over the statements pipeline.
 * Accepts the readStatements entry for one DOI
 * ({ status, counts, items: [{ sentence, stance, intents,
 *    influential, citing: { title, year, doi } }] }),
 * the raw stored rows ({ context, stance, citing_title, ... }),
 * a bare array of either, or a counts only object.
 * ------------------------------------------------------------------ */

function normalizeEvidence(evidence) {
  const items = [];
  let counts = null;
  let status = null;

  const pushItem = (raw) => {
    if (!raw) return;
    const sentence = String(raw.sentence || raw.context || "").trim();
    const stance = String(raw.stance || "").trim().toLowerCase();
    if (!sentence || !["supporting", "contradicting", "mentioning"].includes(stance)) return;
    const citing = raw.citing
      ? { title: raw.citing.title || null, year: raw.citing.year || null, doi: raw.citing.doi || null }
      : { title: raw.citing_title || null, year: raw.citing_year || null, doi: raw.citing_doi || null };
    items.push({ sentence, stance, citing });
  };

  if (Array.isArray(evidence)) {
    evidence.forEach(pushItem);
  } else if (evidence && typeof evidence === "object") {
    status = evidence.status || null;
    if (Array.isArray(evidence.items)) evidence.items.forEach(pushItem);
    if (Array.isArray(evidence.rows)) evidence.rows.forEach(pushItem);
    if (evidence.counts && typeof evidence.counts === "object") {
      counts = {
        supporting: Number(evidence.counts.supporting) || 0,
        contradicting: Number(evidence.counts.contradicting) || 0,
        mentioning: Number(evidence.counts.mentioning) || 0,
      };
    }
  }

  if (!counts) {
    counts = { supporting: 0, contradicting: 0, mentioning: 0 };
    for (const item of items) counts[item.stance]++;
  }
  return { items, counts, status };
}

/* The same DOI shape rule the statements store uses, mirrored here
 * because this module also runs in the page. A DOI that does not
 * normalize can never collect evidence, so it is named plainly
 * instead of being reported as still collecting. */
function normalizeClaimDoi(raw) {
  const d = String(raw || "")
    .trim()
    .replace(/^doi:\s*/i, "")
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/\/+$/, "")
    .trim()
    .replace(/[.,;:!?)\]]+$/, "");
  return /^10\.\d{4,9}\//.test(d) ? d.toLowerCase() : null;
}

/* Said on every count based verdict. The counts prove how citing
 * sentences stand toward the paper. Nothing here has read the
 * claim against the paper, so the copy must not say it has. */
const CLAIM_WORDING_NOTE =
  "That count is about this paper. The checker has not compared the words of your claim with the paper.";

export function checkClaimStep(step, evidence) {
  const ev = normalizeEvidence(evidence != null ? evidence : step.evidence);
  const { items, counts } = ev;
  const firstOf = (stance) => items.find((i) => i.stance === stance) || null;
  const base = { domain: "claim", method: "statements pipeline", counts };

  /* No claim written, no verdict, whatever the counts say. The
   * counts alone used to pass an emptied claim as supported. */
  if (!String(step.statement || "").trim()) {
    return finalize(step, {
      ...base,
      ...cannotCheck("Write the claim first, then the checker can check it against the paper.", "statements pipeline"),
      counts,
    });
  }

  if (step.source && typeof step.source === "object" && "doi" in step.source &&
      !normalizeClaimDoi(step.source.doi)) {
    return finalize(step, {
      ...base,
      ...cannotCheck("That DOI does not look complete. Check it and try again.", "statements pipeline"),
      counts,
    });
  }

  if (counts.supporting === 0 && counts.contradicting === 0 && counts.mentioning === 0) {
    return finalize(step, {
      ...base,
      ...cannotCheck("No paper that cites this one has been read yet, so there is nothing to check this paper against.", "statements pipeline"),
      counts,
    });
  }

  if (counts.supporting > 0 && counts.contradicting === 0) {
    return finalize(step, {
      ...base,
      state: "supported",
      rule: "supporting citing sentences with none contradicting",
      reason: "The sentences found in papers that cite this one support this paper, and none go against it. " + CLAIM_WORDING_NOTE,
      citingContext: firstOf("supporting"),
    });
  }

  if (counts.contradicting > 0 && counts.supporting === 0) {
    const result = {
      ...base,
      state: "broken",
      rule: "contradicting citing sentences with none supporting",
      reason: "The sentences found in papers that cite this one go against this paper, and none support it. " + CLAIM_WORDING_NOTE,
      citingContext: firstOf("contradicting"),
    };
    result.tutorCard = buildTutorCard(step, result);
    return finalize(step, result);
  }

  if (counts.supporting > 0 && counts.contradicting > 0) {
    return finalize(step, {
      ...base,
      ...cannotCheck(
        "Papers that cite this one point both ways on this paper: " + counts.supporting +
        (counts.supporting === 1 ? " sentence supports it and " : " sentences support it and ") +
        counts.contradicting + (counts.contradicting === 1 ? " goes against it. " : " go against it. ") +
        "The checker will not call it either way. " + CLAIM_WORDING_NOTE,
        "statements pipeline"
      ),
      counts,
      citingContext: { supporting: firstOf("supporting"), contradicting: firstOf("contradicting") },
    });
  }

  return finalize(step, {
    ...base,
    ...cannotCheck(
      "Papers cite this one, but none of their sentences support this paper or go against it, so this count cannot settle your claim. " + CLAIM_WORDING_NOTE,
      "statements pipeline"
    ),
    counts,
    citingContext: firstOf("mentioning"),
  });
}

/* ------------------------------------------------------------------
 * Entry points.
 * ------------------------------------------------------------------ */

/* The evidence a claim step is checked against. Callers hand it in
 * one of two shapes: the statements entry for the step's own paper
 * ({ status, counts, items }), or a map of entries keyed by DOI
 * ({ [doi]: entry }), which is the shape the stepcheck endpoint
 * builds from the store when a request carries claims against more
 * than one paper. The map shape resolves to the step's own paper
 * here. Without the resolution the whole map was read as one entry,
 * its counts came out zero, and every claim through the endpoint
 * returned cannot check with no citing sentences held, even when
 * the store held settled evidence for the paper (proven
 * 2026-11-29 against the endpoint's exact call shape). */
function claimEvidenceFor(step, context) {
  let ev = context.statements != null ? context.statements : context.evidence;
  if (
    ev && typeof ev === "object" && !Array.isArray(ev) &&
    !Array.isArray(ev.items) && !Array.isArray(ev.rows) && !ev.counts &&
    step.source && step.source.doi
  ) {
    const doi = String(step.source.doi).trim();
    const byDoi = ev[doi] || ev[doi.toLowerCase()] || null;
    if (byDoi) ev = byDoi;
  }
  return ev;
}

export function checkStep(step, context = {}) {
  const s = { ...createStep(step), state: step && step.state, history: (step && step.history) || [] };
  const kind = normalizeKind(s.kind);
  if (kind === "algebra line") {
    const previousStep = context.previousStep ||
      (context.previousStatement ? { statement: context.previousStatement } : null);
    return checkAlgebraStep(s, previousStep);
  }
  if (kind === "claim against a paper") {
    return checkClaimStep(s, claimEvidenceFor(s, context));
  }
  return cannotCheck(
    "This checker cannot check a step of kind " + (kind || "unknown") + " yet. So far it checks algebra steps and claims against a paper.",
    "none"
  );
}

export function applyResult(step, result) {
  return {
    ...step,
    state: result.state,
    lastCheck: result,
    history: [
      ...(Array.isArray(step.history) ? step.history : []),
      { action: "check", state: result.state, rule: result.rule || null },
    ],
  };
}

export function checkSequence(steps, context = {}) {
  const list = Array.isArray(steps) ? steps : [];
  const outSteps = [];
  const results = [];
  let firstBrokenPosition = null;
  let previousWritten = null;

  list.forEach((raw, idx) => {
    const step = createStep({ ...raw, position: raw.position != null ? raw.position : idx + 1 });
    let result;
    /* Unwritten lines stay silent (checker words wave, 2026-11-29).
     * An algebra line with nothing written in it is not judged at
     * all: it comes back unchecked with no reason, and it does not
     * become the line above for the next step. Before this, a blank
     * working opened with Cannot check notes scolding its empty
     * lines, and a written step after an empty one was checked
     * against the empty line and failed for having nothing above
     * it. The reading of a written line is unchanged: the first
     * written line is the starting line, and every written line
     * after it is checked against the last written line above it. */
    if (normalizeKind(step.kind) === "algebra line" && !String(step.statement || "").trim()) {
      result = { state: "unchecked", method: "none", rule: null, reason: "" };
      results.push(result);
      outSteps.push(applyResult(step, result));
      return;
    }
    if (normalizeKind(step.kind) === "algebra line" && previousWritten === null) {
      try {
        parseEquationLine(step.statement);
        result = finalize(step, {
          state: "supported",
          domain: "algebra",
          method: "deterministic rule",
          rule: "starting line taken as given",
          reason: "This is the first step, so it is taken as given. Every step after it is checked against the step above it.",
        });
      } catch (e) {
        if (e instanceof CannotCheck) result = cannotCheck(e.message, "deterministic rule");
        else if (e instanceof RangeError) result = cannotCheck(TOO_TANGLED, "deterministic rule");
        else throw e;
      }
    } else if (normalizeKind(step.kind) === "algebra line") {
      result = checkAlgebraStep(step, previousWritten);
    } else {
      result = checkStep(step, context);
    }
    results.push(result);
    outSteps.push(applyResult(step, result));
    if (result.state === "broken" && firstBrokenPosition === null) {
      firstBrokenPosition = step.position;
    }
    if (normalizeKind(step.kind) === "algebra line") previousWritten = step;
  });

  return { steps: outSteps, results, firstBrokenPosition };
}

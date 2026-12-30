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
  const k = typeof kind === "string" ? kind.trim().toLowerCase() : "";
  /* Own keys only. A plain lookup let prototype names through:
   * normalizeKind of constructor returned the Object function,
   * and that function text was then printed in checker copy
   * (morning wave Dec 16, lane C). */
  return Object.hasOwn(KIND_ALIASES, k) ? KIND_ALIASES[k] : k;
}

/* Only written words count as words. An object justification used
 * to coerce to the text [object Object] and pass the gate that
 * requires a recorded reason (morning wave Dec 16, lane C). */
function textOf(value) {
  return typeof value === "string" ? value : "";
}

function plainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function createStep(input = {}) {
  const step = plainObject(input);
  return {
    id: step.id != null && (typeof step.id === "string" || typeof step.id === "number")
      ? String(step.id) : null,
    projectId: step.projectId != null &&
      (typeof step.projectId === "string" || typeof step.projectId === "number")
      ? String(step.projectId) : null,
    position: Number.isFinite(step.position) ? step.position : null,
    kind: normalizeKind(step.kind),
    statement: textOf(step.statement),
    justification: textOf(step.justification),
    source: step.source || null,
    evidence: step.evidence || null,
    state: "unchecked",
    history: [],
  };
}

export function disputeStep(step, note) {
  const s = plainObject(step);
  return {
    ...s,
    state: "disputed",
    history: [
      ...(Array.isArray(s.history) ? s.history : []),
      { action: "dispute", note: textOf(note), previousState: s.state || "unchecked" },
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
  const eAt = t.indexOf("e");
  const base = eAt >= 0 ? t.slice(0, eAt) : t;
  const exponent = eAt >= 0 ? Number(t.slice(eAt + 1)) : 0;
  let value;
  if (base.includes(".")) {
    const [whole, part] = base.split(".");
    const scale = 10n ** BigInt(part.length);
    const w = BigInt(whole || "0");
    value = frac(w * scale + BigInt(part || "0"), scale);
  } else {
    value = frac(BigInt(base));
  }
  if (exponent > 0) return frac(value.n * (10n ** BigInt(exponent)), value.d);
  if (exponent < 0) return frac(value.n, value.d * (10n ** BigInt(-exponent)));
  return value;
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
  /* A space inside a number is not decoration. Stripping every
   * space first read 2 3 as 23, a number nobody wrote, and a
   * false step passed on it (evening wave Dec 15, item 10). A
   * digit, space, digit run reads cannot check instead, and so
   * does a space splitting a decimal point from its digits. Spaces
   * around operators and before a variable stay ordinary. */
  if (/[0-9]\s+[0-9]|[0-9]\s+\.[0-9]|[0-9]\.\s+[0-9]|(^|[^0-9])\.\s+[0-9]/.test(String(side))) {
    throw new CannotCheck("This step has a space inside a number, so the checker cannot tell which number was meant.");
  }
  /* Pasted notation reads as the operator it plainly is. A middle
   * dot is multiplication, and an en dash or em dash pasted where
   * a minus belongs is a minus (evening wave Dec 19, item M5). */
  const s = String(side)
    .replace(/[−–—]/g, "-")
    .replace(/[×·⋅]/g, "*")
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
      /* Scientific notation is one number. The letter e joins the
       * number only when digits follow it, with an optional sign,
       * so the letter e still works as the variable on its own.
       * The power of ten is capped, so a pasted exponent with
       * thousands of digits cannot make the checker build a
       * number with millions of digits. */
      if (s[j] === "e" && (/[0-9]/.test(s[j + 1] || "") ||
          ((s[j + 1] === "+" || s[j + 1] === "-") && /[0-9]/.test(s[j + 2] || "")))) {
        let k = j + 1;
        if (s[k] === "+" || s[k] === "-") k++;
        const expStart = k;
        while (k < s.length && /[0-9]/.test(s[k])) k++;
        const exponent = Number(s.slice(j + 1, k));
        if (k - expStart > 3 || Math.abs(exponent) > 999) {
          throw new CannotCheck("This step uses a power of ten that is too large for the checker to read yet.");
        }
        j = k;
      }
      const num = s.slice(i, j);
      /* One dot at most. A run like 1.2.3 or 1..9 used to be read
       * as its first part alone and could pass as a number nobody
       * wrote. */
      if (!/^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?[0-9]+)?$/.test(num)) {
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

/* Units the checker can read after a number (evening wave Dec 19,
 * item M5). The unit is set aside and remembered for the line, so
 * two lines in the same unit check against each other and two
 * lines in different units read cannot check instead of passing
 * as the same answer. A unit word outside this list is named as
 * the limit instead of being read as extra variables. */
const UNIT_CANONICAL = {
  millimetres: "mm", millimeters: "mm", millimetre: "mm", millimeter: "mm", mm: "mm",
  centimetres: "cm", centimeters: "cm", centimetre: "cm", centimeter: "cm", cm: "cm",
  kilometres: "km", kilometers: "km", kilometre: "km", kilometer: "km", km: "km",
  metres: "metres", meters: "metres", metre: "metres", meter: "metres",
  kilograms: "kg", kilogram: "kg", kg: "kg",
  milligrams: "mg", milligram: "mg", mg: "mg",
  grams: "grams", gram: "grams",
  millilitres: "ml", milliliters: "ml", millilitre: "ml", milliliter: "ml", ml: "ml",
  litres: "litres", liters: "litres", litre: "litres", liter: "litres",
  seconds: "seconds", second: "seconds", secs: "seconds", sec: "seconds",
  minutes: "minutes", minute: "minutes", mins: "minutes", min: "minutes",
  hours: "hours", hour: "hours", hrs: "hours", hr: "hours",
  newtons: "newtons", newton: "newtons",
  joules: "joules", joule: "joules",
  watts: "watts", watt: "watts",
  volts: "volts", volt: "volts",
  amps: "amps", amp: "amps",
  inches: "inches", inch: "inches", in: "inches",
  feet: "feet", foot: "feet", ft: "feet",
  yards: "yards", yard: "yards", yd: "yards",
  miles: "miles", mile: "miles", mi: "miles",
  pounds: "pounds", pound: "pounds", lbs: "pounds", lb: "pounds",
  ounces: "ounces", ounce: "ounces", oz: "ounces",
  degrees: "degrees", degree: "degrees",
};
const UNIT_WORD_PATTERN = Object.keys(UNIT_CANONICAL)
  .sort((a, b) => b.length - a.length).join("|");
const NUMBER_BEFORE_UNIT =
  "(?:[0-9]+(?:\\.[0-9]*)?(?:[eE][+-]?[0-9]+)?|\\.[0-9]+(?:[eE][+-]?[0-9]+)?|\\))";
const SINGLE_LETTER_UNITS = {
  m: "metres", g: "grams", l: "litres", s: "seconds", h: "hours",
  n: "newtons", j: "joules", w: "watts", v: "volts", a: "amps",
};

function extractUnits(sideText, otherSideText, units) {
  let text = String(sideText);
  const noteUnit = (name, power) => {
    units.add(name + (power ? " power " + power : ""));
  };
  /* Percent is a value, not a unit that can be set aside.
   * Fifty percent is one half, so the mark converts to the
   * division it means, in symbol and word form alike. Reading
   * it as a dropped unit passed fifty for fifty percent and
   * broke the line that wrote one half (functionality wave
   * Dec 30, lane B). A closing bracket before the mark keeps
   * its bracket and takes the division after it. */
  const percentValue = (number) =>
    number === ")" ? ")/100" : "(" + number + "/100)";
  text = text.replace(
    new RegExp("(" + NUMBER_BEFORE_UNIT + ")\\s*%", "g"),
    (whole, number) => percentValue(number));
  text = text.replace(
    new RegExp("(" + NUMBER_BEFORE_UNIT + ")\\s*percent\\b", "gi"),
    (whole, number) => percentValue(number));
  text = text.replace(
    new RegExp("(" + NUMBER_BEFORE_UNIT + ")\\s*°", "g"),
    (whole, number) => {
      noteUnit("degrees", "");
      return number;
    });
  text = text.replace(
    new RegExp("(" + NUMBER_BEFORE_UNIT + ")\\s*(" + UNIT_WORD_PATTERN + ")\\b" +
      "(?:\\s*\\^\\s*([23])|\\s*([²³]))?", "gi"),
    (whole, number, word, caretPower, raisedPower) => {
      const power = caretPower || (raisedPower === "²" ? "2" : raisedPower === "³" ? "3" : "");
      noteUnit(UNIT_CANONICAL[word.toLowerCase()], power);
      return number;
    });
  /* A one letter unit is read only at the end of a side, with a
   * space before it, and only when that letter is not already at
   * work as a letter elsewhere in the equation. That keeps a
   * variable named m or v from being swallowed as a unit. */
  const single = new RegExp("^([\\s\\S]*?" + NUMBER_BEFORE_UNIT + ")\\s+([a-zA-Z])\\s*$")
    .exec(text);
  if (single && Object.hasOwn(SINGLE_LETTER_UNITS, single[2].toLowerCase())) {
    const letter = single[2].toLowerCase();
    const elsewhere = (single[1] + " " + String(otherSideText)).toLowerCase();
    if (!new RegExp("(^|[^a-z])" + letter + "([^a-z]|$)").test(elsewhere)) {
      noteUnit(SINGLE_LETTER_UNITS[letter], "");
      text = single[1];
    }
  }
  if (new RegExp(NUMBER_BEFORE_UNIT + "\\s+[A-Za-z]{2,}\\b").test(text)) {
    throw new CannotCheck(
      "This checker cannot read a unit or word after the number yet. " +
      "Write the number on its own, without the word after it, and the step can be checked.");
  }
  return text;
}

/* Parse one equation line into { variable, L, R, unit } forms. */
export function parseEquationLine(statement) {
  const rawText = String(statement || "").trim();
  if (rawText.length > MAX_STATEMENT_LENGTH) {
    throw new CannotCheck("This step is too long for the checker to read yet.");
  }
  /* A pasted step number is a label, not part of the equation.
   * One label comes off. A decimal coefficient keeps its dot,
   * because the label forms with a dot or colon need a space
   * after the mark. */
  const text = rawText.replace(
    /^(?:step\s+\d{1,3}\s*[.):]\s*|\(\d{1,3}\)\s*|\d{1,3}\)\s*|\d{1,3}[.:]\s+)/i, "")
    .replace(/[−–—]/g, "-");
  const parts = text.split("=");
  if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
    if (parts.length === 1 && /(^|\s)[A-Za-z]{2,}(\s|$|[?.!])/.test(text)) {
      throw new CannotCheck(
        "This line reads like a problem statement, not an equation. " +
        "The checker reads simple equations in one variable, so start the checking with the first equation.");
    }
    throw new CannotCheck("This step is not one equation with one equals sign, so it cannot be checked.");
  }
  const units = new Set();
  const leftText = extractUnits(parts[0], parts[1], units);
  const rightText = extractUnits(parts[1], parts[0], units);
  if (units.size > 1) {
    throw new CannotCheck(
      "This step uses more than one unit, so the checker cannot read it yet. Write each step in one unit.");
  }
  const ctx = { variable: null };
  const L = parseSide(leftText, ctx);
  const R = parseSide(rightText, ctx);
  if (!ctx.variable) throw new CannotCheck("This step has no variable in it, so there is no algebra to check.");
  return { variable: ctx.variable, L, R, unit: units.size ? [...units][0] : null };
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
    /* A huge coefficient is named in words, and the words need
     * their space before the variable: a number with 41 digits x,
     * never digitsx (morning wave Dec 16, lane C). */
    const joiner = coef.includes(" ") ? " " : "";
    return "the term " + coef + joiner + line.variable;
  }
  return "the constant " + formatFraction(value);
}

function linesSameSides(p, c) {
  return sideEqual(p.L, c.L) && sideEqual(p.R, c.R);
}

/* Try to name the single slip that turns the line above into this
 * line. Returns { kind, term } or null when no single slip fits. */
function identifyError(prev, curr) {
  const sides = ["L", "R"];
  const terms = ["a", "b"];

  /* Exact shape first. Equivalence alone cannot tell a term that
   * crossed the equals sign keeping its sign from a term whose
   * sign flipped in place: both candidate lines give the same
   * answer, so the moved reading used to win every time and an
   * in place flip was worded as a crossing (morning wave Dec 16,
   * lane C). When the candidate sides match this line side for
   * side, the shape itself says which slip happened. */
  const candidates = [];
  for (const side of sides) {
    const other = side === "L" ? "R" : "L";
    for (const term of terms) {
      const value = prev[side][term];
      if (fzero(value)) continue;
      const moved = cloneLine(prev);
      moved[other][term] = fadd(moved[other][term], value);
      moved[side][term] = F0;
      candidates.push({ cand: moved, kind: "sign flip", term: termPhrase(prev, side, term, value), moved: true });
      const inplace = cloneLine(prev);
      inplace[side][term] = fneg(value);
      candidates.push({ cand: inplace, kind: "sign flip", term: termPhrase(prev, side, term, value), moved: false });
      const dropped = cloneLine(prev);
      dropped[side][term] = F0;
      candidates.push({ cand: dropped, kind: "term dropped", term: termPhrase(prev, side, term, value) });
    }
  }
  for (const c of candidates) {
    if (linesSameSides(c.cand, curr)) {
      return { kind: c.kind, term: c.term, moved: Boolean(c.moved) };
    }
  }
  /* No exact shape: the slip arrived with a rearrangement, and
   * equivalence is all that can be read. A sign flip found this
   * way is named without claiming the term crossed, because the
   * crossing reading and the in place reading are equivalent. */
  for (const c of candidates) {
    if (linesEquivalent(c.cand, curr)) {
      return { kind: c.kind, term: c.term, moved: false };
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
    /* Only a side carrying the variable can be scaled as an
     * operation. A pure constant side whose value changed is
     * the changed value on an existing term the note above
     * calls an arithmetic slip, and it falls through to that
     * name below. The scaling branch used to claim it first,
     * so a copied number read as one side only and the tutor
     * card told the reader to balance it (functionality wave
     * Dec 30, lane B). */
    if (fzero(p.a)) continue;
    let k = fdiv(c.a, p.a);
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
    const sentence = result.citingContext && typeof result.citingContext.sentence === "string"
      ? result.citingContext.sentence.slice(0, 240)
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
  if (result.state === "supported" && !textOf(step && step.justification).trim()) {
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
  if (!previousStep || !textOf(previousStep.statement).trim()) {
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
  if (prev.unit && curr.unit && prev.unit !== curr.unit) {
    return cannotCheck(
      "The step above and this step use different units, so the checker cannot check one against the other yet. " +
      "Write both steps in the same unit.", "deterministic rule");
  }
  /* A line above that can never hold, or always holds, pins down
   * no answer. A rearrangement of it is not support (evening
   * wave Dec 19, item M1). */
  const prevClass = equationClass(normalized(prev).A, normalized(prev).B);
  if (prevClass === "contradiction") {
    return cannotCheck(
      "The step above can never hold, so this step cannot be checked against it. Check the step above first.",
      "deterministic rule");
  }
  if (prevClass === "identity") {
    return cannotCheck(
      "The step above is true for every value of " + prev.variable +
      ", so it does not pin down an answer and this step cannot be checked against it.",
      "deterministic rule");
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
  let countsValid = true;
  let status = null;

  const pushItem = (raw) => {
    if (!raw || typeof raw !== "object") return;
    const sentence = textOf(raw.sentence || raw.context).trim();
    const stance = textOf(raw.stance).trim().toLowerCase();
    if (!sentence || !["supporting", "contradicting", "mentioning"].includes(stance)) return;
    const citing = raw.citing && typeof raw.citing === "object"
      ? { title: textOf(raw.citing.title) || null, year: raw.citing.year || null, doi: textOf(raw.citing.doi) || null }
      : { title: textOf(raw.citing_title) || null, year: raw.citing_year || null, doi: textOf(raw.citing_doi) || null };
    items.push({ sentence, stance, citing });
  };

  if (Array.isArray(evidence)) {
    evidence.forEach(pushItem);
  } else if (evidence && typeof evidence === "object") {
    status = evidence.status || null;
    if (Array.isArray(evidence.items)) evidence.items.forEach(pushItem);
    if (Array.isArray(evidence.rows)) evidence.rows.forEach(pushItem);
    if (evidence.counts && typeof evidence.counts === "object") {
      /* Counts are counts. A fractional, negative, or non finite
       * count is corrupt evidence, not a verdict: half a
       * supporting sentence used to read supported, and a
       * negative contradicting count produced a reason claiming
       * no paper took a side (morning wave Dec 16, lane C). A
       * missing field still reads as zero, as before. */
      counts = { supporting: 0, contradicting: 0, mentioning: 0 };
      for (const key of Object.keys(counts)) {
        const value = evidence.counts[key];
        if (value === undefined) continue;
        if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
          countsValid = false;
          counts[key] = 0;
        } else {
          counts[key] = value;
        }
      }
    }
  }

  if (!counts) {
    counts = { supporting: 0, contradicting: 0, mentioning: 0 };
    for (const item of items) counts[item.stance]++;
  }
  return { items, counts, countsValid, status };
}

/* The canonical DOI rule, exported so every other copy can be
 * held to it word for word. The statements store copy is
 * normalizeDoi in functions/lib/statements.js and the two read
 * the same. Text only. Outer whitespace trims. One wrapping
 * parenthesis pair comes off, and only one, so a double wrapped
 * paste still rejects while a balanced pair inside the DOI
 * itself stays. A leading doi label comes off. A doi.org link
 * prefix comes off with or without a scheme, with or without
 * www, with or without dx, and a link form loses its query
 * string and fragment. Percent encoded characters decode once,
 * with a bad escape falling back to the raw text. Any whitespace
 * left anywhere rejects. Trailing citation punctuation trims,
 * with a balanced closing parenthesis kept as part of the DOI
 * and an unbalanced one trimmed as wrapping. The registrant
 * shape must hold and the suffix must stay nonempty. The result
 * is lower case, or null. Evening wave Dec 19, item L3. */
export function normalizeClaimDoi(raw) {
  let d = textOf(raw).trim();
  d = d.replace(/^doi:\s*/i, "");
  if (d.startsWith("(") && d.includes(")")) d = d.slice(1).trim();
  d = d.replace(/^doi:\s*/i, "");
  const linkPrefix = /^(?:https?:\/\/)?(?:www\.)?(?:dx\.)?doi\.org\//i;
  if (linkPrefix.test(d)) {
    d = d.replace(linkPrefix, "").split(/[?#]/)[0];
  }
  try { d = decodeURIComponent(d); } catch { /* keep the raw text */ }
  if (/\s/.test(d)) return null;
  for (;;) {
    const last = d.charAt(d.length - 1);
    if (last && ".,;:!?/]".includes(last)) { d = d.slice(0, -1); continue; }
    if (last === ")") {
      const opens = (d.match(/\(/g) || []).length;
      const closes = (d.match(/\)/g) || []).length;
      if (closes > opens) { d = d.slice(0, -1); continue; }
    }
    break;
  }
  const m = /^10\.\d{4,9}\/(.+)$/.exec(d);
  return m && m[1] ? d.toLowerCase() : null;
}

/* Said on every count based verdict. The counts prove how citing
 * sentences stand toward the paper. Nothing here has read the
 * claim against the paper, so the copy must not say it has. */
const CLAIM_WORDING_NOTE =
  "That count is about this paper. The checker has not compared the words of your claim with the paper.";

export function checkClaimStep(step, evidence) {
  const s = plainObject(step);
  const ev = normalizeEvidence(evidence != null ? evidence : s.evidence);
  const { items, counts } = ev;
  const firstOf = (stance) => items.find((i) => i.stance === stance) || null;
  /* The verdict names the claim it belongs to, so propagation can
   * refuse a verdict handed to a different claim or paper
   * instead of serving it blindly (evening wave Dec 15, item
   * 12). Additive fields only. */
  const base = { domain: "claim", method: "statements pipeline", counts };
  const ownDoi = s.source && typeof s.source === "object"
    ? normalizeClaimDoi(s.source.doi) : null;
  if (ownDoi) base.doi = ownDoi;
  if (s.id != null && (typeof s.id === "string" || typeof s.id === "number")) {
    base.stepId = String(s.id);
  }

  /* No claim written, no verdict, whatever the counts say. The
   * counts alone used to pass an emptied claim as supported. */
  if (!textOf(s.statement).trim()) {
    return finalize(s, {
      ...base,
      ...cannotCheck("Write the claim first, then the checker can check it against the paper.", "statements pipeline"),
      counts,
    });
  }

  /* No DOI written is its own case, named in its own words. It
   * is not an incomplete DOI, because none was offered (evening
   * wave Dec 19, item L3). */
  if (s.source && typeof s.source === "object" && "doi" in s.source &&
      (s.source.doi == null ||
        (typeof s.source.doi === "string" && !s.source.doi.trim()))) {
    return finalize(s, {
      ...base,
      ...cannotCheck(
        "No DOI is written for this claim yet. Write the DOI of the paper this claim rests on, then check again.",
        "statements pipeline"),
      counts,
    });
  }

  if (s.source && typeof s.source === "object" && "doi" in s.source &&
      !normalizeClaimDoi(s.source.doi)) {
    return finalize(s, {
      ...base,
      ...cannotCheck("That DOI does not look complete. Check it and try again.", "statements pipeline"),
      counts,
    });
  }

  /* No source DOI, no pass and no break (afternoon wave Dec 16,
   * lane G). Evidence handed in directly used to settle a claim
   * that named no paper at all. */
  if (!ownDoi) {
    return finalize(s, {
      ...base,
      ...cannotCheck("Name the paper this claim rests on with its DOI, then the checker can check it against that paper.", "statements pipeline"),
      counts,
    });
  }

  if (!ev.countsValid) {
    return finalize(s, {
      ...base,
      ...cannotCheck("The citation counts held for this paper do not read as whole counts, so this claim cannot be checked from them.", "statements pipeline"),
      counts,
    });
  }

  /* The evidence status is part of the verdict (afternoon wave
   * Dec 16, lane G). Counts held under an unavailable or empty
   * read cannot pass or break a claim, because the read itself
   * says those counts are not a settled picture of the paper.
   * A collecting read may still speak from what is held, and the
   * reason names that it rests on the sentences held so far. A
   * counted sentence missing from the page shown is named too,
   * since counts cover the full stored set and the page is
   * capped. Ready evidence keeps its exact old wording when the
   * counted sentence is on the page. */
  const totalCounts = counts.supporting + counts.contradicting + counts.mentioning;
  const evStatus = typeof ev.status === "string" ? ev.status.toLowerCase() : null;
  const collecting = evStatus === "collecting" || evStatus === "throttled" || evStatus === "error";
  const heldNote = collecting && totalCounts > 0
    ? "More sentences are still being collected, so this rests on the " + totalCounts +
      (totalCounts === 1 ? " sentence" : " sentences") + " held so far. "
    : "";
  const pageNote = (stance, label) => counts[stance] > 0 && !firstOf(stance)
    ? "The " + label + " sentence counted here is not in the page of sentences shown here. "
    : "";

  if ((evStatus === "unavailable" || evStatus === "empty") && totalCounts > 0) {
    return finalize(s, {
      ...base,
      ...cannotCheck(
        evStatus === "unavailable"
          ? "The sentences held for this paper cannot be read right now, so this claim cannot be checked from them yet."
          : "The record for this paper says no citing sentences were found, so the counts held for it cannot settle this claim.",
        "statements pipeline"
      ),
      counts,
    });
  }

  if (totalCounts === 0) {
    const zeroReason = collecting
      ? "Sentences from papers that cite this one are still being collected, and none are held yet, so there is nothing to check this paper against yet."
      : evStatus === "unavailable"
        ? "The sentences from papers that cite this one cannot be read right now, so there is nothing to check this paper against yet."
        : evStatus === "empty"
          ? "This paper has been read and no sentences from citing papers were found, so there is nothing to check this paper against."
          : "No paper that cites this one has been read yet, so there is nothing to check this paper against.";
    return finalize(s, {
      ...base,
      ...cannotCheck(zeroReason, "statements pipeline"),
      counts,
    });
  }

  if (counts.supporting > 0 && counts.contradicting === 0) {
    return finalize(s, {
      ...base,
      state: "supported",
      rule: "supporting citing sentences with none contradicting",
      reason: "The sentences found in papers that cite this one support this paper, and none go against it. " +
        heldNote + pageNote("supporting", "supporting") + CLAIM_WORDING_NOTE,
      citingContext: firstOf("supporting"),
    });
  }

  if (counts.contradicting > 0 && counts.supporting === 0) {
    const result = {
      ...base,
      state: "broken",
      rule: "contradicting citing sentences with none supporting",
      reason: "The sentences found in papers that cite this one go against this paper, and none support it. " +
        heldNote + pageNote("contradicting", "contradicting") + CLAIM_WORDING_NOTE,
      citingContext: firstOf("contradicting"),
    };
    result.tutorCard = buildTutorCard(s, result);
    return finalize(s, result);
  }

  if (counts.supporting > 0 && counts.contradicting > 0) {
    return finalize(s, {
      ...base,
      ...cannotCheck(
        "Papers that cite this one point both ways on this paper: " + counts.supporting +
        (counts.supporting === 1 ? " sentence supports it and " : " sentences support it and ") +
        counts.contradicting + (counts.contradicting === 1 ? " goes against it. " : " go against it. ") +
        "The checker will not call it either way. " + heldNote +
        pageNote("supporting", "supporting") + pageNote("contradicting", "contradicting") +
        CLAIM_WORDING_NOTE,
        "statements pipeline"
      ),
      counts,
      citingContext: { supporting: firstOf("supporting"), contradicting: firstOf("contradicting") },
    });
  }

  return finalize(s, {
    ...base,
    ...cannotCheck(
      "Papers cite this one, but none of their sentences support this paper or go against it, so this count cannot settle your claim. " +
      heldNote + pageNote("mentioning", "mentioning") + CLAIM_WORDING_NOTE,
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
  const ctx = plainObject(context);
  let ev = ctx.statements != null ? ctx.statements : ctx.evidence;
  if (
    ev && typeof ev === "object" && !Array.isArray(ev) &&
    !Array.isArray(ev.items) && !Array.isArray(ev.rows) && !ev.counts &&
    step.source && typeof step.source === "object" && step.source.doi
  ) {
    /* Resolve by the step own normalized DOI, own keys only. A
     * map holding other papers, or no entry for this one, is
     * missing evidence for this claim and reads cannot check.
     * It is never read as this claim evidence, and a prototype
     * name is never read as an entry (morning wave Dec 16). */
    const raw = textOf(step.source.doi).trim();
    const normalized = normalizeClaimDoi(raw);
    let found = null;
    for (const key of [normalized, raw, raw.toLowerCase()]) {
      if (key && Object.hasOwn(ev, key)) { found = ev[key]; break; }
    }
    ev = found;
  }
  return ev;
}

export function checkStep(step, context = {}) {
  const raw = plainObject(step);
  const ctx = plainObject(context);
  const s = { ...createStep(raw), state: raw.state, history: raw.history || [] };
  const kind = normalizeKind(s.kind);
  if (kind === "algebra line") {
    const previousStep = ctx.previousStep ||
      (ctx.previousStatement ? { statement: ctx.previousStatement } : null);
    return checkAlgebraStep(s, previousStep);
  }
  if (kind === "claim against a paper") {
    return checkClaimStep(s, claimEvidenceFor(s, ctx));
  }
  /* Only a known kind is named. The raw kind used to be echoed
   * into this sentence, so a dashed or prototype kind printed
   * verbatim, native function text included (morning wave
   * Dec 16, lane C). */
  const named = STEP_KINDS.includes(kind) ? "a step of kind " + kind : "this kind of step";
  return cannotCheck(
    "This checker cannot check " + named + " yet. So far it checks algebra steps and claims against a paper.",
    "none"
  );
}

export function applyResult(step, result) {
  const s = plainObject(step);
  const r = plainObject(result);
  const state = typeof r.state === "string" ? r.state : "cannot check";
  return {
    ...s,
    state,
    lastCheck: result,
    history: [
      ...(Array.isArray(s.history) ? s.history : []),
      { action: "check", state, rule: r.rule || null },
    ],
  };
}

export function checkSequence(steps, context = {}) {
  const list = Array.isArray(steps) ? steps : [];
  const outSteps = [];
  const results = [];
  let firstBrokenPosition = null;
  let previousWritten = null;
  /* Adjacency is earned by the step directly above. An unreadable
   * algebra line, a starting line that can never hold or always
   * holds, or a step of a different kind breaks it. The next
   * readable algebra line then starts a new run, named as such,
   * instead of being judged against a line further up that it
   * never followed from (evening wave Dec 19, items M1, M5, M6). */
  let adjacencyBroken = false;

  list.forEach((raw, idx) => {
    const rawStep = plainObject(raw);
    const step = createStep({ ...rawStep, position: rawStep.position != null ? rawStep.position : idx + 1 });
    let result;
    /* Unwritten lines stay silent (checker words wave, 2026-11-29).
     * An algebra line with nothing written in it is not judged at
     * all: it comes back unchecked with no reason, and it does not
     * become the line above for the next step. A blank line also
     * does not break adjacency, so a written line after a blank
     * still checks against the last written line above it. */
    if (normalizeKind(step.kind) === "algebra line" && !textOf(step.statement).trim()) {
      result = { state: "unchecked", method: "none", rule: null, reason: "" };
      results.push(result);
      outSteps.push(applyResult(step, result));
      return;
    }
    if (normalizeKind(step.kind) === "algebra line") {
      let line = null;
      try {
        line = parseEquationLine(step.statement);
      } catch (e) {
        if (e instanceof CannotCheck) result = cannotCheck(e.message, "deterministic rule");
        else if (e instanceof RangeError) result = cannotCheck(TOO_TANGLED, "deterministic rule");
        else throw e;
      }
      if (!line) {
        previousWritten = null;
        adjacencyBroken = true;
      } else if (previousWritten === null) {
        const lineClass = equationClass(normalized(line).A, normalized(line).B);
        if (lineClass === "contradiction") {
          result = cannotCheck(
            "This starting step can never hold, so there is no answer to check the steps under it against. " +
            "Check this step first.", "deterministic rule");
          adjacencyBroken = true;
        } else if (lineClass === "identity") {
          result = cannotCheck(
            "This starting step is true for every value of " + line.variable +
            ", so it does not pin down an answer to check the steps under it against. " +
            "Start with the equation you are solving.", "deterministic rule");
          adjacencyBroken = true;
        } else {
          result = finalize(step, {
            state: "supported",
            domain: "algebra",
            method: "deterministic rule",
            rule: "starting line taken as given",
            reason: adjacencyBroken
              ? "This step starts a new run of algebra steps, so it is taken as given and was not checked " +
                "against the step above it. Every step after it is checked against the step above it."
              : "This is the first step, so it is taken as given. Every step after it is checked against the step above it.",
          });
          previousWritten = step;
          adjacencyBroken = false;
        }
      } else {
        result = checkAlgebraStep(step, previousWritten);
        previousWritten = step;
        adjacencyBroken = false;
      }
    } else {
      result = checkStep(step, context);
      previousWritten = null;
      adjacencyBroken = true;
    }
    results.push(result);
    outSteps.push(applyResult(step, result));
    if (result.state === "broken" && firstBrokenPosition === null) {
      firstBrokenPosition = step.position;
    }
  });

  return { steps: outSteps, results, firstBrokenPosition };
}

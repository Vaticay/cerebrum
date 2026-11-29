import React, { useState } from "react";
import "./tokens.css";
import "./components.css";

/*
  Cerebrum core primitives. The Broken Line.
  Five primitives only: WorkSurface, EvidenceBlock, ReasoningStep,
  Annotation, Citation. Plus the signature: TheRule, with RuleRow and
  RuleGap for row mode and RuleRail for segments mode. TextButton and
  QuietButton are controls, not primitives; surfaces compose them
  inside the primitives.

  State law: a check state is carried by structure and text, never by
  color alone. Supported stays neutral. Broken is geometry first: the
  rule goes out of true at the fault, then a rust state word and a
  rust underline as secondary carriers. A mended break keeps a scar.
  Tutor help is progressive: one sentence in the closed state, then a
  hint, then why, then the next move, each revealed only when asked.

  Voice law: every system sentence names the specific fault or fact,
  never the software's state; dry and short; uncertain out loud when
  the evidence is ambiguous; no praise, no exclamation marks, no
  narration of anything the line already shows. The full copy contract
  lives in the guide.

  Copy law: no dash characters in any visible string in this file.
*/

/* ---------- TheRule, the signature ---------- */

/*
  Severity to offset in pixels. A severity is one of the named stops,
  "weak" or "strong", or a number of pixels passed straight through,
  because the offset is continuous: a checker with a finer severity
  reading uses the finer number.
*/
const OFFSETS = { weak: 2, strong: 12 };
function offsetPx(value) {
  if (value == null) return 0;
  if (typeof value === "number") return value;
  return OFFSETS[value] ?? 0;
}

/*
  Row mode. TheRule is the grid. Each RuleRow and RuleGap contributes
  one rail cell and one content cell. The rail cell draws the rule for
  exactly the height its content sets, so the line and the work beside
  it can never drift apart.

  A surface declares a break by placing a RuleGap between the two rows
  the break separates. The default form is "offset": the rail steps
  sideways at the transition by the severity offset, and every row
  below the break carries that same offset until a later break moves
  the axis again or a mend returns it to zero. The older form, "gap",
  empties the rail instead; it is kept for the claim surface, where a
  claim and its evidence are two different kinds of thing and the
  empty rail reads better. Both forms hold the annotation in the
  content cell at the exact position of the break.
*/
export function TheRule({ label, children }) {
  return (
    <div className="bl-rule" role="group" aria-label={label}>
      {children}
    </div>
  );
}

export function RuleRow({
  current = false,
  dim = false,
  offset = 0,
  scar = false,
  children,
}) {
  const px = offsetPx(offset);
  const style = px ? { "--bl-row-offset": `${px}px` } : undefined;
  const seg =
    (current ? "bl-rail-seg bl-rail-seg-current" : "bl-rail-seg") +
    (px ? " bl-rail-seg-offset" : "");
  const content =
    "bl-rule-content" +
    (current ? " bl-rule-content-current" : "") +
    (dim ? " bl-rule-content-dim" : "") +
    (px ? " bl-rule-content-offset" : "");
  return (
    <div className="bl-rule-row">
      <div className="bl-rail-cell" style={style} aria-hidden="true">
        <span className={seg} />
        {scar ? <span className="bl-rail-scar" /> : null}
      </div>
      <div className={content} style={style}>
        {children}
      </div>
    </div>
  );
}

export function RuleGap({
  form = "offset",
  severity = "strong",
  from = 0,
  rust = false,
  children,
}) {
  if (form === "gap") {
    return (
      <div className="bl-rule-gap">
        <div className="bl-rail-cell bl-rail-cell-gap" aria-hidden="true">
          {rust ? <span className="bl-rail-tick" /> : null}
        </div>
        <div className="bl-gap-content">{children}</div>
      </div>
    );
  }
  const px = offsetPx(severity);
  const style = {
    "--bl-gap-from": `${offsetPx(from)}px`,
    "--bl-gap-offset": `${px}px`,
  };
  return (
    <div className="bl-rule-gap">
      <div className="bl-rail-cell bl-rail-cell-step" style={style} aria-hidden="true">
        <span className="bl-step-in" />
        <span className="bl-step-bar" />
        <span className="bl-step-out" />
        {rust ? <span className="bl-rail-tick bl-rail-tick-step" /> : null}
      </div>
      <div className="bl-gap-content">{children}</div>
    </div>
  );
}

/*
  Segments mode. RuleRail draws a standalone rail from a segment list,
  for surfaces that lay out their own content and give explicit
  heights. Each segment is one of:
    { kind: "run", height, current, offset, scar }
    { kind: "gap", height, form, severity, rust, note }
  A run draws the rule at its axis: the axis starts at zero and moves
  only at a break. A run may set offset explicitly; a run that does
  not inherits the axis the last break set. Scar on a run draws the
  mend junction at the top of that run.
  A gap segment in gap form draws no line. In offset form it steps the
  axis by its severity and sets the axis every later segment inherits.
  Its note renders offset into the content column beside the gap.
*/
export function RuleRail({ segments, label }) {
  let axis = 0;
  return (
    <div className="bl-rule-railonly" role="img" aria-label={label}>
      {segments.map((s, i) => {
        if (s.kind === "gap") {
          const form = s.form ?? "offset";
          if (form === "gap") {
            return (
              <div
                key={i}
                className="bl-rseg"
                style={{ height: s.height ?? "var(--bl-rule-gap)" }}
              >
                {s.rust ? <span className="bl-rail-tick" /> : null}
                {s.note ? <div className="bl-rseg-note">{s.note}</div> : null}
              </div>
            );
          }
          const from = axis;
          axis = offsetPx(s.severity ?? "strong");
          const style = {
            height: s.height ?? "var(--bl-rule-gap)",
            "--bl-gap-from": `${from}px`,
            "--bl-gap-offset": `${axis}px`,
          };
          return (
            <div key={i} className="bl-rseg bl-rseg-step" style={style}>
              <span className="bl-step-in" />
              <span className="bl-step-bar" />
              <span className="bl-step-out" />
              {s.rust ? <span className="bl-rail-tick bl-rail-tick-step" /> : null}
              {s.note ? <div className="bl-rseg-note">{s.note}</div> : null}
            </div>
          );
        }
        const px = s.offset != null ? offsetPx(s.offset) : axis;
        const style = {
          height: s.height,
          "--bl-row-offset": `${px}px`,
        };
        return (
          <div key={i} className="bl-rseg" style={style}>
            <span
              className={
                (s.current ? "bl-rseg-line bl-rseg-line-current" : "bl-rseg-line") +
                (px ? " bl-rseg-line-offset" : "")
              }
            />
            {s.scar ? <span className="bl-rail-scar" /> : null}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- WorkSurface ---------- */

export function WorkSurface({ index, title, meta, children }) {
  return (
    <section className="bl-surface">
      {title || meta ? (
        <div className="bl-surface-head">
          {index != null ? <span className="bl-surface-index">{index}</span> : null}
          {title ? <h3 className="bl-surface-title">{title}</h3> : null}
          {meta ? <span className="bl-surface-meta">{meta}</span> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/* ---------- EvidenceBlock and Citation ---------- */

const STANCE_WORD = {
  supports: "Supports",
  contradicts: "Contradicts",
  split: "Split",
  mentions: "Mentions only",
};

export function EvidenceBlock({ claim, stance, children }) {
  const word = STANCE_WORD[stance] || stance;
  const stanceCls =
    "bl-evidence-stance" +
    (stance === "contradicts" ? " bl-evidence-stance-contradicts" : "");
  return (
    <div className="bl-evidence">
      <p className="bl-evidence-claim">{claim}</p>
      {stance ? <p className={stanceCls}>{word}</p> : null}
      {children}
    </div>
  );
}

export function Citation({ n, authors, year, source, doi }) {
  return (
    <p className="bl-citation">
      {n != null ? <span className="bl-citation-n">{n}</span> : null}
      <span>
        {authors}
        {year ? `, ${year}` : ""}
        {source ? `. ${source}` : ""}
      </span>
      {doi ? <span className="bl-citation-doi">{doi}</span> : null}
    </p>
  );
}

/* ---------- ReasoningStep ---------- */

/*
  States map one to one onto the step checker states. The checker says
  supported, broken, disputed, cannot check, or unchecked; the prop
  takes the same words with spaces removed, and a spaced value is
  normalised on the way in.
*/
const STEP_STATES = {
  supported: { word: "Supported", cls: "" },
  broken: { word: "Broken", cls: " bl-step-broken" },
  disputed: { word: "Disputed", cls: " bl-step-disputed" },
  cannotcheck: { word: "Cannot check", cls: " bl-step-cannotcheck" },
  unchecked: { word: "Not checked", cls: " bl-step-unchecked" },
};

export function ReasoningStep({ n, state = "unchecked", children }) {
  const key = String(state).replace(/\s+/g, "").toLowerCase();
  const s = STEP_STATES[key] || STEP_STATES.unchecked;
  return (
    <div className={"bl-step" + s.cls}>
      <span className="bl-step-n">{n}</span>
      <span className="bl-step-statement">{children}</span>
      <span className="bl-step-state">{s.word}</span>
    </div>
  );
}

/* The desk and derivation lanes already import this name. */
export const StepLine = ReasoningStep;

/* ---------- Annotation, the tutor in the gap ---------- */

/*
  Progressive by construction. The closed state renders the sentence
  and nothing else but the affordances. Parts reveal in a fixed order:
  hint, then why, then next move. The component never renders a part
  before its turn, so no surface can show the question and its full
  answer in one open panel. Dispute is present at every level.
  defaultReveal exists for stills and tests: "closed", "hint", "full".
*/
export function Annotation({
  sentence,
  hint,
  why,
  nextMove,
  onDispute,
  defaultReveal = "closed",
}) {
  const parts = [
    { key: "hint", label: "Hint", text: hint, button: "Show a hint" },
    { key: "why", label: "Why", text: why, button: "Show why" },
    { key: "next", label: "Next move", text: nextMove, button: "Show the next move" },
  ].filter((p) => p.text);
  const initial =
    defaultReveal === "full"
      ? parts.length
      : defaultReveal === "hint"
        ? Math.min(1, parts.length)
        : 0;
  const [shown, setShown] = useState(initial);
  const next = parts[shown];
  return (
    <div className="bl-annotation">
      <p className="bl-annotation-sentence">{sentence}</p>
      {parts.slice(0, shown).map((p) => (
        <div className="bl-annotation-part" key={p.key}>
          <span className="bl-label">{p.label}</span>
          <p>{p.text}</p>
        </div>
      ))}
      <div className="bl-annotation-actions">
        {next ? (
          <button
            type="button"
            className="bl-btn bl-btn-check"
            onClick={() => setShown(shown + 1)}
          >
            {next.button}
          </button>
        ) : null}
        {onDispute ? (
          <button
            type="button"
            className="bl-btn bl-btn-quiet"
            onClick={onDispute}
          >
            Dispute this check
          </button>
        ) : null}
      </div>
    </div>
  );
}

/* ---------- Controls, not primitives ---------- */

export function TextButton({ children, onClick }) {
  return (
    <button type="button" className="bl-btn bl-btn-primary" onClick={onClick}>
      {children}
    </button>
  );
}

export function QuietButton({ children, onClick }) {
  return (
    <button type="button" className="bl-btn bl-btn-quiet" onClick={onClick}>
      {children}
    </button>
  );
}

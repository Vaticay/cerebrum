import React, { useEffect, useMemo, useRef, useState } from "react";
import "../design/tokens.css";
import {
  createStep,
  applyResult,
  checkSequence,
  disputeStep,
} from "../../functions/lib/stepcheck.mjs";
import { plantedProblem, claimCases } from "./deriveFixture.js";
import { offsetForResult, faultSentence, nextScars } from "./brokenLine.mjs";
import { propagateChain } from "./propagate.mjs";

/* Derivation surface, The Broken Line, round two.
 *
 * A working surface for steps, wired to the real step checker
 * (functions/lib/stepcheck.mjs, pure, runs here in the page). Steps
 * hang off one vertical margin rule. The rule is the only vertical
 * element on the surface.
 *
 * Round two changes, from the panel verdict sheet:
 *
 *   Checking is drawing. There is no check button and no verdict
 *   footer. The check runs when the surface loads and whenever the
 *   work changes, and the rule draws downward at reading pace,
 *   holding through steps that hold. At a break the line hesitates
 *   a beat, then the segment below steps out of true.
 *   The break is geometry. Below a broken transition the line
 *   shifts sideways, by an amount the fault earns (see
 *   brokenLine.mjs). Rust is spent on one thing only: the sentence
 *   in the margin that names the fault.
 *   The reason lives in the margin beside the break, not in a
 *   banner across the page. Help opens progressively inside it:
 *   the guiding question, then why, then the next move. Dispute is
 *   one word, and a disputed break stays on the page with both
 *   readings kept.
 *   A mend leaves a scar. Fix the broken step and the line snaps
 *   back into true in 120ms, keeping a darker mark at the junction
 *   it healed. The surface opens directly on the work: no intro
 *   narration, no restatement of anything the line already shows.
 *
 * Identity rules in force: rules not boxes, no cards, mono for
 * anything machine verified, the accent spent only where the system
 * has checked something, no dash characters in any visible string.
 *
 * Door Register pass, 2026-11-29: the owner rejected the shipped
 * Broken Line look and picked the door's register from stills, with
 * conditions: real type sizes, a page that fills its screen, and
 * guidance plain enough that a first time visitor knows what the
 * checker does. The surface now sits in the door's room (the dark
 * token block carries the register values, and the view resolves
 * as a Register surface in the shell), the title speaks the
 * editorial serif, the column runs wider with a full margin for
 * the fault sentence, and the head of the page carries one purpose
 * line and one short line under each mode saying what it does. The
 * mechanic above is unchanged.
 */

const CSS = `
.dv{
  --ground:var(--bl-ground); --ink:var(--bl-ink); --ink-soft:var(--bl-ink-2); --ink-faint:var(--bl-ink-2);
  --hairline:var(--bl-hairline); --rule:var(--bl-ink); --rule-quiet:var(--bl-hairline);
  --accent:var(--bl-accent); --rust:var(--bl-rust);
  --font:var(--bl-font-ui);
  --serif:var(--bl-font-display);
  --mono:var(--bl-font-mono);
  background:var(--bl-ground-bg); color:var(--ink); font-family:var(--font);
  font-size:16px; line-height:1.55; min-height:100vh;
}
.dv *{box-sizing:border-box}
.dv .dv-wrap{max-width:1120px;margin:0 auto;padding:64px 48px 88px}
.dv h1{font-family:var(--serif);font-size:40px;line-height:1.15;font-weight:500;margin:0;letter-spacing:0}
.dv .dv-purpose{font-size:17px;line-height:1.55;color:var(--ink-soft);margin:14px 0 0;max-width:64ch}
.dv .dv-modes{display:flex;gap:36px;margin:30px 0 0;border-bottom:1px solid var(--hairline);padding-bottom:14px;flex-wrap:wrap}
.dv button{font-family:inherit;font-size:15px;background:none;border:none;color:var(--ink);cursor:pointer;padding:0}
.dv .dv-mode{display:flex;flex-direction:column;gap:3px;text-align:left}
.dv .dv-mode-name{font-family:var(--mono);font-size:14px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-faint)}
.dv .dv-mode-no{margin-right:10px}
.dv .dv-mode[aria-pressed="true"] .dv-mode-name{color:var(--ink)}
.dv .dv-mode[aria-pressed="true"] .dv-mode-no{color:var(--accent)}
.dv .dv-mode-sub{font-size:14px;line-height:1.45;color:var(--ink-soft)}
.dv .dv-claims{display:flex;gap:26px;margin:20px 0 4px;flex-wrap:wrap}
.dv .dv-load{font-size:15px;color:var(--ink-soft);text-decoration:underline;text-underline-offset:3px}
.dv .dv-steps{margin-top:26px}
.dv .dv-row{display:flex;align-items:stretch}
.dv .dv-marginsp{flex:0 0 264px}
.dv .dv-rulecell{flex:none;width:30px;position:relative;transition:transform 120ms linear}
.dv .dv-rulecell::before{content:"";position:absolute;left:14px;top:0;bottom:0;width:2px;background:var(--rule-quiet);
  transform:scaleY(0);transform-origin:top center;transition:transform 120ms linear}
.dv .dv-rulecell.dv-drawn::before{transform:scaleY(1)}
.dv .dv-checked .dv-rulecell::before{background:var(--rule)}
.dv .dv-rulecell.dv-dashed::before{width:0;background:none;border-left:2px dashed var(--ink-faint)}
.dv .dv-rulecell.dv-gapcell::before{display:none}
.dv .dv-scar{position:absolute;left:13px;top:0;width:4px;height:14px;background:var(--ink)}
.dv .dv-gapcap{position:absolute;left:14px;width:2px;height:12px;background:var(--rust);transition:transform 120ms linear}
.dv .dv-gapcap.dv-top{top:0}
.dv .dv-gapcap.dv-bottom{bottom:0}
.dv .dv-main{flex:1;min-width:0;padding:16px 0 16px 22px;border-bottom:1px solid var(--hairline)}
.dv .dv-row:last-child .dv-main{border-bottom:none}
.dv .dv-stepline{display:flex;align-items:baseline;gap:16px}
.dv .dv-no{font-family:var(--mono);font-size:13.5px;color:var(--ink-faint);flex:none;width:30px}
.dv .dv-checked .dv-no{color:var(--accent)}
.dv .dv-broken-no{color:var(--rust) !important}
.dv input.dv-stmt{flex:1;min-width:0;font-family:var(--mono);font-size:18px;color:var(--ink);
  background:transparent;border:none;outline:none;padding:2px 0}
.dv textarea.dv-stmt{flex:1;min-width:0;font-family:var(--mono);font-size:18px;color:var(--ink);
  background:transparent;border:none;outline:none;padding:2px 0;resize:none;overflow:hidden;field-sizing:content}
.dv input.dv-stmt:focus{box-shadow:inset 0 -2px 0 var(--accent)}
.dv .dv-stmt-static{flex:1;font-family:var(--mono);font-size:18px;padding:2px 0}
.dv input.dv-just{width:100%;font-family:var(--font);font-size:15px;color:var(--ink-soft);
  background:transparent;border:none;outline:none;padding:1px 0 0;margin-top:4px}
.dv input.dv-just::placeholder{color:var(--ink-faint)}
.dv .dv-note{font-size:15px;color:var(--ink-soft);margin-top:6px;max-width:64ch}
.dv .dv-note .dv-tag{font-family:var(--mono);font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-soft);margin-right:10px}
.dv .dv-breakrow{display:flex;align-items:stretch;flex-wrap:wrap}
.dv .dv-breaknote{flex:0 0 264px;order:1;padding:14px 24px 18px 0}
.dv .dv-breakrow .dv-rulecell{order:2}
.dv .dv-breakmain{flex:1;min-width:0;order:3;padding:14px 0 18px 22px}
.dv .dv-fault{font-size:17px;font-weight:500;color:var(--rust);margin:0 0 8px;line-height:1.45}
.dv .dv-disputednote{font-size:14.5px;color:var(--ink-soft);margin:0}
.dv .dv-gapactions{display:flex;gap:22px;align-items:baseline;flex-wrap:wrap}
.dv .dv-hintbtn{font-family:var(--mono);font-size:13.5px;color:var(--accent);letter-spacing:.04em}
.dv .dv-disputebtn{font-size:14.5px;color:var(--ink-soft);text-decoration:underline;text-underline-offset:3px}
.dv .dv-tutor{max-width:64ch}
.dv .dv-tutor .dv-q{font-size:18px;font-weight:500;margin:0 0 8px}
.dv .dv-tutor p{font-size:16px;margin:0 0 8px;color:var(--ink)}
.dv .dv-tutor .dv-lab{font-family:var(--mono);font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-soft);margin:12px 0 4px}
.dv .dv-addrow{margin-top:26px}
.dv .dv-add{font-size:15px;color:var(--ink-soft);text-decoration:underline;text-underline-offset:3px}
.dv .dv-evidence{margin-top:6px}
.dv .dv-evrow{display:flex;align-items:stretch}
.dv .dv-evmain{flex:1;min-width:0;padding:13px 0 13px 22px;border-bottom:1px solid var(--hairline)}
.dv .dv-sentence{font-size:17px;line-height:1.55;margin:0;max-width:66ch}
.dv .dv-evmeta{font-family:var(--mono);font-size:13px;color:var(--ink-soft);margin-top:5px}
.dv .dv-stance{font-family:var(--mono);font-size:12px;letter-spacing:.1em;text-transform:uppercase}
.dv .dv-stance-contra{color:var(--rust)}
.dv .dv-stance-support{color:var(--accent)}
.dv .dv-stance-mention{color:var(--ink-soft)}
.dv .dv-doi{font-family:var(--mono);font-size:13.5px;color:var(--ink-soft);margin-top:2px}
@media (prefers-reduced-motion: reduce){
  .dv .dv-rulecell,.dv .dv-rulecell::before,.dv .dv-gapcap{transition:none}
}
@media (max-width:700px){
  .dv .dv-marginsp{display:none}
  .dv .dv-breakrow .dv-rulecell{order:1}
  .dv .dv-breaknote{order:2;flex:1 1 auto;padding:12px 0 16px 12px}
  .dv .dv-breakmain{order:3;flex:0 0 100%;padding:0 0 16px 42px}
}
@media (max-width:560px){
  .dv .dv-wrap{padding:76px 18px 64px}
  .dv h1{font-size:30px}
  .dv .dv-purpose{font-size:16px}
  .dv .dv-modes{gap:22px}
  .dv .dv-main{padding-left:14px}
  .dv .dv-evmain{padding-left:14px}
  .dv input.dv-stmt,.dv textarea.dv-stmt,.dv .dv-stmt-static{font-size:17px}
  .dv input.dv-just{font-size:14.5px}
}
`;

/* The break, as it renders: the line stops, the margin speaks, the
 * line resumes out of true below. The margin holds one sentence
 * naming the fault, the hint that opens the tutor card one layer
 * at a time, and Dispute. A disputed break keeps its sentence and
 * its offset; only the actions give way to the record. */
function BreakRow({ result, reveal, onReveal, onDispute, disputed, offset }) {
  const card = result.tutorCard;
  return (
    <div className="dv-breakrow">
      <div className="dv-breaknote">
        <p className="dv-fault">{faultSentence(result)}</p>
        {disputed ? (
          <p className="dv-disputednote">Disputed. Both readings stay on record.</p>
        ) : (
          <div className="dv-gapactions">
            {card && reveal < 3 && (
              <button type="button" className="dv-hintbtn" onClick={onReveal}>
                {reveal === 0 ? "Show a hint" : reveal === 1 ? "Why does it break" : "What is the next move"}
              </button>
            )}
            <button type="button" className="dv-disputebtn" onClick={onDispute}>
              Dispute
            </button>
          </div>
        )}
      </div>
      <div className="dv-rulecell dv-gapcell">
        <span className="dv-gapcap dv-top" />
        <span className="dv-gapcap dv-bottom" style={{ transform: "translateX(" + offset + "px)" }} />
      </div>
      <div className="dv-breakmain">
        {card && reveal >= 1 && !disputed && (
          <div className="dv-tutor">
            <p className="dv-q">{card.question}</p>
            {reveal >= 2 && (
              <>
                <p className="dv-lab">Why</p>
                <p>{card.why}</p>
              </>
            )}
            {reveal >= 3 && (
              <>
                <p className="dv-lab">Next move</p>
                <p>{card.nextMove}</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* The chain working (production run, 2026-11-29): one claim, the
 * note that rests on it, and the worked step that rests on the
 * note, in one working. The claim is the learner's own text
 * against their own paper: it is checked live, through the same
 * endpoint the claim mode uses, whenever the working opens and
 * whenever the claim or its paper changes. propagate.mjs turns
 * that verdict into the states of the lines under it. Breaks are
 * heaviest at the claim and lighter down the chain. A mend is a
 * recheck that passes, and it leaves its scar and its history on
 * the stored working like any other mend here. */
function ChainWorking({ problem, theme = "light", onWork = null }) {
  const [steps, setSteps] = useState(() => problem.steps.map((s) => ({ ...s })));
  const [claimData, setClaimData] = useState(null);
  const [scars, setScars] = useState(() => (Array.isArray(problem.scars) ? [...problem.scars] : []));
  const [disputed, setDisputed] = useState(() => {
    const o = {};
    (Array.isArray(problem.disputes) ? problem.disputes : []).forEach((i) => { o[i] = true; });
    return o;
  });
  const claimIdx = steps.findIndex((s) => s.kind === "claim");
  const claimStep = claimIdx >= 0 ? steps[claimIdx] : null;
  const claimKey = claimStep ? claimStep.statement + "|" + (claimStep.source ? claimStep.source.doi : "") : "";

  useEffect(() => {
    if (!claimStep) return undefined;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/stepcheck", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            steps: [{
              kind: "claim against a paper",
              statement: claimStep.statement,
              justification: claimStep.justification || "",
              source: claimStep.source || undefined,
              position: 1,
            }],
          }),
        });
        const data = res ? await res.json() : null;
        if (cancelled) return;
        const result = data && Array.isArray(data.results) ? data.results[0] : null;
        const doi = claimStep.source ? claimStep.source.doi : null;
        const evidence = (data && data.evidence && doi && data.evidence[doi]) || null;
        setClaimData({ result: result || null, evidence, failed: !result });
      } catch {
        if (!cancelled) setClaimData({ result: null, evidence: null, failed: true });
      }
    }, 700);
    return () => { cancelled = true; clearTimeout(timer); };
    // The claim key carries everything the check depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claimKey]);

  const claimResult = claimData ? claimData.result : null;
  const claimEvidence = claimData && claimData.evidence
    ? claimData.evidence
    : { status: "collecting", counts: null, items: [] };
  const states = useMemo(() => propagateChain(steps, claimResult), [steps, claimResult]);

  const prevBrokenRef = useRef(null);
  useEffect(() => {
    const broken = [];
    states.forEach((st, i) => { if (st.state === "broken") broken.push(i); });
    if (prevBrokenRef.current) {
      const prev = prevBrokenRef.current;
      setScars((cur) => {
        const mapped = states.map((st) => ({ state: st.state }));
        const n = nextScars(cur, prev, mapped);
        return n.length === cur.length && n.every((v, j) => v === cur[j]) ? cur : n;
      });
    }
    prevBrokenRef.current = broken;
  }, [states]);

  const onWorkRef = useRef(onWork);
  useEffect(() => { onWorkRef.current = onWork; });
  useEffect(() => {
    if (!onWorkRef.current) return;
    onWorkRef.current({
      title: problem.title,
      form: "chain",
      steps,
      states: states.map((st) => ({ state: st.state, reason: st.reason, inheritedFrom: st.inheritedFrom })),
      scars,
      disputes: Object.keys(disputed).filter((k) => disputed[k]).map(Number),
    });
  }, [steps, states, scars, disputed, problem.title]);

  const setStepField = (i, field, value) => {
    setSteps((prev) => prev.map((s, j) => (j === i ? { ...s, [field]: value } : s)));
  };
  const setClaimDoi = (value) => {
    setSteps((prev) => prev.map((s, j) => (j === claimIdx ? { ...s, source: { doi: value, title: "" } } : s)));
  };

  const firstBroken = states.findIndex((st) => st.state === "broken");
  const shiftOffset = firstBroken >= 0 ? states[firstBroken].offset : 0;
  const kindLabel = (s) => (s.kind === "claim" ? "Claim" : s.kind === "note" ? "Note" : "Worked step");
  const restsLabel = (s) => {
    if (!Array.isArray(s.restsOn) || !s.restsOn.length) return "";
    const target = steps.find((t) => t.id === s.restsOn[0]);
    if (!target) return "";
    return target.kind === "claim" ? "Rests on the claim" : target.kind === "note" ? "Rests on the note" : "Rests on the step above";
  };

  return (
    <div className="dv" data-theme={theme}>
      <style>{CSS}</style>
      <div className="dv-wrap">
        <h1>{problem.title}</h1>
        <p className="dv-purpose">
          One claim, and the work that rests on it. The claim is read against the sentences that cite its paper, and the lines under it stand or break with that reading.
        </p>
        {problem.starter ? (
          <p className="dv-note" style={{ marginTop: 10 }}>
            <span className="dv-tag">Starter</span>
            This chain was placed here as a starting point. Every line on it is yours to rewrite, including the claim and its paper.
          </p>
        ) : null}

        <div className="dv-steps">
          {steps.map((s, i) => {
            const st = states[i];
            const isBroken = st.state === "broken";
            const isCannot = st.state === "cannot check";
            const shifted = firstBroken >= 0 && i > firstBroken;
            const rows = [];
            rows.push(
              <div className="dv-row dv-checked" key={"row" + i}>
                <div className="dv-marginsp" />
                <div
                  className={"dv-rulecell dv-drawn" + (isCannot ? " dv-dashed" : "")}
                  style={shifted ? { transform: "translateX(" + shiftOffset + "px)" } : undefined}
                >
                  {scars.includes(i) && <span className="dv-scar" />}
                </div>
                <div className="dv-main">
                  <p className="dv-note" style={{ marginTop: 0 }}>
                    <span className="dv-tag">{kindLabel(s)}</span>
                    {restsLabel(s)}
                  </p>
                  <div className="dv-stepline">
                    <span className={"dv-no" + (isBroken ? " dv-broken-no" : "")}>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <textarea
                      className="dv-stmt"
                      rows={Math.max(1, Math.ceil((s.statement || "").length / 60))}
                      style={s.kind === "note" ? { fontFamily: "var(--font)", fontSize: 17, lineHeight: 1.5 } : { lineHeight: 1.5 }}
                      value={s.statement}
                      aria-label={kindLabel(s) + " text"}
                      onChange={(e) => setStepField(i, "statement", e.target.value)}
                      spellCheck={false}
                    />
                  </div>
                  {s.kind === "claim" && (
                    <>
                      {s.source && s.source.title ? (
                        <p className="dv-note" style={{ marginTop: 4 }}>Against: {s.source.title}</p>
                      ) : null}
                      <div className="dv-stepline" style={{ marginTop: 4 }}>
                        <span className="dv-no" aria-hidden="true" />
                        <input
                          className="dv-stmt"
                          style={{ fontSize: 16 }}
                          value={s.source ? s.source.doi : ""}
                          aria-label="Paper DOI"
                          placeholder="Paper DOI"
                          onChange={(e) => setClaimDoi(e.target.value)}
                          spellCheck={false}
                        />
                      </div>
                    </>
                  )}
                  {s.kind === "claim" && claimData === null && (
                    <p className="dv-note">
                      <span className="dv-tag">Checking</span>
                      Reading the sentences that cite this paper.
                    </p>
                  )}
                  {s.kind === "claim" && claimData && claimData.failed && (
                    <p className="dv-note">
                      <span className="dv-tag">Cannot check</span>
                      The check did not come back, so nothing was decided about this claim.
                    </p>
                  )}
                  {isCannot && !(s.kind === "claim" && claimData && claimData.failed) && (
                    <p className="dv-note">
                      <span className="dv-tag">Cannot check</span>
                      {st.reason}
                    </p>
                  )}
                </div>
              </div>
            );
            if (isBroken) {
              rows.push(
                <div className="dv-breakrow" key={"gap" + i}>
                  <div className="dv-breaknote">
                    <p className="dv-fault">{st.reason}</p>
                    {disputed[i] ? (
                      <p className="dv-disputednote">Disputed. Both readings stay on record.</p>
                    ) : (
                      <div className="dv-gapactions">
                        <button
                          type="button"
                          className="dv-disputebtn"
                          onClick={() => setDisputed((prev) => ({ ...prev, [i]: true }))}
                        >
                          Dispute
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="dv-rulecell dv-gapcell">
                    <span className="dv-gapcap dv-top" />
                    <span className="dv-gapcap dv-bottom" style={{ transform: "translateX(" + st.offset + "px)" }} />
                  </div>
                  <div className="dv-breakmain" />
                </div>
              );
            }
            return rows;
          })}
        </div>

        {claimEvidence.items.length > 0 && (
          <div className="dv-evidence">
            {claimEvidence.items.map((item, i) => (
              <div className="dv-evrow dv-checked" key={i}>
                <div className="dv-marginsp" />
                <div className="dv-rulecell dv-drawn" />
                <div className="dv-evmain">
                  <p className="dv-sentence">{item.sentence}</p>
                  <p className="dv-evmeta">
                    <span className={"dv-stance " + (item.stance === "contradicting" ? "dv-stance-contra" : item.stance === "supporting" ? "dv-stance-support" : "dv-stance-mention")}>
                      {item.stance}
                    </span>
                    {"  ·  "}
                    {item.citing.title}, {item.citing.year} · {item.citing.doi}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function DerivationSurface({ problem = plantedProblem, demo = null, theme = "light", onWork = null }) {
  const [mode, setMode] = useState(demo && demo.mode ? demo.mode : "algebra");
  const [steps, setSteps] = useState(() => problem.steps.map((s) => ({ ...s })));
  const [reveal, setReveal] = useState({});
  /* Disputes and scars are records on the working, not session
     state (production run, 2026-11-29): both restore from the
     stored document on mount. Before this, scars initialised from
     a demo prop the production mount never passes, so every
     remount started scarless and the first work report then
     overwrote the stored record with the empty set. */
  const [disputed, setDisputed] = useState(() => {
    const o = {};
    (Array.isArray(problem.disputes) ? problem.disputes : []).forEach((i) => { o[i] = true; });
    return o;
  });
  const [scars, setScars] = useState(() => [
    ...(demo && demo.scars ? demo.scars : (Array.isArray(problem.scars) ? problem.scars : [])),
  ]);
  const [claimIdx, setClaimIdx] = useState(0);
  const [claimReveal, setClaimReveal] = useState(0);
  const [claimDisputed, setClaimDisputed] = useState(false);
  const [drawn, setDrawn] = useState(0);
  const [breakRevealed, setBreakRevealed] = useState(false);
  const [drawing, setDrawing] = useState(() => (demo && demo.unchecked ? "done" : "drawing"));

  const suspended = Boolean(demo && demo.unchecked);
  const claim = claimCases[claimIdx];

  /* The check runs itself: on load, and again whenever the work
   * changes. There is nothing to press. */
  const results = useMemo(() => {
    if (mode !== "algebra" || suspended) return null;
    const inputs = steps.map((s, i) =>
      createStep({ kind: "algebra line", statement: s.statement, justification: s.justification, position: i + 1 })
    );
    return checkSequence(inputs).results;
  }, [mode, steps, suspended]);

  /* Claim checks run on the server (integration chore, freeze
   * checklist): the endpoint reads the statements store and runs
   * the same checker there, so the evidence rendered below is what
   * the store actually holds for the paper, never fixture data.
   * Until the answer lands, or if it cannot, the claim reads as
   * unchecked and its evidence list is empty. */
  const [claimData, setClaimData] = useState(null);
  useEffect(() => {
    if (mode !== "claim" || suspended) return undefined;
    let cancelled = false;
    setClaimData(null);
    const c = claimCases[claimIdx];
    (async () => {
      try {
        const res = await fetch("/api/stepcheck", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ steps: [{ ...c.step, position: 1 }] }),
        });
        const data = res ? await res.json() : null;
        if (cancelled) return;
        const result = data && Array.isArray(data.results) ? data.results[0] : null;
        const doi = c.step.source ? c.step.source.doi : null;
        const evidence = (data && data.evidence && doi && data.evidence[doi]) || null;
        setClaimData({ result: result || null, evidence, failed: !result });
      } catch {
        if (!cancelled) setClaimData({ result: null, evidence: null, failed: true });
      }
    })();
    return () => { cancelled = true; };
  }, [mode, claimIdx, suspended]);
  const claimResult = claimData ? claimData.result : null;
  const claimEvidence = claimData && claimData.evidence
    ? claimData.evidence
    : { status: "collecting", counts: null, items: [] };

  /* Mends leave scars. When a transition the previous check called
   * broken comes back as anything else, the junction joins the
   * record and stays there. */
  const prevBrokenRef = useRef(null);
  useEffect(() => {
    if (!results) {
      prevBrokenRef.current = null;
      return;
    }
    const broken = [];
    results.forEach((r, i) => {
      if (r.state === "broken") broken.push(i);
    });
    if (prevBrokenRef.current) {
      const prev = prevBrokenRef.current;
      setScars((cur) => {
        const n = nextScars(cur, prev, results);
        return n.length === cur.length && n.every((v, j) => v === cur[j]) ? cur : n;
      });
    }
    prevBrokenRef.current = broken;
  }, [results]);

  /* The host (the desk's derive working view) hears about the work
   * whenever it changes: the steps as written, the check results,
   * and the scar record. It persists the derivation and feeds
   * broken steps into the review ladder from the step history.
   * The surface itself stays a pure working surface. */
  const onWorkRef = useRef(onWork);
  useEffect(() => { onWorkRef.current = onWork; });
  useEffect(() => {
    if (!onWorkRef.current || mode !== "algebra" || problem.form === "chain") return;
    onWorkRef.current({
      title: problem.title,
      form: "algebra",
      steps,
      results,
      states: results ? results.map((r) => ({ state: r.state, reason: r.reason || "" })) : null,
      scars,
      disputes: Object.keys(disputed).filter((k) => disputed[k]).map(Number),
    });
  }, [steps, results, scars, disputed, mode, problem.title]);

  const brokenIdx = results ? results.findIndex((r) => r.state === "broken") : -1;
  const offset = brokenIdx >= 0 ? offsetForResult(results[brokenIdx]) : 0;
  const claimBroken = Boolean(claimResult && claimResult.state === "broken");
  const claimCannot = Boolean(claimResult && claimResult.state === "cannot check");
  const claimOffset = claimBroken ? offsetForResult(claimResult) : 0;

  const segTotal = mode === "algebra" ? steps.length : 1 + claimEvidence.items.length;
  const breakSeg = mode === "algebra" ? (brokenIdx >= 0 ? brokenIdx : null) : claimBroken ? 1 : null;
  const sig = suspended
    ? "off"
    : mode +
      "|" +
      segTotal +
      "|" +
      (mode === "algebra"
        ? results
          ? results.map((r) => r.state + (r.errorKind || "")).join(",")
          : ""
        : claimIdx + (claimResult ? claimResult.state : ""));

  /* The draw. Segments appear one at a time, top to bottom, at
   * reading pace. At the break the draw pauses a beat before the
   * margin speaks and the line steps out of true. Once a draw has
   * completed, later changes land at once and the line moves by
   * its 120ms transition instead: that is the snap of a mend. */
  const completedRef = useRef(false);
  useEffect(() => {
    if (suspended || (mode === "algebra" && !results) || (mode === "claim" && !claimResult)) {
      setDrawn(segTotal);
      setBreakRevealed(true);
      setDrawing("done");
      completedRef.current = true;
      return;
    }
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || completedRef.current) {
      setDrawn(segTotal);
      setBreakRevealed(breakSeg !== null);
      setDrawing("done");
      completedRef.current = true;
      return;
    }
    let cancelled = false;
    let timer = null;
    let d = 0;
    let revealed = breakSeg === null;
    setDrawn(0);
    setBreakRevealed(revealed);
    setDrawing("drawing");
    const stepFn = () => {
      if (cancelled) return;
      if (d >= segTotal) {
        completedRef.current = true;
        setDrawing("done");
        return;
      }
      if (breakSeg !== null && d === breakSeg && !revealed) {
        timer = setTimeout(() => {
          if (cancelled) return;
          revealed = true;
          setBreakRevealed(true);
          d += 1;
          setDrawn(d);
          timer = setTimeout(stepFn, 130);
        }, 80);
        return;
      }
      d += 1;
      setDrawn(d);
      timer = setTimeout(stepFn, 130);
    };
    timer = setTimeout(stepFn, 60);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // The signature carries everything the draw depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const segVisible = (i) => i < drawn && (breakSeg === null || i < breakSeg || breakRevealed);

  const setStepField = (i, field, value) => {
    setSteps((prev) => prev.map((s, j) => (j === i ? { ...s, [field]: value } : s)));
    if (field === "statement") {
      setDisputed((prev) => {
        if (!prev[i]) return prev;
        const next = { ...prev };
        delete next[i];
        return next;
      });
      setReveal((prev) => {
        if (!prev[i]) return prev;
        const next = { ...prev };
        delete next[i];
        return next;
      });
    }
  };

  if (problem && problem.form === "chain" && !demo) {
    return <ChainWorking problem={problem} theme={theme} onWork={onWork} />;
  }

  const disputeAlgebra = (i) => {
    const step = applyResult(
      createStep({ kind: "algebra line", statement: steps[i].statement, justification: steps[i].justification, position: i + 1 }),
      results[i]
    );
    const d = disputeStep(step, "Marked correct at the surface.");
    setDisputed((prev) => ({ ...prev, [i]: d }));
  };

  return (
    <div className="dv" data-theme={theme} data-drawing={drawing}>
      <style>{CSS}</style>
      <div className="dv-wrap">
        <h1>{mode === "algebra" ? problem.title : "Check a claim against its paper"}</h1>
        <p className="dv-purpose">
          {mode === "algebra"
            ? "Write your working one line at a time. Every line is checked against the line above it, and the rule in the margin breaks at the first line that does not follow."
            : "Pick a claim below. The sentences that cite its paper decide whether it stands, and the rule breaks if they contradict it."}
        </p>
        {mode === "algebra" && problem.prompt ? (
          <p className="dv-purpose" style={{ color: "var(--ink)", marginTop: 10 }}>{problem.prompt}</p>
        ) : null}
        {mode === "algebra" && problem.starter ? (
          <p className="dv-note" style={{ marginTop: 10 }}>
            <span className="dv-tag">Starter</span>
            This working was placed here to show the checker at work. Its third line is wrong on purpose. Edit any line and it becomes yours.
          </p>
        ) : null}

        <div className="dv-modes" role="group" aria-label="Checker mode">
          <button type="button" className="dv-mode" aria-pressed={mode === "algebra"} onClick={() => setMode("algebra")}>
            <span className="dv-mode-name"><span className="dv-mode-no">01</span>Algebra steps</span>
            <span className="dv-mode-sub">Each line checked against the one above it.</span>
          </button>
          <button type="button" className="dv-mode" aria-pressed={mode === "claim"} onClick={() => setMode("claim")}>
            <span className="dv-mode-name"><span className="dv-mode-no">02</span>Claim against a paper</span>
            <span className="dv-mode-sub">Read against the sentences that cite its paper.</span>
          </button>
        </div>

        {mode === "algebra" && (
          <>
            <div className="dv-steps">
              {steps.map((s, i) => {
                const r = results ? results[i] : null;
                const isBroken = Boolean(r && r.state === "broken");
                const isCannot = Boolean(r && r.state === "cannot check");
                const shifted = isBroken || (brokenIdx >= 0 && i > brokenIdx);
                const rows = [];
                if (isBroken && breakRevealed) {
                  rows.push(
                    <BreakRow
                      key={"gap" + i}
                      result={r}
                      reveal={reveal[i] || 0}
                      onReveal={() => setReveal((prev) => ({ ...prev, [i]: Math.min(3, (prev[i] || 0) + 1) }))}
                      onDispute={() => disputeAlgebra(i)}
                      disputed={Boolean(disputed[i])}
                      offset={offset}
                    />
                  );
                }
                rows.push(
                  <div className={"dv-row" + (results ? " dv-checked" : "")} key={"row" + i}>
                    <div className="dv-marginsp" />
                    <div
                      className={
                        "dv-rulecell" +
                        (segVisible(i) ? " dv-drawn" : "") +
                        (isCannot ? " dv-dashed" : "")
                      }
                      style={shifted && breakRevealed ? { transform: "translateX(" + offset + "px)" } : undefined}
                    >
                      {scars.includes(i) && <span className="dv-scar" />}
                    </div>
                    <div className="dv-main">
                      <div className="dv-stepline">
                        <span className={"dv-no" + (isBroken ? " dv-broken-no" : "")}>
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <input
                          className="dv-stmt"
                          value={s.statement}
                          aria-label={"Step " + (i + 1) + " statement"}
                          onChange={(e) => setStepField(i, "statement", e.target.value)}
                          spellCheck={false}
                        />
                      </div>
                      <input
                        className="dv-just"
                        value={s.justification}
                        placeholder="The rule or reason for this move"
                        aria-label={"Step " + (i + 1) + " justification"}
                        onChange={(e) => setStepField(i, "justification", e.target.value)}
                        spellCheck={false}
                      />
                      {isCannot && (
                        <p className="dv-note">
                          <span className="dv-tag">Cannot check</span>
                          {r.reason}
                        </p>
                      )}
                    </div>
                  </div>
                );
                return rows;
              })}
            </div>

            <div className="dv-addrow">
              <button
                type="button"
                className="dv-add"
                onClick={() => setSteps((prev) => [...prev, { kind: "algebra line", statement: "", justification: "" }])}
              >
                Add a step
              </button>
            </div>
          </>
        )}

        {mode === "claim" && (
          <>
            <p className="dv-note" style={{ marginTop: 18 }}>
              <span className="dv-tag">Worked examples</span>
              These two claims are examples. To check a claim of your own against its paper, start a claim chain from the foot of this page.
            </p>
            <div className="dv-claims">
              {claimCases.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  className="dv-load"
                  onClick={() => {
                    setClaimIdx(i);
                    setClaimReveal(0);
                    setClaimDisputed(false);
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="dv-steps">
              <div className={"dv-row" + (claimResult ? " dv-checked" : "")}>
                <div className="dv-marginsp" />
                <div
                  className={
                    "dv-rulecell" + (segVisible(0) ? " dv-drawn" : "") + (claimCannot ? " dv-dashed" : "")
                  }
                />
                <div className="dv-main">
                  <div className="dv-stepline">
                    <span className={"dv-no" + (claimBroken ? " dv-broken-no" : "")}>01</span>
                    <span className="dv-stmt-static">{claim.step.statement}</span>
                  </div>
                  <p className="dv-note" style={{ marginTop: 4 }}>
                    Against: {claim.step.source.title}
                  </p>
                  <p className="dv-doi">{claim.step.source.doi}</p>
                  {!claimData && (
                    <p className="dv-note">
                      <span className="dv-tag">Checking</span>
                      Reading the sentences that cite this paper.
                    </p>
                  )}
                  {claimData && claimData.failed && (
                    <p className="dv-note">
                      <span className="dv-tag">Cannot check</span>
                      The check did not come back, so nothing was decided about this claim.
                    </p>
                  )}
                  {claimCannot && (
                    <p className="dv-note">
                      <span className="dv-tag">Cannot check</span>
                      {claimResult.reason}
                    </p>
                  )}
                </div>
              </div>

              {claimBroken && breakRevealed && (
                <BreakRow
                  result={claimResult}
                  reveal={claimReveal}
                  onReveal={() => setClaimReveal((v) => Math.min(3, v + 1))}
                  onDispute={() => {
                    const step = applyResult(createStep({ ...claim.step, position: 1 }), claimResult);
                    disputeStep(step, "Marked correct at the surface.");
                    setClaimDisputed(true);
                  }}
                  disputed={claimDisputed}
                  offset={claimOffset}
                />
              )}

              <div className="dv-evidence">
                {claimEvidence.items.map((item, i) => (
                  <div className={"dv-evrow" + (claimResult ? " dv-checked" : "")} key={i}>
                    <div className="dv-marginsp" />
                    <div
                      className={"dv-rulecell" + (segVisible(i + 1) ? " dv-drawn" : "")}
                      style={claimBroken && breakRevealed ? { transform: "translateX(" + claimOffset + "px)" } : undefined}
                    />
                    <div className="dv-evmain">
                      <p className="dv-sentence">{item.sentence}</p>
                      <p className="dv-evmeta">
                        <span
                          className={
                            "dv-stance " +
                            (item.stance === "contradicting"
                              ? "dv-stance-contra"
                              : item.stance === "supporting"
                                ? "dv-stance-support"
                                : "dv-stance-mention")
                          }
                        >
                          {item.stance}
                        </span>
                        {"  ·  "}
                        {item.citing.title}, {item.citing.year} · {item.citing.doi}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

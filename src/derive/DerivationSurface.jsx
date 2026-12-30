import React, { useEffect, useMemo, useRef, useState } from "react";
import "../design/tokens.css";
import { Icon } from "../designSystem.jsx";
import {
  createStep,
  applyResult,
  checkSequence,
  disputeStep,
} from "../../functions/lib/stepcheck.mjs";
import { plantedProblem, claimCases } from "./deriveFixture.js";
import { offsetForResult, faultSentence, nextScars, unverifiedAfterBreak } from "./brokenLine.mjs";
import { propagateChain } from "./propagate.mjs";
import * as deriveStore from "./deriveStore.js";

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
 *
 * Checker door wave, 2026-11-29: the surface names itself. The
 * owner, phone in hand on the live site, reported the checker had
 * no icon and no clear way to use it. The icon half is the glyph
 * drawn in designSystem.jsx; this half is the way in. An eyebrow
 * at the head of every working carries that glyph and the words
 * Step checker, the name the sidebar, the palette, and the desk
 * all use, because the page opened on a problem title and never
 * said where the reader was. The starter working offers its two
 * starts at the head of the page, in the same words the foot of
 * the page uses, instead of only below the whole working. A blank
 * working says its lines are waiting, holds the cursor in the
 * first line, and the first line says what goes in it. The claim
 * form says in one line that its lines are the reader's to write
 * over, because it opens filled with the worked example and read
 * as a result. Nothing about the checking changed.
 */

const CSS = `
.dv{
  --ink:var(--bl-ink); --ink-soft:var(--bl-ink-2); --ink-faint:var(--bl-ink-2);
  --hairline:#e3dccb; --card:#fffdf8; --card2:#f7f2e7; --edge:#ddd3bd;
  --accent:#8a6618; --rust:#b45a32; --sage:#5f7350; --gold:#8a6618;
  --font:var(--bl-font-ui); --serif:var(--bl-font-display); --mono:var(--bl-font-mono);
  background:var(--bl-ground-bg); color:var(--ink); font-family:var(--font);
  font-size:16px; line-height:1.55; min-height:100vh;
}
.dv[data-theme="dark"]{
  --ink:#f3efe7; --ink-soft:#b8b0a0; --ink-faint:#8f8674;
  --hairline:#2e2820; --card:#171410; --card2:#131109; --edge:#3a332a;
  --accent:#c89a3a; --rust:#d98a5f; --sage:#9db38a; --gold:#c89a3a;
  background:
    radial-gradient(ellipse 90% 46% at 50% -6%, rgba(232,201,140,0.14), rgba(232,201,140,0) 68%),
    #0a0908;
}
.dv *{box-sizing:border-box}
.dv .dv-wrap{max-width:960px;margin:0 auto;padding:44px 32px 140px}
.dv .dv-eyebrow{display:flex;align-items:center;gap:9px;font-size:12.5px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--gold);margin:0 0 14px}
.dv .dv-startrow{display:flex;gap:12px;margin-top:16px;flex-wrap:wrap}
.dv h1{font-family:var(--serif);font-size:40px;line-height:1.12;font-weight:500;margin:0}
.dv .dv-purpose{font-size:17px;line-height:1.55;color:var(--ink-soft);margin:14px 0 0;max-width:62ch}
.dv .dv-modes{display:flex;gap:22px;margin:20px 0 4px}
.dv button{font-family:inherit;font-size:15px;background:none;border:none;color:var(--ink);cursor:pointer;padding:0}
.dv .dv-mode{display:flex;flex-direction:column;gap:5px;text-align:left;background:transparent;border:0;border-bottom:2px solid transparent;border-radius:0;padding:8px 2px;min-height:44px;opacity:.55}
.dv .dv-mode-name{font-size:15.5px;font-weight:500;color:var(--ink-soft)}
.dv .dv-mode-no{margin-right:10px;color:var(--ink-faint);font-size:13px}
.dv .dv-mode[aria-pressed="true"]{background:transparent;border-bottom-color:var(--gold);opacity:1}
.dv .dv-mode[aria-pressed="true"] .dv-mode-name{color:var(--ink)}
.dv .dv-mode[aria-pressed="true"] .dv-mode-no{color:var(--gold)}
.dv .dv-mode-sub{font-size:14px;line-height:1.45;color:var(--ink-soft)}
.dv .dv-claims{display:flex;gap:12px;margin:16px 0 4px;flex-wrap:wrap}
.dv .dv-load{font-size:14.5px;font-weight:500;color:var(--ink);border:1px solid var(--edge);border-radius:999px;padding:10px 18px;min-height:44px;background:var(--card)}
.dv .dv-steps{margin-top:22px;background:var(--card);border:1px solid var(--hairline);border-radius:18px;padding:8px 20px}
.dv .dv-row{display:flex;align-items:stretch}
.dv .dv-marginsp{flex:0 0 210px;padding:20px 18px 16px 0;display:flex;flex-direction:column}
.dv .dv-rulecell{flex:none;width:26px;position:relative;transition:transform 120ms linear}
.dv .dv-rulecell::before{content:"";position:absolute;left:12px;top:0;bottom:0;width:2px;background:var(--edge);border-radius:2px;
  transform:scaleY(0);transform-origin:top center;transition:transform 120ms linear}
.dv .dv-rulecell.dv-drawn::before{transform:scaleY(1)}
.dv .dv-checked .dv-rulecell::before{background:var(--gold)}
.dv .dv-broken-row{background:rgba(217,138,95,0.09);border-radius:14px;margin:6px -10px;padding:0 10px}
.dv .dv-broken-row .dv-rulecell::before{background:var(--rust)}
.dv .dv-unverified .dv-no{color:var(--ink-faint)}
.dv .dv-steptools{display:flex;gap:18px;margin-top:4px}
.dv .dv-remove{font-size:13.5px;color:var(--ink-faint);text-decoration:underline;text-underline-offset:3px;padding:6px 0;min-height:44px;display:inline-flex;align-items:center}
.dv .dv-rulecell.dv-dashed::before{width:0;background:none;border-left:2px dashed var(--ink-faint)}
.dv .dv-rulecell.dv-gapcell::before{display:none}
.dv .dv-scar{position:absolute;left:2px;top:2px;width:22px;height:5px;border-radius:3px;background:var(--gold)}
.dv .dv-gapcap{position:absolute;left:12px;width:2px;height:12px;background:var(--rust);transition:transform 120ms linear}
.dv .dv-gapcap.dv-top{top:0}
.dv .dv-gapcap.dv-bottom{bottom:0}
.dv .dv-main{flex:1;min-width:0;padding:18px 0 16px 18px;border-bottom:1px solid var(--hairline)}
.dv .dv-row:last-child .dv-main{border-bottom:none}
.dv .dv-stepline{display:flex;align-items:baseline;gap:14px}
.dv .dv-no{font-family:var(--mono);font-size:13px;color:var(--ink-faint);flex:none;width:28px}
.dv .dv-supported .dv-no{color:var(--sage)}
.dv .dv-broken-no{color:var(--rust) !important}
.dv input.dv-stmt{flex:1;min-width:0;font-family:var(--mono);font-size:18px;color:var(--ink);
  background:transparent;border:none;outline:none;padding:4px 0;min-height:36px;
  box-shadow:inset 0 -1px 0 var(--edge)}
.dv textarea.dv-stmt{flex:1;min-width:0;font-family:var(--mono);font-size:18px;color:var(--ink);
  background:transparent;border:none;outline:none;padding:4px 0;resize:none;overflow:hidden;field-sizing:content;
  box-shadow:inset 0 -1px 0 var(--edge)}
.dv input.dv-stmt:focus,.dv textarea.dv-stmt:focus{box-shadow:inset 0 -2px 0 var(--gold)}
.dv input.dv-stmt::placeholder,.dv textarea.dv-stmt::placeholder{color:var(--ink-faint)}
.dv .dv-stmt-static{flex:1;font-family:var(--mono);font-size:18px;padding:2px 0}
.dv input.dv-just,.dv textarea.dv-just{width:100%;font-family:var(--font);font-size:14.5px;color:var(--ink-soft);
  background:transparent;border:none;outline:none;padding:2px 0 0;min-height:36px;
  box-shadow:inset 0 -1px 0 var(--edge)}
.dv textarea.dv-just{resize:none;overflow:hidden;field-sizing:content;line-height:1.5}
.dv input.dv-just::placeholder,.dv textarea.dv-just::placeholder{color:var(--ink-faint)}
.dv .dv-note{font-size:15px;color:var(--ink-soft);margin-top:8px;max-width:64ch;line-height:1.55}
.dv .dv-supportednote{margin-top:6px}
.dv .dv-supportednote .dv-tag{color:var(--sage)}
.dv .dv-checkagain{font-size:14px;font-weight:500;color:var(--gold);border:1px solid var(--gold);border-radius:999px;padding:9px 16px;min-height:44px;margin-left:12px;vertical-align:middle}
.dv .dv-restson{display:flex;flex-direction:column;gap:4px;margin-top:8px;font-size:13.5px;color:var(--ink-soft)}
.dv .dv-restson select{font-family:inherit;font-size:14px;color:var(--ink);background:var(--card);border:1px solid var(--edge);border-radius:10px;padding:8px 10px;min-height:44px;max-width:100%}
.dv .dv-evmeta a{color:var(--gold);text-underline-offset:3px}
.dv .dv-note .dv-tag{font-size:11.5px;font-weight:500;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);margin-right:10px}
.dv .dv-fieldlabel{font-size:11.5px;font-weight:500;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);margin:16px 0 2px 42px}
.dv .dv-fieldlabel:first-child{margin-top:2px}
.dv .dv-breakrow{display:flex;align-items:stretch;flex-wrap:wrap;background:rgba(217,138,95,0.09);border:1px solid rgba(217,138,95,0.35);border-radius:14px;margin:12px -10px;padding:4px 10px}
.dv .dv-breaknote{flex:1 1 260px;order:2;padding:14px 18px 16px 8px}
.dv .dv-breakrow .dv-rulecell{order:1}
.dv .dv-breakmain{flex:1 1 260px;order:3;padding:14px 8px 16px 18px}
.dv .dv-breakmain:empty{padding:0;flex:0 0 0}
.dv .dv-nova{font-size:11.5px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:var(--gold);margin:0 0 6px}
.dv .dv-fault{font-size:17px;font-weight:500;color:var(--rust);margin:0 0 12px;line-height:1.45}
.dv .dv-disputednote{font-size:14.5px;color:var(--ink-soft);margin:0}
.dv .dv-gapactions{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.dv .dv-hintbtn{font-size:14px;font-weight:500;color:var(--gold);border:1px solid var(--gold);border-radius:999px;padding:9px 16px;min-height:42px}
.dv .dv-disputebtn{font-size:14px;color:var(--ink-soft);border:1px solid var(--edge);border-radius:999px;padding:9px 16px;min-height:42px}
.dv .dv-tutor{max-width:64ch}
.dv .dv-tutor .dv-q{font-family:var(--serif);font-size:19px;font-weight:500;margin:0 0 8px;line-height:1.4}
.dv .dv-tutor p{font-size:16px;margin:0 0 8px;color:var(--ink);line-height:1.55}
.dv .dv-tutor .dv-lab{font-size:11.5px;font-weight:500;letter-spacing:.12em;text-transform:uppercase;color:var(--gold);margin:14px 0 4px}
.dv .dv-addrow{margin-top:16px}
.dv .dv-add{width:100%;font-size:15px;font-weight:500;color:var(--gold);background:var(--card);border:1px solid var(--edge);border-radius:14px;padding:15px;min-height:52px}
.dv .dv-evidence{margin-top:6px}
.dv .dv-evrow{display:flex;align-items:stretch}
.dv .dv-evmain{flex:1;min-width:0;padding:15px 0 15px 18px;border-bottom:1px solid var(--hairline)}
.dv .dv-sentence{font-family:var(--serif);font-size:17px;line-height:1.55;margin:0;max-width:66ch}
.dv .dv-evmeta{font-size:13.5px;color:var(--ink-soft);margin-top:6px;line-height:1.5}
.dv .dv-stance{font-size:11.5px;font-weight:500;letter-spacing:.1em;text-transform:uppercase}
.dv .dv-stance-contra{color:var(--rust)}
.dv .dv-stance-support{color:var(--sage)}
.dv .dv-stance-mention{color:var(--ink-soft)}
.dv .dv-doi{font-family:var(--mono);font-size:13px;color:var(--ink-soft);margin-top:2px}
@media (prefers-reduced-motion: reduce){
  .dv .dv-rulecell,.dv .dv-rulecell::before,.dv .dv-gapcap{transition:none}
}
@media (max-width:700px){
  .dv .dv-marginsp{display:none}
  .dv .dv-row{flex-wrap:wrap}
  .dv .dv-row .dv-rulecell{order:1}
  .dv .dv-row .dv-main{order:2}
  .dv .dv-marginsp.dv-margin-meta{display:flex;flex:1 1 100%;order:3;padding:2px 0 10px 44px}
  /* The step reason belongs to its step (next7 lane D, Dec 22
     2026). The margin column wrapped under the whole step on
     the phone, so the reason sat under Remove and read as
     part of the step below. The main column releases its
     children and the reason orders over the tools. */
  .dv .dv-row.dv-algebra-row{border-bottom:1px solid var(--hairline);padding-bottom:8px}
  .dv .dv-row.dv-algebra-row:last-child{border-bottom:none}
  .dv .dv-algebra-row .dv-main{display:contents}
  .dv .dv-algebra-row .dv-stepline{order:2;flex:1 1 calc(100% - 26px);min-width:0;padding:18px 0 0 18px}
  .dv .dv-algebra-row .dv-note{order:3;flex:1 1 100%;margin:8px 0 0 44px}
  .dv .dv-algebra-row .dv-margin-meta{order:4;padding:6px 0 0 44px}
  .dv .dv-algebra-row .dv-steptools{order:5;flex:1 1 100%;margin:2px 0 0 44px}
  /* The chain row gets the same ordering (next8 lane D, Dec 22
     2026). Kind and Rests on wrapped under Remove there, so they
     read as part of the step below. Statement lines lead, verdict
     notes follow, the margin meta stands over the tools. */
  .dv .dv-row.dv-chain-row{border-bottom:1px solid var(--hairline);padding-bottom:8px}
  .dv .dv-row.dv-chain-row:last-child{border-bottom:none}
  .dv .dv-chain-row .dv-main{display:contents}
  .dv .dv-chain-row .dv-main>.dv-stepline{order:2;flex:1 1 calc(100% - 26px);min-width:0;padding:18px 0 0 18px}
  .dv .dv-chain-row .dv-main>.dv-stepline:not(:first-child){padding-top:4px}
  .dv .dv-chain-row .dv-main>.dv-note{order:2;flex:1 1 100%;margin:8px 0 0 44px}
  .dv .dv-chain-row .dv-main>.dv-note.dv-verdictnote{order:3}
  .dv .dv-chain-row .dv-margin-meta{order:4;padding:6px 0 0 44px}
  .dv .dv-chain-row .dv-steptools{order:5;flex:1 1 100%;margin:2px 0 0 44px}
  .dv .dv-breakrow .dv-rulecell{display:none}
  .dv .dv-breaknote{order:1;flex:1 1 100%;padding:14px 8px 4px}
  .dv .dv-breakmain{order:2;flex:1 1 100%;padding:6px 8px 14px}
}
@media (max-width:560px){
  .dv .dv-wrap{padding:62px 16px 130px}
  .dv .dv-eyebrow{margin-bottom:8px}
  .dv .dv-marginsp.dv-margin-meta{padding-left:40px}
  .dv .dv-algebra-row .dv-stepline{padding-left:12px}
  .dv .dv-algebra-row .dv-note{margin-left:38px}
  .dv .dv-algebra-row .dv-margin-meta{padding-left:38px}
  .dv .dv-algebra-row .dv-steptools{margin-left:38px}
  .dv .dv-chain-row .dv-main>.dv-stepline{padding-left:12px}
  .dv .dv-chain-row .dv-main>.dv-note{margin-left:38px}
  .dv .dv-chain-row .dv-margin-meta{padding-left:38px}
  .dv .dv-chain-row .dv-steptools{margin-left:38px}
  .dv h1{font-size:31px}
  .dv .dv-purpose{font-size:15.5px;margin-top:10px}
  .dv .dv-modes{gap:10px;margin-top:8px}
  .dv .dv-mode{padding:10px 12px;border-radius:14px}
  .dv .dv-mode-name{font-size:14.5px}
  .dv .dv-mode-no{margin:0 8px 0 0}
  .dv .dv-mode-sub{font-size:13px}
  .dv .dv-startrow{flex-wrap:nowrap;gap:8px;margin-top:8px}
  .dv .dv-load{font-size:13px;padding:9px 11px;white-space:nowrap}
  .dv .dv-steps{padding:6px 14px;border-radius:16px;margin-top:10px}
  .dv .dv-main{padding-left:12px}
  .dv .dv-evmain{padding-left:12px}
  .dv input.dv-stmt,.dv textarea.dv-stmt,.dv .dv-stmt-static{font-size:17px}
  .dv input.dv-just{font-size:14.5px}
}
`;

/* The surface's name, worn at the head of every working
 * (checker door wave, 2026-11-29): the checker glyph and the
 * words Step checker, the name every door into this surface
 * uses. The workings name their problems in the heading; this
 * line names the place. */
function CheckerEyebrow() {
  return (
    <p className="dv-eyebrow">
      <Icon name="stepcheck" size={17} />
      <span>Step checker</span>
    </p>
  );
}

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
        <p className="dv-nova">Nova</p>
        <p className="dv-fault" aria-live="polite">{faultSentence(result)}</p>
        {disputed ? (
          <p className="dv-disputednote">Disputed. The dispute stays on this working and nothing else happens.</p>
        ) : (
          <div className="dv-gapactions">
            {card && reveal < 3 && (
              <button type="button" className="dv-hintbtn" onClick={onReveal}>
                {reveal === 0 ? "Show a hint" : reveal === 1 ? "Why is it wrong" : "What is the next move"}
              </button>
            )}
            <button type="button" className="dv-disputebtn" onClick={onDispute}>
              Dispute this check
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

/* The endpoint keys evidence by the normalized DOI, so the typed
 * DOI is normalized the same way before the lookup. A pasted
 * doi.org link, capitals, a doi: prefix, surrounding spaces, or a
 * trailing full stop all find the same evidence as the bare DOI.
 * This mirrors normalizeDoi in functions/lib/statements.js. */
/* Client caps, mirroring the store caps in deriveStore.js: a
 * working holds 200 steps and a statement holds 4000 characters.
 * A paste past either cap is cut with a plain note on the page,
 * never silently, and a long line never asks for a wall of rows. */
const STEP_CAP = 200;
const STATEMENT_CAP = 4000;
const DOI_CAP = 300;
function cappedText(value, cap) {
  return String(value || "").slice(0, cap);
}
function statementRows(text) {
  return Math.min(8, Math.max(1, Math.ceil(String(text || "").length / 60)));
}

/* A cut is never silent (afternoon wave, 2026-12-15). maxLength
 * stops typing at the cap and trims a paste down to it before
 * onChange can see the extra text, so a claim or chain field cut
 * that way said nothing. The cut is caught on the way in instead,
 * at paste and beforeinput, where the incoming text is still
 * visible, and the field shows a plain note naming the limit, the
 * same register as the step paste cut note. The caps do not move. */
function cutNoteText(cap) {
  return "That text was longer than " + cap + " characters, so only the first " + cap + " were kept.";
}
function inputExceedsCap(current, inserted, cap, selStart, selEnd) {
  const length = String(current || "").length;
  const start = selStart == null ? length : selStart;
  const end = selEnd == null ? start : selEnd;
  return length - Math.max(0, end - start) + String(inserted || "").length > cap;
}
function beforeInputText(e) {
  const native = e.nativeEvent || e;
  if (native.data) return native.data;
  if (native.dataTransfer) {
    try { return native.dataTransfer.getData("text"); } catch { return ""; }
  }
  return "";
}
function cutHandlers(current, cap, setNote) {
  const check = (inserted, el) => {
    if (inputExceedsCap(current, inserted, cap, el.selectionStart, el.selectionEnd)) {
      setNote(cutNoteText(cap));
    }
  };
  return {
    onPaste: (e) => check(e.clipboardData ? e.clipboardData.getData("text") : "", e.currentTarget),
    onBeforeInput: (e) => check(beforeInputText(e), e.currentTarget),
    onDrop: (e) => check(e.dataTransfer ? e.dataTransfer.getData("text") : "", e.currentTarget),
  };
}

/* The canonical DOI rule, the same in every copy: trim outer
 * spaces, strip a doi: prefix or a doi.org link prefix, cut any
 * query or fragment from a link, decode percent encoded
 * characters once, refuse any space left inside, require the
 * 10.<digits>/<suffix> shape with a suffix still standing after
 * trailing citation punctuation is trimmed, and lowercase. A
 * closing parenthesis that balances an opening one stays. An
 * unbalanced one at the end is citation punctuation and goes. */
function normalizeDoiForLookup(raw) {
  let d = typeof raw === "string" ? raw.trim() : "";
  d = d.replace(/^doi:\s*/i, "");
  if (d.startsWith("(") && d.includes(")")) d = d.slice(1).trim();
  d = d.replace(/^doi:\s*/i, "");
  const link = /^(?:https?:\/\/)?(?:www\.)?(?:dx\.)?doi\.org\//i;
  if (link.test(d)) {
    d = d.replace(link, "");
    const cut = d.search(/[?#]/);
    if (cut >= 0) d = d.slice(0, cut);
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
  const match = /^10\.\d{4,9}\/(.+)$/.exec(d);
  return match && match[1] ? d.toLowerCase() : null;
}

/* The denominator the endpoint already returns: how many citing
 * sentences are held, from how many citing papers, out of how
 * many citations Semantic Scholar lists. Counts alone read as
 * the whole reception of a paper. This line names the slice. */
function evidenceDenominatorText(evidence) {
  const ev = evidence || {};
  const kept = Number(ev.kept) || 0;
  const citingPapers = Number(ev.citingPapers) || 0;
  const totalCitations = Number(ev.totalCitations) || 0;
  if (kept <= 0 && citingPapers <= 0 && totalCitations <= 0) return "";
  let text = kept > 0
    ? kept + (kept === 1 ? " sentence" : " sentences") + " held"
    : "Sentences held";
  if (citingPapers > 0) {
    text += " from " + citingPapers + (citingPapers === 1 ? " citing paper" : " citing papers");
  }
  if (totalCitations > 0) {
    text += ", of " + totalCitations + (totalCitations === 1 ? " citation" : " citations") +
      " Semantic Scholar lists for this paper";
  }
  return text + ".";
}

/* The evidence list is one page of the held set. When the page
 * is shorter than the set, the line under the list says so, the
 * same words the statements panel uses. */
function showingFirstText(evidence) {
  const ev = evidence || {};
  const kept = Number(ev.kept) || 0;
  const shown = Array.isArray(ev.items) ? ev.items.length : 0;
  if (shown <= 0 || shown >= kept) return "";
  return "Showing the first " + shown + " of " + kept + " sentences held.";
}

function EvidenceShowingFirst({ evidence }) {
  const text = showingFirstText(evidence);
  if (!text) return null;
  return (
    <p className="dv-note">
      <span className="dv-tag">Evidence</span>
      {text}
    </p>
  );
}

/* The example reason never becomes the reader reason, and a
 * reason the reader wrote never vanishes under an edit. The
 * reason clears on a claim or paper edit only while it still
 * reads exactly as the loaded example read. */
function shouldClearJustification(current, loadedExample) {
  return Boolean(loadedExample) && String(current || "") === loadedExample;
}

/* Evening wave Dec 19 2026 helpers. Each one is pure, so the pin
 * suite can extract and run it against the shipped words. */

/* A save result only speaks when it is explicit. False, or an
 * object saying not ok or not saved, is a failure. Silence from
 * a store shape that returns nothing proves nothing. */
export function saveResultFailed(result) {
  if (result === false) return true;
  if (result && typeof result === "object") {
    return result.ok === false || result.saved === false;
  }
  return false;
}

/* The claim form store contract from the sibling store lane:
 * saveClaimForm(form), loadClaimForm(), and clearClaimForm(),
 * each returning a save result where a write happens. The names
 * are read through a guarded adapter, so a tree where the store
 * half has not landed yet keeps working and claims no keeping it
 * did not do. The coordinator reconciles the exact names. */
function normalizeClaimForm(raw) {
  let form = raw;
  if (form && typeof form === "object" && !Array.isArray(form)) {
    if (form.claimForm && typeof form.claimForm === "object") form = form.claimForm;
    else if (form.form && typeof form.form === "object") form = form.form;
  }
  if (!form || typeof form !== "object" || Array.isArray(form)) return null;
  const source = form.source && typeof form.source === "object" ? form.source : {};
  const statement = typeof form.statement === "string" ? form.statement : null;
  const justification = typeof form.justification === "string" ? form.justification : "";
  const doi = typeof form.doi === "string" ? form.doi
    : typeof source.doi === "string" ? source.doi : null;
  const title = typeof form.title === "string" ? form.title
    : typeof source.title === "string" ? source.title : "";
  if (statement === null || doi === null) return null;
  return {
    statement: statement.slice(0, 4000),
    justification: justification.slice(0, 4000),
    doi: doi.slice(0, 300),
    title: title.slice(0, 4000),
  };
}
function loadStoredClaimForm() {
  if (typeof deriveStore.loadClaimForm !== "function") return null;
  try {
    return normalizeClaimForm(deriveStore.loadClaimForm());
  } catch {
    return null;
  }
}
function saveStoredClaimForm(form) {
  if (typeof deriveStore.saveClaimForm !== "function") return null;
  try {
    return deriveStore.saveClaimForm({
      statement: form.statement,
      justification: form.justification || "",
      doi: form.doi,
      title: form.title || "",
    });
  } catch {
    return false;
  }
}
function clearStoredClaimForm() {
  if (typeof deriveStore.clearClaimForm !== "function") return null;
  try {
    return deriveStore.clearClaimForm();
  } catch {
    return false;
  }
}
/* The form reads as an example while its claim and paper still
 * match a worked example. Editing either one makes it the reader
 * own form, whatever the reason field holds. */
function isExampleClaimForm(form, cases) {
  if (!form || !Array.isArray(cases)) return false;
  return cases.some((c) => c && c.step &&
    form.statement === c.step.statement &&
    form.doi === (c.step.source ? c.step.source.doi : "") &&
    (form.justification || "") === (c.step.justification || ""));
}

/* The supported word stands alone on later lines. The first line
 * is taken as given, and that truth is shown in its own reason
 * instead of wearing the same quiet word as a checked line. */
function supportedNoteText(result) {
  if (!result || result.state !== "supported") return "";
  const reason = typeof result.reason === "string" ? result.reason : "";
  if (result.rule === "starting line taken as given" || /taken as given/.test(reason)) {
    return reason;
  }
  return "";
}

/* What a chain line can rest on: nothing yet, or a line above
 * it. A support that a move left below the line stays in the
 * list, named by its place, so the reader can see the strand
 * and pick a line above instead. */
function restsOnOptions(steps, index) {
  const list = Array.isArray(steps) ? steps : [];
  const current = list[index] && Array.isArray(list[index].restsOn)
    ? list[index].restsOn[0] : null;
  const options = [{ value: "", label: "Nothing yet" }];
  list.forEach((step, j) => {
    if (!step || j === index) return;
    if (j > index && step.id !== current) return;
    const kind = step.kind === "claim" ? "the claim"
      : step.kind === "note" ? "the note" : "the step";
    options.push({
      value: step.id,
      label: "Step " + (j + 1) + ", " + kind + (j > index ? ", below this line" : ""),
    });
  });
  if (current && !list.some((step) => step && step.id === current)) {
    options.push({ value: current, label: "A line that is gone" });
  }
  return options;
}
function applyRestsOn(steps, index, targetId) {
  const list = Array.isArray(steps) ? steps : [];
  return list.map((step, j) => (j === index
    ? { ...step, restsOn: targetId ? [targetId] : [] }
    : step));
}
/* A claim added back goes above the lines, so every line can
 * rest on it through the picker. */
function withAddedClaim(steps, id) {
  const list = Array.isArray(steps) ? steps : [];
  return [
    {
      id,
      kind: "claim",
      statement: "",
      justification: "",
      source: { doi: "", title: "" },
      restsOn: [],
    },
    ...list,
  ];
}

/* Why a claim check did not come back, in the words the answer
 * itself gives. A rate limit and an offline browser are not a
 * server failure and are not named as one. */
function claimFailureKind(status, data, online) {
  const code = data && typeof data === "object"
    ? data.code || (data.error && typeof data.error === "object" ? data.error.code : "")
    : "";
  if (status === 429 || code === "rate_limited") return "rate limit";
  if (online === false) return "offline";
  return "failed";
}
function claimFailureText(kind) {
  if (kind === "rate limit") {
    return "Too many checks were asked for just now, so nothing was decided about this claim. This check runs again on its own.";
  }
  if (kind === "offline") {
    return "You are offline, so nothing was decided about this claim. When you are back online, check again.";
  }
  return "The check did not come back, so nothing was decided about this claim.";
}
function browserOnline() {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/* The evidence note when the DOI cannot be read yet. An empty
 * field is named as empty, not as an incomplete DOI. */
function evidenceDoiNoteText(doi) {
  if (!String(doi || "").trim()) {
    return "Add the paper DOI and the evidence can be collected.";
  }
  if (!normalizeDoiForLookup(doi)) {
    return "No evidence can be collected until the DOI is complete.";
  }
  return "";
}
/* A citing DOI that reads as a DOI links to its paper. One that
 * does not read stays plain text, never a guessed link. */
function citingDoiHref(item) {
  const raw = item && item.citing ? item.citing.doi : "";
  const doi = normalizeDoiForLookup(raw);
  return doi ? "https://doi.org/" + doi : null;
}
function citingMetaWithoutDoi(item) {
  const citing = (item && item.citing) || {};
  const present = (v) => v != null && String(v).trim() !== "";
  let text = "";
  if (present(citing.title)) text += citing.title;
  if (present(citing.year)) text += (text ? ", " : "") + citing.year;
  return text;
}

/* One plain note when this browser would not keep the working.
 * It stands on every mode, chain included, and says what to do. */
function SaveFailedNote({ failed }) {
  if (!failed) return null;
  return (
    <p className="dv-note" role="status" style={{ marginTop: 12 }}>
      <span className="dv-tag">Saving</span>
      This browser would not keep this working. Copy your steps somewhere safe before you leave this page.
    </p>
  );
}

/* The denominator under a claim verdict (panel wave, 2026-11-29).
 * A verdict without its counts reads as a selected quote wall:
 * the claim surfaces now state what the store holds for the
 * paper, stance by stance, and name the collecting state plainly
 * when nothing is held yet. The counts are the endpoint's, over
 * the full stored set, never the page's own arithmetic. */
function EvidenceCounts({ data, evidence, doi, onCheckAgain = null }) {
  if (doi !== undefined && evidenceDoiNoteText(doi)) {
    return (
      <p className="dv-note dv-verdictnote">
        <span className="dv-tag">Evidence</span>
        {evidenceDoiNoteText(doi)}
      </p>
    );
  }
  if (!data || data.failed) return null;
  const ev = evidence || { status: "collecting", counts: null, items: [] };
  const denominator = evidenceDenominatorText(ev);
  let text;
  if (ev.counts) {
    const total = ev.counts.supporting + ev.counts.contradicting + ev.counts.mentioning;
    text =
      (denominator || total + (total === 1 ? " sentence" : " sentences") +
        " from papers that cite this one.") +
      " " + ev.counts.supporting + " support this paper. " +
      ev.counts.contradicting + " go against it. " + ev.counts.mentioning + " only mention it.";
    if (ev.status === "collecting") text += " More are still being collected.";
    text += " The checker has not compared the words of your claim with the paper.";
  } else if (ev.status === "empty") {
    text = "No sentences from citing papers yet. This paper has been read, and none were found.";
    if (denominator) text += " " + denominator;
  } else if (ev.status === "unavailable") {
    text = "No sentences from citing papers yet. This paper cannot be read yet.";
    if (denominator) text += " " + denominator;
  } else {
    text = "No sentences from citing papers yet. They are still being collected.";
    if (denominator) text += " " + denominator;
  }
  return (
    <p className="dv-note dv-verdictnote">
      <span className="dv-tag">Evidence</span>
      {text}
      {onCheckAgain && ev.status === "collecting" ? (
        <button type="button" className="dv-checkagain" onClick={onCheckAgain}>Check again</button>
      ) : null}
    </p>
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
function ChainWorking({ problem, theme = "light", onWork = null, saveFailed = false }) {
  const [steps, setSteps] = useState(() => problem.steps.map((s) => ({ ...s })));
  /* The loaded example reason, when this working opened as the
   * starter example. A stored working carries the reader reason,
   * so nothing there counts as example text. A starter reopened
   * after the reader wrote their own reason keeps that reason
   * too, because it no longer matches a known example. */
  const exampleJustificationRef = useRef((() => {
    if (!problem.starter) return "";
    const claim = problem.steps.find((s) => s.kind === "claim");
    const loaded = claim ? claim.justification || "" : "";
    return claimCases.some((c) => (c.step.justification || "") === loaded) ? loaded : "";
  })());
  const [cutNotes, setCutNotes] = useState({});
  const [claimDataStored, setClaimData] = useState(null);
  const [chainRetry, setChainRetry] = useState(0);
  const [scars, setScars] = useState(() => (Array.isArray(problem.scars) ? [...problem.scars] : []));
  const [disputed, setDisputed] = useState(() => {
    const o = {};
    (Array.isArray(problem.disputes) ? problem.disputes : []).forEach((i) => { o[i] = true; });
    return o;
  });
  const claimIdx = steps.findIndex((s) => s.kind === "claim");
  const claimStep = claimIdx >= 0 ? steps[claimIdx] : null;
  const claimKey = claimStep
    ? claimStep.statement + "|" + (claimStep.source ? claimStep.source.doi : "") + "|" + (claimStep.justification || "")
    : "";
  /* A verdict belongs to the exact claim, paper, and reason it
     was checked under. The moment any of those changes, the old
     verdict stops driving the page, even before the next check
     comes back. */
  const claimData = claimDataStored && claimDataStored.key === claimKey ? claimDataStored : null;

  useEffect(() => {
    if (!claimStep) return undefined;
    let cancelled = false;
    let timer = null;
    let tries = 0;
    const key = claimKey;
    /* A first check against a paper the store does not hold yet
     * answers collecting while ingestion runs off path, and a
     * failed request answers nothing at all. Both used to dead
     * end until the reader edited the claim. Mirror the
     * statements panel cadence: poll twice more at a slow
     * interval under the same key, stop on settle, and let the
     * cleanup stop everything when the key changes. */
    const load = async () => {
      let failed = false;
      let failureKind = "";
      let evidence = null;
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
        const data = res ? await res.json().catch(() => null) : null;
        if (cancelled) return;
        const result = data && Array.isArray(data.results) ? data.results[0] : null;
        const doi = normalizeDoiForLookup(claimStep.source ? claimStep.source.doi : null);
        evidence = (data && data.evidence && doi && data.evidence[doi]) || null;
        failed = !result;
        if (failed) failureKind = claimFailureKind(res ? res.status : 0, data, browserOnline());
        setClaimData({ key, result: result || null, evidence, failed, failureKind });
      } catch {
        if (cancelled) return;
        failed = true;
        failureKind = claimFailureKind(0, null, browserOnline());
        setClaimData({ key, result: null, evidence: null, failed: true, failureKind });
      }
      const collecting = Boolean(evidence && evidence.status === "collecting");
      /* A rate limit waits longer and still runs again on its
       * own. An offline browser cannot, so it stays plain. */
      const mayPoll = failureKind !== "offline";
      if (!cancelled && mayPoll && (collecting || failed) && tries < 2) {
        tries += 1;
        timer = setTimeout(load, failureKind === "rate limit" ? 60000 : 25000);
      }
    };
    timer = setTimeout(load, 700);
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
    // The claim key carries everything the check depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claimKey, chainRetry]);

  const claimResult = claimStep && claimData ? claimData.result : null;
  const claimEvidence = claimStep && claimData && claimData.evidence
    ? claimData.evidence
    : { status: "collecting", counts: null, items: [] };
  const chainCollecting = Boolean(claimStep && claimData && !claimData.failed &&
    claimEvidence.status === "collecting");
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
    /* The steps save right away, but the states ride only once a
       claim verdict has actually landed. Before that, and when
       the check fails to come back, the chain reads cannot check
       because nothing has been read yet, and folding that as a
       check result would overwrite the stored states and history
       on a mere open (evening wave Dec 15, hunter item 1). The
       store also refuses to close a ladder record without a
       supported verdict, so this is the second lock, not the
       only one. A working with no claim step has no verdict to
       wait for and reports its states as they stand. */
    const verdictLanded = !claimStep || Boolean(claimData && claimData.result);
    onWorkRef.current({
      title: problem.title,
      form: "chain",
      steps,
      states: verdictLanded ? states.map((st, i) => ({
        state: st.state,
        reason: st.reason,
        fault: st.state === "broken" && steps[i] && steps[i].kind === "claim"
          ? "The citing papers go against this paper."
          : "",
        inheritedFrom: st.inheritedFrom,
      })) : null,
      scars,
      disputes: Object.keys(disputed).filter((k) => disputed[k]).map(Number),
    });
  }, [steps, states, scars, disputed, problem.title, claimStep, claimData]);

  const setCutNote = (key, note) => {
    setCutNotes((prev) => (prev[key] === note ? prev : { ...prev, [key]: note }));
  };
  const clearCutNote = (key) => {
    setCutNotes((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };
  const setStepField = (i, field, value) => {
    const capped = cappedText(value, STATEMENT_CAP);
    if (capped.length < STATEMENT_CAP && field === "statement") clearCutNote(i + ":statement");
    if (capped.length < STATEMENT_CAP && field === "justification") clearCutNote(i + ":justification");
    const isClaim = steps[i] && steps[i].kind === "claim";
    const statementChanged = field === "statement" && steps[i] && capped !== steps[i].statement;
    if (isClaim && (statementChanged || field === "justification")) setClaimData(null);
    if (statementChanged) {
      setDisputed((prev) => {
        if (!prev[i]) return prev;
        const next = { ...prev };
        delete next[i];
        return next;
      });
    }
    setSteps((prev) => prev.map((s, j) => {
      if (j !== i) return s;
      /* A new claim does not inherit the example reason. It is
         cleared the moment the words change, and the field below
         is where the reader writes their own. A reason the
         reader wrote stays through the edit. */
      if (isClaim && statementChanged &&
          shouldClearJustification(s.justification, exampleJustificationRef.current)) {
        return { ...s, statement: capped, justification: "" };
      }
      return { ...s, [field]: capped };
    }));
  };
  const setClaimDoi = (value) => {
    const capped = cappedText(value, DOI_CAP);
    if (capped.length < DOI_CAP) clearCutNote(claimIdx + ":doi");
    const doiChanged = claimStep && capped !== (claimStep.source ? claimStep.source.doi : "");
    if (doiChanged) setClaimData(null);
    /* The dispute belonged to the old paper. A new paper gets a
     * fresh check, the same rule a statement edit follows. */
    if (doiChanged) {
      setDisputed((prev) => {
        if (!prev[claimIdx]) return prev;
        const next = { ...prev };
        delete next[claimIdx];
        return next;
      });
    }
    setSteps((prev) => prev.map((s, j) => (j === claimIdx
      ? {
          ...s,
          source: { doi: capped, title: "" },
          ...(doiChanged && shouldClearJustification(s.justification, exampleJustificationRef.current)
            ? { justification: "" }
            : {}),
        }
      : s)));
  };

  /* Step tools, the same set algebra mode offers (wave five,
   * 2026-12-07): remove, add, and reorder. Edges ride on step
   * ids, so a reorder keeps them and a removal drops the edges
   * that pointed at the removed step. Records keyed by position
   * move with their lines, the way algebra mode shifts them. */
  const removeChainStep = (i) => {
    const removedId = steps[i] ? steps[i].id : null;
    setSteps((prev) =>
      prev
        .filter((_, j) => j !== i)
        .map((s) => ({
          ...s,
          restsOn: Array.isArray(s.restsOn) ? s.restsOn.filter((id) => id !== removedId) : s.restsOn,
        }))
    );
    const shift = (obj) => {
      const next = {};
      for (const k of Object.keys(obj || {})) {
        const n = Number(k);
        if (n < i) next[n] = obj[k];
        else if (n > i) next[n - 1] = obj[k];
      }
      return next;
    };
    setDisputed((prev) => shift(prev));
    setScars((cur) => cur.filter((s) => s !== i).map((s) => (s > i ? s - 1 : s)));
    /* The previous broken set is positional too. Shift it with
       the lines, or a break that only moved up a row reads as
       mended and earns a scar it never earned. */
    if (prevBrokenRef.current) {
      prevBrokenRef.current = prevBrokenRef.current
        .filter((n) => n !== i)
        .map((n) => (n > i ? n - 1 : n));
    }
    setCutNotes({});
  };
  const moveChainStep = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= steps.length) return;
    setSteps((prev) => {
      const next = [...prev];
      const t = next[i];
      next[i] = next[j];
      next[j] = t;
      return next;
    });
    const swap = (obj) => {
      const next = { ...(obj || {}) };
      const a = next[i];
      const b = next[j];
      if (b === undefined) delete next[i];
      else next[i] = b;
      if (a === undefined) delete next[j];
      else next[j] = a;
      return next;
    };
    setDisputed((prev) => swap(prev));
    setScars((cur) => cur.map((s) => (s === i ? j : s === j ? i : s)));
    if (prevBrokenRef.current) {
      prevBrokenRef.current = prevBrokenRef.current.map((n) => (n === i ? j : n === j ? i : n));
    }
    setCutNotes({});
  };
  const addChainStep = () => {
    if (steps.length >= STEP_CAP) return;
    setSteps((prev) => prev.length >= STEP_CAP ? prev : [
      ...prev,
      {
        id: "chainstep" + Date.now().toString(36) + prev.length,
        kind: "worked step",
        statement: "",
        justification: "",
        restsOn: prev.length ? [prev[prev.length - 1].id] : [],
      },
    ]);
  };

  const addClaimBack = () => {
    if (claimStep || steps.length >= STEP_CAP) return;
    const id = "chainclaim" + Date.now().toString(36) + steps.length;
    setSteps((prev) => (prev.some((s) => s.kind === "claim") || prev.length >= STEP_CAP
      ? prev
      : withAddedClaim(prev, id)));
    /* Positional records move down with their lines. */
    const shiftUp = (obj) => {
      const next = {};
      for (const k of Object.keys(obj || {})) next[Number(k) + 1] = obj[k];
      return next;
    };
    setDisputed((prev) => shiftUp(prev));
    setScars((cur) => cur.map((n) => n + 1));
    if (prevBrokenRef.current) {
      prevBrokenRef.current = prevBrokenRef.current.map((n) => n + 1);
    }
    setCutNotes({});
  };

  const firstBroken = states.findIndex((st) => st.state === "broken");
  const shiftOffset = firstBroken >= 0 ? states[firstBroken].offset : 0;
  const kindLabel = (s) => (s.kind === "claim" ? "Claim" : s.kind === "note" ? "Note" : "Step");

  return (
    <div className="dv" data-theme={theme}>
      <style>{CSS}</style>
      <div className="dv-wrap">
        <CheckerEyebrow />
        <h1>{problem.title}</h1>
        <p className="dv-purpose">
          One claim, and the steps built on it. The paper under the claim is checked against what other papers say about it. If that count goes against the paper, the steps built on it are marked too.
        </p>
        {problem.starter ? (
          <p className="dv-note" style={{ marginTop: 10 }}>
            <span className="dv-tag">Example</span>
            This is an example. Every step on it is yours to change, including the claim and its paper.
          </p>
        ) : null}
        <SaveFailedNote failed={saveFailed} />

        <div className="dv-steps">
          {steps.map((s, i) => {
            const st = states[i];
            const isBroken = st.state === "broken";
            const isCannot = st.state === "cannot check";
            const isSupported = st.state === "supported";
            const shifted = firstBroken >= 0 && i > firstBroken;
            const rows = [];
            rows.push(
              <div className={"dv-row dv-chain-row dv-checked" + (isSupported ? " dv-supported" : "") + (isBroken ? " dv-broken-row" : "")} key={"row" + i}>
                <div className="dv-marginsp dv-margin-meta">
                  <p className="dv-note" style={{ marginTop: 0 }}>
                    <span className="dv-tag">{kindLabel(s)}</span>
                  </p>
                  {s.kind !== "claim" && (
                    <label className="dv-restson">
                      <span>Rests on</span>
                      <select
                        aria-label={"What step " + (i + 1) + " rests on"}
                        value={Array.isArray(s.restsOn) && s.restsOn.length ? s.restsOn[0] : ""}
                        onChange={(e) => setSteps((prev) => applyRestsOn(prev, i, e.target.value))}
                      >
                        {restsOnOptions(steps, i).map((option) => (
                          <option key={option.value || "nothing"} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <div
                  className={"dv-rulecell dv-drawn" + (isCannot ? " dv-dashed" : "")}
                  style={shifted ? { transform: "translateX(" + shiftOffset + "px)" } : undefined}
                >
                  {scars.includes(i) && <span className="dv-scar" />}
                </div>
                <div className="dv-main">
                  <div className="dv-stepline">
                    <span className={"dv-no" + (isBroken ? " dv-broken-no" : "")}>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <textarea
                      className="dv-stmt"
                      rows={statementRows(s.statement)}
                      style={s.kind === "note" ? { fontFamily: "var(--font)", fontSize: 17, lineHeight: 1.5 } : { lineHeight: 1.5 }}
                      value={s.statement}
                      maxLength={STATEMENT_CAP}
                      aria-label={kindLabel(s) + " text"}
                      onChange={(e) => setStepField(i, "statement", e.target.value)}
                      {...cutHandlers(s.statement, STATEMENT_CAP, (note) => setCutNote(i + ":statement", note))}
                      spellCheck={false}
                    />
                  </div>
                  {cutNotes[i + ":statement"] && (
                    <p className="dv-note" role="status">
                      <span className="dv-tag">Limit</span>
                      {cutNotes[i + ":statement"]}
                    </p>
                  )}
                  {s.kind === "claim" && (
                    <>
                      {s.source && s.source.title ? (
                        <p className="dv-note" style={{ marginTop: 4 }}>Paper: {s.source.title}</p>
                      ) : null}
                      <div className="dv-stepline" style={{ marginTop: 4 }}>
                        <span className="dv-no" aria-hidden="true" />
                        <textarea
                          className="dv-stmt"
                          rows={1}
                          style={{ fontSize: 16, overflowWrap: "anywhere" }}
                          value={s.source ? s.source.doi : ""}
                          maxLength={DOI_CAP}
                          aria-label="Paper DOI"
                          placeholder="Paper DOI"
                          onChange={(e) => setClaimDoi(e.target.value)}
                          {...cutHandlers(s.source ? s.source.doi : "", DOI_CAP, (note) => setCutNote(i + ":doi", note))}
                          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                          spellCheck={false}
                        />
                      </div>
                      {cutNotes[i + ":doi"] && (
                        <p className="dv-note" role="status">
                          <span className="dv-tag">Limit</span>
                          {cutNotes[i + ":doi"]}
                        </p>
                      )}
                      <div className="dv-stepline" style={{ marginTop: 4 }}>
                        <span className="dv-no" aria-hidden="true" />
                        <textarea
                          className="dv-just"
                          rows={1}
                          value={s.justification || ""}
                          maxLength={STATEMENT_CAP}
                          aria-label="Claim justification"
                          placeholder="Why you believe this claim"
                          onChange={(e) => setStepField(i, "justification", e.target.value)}
                          {...cutHandlers(s.justification || "", STATEMENT_CAP, (note) => setCutNote(i + ":justification", note))}
                          spellCheck={false}
                        />
                      </div>
                      {cutNotes[i + ":justification"] && (
                        <p className="dv-note" role="status">
                          <span className="dv-tag">Limit</span>
                          {cutNotes[i + ":justification"]}
                        </p>
                      )}
                    </>
                  )}
                  {s.kind === "claim" && claimData === null && (
                    <p className="dv-note dv-verdictnote">
                      <span className="dv-tag">Checking</span>
                      Reading what other papers say about this paper.
                    </p>
                  )}
                  {s.kind === "claim" && claimData && claimData.failed && (
                    <p className="dv-note dv-verdictnote" aria-live="polite">
                      <span className="dv-tag">Cannot check</span>
                      {claimFailureText(claimData.failureKind)}
                      <button type="button" className="dv-checkagain" onClick={() => setChainRetry((n) => n + 1)}>Check again</button>
                    </p>
                  )}
                  {isCannot && !(s.kind === "claim" && claimData && claimData.failed) && (
                    <p className="dv-note dv-verdictnote" aria-live="polite">
                      <span className="dv-tag">Cannot check</span>
                      {st.reason}
                    </p>
                  )}
                  {st.state === "supported" && (
                    <p className="dv-note dv-supportednote dv-verdictnote">
                      <span className="dv-tag">Supported</span>
                      {st.reason}
                    </p>
                  )}
                  {s.kind === "claim" && (
                    <EvidenceCounts data={claimData} evidence={claimEvidence} doi={claimStep ? (claimStep.source ? claimStep.source.doi : "") : undefined} onCheckAgain={chainCollecting ? () => setChainRetry((n) => n + 1) : null} />
                  )}
                  <div className="dv-steptools">
                    {i > 0 && (
                      <button
                        type="button"
                        className="dv-remove"
                        aria-label={"Move step " + (i + 1) + " up"}
                        onClick={() => moveChainStep(i, -1)}
                      >
                        Move up
                      </button>
                    )}
                    {i < steps.length - 1 && (
                      <button
                        type="button"
                        className="dv-remove"
                        aria-label={"Move step " + (i + 1) + " down"}
                        onClick={() => moveChainStep(i, 1)}
                      >
                        Move down
                      </button>
                    )}
                    {steps.length > 1 && (
                      <button
                        type="button"
                        className="dv-remove"
                        aria-label={"Remove step " + (i + 1)}
                        onClick={() => removeChainStep(i)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
            if (isBroken) {
              rows.push(
                <div className="dv-breakrow" key={"gap" + i}>
                  <div className="dv-breaknote">
                    <p className="dv-nova">Nova</p>
                    <p className="dv-fault" aria-live="polite">{st.reason}</p>
                    {disputed[i] ? (
                      <p className="dv-disputednote">Disputed. The dispute stays on this working and nothing else happens.</p>
                    ) : (
                      <div className="dv-gapactions">
                        <button
                          type="button"
                          className="dv-disputebtn"
                          onClick={() => setDisputed((prev) => ({ ...prev, [i]: true }))}
                        >
                          Dispute this check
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

        <div className="dv-addrow">
          <button type="button" className="dv-add" onClick={addChainStep}>
            Add a step
          </button>
          {!claimStep && (
            <button type="button" className="dv-add" style={{ marginTop: 10 }} onClick={addClaimBack}>
              Add a claim
            </button>
          )}
        </div>
        {steps.length >= STEP_CAP && (
          <p className="dv-note">
            <span className="dv-tag">Steps</span>
            This working holds 200 steps, which is the most it can hold.
          </p>
        )}

        {claimEvidence.items.length > 0 && (
          <>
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
                    {citingMetaWithoutDoi(item) || "Citing paper details not recorded."}
                    {item.citing && item.citing.doi ? (
                      <>
                        {"  ·  "}
                        {citingDoiHref(item) ? (
                          <a href={citingDoiHref(item)} target="_blank" rel="noreferrer">{item.citing.doi}</a>
                        ) : item.citing.doi}
                      </>
                    ) : null}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <EvidenceShowingFirst evidence={claimEvidence} />
          </>
        )}
      </div>
    </div>
  );
}

export default function DerivationSurface({ problem = plantedProblem, demo = null, theme = "light", onWork = null, onMode = null, onStartBlank = null, onStartChain = null, saveFailed = false }) {
  const [mode, setMode] = useState(demo && demo.mode ? demo.mode : "algebra");
  /* The host hears which mode the surface is in (wave five,
   * 2026-12-07): the foot of the page offers "Mark these steps
   * done" only in algebra mode, and the mode lives here. */
  const onModeRef = useRef(onMode);
  useEffect(() => { onModeRef.current = onMode; });
  useEffect(() => {
    if (onModeRef.current) onModeRef.current(mode);
  }, [mode]);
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
  /* Claim mode's primary flow is the reader's own claim and the
   * paper it came from (panel wave, 2026-11-29). The form opens
   * holding the first worked example so the surface is never
   * blank, and every field is editable: what is checked is what
   * stands in the form, read live through the endpoint. The two
   * canned claims survive only as labeled examples that load
   * into this form. */
  /* The reader own claim form comes back on mount when the store
   * holds one (evening wave Dec 19 2026, hunter item H3). The
   * sugar example is only the opening form when nothing of the
   * reader own is kept. */
  const [initialClaimForm] = useState(() => {
    if (!demo) {
      const stored = loadStoredClaimForm();
      if (stored) return stored;
    }
    return {
      statement: claimCases[0].step.statement,
      justification: claimCases[0].step.justification || "",
      doi: claimCases[0].step.source.doi,
      title: claimCases[0].step.source.title || "",
    };
  });
  const [claimForm, setClaimForm] = useState(initialClaimForm);
  /* The untouched example does not check itself (lane C next
     Dec 22). Opening claim mode fired a check on words the
     reader never typed, and a failed return read Cannot check
     at a stranger. Typing, or loading an example on purpose,
     arms the check. A restored form of their own checks at
     once, since it is not the example. */
  const [claimTouched, setClaimTouched] = useState(false);
  const [claimSaveFailed, setClaimSaveFailed] = useState(false);
  /* The reason the loaded example brought with it. Editing the
   * claim or the paper clears the reason only while it still
   * reads as that example. A reason the reader wrote stays. A
   * restored form brings no example reason with it. */
  const loadedExampleJustificationRef = useRef(
    isExampleClaimForm(initialClaimForm, claimCases)
      ? initialClaimForm.justification || ""
      : ""
  );
  const claimReadsAsExample = isExampleClaimForm(claimForm, claimCases);
  /* Reader words are kept as they are written. The example
   * itself is never saved as reader work, so loading an example
   * and leaving returns to the example, not to a kept copy of
   * it. A refused save is named on the surface. */
  useEffect(() => {
    if (demo) return;
    if (isExampleClaimForm(claimForm, claimCases)) return;
    const result = saveStoredClaimForm(claimForm);
    if (saveResultFailed(result)) setClaimSaveFailed(true);
    else if (result === true || (result && (result.ok === true || result.saved === true))) {
      setClaimSaveFailed(false);
    }
  }, [claimForm, demo]);
  const [pasteNote, setPasteNote] = useState("");
  const [claimCutNotes, setClaimCutNotes] = useState({});
  const [claimReveal, setClaimReveal] = useState(0);
  const [claimDisputed, setClaimDisputed] = useState(false);
  const [drawn, setDrawn] = useState(0);
  const [breakRevealed, setBreakRevealed] = useState(false);
  const [drawing, setDrawing] = useState(() => (demo && demo.unchecked ? "done" : "drawing"));

  const suspended = Boolean(demo && demo.unchecked);

  /* The check runs itself: on load, and again whenever the work
   * changes. There is nothing to press. */
  const results = useMemo(() => {
    if (mode !== "algebra" || suspended) return null;
    const inputs = steps.map((s, i) =>
      createStep({ kind: "algebra line", statement: s.statement, justification: s.justification, position: i + 1 })
    );
    return checkSequence(inputs).results;
  }, [mode, steps, suspended]);

  /* What the working may claim from those results (panel wave,
   * 2026-11-29): the checker judges each line against the line
   * above it, so a line under a break can pass locally while
   * resting on a disowned result. Downstream of the first break
   * the surface shows unverified, and the work report carries
   * the same states, so the store, the ladder, and the desk all
   * inherit the honest reading instead of the local pass. */
  const displayStates = useMemo(
    () => (results ? unverifiedAfterBreak(results) : null),
    [results]
  );

  /* A blank working (checker door wave, 2026-11-29): every line
   * empty and not the starter. It gets a waiting first line and
   * one line of its own at the head, so the opening state reads
   * as a place to write rather than an empty page. */
  const isBlankWorking = !problem.starter && steps.length > 0 &&
    steps.every((s) => !String(s.statement || "").trim());

  /* Claim checks run on the server (integration chore, freeze
   * checklist): the endpoint reads the statements store and runs
   * the same checker there, so the evidence rendered below is what
   * the store actually holds for the paper, never fixture data.
   * The check follows the form: it reruns, debounced, whenever the
   * claim or its paper changes. Until the answer lands, or if it
   * cannot, the claim reads as unchecked and its evidence list is
   * empty. */
  const [claimDataStored, setClaimData] = useState(null);
  const [claimRetry, setClaimRetry] = useState(0);
  const claimKey = claimForm.statement + "|" + claimForm.doi + "|" + (claimForm.justification || "");
  /* Same rule as the chain claim. A verdict is tagged with the
     claim, paper, and reason it belongs to, and an edit leaves
     the old verdict behind at once. */
  const claimData = claimDataStored && claimDataStored.key === claimKey ? claimDataStored : null;
  useEffect(() => {
    if (mode !== "claim" || suspended || (claimReadsAsExample && !claimTouched)) return undefined;
    let cancelled = false;
    let timer = null;
    let tries = 0;
    setClaimData(null);
    const form = claimForm;
    const key = claimKey;
    /* Same bounded poll as the chain claim above, on the
     * statements panel cadence: while the evidence is still
     * collecting, or the request failed, ask twice more at a
     * slow interval under the same key. Settled evidence stops
     * the poll, and the cleanup stops it when the key changes. */
    const load = async () => {
      let failed = false;
      let failureKind = "";
      let evidence = null;
      try {
        const res = await fetch("/api/stepcheck", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            steps: [{
              kind: "claim against a paper",
              statement: form.statement,
              justification: form.justification || "",
              source: { doi: form.doi, title: form.title || "" },
              position: 1,
            }],
          }),
        });
        const data = res ? await res.json().catch(() => null) : null;
        if (cancelled) return;
        const result = data && Array.isArray(data.results) ? data.results[0] : null;
        const doi = normalizeDoiForLookup(form.doi);
        evidence = (data && data.evidence && doi && data.evidence[doi]) || null;
        failed = !result;
        if (failed) failureKind = claimFailureKind(res ? res.status : 0, data, browserOnline());
        setClaimData({ key, result: result || null, evidence, failed, failureKind });
      } catch {
        if (cancelled) return;
        failed = true;
        failureKind = claimFailureKind(0, null, browserOnline());
        setClaimData({ key, result: null, evidence: null, failed: true, failureKind });
      }
      const collecting = Boolean(evidence && evidence.status === "collecting");
      const mayPoll = failureKind !== "offline";
      if (!cancelled && mayPoll && (collecting || failed) && tries < 2) {
        tries += 1;
        timer = setTimeout(load, failureKind === "rate limit" ? 60000 : 25000);
      }
    };
    timer = setTimeout(load, 700);
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
    // The claim key carries everything the check depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, claimKey, suspended, claimRetry, claimReadsAsExample, claimTouched]);
  const claimResult = claimData ? claimData.result : null;
  const claimEvidence = claimData && claimData.evidence
    ? claimData.evidence
    : { status: "collecting", counts: null, items: [] };
  const claimCollecting = Boolean(claimData && !claimData.failed &&
    claimEvidence.status === "collecting");

  /* Mends leave scars. When a transition the previous check called
   * broken comes back supported, the junction joins the record
   * and stays there. Cannot check earns nothing. */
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
      states: results
        ? results.map((r, i) => ({
            state: displayStates[i].state,
            reason: displayStates[i].reason || "",
            fault: r.state === "broken" ? faultSentence(r) : "",
          }))
        : null,
      scars,
      disputes: Object.keys(disputed).filter((k) => disputed[k]).map(Number),
    });
  }, [steps, results, displayStates, scars, disputed, mode, problem.title]);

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
        : claimKey + (claimResult ? claimResult.state : ""));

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
    const capped = cappedText(value, STATEMENT_CAP);
    setSteps((prev) => prev.map((s, j) => (j === i ? { ...s, [field]: capped } : s)));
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

  /* Removing a step (panel wave, 2026-11-29): the sequence
   * rechecks itself on the next render, because the check runs
   * on every change. Records keyed by position move with their
   * lines: a scar or dispute below the removed step shifts up
   * one, and the removed step's own record goes with it. */
  const removeStep = (i) => {
    setSteps((prev) => prev.filter((_, j) => j !== i));
    const shift = (obj) => {
      const next = {};
      for (const k of Object.keys(obj || {})) {
        const n = Number(k);
        if (n < i) next[n] = obj[k];
        else if (n > i) next[n - 1] = obj[k];
      }
      return next;
    };
    setDisputed((prev) => shift(prev));
    setReveal((prev) => shift(prev));
    setScars((cur) => cur.filter((s) => s !== i).map((s) => (s > i ? s - 1 : s)));
    if (prevBrokenRef.current) {
      prevBrokenRef.current = prevBrokenRef.current
        .filter((n) => n !== i)
        .map((n) => (n > i ? n - 1 : n));
    }
  };

  /* Paste is a primary way in (panel wave, 2026-11-29): pasted
   * working lands one step per line. The first pasted line takes
   * the step pasted into, the rest become steps under it, and a
   * single line paste falls through to the ordinary behavior. */
  const pasteSteps = (e, i) => {
    const text = e.clipboardData ? e.clipboardData.getData("text") : "";
    if (!text) return;
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    if (lines.length < 2) {
      if (text.length <= STATEMENT_CAP) { setPasteNote(""); return; }
      e.preventDefault();
      setStepField(i, "statement", cappedText(lines[0] || text.trim(), STATEMENT_CAP));
      setPasteNote("That line was longer than 4000 characters, so only the first 4000 were kept.");
      return;
    }
    e.preventDefault();
    const room = Math.max(0, STEP_CAP - (steps.length - 1));
    const kept = lines.slice(0, room);
    const shortened = kept.some((l) => l.length > STATEMENT_CAP);
    const capped = kept.map((l) => l.slice(0, STATEMENT_CAP));
    const notes = [];
    if (kept.length < lines.length) {
      notes.push(kept.length === 0
        ? "No pasted lines were kept. A working holds 200 steps at most."
        : kept.length === 1
          ? "Only the first pasted line was kept. A working holds 200 steps at most."
          : "Only the first " + kept.length + " pasted lines were kept. A working holds 200 steps at most.");
    }
    if (shortened) notes.push("Lines longer than 4000 characters were shortened to 4000.");
    setPasteNote(notes.join(" "));
    if (!capped.length) return;
    /* Positional records move with their lines. Lines below the
       paste point shift down by the lines inserted under it.
       The pasted over line is a new line, so its scar, dispute,
       reveal, previous break, and justification do not carry
       onto words they never belonged to. A first pasted line
       that matches the line already there keeps its records. */
    const inserted = capped.length - 1;
    const sameFirst = Boolean(steps[i]) && capped[0] === steps[i].statement;
    const shiftPositions = (list) => (list || [])
      .filter((n) => n < i || n > i || sameFirst)
      .map((n) => (n > i ? n + inserted : n));
    const shiftRecord = (obj) => {
      const next = {};
      for (const k of Object.keys(obj || {})) {
        const n = Number(k);
        if (n < i || (n === i && sameFirst)) next[n] = obj[k];
        else if (n > i) next[n + inserted] = obj[k];
      }
      return next;
    };
    setScars((cur) => shiftPositions(cur));
    setDisputed((prev) => shiftRecord(prev));
    setReveal((prev) => shiftRecord(prev));
    if (prevBrokenRef.current) {
      prevBrokenRef.current = shiftPositions(prevBrokenRef.current);
    }
    setSteps((prev) => {
      const roomNow = Math.max(0, STEP_CAP - (prev.length - 1));
      const use = capped.slice(0, roomNow);
      if (!use.length || !prev[i]) return prev;
      return [
        ...prev.slice(0, i),
        {
          ...prev[i],
          statement: use[0],
          justification: use[0] === prev[i].statement ? prev[i].justification : "",
        },
        ...use.slice(1).map((statement) => ({ kind: "algebra line", statement, justification: "" })),
        ...prev.slice(i + 1),
      ];
    });
  };

  const setClaimCutNote = (field, note) => {
    setClaimCutNotes((prev) => (prev[field] === note ? prev : { ...prev, [field]: note }));
  };
  const setClaimField = (field, value) => {
    setClaimTouched(true);
    const cap = field === "doi" ? DOI_CAP : STATEMENT_CAP;
    const capped = cappedText(value, cap);
    if (capped.length < cap) {
      setClaimCutNotes((prev) => {
        if (!prev[field]) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (field === "statement" || field === "doi" || field === "justification") setClaimData(null);
    setClaimForm((prev) => {
      const changed = capped !== prev[field];
      return {
        ...prev,
        [field]: capped,
        ...(field === "doi" ? { title: "" } : {}),
        /* The example reason never becomes the reader reason for
           a claim or a paper they typed over it. A reason the
           reader wrote stays through the edit. */
        ...((field === "statement" || field === "doi") && changed &&
            shouldClearJustification(prev.justification, loadedExampleJustificationRef.current)
          ? { justification: "" }
          : {}),
      };
    });
    setClaimReveal(0);
    setClaimDisputed(false);
  };
  const loadExample = (c) => {
    setClaimTouched(true);
    /* Loading an example is one of the two moments the kept
     * claim form clears. Starting over is the other. */
    if (!demo && saveResultFailed(clearStoredClaimForm())) setClaimSaveFailed(true);
    loadedExampleJustificationRef.current = c.step.justification || "";
    setClaimData(null);
    setClaimForm({
      statement: c.step.statement,
      justification: c.step.justification || "",
      doi: c.step.source.doi,
      title: c.step.source.title || "",
    });
    setClaimCutNotes({});
    setClaimReveal(0);
    setClaimDisputed(false);
  };

  if (problem && problem.form === "chain" && !demo) {
    return <ChainWorking problem={problem} theme={theme} onWork={onWork} saveFailed={saveFailed || claimSaveFailed} />;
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
        <CheckerEyebrow />
        <h1>{mode === "algebra" ? problem.title : "Check a claim against its paper"}</h1>
        {/* Steps lead (next4 lane C, Dec 22 2026). The head was
            a wall at y 494 on a phone before step 1: two
            explainer lines, the story, an example note, two
            start buttons, mode tabs. One purpose line now
            carries the example fact, the story stays because
            the steps rest on it, and the starts stand under
            the mode tabs. */}
        <p className="dv-purpose">
          {mode === "algebra"
            ? problem.starter
              ? "Example. Step 3 is wrong on purpose."
              : "Type your steps, one per line."
            : "Type a claim and the paper it came from."}
        </p>
        <SaveFailedNote failed={saveFailed || claimSaveFailed} />
        {mode === "algebra" && problem.prompt ? (
          <p className="dv-purpose" style={{ color: "var(--ink)", marginTop: 10 }}>{problem.prompt}</p>
        ) : null}
        {mode === "algebra" && isBlankWorking ? (
          <p className="dv-note" style={{ marginTop: 10 }}>
            <span className="dv-tag">Your steps</span>
            Your steps are waiting. One per line.
          </p>
        ) : null}

        <div className="dv-modes" role="group" aria-label="Checker mode">
          <button type="button" className="dv-mode" aria-pressed={mode === "algebra"} onClick={() => setMode("algebra")}>
            <span className="dv-mode-name"><span className="dv-mode-no">01</span>Algebra steps</span>
                      </button>
          <button type="button" className="dv-mode" aria-pressed={mode === "claim"} onClick={() => setMode("claim")}>
            <span className="dv-mode-name"><span className="dv-mode-no">02</span>Check a claim</span>
                      </button>
        </div>

        {/* Cold demo next5 Dec 22: the starts waited below four
            steps at y 1519, so a stranger who wanted their own
            steps scrolled past the whole example to find the
            door. They stand under the mode tabs now, one phone
            line, and step 1 still lands on the first screen. */}
        {mode === "algebra" && problem.starter && (onStartBlank || onStartChain) ? (
          <div className="dv-startrow">
            {onStartBlank ? (
              <button type="button" className="dv-load" onClick={onStartBlank}>
                Start blank steps
              </button>
            ) : null}
            {onStartChain ? (
              <button type="button" className="dv-load" onClick={onStartChain}>
                Start from a claim
              </button>
            ) : null}
          </div>
        ) : null}

        {mode === "algebra" && (
          <>
            {pasteNote && (
              <p className="dv-note" style={{ marginTop: 10 }}>
                <span className="dv-tag">Paste</span>
                {pasteNote}
              </p>
            )}
            <div className="dv-steps">
              {steps.map((s, i) => {
                const r = results ? results[i] : null;
                /* The first break is the working's break. Every
                 * line under it renders unverified, whatever its
                 * local check says (panel wave, 2026-11-29). */
                const isBroken = i === brokenIdx;
                const isUnverified = brokenIdx >= 0 && i > brokenIdx && !(r && r.state === "unchecked");
                const isCannot = Boolean(r && r.state === "cannot check") && !isUnverified;
                const isSupported = Boolean(r && r.state === "supported") && !isUnverified && !isBroken;
                const shifted = isBroken || isUnverified;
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
                  <div
                    className={
                      "dv-row dv-algebra-row" + (results ? " dv-checked" : "") +
                      (isSupported ? " dv-supported" : "") +
                      (isBroken ? " dv-broken-row" : "") +
                      (isUnverified ? " dv-unverified" : "")
                    }
                    key={"row" + i}
                  >
                    <div className="dv-marginsp dv-margin-meta">
                      <textarea
                        className="dv-just"
                        rows={1}
                        value={s.justification}
                        maxLength={STATEMENT_CAP}
                        placeholder="Reason beside this step"
                        aria-label={"Step " + (i + 1) + " justification"}
                        onChange={(e) => setStepField(i, "justification", e.target.value)}
                        spellCheck={false}
                      />
                    </div>
                    <div
                      className={
                        "dv-rulecell" +
                        (segVisible(i) ? " dv-drawn" : "") +
                        (isCannot || isUnverified ? " dv-dashed" : "")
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
                          maxLength={STATEMENT_CAP}
                          aria-label={"Step " + (i + 1) + " statement"}
                          placeholder={s.statement ? undefined : i === 0 ? "Type a step, or paste your steps" : "Type a step"}
                          autoFocus={isBlankWorking && i === 0}
                          onChange={(e) => setStepField(i, "statement", e.target.value)}
                          onPaste={(e) => pasteSteps(e, i)}
                          spellCheck={false}
                        />
                      </div>
                      {isUnverified && displayStates && (
                        <p className="dv-note">
                          <span className="dv-tag">Unverified</span>
                          {displayStates[i].reason}
                        </p>
                      )}
                      {isCannot && (
                        <p className="dv-note" aria-live="polite">
                          <span className="dv-tag">Cannot check</span>
                          {r.reason}
                        </p>
                      )}
                      {isSupported && (
                        <p className="dv-note dv-supportednote">
                          <span className="dv-tag">Supported</span>
                          {supportedNoteText(r)}
                        </p>
                      )}
                      {steps.length > 1 && (
                        <div className="dv-steptools">
                          <button
                            type="button"
                            className="dv-remove"
                            aria-label={"Remove step " + (i + 1)}
                            onClick={() => removeStep(i)}
                          >
                            Remove
                          </button>
                        </div>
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
                onClick={() => setSteps((prev) => prev.length >= STEP_CAP ? prev : [...prev, { kind: "algebra line", statement: "", justification: "" }])}
              >
                Add a step
              </button>
            </div>
            {steps.length >= STEP_CAP && (
              <p className="dv-note">
                <span className="dv-tag">Steps</span>
                This working holds 200 steps, which is the most it can hold.
              </p>
            )}
          </>
        )}

        {mode === "claim" && (
          <>
            <p className="dv-note" style={{ marginTop: 18 }}>
              <span className="dv-tag">Your claim</span>
              {claimReadsAsExample
                ? "Example. Type yours over it."
                : "Your claim and its paper."}
            </p>
            {/* Cold demo next6 Dec 22: the example claim sat
                filled in with no verdict and no way to run
                it. The only trigger was tapping the same
                example again below the fold, and a button
                under the form still sat under the tab bar
                at 320. It stands over the form, where a
                stranger lands, and marks the form touched,
                which is what starts the check. */}
            {claimReadsAsExample && !claimTouched && (
              <div style={{ marginTop: 12 }}>
                <button type="button" className="dv-load" onClick={() => setClaimTouched(true)}>
                  Check this example
                </button>
              </div>
            )}
            <div className="dv-steps">
              <div className={"dv-row" + (claimResult ? " dv-checked" : "") + (claimResult && claimResult.state === "supported" ? " dv-supported" : "") + (claimBroken ? " dv-broken-row" : "")}>
                <div className="dv-marginsp" />
                <div
                  className={
                    "dv-rulecell" + (segVisible(0) ? " dv-drawn" : "") + (claimCannot ? " dv-dashed" : "")
                  }
                />
                <div className="dv-main">
                  <div className="dv-fieldlabel">Claim</div>
                  <div className="dv-stepline">
                    <span className={"dv-no" + (claimBroken ? " dv-broken-no" : "")}>01</span>
                    <textarea
                      className="dv-stmt"
                      rows={statementRows(claimForm.statement)}
                      style={{ lineHeight: 1.5 }}
                      value={claimForm.statement}
                      maxLength={STATEMENT_CAP}
                      aria-label="Your claim"
                      placeholder="The claim, in your own words"
                      onChange={(e) => setClaimField("statement", e.target.value)}
                      {...cutHandlers(claimForm.statement, STATEMENT_CAP, (note) => setClaimCutNote("statement", note))}
                      spellCheck={false}
                    />
                  </div>
                  {claimCutNotes.statement && (
                    <p className="dv-note" role="status">
                      <span className="dv-tag">Limit</span>
                      {claimCutNotes.statement}
                    </p>
                  )}
                  {claimForm.title ? (
                    <p className="dv-note" style={{ marginTop: 4 }}>
                      Paper: {claimForm.title}
                    </p>
                  ) : null}
                  <div className="dv-fieldlabel">Paper DOI</div>
                  <div className="dv-stepline" style={{ marginTop: 4 }}>
                    <span className="dv-no" aria-hidden="true" />
                    <textarea
                      className="dv-stmt"
                      rows={1}
                      style={{ fontSize: 16, overflowWrap: "anywhere" }}
                      value={claimForm.doi}
                      maxLength={DOI_CAP}
                      aria-label="Paper DOI"
                      placeholder="Paper DOI"
                      onChange={(e) => setClaimField("doi", e.target.value)}
                      {...cutHandlers(claimForm.doi, DOI_CAP, (note) => setClaimCutNote("doi", note))}
                      onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                      spellCheck={false}
                    />
                  </div>
                  {claimCutNotes.doi && (
                    <p className="dv-note" role="status">
                      <span className="dv-tag">Limit</span>
                      {claimCutNotes.doi}
                    </p>
                  )}
                  <div className="dv-fieldlabel">Why you believe it</div>
                  <div className="dv-stepline" style={{ marginTop: 4 }}>
                    <span className="dv-no" aria-hidden="true" />
                    <textarea
                      className="dv-just"
                      rows={1}
                      value={claimForm.justification || ""}
                      maxLength={STATEMENT_CAP}
                      aria-label="Claim justification"
                      placeholder="Why you believe this claim"
                      onChange={(e) => setClaimField("justification", e.target.value)}
                      {...cutHandlers(claimForm.justification || "", STATEMENT_CAP, (note) => setClaimCutNote("justification", note))}
                      spellCheck={false}
                    />
                  </div>
                  {claimCutNotes.justification && (
                    <p className="dv-note" role="status">
                      <span className="dv-tag">Limit</span>
                      {claimCutNotes.justification}
                    </p>
                  )}
                  {!claimData && !(claimReadsAsExample && !claimTouched) && (
                    <p className="dv-note">
                      <span className="dv-tag">Checking</span>
                      Reading what other papers say about this paper.
                    </p>
                  )}
                  {claimData && claimData.failed && (
                    <p className="dv-note" aria-live="polite">
                      <span className="dv-tag">Cannot check</span>
                      {claimFailureText(claimData.failureKind)}
                      <button type="button" className="dv-checkagain" onClick={() => setClaimRetry((n) => n + 1)}>Check again</button>
                    </p>
                  )}
                  {claimCannot && (
                    <p className="dv-note" aria-live="polite">
                      <span className="dv-tag">Cannot check</span>
                      {claimResult.reason}
                    </p>
                  )}
                  {claimResult && claimResult.state === "supported" && (
                    <p className="dv-note dv-supportednote">
                      <span className="dv-tag">Supported</span>
                      The citing papers support this paper.
                    </p>
                  )}
                  <EvidenceCounts data={claimData} evidence={claimEvidence} doi={claimForm.doi} onCheckAgain={claimCollecting ? () => setClaimRetry((n) => n + 1) : null} />
                </div>
              </div>

              {claimBroken && breakRevealed && (
                <BreakRow
                  result={claimResult}
                  reveal={claimReveal}
                  onReveal={() => setClaimReveal((v) => Math.min(3, v + 1))}
                  onDispute={() => {
                    const step = applyResult(
                      createStep({
                        kind: "claim against a paper",
                        statement: claimForm.statement,
                        justification: claimForm.justification || "",
                        source: { doi: claimForm.doi, title: claimForm.title || "" },
                        position: 1,
                      }),
                      claimResult
                    );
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
                        {citingMetaWithoutDoi(item) || "Citing paper details not recorded."}
                        {item.citing && item.citing.doi ? (
                          <>
                            {"  ·  "}
                            {citingDoiHref(item) ? (
                              <a href={citingDoiHref(item)} target="_blank" rel="noreferrer">{item.citing.doi}</a>
                            ) : item.citing.doi}
                          </>
                        ) : null}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <EvidenceShowingFirst evidence={claimEvidence} />
            </div>

            <p className="dv-note" style={{ marginTop: 26 }}>
              <span className="dv-tag">Examples</span>
              Tap one to load it.
            </p>
            <div className="dv-claims">
              {claimCases.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="dv-load"
                  onClick={() => loadExample(c)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

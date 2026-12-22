import React, { useRef, useState } from "react";
import "../design/tokens.css";
import { Icon } from "../designSystem.jsx";
import { NovaGlyph } from "../NovaGlyph.jsx";

/* Tutor Desk home, Lit Room redo (Dec 12 2026). Dusty rejected the
   whole app look from his phone and delegated the pick: the winning
   still is a calm dark room with one warm light pool, warm panels,
   a big serif question, asking first. This file is that composition
   over the same data shape and the same handlers as before. Nothing
   about what the desk holds or where a tap goes has changed.

   Order on the phone: wordmark row, the big question, the ask panel
   with a checker shortcut, Nova speaking in her own panel, then the
   pick up list. Her line names the top real fault in the reader's
   work when there is one, and greets when there is not. She carries
   her small glyph mark here, not her figure; the figure lives where
   she is the speaker on her own tab and the Bench.

   Every work panel carries the line at its foot: full when the work
   holds, broken with a rust tick where it broke, scarred where it
   was carried over from an earlier day. The status tag above the
   title says the same thing in words, so the line is never the only
   carrier. No legend paragraph explains any of it.

   Data comes through props in the shape deskFixture.js defines. */

const CSS = `
.lrRoot{
  --lrGround:#0a0908; --lrPanel:#171410; --lrPanel2:#131109;
  --lrBorder:#2e2820; --lrBorderHi:#453a2a;
  --lrInk:#f3efe7; --lrMuted:#b8b0a0; --lrFaint:#8f8674;
  --lrAccent:#c89a3a; --lrRust:#d98a5f; --lrSage:#9db38a;
  --lrSerif:var(--cb-serif,"Source Serif 4",Georgia,serif);
  --lrSans:var(--cb-font,"Inter Tight","Inter",system-ui,sans-serif);
  --lrMono:var(--bl-font-mono,ui-monospace,Menlo,monospace);
  background:
    radial-gradient(ellipse 90% 46% at 50% -6%, rgba(216,178,106,0.14), rgba(216,178,106,0) 68%),
    radial-gradient(ellipse 120% 60% at 50% 116%, rgba(120,92,52,0.10), rgba(120,92,52,0) 62%),
    var(--lrGround);
  color:var(--lrInk); min-height:100dvh;
  font-family:var(--lrSans); box-sizing:border-box;
}
.lrRoot *{box-sizing:border-box}
.lrWrap{max-width:1040px;margin:0 auto;padding:36px 28px 132px}
.lrTop{display:flex;justify-content:space-between;align-items:baseline;gap:16px}
.lrBrand{font-family:var(--lrSerif);font-size:24px;font-weight:500;letter-spacing:.2px}
.lrDate{font-size:13.5px;color:var(--lrFaint)}
.lrLead{margin-top:34px}
.lrHead{font-family:var(--lrSerif);font-size:clamp(38px,6vw,54px);line-height:1.08;
  font-weight:500;margin:0;letter-spacing:.1px;max-width:14ch}
.lrSub{font-size:16.5px;line-height:1.55;color:var(--lrMuted);margin:14px 0 0;max-width:38ch}
.lrAsk{margin-top:26px;background:var(--lrPanel);border:1px solid var(--lrBorder);
  border-radius:18px;padding:18px 18px 14px}
.lrAsk:focus-within{border-color:var(--lrBorderHi)}
.lrInput{display:block;width:100%;background:transparent;border:0;padding:2px 0 6px;
  font-family:var(--lrSans);font-size:17px;line-height:1.45;color:var(--lrInk)}
.lrInput:focus{outline:none}
.lrInput::placeholder{color:var(--lrFaint)}
.lrAskRow{display:flex;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap}
.lrChip{background:transparent;border:1px solid var(--lrBorder);border-radius:999px;
  color:var(--lrInk);padding:9px 15px;font-family:var(--lrSans);font-size:14.5px;
  font-weight:500;cursor:pointer}
.lrChip:hover{border-color:var(--lrBorderHi)}
.lrChip:focus-visible{outline:2px solid var(--lrAccent);outline-offset:2px}
.lrSubmit{margin-left:auto;flex:0 0 auto;width:46px;height:46px;border-radius:50%;border:0;
  background:var(--lrAccent);color:#171106;font-size:20px;line-height:1;cursor:pointer;
  display:flex;align-items:center;justify-content:center}
.lrSubmitDim{opacity:.45}
.lrSubmit:focus-visible{outline:2px solid var(--lrInk);outline-offset:2px}
.lrReceived{font-size:14.5px;color:var(--lrSage);margin:12px 2px 0}
.lrNote{font-size:14.5px;line-height:1.5;color:var(--lrMuted);margin:12px 2px 0}
.lrNova{margin-top:22px;width:100%;text-align:left;background:transparent;
  border:0;border-top:1px solid var(--lrBorder);border-radius:0;padding:18px 2px 0;
  display:flex;gap:16px;align-items:flex-start;font-family:var(--lrSans);color:var(--lrInk)}
button.lrNova{cursor:pointer}
button.lrNova:hover{border-top-color:var(--lrBorderHi)}
button.lrNova:focus-visible{outline:2px solid var(--lrAccent);outline-offset:2px}
.lrNovaMark{flex:0 0 auto;width:52px;height:52px;border-radius:50%;background:#211a12;
  display:flex;align-items:center;justify-content:center}
.lrNovaBody{flex:1 1 auto;min-width:0}
.lrNovaName{display:block;font-size:12px;font-weight:500;letter-spacing:2.2px;
  color:var(--lrAccent);margin-bottom:7px}
.lrNovaText{display:block;font-size:16.5px;line-height:1.55}
.lrNovaGo{display:block;margin-top:10px;font-size:14.5px;font-weight:500;color:var(--lrAccent)}
.lrSection{margin-top:36px}
.lrSectionLabel{font-size:12.5px;font-weight:500;letter-spacing:2px;text-transform:uppercase;
  color:var(--lrFaint);margin:0 0 14px}
.lrGrid{display:grid;grid-template-columns:1fr;gap:0}
.lrPanel{display:block;width:100%;text-align:left;background:transparent;
  border:0;border-top:1px solid var(--lrBorder);border-radius:0;padding:16px 2px 14px;
  font-family:var(--lrSans);color:var(--lrInk)}
button.lrPanel{cursor:pointer}
button.lrPanel:hover{border-top-color:var(--lrBorderHi)}
button.lrPanel:focus-visible{outline:2px solid var(--lrAccent);outline-offset:2px}
.blState{display:block;font-size:11.5px;font-weight:500;letter-spacing:1.6px;
  text-transform:uppercase;color:var(--lrFaint)}
.blStateBroken{color:var(--lrRust)}
.blStateNow{color:var(--lrAccent)}
.blStateHolds{color:var(--lrSage)}
.lrTitle{display:block;font-family:var(--lrSerif);font-size:20px;line-height:1.3;font-weight:500;
  margin-top:7px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.blTitleDone{text-decoration:line-through;text-decoration-thickness:2px;
  text-decoration-color:var(--lrSage)}
.lrMaterial{display:block;font-size:15px;line-height:1.55;color:var(--lrMuted);margin-top:6px;
  display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.lrMaterialMono{font-family:var(--lrMono);font-size:14.5px}
.lrLine{position:relative;display:block;height:14px;margin-top:14px}
.lrLineTrack{position:absolute;left:0;right:0;top:6px;height:2px;border-radius:2px;background:#38302a}
.lrLineFill{position:absolute;left:0;top:6px;height:2px;border-radius:2px;background:var(--lrAccent)}
.lrLineFillSage{background:var(--lrSage)}
.lrLineBreak{position:absolute;top:1px;width:2.5px;height:12px;border-radius:2px;
  background:var(--lrRust);transform:rotate(18deg)}
.blScarSeg{position:absolute;top:2px;width:2.5px;height:10px;border-radius:2px;
  background:var(--lrAccent);opacity:.75;transform:rotate(18deg)}
.lrProject{display:flex;justify-content:space-between;align-items:baseline;gap:16px}
.lrProjectName{font-size:16.5px;font-weight:500}
.lrProjectCount{font-size:13.5px;color:var(--lrFaint);flex:0 0 auto}
.lrNewCopy{font-size:15.5px;line-height:1.55;color:var(--lrMuted);margin:0 0 14px;max-width:56ch}
.lrNewRow{display:flex;gap:12px;flex-wrap:wrap}
.lrNewBtn{display:inline-flex;align-items:center;gap:9px;background:transparent;
  border:1px solid var(--lrBorder);border-radius:999px;color:var(--lrInk);
  padding:10px 16px;font-family:var(--lrSans);font-size:15.5px;font-weight:500;cursor:pointer}
.lrNewBtn:hover{border-color:var(--lrBorderHi)}
.lrNewBtn:focus-visible{outline:2px solid var(--lrAccent);outline-offset:2px}
.lrExample{margin-top:32px;background:transparent;border:0;border-top:1px solid var(--lrBorder);
  border-radius:0;padding:18px 2px 0}
.lrSteps{margin-top:6px}
.lrStep{display:flex;gap:16px;align-items:baseline;padding:6px 0}
.lrStepNum{flex:0 0 20px;font-family:var(--lrMono);font-size:12.5px;color:var(--lrFaint)}
.lrStepExpr{font-family:var(--lrMono);font-size:16px}
.blGap{display:flex;gap:16px;align-items:baseline;padding:8px 0}
.blGapMark{flex:0 0 20px;display:flex;justify-content:center}
.blGapMark i{display:block;width:2.5px;height:14px;border-radius:2px;background:var(--lrRust);
  transform:rotate(18deg)}
.blGapText{font-size:15.5px;line-height:1.5;color:var(--lrRust);font-weight:500}
.lrHelp{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap;align-items:center}
.lrHint{font-size:15.5px;line-height:1.55;color:var(--lrMuted);margin:14px 0 0}
.lrHintWord{font-size:11.5px;font-weight:500;letter-spacing:1.6px;color:var(--lrAccent);
  text-transform:uppercase;margin-right:10px}
@media (min-width:760px){
  .lrGrid{grid-template-columns:1fr 1fr}
  .lrGridWide{grid-template-columns:1fr 1fr}
}
@media (min-width:900px){
  .lrLead{display:grid;grid-template-columns:1.12fr .88fr;gap:24px;align-items:end}
  .lrNova{margin-top:0}
}
@media (max-width:600px){
  /* One primary on the phone (next4 lane C): the ask box
     leads, Nova and the example follow tight, so the example
     hint buttons end above the tab bar instead of half
     under it at y 761. */
  .lrWrap{padding:64px 20px 120px}
  .lrLead{margin-top:8px}
  .lrSub{margin-top:10px}
  .lrAsk{margin-top:18px}
  .lrNova{margin-top:14px;padding:14px 2px 0}
  .lrExample{margin-top:20px;padding-top:14px}
  .lrDate{display:none}
  .lrNovaMark{width:46px;height:46px}
  .lrChip{font-size:12px;padding:8px 9px;white-space:nowrap}
  .lrSubmit{width:40px;height:40px}
  .lrAskRow{gap:6px;flex-wrap:nowrap}
  .lrAsk{padding:16px 14px 12px}
}
@media (max-width:380px){
  /* Cold demo next5 Dec 22: at 320 the example hint sat at
     y 771, below the fold. The head steps down, the stack
     tightens, and the ask chips hold one line at 11px, a
     size their words fit without shrinking under the text
     the way the old 12px row did. The example buttons end
     above the tab bar. */
  .lrWrap{padding:58px 18px 120px}
  .lrLead{margin-top:0}
  .lrHead{font-size:31px;line-height:1.08}
  .lrSub{font-size:15px;line-height:1.45;margin-top:8px}
  .lrAsk{margin-top:14px;padding:13px 12px 10px}
  .lrAskRow{flex-wrap:nowrap;gap:5px;margin-top:9px}
  /* Words cut so the chips read at 12px (next8 lane D,
       Dec 22 2026). At 10.5px with 5px padding the labels
       touched the pill edges at 320. */
  .lrChip{flex:0 0 auto;font-size:12px;padding:8px 10px}
  .lrSubmit{width:38px;height:38px;min-width:38px;min-height:38px}
  .lrNova{margin-top:11px;padding:11px 2px 0;gap:11px}
  .lrNovaMark{width:38px;height:38px}
  .lrNovaName{margin-bottom:4px}
  .lrNovaText{font-size:15px;line-height:1.45}
  .lrExample{margin-top:14px;padding-top:11px}
  .lrStep{padding:3px 0}
  .blGap{padding:4px 0}
  .lrHelp{margin-top:9px}
}
@media (prefers-reduced-motion: reduce){
  .lrRoot *{transition:none !important;animation:none !important}
}
`;

function todayLabel() {
  try {
    return new Date().toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "Today";
  }
}

const KIND_LABEL = { review: "Review", derivation: "Steps", reading: "Saved", exam: "Asked twice" };
const BROKEN_PREFIX = /^Broken at step (\d+)\.\s*/;

/* What the tag on a work panel says, and what the material line
   shows once the tag has said it. A broken working arrives with
   its break already spoken at the head of its material; the tag
   takes that phrase and the material keeps the fault itself. */
function panelWords(item) {
  const material = String(item.material || "");
  const brokenAt = material.match(BROKEN_PREFIX);
  const kind = KIND_LABEL[item.kind] || "";
  let tag;
  let tagClass = "blState";
  if (brokenAt) {
    tag = "Broken at step " + brokenAt[1];
    tagClass += " blStateBroken";
  } else if (item.state === "broken") {
    tag = "Broken";
    tagClass += " blStateBroken";
  } else if (item.done || item.state === "done") {
    tag = "Done";
    tagClass += " blStateHolds";
  } else if (item.state === "checked") {
    tag = "Holds";
    tagClass += " blStateHolds";
  } else if (item.current) {
    tag = "Needs you now";
    tagClass += " blStateNow";
  } else if (item.carried) {
    tag = "Carried over";
  } else {
    tag = item.state && item.state !== "open" ? item.state : "";
  }
  const parts = [];
  if (item.example) parts.push("Example");
  if (kind) parts.push(kind);
  if (tag) parts.push(tag);
  return {
    tag: parts.join(" · "),
    tagClass,
    material: brokenAt ? material.slice(brokenAt[0].length) || material : material,
  };
}

/* The line at the foot of a panel. Full when the work holds or is
   done, broken with the rust tick when it broke, scarred when it
   was carried over, part drawn while it is still open. */
function WorkLine({ item }) {
  const broken = item.state === "broken" || BROKEN_PREFIX.test(String(item.material || ""));
  const done = item.done || item.state === "done";
  const holds = item.state === "checked";
  const width = done || holds ? "100%" : broken ? "62%" : item.current ? "55%" : "30%";
  return (
    <span className="lrLine" aria-hidden="true">
      <span className="lrLineTrack" />
      <span
        className={"lrLineFill" + (done ? " lrLineFillSage" : "")}
        style={{ width }}
      />
      {broken ? <span className="lrLineBreak" style={{ left: "62%" }} /> : null}
      {!broken && item.carried ? <span className="blScarSeg" style={{ left: "72%" }} /> : null}
    </span>
  );
}

function WorkPanel({ item, onOpenItem }) {
  const words = panelWords(item);
  const mathLine = item.kind === "derivation" && /[=√]/.test(words.material);
  return (
    <button
      type="button"
      className="lrPanel"
      onClick={() => onOpenItem && onOpenItem(item)}
      aria-label={item.title}
      aria-current={item.current ? "true" : undefined}
    >
      {words.tag ? <span className={words.tagClass}>{words.tag}</span> : null}
      <span className={"lrTitle" + (item.done ? " blTitleDone" : "")}>{item.title}</span>
      <span className={"lrMaterial" + (mathLine ? " lrMaterialMono" : "")}>{words.material}</span>
      <WorkLine item={item} />
    </button>
  );
}

/* Nova's line for this visit, built only from work the reader
   actually holds: the top break first, then away news, then the
   work that needs them, then a plain greeting when the desk is
   empty or holding. She names the fault in the words the checker
   or the evidence already used. Nothing here invents a fault. */
function novaLine(queue, away) {
  const broken = queue.find(
    (i) => i.state === "broken" || BROKEN_PREFIX.test(String(i.material || ""))
  );
  if (broken) {
    const title = String(broken.title || "").trim();
    const named = title && title.length <= 52 ? "“" + title + "” breaks. " : "";
    return { item: broken, text: named + String(broken.material || "") };
  }
  if (Array.isArray(away) && away.length) {
    const line = away[0];
    return { item: null, text: "While you were away, something moved. " + line.material };
  }
  const current = queue.find((i) => i.current);
  if (current) {
    const title = String(current.title || "").trim();
    const named = title && title.length <= 52 ? "“" + title + "” is where you left off. " : "";
    return { item: current, text: named + String(current.material || "") };
  }
  if (queue.length) {
    return {
      item: null,
      text: "Nothing is broken. Pick a line back up, or ask something new.",
    };
  }
  return {
    item: null,
    text: "I am Nova. Ask, or bring me steps. I will show you where it breaks.",
  };
}

function NovaPanel({ queue, away, onOpenItem }) {
  const line = novaLine(queue, away);
  const inner = (
    <>
      <span className="lrNovaMark">
        <NovaGlyph size={30} />
      </span>
      <span className="lrNovaBody">
        <span className="lrNovaName">NOVA</span>
        <span className="lrNovaText">{line.text}</span>
        {line.item ? <span className="lrNovaGo">Pick it back up →</span> : null}
      </span>
    </>
  );
  if (line.item) {
    return (
      <button
        type="button"
        className="lrNova"
        onClick={() => onOpenItem && onOpenItem(line.item)}
        aria-label={"Nova: " + line.text}
      >
        {inner}
      </button>
    );
  }
  return <div className="lrNova">{inner}</div>;
}

/* The worked example's dispute is a record, not a toggle: the note
   under it says both readings stay on record, so the dispute itself
   is kept in this browser and stands when the learner returns
   (production run, 2026-11-29; before this it was component state
   and the claim was theatre). Cleared with the checker state in
   Settings. */
const EXAMPLE_DISPUTE_KEY = "cerebrum-desk-example-disputed";
function readExampleDisputed() {
  try { return localStorage.getItem(EXAMPLE_DISPUTE_KEY) === "1"; } catch { return false; }
}
function writeExampleDisputed(v) {
  try {
    if (v) localStorage.setItem(EXAMPLE_DISPUTE_KEY, "1");
    else localStorage.removeItem(EXAMPLE_DISPUTE_KEY);
  } catch { /* private mode: the dispute still shows for this visit */ }
}

/* The example, small and labeled as an example. It shows the
   checker working on three steps with the break planted between
   the second and the third, and the fault named in the gap. */
function BrokenExample({ example }) {
  const [hintOpen, setHintOpen] = useState(false);
  const [disputed, setDisputed] = useState(readExampleDisputed);
  const rows = [];
  example.steps.forEach((expr, i) => {
    rows.push(
      <div className="lrStep" key={"step" + i}>
        <span className="lrStepNum">{i + 1}</span>
        <span className="lrStepExpr">{expr}</span>
      </div>
    );
    if (i === example.breakAfter) {
      rows.push(
        <div className="blGap" key="gap">
          <span className="blGapMark" aria-hidden="true"><i /></span>
          <span className="blGapText">{example.gapSentence}</span>
        </div>
      );
    }
  });
  /* A dispute is a record, not a toggle, per the note above the
     key: once marked it stands, and the control rests. */
  const markDisputed = () => {
    if (disputed) return;
    setDisputed(true);
    writeExampleDisputed(true);
  };
  return (
    <div className="lrExample">
      <p className="lrSectionLabel" style={{ marginBottom: 8 }}>Example</p>
      <div className="lrSteps">{rows}</div>
      <div className="lrHelp">
        {example.hintLabel ? (
          <button
            type="button"
            className="lrChip"
            aria-expanded={hintOpen}
            onClick={() => setHintOpen(!hintOpen)}
          >
            {example.hintLabel}
          </button>
        ) : null}
        {example.disputeLabel ? (
          <button
            type="button"
            className="lrChip"
            aria-pressed={disputed}
            disabled={disputed}
            onClick={markDisputed}
          >
            {example.disputeLabel}
          </button>
        ) : null}
      </div>
      {hintOpen && example.hint ? (
        <p className="lrHint">
          <span className="lrHintWord">Hint</span>
          {example.hint}
        </p>
      ) : null}
      {disputed && example.disputedNote ? (
        <p className="lrHint" role="status">{example.disputedNote}</p>
      ) : null}
    </div>
  );
}

/* The ask panel, first thing on the home in both states. One real
   input, a checker shortcut beside it, and the round send button.
   Extra actions ride as quiet chips when the host hands them in. */
function AskPanel({ ask, onAsk, shortcut, extraActions }) {
  const [text, setText] = useState("");
  const [received, setReceived] = useState("");
  const [note, setNote] = useState("");
  const inputRef = useRef(null);
  /* The host accepts the question first (afternoon Dec 19, M3).
     onAsk returning false means the question was not taken, for
     example because a search is already running, so the text stays
     in the box and a plain note says so. Any other return, and a
     host that returns nothing, counts as accepted. Only then does
     the box clear and the received note show. */
  const submit = () => {
    const value = text.trim();
    if (!value) {
      setReceived("");
      setNote("Type a question first.");
      if (inputRef.current) inputRef.current.focus();
      return;
    }
    const accepted = onAsk ? onAsk(value) : undefined;
    if (accepted === false) {
      setReceived("");
      setNote("A search is already running. Your question is still here.");
      if (inputRef.current) inputRef.current.focus();
      return;
    }
    setNote("");
    setReceived(value);
    setText("");
  };
  return (
    <>
      <div className="lrAsk">
        <input
          ref={inputRef}
          className="lrInput"
          type="text"
          value={text}
          placeholder={ask.inputPlaceholder}
          aria-label={ask.inputLabel}
          onChange={(e) => { setText(e.target.value); if (note) setNote(""); }}
          onKeyDown={(e) => {
            if (e.isComposing || (e.nativeEvent && e.nativeEvent.isComposing) || e.keyCode === 229) return;
            if (e.key === "Enter") submit();
          }}
        />
        <div className="lrAskRow">
          {shortcut ? (
            <button type="button" className="lrChip" onClick={shortcut.onClick}>
              {shortcut.label}
            </button>
          ) : null}
          {(extraActions || []).map((a) => (
            <button key={a.id} type="button" className="lrChip" onClick={a.onClick}>
              {a.label}
            </button>
          ))}
          <button
            type="button"
            className={"lrSubmit" + (text.trim() ? "" : " lrSubmitDim")}
            onClick={submit}
            aria-label="Ask"
          >
            ↑
          </button>
        </div>
      </div>
      {note ? <p className="lrNote" role="status">{note}</p> : null}
      {received ? <p className="lrReceived">{ask.receivedNote}</p> : null}
    </>
  );
}

/* New work: the desk's explicit way into the checker with the
   reader's own material. Two choices, one per mode, each starting
   a fresh working and opening it. It renders only when the host
   wires it, so the fixture driven renders keep their pinned shape.
   Both choices carry the step checker glyph, the same mark the
   sidebar row and the command palette carry. */
function NewWork({ onNewWork }) {
  if (!onNewWork) return null;
  return (
    <div className="lrSection">
      <p className="lrSectionLabel">New work</p>
      <div className="lrNewRow">
        <button type="button" className="lrNewBtn" onClick={() => onNewWork("algebra")}>
          <Icon name="stepcheck" size={16} />
          <span>Algebra steps</span>
        </button>
        <button type="button" className="lrNewBtn" onClick={() => onNewWork("claim")}>
          <Icon name="stepcheck" size={16} />
          <span>Check a claim</span>
        </button>
      </div>
    </div>
  );
}

/* Away changes: what the evidence did while the user was away, in
   lines that name the fault and the work it touches. A line whose
   state is broken carries the rust tag, like a broken work panel;
   a weakening reads cannot check, never broken. It renders only
   when the host attached lines. */
function AwaySection({ lines }) {
  if (!Array.isArray(lines) || !lines.length) return null;
  return (
    <div className="lrSection">
      <p className="lrSectionLabel">While you were away</p>
      <div className="lrGrid">
        {lines.map((line) => (
          <div className="lrPanel" key={line.id}>
            {line.state ? (
              <span className={"blState" + (line.state === "broken" ? " blStateBroken" : "")}>
                {line.state}
              </span>
            ) : null}
            <span className="lrTitle">{line.title}</span>
            <span className="lrMaterial">{line.material}</span>
            <WorkLine item={line} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function TutorDesk({ data, onOpenItem, onAsk, onIntakeAction, onOpenProject, onNewWork }) {
  const queue = data.queue || [];
  const isEmpty = queue.length === 0 && !!data.intake;
  const intake = data.intake || {};
  const heading = isEmpty ? intake.heading : data.heading;
  const purpose = isEmpty ? intake.purpose : data.purpose;
  const ask = isEmpty ? intake : data.ask;

  /* The checker shortcut in the ask panel. On the empty desk it is
     the intake steps action wearing the shortcut words; on a filled
     desk it starts a fresh algebra working, the same door New work
     opens. The library intake action keeps its own chip. */
  const stepsAction = isEmpty
    ? (intake.actions || []).find((a) => a.id === "steps")
    : null;
  const shortcut = stepsAction
    ? { label: "Check my steps", onClick: () => onIntakeAction && onIntakeAction(stepsAction) }
    : onNewWork
      ? { label: "Check my steps", onClick: () => onNewWork("algebra") }
      : null;
  const extraActions = isEmpty
    ? (intake.actions || [])
        .filter((a) => a.id !== "steps")
        .map((a) => ({ id: a.id, label: a.label, onClick: () => onIntakeAction && onIntakeAction(a) }))
    : [];

  return (
    <div className="lrRoot">
      <style>{CSS}</style>
      <div className="lrWrap">
        <div className="lrLead">
          <div>
            <h1 className="lrHead">{heading}</h1>
            {purpose ? <p className="lrSub">{purpose}</p> : null}
            {ask ? (
              <AskPanel ask={ask} onAsk={onAsk} shortcut={shortcut} extraActions={extraActions} />
            ) : null}
          </div>
          <NovaPanel queue={queue} away={data.away} onOpenItem={onOpenItem} />
        </div>

        <AwaySection lines={data.away} />

        {isEmpty ? (
          <>
            <BrokenExample example={intake.example} />
          </>
        ) : (
          <>
            {queue.length ? (
              <div className="lrSection">
                <p className="lrSectionLabel">Pick up</p>
                <div className="lrGrid">
                  {queue.map((item) => (
                    <WorkPanel key={item.id} item={item} onOpenItem={onOpenItem} />
                  ))}
                </div>
              </div>
            ) : null}

            <NewWork onNewWork={onNewWork} />

            {data.projects && data.projects.length > 0 ? (
              <div className="lrSection">
                <p className="lrSectionLabel">Projects</p>
                <div className="lrGrid">
                  {data.projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="lrPanel lrProject"
                      onClick={() => onOpenProject && onOpenProject(p)}
                    >
                      <span className="lrProjectName">{p.name}</span>
                      {p.unfinished ? <span className="lrProjectCount">{p.unfinished}</span> : null}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

import React, { useState } from "react";
import "../design/tokens.css";

/* Tutor Desk home, Broken Line rebuild with the panel round two cuts
   applied (panel-round2-verdict-nov24.md). Governing spec:
   identity-pick.md, plus the round two change list Dusty approved.

   The signature is the margin rule: one vertical rule runs the full
   height of the page at the left. It is the only vertical element in the
   product. Unbroken means things hold. Its states carry the desk:

   1. The current item thickens the rule beside its row, and its number
      goes cobalt, the one place cobalt is spent, because that is the
      item the checker is tracking. There is no Continue button. The
      live row itself is the action.
   2. A carried item, left unfinished yesterday, wears a scarred
      segment of the rule beside it: the rule broke there once and was
      mended, and the mend stays visible. No label says so.
   3. A finished row is crossed by the line itself: its title is struck
      through in ink, the way the rule passes through work that held.
      No check mark, no dimming treatment.
   4. In the empty state example, the rule breaks at the planted error
      and the sentence naming the fault lives in the gap. Rust appears
      only beside a confirmed break, as emphasis, never instead of the
      geometry.

   What round two cut: every counter (no items count, no minutes, no
   done count, no per project counts), the READ DERIVE REVIEW TEST verb
   labels (they repeated the titles), the carried over label, the
   separate primary button, and every sentence explaining the mechanic.
   What a row shows now is the person's own material: a sentence they
   underlined, the last line they wrote, a note in their own words.

   Rules, not boxes. No cards, no pills, no eyebrows, no per item
   buttons, no provenance footers, no greeting stack, no gold. Rows are
   separated by hairlines. One grotesque carries the interface; mono
   carries anything machine verified: numbers, dates, the user's own
   worked lines.

   Data comes through props in the shape deskFixture.js defines, so live
   integration is a data swap, not a rewrite. */

const CSS = `
.blRoot{
  --blGround:var(--bl-ground); --blInk:var(--bl-ink); --blInk2:var(--bl-ink-2); --blFaint:var(--bl-ink-2);
  --blHair:var(--bl-hairline); --blCobalt:var(--bl-accent); --blRust:var(--bl-rust);
  --blSans:var(--bl-font-ui);
  --blMono:var(--bl-font-mono);
  background:var(--blGround); color:var(--blInk); min-height:100vh;
  font-family:var(--blSans); box-sizing:border-box;
}
.blRoot *{box-sizing:border-box}
.blWrap{position:relative;max-width:880px;margin:0 auto;padding:34px 28px 60px}
.blRule{position:absolute;left:52px;top:0;bottom:0;width:2px;background:var(--blInk);
  transform-origin:top;animation:blDraw .12s linear}
@keyframes blDraw{from{transform:scaleY(0)}to{transform:scaleY(1)}}
@media (prefers-reduced-motion: reduce){.blRule{animation:none}}
.blMain{position:relative;margin-left:48px}
.blTop{display:flex;justify-content:space-between;align-items:baseline;gap:16px;
  border-bottom:1px solid var(--blHair);padding-bottom:14px}
.blBrand{font-size:12px;letter-spacing:2.6px;font-weight:500}
.blDate{font-family:var(--blMono);font-size:12px;color:var(--blInk2)}
.blHead{font-size:34px;line-height:1.15;font-weight:500;margin:30px 0 0;letter-spacing:.1px}
.blQueue{margin-top:26px}
.blRow{display:flex;gap:18px;align-items:baseline;width:100%;text-align:left;background:transparent;
  border:0;border-top:1px solid var(--blHair);padding:17px 0 15px;cursor:pointer;
  font-family:var(--blSans);color:var(--blInk)}
.blRow:last-child{border-bottom:1px solid var(--blHair)}
.blRow:focus-visible{outline:2px solid var(--blCobalt);outline-offset:2px}
.blNum{flex:0 0 34px;font-family:var(--blMono);font-size:12px;letter-spacing:1.2px;color:var(--blInk2);padding-top:3px}
.blNumCurrent{color:var(--blCobalt)}
.blRowBody{flex:1 1 auto;min-width:0}
.blTitle{font-size:19px;line-height:1.35;font-weight:500}
.blTitleCurrent{font-weight:500}
.blTitleDone{text-decoration:line-through;text-decoration-thickness:2px;text-decoration-color:var(--blInk)}
.blMaterial{font-size:16px;line-height:1.5;color:var(--blInk2);margin:4px 0 0}
.blMaterialMono{font-family:var(--blMono);font-size:15px}
.blCurrentSeg{position:absolute;left:-24px;width:5px;background:var(--blInk)}
.blScarSeg{position:absolute;left:-24px;width:5px;opacity:.55;
  background:linear-gradient(to bottom,var(--blInk) 0 40%,transparent 40% 60%,var(--blInk) 60% 100%)}
.blProjects{margin-top:34px;border-top:1px solid var(--blHair)}
.blProject{display:flex;justify-content:space-between;align-items:baseline;gap:16px;width:100%;
  background:transparent;border:0;border-bottom:1px solid var(--blHair);padding:12px 0;cursor:pointer;
  font-family:var(--blSans);color:var(--blInk);text-align:left}
.blProject:focus-visible{outline:2px solid var(--blCobalt);outline-offset:2px}
.blProjectName{font-size:16px;font-weight:500}
.blProjectOpen{font-family:var(--blMono);font-size:12px;color:var(--blInk2)}
.blInput{display:block;width:100%;margin-top:24px;background:transparent;border:1px solid var(--blInk);
  padding:14px 16px;font-family:var(--blSans);font-size:16px;color:var(--blInk)}
.blInput:focus{outline:2px solid var(--blCobalt);outline-offset:1px}
.blInput::placeholder{color:var(--blFaint)}
.blActions{display:flex;gap:10px;margin-top:12px;flex-wrap:wrap}
.blQuiet{background:transparent;border:1px solid var(--blHair);color:var(--blInk);padding:9px 16px;
  font-family:var(--blSans);font-size:14px;font-weight:500;cursor:pointer}
.blQuiet:focus-visible{outline:2px solid var(--blCobalt);outline-offset:2px}
.blReceived{font-family:var(--blMono);font-size:13px;color:var(--blInk2);margin:14px 0 0}
.blExample{margin-top:44px;border-top:1px solid var(--blHair);padding-top:16px}
.blSteps{margin-top:6px}
.blStep{display:flex;gap:16px;align-items:baseline;padding:7px 0}
.blStepNum{flex:0 0 22px;font-family:var(--blMono);font-size:12px;color:var(--blFaint)}
.blStepExpr{font-family:var(--blMono);font-size:16px}
.blGap{position:relative;padding:12px 0 12px 38px}
.blGapMask{position:absolute;left:-26px;top:0;bottom:0;width:10px;background:var(--blGround)}
.blGapMark{position:absolute;left:-25px;top:50%;margin-top:-4px;width:8px;height:8px;background:var(--blRust)}
.blGapText{position:relative;font-size:16px;line-height:1.5;color:var(--blRust);font-weight:500}
.blHelp{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap;align-items:baseline}
.blHint{font-size:16px;line-height:1.5;margin:12px 0 0}
.blHintWord{font-family:var(--blMono);font-size:11px;letter-spacing:1.4px;color:var(--blCobalt);
  text-transform:uppercase;margin-right:10px}
@media (max-width:600px){
  .blWrap{padding:24px 16px 44px}
  .blRule{left:32px}
  .blMain{margin-left:28px}
  .blHead{font-size:27px}
  .blNum{flex-basis:26px;font-size:11px}
  .blTitle{font-size:17px}
  .blCurrentSeg{left:-12px}
  .blScarSeg{left:-12px}
  .blGapMask{left:-19px}
  .blGapMark{left:-12px}
  .blGap{padding-left:30px}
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

function pad2(n) {
  return n < 10 ? "0" + n : "" + n;
}

/* A segment of the margin rule drawn beside one row, positioned from
   the row's measured offset so it tracks the row if fonts shift the
   layout. Current rows get a solid thickened segment. Carried rows get
   a scarred segment: solid, then a notch where the line once broke,
   then solid again. The segment is a sibling of the row inside the
   queue wrap, never a separate element in the count. */
function QueueRow({ item, index, onOpenItem }) {
  const segRef = React.useRef(null);
  const rowRef = React.useRef(null);
  React.useEffect(() => {
    if (rowRef.current && segRef.current) {
      segRef.current.style.top = rowRef.current.offsetTop + "px";
      segRef.current.style.height = rowRef.current.offsetHeight + "px";
    }
  });
  const materialClass =
    "blMaterial" + (item.kind === "derivation" ? " blMaterialMono" : "");
  return (
    <>
      {item.current || item.carried ? (
        <span
          ref={segRef}
          className={item.current ? "blCurrentSeg" : "blScarSeg"}
          aria-hidden="true"
        />
      ) : null}
      <button
        type="button"
        ref={rowRef}
        className="blRow"
        onClick={() => onOpenItem && onOpenItem(item)}
        aria-label={item.title}
        aria-current={item.current ? "true" : undefined}
      >
        <span className={"blNum" + (item.current ? " blNumCurrent" : "")}>
          {pad2(index + 1)}
        </span>
        <span className="blRowBody">
          <span
            className={
              "blTitle" +
              (item.current ? " blTitleCurrent" : "") +
              (item.done ? " blTitleDone" : "")
            }
            style={{ display: "block" }}
          >
            {item.title}
          </span>
          <span className={materialClass} style={{ display: "block" }}>
            {item.material}
          </span>
        </span>
      </button>
    </>
  );
}

function BrokenExample({ example }) {
  const [hintOpen, setHintOpen] = useState(false);
  const [disputed, setDisputed] = useState(false);
  const rows = [];
  example.steps.forEach((expr, i) => {
    rows.push(
      <div className="blStep" key={"step" + i}>
        <span className="blStepNum">{i + 1}</span>
        <span className="blStepExpr">{expr}</span>
      </div>
    );
    if (i === example.breakAfter) {
      rows.push(
        <div className="blGap" key="gap">
          <span className="blGapMask" aria-hidden="true" />
          <span className="blGapMark" aria-hidden="true" />
          <span className="blGapText">{example.gapSentence}</span>
        </div>
      );
    }
  });
  return (
    <div className="blExample">
      <div className="blSteps">{rows}</div>
      <div className="blHelp">
        <button type="button" className="blQuiet" aria-expanded={hintOpen} onClick={() => setHintOpen((v) => !v)}>
          {example.hintLabel}
        </button>
        <button
          type="button"
          className="blQuiet"
          aria-pressed={disputed}
          onClick={() => setDisputed((v) => !v)}
        >
          {example.disputeLabel}
        </button>
      </div>
      {hintOpen ? (
        <p className="blHint">
          <span className="blHintWord">Hint</span>
          {example.hint}
        </p>
      ) : null}
      {disputed ? <p className="blReceived">{example.disputedNote}</p> : null}
    </div>
  );
}

function EmptyDesk({ intake, onAsk, onIntakeAction }) {
  const [text, setText] = useState("");
  const [received, setReceived] = useState("");
  const submit = () => {
    const value = text.trim();
    if (!value) return;
    setReceived(value);
    setText("");
    if (onAsk) onAsk(value);
  };
  return (
    <>
      <h1 className="blHead">{intake.heading}</h1>
      <input
        className="blInput"
        type="text"
        value={text}
        placeholder={intake.inputPlaceholder}
        aria-label={intake.inputLabel}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
      />
      <div className="blActions">
        {intake.actions.map((a) => (
          <button
            key={a.id}
            type="button"
            className="blQuiet"
            onClick={() => onIntakeAction && onIntakeAction(a)}
          >
            {a.label}
          </button>
        ))}
      </div>
      {received ? <p className="blReceived">{intake.receivedNote}</p> : null}
      <BrokenExample example={intake.example} />
    </>
  );
}

export default function TutorDesk({ data, onOpenItem, onAsk, onIntakeAction, onOpenProject }) {
  const queue = data.queue || [];
  const dateText = data.dateLabel || todayLabel();
  const isEmpty = queue.length === 0 && !!data.intake;

  return (
    <div className="blRoot">
      <style>{CSS}</style>
      <div className="blWrap">
        <div className="blRule" aria-hidden="true" />
        <div className="blMain">
          <div className="blTop">
            <span className="blBrand">CEREBRUM</span>
            <span className="blDate">{dateText}</span>
          </div>

          {isEmpty ? (
            <EmptyDesk intake={data.intake} onAsk={onAsk} onIntakeAction={onIntakeAction} />
          ) : (
            <>
              <h1 className="blHead">{data.heading}</h1>
              <div className="blQueue" style={{ position: "relative" }}>
                {queue.map((item, index) => (
                  <QueueRow key={item.id} item={item} index={index} onOpenItem={onOpenItem} />
                ))}
              </div>

              {data.projects && data.projects.length > 0 ? (
                <div className="blProjects">
                  {data.projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="blProject"
                      onClick={() => onOpenProject && onOpenProject(p)}
                    >
                      <span className="blProjectName">{p.name}</span>
                      {p.unfinished ? <span className="blProjectOpen">{p.unfinished}</span> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

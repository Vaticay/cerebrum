import React, { useState } from "react";
import "../design/tokens.css";
import { Icon } from "../designSystem.jsx";

/* Tutor Desk home, Broken Line rebuild with the panel round two cuts
   applied (panel-round2-verdict-nov24.md). Governing spec:
   identity-pick.md, plus the round two change list Dusty approved.

   The signature is the margin rule: one vertical rule runs the full
   height of the page at the left. It is the only vertical element in the
   product. Unbroken means things hold. Its states carry the desk:

   1. The current item thickens the rule beside its row, and its number
      takes the register accent, the one place the accent is spent,
      because that is the item the checker is tracking. There is no
      Continue button. The live row itself is the action.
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
   buttons, no provenance footers, no greeting stack. Rows are
   separated by hairlines. Mono carries anything machine verified:
   numbers, dates, the user's own worked lines.

   Door Register pass, 2026-11-29: the owner rejected the shipped
   Broken Line look and picked the door's register from stills, with
   conditions: real type sizes, a page that fills its screen, and
   guidance plain enough that a first time visitor knows what the
   desk is and what to do next. The surface now sits in the door's
   room (the dark token block carries the register values), headings
   and row titles speak the editorial serif, the column runs wider,
   and each state carries one short purpose line plus section labels
   where a list needs a name. The mechanic and the cuts above are
   unchanged.

   Data comes through props in the shape deskFixture.js defines, so live
   integration is a data swap, not a rewrite. */

const CSS = `
.blRoot{
  --blGround:var(--bl-ground); --blInk:var(--bl-ink); --blInk2:var(--bl-ink-2); --blFaint:var(--bl-ink-2);
  --blHair:var(--bl-hairline); --blAccent:var(--bl-accent); --blRust:var(--bl-rust);
  --blSans:var(--bl-font-ui);
  --blSerif:var(--bl-font-display);
  --blMono:var(--bl-font-mono);
  background:var(--bl-ground-bg); color:var(--blInk); min-height:100vh;
  font-family:var(--blSans); box-sizing:border-box;
}
.blRoot *{box-sizing:border-box}
.blWrap{position:relative;max-width:1080px;margin:0 auto;padding:56px 48px 88px}
.blRule{position:absolute;left:72px;top:0;bottom:0;width:2px;background:var(--blInk);
  transform-origin:top;animation:blDraw .12s linear}
@keyframes blDraw{from{transform:scaleY(0)}to{transform:scaleY(1)}}
@media (prefers-reduced-motion: reduce){.blRule{animation:none}}
.blMain{position:relative;margin-left:48px}
.blTop{display:flex;justify-content:space-between;align-items:baseline;gap:16px;
  border-bottom:1px solid var(--blHair);padding-bottom:16px}
.blBrand{font-size:12.5px;letter-spacing:2.6px;font-weight:500}
.blDate{font-family:var(--blMono);font-size:13px;color:var(--blInk2)}
.blHead{font-family:var(--blSerif);font-size:44px;line-height:1.12;font-weight:500;margin:36px 0 0;letter-spacing:.1px}
.blPurpose{font-size:17px;line-height:1.55;color:var(--blInk2);margin:14px 0 0;max-width:64ch}
.blQueue{margin-top:30px}
.blAway{margin-top:30px}
.blAwayRow{display:flex;gap:20px;align-items:baseline;width:100%;
  border-top:1px solid var(--blHair);padding:16px 0 14px}
.blAwayRow:last-child{border-bottom:1px solid var(--blHair)}
.blRow{display:flex;gap:20px;align-items:baseline;width:100%;text-align:left;background:transparent;
  border:0;border-top:1px solid var(--blHair);padding:20px 0 18px;cursor:pointer;
  font-family:var(--blSans);color:var(--blInk)}
.blRow:last-child{border-bottom:1px solid var(--blHair)}
.blRow:focus-visible{outline:2px solid var(--blAccent);outline-offset:2px}
.blKind{font-family:var(--blMono);font-size:12px;letter-spacing:1.6px;text-transform:uppercase;color:var(--blInk2);display:block;margin-bottom:6px}
.blLegend{font-size:15px;line-height:1.55;color:var(--blInk2);margin:12px 0 0;max-width:64ch}
.blNum{flex:0 0 40px;font-family:var(--blMono);font-size:13px;letter-spacing:1.2px;color:var(--blInk2);padding-top:5px}
.blNumCurrent{color:var(--blAccent)}
/* The legend calls this number gold, so it stays gold on the
   light ground too, where the accent token resolves blue. */
[data-theme="light"] .blNumCurrent{color:#8a6618}
.blRowBody{flex:1 1 auto;min-width:0}
.blTitle{font-family:var(--blSerif);font-size:22px;line-height:1.3;font-weight:500}
.blTitleCurrent{font-weight:500}
.blTitleDone{text-decoration:line-through;text-decoration-thickness:2px;text-decoration-color:var(--blInk)}
.blMaterial{font-size:16px;line-height:1.55;color:var(--blInk2);margin:5px 0 0}
.blState{font-family:var(--blMono);font-size:12px;letter-spacing:1.6px;text-transform:uppercase;color:var(--blInk2);margin-top:8px}
.blStateBroken{color:var(--blRust)}
.blMaterialMono{font-family:var(--blMono);font-size:16px}
.blCurrentSeg{position:absolute;left:-26px;width:5px;background:var(--blInk)}
.blScarSeg{position:absolute;left:-26px;width:5px;opacity:.55;
  background:linear-gradient(to bottom,var(--blInk) 0 40%,transparent 40% 60%,var(--blInk) 60% 100%)}
.blProjects{margin-top:44px}
.blSectionLabel{font-family:var(--blMono);font-size:12px;letter-spacing:1.6px;text-transform:uppercase;
  color:var(--blInk2);margin:0 0 4px}
.blProject{display:flex;justify-content:space-between;align-items:baseline;gap:16px;width:100%;
  background:transparent;border:0;border-bottom:1px solid var(--blHair);padding:14px 0;cursor:pointer;
  font-family:var(--blSans);color:var(--blInk);text-align:left}
.blProject:first-of-type{border-top:1px solid var(--blHair)}
.blProject:focus-visible{outline:2px solid var(--blAccent);outline-offset:2px}
.blProjectName{font-size:17px;font-weight:500}
.blProjectOpen{font-family:var(--blMono);font-size:12.5px;color:var(--blInk2)}
.blInput{display:block;width:100%;margin-top:26px;background:transparent;border:1px solid var(--blInk);
  padding:16px 18px;font-family:var(--blSans);font-size:17px;color:var(--blInk)}
.blInput:focus{outline:2px solid var(--blAccent);outline-offset:1px}
.blInput::placeholder{color:var(--blFaint)}
.blActions{display:flex;gap:12px;margin-top:14px;flex-wrap:wrap}
.blQuiet{background:transparent;border:1px solid var(--blHair);color:var(--blInk);padding:11px 18px;
  font-family:var(--blSans);font-size:15px;font-weight:500;cursor:pointer}
.blQuiet:focus-visible{outline:2px solid var(--blAccent);outline-offset:2px}
.blReceived{font-family:var(--blMono);font-size:13.5px;color:var(--blInk2);margin:16px 0 0}
.blExample{margin-top:52px;border-top:1px solid var(--blHair);padding-top:22px}
.blSteps{margin-top:8px}
.blStep{display:flex;gap:18px;align-items:baseline;padding:8px 0}
.blStepNum{flex:0 0 24px;font-family:var(--blMono);font-size:12.5px;color:var(--blFaint)}
.blStepExpr{font-family:var(--blMono);font-size:17px}
.blGap{position:relative;padding:14px 0 14px 42px}
.blGapMask{position:absolute;left:-24px;top:0;bottom:0;width:10px;background:var(--blGround)}
.blGapMark{position:absolute;left:-26px;top:50%;margin-top:-4px;width:8px;height:8px;background:var(--blRust)}
.blGapText{position:relative;font-size:17px;line-height:1.5;color:var(--blRust);font-weight:500}
.blHelp{display:flex;gap:12px;margin-top:16px;flex-wrap:wrap;align-items:baseline}
.blHint{font-size:16px;line-height:1.55;margin:14px 0 0}
.blHintWord{font-family:var(--blMono);font-size:11.5px;letter-spacing:1.4px;color:var(--blAccent);
  text-transform:uppercase;margin-right:10px}
@media (max-width:600px){
  .blWrap{padding:76px 20px 56px}
  .blRule{left:36px}
  .blMain{margin-left:32px}
  .blHead{font-size:32px;margin-top:28px}
  .blPurpose{font-size:16px}
  .blNum{flex-basis:28px;font-size:12px}
  .blTitle{font-size:19px}
  .blMaterial{font-size:15.5px}
  .blCurrentSeg{left:-18px}
  .blScarSeg{left:-18px}
  .blGapMask{left:-16px}
  .blGapMark{left:-19px}
  .blGap{padding-left:28px}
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
  /* The marks, named in words (huge audit Dec 07, wave 3): the
     gold number and the solid bar were visual only, and so was the
     notched bar on a carried row, so nothing on the page said what
     any of them meant. Each row now carries its kind and, where it
     applies, the word for its mark: Current for the gold number,
     Carried over for the notched rule, Example for the shipped
     starter steps. */
  const KIND_LABEL = { review: "Review", derivation: "Steps", reading: "Saved", exam: "Asked twice" };
  const kindParts = [];
  if (KIND_LABEL[item.kind]) kindParts.push(KIND_LABEL[item.kind]);
  if (item.example) kindParts.push("Example");
  const kindText = kindParts.join(" · ");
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
          {(kindText || item.current || item.carried) ? (
            <span className="blKind">
              {kindText}
              {item.current ? (<><span aria-hidden="true">{kindText ? " · " : ""}</span><span style={{ color: "var(--blAccent)" }}>Current</span></>) : null}
              {item.carried ? (<><span aria-hidden="true">{kindText || item.current ? " · " : ""}</span>Carried over</>) : null}
            </span>
          ) : null}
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
          {item.state ? (
            <span
              className={"blState" + (item.state === "broken" ? " blStateBroken" : "")}
              style={{ display: "block" }}
            >
              {item.state}
            </span>
          ) : null}
        </span>
      </button>
    </>
  );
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

function BrokenExample({ example }) {
  const [hintOpen, setHintOpen] = useState(false);
  const [disputed, setDisputed] = useState(readExampleDisputed);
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
      <p className="blSectionLabel">Worked example</p>
      <div className="blSteps">{rows}</div>
      <div className="blHelp">
        <button type="button" className="blQuiet" aria-expanded={hintOpen} onClick={() => setHintOpen((v) => !v)}>
          {example.hintLabel}
        </button>
        <button
          type="button"
          className="blQuiet"
          aria-pressed={disputed}
          onClick={() => setDisputed((v) => { writeExampleDisputed(!v); return !v; })}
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

/* The question input, shared by both desk states. The filled desk
   carries it too (production run, 2026-11-29): a home that stops
   accepting questions the moment work exists strands the learner
   on the surface whose whole job is intake. */
function AskInput({ ask, onAsk }) {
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
      <input
        className="blInput"
        type="text"
        value={text}
        placeholder={ask.inputPlaceholder}
        aria-label={ask.inputLabel}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
      />
      {received ? <p className="blReceived">{ask.receivedNote}</p> : null}
    </>
  );
}

/* New work (panel wave, 2026-11-29): the desk's explicit way
   into the checker with the reader's own material. Two choices,
   one per mode, each starting a fresh working and opening it.
   It renders only when the host wires it, so the fixture driven
   renders keep their pinned shape.
   Checker door wave, 2026-11-29: both choices carry the step
   checker glyph, the same mark the sidebar row and the command
   palette carry, so the desk's door reads as the same place. */
function NewWork({ onNewWork }) {
  if (!onNewWork) return null;
  return (
    <div className="blProjects">
      <p className="blSectionLabel">New work</p>
      <p className="blMaterial" style={{ margin: "0 0 12px" }}>
        Start steps of your own in the step checker, or check a claim against the paper it came from.
      </p>
      <div className="blActions" style={{ marginTop: 0 }}>
        <button type="button" className="blQuiet" onClick={() => onNewWork("algebra")}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
            <Icon name="stepcheck" size={16} />
            <span>Algebra steps</span>
          </span>
        </button>
        <button type="button" className="blQuiet" onClick={() => onNewWork("claim")}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
            <Icon name="stepcheck" size={16} />
            <span>Check a claim</span>
          </span>
        </button>
      </div>
    </div>
  );
}

/* Away changes (propagation slice one, 2026-11-29): the desk's
   one piece of news, listed before the queue in the same plain
   register as everything else here. What the evidence did while
   the user was away, in lines that name the fault and the work
   it touches. No banner, no badge, no counter. A line whose state
   is broken carries the rust state word, like a broken queue row;
   a weakening reads cannot check, never broken. It renders only
   when the host attached lines, so fixture driven renders keep
   their shape. */
function AwaySection({ lines }) {
  if (!Array.isArray(lines) || !lines.length) return null;
  return (
    <div className="blAway">
      <p className="blSectionLabel">While you were away</p>
      {lines.map((line) => (
        <div className="blAwayRow" key={line.id}>
          <span className="blRowBody">
            <span className="blTitle" style={{ display: "block" }}>{line.title}</span>
            <span className="blMaterial" style={{ display: "block" }}>{line.material}</span>
            {line.state ? (
              <span
                className={"blState" + (line.state === "broken" ? " blStateBroken" : "")}
                style={{ display: "block" }}
              >
                {line.state}
              </span>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}

function EmptyDesk({ intake, away, onAsk, onIntakeAction, onNewWork }) {
  return (
    <>
      <h1 className="blHead">{intake.heading}</h1>
      {intake.purpose ? <p className="blPurpose">{intake.purpose}</p> : null}
      <AwaySection lines={away} />
      <AskInput ask={intake} onAsk={onAsk} />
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
      <NewWork onNewWork={onNewWork} />
      <BrokenExample example={intake.example} />
    </>
  );
}

export default function TutorDesk({ data, onOpenItem, onAsk, onIntakeAction, onOpenProject, onNewWork }) {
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
            <EmptyDesk intake={data.intake} away={data.away} onAsk={onAsk} onIntakeAction={onIntakeAction} onNewWork={onNewWork} />
          ) : (
            <>
              <h1 className="blHead">{data.heading}</h1>
              {data.purpose ? <p className="blPurpose">{data.purpose}</p> : null}
              <p className="blLegend">A gold number and a solid bar mark the work that needs you now. A bar with a notch marks work carried over from an earlier day.</p>
              <AwaySection lines={data.away} />
              <div className="blQueue" style={{ position: "relative" }}>
                {queue.map((item, index) => (
                  <QueueRow key={item.id} item={item} index={index} onOpenItem={onOpenItem} />
                ))}
              </div>

              <NewWork onNewWork={onNewWork} />

              {data.ask ? (
                <div className="blProjects">
                  <p className="blSectionLabel">Ask a question</p>
                  <AskInput ask={data.ask} onAsk={onAsk} />
                </div>
              ) : null}

              {data.projects && data.projects.length > 0 ? (
                <div className="blProjects">
                  <p className="blSectionLabel">Projects</p>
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

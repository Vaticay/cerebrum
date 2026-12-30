/* The Bench (Nov 12, 2026). The Nova tab is her bench in the lab
 * now: a place you visit her, not a notebook you read. Dusty
 * rejected Field Notes as the tab the same day he ordered the
 * fix wave, and picked The Bench from the rethink concepts, with
 * the Her Rounds memory driven opening stolen into it.
 *
 * What stands here: she stands at stage size on the first screen,
 * alive, rendered by the NovaFigure build through NovaLive. She
 * opens with memory, from data the app actually holds on this
 * device (src/bench.js): papers saved since the last visit, the
 * last question asked, a topic returned to, reviews that came
 * back around. When the store holds nothing she can honestly
 * name, her line says so. She puts one specimen on the bench:
 * a Field Notes entry, chosen by those same facts. Examining it
 * is the session. Her one question per entry survives as her
 * bench manner, spoken and answered in conversation, never as
 * a quiz form, and there is no true or false anywhere, no card
 * deck, and nothing on this tab is scored.
 *
 * What the Field Notes build left behind, kept on purpose: the
 * dated entries themselves, now bench notes, the record of
 * sittings rather than the product. The shelf, one object per
 * finished thread. The review ladder, now her memory putting a
 * specimen back on the bench. Reading never calls the fleet,
 * so a bad fleet day degrades onto the written entries exactly
 * as before.
 *
 * The module keeps its FieldNotesView name and mount so the
 * answer imprint and Library mark wiring in CerebrumApp.jsx,
 * which read from src/fieldNotes.js, stay untouched by this
 * lane. The presence change staged beside it lives in
 * NovaRive.jsx: this view passes residentFigure on her speaker
 * mounts, so at speaker sizes she renders as her cropped face
 * instead of the glyph. Nav glyphs elsewhere stay glyphs.
 */

import React, { useState, useEffect, useMemo, useRef } from "react";
import { useIsMobile } from "./appUtils.js";
import { REGISTER_GROUND, REGISTER_EDGE, REGISTER_LINE, REGISTER_INK, REGISTER_GOLD } from "./registerTokens.js";
import { NovaLive, emitNovaActivity, loadNovaQuirks, saveNovaQuirks, recordNovaVisit, recordNovaLearningDay } from "./LearnView.jsx";
import { FIELD_NOTE_THREADS, fieldNoteEntries, entryIsToday, notebookForFleet, threadProgress, entryExamined, mergeStringStore, applyEntryReview } from "./fieldNotes.js";
import { benchFacts, benchOpeningLines, mergeSessionRecord, sessionDateLabel, BENCH_TAGLINE, BENCH_ARCHIVE_AFTER_DAYS, BENCH_LAST_VISIT_KEY, BENCH_SESSIONS_KEY } from "./bench.js";
import { loadDeriveStore, saveDeriveStore, dueBrokenSteps } from "./derive/deriveStore.js";
import { benchRecheck } from "./derive/recheck.mjs";
import { useOnlineStatus } from "./useOnlineStatus.js";

const FN_READ_KEY = "cerebrum-fieldnotes-read";
const FN_REVIEW_KEY = "cerebrum-fieldnotes-reviews";
const FN_DAYS_KEY = "cerebrum-fieldnotes-days";
const SAVED_KEY = "cb_saved";
const HISTORY_KEY = "cb_history";

function loadJSON(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
/* Stored state is shape checked on load. A corrupt value, an
 * older shape, or a partial clear must degrade to an empty bench,
 * never crash the tab on an includes or a Set over the wrong
 * type. */
function loadArray(key, stringsOnly = false) {
  const v = loadJSON(key, []);
  if (!Array.isArray(v)) return [];
  return stringsOnly ? v.filter((x) => typeof x === "string") : v;
}
function loadObject(key) {
  const v = loadJSON(key, {});
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: the bench still reads */ }
}
function loadStamp(key) {
  try { const v = Number(localStorage.getItem(key)); return Number.isFinite(v) && v > 0 ? v : 0; } catch { return 0; }
}
function todayKey(d = new Date()) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

/* initialEntryId: the entry to open on arrival, passed by the
 * answer surface Read the entry action. It is consumed once, on
 * the first render. An unknown id falls back to the bench home. */
export default function FieldNotesView({ P, accent, at, onNavigate, initialEntryId }) {
  /* The Bench is a Register surface now (huge audit Dec 07, wave 3):
     the door's ground, surface steps, ink family, hairline, and one
     gold, with the register edge (no border, no radius, no shadow)
     on every card, pill, and button. The palette props stay in the
     signature because the caller passes them, but nothing in this
     view reads a palette ground or ink any more, so the Bench sits
     in the same room as the Desk and the checker under every
     palette, the way the Register class rule requires. */
  const online = useOnlineStatus();
  const entries = useMemo(() => fieldNoteEntries(FIELD_NOTE_THREADS), []);
  const [screen, setScreen] = useState(() => (
    initialEntryId && entries.some((e) => e.id === initialEntryId)
      ? { name: "session", id: initialEntryId }
      : { name: "home" }
  ));
  const [readIds, setReadIds] = useState(() => loadArray(FN_READ_KEY, true));
  const [reviewState, setReviewState] = useState(() => loadObject(FN_REVIEW_KEY));
  const [days, setDays] = useState(() => loadArray(FN_DAYS_KEY, true));
  const [sessions, setSessions] = useState(() => loadObject(BENCH_SESSIONS_KEY));
  const [picked, setPicked] = useState(null);
  const [revealed, setRevealed] = useState(false);
  const [answerCounted, setAnswerCounted] = useState(true);

  /* Her memory of the last bench visit, read once on arrival and
   * then restamped. The opening below is computed from the state
   * as it stood when the reader walked in, so her lines describe
   * the gap honestly and do not shift while she is speaking. */
  const [arrival] = useState(() => ({
    lastVisitMs: loadStamp(BENCH_LAST_VISIT_KEY),
    saved: loadArray(SAVED_KEY),
    history: loadArray(HISTORY_KEY),
    readIds: loadArray(FN_READ_KEY, true),
    reviewState: loadObject(FN_REVIEW_KEY),
    sessions: loadObject(BENCH_SESSIONS_KEY),
  }));

  useEffect(() => {
    const q = loadNovaQuirks();
    const next = recordNovaVisit(q);
    if (next !== q) saveNovaQuirks(next);
    try { localStorage.setItem(BENCH_LAST_VISIT_KEY, String(Date.now())); } catch { /* private mode: no stamp, no harm */ }
  }, []);

  /* Cross tab guard (evening wave Dec 18, lane C, item M2).
   * Another tab answering, or Clear everything running there,
   * reloads this tab Bench state from storage, so a stale tab
   * neither shows the cleared record nor writes it back. The
   * writes below also reread their store and merge only the new
   * value, which covers a missed event. A null key means the
   * whole store was cleared. */
  useEffect(() => {
    const onStorage = (e) => {
      const keys = [FN_READ_KEY, FN_REVIEW_KEY, FN_DAYS_KEY, BENCH_SESSIONS_KEY];
      if (e && e.key && !keys.includes(e.key)) return;
      setReadIds(loadArray(FN_READ_KEY, true));
      setReviewState(loadObject(FN_REVIEW_KEY));
      setDays(loadArray(FN_DAYS_KEY, true));
      setSessions(loadObject(BENCH_SESSIONS_KEY));
    };
    try { window.addEventListener("storage", onStorage); } catch { return undefined; }
    return () => { try { window.removeEventListener("storage", onStorage); } catch { /* gone already */ } };
  }, []);

  const facts = useMemo(() => benchFacts({
    saved: arrival.saved, history: arrival.history, readIds: arrival.readIds,
    reviewState: arrival.reviewState, sessions: arrival.sessions, entries, lastVisitMs: arrival.lastVisitMs, nowMs: Date.now(),
  }), [arrival, entries]);
  const opening = useMemo(() => benchOpeningLines(facts), [facts]);

  const notebook = notebookForFleet({ offline: !online, entries, reviewState, now: Date.now() });
  const due = notebook.reviews;
  /* Broken steps from the step checker, due back (panel wave,
   * 2026-11-29): the checker records its broken steps on a review
   * ladder, and until now nothing served them back, so the record
   * was real and the loop stayed open. The bench presents the due
   * ones with the fault the checker named and opens the working
   * where the line can be mended. Records written before faults
   * were kept fall back to the stored step's own record.
   *
   * The loop closes here now (bench loop wave, 2026-11-29): a due
   * step can be rechecked on the bench itself. The recheck runs
   * the real checker over the stored working and folds through
   * the same store the checker surface writes, so the ladder,
   * the desk, and the working all read the same record after.
   * Still broken, the rung advances and the fault refreshes.
   * Mended, the record closes and the scar stays. Merely opening
   * the working still counts as nothing. */
  const [deriveStore, setDeriveStore] = useState(() => {
    try { return loadDeriveStore(); } catch { return { doc: null, ladder: {} }; }
  });
  const [recheckingKey, setRecheckingKey] = useState(null);
  const [recheckOutcomes, setRecheckOutcomes] = useState({});
  const dueSteps = useMemo(() => {
    try {
      const docSteps = deriveStore.doc && Array.isArray(deriveStore.doc.steps) ? deriveStore.doc.steps : [];
      return dueBrokenSteps(deriveStore).map((rec) => {
        const step = docSteps.find((s) => s && s.statement === rec.statement);
        const withFault = rec.fault ? rec : { ...rec, fault: (step && (step.lastFault || step.lastReason)) || "" };
        return { ...withFault, inWorking: Boolean(step) };
      });
    } catch { return []; }
  }, [deriveStore]);

  const recheckStep = async (rec) => {
    if (recheckingKey) return;
    const doc = deriveStore && deriveStore.doc;
    if (!doc) return;
    let claimResults = null;
    if (doc.form === "chain") {
      /* Claim verdicts live on the server, read from the
       * statements store, the same fetch the chain surface
       * makes. If the check does not come back, benchRecheck
       * records nothing and the outcome says so. */
      setRecheckingKey(rec.key);
      try {
        const claimSteps = doc.steps.filter((s) => s && s.kind === "claim");
        const verdicts = {};
        let single = null;
        for (const cs of claimSteps) {
          const res = await fetch("/api/stepcheck", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              steps: [{
                kind: "claim against a paper",
                statement: cs.statement,
                justification: cs.justification || "",
                source: cs.source || undefined,
                position: 1,
              }],
            }),
          });
          const data = res ? await res.json() : null;
          const result = data && Array.isArray(data.results) ? data.results[0] : null;
          if (!result) throw new Error("no verdict");
          verdicts[cs.id] = result;
          single = result;
        }
        claimResults = claimSteps.length === 1 ? single : verdicts;
      } catch {
        claimResults = null;
      }
    }
    const { store: next, outcome } = benchRecheck(deriveStore, rec.key, claimResults, Date.now());
    setRecheckingKey(null);
    if (!outcome) return;
    if (next !== deriveStore) {
      saveDeriveStore(next);
      setDeriveStore(next);
    }
    setRecheckOutcomes((prev) => ({ ...prev, [rec.key]: { ...outcome, statement: rec.statement, title: rec.title } }));
  };

  const outcomeLine = (o) => {
    if (!o) return "";
    if (o.kind === "still broken") {
      const when = o.dueAt ? new Date(o.dueAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : "";
      return "Checked just now. Still broken. " + (o.fault || "The fault is the same as before.") + (when ? " It comes back around on " + when + "." : "");
    }
    if (o.kind === "mended") return "Checked just now. Fixed. This step holds now, and the steps keep a scar where it broke.";
    if (o.kind === "cannot check") return "Checked just now. This step cannot be checked as written. " + (o.reason || "");
    return "The check did not come back, so nothing was recorded. The step stays due.";
  };
  const outcomeList = Object.values(recheckOutcomes);
  /* Mended steps, kept visible (huge audit Dec 07, wave 3): the
     outcome card used to promise a scar in words only. Ladder
     records closed as mended in the last seven days list here with
     the same scar mark the outcome card carries, so a mend stays
     on the bench after the session that made it. Records mended by
     a recheck in this visit stay on their outcome card and are not
     repeated here. */
  const mendedList = useMemo(() => {
    try {
      const ladder = (deriveStore && deriveStore.ladder) || {};
      const now = Date.now();
      const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
      return Object.values(ladder)
        .filter((rec) => rec && rec.mendedAt && now - rec.mendedAt <= WEEK_MS && !recheckOutcomes[rec.key])
        .sort((a, b) => (b.mendedAt || 0) - (a.mendedAt || 0))
        .slice(0, 3);
    } catch { return []; }
  }, [deriveStore, recheckOutcomes]);
  const todayEntry = entries[0];

  const markSession = (id, patch) => {
    const next = mergeSessionRecord(loadObject(BENCH_SESSIONS_KEY), id, patch, Date.now());
    saveJSON(BENCH_SESSIONS_KEY, next);
    setSessions(next);
    return next;
  };
  const openEntry = (id) => {
    setPicked(null); setRevealed(false); setAnswerCounted(true); setScreen({ name: "session", id });
    markSession(id, { openedAt: Date.now() });
    try { window.scrollTo(0, 0); } catch { /* reading fine without it */ }
  };
  const openReview = (id) => { setPicked(null); setRevealed(false); setAnswerCounted(true); setScreen({ name: "review", id }); try { window.scrollTo(0, 0); } catch { /* reading fine without it */ } };
  const goHome = () => { setPicked(null); setRevealed(false); setAnswerCounted(true); setScreen({ name: "home" }); };

  /* The entry named on arrival counts as opened, the same stamp
   * openEntry writes. Consumed once, so later navigation home
   * and back is the reader own move, not a reopening. */
  const initialConsumed = useRef(false);
  useEffect(() => {
    if (initialConsumed.current) return;
    initialConsumed.current = true;
    if (initialEntryId && entries.some((e) => e.id === initialEntryId)) {
      markSession(initialEntryId, { openedAt: Date.now() });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markRead = (id) => {
    const nextRead = mergeStringStore(loadArray(FN_READ_KEY, true), [id]);
    setReadIds(nextRead); saveJSON(FN_READ_KEY, nextRead);
    const nextDays = mergeStringStore(loadArray(FN_DAYS_KEY, true), [todayKey()]);
    setDays(nextDays); saveJSON(FN_DAYS_KEY, nextDays);
  };

  const answer = (entry, idx, isReview) => {
    if (revealed) return;
    setPicked(idx);
    setRevealed(true);
    const correct = idx === entry.question.correct;
    const now = Date.now();
    markRead(entry.id);
    /* The first outcome of the day stands, held inside the
     * merge against the fresh store. Reopening and answering
     * again cannot flip still loose to answered right with no
     * spacing at all, in this tab or a stale one. */
    markSession(entry.id, { answeredAt: now, correct });
    /* A finished Bench sitting is a learning day on her profile,
     * the same as a finished review sitting, so the streak the
     * public copy promises moves on a Bench only day. Calling
     * it again the same day is harmless. */
    recordNovaLearningDay();
    /* One counted answer per due window, decided against the
     * fresh review store: no record yet, or the record was due.
     * Anything else is a same sitting retry and the ladder does
     * not move. */
    const { state: nextReview, counts } = applyEntryReview(loadObject(FN_REVIEW_KEY), entry.id, correct, now);
    setAnswerCounted(counts);
    if (counts) {
      setReviewState(nextReview);
      saveJSON(FN_REVIEW_KEY, nextReview);
      if (!isReview && correct) emitNovaActivity("review", "correct");
    } else {
      setReviewState(nextReview);
    }
  };

  const serif = { fontFamily: "var(--cb-serif)" };
  /* Phone top padding matches the rest of the shell (production
     run, 2026-11-29): at phone width the fixed bar sits over the
     first 56px, so the Bench starts at 76px there like the Desk
     and the checker, not at the desktop 28px that put Nova's
     figure under the bar. The mode comes from the resize aware
     hook, the only sanctioned viewport read. */
  const phoneTop = useIsMobile();
  /* The page ground is the register ground under every palette,
     and the reading column stays centred inside it. */
  const shell = { background: "#0a0908", backgroundImage: "radial-gradient(640px 420px at 50% -160px, rgba(243,231,205,.14), transparent 70%)", color: "#f3efe7", minHeight: "100vh" };
  const col = { maxWidth: 980, margin: "0 auto", padding: (phoneTop ? "64px" : "28px") + " 20px 140px" };
  const goldBtn = {
    ...REGISTER_EDGE, borderRadius: 16, border: "1px solid #2e2820", padding: "10px 18px",
    fontSize: 14, fontWeight: 500, cursor: "pointer", fontFamily: "var(--cb-font)", color: REGISTER_GOLD, minHeight: 44,
    background: "#1e1a14",
  };
  const quietBtn = { ...REGISTER_EDGE, borderRadius: 16, border: "1px solid #2e2820", background: "#171410", color: REGISTER_INK.ink, padding: "10px 18px", fontSize: 14, cursor: "pointer", fontFamily: "var(--cb-font)", minHeight: 44 };
  const eyebrow = { fontSize: 14, letterSpacing: "0.08em", color: REGISTER_GOLD, margin: "0 0 12px", fontWeight: 500 };
  /* Her scar mark (huge audit Dec 07, wave 3): the Desk's scarred
     rule segment in the register gold, a solid bar with a notch
     where the line once broke. It marks a mended step on the
     outcome card and in the mended list, the visible scar the
     copy already promises. */
  const scarMark = { display: "inline-block", width: 22, height: 5, flexShrink: 0, background: "linear-gradient(to right, " + REGISTER_GOLD + " 0 40%, transparent 40% 60%, " + REGISTER_GOLD + " 60% 100%)" };

  /* Her one question, spoken at the bench. She asks, you call it,
   * she reacts. The choices are lines she offers out loud, set as
   * plain rows of text you can tap, not a form in boxes. */
  const spokenQuestion = (entry, isReview) => {
    const mood = revealed ? (picked === entry.question.correct ? "pleased" : "deadpan") : "explaining";
    return (
      <div style={{ marginTop: 30 }}>
        <div style={{ display: "flex", gap: 18, alignItems: "flex-start", flexWrap: "wrap" }}>
          <span style={{ flexShrink: 0 }}>
            <NovaLive state={mood} size={112} framing="bust" surface="nova-home" residentFigure />
          </span>
          <div style={{ flex: "1 1 300px", minWidth: 0 }}>
            <p style={eyebrow}>SHE ASKS ONE THING</p>
            <p style={{ ...serif, fontSize: 20, lineHeight: 1.5, margin: 0 }}>{entry.question.prompt}</p>
            <p style={{ fontSize: 16, color: REGISTER_INK.ink72, margin: "10px 0 0" }}>Call it before you peek at the outcome. She remembers what you said, and so does the ladder.</p>
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          {entry.question.options.map((opt, i) => {
            const isPick = picked === i;
            const isRight = revealed && i === entry.question.correct;
            return (
              <button key={i} onClick={() => answer(entry, i, isReview)} aria-disabled={revealed}
                style={{
                  display: "block", width: "100%", textAlign: "left", color: isRight ? REGISTER_GOLD : REGISTER_INK.ink,
                  background: "transparent", border: "none", borderBottom: "1px solid " + REGISTER_LINE,
                  padding: "13px 4px", fontSize: 16, lineHeight: 1.5,
                  cursor: revealed ? "default" : "pointer", fontFamily: "var(--cb-font)",
                  fontWeight: isPick || isRight ? 500 : 400,
                  opacity: revealed && !isRight && !isPick ? 0.62 : 1,
                }}>
                {opt}
              </button>
            );
          })}
        </div>
        {revealed && (
          <div style={{ marginTop: 18, background: "#171410", ...REGISTER_EDGE, borderRadius: 16, border: "1px solid #2e2820", padding: "16px 18px" }}>
            <p style={{ fontSize: 15, fontWeight: 500, margin: "0 0 8px", color: REGISTER_GOLD }}>{picked === entry.question.correct ? (answerCounted ? "Correct. The ladder records it." : "Correct. The ladder already has today covered.") : "Not yet. Look at it this way."}</p>
            <p style={{ ...serif, fontSize: 16, lineHeight: 1.6, margin: 0 }}>{entry.question.feedback}</p>
            {isReview && (
              <button onClick={() => openEntry(entry.id)} style={{ ...quietBtn, marginTop: 14 }}>Open the bench note</button>
            )}
          </div>
        )}
      </div>
    );
  };

  if (screen.name === "session" || screen.name === "review") {
    const entry = entries.find((e) => e.id === screen.id) || todayEntry;
    const isReview = screen.name === "review";
    const rec = sessions[entry.id] || null;
    const recLabel = sessionDateLabel(rec);
    return (
      <div style={shell}>
        <div style={col}>
        <button onClick={goHome} style={{ ...quietBtn, marginBottom: 22 }}>Back to the bench</button>
        <p style={{ fontSize: 14, letterSpacing: "0.08em", color: REGISTER_GOLD, margin: "0 0 8px", fontWeight: 500 }}>{isReview ? "BACK ON THE BENCH · " + entry.threadTitle.toUpperCase() : "AT THE BENCH · " + entry.threadTitle.toUpperCase()}</p>
        <h1 style={{ ...serif, fontSize: 32, fontWeight: 500, lineHeight: 1.2, margin: "0 0 10px" }}>{entry.title}</h1>
        <p style={{ fontSize: 16, color: REGISTER_INK.ink72, margin: "0 0 18px" }}>
          {isReview
            ? (recLabel ? "We examined this together on " + recLabel + ". She kept it warm. Try the question before you open the note again." : "This one came back around on her ladder. Try the question before you open the note again.")
            : "Her bench note, dated " + entry.dateLabel + ". A notebook observation, not an answer, and no papers sit under it. She will walk it with you."}
        </p>
        {isReview ? spokenQuestion(entry, true) : (
          <>
            <p style={{ ...serif, fontSize: 17, lineHeight: 1.65, margin: 0, whiteSpace: "pre-wrap" }}>{entry.body}</p>
            {spokenQuestion(entry, false)}
            <div style={{ marginTop: 26 }}>
              <button onClick={goHome} style={goldBtn}>Back to the bench</button>
            </div>
          </>
        )}
        </div>
      </div>
    );
  }

  const completedThreads = FIELD_NOTE_THREADS.filter((t) => threadProgress(t, readIds, sessions).complete);
  const onBench = facts.onBench || todayEntry;
  /* A note past the archive line is presented as archive, never
     as the current sitting. A due review is the exception: that
     sitting is happening now, however old the note under it. */
  const onBenchStale = facts.onBenchWhy !== "review" && (facts.onBenchAgeDays ?? 0) > BENCH_ARCHIVE_AFTER_DAYS;
  return (
    <div style={shell}>
      <div style={col}>
      {/* Her greeting bubble at phone width (huge audit Dec 07,
          wave 3): the header bubble hangs absolutely below her
          figure, and at 390px the text column wraps under the
          figure, so the bubble landed on top of the title and
          tagline and ran off the left edge mid word. At phone
          width she speaks through the flow bubble instead: the
          header is a grid with her figure, the title block, and
          her line on their own rows, so the quip sits below the
          title and tagline in flow and nothing is ever positioned
          over the heading. Desktop keeps the shipped header
          bubble beside the title. */}
      <div style={phoneTop
        ? { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gridTemplateAreas: "\"bust\" \"text\" \"bubble\"", rowGap: 6 }
        : { display: "flex", gap: 28, alignItems: "center", flexWrap: "wrap" }}>
        <span style={phoneTop ? { display: "contents" } : { flexShrink: 0 }}>
          <NovaLive state="greeting" size={phoneTop ? 184 : 264} framing="full" surface="nova-home" reviewDue={due.length} bubbleVariant={phoneTop ? "flow" : undefined} />
        </span>
        <div style={phoneTop ? { gridArea: "text", minWidth: 0 } : { flex: "1 1 320px", minWidth: 0 }}>
          <h1 style={{ ...serif, fontSize: phoneTop ? 30 : 42, fontWeight: 500, margin: 0, lineHeight: 1.1 }}>The Bench</h1>
          <p style={{ fontSize: 16, color: REGISTER_GOLD, margin: "6px 0 0" }}>{BENCH_TAGLINE}</p>
          {opening.map((line, i) => (
            <p key={i} style={{ ...serif, fontSize: phoneTop ? 16 : 17, lineHeight: phoneTop ? 1.5 : 1.6, color: i === 0 ? REGISTER_INK.ink : REGISTER_INK.ink72, margin: (phoneTop ? "9px" : "12px") + " 0 0" }}>{line}</p>
          ))}
        </div>
      </div>

      {notebook.paused && (
        <div style={{ marginTop: 22, background: "#171410", ...REGISTER_EDGE, borderRadius: 16, border: "1px solid #2e2820", padding: "14px 16px" }}>
          <p style={{ ...serif, fontSize: 16, margin: 0 }}>{notebook.notice}</p>
        </div>
      )}

      {onBench && (
        /* Cold demo next5 Dec 22: at 320 Examine sat at y 735,
           below the fold, under the teaser sentence. Her figure
           stays 184. The phone stack tightens and the one
           action stands right under the specimen title, before
           the teaser, on every width. */
        <div style={{ marginTop: phoneTop ? 20 : 34, borderTop: "1px solid " + REGISTER_LINE, paddingTop: phoneTop ? 16 : 24 }}>
          <p style={{ ...eyebrow, marginBottom: phoneTop ? 8 : 12 }}>{onBenchStale ? "FROM THE ARCHIVE" : "ON THE BENCH"}</p>
          <div style={{ flex: "1 1 340px", minWidth: 0 }}>
            <p style={{ fontSize: 14, color: REGISTER_GOLD, margin: "0 0 6px" }}>{onBench.dateLabel} · {onBench.threadTitle}</p>
            <h2 style={{ ...serif, fontSize: phoneTop ? 23 : 26, fontWeight: 500, lineHeight: 1.25, margin: "0 0 10px" }}>{onBench.title}</h2>
            <button onClick={() => (facts.onBenchWhy === "review" ? openReview(onBench.id) : openEntry(onBench.id))} style={{ ...goldBtn, marginBottom: 12 }}>Examine it together</button>
            <p style={{ ...serif, fontSize: 16, lineHeight: 1.6, color: REGISTER_INK.ink72, margin: 0 }}>{onBench.body.split(". ")[0]}.</p>
          </div>
        </div>
      )}

      {due.length > 0 && (
        <div style={{ marginTop: 34 }}>
          <p style={eyebrow}>COMING BACK AROUND</p>
          <div style={{ display: "grid", gap: 10 }}>
            {due.map(({ entry }) => (
              /* The due entry already on the bench (huge audit Dec 07,
                 wave 3): it appears as the specimen above, so its card
                 here collapses to one line marked on the bench now
                 instead of repeating the same entry a second time. */
              entry.id === (onBench && onBench.id) ? (
                <button key={entry.id} onClick={() => openReview(entry.id)} style={{ textAlign: "left", background: "#171410", ...REGISTER_EDGE, borderRadius: 16, border: "1px solid #2e2820", padding: "12px 16px", cursor: "pointer", color: REGISTER_INK.ink, fontFamily: "var(--cb-font)", fontSize: 16 }}>
                  <span style={{ ...serif }}>{entry.title}</span>
                  <span style={{ color: REGISTER_INK.ink72 }}> · on the bench now</span>
                </button>
              ) : (
              <button key={entry.id} onClick={() => openReview(entry.id)} style={{ textAlign: "left", background: "#171410", ...REGISTER_EDGE, borderRadius: 16, border: "1px solid #2e2820", padding: "14px 16px", cursor: "pointer", color: REGISTER_INK.ink, fontFamily: "var(--cb-font)" }}>
                <span style={{ fontSize: 14, color: REGISTER_GOLD }}>{entry.dateLabel} · {entry.threadTitle}</span>
                <span style={{ display: "block", ...serif, fontSize: 18, marginTop: 4 }}>{entry.title}</span>
              </button>
              )
            ))}
          </div>
        </div>
      )}

      {(dueSteps.length > 0 || outcomeList.length > 0 || mendedList.length > 0) && (
        <div style={{ marginTop: 34 }}>
          <p style={eyebrow}>BROKEN STEPS, BACK AROUND</p>
          <p style={{ ...serif, fontSize: 16, lineHeight: 1.6, color: REGISTER_INK.ink72, margin: "0 0 14px" }}>Opening counts as nothing. A step moves only when a check runs.</p>
          <div style={{ display: "grid", gap: 10 }}>
            {dueSteps.map((rec) => (
              <div key={rec.key} style={{ ...REGISTER_EDGE, borderRadius: 16, border: "1px solid #2e2820", padding: "14px 16px", background: "#171410" }}>
                <span style={{ fontSize: 14, color: REGISTER_GOLD }}>{rec.title || "Steps from the step checker"}</span>
                <span style={{ display: "block", fontFamily: "var(--cb-mono, monospace)", fontSize: 16, marginTop: 4 }}>{rec.statement}</span>
                <span style={{ display: "block", fontSize: 16, color: REGISTER_INK.ink72, marginTop: 4 }}>{rec.fault || "This step broke when it was last checked."}</span>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
                  {rec.inWorking && (
                    <button onClick={() => recheckStep(rec)} disabled={recheckingKey === rec.key} style={goldBtn}>
                      {recheckingKey === rec.key ? "Checking this step now" : "Recheck this step"}
                    </button>
                  )}
                  {onNavigate && <button onClick={() => onNavigate("derive")} style={quietBtn}>Open the steps</button>}
                </div>
              </div>
            ))}
            {outcomeList.map((o) => (
              <div key={"outcome-" + o.key} style={{ ...REGISTER_EDGE, borderRadius: 16, border: "1px solid #2e2820", padding: "14px 16px", background: "#1e1a14" }}>
                {o.kind === "mended" && (
                  <span style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                    <span aria-hidden="true" style={scarMark} />
                    <span style={{ fontSize: 14, color: REGISTER_GOLD }}>Mended</span>
                  </span>
                )}
                <span style={{ fontSize: 14, color: REGISTER_GOLD }}>{o.title || "Steps from the step checker"}</span>
                <span style={{ display: "block", fontFamily: "var(--cb-mono, monospace)", fontSize: 16, marginTop: 4 }}>{o.statement}</span>
                <span style={{ display: "block", fontSize: 16, color: REGISTER_INK.ink72, marginTop: 4 }}>{outcomeLine(o)}</span>
                {o.moved && o.moved.length > 0 && (
                  <span style={{ display: "block", fontSize: 16, color: REGISTER_INK.ink72, marginTop: 8 }}>{o.moved.map((m) => (m.kind === "mended" ? "This check also closed " + m.statement + "." : "This check also found " + m.statement + " broken.")).join(" ")}</span>
                )}
                {o.kind === "still broken" && onNavigate && <button onClick={() => onNavigate("derive")} style={{ ...quietBtn, marginTop: 12 }}>Open the steps to fix it</button>}
              </div>
            ))}
          </div>
          {mendedList.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <p style={eyebrow}>MENDED</p>
              {mendedList.map((rec) => (
                <div key={rec.key} style={{ display: "flex", gap: 10, alignItems: "baseline", padding: "10px 0", borderTop: "1px solid " + REGISTER_LINE }}>
                  <span aria-hidden="true" style={scarMark} />
                  <span style={{ fontFamily: "var(--cb-mono, monospace)", fontSize: 16, minWidth: 0 }}>{rec.statement}</span>
                  <span style={{ fontSize: 14, color: REGISTER_INK.ink72, flexShrink: 0 }}>Mended {rec.mendedAt ? new Date(rec.mendedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : ""}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {completedThreads.length > 0 && (
        <div style={{ marginTop: 34 }}>
          <p style={eyebrow}>HER SHELF</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {completedThreads.map((t) => (
              <span key={t.id} style={{ ...REGISTER_EDGE, borderRadius: 16, border: "1px solid #2e2820", padding: "8px 14px", fontSize: 14, background: "#171410" }}>{t.shelfObject} · {t.title}</span>
            ))}
          </div>
        </div>
      )}

      <div style={{ marginTop: 38 }}>
        <p style={eyebrow}>BENCH NOTES</p>
        <p style={{ ...serif, fontSize: 16, lineHeight: 1.6, color: REGISTER_INK.ink72, margin: "0 0 14px" }}>{facts.notesStale
          ? "Written " + entries[entries.length - 1].dateLabel + " to " + entries[0].dateLabel + ". Notebook observations, not answers. No papers under them."
          : "Nova writes up each sitting as a dated note. These are her notebook observations, not answers. No papers sit under them. Open one and she will examine it with you."}</p>
        <div style={{ display: "grid", gap: 12 }}>
          {/* The featured note above is this entry already
              (next4 lane C). The list holds the rest, so the
              same date, title, and first sentence never stand
              twice on one screen. */}
          {entries.filter((entry) => !onBench || entry.id !== onBench.id).map((entry, i) => {
            const rec = sessions[entry.id] || null;
            const recLabel = sessionDateLabel(rec);
            const examined = entryExamined(entry.id, readIds, sessions);
            return (
              <button key={entry.id} onClick={() => openEntry(entry.id)} style={{
                textAlign: "left",
                ...REGISTER_EDGE, borderRadius: 16, border: "1px solid #2e2820", padding: "16px 18px", cursor: "pointer", color: REGISTER_INK.ink, fontFamily: "var(--cb-font)",
                background: entryIsToday(entry) && !facts.notesStale ? "#1e1a14" : "#171410",
              }}>
                <span style={{ fontSize: 14, color: REGISTER_GOLD }}>{i === 0 && entryIsToday(entry) ? "Today · " : ""}{entry.dateLabel} · {entry.threadTitle}</span>
                <span style={{ display: "block", ...serif, fontSize: 21, fontWeight: 500, marginTop: 5 }}>{entry.title}</span>
                <span style={{ display: "block", fontSize: 16, color: REGISTER_INK.ink72, marginTop: 5, lineHeight: 1.5 }}>{entry.body.split(". ")[0]}.</span>
                <span style={{ display: "block", fontSize: 14, color: REGISTER_GOLD, marginTop: 8 }}>
                  {rec && rec.answeredAt ? "Session · " + (recLabel || entry.dateLabel) + (rec.correct ? " · answered right" : " · still loose, it will come back around")
                    : examined ? "Examined · in your record"
                    : rec && rec.openedAt ? "Opened · " + (recLabel || entry.dateLabel) + " · one question waiting"
                    : "Not examined yet · one question waiting"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ marginTop: 34 }}>
        <p style={eyebrow}>THREADS SHE KEEPS</p>
        <div style={{ display: "grid", gap: 10 }}>
          {FIELD_NOTE_THREADS.map((t) => {
            const prog = threadProgress(t, readIds, sessions);
            return (
              <div key={t.id} style={{ ...REGISTER_EDGE, borderRadius: 16, border: "1px solid #2e2820", padding: "14px 16px", background: "#171410" }}>
                <span style={{ display: "block", ...serif, fontSize: 18, fontWeight: 500, lineHeight: 1.35 }}>{t.title}</span>
                <span style={{ display: "block", fontSize: 16, color: REGISTER_INK.ink72, marginTop: 4, lineHeight: 1.55 }}>{t.intro}</span>
                <span style={{ display: "block", fontSize: 14, color: REGISTER_GOLD, marginTop: 7, lineHeight: 1.5 }}>{prog.done} of {prog.total} entries examined{prog.complete ? " · " + t.shelfObject + " is on her shelf" : " · finishes with " + t.shelfObject.toLowerCase()}</span>
              </div>
            );
          })}
        </div>
      </div>
      </div>
    </div>
  );
}

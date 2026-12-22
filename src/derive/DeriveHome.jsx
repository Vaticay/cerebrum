import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  loadDeriveStore, saveDeriveStore, applyWork,
  firstSeedDerivation, blankDerivation, chainSeedDerivation,
} from "./deriveStore.js";
import * as deriveStore from "./deriveStore.js";
import DerivationSurface, { saveResultFailed } from "./DerivationSurface.jsx";

/* The derive working view as the app mounts it: the derivation
 * surface over the guest local store. The first visit seeds the
 * starter derivation (the garden perimeter, whose third line is
 * wrong on purpose: the surface opens on work the checker can
 * catch). A seed signal from the desk (Paste worked steps) starts
 * a blank derivation instead. Work reports from the surface are
 * folded into the store, which is what puts broken steps on the
 * review ladder and the derivation on the desk.
 *
 * Checker door wave, 2026-11-29: the surface's head offers the
 * same two starts the foot of this page offers, in the same
 * words, so they are passed down as callbacks. They run through
 * startWorking, so the replace confirmation guards them exactly
 * as it guards the foot links. */

/* Desk requests are consumed once, on whichever mount first sees
 * them (evening wave Dec 19 2026, hunter item H1). The desk sets
 * the request and switches the view in the same action, so this
 * component mounts already carrying it. Refs initialised to the
 * incoming values made every desk door dead. The consumed markers
 * live outside the component instead: a fresh request runs on the
 * mount that carries it, and the same stale request still sitting
 * in the app state on a later visit does not restart the working.
 * Requests count up from 1 and no request reads 0 or nothing, so
 * a mount with no request stays quiet. A page reload resets the
 * markers and the app request together. */
let consumedSeedSignal = 0;
let consumedStartSeq = 0;
function shouldConsumeRequest(consumed, incoming) {
  return typeof incoming === "number" && incoming > 0 && incoming > consumed;
}

export default function DeriveHome({ theme = "light", seedSignal = 0, startRequest = null }) {
  const [boot] = useState(() => {
    const loaded = loadDeriveStore();
    if (loaded.doc) return { store: loaded, saveFailed: false };
    const seeded = { ...loaded, doc: firstSeedDerivation() };
    return { store: seeded, saveFailed: saveResultFailed(saveDeriveStore(seeded)) };
  });
  const [store, setStore] = useState(boot.store);
  const [saveFailed, setSaveFailed] = useState(boot.saveFailed);
  const storeRef = useRef(store);
  storeRef.current = store;

  /* A save that the browser refused is named on the surface
   * (hunter item M8). The store returns its result now. Silence
   * from an older store shape proves nothing either way, so only
   * an explicit failure raises the note and only an explicit
   * success clears it. */
  /* The claim form is kept beside the document and the surface
   * writes it straight to the store, so every save from here
   * folds the kept form back in first. Without this, a stale
   * in memory store would wipe the claim the reader just typed,
   * or bring back one they just cleared. */
  const persist = (next) => {
    const kept = loadDeriveStore().claimForm;
    const folded = { ...next, claimForm: kept };
    storeRef.current = folded;
    setStore(folded);
    noteSave(saveDeriveStore(folded));
    return folded;
  };

  const noteSave = (result) => {
    if (saveResultFailed(result)) setSaveFailed(true);
    else if (result === true || (result && (result.ok === true || result.saved === true))) {
      setSaveFailed(false);
    }
  };

  useEffect(() => {
    if (!shouldConsumeRequest(consumedSeedSignal, seedSignal)) return;
    consumedSeedSignal = seedSignal;
    /* Starting over a working with lines on it is destructive and
       used to happen silently (production run, 2026-11-29): the
       desk's Paste worked steps replaced the stored working
       wholesale, scars and all, with no warning and no way back.
       It asks first now, in plain words. */
    if (!confirmReplace(storeRef.current.doc)) return;
    clearStoredClaimForm(noteSave);
    persist({ ...storeRef.current, doc: blankDerivation() });
    // noteSave only reads the save result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedSignal]);

  const onWork = useCallback((work) => {
    const next = applyWork(storeRef.current, work);
    if (next !== storeRef.current) {
      persist(next);
      /* Wave five, 2026-12-07 (D2): the store used to update only
         its ref and localStorage here, so the surface kept
         rendering the starter flag it mounted with even after
         the saved flag had flipped. The state update lets the
         live surface follow the stored flag in the same render
         as the edit. The surface keeps its own steps state, so
         this never resets the work in progress. */
    }
  }, []);

  /* Which mode the surface is in, reported by the surface (wave
   * five, 2026-12-07, D7): the foot offers "Mark these steps
   * done" only in algebra mode with a written step. */
  const [surfaceMode, setSurfaceMode] = useState("algebra");

  const startWorking = (make) => {
    if (!confirmReplace(storeRef.current.doc)) return;
    /* Starting over clears the kept claim form too, and only once
     * the reader has agreed to start over. A declined replace
     * keeps every word. */
    clearStoredClaimForm(noteSave);
    persist({ ...storeRef.current, doc: make() });
    setSurfaceMode("algebra");
  };

  /* A New work request from the desk (panel wave, 2026-11-29):
   * the desk offers the two modes as choices, and the choice
   * arrives here as a request carrying its kind. It starts the
   * same fresh workings the foot of this page starts, under the
   * same replace confirmation. */
  useEffect(() => {
    if (!shouldConsumeRequest(consumedStartSeq, startRequest ? startRequest.seq : 0)) return;
    consumedStartSeq = startRequest.seq;
    startWorking(startRequest.kind === "chain" ? chainSeedDerivation : blankDerivation);
    // startWorking reads the live store ref; the seq guards reruns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startRequest]);

  /* Closing a working (panel wave, 2026-11-29): done is a state
   * on the stored document, not a deletion. The desk reads it and
   * shows the working as done; reopening clears it. The lines,
   * scars, and ladder records are untouched either way. */
  const toggleDone = () => {
    const cur = storeRef.current;
    if (!cur.doc) return;
    persist({ ...cur, doc: { ...cur.doc, done: !cur.doc.done, updatedAt: Date.now() } });
  };

  const doc = store.doc;
  if (!doc) return null;
  /* D7: "Mark these steps done" is an algebra mode affordance
     for a working with something written. It stays hidden on a
     blank working, in claim mode, and on a chain working. A
     working already marked done keeps its Reopen button. */
  const hasWrittenStep = Array.isArray(doc.steps) &&
    doc.steps.some((s) => s && String(s.statement || "").trim());
  const showMarkDone = (doc.form === "algebra" && surfaceMode === "algebra" && hasWrittenStep) || doc.done;
  return (
    <>
      <DerivationSurface
        key={doc.id}
        problem={doc}
        theme={theme}
        onWork={onWork}
        onMode={setSurfaceMode}
        onStartBlank={() => startWorking(blankDerivation)}
        onStartChain={() => startWorking(chainSeedDerivation)}
        saveFailed={saveFailed}
      />
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "18px 32px 140px", display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", background: theme === "dark" ? "#0a0908" : "transparent", color: theme === "dark" ? "#f3efe7" : "inherit" }}>
        {/* Dec 13 2026: on the starter working the surface already
            shows these two start buttons at the top, so the foot
            row repeating them was the same choice twice. The
            foot buttons stay only when the surface has none. */}
        {!doc.starter && (<>
        <button
          type="button"
          onClick={() => startWorking(blankDerivation)}
          style={{ background: theme === "dark" ? "#171410" : "#fffdf8", border: "1px solid " + (theme === "dark" ? "#3a332a" : "#ddd3bd"), borderRadius: 999, padding: "10px 18px", minHeight: 44, cursor: "pointer", fontSize: 14.5, fontWeight: 500, color: "inherit", fontFamily: "inherit" }}
        >
          Start blank steps
        </button>
        <button
          type="button"
          onClick={() => startWorking(chainSeedDerivation)}
          style={{ background: theme === "dark" ? "#171410" : "#fffdf8", border: "1px solid " + (theme === "dark" ? "#3a332a" : "#ddd3bd"), borderRadius: 999, padding: "10px 18px", minHeight: 44, cursor: "pointer", fontSize: 14.5, fontWeight: 500, color: "inherit", fontFamily: "inherit" }}
        >
          Start from a claim
        </button>
        </>)}
        {showMarkDone ? (
          <button
            type="button"
            onClick={toggleDone}
            style={{ background: theme === "dark" ? "#171410" : "#fffdf8", border: "1px solid " + (theme === "dark" ? "#3a332a" : "#ddd3bd"), borderRadius: 999, padding: "10px 18px", minHeight: 44, cursor: "pointer", fontSize: 14.5, fontWeight: 500, color: "inherit", fontFamily: "inherit" }}
          >
            {doc.done ? "Reopen these steps" : "Mark these steps done"}
          </button>
        ) : null}
        {doc.done ? (
          <span style={{ fontSize: 15, color: "inherit" }}>These steps are done. They show as done on your desk.</span>
        ) : null}
      </div>
    </>
  );
}

/* The claim form store contract, guarded the same way the
 * surface guards it: clearClaimForm may not exist in this tree
 * yet, and its absence must never break a start over. */
function clearStoredClaimForm(noteSave) {
  if (typeof deriveStore.clearClaimForm !== "function") return;
  try {
    noteSave(deriveStore.clearClaimForm());
  } catch {
    noteSave(false);
  }
}

function confirmReplace(doc) {
  const written = doc && Array.isArray(doc.steps)
    ? doc.steps.some((s) => s && String(s.statement || "").trim())
    : false;
  if (!written) return true;
  if (typeof window === "undefined" || typeof window.confirm !== "function") return true;
  return window.confirm("Start over? The steps on this page will be cleared. Any broken steps already saved for review stay saved.");
}

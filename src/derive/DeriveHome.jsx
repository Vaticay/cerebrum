import React, { useCallback, useEffect, useRef, useState } from "react";
import DerivationSurface from "./DerivationSurface.jsx";
import {
  loadDeriveStore, saveDeriveStore, applyWork,
  firstSeedDerivation, blankDerivation, chainSeedDerivation,
} from "./deriveStore.js";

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

export default function DeriveHome({ theme = "light", seedSignal = 0, startRequest = null }) {
  const [store, setStore] = useState(() => {
    const loaded = loadDeriveStore();
    if (loaded.doc) return loaded;
    const seeded = { ...loaded, doc: firstSeedDerivation() };
    saveDeriveStore(seeded);
    return seeded;
  });
  const storeRef = useRef(store);
  storeRef.current = store;

  const lastSeed = useRef(seedSignal);
  useEffect(() => {
    if (seedSignal === lastSeed.current) return;
    lastSeed.current = seedSignal;
    /* Starting over a working with lines on it is destructive and
       used to happen silently (production run, 2026-11-29): the
       desk's Paste worked steps replaced the stored working
       wholesale, scars and all, with no warning and no way back.
       It asks first now, in plain words. */
    if (!confirmReplace(storeRef.current.doc)) return;
    const next = { ...storeRef.current, doc: blankDerivation() };
    storeRef.current = next;
    setStore(next);
    saveDeriveStore(next);
  }, [seedSignal]);

  const onWork = useCallback((work) => {
    const next = applyWork(storeRef.current, work);
    if (next !== storeRef.current) {
      storeRef.current = next;
      saveDeriveStore(next);
      /* Wave five, 2026-12-07 (D2): the store used to update only
         its ref and localStorage here, so the surface kept
         rendering the starter flag it mounted with even after
         the saved flag had flipped. The state update lets the
         live surface follow the stored flag in the same render
         as the edit. The surface keeps its own steps state, so
         this never resets the work in progress. */
      setStore(next);
    }
  }, []);

  /* Which mode the surface is in, reported by the surface (wave
   * five, 2026-12-07, D7): the foot offers "Mark these steps
   * done" only in algebra mode with a written step. */
  const [surfaceMode, setSurfaceMode] = useState("algebra");

  const startWorking = (make) => {
    if (!confirmReplace(storeRef.current.doc)) return;
    const next = { ...storeRef.current, doc: make() };
    storeRef.current = next;
    setStore(next);
    setSurfaceMode("algebra");
    saveDeriveStore(next);
  };

  /* A New work request from the desk (panel wave, 2026-11-29):
   * the desk offers the two modes as choices, and the choice
   * arrives here as a request carrying its kind. It starts the
   * same fresh workings the foot of this page starts, under the
   * same replace confirmation. */
  const lastStartSeq = useRef(startRequest ? startRequest.seq : 0);
  useEffect(() => {
    if (!startRequest || startRequest.seq === lastStartSeq.current) return;
    lastStartSeq.current = startRequest.seq;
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
    const next = { ...cur, doc: { ...cur.doc, done: !cur.doc.done, updatedAt: Date.now() } };
    storeRef.current = next;
    setStore(next);
    saveDeriveStore(next);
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

function confirmReplace(doc) {
  const written = doc && Array.isArray(doc.steps)
    ? doc.steps.some((s) => s && String(s.statement || "").trim())
    : false;
  if (!written) return true;
  if (typeof window === "undefined" || typeof window.confirm !== "function") return true;
  return window.confirm("Start over? The steps on this page will be cleared. Any broken steps already saved for review stay saved.");
}

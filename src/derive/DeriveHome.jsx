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
 * review ladder and the derivation on the desk. */

export default function DeriveHome({ theme = "light", seedSignal = 0 }) {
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
    }
  }, []);

  const startWorking = (make) => {
    if (!confirmReplace(storeRef.current.doc)) return;
    const next = { ...storeRef.current, doc: make() };
    storeRef.current = next;
    setStore(next);
    saveDeriveStore(next);
  };

  const doc = store.doc;
  if (!doc) return null;
  return (
    <>
      <DerivationSurface
        key={doc.id}
        problem={doc}
        theme={theme}
        onWork={onWork}
      />
      <div style={{ maxWidth: 1120, margin: "0 auto", padding: "0 48px 56px", display: "flex", gap: 26, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={() => startWorking(blankDerivation)}
          style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 15, textDecoration: "underline", textUnderlineOffset: 3, color: "inherit", fontFamily: "inherit" }}
        >
          Start a blank working
        </button>
        <button
          type="button"
          onClick={() => startWorking(chainSeedDerivation)}
          style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 15, textDecoration: "underline", textUnderlineOffset: 3, color: "inherit", fontFamily: "inherit" }}
        >
          Start a claim chain
        </button>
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
  return window.confirm("Replace the working on this page? Its lines will be cleared. Broken steps already on the review ladder stay there.");
}

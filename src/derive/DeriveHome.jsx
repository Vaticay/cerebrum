import React, { useCallback, useEffect, useRef, useState } from "react";
import DerivationSurface from "./DerivationSurface.jsx";
import {
  loadDeriveStore, saveDeriveStore, applyWork,
  firstSeedDerivation, blankDerivation,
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

  const doc = store.doc;
  if (!doc) return null;
  return (
    <DerivationSurface
      key={doc.id}
      problem={doc}
      theme={theme}
      onWork={onWork}
    />
  );
}

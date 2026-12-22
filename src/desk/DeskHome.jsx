import React, { useEffect, useMemo, useRef, useState } from "react";
import TutorDesk from "./TutorDesk.jsx";
import { buildDeskData } from "./deskData.js";
import { loadDeriveStore } from "../derive/deriveStore.js";
import {
  loadAwayStore, saveAwayStore, heldDoiSince, planAwayCheck,
  filterAwayEvents, applyAwayCheck, buildAwayLines, fetchAwayEvents,
} from "./awayChanges.js";

/* The Desk home with its away news attached (propagation slice
 * one, 2026-11-29). TutorDesk stays a pure render of the shape it
 * is handed; this wrapper does the one piece of live work the
 * desk needs: it reads the evidence event log for the DOIs the
 * user's held work rests on, builds the lines from what changed,
 * and only then records the check, so the news is delivered
 * once. The fetch asks in batches of 20 DOIs and answers null
 * unless every batch landed whole, so a failed or cut batch
 * advances nothing: undelivered news is not discarded.
 *
 * The check is per DOI, not per visit (evening Dec 22, lane B,
 * hunter item 4). The Desk mounts before the signed in pull
 * merges account saved papers, so a visit stamp advanced at
 * mount skipped the news of every paper that arrived after it.
 * Now the held set is watched while the Desk stands: when the
 * account merge lands, the new DOIs check from when each paper
 * was saved, and only DOIs actually checked move. A first visit
 * still stamps silently, because nothing was held across an
 * absence yet. */

export default function DeskHome({ saved, history, collections, onOpenItem, onAsk, onIntakeAction, onOpenProject, onNewWork }) {
  const [away, setAway] = useState([]);
  const base = useMemo(
    () => buildDeskData({ saved, history, collections }),
    [saved, history, collections]
  );
  /* The held signature: which DOIs are held and from when. The
     check reruns only when that set changes, which is exactly
     when account papers merge in or work is saved or dropped
     while the Desk stands. */
  const signature = useMemo(() => {
    const held = heldDoiSince(loadDeriveStore().doc, saved);
    return Object.keys(held).sort().map((doi) => doi + "@" + held[doi]).join("|");
  }, [saved]);
  const attemptedRef = useRef(null);
  const runningRef = useRef(false);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const latestRef = useRef({ signature, saved });
  latestRef.current = { signature, saved };
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    /* One check at a time. A merge landing mid fetch marks the
       check pending, and the loop reads the latest held set
       when the running check lands, so no DOI is skipped and
       two checks never write the reading position over each
       other. A signature already attempted does not retry in a
       loop after a failed fetch; the next held change or the
       next Desk visit tries again, and nothing advanced. */
    const run = async () => {
      if (runningRef.current) { pendingRef.current = true; return; }
      runningRef.current = true;
      try {
        for (;;) {
          pendingRef.current = false;
          const { signature: sig, saved: heldSaved } = latestRef.current;
          if (attemptedRef.current === sig) break;
          attemptedRef.current = sig;
          const store = loadAwayStore();
          const now = Date.now();
          const doc = loadDeriveStore().doc;
          const plan = planAwayCheck(store, doc, heldSaved, now);
          if (!plan.dois.length) {
            if (mountedRef.current) saveAwayStore(applyAwayCheck(store, plan, [], now));
          } else {
            const fetched = await fetchAwayEvents(plan.dois, plan.fetchSince);
            if (fetched !== null && mountedRef.current) {
              const events = filterAwayEvents(fetched, plan.sinceByDoi);
              const lines = buildAwayLines(events, { doc, saved: heldSaved }, store.seenIds);
              if (lines.length) {
                setAway((prev) => {
                  const seen = new Set(prev.map((l) => l.id));
                  return [...lines.filter((l) => !seen.has(l.id)), ...prev];
                });
              }
              saveAwayStore(applyAwayCheck(store, plan, lines, now));
            }
          }
          if (!pendingRef.current) break;
        }
      } finally {
        runningRef.current = false;
      }
    };
    run();
    // The signature is the trigger. saved rides with it through
    // latestRef, because the signature is built from saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return (
    <TutorDesk
      data={{ ...base, away }}
      onOpenItem={onOpenItem}
      onAsk={onAsk}
      onIntakeAction={onIntakeAction}
      onOpenProject={onOpenProject}
      onNewWork={onNewWork}
    />
  );
}

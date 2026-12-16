import React, { useEffect, useMemo, useState } from "react";
import TutorDesk from "./TutorDesk.jsx";
import { buildDeskData } from "./deskData.js";
import { loadDeriveStore } from "../derive/deriveStore.js";
import {
  loadAwayStore, saveAwayStore, heldDois, buildAwayLines, fetchAwayEvents,
} from "./awayChanges.js";

/* The Desk home with its away news attached (propagation slice
 * one, 2026-11-29). TutorDesk stays a pure render of the shape it
 * is handed; this wrapper does the one piece of live work the
 * desk needs: on mount, it reads the evidence event log for the
 * DOIs the user's held work rests on, builds the lines from what
 * changed since the last visit stamp, and only then advances the
 * stamp and records the shown event ids, so the news is delivered
 * once. The fetch asks in batches of 20 DOIs and answers null
 * unless every batch landed whole, so a failed or cut batch
 * advances nothing: undelivered news is not discarded, and the
 * stamp only moves past news that was actually delivered. A
 * first visit stamps silently, because nothing was
 * held across an absence yet. */

export default function DeskHome({ saved, history, collections, onOpenItem, onAsk, onIntakeAction, onOpenProject, onNewWork }) {
  const [away, setAway] = useState([]);
  const base = useMemo(
    () => buildDeskData({ saved, history, collections }),
    [saved, history, collections]
  );

  useEffect(() => {
    let live = true;
    (async () => {
      const store = loadAwayStore();
      const now = Date.now();
      if (!store.lastVisitMs) {
        saveAwayStore({ lastVisitMs: now, seenIds: store.seenIds });
        return;
      }
      const doc = loadDeriveStore().doc;
      const dois = heldDois(doc, saved);
      if (!dois.length) {
        saveAwayStore({ lastVisitMs: now, seenIds: store.seenIds });
        return;
      }
      const events = await fetchAwayEvents(dois, store.lastVisitMs);
      if (!live || events === null) return;
      const lines = buildAwayLines(events, { doc, saved }, store.seenIds);
      if (!live) return;
      setAway(lines);
      saveAwayStore({
        lastVisitMs: now,
        seenIds: [...store.seenIds, ...lines.map((l) => l.id)],
      });
    })();
    return () => { live = false; };
    // Mount once per desk visit: the stamp is a visit boundary,
    // not a subscription.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

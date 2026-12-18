/**
 * inbox.jsx — Inbox / messaging UI.
 *
 * Extracted from CerebrumApp.jsx (monolith split, 2026-10-07).
 * InboxView: DM thread list + active thread view (E2EE, attachments).
 * ReportConductModal: shared by InboxView (exported).
 * PaperSharePicker: sends a paper card into a conversation (exported).
 */

import React, { useState, useRef, useEffect, useMemo } from "react";
import { apiDataAction, toast, REPORT_REASONS, apiDataGet, cbNotify, cbBlip, avatarSkin, relativeTime, accentInk, statusBad, statusGood } from "./appUtils.js";
import { useKeyboardInset } from "./keyboardInset.js";
import { historyNav } from "./historyNav.js";
import { withAlpha, STATUS, FONT_SIZES, RADIUS, TRACKING, TYPE, Z, SHADOW, SP, Icon, UIButton } from "./designSystem.jsx";
import { ensureE2EEDevice, decryptThreadMessages, encryptMessage, upgradeThread, getSafetyNumber, markSafetyNumberVerified, getRecoveryPhrase, isRecoveryPhraseConfirmed, confirmRecoveryPhrase, getBackupInfo } from "./e2ee/messaging.js";
import { REGISTER_GOLD } from "./registerTokens.js";

/* The trust action sits inside the restored Inbox panels, so it
   takes the active surface's accessible action color rather than
   imposing a ground or ink from another surface system. */
function TrustStripAction({ children, onClick, disabled, color }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      style={{ background: "none", border: "none", padding: "8px 0", minHeight: 44, cursor: disabled ? "default" : "pointer", color: color || REGISTER_GOLD, fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, opacity: disabled ? 0.55 : 1 }}>
      {children}
    </button>
  );
}
import { safeHref } from "./textUtils.js";
import { Dialog, ModalChrome } from "./flowcharts.jsx";

/* Group threads need to tell speakers apart at a glance. One stable
   color per person, hashed from their id, so the same researcher is
   the same color in every group and on every visit.
   2026-10-19 (S7b, tail 28): the colors are derived from the active
   accent instead of eight hardcoded hues that belonged to no palette.
   Each person keeps a fixed hue offset from the accent, and the
   lightness follows the palette ground (lighter on dark grounds,
   darker on light ones), so every palette reads correctly. */
const SENDER_COLORS = [0, 45, 90, 135, 180, 225, 270, 315];
function senderColor(seed, accentHex, P) {
  const s = String(seed || "");
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) >>> 0;
  const offset = SENDER_COLORS[h % SENDER_COLORS.length];
  const hex = typeof accentHex === "string" && /^#[0-9a-fA-F]{6}$/.test(accentHex) ? accentHex : "#8ba888";
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  let hue = 0;
  if (d) {
    if (mx === r) hue = ((g - b) / d) % 6;
    else if (mx === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    hue *= 60; if (hue < 0) hue += 360;
  }
  const sat = d ? Math.min(0.7, Math.max(0.35, d / (1 - Math.abs(2 * l - 1) || 1))) : 0.45;
  const light = P && P.dark ? 68 : 32;
  return `hsl(${Math.round((hue + offset) % 360)}, ${Math.round(sat * 100)}%, ${light}%)`;
}

/* One idempotency key per send the reader initiates. It is born
   with the send, rides on the optimistic row and in the durable
   outbox (see InboxView), and is reused verbatim by every retry of
   that send, so the server can tell "the same send again" apart
   from "a new message that happens to read the same" and answer a
   retry with the row it already stored instead of a duplicate.
   Random, not sequential: two devices sending in the same
   millisecond must not land on the same key. Encrypted sends derive
   one key per recipient device from this base key. */
function newClientMsgId() {
  try {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    let hex = "";
    for (const b of bytes) hex += b.toString(16).padStart(2, "0");
    return "cmid-" + hex;
  } catch {
    return "cmid-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 0xffffffff).toString(36);
  }
}

/* URLs and DOIs inside a message were dead text: in a tool built
   around sharing papers, every pasted source had to be copied by hand
   before it could be opened. Linkify both. A DOI becomes its resolver
   link and reads as the paper's permanent address. */
const MSG_LINK_RE = /((?:https?:\/\/|www\.)[^\s<]+|doi:\s*10\.[^\s<]+|10\.\d{4,9}\/[^\s<]+)/gi;
/* Split sentence punctuation off the end of a matched link
   (afternoon wave Dec 16, hunter item 8): the URL branch always
   did this, the DOI branches did not, so a DOI pasted at the end
   of a sentence linked with the full stop inside the resolver
   address. Closing brackets need care, since a DOI can
   legitimately end in a bracket pair: a balanced closing
   bracket stays in the link, an unbalanced one (the sentence
   wrapped the DOI in brackets) moves to the suffix, and the
   scan repeats so mixed tails like ")." or ".," split whole. */
function splitLinkTrail(part) {
  let end = part.length;
  while (end > 0) {
    const ch = part[end - 1];
    if (".,;:!?".includes(ch)) { end--; continue; }
    if (ch === ")" || ch === "]" || ch === "}") {
      const open = ch === ")" ? "(" : ch === "]" ? "[" : "{";
      const body = part.slice(0, end);
      const opens = body.split(open).length - 1;
      const closes = body.split(ch).length - 1;
      if (closes > opens) { end--; continue; }
    }
    break;
  }
  return [part.slice(0, end), part.slice(end)];
}
function renderLinkedText(text) {
  const parts = String(text || "").split(MSG_LINK_RE);
  return parts.map((part, i) => {
    if (!part) return null;
    const isLink = /^(?:https?:\/\/|www\.)/i.test(part) || /^doi:\s*10\./i.test(part) || /^10\.\d{4,9}\//.test(part);
    if (!isLink) return <React.Fragment key={i}>{part}</React.Fragment>;
    const [core, suffix] = splitLinkTrail(part);
    let href = core;
    const label = core;
    if (/^(?:https?:\/\/|www\.)/i.test(core)) {
      if (/^www\./i.test(href)) href = "https://" + href;
    } else if (/^doi:/i.test(core)) {
      href = "https://doi.org/" + core.replace(/^doi:\s*/i, "");
    } else {
      href = "https://doi.org/" + core;
    }
    return (
      <React.Fragment key={i}>
        <a href={safeHref(href)} target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}>{label}</a>{suffix}
      </React.Fragment>
    );
  });
}

/* Build the paper attachment the server already accepts from any
   source shaped object in the app: an answer source, a bibliography
   entry, or a saved paper. One builder, so every Share action sends
   the same card the thread view already knows how to render. */
function paperAttachmentFromSource(source) {
  const s = source || {};
  const rawDoi = String(s.doi || s.DOI || "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/\/+$/, "").trim();
  const doi = /^10\.\d{4,9}\//.test(rawDoi) ? rawDoi : null;
  const title = String(s.title || "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 300) || "Paper";
  const url = String(s.url || "").trim() || (doi ? "https://doi.org/" + doi : "");
  return {
    kind: "paper",
    title,
    url,
    meta: {
      journal: s.journal ? String(s.journal).slice(0, 200) : null,
      year: s.year ? String(s.year).slice(0, 20) : null,
      authors: s.authors ? String(s.authors).replace(/<[^>]+>/g, "").slice(0, 300) : null,
      doi,
    },
  };
}

/* Share a paper into a conversation in one tap. Picking an existing
   thread sends the paper card there at once. Picking a person starts
   a thread through the normal start path, which applies the consent
   policy on the server, and then sends the card into it. */
function PaperSharePicker({ P, accent, at, paper, threads, onClose, onSent }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [busyKey, setBusyKey] = useState("");
  /* Site debug P1, 2026-11-06: a failed search is its own state, not
     an empty list. apiDataGet returns null on failure and never
     throws, so the old (d && d.items) || [] turned a search that
     never ran into "Nobody matches that". */
  const [searchFailed, setSearchFailed] = useState(false);
  const [searchRetry, setSearchRetry] = useState(0);
  /* Stale answer guard, the searchSeq pattern from Find People. A
     slow answer for an old query must never land under the new one,
     because a row here sends the paper at once. Results clear the
     moment the query changes, so nobody from the old search stays
     tappable while the new one runs. */
  const shareSearchSeqRef = useRef(0);
  const shareSearchQueryRef = useRef("");
  const att = paperAttachmentFromSource(paper);
  useEffect(() => {
    const q = query.trim();
    const seq = ++shareSearchSeqRef.current;
    if (shareSearchQueryRef.current !== q) { shareSearchQueryRef.current = q; setResults([]); }
    if (q.length < 2) { setResults([]); setSearching(false); setSearchFailed(false); return; }
    setSearching(true);
    const t = setTimeout(() => {
      apiDataGet("search-users", { q }).then((d) => {
        if (seq !== shareSearchSeqRef.current) return;
        if (d && Array.isArray(d.items)) { setResults(d.items); setSearchFailed(false); }
        else setSearchFailed(true);
        setSearching(false);
      }).catch(() => { if (seq !== shareSearchSeqRef.current) return; setSearchFailed(true); setSearching(false); });
    }, 250);
    return () => clearTimeout(t);
  }, [query, searchRetry]);
  const sendToThread = async (threadId) => {
    if (!threadId || busyKey) return;
    setBusyKey("thread:" + threadId);
    try {
      await apiDataAction("send-message", {
        thread_id: threadId, text: "",
        attachment_kind: "paper", attachment_title: att.title,
        attachment_url: att.url || "", attachment_meta: att.meta,
      });
      toast("Paper sent.");
      if (onSent) onSent(threadId);
      onClose();
    } catch (e) {
      toast(e.message || "Could not send that paper.", { tone: "error" });
    } finally { setBusyKey(""); }
  };
  const startAndSend = async (person) => {
    if (!person || busyKey) return;
    setBusyKey("person:" + person.id);
    try {
      const res = await apiDataAction("start-thread", { target_id: person.id });
      if (!res || !res.thread_id) throw new Error("Could not open a conversation.");
      await sendToThread(res.thread_id);
    } catch (e) {
      toast(e.message || "Could not send that paper.", { tone: "error" });
      setBusyKey("");
    }
  };
  const rowStyle = { display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 48, padding: "10px 12px", borderRadius: RADIUS.md, border: "none", background: "transparent", cursor: "pointer", textAlign: "left", fontFamily: "var(--cb-font)" };
  return (
    <ModalChrome label="Share paper" eyebrow="Inbox" title="Send this paper" onClose={onClose} accent={accent} P={P} width={520}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ padding: "12px 14px", borderRadius: RADIUS.md, border: `1px solid ${P.line}`, background: P.surface }}>
          <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, lineHeight: 1.45 }}>{att.title}</div>
          {(att.meta.journal || att.meta.year) && <div style={{ fontSize: FONT_SIZES.caption, color: P.faint, marginTop: 4 }}>{[att.meta.journal, att.meta.year].filter(Boolean).join(" · ")}</div>}
        </div>
        {(threads || []).length > 0 && (
          <div>
            <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.faint, marginBottom: 6 }}>Your conversations</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 220, overflowY: "auto" }}>
              {(threads || []).map((t) => (
                <button key={t.id} onClick={() => sendToThread(t.id)} disabled={!!busyKey} className="cb-row" style={rowStyle}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name || "Conversation"}</span>
                  <span style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: accent, flexShrink: 0 }}>{busyKey === "thread:" + t.id ? "Sending…" : "Send"}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.faint, marginBottom: 6 }}>Start a new conversation</div>
          <div style={{ fontSize: FONT_SIZES.caption, color: P.faint, marginBottom: 6, lineHeight: 1.5 }}>Type a name or a @username. The @ sign works here.</div>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a name or @username" aria-label="Search people to share with"
            style={{ width: "100%", padding: "12px 12px", borderRadius: RADIUS.md, fontSize: 16, background: P.surface, border: `1px solid ${P.line}`, color: P.ink, outline: "none", fontFamily: "var(--cb-font)", boxSizing: "border-box" }} />
          {searching && <div style={{ padding: "12px 4px", fontSize: FONT_SIZES.caption, color: P.faint }}>Searching…</div>}
          {!searching && searchFailed && query.trim().length >= 2 && (
            <div style={{ padding: "12px 4px", fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.5 }}>
              Search did not load. Check your connection, then try again.
              <button type="button" onClick={() => setSearchRetry((n) => n + 1)} style={{ display: "block", marginTop: 8, minHeight: 40, padding: "0 16px", borderRadius: RADIUS.md, border: `1px solid ${P.line}`, background: "transparent", color: P.ink, cursor: "pointer", fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label }}>Try again</button>
            </div>
          )}
          {!searching && !searchFailed && query.trim().length >= 2 && results.length === 0 && (
            <div style={{ padding: "12px 4px", fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.5 }}>Nobody matches that. Try their full name or their @username.</div>
          )}
          {results.length > 0 && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4, maxHeight: 220, overflowY: "auto" }}>
              {results.map((r) => (
                <button key={r.id} onClick={() => startAndSend(r)} disabled={!!busyKey} className="cb-row" style={rowStyle}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name || r.username}</span>
                    {r.username && <span style={{ display: "block", fontSize: FONT_SIZES.caption, color: P.faint }}>@{r.username}</span>}
                  </span>
                  <span style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: accent, flexShrink: 0 }}>{busyKey === "person:" + r.id ? "Sending…" : "Send"}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalChrome>
  );
}

function ReportConductModal({ P, accent, at, kind, targetLabel, threadId, reportedUserId, messageId, onClose }) {
  const [reason, setReason] = useState("harassment");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // The success auto-close timer must not fire after a manual close —
  // otherwise onClose runs twice.
  const closeTimerRef = useRef(null);
  useEffect(() => () => { if (closeTimerRef.current) clearTimeout(closeTimerRef.current); }, []);

  const title = kind === "message" ? "Report message" : kind === "call" ? "Report this call" : `Report ${targetLabel || "this person"}`;

  const submit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await apiDataAction("file-report", {
        kind, reason, note: note.trim(),
        reported_user_id: reportedUserId || null,
        thread_id: threadId || null,
        message_id: messageId || null,
      });
      setSubmitted(true);
      closeTimerRef.current = setTimeout(() => { closeTimerRef.current = null; onClose(); }, 1600);
    } catch (err) {
      toast(err.message || "Couldn't send that report.", { tone: "error" });
      setSubmitting(false);
    }
  };

  return (
    <Dialog label={title} onClose={onClose} zIndex={310} width={420}
      panelStyle={{
        background: P.surface,
        border: `1px solid ${P.line2}`,
        borderRadius: RADIUS.md, padding: "26px", outline: "none", fontFamily: "var(--cb-font)",
        // Look modernization, 2026-10-26: conduct and governance
        // dialogs carry the xl shadow so serious moments land with
        // visual gravity instead of the flat chat register.
        boxShadow: SHADOW.xl(P),
      }}
    >
        {submitted ? (
          <div style={{ textAlign: "center", padding: "16px 0" }}>
            <div style={{ width: 40, height: 40, borderRadius: "50%", background: withAlpha(STATUS.good, 0.12), color: statusGood(P), display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px" }}>
              <Icon name="check" size={18} />
            </div>
            <div style={{ fontSize: FONT_SIZES.body, fontWeight: 500, color: P.ink }}>Report received</div>
            <div style={{ fontSize: FONT_SIZES.label, color: P.ink2, marginTop: 6 }}>Thanks for flagging this.</div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
              <div style={{ fontSize: FONT_SIZES.section, fontWeight: 500, letterSpacing: TYPE.heading.letterSpacing, color: P.ink, fontFamily: "var(--cb-font)" }}>{title}</div>
              <button type="button" onClick={onClose} aria-label="Close" style={{ background: "none", border: "none", color: P.faint, cursor: "pointer", padding: 13, display: "inline-flex" }}><Icon name="close" size={18} /></button>
            </div>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink2, marginBottom: 8 }}>Reason</div>
              <div role="radiogroup" aria-label="Report reason" style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 6 }}>
                {REPORT_REASONS.map((r) => (
                  <UIButton P={P} variant="ghost" key={r.id} type="button" role="radio" aria-checked={reason === r.id} onClick={() => setReason(r.id)} style={{ minHeight: 48,
                    fontSize: FONT_SIZES.caption, padding: "6px 12px", borderRadius: RADIUS.md, cursor: "pointer",
                    fontFamily: "var(--cb-font)", fontWeight: 500, transition: "background-color 150ms ease, color 150ms ease, border-color 150ms ease",
                    background: reason === r.id ? withAlpha(accent, 0.16) : "transparent",
                    color: reason === r.id ? accent : P.ink2,
                    border: `1px solid ${reason === r.id ? withAlpha(accent, 0.3) : P.line}`,
                  }}>{r.label}</UIButton>
                ))}
              </div>
            </div>
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink2, marginBottom: 6 }}>Anything else? (optional)</div>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} aria-label="Add context for the review team (optional)" placeholder="Add context for the review team" style={{
                width: "100%", padding: "11px 13px", fontSize: 16, borderRadius: RADIUS.md,
                border: `1px solid ${P.line}`, background: P.surface,
                color: P.ink, fontFamily: "var(--cb-font)", resize: "vertical", outline: "none",
              }} />
            </div>
            <button type="submit" disabled={submitting} style={{
              width: "100%", padding: "12px", fontSize: FONT_SIZES.body, fontWeight: 500,
              background: accent, color: at, border: "none", borderRadius: RADIUS.md,
              cursor: submitting ? "default" : "pointer",
              opacity: submitting ? 0.6 : 1,
              fontFamily: "var(--cb-font)",
            }}>{submitting ? "Sending…" : "Submit report"}</button>
          </form>
        )}
    </Dialog>
  );
}

/* Stored inbox state is cleaned at load, before it can reach a
   render. A corrupt or legacy value in localStorage used to pass
   straight into state: a draft that was not a string crashed the
   composer on draft.trim(), an outbox value that was not an array
   crashed the restore on entries.filter(), and the persistence
   effects then wrote the same poison back, so the thread broke on
   every visit until storage was cleared by hand. Cleaning here
   drops what cannot be a real draft or a real failed send, keeps
   what can, and the mount persistence write replaces the stored
   poison with the cleaned state. */
function isPlainRecord(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function cleanInboxDrafts(value) {
  const out = {};
  if (!isPlainRecord(value)) return out;
  for (const [threadId, draft] of Object.entries(value)) {
    if (!threadId || threadId === "__proto__" || threadId === "constructor" || threadId === "prototype") continue;
    if (typeof draft === "string" && draft) out[threadId] = draft;
  }
  return out;
}
function cleanInboxAttachment(value) {
  if (!isPlainRecord(value) || typeof value.kind !== "string" || !value.kind) return null;
  const out = { kind: value.kind };
  for (const field of ["title", "data", "url"]) {
    if (typeof value[field] === "string") out[field] = value[field];
  }
  if (isPlainRecord(value.meta)) {
    const meta = {};
    for (const [field, fieldValue] of Object.entries(value.meta)) {
      if (typeof fieldValue === "string" || fieldValue === null) meta[field] = fieldValue;
    }
    if (Object.keys(meta).length) out.meta = meta;
  }
  return out;
}
function cleanInboxOutbox(value) {
  const out = {};
  if (!isPlainRecord(value)) return out;
  for (const [threadId, entries] of Object.entries(value)) {
    if (!threadId || threadId === "__proto__" || threadId === "constructor" || threadId === "prototype") continue;
    if (!Array.isArray(entries)) continue;
    const seen = new Set();
    const kept = [];
    for (const entry of entries) {
      if (!isPlainRecord(entry)) continue;
      if (typeof entry.clientMsgId !== "string" || !entry.clientMsgId || seen.has(entry.clientMsgId)) continue;
      /* Encrypted entries are memory only and never belong in
         storage. One found there is legacy plaintext, so it is
         dropped rather than restored or written back. */
      if (entry.encrypted) continue;
      if (typeof entry.text !== "string") continue;
      const attachment = entry.attachment == null ? null : cleanInboxAttachment(entry.attachment);
      if (!entry.text && !attachment) continue;
      seen.add(entry.clientMsgId);
      const clean = { clientMsgId: entry.clientMsgId, text: entry.text, attachment };
      if (entry.encrypted === false) clean.encrypted = false;
      if (typeof entry.otherId === "string" || (typeof entry.otherId === "number" && Number.isFinite(entry.otherId))) clean.otherId = entry.otherId;
      if (typeof entry.createdAt === "number" && Number.isFinite(entry.createdAt) && entry.createdAt > 0) clean.createdAt = entry.createdAt;
      /* Partial is an encrypted send state, and encrypted entries
         never survive storage, so a stored partial reads as failed.
         The retry it offers is duplicate safe through clientMsgId. */
      clean.state = entry.state === "sending" ? "sending" : "failed";
      kept.push(clean);
    }
    if (kept.length) out[threadId] = kept;
  }
  return out;
}

/* The server keeps the first 4000 characters of a message and says
   nothing about the rest, so the composer stops at the same number
   and counts up to it instead of letting the tail vanish. */
const MESSAGE_TEXT_LIMIT = 4000;

/* The one filter every inbox storage write passes through. A thread
   known to be encrypted contributes nothing, and an outbox entry
   marked encrypted contributes nothing even under a thread id the
   filter has not seen, so plaintext from an encrypted conversation
   cannot reach localStorage by any path. Ids compare as strings,
   because storage keys are strings whatever the payload used. */
function withoutEncryptedThreads(byThread, encryptedIds) {
  const ids = new Set([...(encryptedIds || [])].map((id) => String(id)));
  const out = {};
  for (const [tid, v] of Object.entries(byThread || {})) {
    if (ids.has(String(tid))) continue;
    if (Array.isArray(v)) {
      const kept = v.filter((e) => !(e && e.encrypted));
      if (kept.length) out[tid] = kept;
    } else out[tid] = v;
  }
  return out;
}

/* Who blocked whom. The server now sends blockedByMe and
   blockedByThem beside the combined blocked flag. When the fields
   are absent, an older payload, the combined flag keeps its old
   reading so nothing changes against an older server. */
function blockDirection(thread) {
  if (!thread) return { byMe: false, byThem: false, known: false };
  if (typeof thread.blockedByMe === "boolean" || typeof thread.blockedByThem === "boolean") {
    return { byMe: !!thread.blockedByMe, byThem: !!thread.blockedByThem, known: true };
  }
  return { byMe: !!thread.blocked, byThem: false, known: false };
}

function InboxView({ P, accent, at, isMobile, threads, setThreads, initialThreadId, onConsumeInitialThread, onCompose }) {
  const [activeId, setActiveId] = useState(null);
  const [activeThread, setActiveThread] = useState(null);
  // E2EE Phase 1.4 — legacy divider index, memoized. The old code ran
  // messages.slice(0, i).some(...) per message — O(n²) on long threads.
  // One pass finds the first cipher message with plaintext history before
  // it; the divider renders only there.
  const legacyDividerIdx = useMemo(() => {
    const msgs = (activeThread && activeThread.messages) || [];
    let sawPlaintext = false;
    for (let i = 0; i < msgs.length; i++) {
      const x = msgs[i];
      const isCipher = x.msgKind === "cipher";
      const skipped = x.e2ee && x.e2ee.skipped;
      if (!isCipher && !skipped) sawPlaintext = true;
      else if (isCipher && sawPlaintext) return i;
    }
    return -1;
  }, [activeThread && activeThread.messages]);
  // Message ids already blipped/notified for: the setActiveThread updater
  // below can run twice under StrictMode, so notification side effects
  // there must be idempotent.
  const notifiedMsgIds = useRef(new Set());
  const [loadingThread, setLoadingThread] = useState(false);
  // Drafts live per conversation and survive switching away mid
  // sentence. The old single draft was wiped on every thread switch,
  // so looking at another conversation destroyed the reply you were
  // writing. Persisted locally, like every other messaging app.
  const [showArchived, setShowArchived] = useState(false);
  const [archivedThreads, setArchivedThreads] = useState([]);
  const [draftsByThread, setDraftsByThread] = useState(() => {
    try { return cleanInboxDrafts(JSON.parse(localStorage.getItem("cb_inbox_drafts_v1") || "{}")); } catch { return {}; }
  });
  /* Encrypted threads are memory only for anything the reader
     typed. Drafts and the outbox for a plain thread persist as
     before, but a draft or a failed send from an encrypted thread
     never reaches localStorage in plaintext. The set of encrypted
     thread ids comes from the list payload plus the open thread, and
     the persistence effects below filter on it every time they run,
     which also scrubs anything stored by an older build. */
  /* Every thread id seen encrypted this session, kept for the whole
     session. Archiving or deleting a conversation takes it out of
     the lists below, and the filter must not forget it at exactly
     that moment and write its draft or failed send in plaintext.
     Archived rows feed the set too, so a conversation archived
     before this view opened is covered once its list loads. */
  const seenEncryptedThreadIdsRef = useRef(new Set());
  const encryptedThreadIds = useMemo(() => {
    for (const t of [...(threads || []), ...(archivedThreads || [])]) {
      if (t && t.encrypted && t.id != null) seenEncryptedThreadIdsRef.current.add(String(t.id));
    }
    if (activeThread && activeThread.encrypted && activeThread.id != null) seenEncryptedThreadIdsRef.current.add(String(activeThread.id));
    return new Set(seenEncryptedThreadIdsRef.current);
  }, [threads, archivedThreads, activeThread]);
  /* The one writer for both inbox keys. The persistence effects and
     the send durability probe all write through here, so no path
     can store an unfiltered outbox beside a filtered one. */
  const writeInboxStore = (key, byThread) => {
    localStorage.setItem(key, JSON.stringify(withoutEncryptedThreads(byThread, encryptedThreadIds)));
  };
  useEffect(() => {
    try { writeInboxStore("cb_inbox_drafts_v1", draftsByThread); } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftsByThread, encryptedThreadIds]);
  /* The durable outbox: sends that have not provably landed, kept
     per thread in localStorage exactly the way drafts are, so a
     failed send survives the reload that used to lose the message,
     its attachment, and its only retry handle (which lived in
     component state as row._send and nowhere else). An entry is
     written when the send starts, patched as its state changes, and
     dropped the moment the send reconciles to a canonical server
     row. On open, entries become rows again carrying the same
     idempotency key, so a retry resumes the original send instead
     of starting a new one. Encrypted threads are the exception:
     their entries stay in memory for this session only and are
     never written to localStorage, because what an outbox entry
     holds is the plaintext the reader typed. Plain threads persist
     exactly as before. The envelopes themselves are regenerated at
     send time and are never persisted. */
  const [outboxByThread, setOutboxByThread] = useState(() => {
    try { return cleanInboxOutbox(JSON.parse(localStorage.getItem("cb_inbox_outbox_v1") || "{}")); } catch { return {}; }
  });
  /* Whether the durable write behind the outbox has failed. The
     outbox's whole promise is "a failed send survives a reload"; if
     the browser refuses the write (storage full, a quota, a private
     window), that promise is void and the reader must be told at the
     composer, not discover it after closing the tab. The send path
     checks the write synchronously before it relies on the queue
     (see sendMessage), and this effect keeps the flag honest for
     every later patch and drop as well. */
  const [outboxSaveFailed, setOutboxSaveFailed] = useState(false);
  useEffect(() => {
    try {
      writeInboxStore("cb_inbox_outbox_v1", outboxByThread);
      setOutboxSaveFailed(false);
    } catch {
      // Storage full or unavailable: the outbox stays in memory for
      // this session, and the composer warning (outboxSaveFailed)
      // says plainly that it is not saved for retry across a close.
      setOutboxSaveFailed(true);
    }
  }, [outboxByThread, encryptedThreadIds]);
  const outboxPut = (threadId, entry) => setOutboxByThread((prev) => {
    const list = (Array.isArray(prev[threadId]) ? prev[threadId] : []).filter((e) => e && e.clientMsgId !== entry.clientMsgId);
    return { ...prev, [threadId]: [...list, entry] };
  });
  const outboxPatch = (threadId, clientMsgId, patch) => setOutboxByThread((prev) => {
    const list = prev[threadId];
    if (!Array.isArray(list) || !list.some((e) => e && e.clientMsgId === clientMsgId)) return prev;
    return { ...prev, [threadId]: list.map((e) => (e && e.clientMsgId === clientMsgId ? { ...e, ...patch } : e)) };
  });
  const outboxDrop = (threadId, clientMsgId) => setOutboxByThread((prev) => {
    const list = prev[threadId];
    if (!Array.isArray(list) || !list.some((e) => e && e.clientMsgId === clientMsgId)) return prev;
    const next = list.filter((e) => e && e.clientMsgId !== clientMsgId);
    const out = { ...prev };
    if (next.length) out[threadId] = next; else delete out[threadId];
    return out;
  });
  const draft = activeId && typeof draftsByThread[activeId] === "string" ? draftsByThread[activeId] : "";
  const updateDraft = (value, threadId) => {
    const tid = threadId || activeId;
    if (!tid) return;
    setDraftsByThread((prev) => {
      const next = { ...prev };
      if (value) next[tid] = value; else delete next[tid];
      return next;
    });
  };
  // Sends carry their own state on an optimistic row (see
  // sendMessage below) instead of one global lock: a slow send used
  // to freeze the whole composer, and a failed send left nothing on
  // screen but a toast. `encSendBusyRef` still serializes encrypted
  // sends, because envelope creation shares Olm session state.
  const encSendBusyRef = useRef(false);
  const localIdCounterRef = useRef(0);
  // A failed first open used to fall through to the "Pick a
  // conversation" placeholder, which reads as "you have no thread"
  // rather than "something went wrong". threadError carries the
  // failure for the open conversation specifically; threadRetryNonce
  // re-runs the open effect when the reader taps Retry;
  // threadLoadedIdRef remembers which conversation actually loaded,
  // so a failed poll after a good open never raises the error pane.
  const [threadError, setThreadError] = useState(null);
  const [threadRetryNonce, setThreadRetryNonce] = useState(0);
  const threadLoadedIdRef = useRef(null);
  // Screen reader announcements for arrivals in the open thread.
  // Visual readers get the bubble; this is the same news, spoken.
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  // Group member removal is two step: the first tap arms the button
  // (it reads "Remove?"), the second actually removes. Arming fades
  // on its own after a few seconds or when the button loses focus.
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);
  const removeArmTimerRef = useRef(null);
  useEffect(() => () => { if (removeArmTimerRef.current) clearTimeout(removeArmTimerRef.current); }, []);
  // The list poll lives inside an effect; the stale banner's Retry
  // button needs a handle on it from the render tree.
  const listRefreshRef = useRef(null);
  // The thread list used to render its empty state during the first
  // fetch, telling a returning user on a slow connection that they had
  // no conversations. listLoaded separates "still asking" from "asked
  // and there really are none"; listFailed keeps a dead connection
  // from impersonating an empty inbox.
  const [listLoaded, setListLoaded] = useState(false);
  const [listFailed, setListFailed] = useState(false);
  // Scroll and place keeping. The message pane had no scroll
  // management at all, so a long conversation opened on its oldest
  // message. scrollStateRef tracks whether the reader is parked at
  // the latest message; unreadAnchor is the server's read cursor from
  // before this visit's first read acknowledgement advanced it.
  const scrollStateRef = useRef({ threadId: null, atBottom: true, lastCount: 0 });
  const preserveScrollRef = useRef(null);
  const anchorThreadRef = useRef(null);
  // Read acknowledgement bookkeeping. lastAckRef remembers the newest
  // rendered message this visit has already told the server about, so
  // the 5s poll re-posts a claim only when something newer has
  // actually rendered. unreadHoldRef names a thread the reader
  // explicitly marked as unread during this view: acknowledgements
  // pause for it until the reader leaves and opens it again, so their
  // explicit "keep this unread" is not undone seconds later by the
  // poll of the very screen they are looking at.
  const lastAckRef = useRef({ threadId: null, upTo: 0 });
  const unreadHoldRef = useRef(null);
  const composerRef = useRef(null);
  const [unreadAnchor, setUnreadAnchor] = useState(null);
  const [showNewMessages, setShowNewMessages] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  // Commit 47: search-as-you-type filter over the already-loaded thread
  // list — no API round trip, this app has a handful of conversations per
  // person at most (same reasoning as the inbox N+1 query comment below),
  // so filtering client-side is both simpler and instant.
  const [threadQuery, setThreadQuery] = useState("");
  // Pin and mute writes in flight: "" | "pin" | "mute". The two
  // toggles share one busy flag because they write the same
  // participant row on the server; one at a time keeps the mirrored
  // state from racing itself.
  const [prefBusy, setPrefBusy] = useState("");
  // Message content search: results for the current list query from
  // the search-messages resource (server visible threads only), plus
  // the count of encrypted conversations the server could not
  // search, so the panel can say so instead of implying full cover.
  const [msgResults, setMsgResults] = useState([]);
  const [msgSearchState, setMsgSearchState] = useState("idle");
  const [encryptedExcluded, setEncryptedExcluded] = useState(0);
  /* Correct fix trust state: the safety number record for the open
     encrypted DM ({ number, deviceCount, verified, changed } from
     getSafetyNumber, null while it loads or when it cannot be
     computed), whether the Verify sheet is open, whether an upgrade
     is in flight, the recovery phrase an upgrade just created and
     the reader has not confirmed yet, and this device's backup
     record, from which the recovery not set state is derived. */
  const [safety, setSafety] = useState(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [upgradeBusy, setUpgradeBusy] = useState(false);
  const [recoveryDue, setRecoveryDue] = useState(null);
  const [backupInfo, setBackupInfo] = useState(null);
  const [safetyLoadFailed, setSafetyLoadFailed] = useState(false);
  // Message search landing: the message a result points at, and the
  // brief highlight that marks it once it is on screen.
  const [targetMessageId, setTargetMessageId] = useState(null);
  const [highlightMessageId, setHighlightMessageId] = useState(null);
  const highlightTimerRef = useRef(null);
  // Touch device with no fine pointer: the return key makes a new
  // line there and Send is the send path, and per message actions
  // come from a long press rather than a hover.
  const [isTouch] = useState(() => {
    try { return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(pointer: coarse)").matches; } catch { return false; }
  });
  const [actionMsgId, setActionMsgId] = useState(null);
  const longPressRef = useRef(null);
  useEffect(() => () => { if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current); }, []);
  // List row menu and thread lifecycle controls. The menu acts on a
  // thread without opening it, so acting never reads the thread.
  const [rowMenuId, setRowMenuId] = useState(null);
  const [pendingDeleteThreadId, setPendingDeleteThreadId] = useState(null);
  // Attachment payloads fetched on demand, keyed by message id, so a
  // poll that returns metadata only never loses a payload the reader
  // already loaded.
  const attachmentCacheRef = useRef(new Map());
  /* Bug 11, standing in part. A full list wide decrypt preview would
     mean fetching and running the Olm pipeline for every encrypted
     thread on every list poll, which is disproportionate and touches
     device keys for threads the reader may never open. What is safe
     is showing the last message of a thread this device has already
     decrypted this session, because that plaintext is already here.
     Threads never opened on this device keep the plain label. */
  const [decryptedPreviews, setDecryptedPreviews] = useState({});

  /* The open encrypted thread, searched on this device over the
     messages this client has already decrypted: the only place its
     plaintext exists. Ciphertext is never searched, here or anywhere
     else. Closed encrypted threads cannot be searched at all, and
     the results panel says so in plain words. */
  const localMsgResults = useMemo(() => {
    const q = threadQuery.trim().toLowerCase();
    if (q.length < 2 || !activeThread || !activeThread.encrypted || activeThread.id !== activeId) return [];
    const out = [];
    for (const m of activeThread.messages || []) {
      if (!m) continue;
      const body = (m.e2ee && m.e2ee.ok ? m.e2ee.text : "") || "";
      const idx = body.toLowerCase().indexOf(q);
      if (idx === -1) continue;
      const start = Math.max(0, idx - 50);
      out.push({
        threadId: activeThread.id, threadName: activeThread.name, kind: activeThread.kind,
        messageId: m.id, mine: !!m.mine, matchedIn: "text", createdAt: m.createdAt || 0,
        snippet: (start > 0 ? "…" : "") + body.slice(start, start + 150).replace(/\s+/g, " ").trim(),
        onDevice: true,
      });
      if (out.length >= 20) break;
    }
    return out.reverse();
  }, [threadQuery, activeThread, activeId]);

  /* Message content search. The list filter only ever matched
     names; this asks the server to search the words inside
     conversations too: message text, attachment titles, and voice
     note transcripts (which live in attachment metadata, and which
     is what makes a transcript findable at all). Encrypted threads
     are excluded on the server by construction, because the server
     holds only their ciphertext, and the response counts them so
     the panel can state exactly what was not searched. One request
     per pause in typing, never per keystroke. (Placed after the
     threadQuery declaration above: both hooks read it.) */
  useEffect(() => {
    const q = threadQuery.trim();
    if (q.length < 2) { setMsgResults([]); setMsgSearchState("idle"); setEncryptedExcluded(0); return; }
    setMsgSearchState("searching");
    let cancelled = false;
    const timer = setTimeout(() => {
      apiDataGet("search-messages", { q }).then((data) => {
        if (cancelled) return;
        if (data && Array.isArray(data.results)) {
          setMsgResults(data.results);
          setEncryptedExcluded(data.encryptedExcluded || 0);
          setMsgSearchState("done");
        } else {
          setMsgResults([]);
          setMsgSearchState("failed");
        }
      }).catch(() => { if (!cancelled) { setMsgResults([]); setMsgSearchState("failed"); } });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [threadQuery]);

  // Commit 48: block/report — a small overflow menu on the open thread's
  // header (Block/Unblock, Report this person), plus per-message hover
  // report actions. The same menu now also carries "Mark as unread",
  // the one item that applies to every thread kind. `reportModal`
  // carries the target: { kind, messageId? } — `kind: "user"` reports
  // activeThread.otherId, `kind: "message"` also carries which message.
  const [menuOpen, setMenuOpen] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [markUnreadBusy, setMarkUnreadBusy] = useState(false);
  const [reportModal, setReportModal] = useState(null);
  const [hoverMsgId, setHoverMsgId] = useState(null);
  /* The shared keyboard inset (2026 10 23, shell landing): on
     overlay keyboard phones the composer and the newest messages
     stay above this many pixels of keyboard. This view used to
     read the visual viewport itself; the shell lane utility in
     src/keyboardInset.js is now the one reader, and this hook is
     its only consumption here. The per message long press above
     stays the Inbox redo implementation, which covers own and
     received messages with one action row; the shell lane long
     press duplicate went away in this landing. */
  const keyboardInset = useKeyboardInset();
  // Group creation — name input, people search with multi-select, create.
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupQuery, setGroupQuery] = useState("");
  const [groupResults, setGroupResults] = useState([]);
  const [groupSearching, setGroupSearching] = useState(false);
  /* Site debug P1, 2026-11-06: failed search states for the two group
     people searches below, same pattern as the share picker. */
  const [groupSearchFailed, setGroupSearchFailed] = useState(false);
  const [groupSearchRetry, setGroupSearchRetry] = useState(0);
  const groupSearchSeqRef = useRef(0);
  const groupSearchQueryRef = useRef("");
  const [groupMembers, setGroupMembers] = useState([]);
  const [groupCreating, setGroupCreating] = useState(false);
  // Group info panel — roster, add/remove people, rename, leave. The Add
  // people search reuses the same search-users endpoint as creation.
  const [groupInfoOpen, setGroupInfoOpen] = useState(false);
  const [settingsName, setSettingsName] = useState("");
  const [settingsQuery, setSettingsQuery] = useState("");
  const [settingsResults, setSettingsResults] = useState([]);
  const [settingsSearching, setSettingsSearching] = useState(false);
  const [settingsSearchFailed, setSettingsSearchFailed] = useState(false);
  const [settingsSearchRetry, setSettingsSearchRetry] = useState(0);
  const settingsSearchSeqRef = useRef(0);
  const settingsSearchQueryRef = useRef("");
  // settingsBusy: "" | "add" | "rename" | "leave" | "remove:<memberId>"
  const [settingsBusy, setSettingsBusy] = useState("");
  // Commit 56 — attachments. `attachBusy` covers both the compression pass
  // and the upload, so the composer can't fire twice on a slow phone.
  const msgPaneRef = useRef(null);
  const imageInputRef = useRef(null);
  const [attachBusy, setAttachBusy] = useState(false);
  const [lightbox, setLightbox] = useState(null);

  // Downscales to fit inside 1400px and re-encodes as JPEG before upload.
  // A phone photo is several MB; a message row in D1 has roughly 1MB to
  // work with, so compressing here is what makes image messages possible at
  // all rather than a nice-to-have. 1400px is chosen to keep a figure or a
  // plot legible when opened full-screen — this is a science tool, and an
  // unreadable figure is a failed message.
  async function compressImageFile(file) {
    const dataUrl = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result); r.onerror = () => rej(new Error("Couldn't read that file."));
      r.readAsDataURL(file);
    });
    const img = await new Promise((res, rej) => {
      const el = new Image();
      el.onload = () => res(el); el.onerror = () => rej(new Error("That doesn't look like an image."));
      el.src = dataUrl;
    });
    const maxSide = 1400;
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    canvas.getContext("2d").drawImage(img, 0, 0, w, h);
    // Step the quality down until it fits the server's cap rather than
    // sending something that will be refused — a person who picked a photo
    // should get the photo sent, not an error telling them to go resize it.
    for (const q of [0.82, 0.7, 0.58, 0.45, 0.34]) {
      const out = canvas.toDataURL("image/jpeg", q);
      if (out.length < 650000) return out;
    }
    throw new Error("That image is too detailed to send: try a smaller crop.");
  }

  async function handleImagePick(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file || !activeId) return;
    if (!file.type.startsWith("image/")) { toast("Please choose an image file.", { tone: "error" }); return; }
    setAttachBusy(true);
    try {
      const data = await compressImageFile(file);
      await sendMessage({ kind: "image", data, title: file.name.slice(0, 120) });
    } catch (err) {
      toast(err.message || "Couldn't attach that image.", { tone: "error" });
    } finally { setAttachBusy(false); }
  }

  // Refreshed every time this view mounts (navigating here from the
  // Sidebar), in case something arrived since the last visit — plus light
  // polling every 15s so new threads and new messages in other threads
  // show up in the list without navigating away and back. 15s (not the
  // thread view's 5s) because this is list metadata, not a live
  // conversation; it also keeps the Sidebar unread badge honest.
  useEffect(() => {
    let cancelled = false;
    // Last-seen message id per thread, so a background tab can notify on
    // new arrivals. Seeded on the first poll, never notified for.
    const lastSeenIds = new Map();
    let seeded = false;
    // Poll backoff: a dead connection polled at full rate forever
    // just burns battery and data while saying nothing new. Each
    // consecutive failure doubles the wait, up to a cap, and the
    // first success returns to the normal rhythm. A setTimeout
    // chain (not setInterval) so the delay can actually change.
    let failures = 0;
    let pollTimer = null;
    const schedule = (delay) => {
      if (cancelled) return;
      if (pollTimer) clearTimeout(pollTimer);
      pollTimer = setTimeout(refresh, delay);
    };
    const refresh = () => {
      // Paused while the page is hidden: a background tab does not
      // need the 15 second rhythm, and the poll resumes on its next
      // scheduled tick once the page is visible again.
      if (typeof document !== "undefined" && document.hidden) { schedule(15000); return; }
      apiDataGet("inbox").then((data) => {
        if (cancelled) return;
        if (!data?.items) {
          failures += 1;
          setListLoaded(true);
          setListFailed(true);
          schedule(Math.min(15000 * (2 ** failures), 120000));
          return;
        }
        failures = 0;
        schedule(15000);
        setListFailed(false);
        setListLoaded(true);
        // Background-tab notifications: a message that lands in a thread
        // you're not looking at should reach you even when this tab is
        // hidden. The open-thread poll covers the active conversation;
        // this covers everything else. cbNotify itself refuses to fire
        // while the tab is visible, and notifiedMsgIds dedupes against the
        // open-thread path.
        if (seeded) {
          for (const t of data.items) {
            const lm = t.lastMessage;
            const lid = lm && (lm.id || (lm.senderId + ":" + lm.createdAt));
            if (!lid || lm.mine) { if (lid) lastSeenIds.set(t.id, lid); continue; }
            // A muted thread updates its row and its unread count in
            // silence: no notification here, and none from the
            // server's web push either (send-message leaves muted
            // recipients out). Muting must mean the same thing on
            // every surface or it means nothing.
            if (lastSeenIds.get(t.id) && lastSeenIds.get(t.id) !== lid && !t.muted && !notifiedMsgIds.current.has(lid)) {
              notifiedMsgIds.current.add(lid);
              cbNotify(t.name || "Cerebrum", "New message.", "cb-inbox-" + t.id, "message");
            }
            lastSeenIds.set(t.id, lid);
          }
        } else {
          for (const t of data.items) {
            const lm = t.lastMessage;
            const lid = lm && (lm.id || (lm.senderId + ":" + lm.createdAt));
            if (lid) lastSeenIds.set(t.id, lid);
          }
          seeded = true;
        }
        setThreads(data.items);
      });
    };
    listRefreshRef.current = refresh;
    refresh();
    return () => { cancelled = true; if (pollTimer) clearTimeout(pollTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Push wake-up. When a push lands while a tab is visible, the
     service worker shows no notification; it posts "cb-push-message"
     to the open pages instead (public/sw.js), and src/main.jsx
     re-dispatches that as the window event "cb:push-message". This
     listener is the consumer that chain exists for: the thread list
     refreshes immediately instead of waiting out the rest of its
     15s poll. The open thread keeps its own 5s poll, and the event
     carries only a thread id, never message content. */
  useEffect(() => {
    const onPush = () => { if (listRefreshRef.current) listRefreshRef.current(); };
    window.addEventListener("cb:push-message", onPush);
    return () => window.removeEventListener("cb:push-message", onPush);
  }, []);

  // Group creation — debounced people search, reusing the same
  // search-users endpoint as Find People (2+ chars, excludes blocked).
  useEffect(() => {
    const q = groupQuery.trim();
    /* Same stale answer guard as the share picker: a slow answer
       for an old query never lands under the new one, and the old
       rows clear when the query changes. */
    const seq = ++groupSearchSeqRef.current;
    if (groupSearchQueryRef.current !== q) { groupSearchQueryRef.current = q; setGroupResults([]); }
    if (!groupModalOpen || q.length < 2) { setGroupResults([]); setGroupSearching(false); setGroupSearchFailed(false); return; }
    setGroupSearching(true);
    const t = setTimeout(() => {
      apiDataGet("search-users", { q }).then((d) => {
        if (seq !== groupSearchSeqRef.current) return;
        /* Site debug P1, 2026-11-06: null means the search failed;
           previous results stay and the failure state shows instead
           of the no match copy. */
        if (d && Array.isArray(d.items)) {
          // Don't show people already added.
          setGroupResults(d.items.filter((r) => !groupMembers.some((m) => m.id === r.id)));
          setGroupSearchFailed(false);
        } else setGroupSearchFailed(true);
        setGroupSearching(false);
      }).catch(() => { if (seq !== groupSearchSeqRef.current) return; setGroupSearchFailed(true); setGroupSearching(false); });
    }, 250);
    return () => clearTimeout(t);
  }, [groupQuery, groupModalOpen, groupMembers, groupSearchRetry]);

  // Group info panel — debounced people search, same endpoint and 2-char
  // floor as creation. Filters out people already in the group so a tap is
  // always a real add.
  useEffect(() => {
    const q = settingsQuery.trim();
    const seq = ++settingsSearchSeqRef.current;
    if (settingsSearchQueryRef.current !== q) { settingsSearchQueryRef.current = q; setSettingsResults([]); }
    if (!groupInfoOpen || q.length < 2) { setSettingsResults([]); setSettingsSearching(false); setSettingsSearchFailed(false); return; }
    setSettingsSearching(true);
    const t = setTimeout(() => {
      apiDataGet("search-users", { q }).then((d) => {
        if (seq !== settingsSearchSeqRef.current) return;
        /* Site debug P1, 2026-11-06: null means the search failed;
           previous results stay and the failure state shows instead
           of the no match copy. */
        if (d && Array.isArray(d.items)) {
          const memberIds = new Set((activeThread?.members || []).map((m) => m.id));
          setSettingsResults(d.items.filter((r) => !memberIds.has(r.id)));
          setSettingsSearchFailed(false);
        } else setSettingsSearchFailed(true);
        setSettingsSearching(false);
      }).catch(() => { if (seq !== settingsSearchSeqRef.current) return; setSettingsSearchFailed(true); setSettingsSearching(false); });
    }, 250);
    return () => clearTimeout(t);
    // activeThread.members changes as people are added/removed — refilter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsQuery, groupInfoOpen, activeThread?.members, settingsSearchRetry]);

  const createGroup = async () => {
    const name = groupName.trim();
    if (!name || groupMembers.length < 2 || groupCreating) return;
    setGroupCreating(true);
    try {
      const res = await apiDataAction("start-group-thread", {
        name,
        member_ids: groupMembers.map((m) => m.id),
      });
      // Seed the new thread into the list and open it immediately.
      const newThread = {
        id: res.thread_id, kind: "group", name: res.name || name,
        otherId: null, unread: false, encrypted: false,
        lastMessage: null,
      };
      setThreads((prev) => [newThread, ...prev.filter((t) => t.id !== res.thread_id)]);
      setActiveId(res.thread_id);
      setGroupModalOpen(false);
      setGroupName(""); setGroupQuery(""); setGroupResults([]); setGroupMembers([]);
      toast(`Group "${name}" created.`);
    } catch (e) {
      toast(e.message || "Couldn't create that group.", { tone: "error" });
    } finally {
      setGroupCreating(false);
    }
  };

  // Group member management. Every action below re-checks the membership
  // guard server-side; these handlers just keep the list, header, and
  // subtitle in sync after the server confirms.
  const openGroupInfo = () => {
    if (activeThread?.kind !== "group") return;
    setSettingsName(activeThread.name || "");
    setSettingsQuery("");
    setSettingsResults([]);
    setGroupInfoOpen(true);
  };

  // Re-pull the open thread after roster edits. Groups never carry
  // ciphertext (plaintext-only, no multiparty E2EE), so the thread object
  // can go straight into state without the decrypt pipeline.
  const refreshGroupThread = async () => {
    try {
      const data = await apiDataGet("thread", { thread_id: activeId });
      if (data && !data.error && data.id === activeId) setActiveThread(data);
    } catch {
      // Keep the stale roster rather than blanking the thread.
    }
  };

  const addGroupMembers = async (ids) => {
    if (!activeId || settingsBusy || !ids.length) return;
    setSettingsBusy("add");
    try {
      await apiDataAction("add-group-members", { thread_id: activeId, member_ids: ids });
      await refreshGroupThread();
      setSettingsQuery("");
      toast(ids.length === 1 ? "Added to the group." : `${ids.length} people added.`);
    } catch (e) {
      toast(e.message || "Couldn't add them to the group.", { tone: "error" });
    } finally {
      setSettingsBusy("");
    }
  };

  const removeGroupMember = async (member) => {
    if (!activeId || settingsBusy) return;
    setSettingsBusy("remove:" + member.id);
    try {
      await apiDataAction("remove-group-member", { thread_id: activeId, member_id: member.id });
      await refreshGroupThread();
      toast(`Removed ${member.name || member.username || "them"} from the group.`);
    } catch (e) {
      toast(e.message || "Couldn't remove them.", { tone: "error" });
    } finally {
      setSettingsBusy("");
    }
  };

  const leaveGroup = async () => {
    if (!activeId || settingsBusy) return;
    setSettingsBusy("leave");
    try {
      // No member_id: the server removes the caller (see remove-group-member).
      await apiDataAction("remove-group-member", { thread_id: activeId });
      setGroupInfoOpen(false);
      setThreads((prev) => prev.filter((t) => t.id !== activeId));
      setActiveId(null);
      toast("You left the group.");
    } catch (e) {
      toast(e.message || "Couldn't leave the group.", { tone: "error" });
    } finally {
      setSettingsBusy("");
    }
  };

  const renameGroup = async () => {
    const name = settingsName.trim().slice(0, 80);
    if (!activeId || !name || settingsBusy || name === activeThread?.name) return;
    setSettingsBusy("rename");
    try {
      await apiDataAction("rename-group", { thread_id: activeId, name });
      setActiveThread((t) => (t ? { ...t, name } : t));
      setThreads((prev) => prev.map((t) => (t.id === activeId ? { ...t, name } : t)));
      toast("Group renamed.");
    } catch (e) {
      toast(e.message || "Couldn't rename the group.", { tone: "error" });
    } finally {
      setSettingsBusy("");
    }
  };

  // A thread just created by "Message" in Find People / an institution hub
  // arrives here as initialThreadId — seeded once, then immediately
  // reported back as consumed so App can clear it. Without that hand-back,
  // the same stale thread id would win this race again next visit,
  // silently overriding "default to my most recent conversation" below.
  useEffect(() => {
    if (initialThreadId) {
      setActiveId(initialThreadId);
      onConsumeInitialThread && onConsumeInitialThread();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialThreadId]);

  /* No auto open. Opening the Inbox used to open the newest
     conversation on desktop and read it without the reader choosing
     it. Nothing is opened, and nothing is acknowledged read, until
     the reader taps a conversation themselves. */

  /* History: opening a thread pushes one layer (see
     src/historyNav.js), so the system back action closes the
     thread back to the list before it can leave the view. A close
     that came from that pop is marked as a restore and pushes
     nothing. A close from inside the app releases the layer and
     steps the browser back once. Switching straight to another
     thread releases the old layer in silence; back walks through
     its dead entry without reopening it. */
  const prevThreadRef = useRef(null);
  const activeIdRef = useRef(null);
  useEffect(() => {
    const prev = prevThreadRef.current;
    prevThreadRef.current = activeId;
    activeIdRef.current = activeId;
    if (prev && prev !== activeId && !activeId) historyNav.closeLayer("thread", String(prev));
    if (prev && prev !== activeId && activeId) historyNav.releaseLayer("thread", String(prev));
    if (!activeId) return;
    if (historyNav.consumeRestore("thread", String(activeId))) return;
    historyNav.pushLayer("thread", String(activeId),
      () => { setActiveId(null); },
      () => { historyNav.markRestore("thread", String(activeId)); setActiveId(activeId); });
  }, [activeId]);
  useEffect(() => () => {
    if (activeIdRef.current) historyNav.releaseLayer("thread", String(activeIdRef.current));
  }, []);

  /* When the keyboard inset grows, keep the newest message in
     view for a reader who was already parked at the bottom. */
  useEffect(() => {
    if (!keyboardInset) return;
    const pane = msgPaneRef.current;
    if (pane && scrollStateRef.current.atBottom) {
      requestAnimationFrame(() => { pane.scrollTop = pane.scrollHeight; });
    }
  }, [keyboardInset]);

  useEffect(() => {
    // A new conversation starts parked at its latest message, with no
    // unread anchor until its first fetch reports the old cursor.
    scrollStateRef.current = { threadId: activeId, atBottom: true, lastCount: 0 };
    preserveScrollRef.current = null;
    anchorThreadRef.current = null;
    // A mark-as-unread hold lasts only while the reader stays in the
    // thread they marked. Opening a different conversation releases
    // it, so coming back to the marked one later is a fresh open —
    // and a fresh open reads. The acknowledgement ledger restarts per
    // conversation, so the first successful load of each thread posts
    // its claim even if another thread ended at the same message.
    if (unreadHoldRef.current && unreadHoldRef.current !== activeId) unreadHoldRef.current = null;
    lastAckRef.current = { threadId: activeId, upTo: 0 };
    setUnreadAnchor(null);
    setShowNewMessages(false);
    setLoadingEarlier(false);
    setThreadError(null);
    if (!activeId) { setActiveThread(null); return; }
    let cancelled = false;
    setLoadingThread(true);
    // Same backoff contract as the list poll: failures stretch the
    // wait (doubling, capped), success restores the 5s rhythm.
    let failures = 0;
    let pollTimer = null;
    const schedule = (delay) => {
      if (cancelled) return;
      if (pollTimer) clearTimeout(pollTimer);
      pollTimer = setTimeout(() => refresh(false), delay);
    };
    const refresh = (isFirst) => {
      // Paused while the page is hidden, except for the first load.
      if (!isFirst && typeof document !== "undefined" && document.hidden) { schedule(5000); return; }
      apiDataGet("thread", isFirst ? { thread_id: activeId, full: 1 } : { thread_id: activeId }).then(async (data) => {
        if (cancelled) return;
        if (isFirst) setLoadingThread(false);
        const okFetch = !!(data && !data.error);
        if (okFetch) {
          failures = 0;
          threadLoadedIdRef.current = activeId;
          setThreadError(null);
        } else {
          failures += 1;
          // A failed FIRST open, with nothing loaded for this
          // conversation, is an error the reader should see and be
          // able to retry, not the empty placeholder. A failed poll
          // after a good open keeps the thread on screen instead
          // (the setActiveThread guard below) and raises nothing.
          if (isFirst && threadLoadedIdRef.current !== activeId) {
            setThreadError(data && typeof data.error === "string" && data.error
              ? data.error
              : "The connection did not answer. Check your connection and try again.");
          }
        }
        schedule(okFetch ? 5000 : Math.min(5000 * (2 ** failures), 60000));
        // Capture the pre-visit read cursor once per conversation.
        // Later polls report a cursor this visit already advanced, so
        // only the first response can anchor the unread divider.
        if (data && !data.error && data.readBefore != null && anchorThreadRef.current !== activeId) {
          anchorThreadRef.current = activeId;
          setUnreadAnchor(data.readBefore);
        }
        let thread = data && !data.error ? data : null;
        // E2EE Phase 1.3 — encrypted threads are decrypted client-side
        // before they reach state. Ciphertext never renders: rows become
        // plaintext, honest per-message errors, or silent skips for rows
        // addressed to this user's other devices.
        if (thread && thread.encrypted) {
          try {
            const { deviceId } = await ensureE2EEDevice(apiDataAction);
            if (cancelled) return;
            thread = {
              ...thread,
              messages: await decryptThreadMessages({
                messages: thread.messages,
                myDeviceId: deviceId,
                peerUserId: thread.otherId,
              }),
            };
          } catch (err) {
            // The crypto pipeline itself is unavailable (WASM blocked,
            // storage gone, publish failing). Mark every cipher row as
            // failed instead of showing a blank thread — and don't cache
            // the failure, so the next poll retries instead of giving up.
            if (cancelled) return;
            thread = {
              ...thread,
              messages: (thread.messages || []).map((m) =>
                m.msgKind === "cipher"
                  ? { ...m, e2ee: { ok: false, error: "Encrypted messaging isn't available on this device right now." } }
                  : m
              ),
            };
          }
        }
        // Attachment payloads: the first load asks for them in full.
        // Polls return metadata only, so a payload this device already
        // holds is filled back in from the cache instead of being
        // downloaded again every five seconds.
        if (thread && Array.isArray(thread.messages)) {
          thread = { ...thread, messages: thread.messages.map((m) => {
            if (!m) return m;
            if (m.attachmentData) { attachmentCacheRef.current.set(m.id, m.attachmentData); return m; }
            const cached = attachmentCacheRef.current.get(m.id);
            return cached ? { ...m, attachmentData: cached } : m;
          }) };
          if (thread.encrypted) {
            const plain = [...thread.messages].reverse().find((m) => m && m.e2ee && m.e2ee.ok && m.e2ee.text);
            if (plain) {
              const txt = plain.e2ee.text;
              setDecryptedPreviews((prev) => (prev[thread.id] === txt ? prev : { ...prev, [thread.id]: txt }));
            }
          }
        }
        // A message that arrives while you're on another tab should reach
        // you the same way any other app's would.
        setActiveThread((prevThread) => {
          // A failed refresh must never eject the reader: a transient
          // network failure during the poll used to set the thread to
          // null and dump them back at the conversation picker.
          if (!thread && prevThread) return prevThread;
          const next = thread;
          try {
            const prevMsgs = (prevThread && prevThread.messages) || [];
            const nextMsgs = (next && next.messages) || [];
            if (prevThread && nextMsgs.length > prevMsgs.length) {
              const fresh = nextMsgs[nextMsgs.length - 1];
              // The updater can run twice under StrictMode: dedupe by
              // message id so the blip/notification never double-fires.
              const fid = fresh && (fresh.id || fresh.clientId);
              if (fresh && !fresh.mine && fid && !notifiedMsgIds.current.has(fid)) {
                notifiedMsgIds.current.add(fid);
                if (notifiedMsgIds.current.size > 200) notifiedMsgIds.current.delete(notifiedMsgIds.current.values().next().value);
                // Mute means silence on this surface too. The list poll
                // already skips muted threads and the contract at
                // toggleThreadMuted is "nothing notifies"; this path
                // used to blip and notify for a muted conversation
                // anyway, so a muted thread read open in a hidden tab
                // still announced every arrival. The dedupe mark above
                // stands either way, so unmuting later never replays
                // arrivals that landed while muted. Prefer the flag on
                // the thread this poll just fetched; fall back to the
                // open thread's own state, which the mute toggle keeps
                // current between polls.
                const threadMuted = next && next.muted != null ? !!next.muted : !!(prevThread && prevThread.muted);
                if (!threadMuted) {
                  cbBlip(660, 0.07, 0.045);
                  // Notifications never carry message content, because a
                  // shared screen or a locked phone should not be able to
                  // read a conversation from the notification tray.
                  const body = "New message.";
                  // The same arrival, announced for a screen reader:
                  // sender plus a short preview, or what kind of thing
                  // arrived when there is no readable text to preview.
                  const previewText = fresh.text || (fresh.e2ee && fresh.e2ee.ok ? fresh.e2ee.text : "")
                    || (fresh.attachmentKind === "image" ? "sent an image"
                      : fresh.attachmentKind === "audio" ? "sent a voice note"
                      : fresh.attachmentKind === "paper" ? "shared a paper"
                      : fresh.attachmentTitle ? `attached ${fresh.attachmentTitle}`
                      : "sent a message");
                  setLiveAnnouncement(`${fresh.who || next.name || "Someone"}: ${String(previewText).slice(0, 90)}`);
                  cbNotify(fresh.who || next.name || "New message", body, "cb-msg-" + activeId, "message");
                }
              }
            }
          } catch (cbErr) { console.error("[Cerebrum] inbox: arrival notification failed:", cbErr); }
          // Pages of earlier history loaded on demand must survive the
          // poll: the poll only ever fetches the newest page, so any
          // older real messages the reader already pulled in are kept
          // in front of it instead of being wiped every five seconds.
          if (prevThread && next && prevThread.id === next.id && Array.isArray(prevThread.messages) && Array.isArray(next.messages) && next.messages.length > 0) {
            const firstNextAt = next.messages[0].createdAt || Infinity;
            const nextIds = new Set(next.messages.map((nm) => nm.id));
            const older = prevThread.messages.filter((m) => m && m.id && !String(m.id).startsWith("local-") && m.createdAt <= firstNextAt && !nextIds.has(m.id));
            // Optimistic rows still carrying send state were written
            // by this visit, not the server: keep them at the end of
            // the thread until their send resolves and replaces them,
            // or a poll landing mid send would erase a message the
            // reader is watching go out.
            // Reconciliation by identity, not by shape: a pending row
            // whose idempotency key appears on a server row in this
            // page is that row — its send landed and only the
            // response was lost — so the local copy stands down and
            // the message shows exactly once, as the server's row.
            const nextClientKeys = new Set(next.messages.map((nm) => nm.clientMsgId).filter(Boolean));
            const pendingKept = prevThread.messages.filter((m) => m && m.pending && !nextIds.has(m.id) && !(m.clientMsgId && nextClientKeys.has(m.clientMsgId)));
            if (older.length > 0 || pendingKept.length > 0) {
              return { ...next, messages: [...older, ...next.messages, ...pendingKept], hasMore: prevThread.hasMore ?? next.hasMore, truncated: prevThread.truncated ?? next.truncated };
            }
          }
          return next;
        });
        // Read is acknowledged, never assumed. The thread GET no longer
        // moves the read cursor (see functions/api/data.js): this fetch
        // succeeding is what proves the messages loaded, and the
        // setActiveThread above is what puts them on screen — so only
        // now does the client tell the server "read up to the newest
        // message I rendered". A failed load or an abandoned open posts
        // nothing, and the unread state survives intact. The claim
        // re-posts whenever the newest
        // rendered message advances past the last one acknowledged
        // (arrivals while reading count as read, exactly as before),
        // and pauses entirely for a thread the reader marked unread
        // this visit. A failed ack needs no retry plumbing: the next
        // poll's claim covers everything up to its newest message.
        if (data && !data.error && thread) {
          const newestAt = (thread.messages || []).reduce((mx, m) => Math.max(mx, (m && m.createdAt) || 0), 0);
          const alreadyAcked = lastAckRef.current.threadId === activeId ? lastAckRef.current.upTo : 0;
          if (unreadHoldRef.current !== activeId && newestAt > alreadyAcked) {
            lastAckRef.current = { threadId: activeId, upTo: newestAt };
            apiDataAction("mark-thread-read", { thread_id: activeId, up_to: newestAt }).catch(() => {});
            // Mirror the claim in the list immediately so the bold/dot
            // treatment and the Sidebar's unread-count badge clear
            // without waiting for this view's next full inbox refetch.
            setThreads((prev) => prev.map((t) => (t.id === activeId ? { ...t, unread: false, unreadCount: 0 } : t)));
          }
          // The same reconciliation, applied to the durable outbox:
          // any entry whose idempotency key the server now echoes
          // back on a stored row has provably landed, so its entry
          // is retired instead of being restored as a failed row on
          // some later open. Runs beside the read ack, on the same
          // evidence (a successful load of this thread), and never
          // touches the ack's ordering or the unread hold.
          for (const m of thread.messages || []) {
            if (m && m.clientMsgId) outboxDrop(activeId, m.clientMsgId);
          }
        }
      });
    };
    refresh(true);
    // Commit 51 — light polling while a thread stays open. Two real gaps
    // needed this, not just read receipts: without it, a message the other
    // person sends while you're already looking at this conversation never
    // shows up until you leave and come back (the fetch above used to run
    // once per activeId and never again), and "Seen" below would only ever
    // catch up the same way. Every poll also re-acknowledges read up to
    // the newest message it delivered (the ack inside refresh above),
    // which is the right behavior, not a side effect to work around —
    // staying on an open thread should keep counting as "still reading
    // it." The chain is
    // scheduled from inside refresh (see schedule above) so failures can
    // stretch the interval instead of hammering a dead connection.
    return () => { cancelled = true; if (pollTimer) clearTimeout(pollTimer); };
  }, [activeId, threadRetryNonce]);

  /* Outbox restore. The entries themselves load with the component
     (the useState initializer above reads localStorage on mount, so
     they are resident from app load); this effect turns them back
     into rows whenever their thread is the open one and its
     messages have loaded. A restored row is born "failed" — even
     one that was mid-send when the app closed — because after a
     reload nobody can prove it did not land, and "failed" is the
     state that offers the (now duplicate-safe) retry. A partial
     encrypted send restores as partial, with its counts, keeping
     its no-retry rule. Entries whose key a loaded server row
     already carries are skipped here and retired by the refresh
     above: that send landed, and the server's row is the one copy
     the reader sees. */
  const outboxRowFor = (entry) => {
    const att = entry.attachment;
    const row = {
      id: "local-" + entry.clientMsgId, mine: true, who: "You", text: entry.text,
      createdAt: entry.createdAt || Date.now(),
      pending: entry.state === "partial" ? "partial" : "failed",
      attachmentKind: att ? (att.kind || null) : null,
      attachmentTitle: att ? (att.title || null) : null,
      attachmentData: att ? (att.data || null) : null,
      attachmentUrl: att ? (att.url || null) : null,
      attachmentMeta: att ? (att.meta || null) : null,
      _send: { text: entry.text, attachment: entry.attachment || null, encrypted: !!entry.encrypted, otherId: entry.otherId, clientMsgId: entry.clientMsgId },
      clientMsgId: entry.clientMsgId,
    };
    if (entry.state === "partial") { row.partialSent = entry.partialSent; row.partialTotal = entry.partialTotal; }
    if (entry.encrypted) { row.msgKind = "cipher"; row.e2ee = { ok: true, text: entry.text }; }
    return row;
  };
  useEffect(() => {
    if (!activeId || !activeThread || activeThread.id !== activeId) return;
    const entries = outboxByThread[activeId];
    if (!Array.isArray(entries) || entries.length === 0) return;
    setActiveThread((t) => {
      if (!t || t.id !== activeId) return t;
      const have = new Set((t.messages || []).map((m) => m && m.clientMsgId).filter(Boolean));
      const rows = entries.filter((e) => e && e.clientMsgId && !have.has(e.clientMsgId)).map(outboxRowFor);
      if (!rows.length) return t;
      return { ...t, messages: [...(t.messages || []), ...rows] };
    });
  }, [activeId, activeThread, outboxByThread]);

  // One optimistic row per send. It appears the moment Send is
  // pressed, carries its own state (sending, failed, partially
  // sent), and is replaced by the server row when the send lands.
  // The draft is cleared once, up front: a failed send keeps its
  // text and its attachment on the row itself, with a Retry control,
  // so nothing is restored into the composer where a second press
  // of Send would deliver it twice.
  const appendLocalRow = (threadId, payload) => {
    const lid = "local-" + Date.now() + "-" + (++localIdCounterRef.current);
    const att = payload.attachment || null;
    const row = {
      id: lid, mine: true, who: "You", text: payload.text, createdAt: Date.now(),
      pending: "sending",
      attachmentKind: att ? att.kind : null,
      attachmentTitle: att ? (att.title || null) : null,
      attachmentData: att ? (att.data || null) : null,
      attachmentUrl: att ? (att.url || null) : null,
      attachmentMeta: att ? (att.meta || null) : null,
      _send: payload,
      // The send's idempotency key rides on the row so the poll
      // merge can reconcile this row against the server's copy by
      // identity when the send's own response never arrived.
      clientMsgId: payload.clientMsgId || null,
    };
    // The local echo shows what was typed, not the ciphertext: the
    // row is born speaking the cipher display dialect so it renders
    // as readable text, and the next poll replaces it with the
    // server rows, decrypted the same way (own echo path).
    if (payload.encrypted) { row.msgKind = "cipher"; row.e2ee = { ok: true, text: payload.text }; }
    setActiveThread((t) => (t && t.id === threadId ? { ...t, messages: [...(t.messages || []), row] } : t));
    return lid;
  };

  const patchLocalRow = (threadId, lid, patch) => {
    setActiveThread((t) => (t && t.id === threadId
      ? { ...t, messages: (t.messages || []).map((m) => (m.id === lid ? { ...m, ...patch } : m)) }
      : t));
  };

  const replaceLocalRow = (threadId, lid, nextRow) => {
    setActiveThread((t) => (t && t.id === threadId
      ? { ...t, messages: (t.messages || []).map((m) => (m.id === lid ? nextRow : m)) }
      : t));
  };

  // The network half of a send, for a row that is already on
  // screen. Never touches the draft: the row is the record of what
  // was sent, and its state says how the send went.
  const performSend = async (threadId, payload, lid) => {
    try {
      // Commit 57 — a short confirmation blip on send. Silence after
      // pressing send leaves a half-second of "did that go?"; every
      // messaging app answers that with a sound, and it costs one
      // oscillator. Honors the app's mute setting like every other tone.
      cbBlip(880, 0.07, 0.05);
      if (payload.encrypted) {
        // One envelope per peer device (each device gets its own Olm
        // session); the rows land as separate cipher messages and each of
        // the peer's devices decrypts its own. Fail-closed: encryptMessage
        // throws when any device can't be reached, and nothing is sent.
        const { envelopes, deviceId } = await encryptMessage({
          apiAction: apiDataAction,
          peerUserId: payload.otherId,
          plaintext: payload.text,
        });
        // The envelope loop is where a partial send hides: each
        // envelope is its own request, so a connection that dies
        // halfway has already delivered to some devices. Count what
        // actually landed and say so plainly, instead of reporting
        // a clean failure that invites a duplicate send.
        let sentCount = 0;
        try {
          for (const env of envelopes) {
            // Each envelope carries its own idempotency key, derived
            // from the send's key and the RECIPIENT device (not the
            // loop position), so a retry regenerating the envelopes
            // in any order still presents the same key for the same
            // device's copy: a device whose envelope landed but
            // whose response was lost is answered with its stored
            // row instead of a second copy of the message.
            await apiDataAction("send-message", {
              thread_id: threadId, text: env.text, sender_device_id: deviceId,
              ...(payload.clientMsgId ? { client_msg_id: payload.clientMsgId + "-" + (env.recipientDeviceId || sentCount) } : {}),
            });
            sentCount += 1;
          }
        } catch (loopErr) {
          if (sentCount > 0) {
            patchLocalRow(threadId, lid, { pending: "partial", partialSent: sentCount, partialTotal: envelopes.length });
            if (payload.clientMsgId) outboxPatch(threadId, payload.clientMsgId, { state: "partial", partialSent: sentCount, partialTotal: envelopes.length });
            toast(`Sent to ${sentCount} of ${envelopes.length} devices. The rest did not go through.`, { tone: "error" });
          } else {
            patchLocalRow(threadId, lid, { pending: "failed" });
            if (payload.clientMsgId) outboxPatch(threadId, payload.clientMsgId, { state: "failed" });
            toast(loopErr.message || "Couldn't send that message.", { tone: "error" });
          }
          return;
        }
        patchLocalRow(threadId, lid, { pending: null, senderDeviceId: deviceId });
        if (payload.clientMsgId) outboxDrop(threadId, payload.clientMsgId);
        setThreads((prev) => prev.map((t) => (t.id === threadId ? {
          ...t,
          lastMessage: { encrypted: true, mine: true, text: payload.text, createdAt: Date.now() },
        } : t)));
        return;
      }
      const res = await apiDataAction("send-message", {
        thread_id: threadId, text: payload.text,
        // The send's idempotency key: on a retry this is the SAME
        // key the original attempt carried, so if that attempt
        // landed and only its response was lost, the server returns
        // the stored row (canonical id included) and stores nothing
        // new. The row below then reconciles to that identity.
        ...(payload.clientMsgId ? { client_msg_id: payload.clientMsgId } : {}),
        ...(payload.attachment ? {
          attachment_kind: payload.attachment.kind,
          attachment_title: payload.attachment.title || "",
          attachment_data: payload.attachment.data || "",
          attachment_url: payload.attachment.url || "",
          attachment_meta: payload.attachment.meta || null,
        } : {}),
      });
      // res.message now carries the canonical id: the optimistic row
      // is replaced by the server's own description of the message,
      // identity included, and the outbox entry is done.
      replaceLocalRow(threadId, lid, { ...res.message, who: "You" });
      if (payload.clientMsgId) outboxDrop(threadId, payload.clientMsgId);
      setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, lastMessage: res.message } : t)));
    } catch (e) {
      patchLocalRow(threadId, lid, { pending: "failed" });
      if (payload.clientMsgId) outboxPatch(threadId, payload.clientMsgId, { state: "failed" });
      toast(e.message || "Couldn't send that message.", { tone: "error" });
    }
  };

  const sendMessage = async (attachment) => {
    const text = draft.trim();
    // An attachment is a complete message on its own: a photo of a
    // gel or a short voice note needs no caption to be worth sending.
    if ((!text && !attachment) || !activeId || !activeThread) return;
    /* The composer caps typing at the server limit, but a draft
       restored from storage can still be longer. Refuse it in plain
       words rather than letting the server cut the tail in silence. */
    if (text.length > MESSAGE_TEXT_LIMIT) {
      toast("That message is too long to send in one piece. Send part of it, then write the rest in a second message.", { tone: "error" });
      return;
    }
    const isEncrypted = !!activeThread.encrypted;
    // E2EE Phase 1 is text-only: the server rejects attachments in
    // encrypted threads, so the UI refuses up front with a clear reason
    // instead of letting the send fail at the network.
    if (isEncrypted && attachment) {
      toast("Attachments aren't encrypted yet. Send them in an unencrypted conversation for now.", { tone: "error" });
      return;
    }
    // Encrypted sends stay serialized, because envelope creation
    // shares Olm session state and two at once could interleave.
    // The composer itself never locks; only a second encrypted send
    // is asked to wait for the first.
    if (isEncrypted && encSendBusyRef.current) {
      toast("The previous message is still sending.", { tone: "error" });
      return;
    }
    const threadId = activeId;
    const payload = { text, attachment: attachment || null, encrypted: isEncrypted, otherId: activeThread.otherId, clientMsgId: newClientMsgId() };
    // Durability is checked, not assumed. Before the queue below is
    // relied on, write the outbox exactly as it will stand with this
    // entry in it, synchronously. If the browser refuses the write,
    // the send still goes out (delivering the message is the first
    // job) but it is treated as not queued: the restore on open reads
    // storage only, so a refused write restores nothing, the failed
    // row lives only as long as this tab does, and the composer
    // warning (outboxSaveFailed) tells the reader that plainly
    // instead of letting them trust a queue that is not there.
    // Encrypted threads skip the probe: memory only, never storage.
    if (!isEncrypted) {
      try {
        const probeEntry = {
          clientMsgId: payload.clientMsgId, text: payload.text, attachment: payload.attachment,
          encrypted: payload.encrypted, otherId: payload.otherId, createdAt: Date.now(), state: "sending",
        };
        const nextThreadEntries = [...(Array.isArray(outboxByThread[threadId]) ? outboxByThread[threadId] : []).filter((e) => e && e.clientMsgId !== payload.clientMsgId), probeEntry];
        writeInboxStore("cb_inbox_outbox_v1", { ...outboxByThread, [threadId]: nextThreadEntries });
        setOutboxSaveFailed(false);
      } catch {
        setOutboxSaveFailed(true);
      }
    }
    // The outbox entry is written BEFORE the send is attempted:
    // for a plain thread the send exists durably from this moment
    // (an encrypted entry exists in memory only). It starts
    // life as "sending"; if the app dies before the outcome is
    // known, the restore presents it as failed, because failed is
    // the honest state when nobody can prove it landed, and the
    // retry is safe either way thanks to the idempotency key.
    outboxPut(threadId, {
      clientMsgId: payload.clientMsgId, text: payload.text, attachment: payload.attachment,
      encrypted: payload.encrypted, otherId: payload.otherId, createdAt: Date.now(), state: "sending",
    });
    updateDraft("");
    // Sending means you are at the conversation's edge: the scroll
    // keeper parks the pane on your message when it lands.
    scrollStateRef.current.atBottom = true;
    const lid = appendLocalRow(threadId, payload);
    if (isEncrypted) encSendBusyRef.current = true;
    try {
      await performSend(threadId, payload, lid);
    } finally {
      if (isEncrypted) encSendBusyRef.current = false;
    }
  };

  // Retry runs the exact payload the failed row still holds,
  // attachment included, so an image never has to be picked again
  // and the composer draft is never involved. Partial rows get no
  // retry: some devices already hold the message, and resending
  // would hand those devices a duplicate.
  const retrySend = (lid) => {
    if (!activeId || !activeThread) return;
    const row = (activeThread.messages || []).find((m) => m && m.id === lid);
    if (!row || !row._send || row.pending !== "failed") return;
    if (row._send.encrypted && encSendBusyRef.current) {
      toast("The previous message is still sending.", { tone: "error" });
      return;
    }
    patchLocalRow(activeId, lid, { pending: "sending" });
    // The retry reuses the send's original idempotency key (it is
    // part of row._send), and the outbox follows the row back into
    // "sending" so a reload mid-retry restores the same state.
    if (row._send.clientMsgId) outboxPatch(activeId, row._send.clientMsgId, { state: "sending" });
    scrollStateRef.current.atBottom = true;
    if (row._send.encrypted) encSendBusyRef.current = true;
    performSend(activeId, row._send, lid).finally(() => {
      if (row._send.encrypted) encSendBusyRef.current = false;
    });
  };

  /* Discarding is the reader's own call to give up on a send: the
     row leaves the conversation and its outbox entry leaves with
     it, so the send does not resurrect on the next open. Only rows
     that are not in flight can be discarded (failed and partial).
     A partial encrypted send's delivered envelopes stay delivered,
     which is exactly why it gets a Discard and never a Retry. */
  const discardSend = (lid) => {
    if (!activeId || !activeThread) return;
    const row = (activeThread.messages || []).find((m) => m && m.id === lid);
    if (!row || (row.pending !== "failed" && row.pending !== "partial")) return;
    const key = (row._send && row._send.clientMsgId) || row.clientMsgId;
    if (key) outboxDrop(activeId, key);
    setActiveThread((t) => (t && t.id === activeId
      ? { ...t, messages: (t.messages || []).filter((m) => m.id !== lid) }
      : t));
  };

  // Mark as unread: asks the server to rewind my read cursor to just
  // before the newest message someone else sent, then mirrors the
  // server's recomputed unread state into the list — the numbers come
  // from the response, not from a client-side guess. The hold stops
  // this visit's read acknowledgements from instantly undoing the
  // reader's explicit choice; it releases when they open a different
  // conversation (see the open effect), so coming back here afterwards
  // reads normally. When nobody else has written in this thread there
  // is nothing to un-read, and the toast says so instead of claiming
  // a dot that never appeared.
  const markThreadUnread = async () => {
    if (!activeId || markUnreadBusy) return;
    setMarkUnreadBusy(true);
    setMenuOpen(false);
    try {
      const res = await apiDataAction("mark-thread-unread", { thread_id: activeId });
      unreadHoldRef.current = activeId;
      lastAckRef.current = { threadId: activeId, upTo: 0 };
      setThreads((prev) => prev.map((t) => (t.id === activeId ? { ...t, unread: !!res.unread, unreadCount: res.unread_count || 0 } : t)));
      toast(res.unread_count > 0 ? "Marked as unread." : "Nothing here from anyone else to mark as unread.");
    } catch (e) {
      toast(e.message || "Couldn't mark that as unread.", { tone: "error" });
    } finally {
      setMarkUnreadBusy(false);
    }
  };

  // The list order the server sends: pinned conversations first
  // (most recently pinned first), then by latest message. A pin
  // write re-sorts with the same rule so the row moves immediately
  // instead of waiting for the next list poll to reorder it.
  const sortThreadList = (list) => [...list].sort((a, b) => {
    if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
    if (a.pinned && b.pinned) return (b.pinnedAt || 0) - (a.pinnedAt || 0);
    return ((b.lastMessage && b.lastMessage.createdAt) || 0) - ((a.lastMessage && a.lastMessage.createdAt) || 0);
  });

  // Pin and unpin: the server stores the choice on my participant
  // row and answers with the state it stored; the mirrors below show
  // that answer, not the client's guess. Pinning is personal — the
  // other participants' lists never move.
  const toggleThreadPinned = async (tidArg) => {
    const tid = typeof tidArg === "string" ? tidArg : activeId;
    if (!tid || prefBusy) return;
    // The row can live in either list: archived rows are not in
    // threads, and looking only there made the next value collapse
    // to true, so an archived row could never be unpinned. The
    // result is mirrored into whichever list holds the row.
    const row = threads.find((t) => t.id === tid) || archivedThreads.find((t) => t.id === tid);
    const next = !(row ? !!row.pinned : !!(tid === activeId && activeThread && activeThread.pinned));
    setPrefBusy("pin");
    setMenuOpen(false);
    try {
      const res = await apiDataAction("set-thread-pinned", { thread_id: tid, pinned: next });
      setThreads((prev) => sortThreadList(prev.map((t) => (t.id === tid ? { ...t, pinned: !!res.pinned, pinnedAt: res.pinned_at || null } : t))));
      setArchivedThreads((prev) => sortThreadList(prev.map((t) => (t.id === tid ? { ...t, pinned: !!res.pinned, pinnedAt: res.pinned_at || null } : t))));
      setActiveThread((t) => (t && t.id === tid ? { ...t, pinned: !!res.pinned } : t));
      toast(res.pinned ? "Pinned to the top of your list." : "Unpinned.");
    } catch (e) {
      toast(e.message || "Couldn't pin that conversation.", { tone: "error" });
    } finally {
      setPrefBusy("");
    }
  };

  // Mute and unmute: muting silences notifications for this
  // conversation everywhere, and muted threads are left out of
  // call ringing too, server side and in both of this client's
  // call polls. The conversation stays in the list with its
  // unread count. The toast below names the call scope, because
  // "Notifications are off" never said it.
  const toggleThreadMuted = async (tidArg) => {
    const tid = typeof tidArg === "string" ? tidArg : activeId;
    if (!tid || prefBusy) return;
    // Same either list lookup as pin: an archived row is not in
    // threads, so a muted archived row could never be unmuted from
    // its own menu, and a stuck mute is a stuck silence.
    const row = threads.find((t) => t.id === tid) || archivedThreads.find((t) => t.id === tid);
    const next = !(row ? !!row.muted : !!(tid === activeId && activeThread && activeThread.muted));
    setPrefBusy("mute");
    setMenuOpen(false);
    try {
      const res = await apiDataAction("set-thread-muted", { thread_id: tid, muted: next });
      setThreads((prev) => prev.map((t) => (t.id === tid ? { ...t, muted: !!res.muted } : t)));
      setArchivedThreads((prev) => prev.map((t) => (t.id === tid ? { ...t, muted: !!res.muted } : t)));
      setActiveThread((t) => (t && t.id === tid ? { ...t, muted: !!res.muted } : t));
      toast(res.muted ? "Muted. Calls from this conversation will not ring." : "Notifications are on for this conversation.");
    } catch (e) {
      toast(e.message || "Couldn't mute that conversation.", { tone: "error" });
    } finally {
      setPrefBusy("");
    }
  };

  // Archive and unarchive: archiving hides the thread from the
  // normal list. The archived list is its way back.
  const toggleThreadArchived = async (tidArg, archivedArg) => {
    const tid = typeof tidArg === "string" ? tidArg : activeId;
    if (!tid || prefBusy) return;
    const row = threads.find((t) => t.id === tid) || archivedThreads.find((t) => t.id === tid);
    const next = typeof archivedArg === "boolean" ? archivedArg : !(row && row.archived);
    setPrefBusy("archive");
    setMenuOpen(false);
    setRowMenuId(null);
    try {
      const res = await apiDataAction("set-thread-archived", { thread_id: tid, archived: next });
      if (res.archived) {
        setThreads((prev) => prev.filter((t) => t.id !== tid));
        setArchivedThreads((prev) => [{ ...(row || { id: tid, name: "Conversation" }), archived: true }, ...prev.filter((t) => t.id !== tid)]);
        if (tid === activeId) setActiveId(null);
        toast("Conversation archived.");
      } else {
        setArchivedThreads((prev) => prev.filter((t) => t.id !== tid));
        if (row) setThreads((prev) => [{ ...row, archived: false }, ...prev.filter((t) => t.id !== tid)]);
        toast("Conversation back in your list.");
      }
    } catch (e) {
      toast(e.message || "Could not update that conversation.", { tone: "error" });
    } finally { setPrefBusy(""); }
  };

  const refreshArchived = async () => {
    try {
      const data = await apiDataGet("inbox", { archived: 1 });
      if (data && Array.isArray(data.items)) setArchivedThreads(data.items);
    } catch { /* the archived list simply stays as it was */ }
  };

  // Delete a thread for this reader only, after the confirm step in
  // the render below. Other people keep their copies.
  const deleteThreadForMe = async () => {
    const tid = pendingDeleteThreadId;
    if (!tid) return;
    setPendingDeleteThreadId(null);
    setRowMenuId(null);
    setMenuOpen(false);
    try {
      await apiDataAction("delete-thread", { thread_id: tid });
      /* The draft and any failed send for this conversation go with
         it. Left behind, they outlive the conversation in storage
         and an encrypted one would lose its filter cover here. */
      setDraftsByThread((prev) => { if (!(tid in prev)) return prev; const next = { ...prev }; delete next[tid]; return next; });
      setOutboxByThread((prev) => { if (!(tid in prev)) return prev; const next = { ...prev }; delete next[tid]; return next; });
      setThreads((prev) => prev.filter((t) => t.id !== tid));
      setArchivedThreads((prev) => prev.filter((t) => t.id !== tid));
      if (tid === activeId) { setActiveId(null); setActiveThread(null); }
      toast("Conversation deleted from your list.");
    } catch (e) {
      toast(e.message || "Could not delete that conversation.", { tone: "error" });
    }
  };

  // Delete one of my own messages, from its bubble.
  const deleteOwnMessage = async (messageId) => {
    if (!activeId || !messageId) return;
    try {
      await apiDataAction("delete-message", { thread_id: activeId, message_id: messageId });
      setActiveThread((t) => (t && t.id === activeId ? { ...t, messages: (t.messages || []).filter((m) => m.id !== messageId) } : t));
      toast("Message deleted.");
    } catch (e) {
      toast(e.message || "Could not delete that message.", { tone: "error" });
    }
  };

  // Fetch one attachment payload on demand. Polls carry metadata
  // only now, so a payload the reader asks for is fetched once and
  // cached for the rest of the session.
  const loadAttachment = async (m) => {
    if (!activeId || !m || !m.id) return;
    try {
      const data = await apiDataGet("attachment", { thread_id: activeId, message_id: m.id });
      if (!data || !data.attachmentData) { toast("That attachment did not load.", { tone: "error" }); return; }
      attachmentCacheRef.current.set(m.id, data.attachmentData);
      setActiveThread((t) => (t && t.id === activeId ? { ...t, messages: (t.messages || []).map((x) => (x.id === m.id ? { ...x, attachmentData: data.attachmentData } : x)) } : t));
    } catch {
      toast("That attachment did not load.", { tone: "error" });
    }
  };

  // Open a conversation at a specific message, from a search result.
  const openThreadAtMessage = (threadId, messageId) => {
    if (!threadId) return;
    setTargetMessageId(messageId || null);
    setActiveId(threadId);
  };

  // Commit 48: flips the block for activeThread.otherId and mirrors the
  // result into both activeThread (so the composer/Huddle gate below reacts
  // immediately) and the thread list (so re-opening this conversation from
  // the sidebar doesn't need a fresh fetch to know it's blocked).
  const toggleBlock = async () => {
    if (!activeThread?.otherId || blockBusy) return;
    setBlockBusy(true);
    setMenuOpen(false);
    try {
      const res = await apiDataAction("toggle-block", { target_id: activeThread.otherId });
      /* Mirror the direction fields beside the combined flag, so
         the banner, menu, and composer word the state from who
         blocked whom. Absent fields keep the old reading. */
      const mirror = { blocked: res.blocked, blockedByMe: res.blockedByMe, blockedByThem: res.blockedByThem };
      setActiveThread((t) => (t ? { ...t, ...mirror } : t));
      setThreads((prev) => prev.map((t) => (t.id === activeId ? { ...t, ...mirror } : t)));
      const dir = blockDirection(mirror);
      if (dir.known && dir.byMe && dir.byThem) toast("Blocked. They blocked you too, so neither of you can send messages here.");
      else if (dir.known && !dir.byMe && dir.byThem) toast("Unblocked on your side. They still have you blocked, so messages cannot go through here.");
      else toast(dir.byMe ? "Blocked. They can no longer message you." : "Unblocked.");
    } catch (e) {
      toast(e.message || "Couldn't update that block.", { tone: "error" });
    } finally {
      setBlockBusy(false);
    }
  };

  /* Correct fix: the trust facts load with the thread. Only an
     encrypted one to one conversation has a safety number; groups
     have no fingerprint to print and say so instead. */
  useEffect(() => {
    let live = true;
    setSafety(null);
    setSafetyLoadFailed(false);
    setVerifyOpen(false);
    if (activeThread && activeThread.kind === "dm" && activeThread.encrypted && activeThread.otherId) {
      getSafetyNumber(apiDataAction, activeThread.otherId)
        .then((sn) => { if (live) setSafety(sn); })
        .catch(() => { if (live) { setSafety(null); setSafetyLoadFailed(true); } });
      getBackupInfo()
        .then((bi) => { if (live) setBackupInfo(bi); })
        .catch(() => { if (live) setBackupInfo(null); });
    } else {
      setBackupInfo(null);
    }
    return () => { live = false; };
  }, [activeId, activeThread?.encrypted, activeThread?.kind]);

  /* Upgrade this conversation: the real action behind the
     letterhead word. upgradeThread used to have zero call sites.
     Its ensureE2EEDevice step can create this device's recovery
     phrase; the phrase used to be discarded at exactly this point,
     so it is read back here and shown while it is still
     unconfirmed, with the confirm action the store defines. */
  const doUpgradeConversation = async () => {
    if (!activeThread || upgradeBusy) return;
    setUpgradeBusy(true);
    try {
      await upgradeThread(apiDataAction, activeThread.id);
      let phrase = null;
      let confirmed = true;
      try { phrase = await getRecoveryPhrase(); } catch { phrase = null; }
      try { confirmed = await isRecoveryPhraseConfirmed(); } catch { confirmed = false; }
      if (phrase && !confirmed) setRecoveryDue(phrase);
      setActiveThread((t) => (t ? { ...t, encrypted: true } : t));
      setThreads((prev) => prev.map((t) => (t.id === activeId ? { ...t, encrypted: true } : t)));
      toast("This conversation is now encrypted.");
    } catch (e) {
      toast(e.message || "Couldn't upgrade this conversation.", { tone: "error" });
    } finally {
      setUpgradeBusy(false);
    }
  };

  /* Mark the safety number verified, backed by the local
     verification store getSafetyNumber reads. Completing this is
     the only thing that clears a key changed line: the stored
     digest then matches the current one again. */
  const doMarkVerified = async () => {
    if (!activeThread || !activeThread.otherId) return;
    try {
      await markSafetyNumberVerified(apiDataAction, activeThread.otherId);
      const sn = await getSafetyNumber(apiDataAction, activeThread.otherId).catch(() => null);
      if (sn) setSafety(sn);
      setVerifyOpen(false);
      toast("Verified. If the key ever changes, this panel will say so.");
    } catch (e) {
      toast(e.message || "Couldn't save that verification.", { tone: "error" });
    }
  };

  const doConfirmRecovery = async () => {
    try { await confirmRecoveryPhrase(); } catch { /* the sheet closes either way; the phrase stays readable on this device */ }
    setRecoveryDue(null);
    toast("Noted. Keep the phrase somewhere safe.");
  };

  const activeBlock = blockDirection(activeThread);
  const subtitle = activeThread
    ? (activeThread.kind === "group"
      // Group subtitle: member names, truncated. The full roster is one
      // tap away in the header (member count → member list popover).
      ? ((activeThread.members || []).filter((m) => !m.mine).map((m) => m.name).slice(0, 4).join(", ") +
        ((activeThread.members || []).length > 5 ? ` +${(activeThread.members || []).length - 5} more` : ""))
      : (// Commit 100 — was [otherEmail, otherAffiliation]. The email is no
      // longer sent by the server at all, and the affiliation now arrives
      // already filtered by that person's show_affiliation setting. The
      // handle is what belongs here: public, stable, and the thing that
      // tells two people with the same name apart.
      [activeThread.otherUsername ? "@" + activeThread.otherUsername : null, activeThread.otherAffiliation].filter(Boolean).join(" · ")))
    : "";

  // Scroll keeper: the pane opens on the newest message, stays glued
  // to it while the reader is parked there, and offers a way back
  // instead of yanking the scroll when a message lands mid history.
  useEffect(() => {
    const pane = msgPaneRef.current;
    if (!pane || !activeThread) return;
    const count = (activeThread.messages || []).length;
    const st = scrollStateRef.current;
    if (st.threadId !== activeThread.id) { st.threadId = activeThread.id; st.atBottom = true; st.lastCount = 0; }
    if (preserveScrollRef.current) {
      const p = preserveScrollRef.current;
      preserveScrollRef.current = null;
      requestAnimationFrame(() => {
        const delta = pane.scrollHeight - p.height;
        pane.scrollTop = p.top + Math.max(0, delta);
      });
      st.lastCount = count;
      return;
    }
    if (st.atBottom || st.lastCount === 0) {
      requestAnimationFrame(() => { pane.scrollTop = pane.scrollHeight; });
      setShowNewMessages(false);
    } else if (count > st.lastCount) {
      setShowNewMessages(true);
    }
    st.lastCount = count;
  }, [activeThread && activeThread.id, activeThread && (activeThread.messages || []).length, loadingThread]);

  const handleMsgScroll = () => {
    const pane = msgPaneRef.current;
    if (!pane) return;
    const dist = pane.scrollHeight - pane.scrollTop - pane.clientHeight;
    const atBottom = dist < 90;
    scrollStateRef.current.atBottom = atBottom;
    if (atBottom) setShowNewMessages(false);
  };

  const jumpToLatest = () => {
    const pane = msgPaneRef.current;
    scrollStateRef.current.atBottom = true;
    if (pane) pane.scrollTo({ top: pane.scrollHeight, behavior: "smooth" });
    setShowNewMessages(false);
  };

  // History on demand: fetch the page older than the oldest held
  // message and prepend it, keeping the reader's place by restoring
  // the scroll offset against the grown scroll height.
  const loadEarlier = async () => {
    if (!activeThread || loadingEarlier) return;
    const msgs = activeThread.messages || [];
    const oldest = msgs.find((m) => m && m.id && !String(m.id).startsWith("local-"));
    if (!oldest) return;
    setLoadingEarlier(true);
    const pane = msgPaneRef.current;
    const prevHeight = pane ? pane.scrollHeight : 0;
    const prevTop = pane ? pane.scrollTop : 0;
    try {
      const data = await apiDataGet("thread", { thread_id: activeId, before: oldest.createdAt, before_id: oldest.id, full: 1 });
      // A failed fetch is not the end of history. Only a successful
      // response with no messages in it may close the book; on any
      // error the reader keeps their place and their way back, and
      // hears about it instead of losing both without a word.
      if (!data || data.error) {
        toast("Earlier messages did not load. Try again in a moment.", { tone: "error" });
        return;
      }
      if (!Array.isArray(data.messages) || data.messages.length === 0) {
        setActiveThread((t) => (t ? { ...t, hasMore: false } : t));
        return;
      }
      let older = data.messages;
      if (data.encrypted) {
        try {
          const { deviceId } = await ensureE2EEDevice(apiDataAction);
          older = await decryptThreadMessages({ messages: older, myDeviceId: deviceId, peerUserId: data.otherId });
        } catch {
          toast("Earlier messages could not be read on this device.", { tone: "error" });
          return;
        }
      }
      preserveScrollRef.current = { height: prevHeight, top: prevTop };
      setActiveThread((t) => {
        if (!t || t.id !== activeId) return t;
        const ids = new Set((t.messages || []).map((m) => m.id));
        const fresh = older.filter((m) => m && m.id && !ids.has(m.id));
        return { ...t, messages: [...fresh, ...(t.messages || [])], hasMore: !!(data.hasMore ?? data.truncated) };
      });
    } finally {
      setLoadingEarlier(false);
    }
  };

  /* Search landing: once the target message is in the loaded
     thread, scroll it into view and highlight it briefly. If it sits
     in older history, page history in until it arrives, a bounded
     number of times. */
  const targetAttemptsRef = useRef(0);
  useEffect(() => {
    if (!targetMessageId || !activeThread || activeThread.id !== activeId) return;
    const found = (activeThread.messages || []).some((m) => m && m.id === targetMessageId);
    if (!found) {
      if (activeThread.hasMore && targetAttemptsRef.current < 8) {
        targetAttemptsRef.current += 1;
        loadEarlier();
      } else {
        targetAttemptsRef.current = 0;
        setTargetMessageId(null);
      }
      return;
    }
    targetAttemptsRef.current = 0;
    scrollStateRef.current.atBottom = false;
    setHighlightMessageId(targetMessageId);
    setTargetMessageId(null);
    requestAnimationFrame(() => {
      const el = document.getElementById("cb-msg-" + targetMessageId);
      if (el) el.scrollIntoView({ block: "center", behavior: "smooth" });
    });
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightMessageId(null), 2600);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetMessageId, activeThread, activeId]);

  // The composer grows with the draft instead of clipping a paragraph
  // into a one line slot.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 140) + "px";
  }, [draft, activeId]);

  // Read receipts — DMs show "Seen"/"Delivered" on your last message;
  // groups show "Seen by N" (count of other members whose lastReadAt is
  // at or past your last message). Same placement as every real messaging
  // app: only the single most recent message *you* sent.
  let lastMineMessage = null;
  if (activeThread?.messages) {
    for (let i = activeThread.messages.length - 1; i >= 0; i--) {
      if (activeThread.messages[i].mine) { lastMineMessage = activeThread.messages[i]; break; }
    }
  }
  const seenLastMine = !!(
    lastMineMessage && activeThread?.kind === "dm" &&
    activeThread.otherLastReadAt && activeThread.otherLastReadAt >= lastMineMessage.createdAt
  );
  // Group read receipts: how many other members have read my last message.
  let groupSeenCount = 0;
  let groupSeenNames = [];
  if (lastMineMessage && activeThread?.kind === "group" && Array.isArray(activeThread.members)) {
    const seen = activeThread.members.filter((m) => !m.mine && m.lastReadAt && m.lastReadAt >= lastMineMessage.createdAt);
    groupSeenCount = seen.length;
    groupSeenNames = seen.map((m) => m.name || m.username || "Someone");
  }

  // What this conversation has actually exchanged: the shelf under
  // the header says so, so a thread that has traded three papers
  // reads like it. The server counts the whole thread (see
  // sharedCounts in the thread payload) and those numbers win when
  // present; counting the loaded page is only a fallback for an
  // older payload, because the page is capped and would understate
  // any long conversation while claiming to speak for all of it.
  // Voice notes are not counted here. Recording one is no longer
  // offered, so a count of them read as a current feature. Old
  // voice notes still play in the thread itself.
  const sharedCounts = (() => {
    const serverCounts = activeThread && activeThread.sharedCounts;
    if (serverCounts) {
      return { paper: serverCounts.paper || 0, image: serverCounts.image || 0 };
    }
    const counts = { paper: 0, image: 0 };
    for (const m of (activeThread && activeThread.messages) || []) {
      if (m && counts[m.attachmentKind] != null) counts[m.attachmentKind] += 1;
    }
    return counts;
  })();
  const sharedTotal = sharedCounts.paper + sharedCounts.image;
  // The first message this visit had not caught up with, anchored to
  // the read cursor captured before this visit's first acknowledgement
  // advanced it. A never opened thread reports a read cursor of 0,
  // which is a real anchor (everything in it is unread), not a missing
  // one.
  const firstUnreadIdx = unreadAnchor != null
    ? ((activeThread && activeThread.messages) || []).findIndex((m) => m && !m.mine && m.createdAt && m.createdAt > unreadAnchor)
    : -1;

  // Mobile: show one pane at a time (list, or the open thread with a way
  // back) instead of squeezing both into one narrow column.
  const showList = !isMobile || !activeId;
  const showThread = !isMobile || !!activeId;

  // Unnamed threads carry the peer's identity in otherUsername /
  // otherAffiliation instead of name, so the match text includes all
  // three. The archived list is filtered by the same predicate: it
  // used to bypass the filter entirely, so typing in the Archived
  // view changed nothing on screen.
  const threadMatchesQuery = (t) => ((t.name || "") + " " + (t.otherUsername || "") + " " + (t.otherAffiliation || "")).toLowerCase().includes(threadQuery.trim().toLowerCase());
  const filteredThreads = threadQuery.trim() ? threads.filter(threadMatchesQuery) : threads;
  const filteredArchivedThreads = threadQuery.trim() ? archivedThreads.filter(threadMatchesQuery) : archivedThreads;
  const displayThreads = showArchived ? filteredArchivedThreads : filteredThreads;

  /* Fitted polish, 2026-10-28 (phase 2, inbox lane): the motion
     classes below (cb-inbox-row-in, cb-inbox-thread-in,
     cb-inbox-bubble, cb-inbox-menu-in, cb-inbox-pop-in) live in the
     "Inbox polish, 2026-10-28" section of the shared style block in
     CerebrumApp.jsx. They move transform and opacity only, on the
     one var(--cb-ease) curve, and collapse under the reduced motion
     hammers. Nothing here changes a handler, a poll, or a payload:
     motion and fit only. */
  return (
    <>
    {/* Screen reader announcements: an arrival in the open thread is
        spoken here, by sender with a short preview. Visually it is a
        single clipped pixel, because the bubble is the visual
        version of the same news. */}
    <div aria-live="polite" role="status" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", clipPath: "inset(50%)", whiteSpace: "nowrap", border: 0, padding: 0, margin: -1 }}>{liveAnnouncement}</div>
    {/* Height: fill the parent, never the viewport. Commit 56 set
        100dvh because the parent chain then only declared minHeight,
        against which a percentage height collapsed to the content.
        The parent is now a stretched flex item (S.pageView is flex:1
        of the column flex appMain), which gives it a definite height
        a percentage resolves against — so this root fills its
        container, and if the shell ever gives the inbox less than
        the full window (a banner above main, a split layout), the
        inbox follows the container instead of overflowing it by
        exactly the difference. The mobile paddings stay: they clear
        the app's own fixed chrome, which overlays the parent too.
        2026-12-07 (Wave 2, H1): that parent height is not definite
        in practice on a phone. A long thread stretched the whole
        chain past the viewport (the composer sat at top 863 in an
        844 viewport, behind the tab bar) because nothing in the
        chain capped it and the messages pane only shrinks inside a
        column with a definite height. So on mobile the root is also
        capped at 100dvh and the thread column at 100dvh less the
        top and bottom chrome, and the messages pane scrolls inside
        the column instead of pushing the composer off screen. */}
    <div style={{ height: "100%", maxHeight: isMobile ? "100dvh" : "100%", flex: 1, minHeight: 0, display: "flex", flexDirection: isMobile ? "column" : "row", gap: isMobile ? 0 : 16, boxSizing: "border-box", background: P.bg, paddingTop: isMobile ? 56 : 16, paddingRight: isMobile ? 0 : 16, paddingBottom: isMobile ? `calc(72px + env(safe-area-inset-bottom, 0px) + ${keyboardInset}px)` : 16, paddingLeft: isMobile ? 0 : 16 }}>
      {showList && (
        <div className="cb-inbox-thread-in" style={{ width: isMobile ? "100%" : 336, flexShrink: 0, borderRight: isMobile ? "none" : undefined, border: isMobile ? "none" : `1px solid ${P.line}`, borderRadius: 0, background: P.surface, boxShadow: "none", overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
          <div style={{ padding: `${SP.lg}px ${SP.lg}px ${SP.md}px`, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <div style={{ minWidth: 0 }}>
                <h1 style={{ margin: 0, fontSize: FONT_SIZES.display, fontWeight: 500, color: P.ink, fontFamily: "var(--cb-serif)", letterSpacing: TYPE.heading.letterSpacing, lineHeight: TYPE.heading.lineHeight }}>Inbox</h1>
                <div style={{ fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)", marginTop: 3 }}>Your conversations and the papers shared in them</div>
              </div>
            </div>
          </div>
          {/* 2026-12-07 (Wave 2, M2): the three header controls were
              bare 48px icons, so nothing on screen said Archived and
              a first time user could not find archived conversations.
              The filter is now a labeled All/Archived segment, the
              other two actions carry their words with them, and the
              archived view names itself with a heading. The selected
              segment is a raised neutral fill, never an accent wash:
              accent is never paint (register gate (c)). */}
          <div style={{ padding: `0 ${SP.lg}px ${SP.md}px`, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div role="group" aria-label="Which conversations to show" style={{ display: "flex", flex: "1 1 140px", minWidth: 0, border: `1px solid ${P.line}`, borderRadius: RADIUS.md, overflow: "hidden" }}>
              <button onClick={() => setShowArchived(false)} aria-pressed={!showArchived} style={{ flex: 1, minHeight: 44, padding: "8px 10px", border: "none", cursor: "pointer", background: !showArchived ? P.raised : "transparent", color: !showArchived ? P.ink : P.ink2, fontSize: FONT_SIZES.label, fontWeight: 500, fontFamily: "var(--cb-font)" }}>All</button>
              <button onClick={() => { setShowArchived(true); refreshArchived(); }} aria-pressed={showArchived} style={{ flex: 1, minHeight: 44, padding: "8px 10px", border: "none", borderLeft: `1px solid ${P.line}`, cursor: "pointer", background: showArchived ? P.raised : "transparent", color: showArchived ? P.ink : P.ink2, fontSize: FONT_SIZES.label, fontWeight: 500, fontFamily: "var(--cb-font)" }}>Archived</button>
            </div>
            <button onClick={() => setGroupModalOpen(true)} aria-label="New group" style={{ minHeight: 44, padding: "8px 12px", borderRadius: RADIUS.md, border: "none", cursor: "pointer", background: withAlpha(accent, 0.12), color: accent, display: "inline-flex", alignItems: "center", gap: 7, fontSize: FONT_SIZES.label, fontWeight: 500, fontFamily: "var(--cb-font)", flexShrink: 0 }}>
              <Icon name="network" size={15} /> New group
            </button>
            <button onClick={onCompose} aria-label="New message" style={{ minHeight: 44, padding: "8px 12px", borderRadius: RADIUS.md, border: "none", cursor: "pointer", background: withAlpha(accent, 0.12), color: accent, display: "inline-flex", alignItems: "center", gap: 7, fontSize: FONT_SIZES.label, fontWeight: 500, fontFamily: "var(--cb-font)", flexShrink: 0 }}>
              <Icon name="edit" size={14} /> New message
            </button>
          </div>
          {showArchived && (
            <div style={{ padding: `0 ${SP.lg}px ${SP.md}px`, fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, fontFamily: "var(--cb-font)" }}>Archived conversations{archivedThreads.length > 0 ? ` (${archivedThreads.length})` : ""}</div>
          )}
          {(threads.length > 0 || (showArchived && archivedThreads.length > 0)) && (
            <div style={{ padding: `0 ${SP.lg}px ${SP.md}px` }}>
              <input
                value={threadQuery}
                onChange={(e) => setThreadQuery(e.target.value)}
                placeholder="Search conversations and messages"
                aria-label="Search conversations and messages"
                style={{ width: "100%", padding: "10px 14px", borderRadius: RADIUS.lg, border: `1px solid ${P.line}`, background: P.surface, color: P.ink, fontFamily: "var(--cb-font)", fontSize: 16, boxSizing: "border-box" }}
              />
            </div>
          )}
          {threads.length > 0 && listFailed && (
            <div role="status" className="cb-inbox-pop-in" style={{ margin: `0 ${SP.lg}px ${SP.sm}px`, padding: "9px 12px", borderRadius: RADIUS.md, border: `1px solid ${withAlpha(STATUS.bad, 0.35)}`, background: withAlpha(STATUS.bad, 0.07), display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ flex: 1, fontSize: FONT_SIZES.caption, color: P.ink2, fontFamily: "var(--cb-font)", lineHeight: 1.45 }}>Connection lost. This list may be out of date.</span>
              <button onClick={() => { if (listRefreshRef.current) listRefreshRef.current(); }} style={{ minHeight: 44, padding: "6px 14px", borderRadius: RADIUS.pill, border: `1px solid ${P.line}`, background: P.surface, color: accent, fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer", flexShrink: 0 }}>Retry</button>
            </div>
          )}
          <div aria-busy={!listLoaded} style={{ flex: 1, overflowY: "auto", padding: `0 ${SP.sm}px ${SP.md}px` }}>
            {/* Commit 100 — "No conversations yet." followed by a <br> was
                the last hand-written empty state left in this file, and it
                sat in the narrowest column on the screen where a bare grey
                sentence reads as a rendering failure. It also had one job it
                was not doing: after this commit, whether a stranger can
                reach you is a setting, so the empty inbox is the natural
                place to say what that setting currently is. */}
            {threads.length === 0 && !listLoaded && (
              <div role="status" style={{ padding: "6px 4px" }}>
                {[0, 1, 2, 3].map((n) => (
                  <div key={n} style={{ display: "flex", gap: 10, alignItems: "center", padding: "12px 8px", borderBottom: `1px solid ${P.line}` }}>
                    <span style={{ width: 42, height: 42, borderRadius: "50%", background: P.line, flexShrink: 0 }} />
                    <span style={{ flex: 1 }}>
                      <span style={{ display: "block", height: 10, borderRadius: RADIUS.sm, background: P.line, width: n % 2 ? "52%" : "68%", marginBottom: 7 }} />
                      <span style={{ display: "block", height: 9, borderRadius: RADIUS.sm, background: P.line, width: "84%", opacity: 0.7 }} />
                    </span>
                  </div>
                ))}
                <div style={{ fontSize: FONT_SIZES.caption, color: P.faint, padding: "12px 8px 0", fontFamily: "var(--cb-font)" }}>Loading your conversations…</div>
              </div>
            )}
            {threads.length === 0 && listLoaded && listFailed && (
              <div style={{ padding: "16px 12px", lineHeight: 1.6 }}>
                <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, marginBottom: 5 }}>Conversations did not load</div>
                <div style={{ fontSize: FONT_SIZES.caption, color: P.faint }}>
                  The connection did not answer. This list keeps retrying on its own, and anything already open stays where it is.
                </div>
              </div>
            )}
            {threads.length === 0 && listLoaded && !listFailed && !showArchived && (
              <div style={{ padding: "16px 12px", lineHeight: 1.6 }}>
                <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, marginBottom: 5 }}>No conversations yet</div>
                <div style={{ fontSize: FONT_SIZES.body, color: P.faint }}>
                  Find someone first, then start a conversation with them. People you follow can also start one with you.
                </div>
                <button onClick={onCompose} className="cb-press" style={{ minHeight: 44,
                  marginTop: 12, padding: "7px 16px", borderRadius: RADIUS.pill, cursor: "pointer",
                  background: withAlpha(accent, 0.12), color: accent, border: "none",
                  fontSize: FONT_SIZES.caption, fontFamily: "var(--cb-font)", fontWeight: 500,
                }}>Find someone</button>
              </div>
            )}
            {threads.length > 0 && !showArchived && filteredThreads.length === 0 && (
              <div style={{ padding: "16px 12px", fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.6 }}>No conversations match "{threadQuery}". Try a different name, or clear the search to see all of your conversations.</div>
            )}
            {showArchived && archivedThreads.length > 0 && threadQuery.trim() && filteredArchivedThreads.length === 0 && (
              <div style={{ padding: "16px 12px", fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.6 }}>No archived conversations match "{threadQuery}". Try a different name, or clear the search to see all of your archived conversations.</div>
            )}
            {showArchived && archivedThreads.length === 0 && (
              <div style={{ padding: "16px 12px", fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.6 }}>No archived conversations. When you archive a conversation, it moves here and out of your main list.</div>
            )}
            {displayThreads.map((t, rowIdx) => {
              const initials = (t.name || "?").split(" ").map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
              const preview = !t.lastMessage
                ? "No messages yet"
                : t.lastMessage.encrypted
                  ? (t.lastMessage.mine ? "You: " : "") + (decryptedPreviews[t.id] || "Locked. Open to read it on this device.")
                  : (t.lastMessage.mine
                    ? "You: "
                    : (t.kind === "group" && t.lastMessage.senderName ? t.lastMessage.senderName.split(" ")[0] + ": " : "")
                    ) + (t.lastMessage.text || (t.lastMessage.attachmentTitle ? (t.lastMessage.attachmentKind === "paper" ? "Shared a paper" : `Attached: ${t.lastMessage.attachmentTitle}`) : ""));
              /* Composition wave, 2026-10-26: a shared paper is a record,
                 not an attachment note. When the last message shared one,
                 the row shows the paper itself as a chip under the
                 preview, the same way the open thread's shelf treats
                 it. The shared counts ride the same thread payload the
                 header shelf reads. */
              const paperChip = t.lastMessage && !t.lastMessage.encrypted && t.lastMessage.attachmentKind === "paper" && t.lastMessage.attachmentTitle
                ? t.lastMessage.attachmentTitle
                : null;
              const sharedLine = t.sharedCounts && (t.sharedCounts.paper > 0 || t.sharedCounts.image > 0)
                ? [
                    t.sharedCounts.paper > 0 ? `${t.sharedCounts.paper} ${t.sharedCounts.paper === 1 ? "paper" : "papers"}` : null,
                    t.sharedCounts.image > 0 ? `${t.sharedCounts.image} ${t.sharedCounts.image === 1 ? "image" : "images"}` : null,
                  ].filter(Boolean).join(" · ") + " shared here"
                : null;
              // Commit 47: bold name/preview + an accent dot for a genuinely
              // unread thread (t.unread, backed by the real last_read_at
              // column now — see functions/api/data.js) instead of every
              // row rendering identically regardless of read state.
              return (
                <div key={t.id} className="cb-inbox-row-in" style={{ position: "relative", display: "flex", alignItems: "stretch", borderBottom: `1px solid ${P.line}`, background: activeId === t.id ? withAlpha(accent, 0.08) : "transparent", transition: "background-color 240ms var(--cb-ease)", "--cb-inbox-i": Math.min(rowIdx, 8) }}>
                <button onClick={() => setActiveId(t.id)} className="cb-row" style={{ minHeight: 44,
                  flex: 1, minWidth: 0, textAlign: "left", padding: "12px 10px", borderRadius: 0, border: "none",
                  cursor: "pointer", background: "transparent",
                  display: "flex", gap: 11, alignItems: "flex-start", fontFamily: "var(--cb-font)",
                }}>
                  {/* Composition wave, 2026-10-26: a group row reads as a
                      group at a glance: a squared mark carrying the
                      network glyph, where a direct conversation keeps
                      the round portrait with initials. */}
                  <span style={{ width: 42, height: 42, borderRadius: t.kind === "group" ? RADIUS.md : "50%", ...avatarSkin(t.name || t.id), display: "flex", alignItems: "center", justifyContent: "center", fontSize: FONT_SIZES.label, fontWeight: 500, fontFamily: "var(--cb-font)", flexShrink: 0 }}>{t.kind === "group" ? <Icon name="network" size={17} /> : initials}</span>
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "baseline" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        {t.unread && <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: "50%", background: accent, flexShrink: 0 }} />}
                        <span style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", flexShrink: 0 }}>{t.name}</span>
                        {t.otherUsername && <span style={{ fontSize: FONT_SIZES.caption, color: P.faint, whiteSpace: "nowrap", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>@{t.otherUsername}</span>}
                        {/* E2EE Phase 1.4 — list badge ONLY when the server
                            says encrypted. Same promise as the header badge. */}
                        {t.encrypted && <Icon name="lock" size={11} style={{ color: statusGood(P), flexShrink: 0 }} title="Encrypted" />}
                        {t.kind === "group" && <Icon name="network" size={12} style={{ color: P.faint, flexShrink: 0 }} title="Group" />}
                        {t.pinned && <Icon name="pinFilled" size={11} style={{ color: accent, flexShrink: 0 }} title="Pinned" />}
                        {t.muted && <Icon name="volumeOff" size={11} style={{ color: P.faint, flexShrink: 0 }} title="Muted" />}
                      </span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                        {t.unreadCount > 0 && (
                          <span aria-label={`${t.unreadCount} unread`} style={{ minWidth: 20, height: 20, borderRadius: RADIUS.md, background: accent, color: at, fontSize: FONT_SIZES.caption, fontWeight: 500, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 5px", fontVariantNumeric: "tabular-nums" }}>{t.unreadCount > 99 ? "99+" : t.unreadCount}</span>
                        )}
                        <span style={{ fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)" }}>{relativeTime(t.lastMessage?.createdAt)}</span>
                      </span>
                    </span>
                    {((t.kind !== "group" && t.otherAffiliation) || (t.kind === "group" && t.memberCount)) ? (
                      <span style={{ display: "block", fontSize: FONT_SIZES.caption, color: P.faint, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.kind === "group" ? `Group of ${t.memberCount}` : t.otherAffiliation}</span>
                    ) : null}
                    <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", fontSize: FONT_SIZES.caption, color: t.unread ? P.ink2 : P.faint, fontWeight: t.unread ? 500 : 400, marginTop: 3, overflow: "hidden", lineHeight: 1.5 }}>{preview}</span>
                    {paperChip && (
                      <span style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 6, padding: "6px 9px", background: P.raised, border: `1px solid ${P.line}`, borderRadius: RADIUS.sm, maxWidth: "100%" }}>
                        <Icon name="bookOpen" size={12} style={{ color: P.ink2, flexShrink: 0 }} />
                        <span style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: P.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{paperChip}</span>
                      </span>
                    )}
                    {sharedLine && (
                      <span style={{ display: "block", fontSize: FONT_SIZES.caption, color: P.faint, marginTop: 5 }}>{sharedLine}</span>
                    )}
                  </span>
                </button>
                <button onClick={(e) => { e.stopPropagation(); setRowMenuId(rowMenuId === t.id ? null : t.id); }} aria-label={"Actions for " + (t.name || "this conversation")} aria-expanded={rowMenuId === t.id} style={{ width: 48, minHeight: 48, border: "none", background: "transparent", color: P.faint, cursor: "pointer", display: "flex", alignItems: "flex-start", justifyContent: "center", paddingTop: 16, flexShrink: 0 }}>
                  <Icon name="moreVertical" size={16} />
                </button>
                {rowMenuId === t.id && (
                  <div role="menu" className="cb-inbox-menu-in" style={{ position: "absolute", top: 6, right: 52, zIndex: 30, background: P.surface, border: `1px solid ${P.line}`, borderRadius: RADIUS.md, boxShadow: SHADOW.lg(P), padding: 5, minWidth: 168, display: "flex", flexDirection: "column" }}>
                    <button onClick={() => { setRowMenuId(null); toggleThreadPinned(t.id); }} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", border: "none", background: "transparent", color: P.ink, fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: "pointer", textAlign: "left" }}>
                      <Icon name={t.pinned ? "pinFilled" : "pin"} size={14} style={{ color: P.ink2 }} /> {t.pinned ? "Unpin" : "Pin"}
                    </button>
                    <button onClick={() => { setRowMenuId(null); toggleThreadMuted(t.id); }} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", border: "none", background: "transparent", color: P.ink, fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: "pointer", textAlign: "left" }}>
                      <Icon name="volumeOff" size={14} style={{ color: P.ink2 }} /> {t.muted ? "Unmute" : "Mute"}
                    </button>
                    {showArchived ? (
                      <button onClick={() => { setRowMenuId(null); toggleThreadArchived(t.id, false); }} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", border: "none", background: "transparent", color: P.ink, fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: "pointer", textAlign: "left" }}>
                        <Icon name="folder" size={14} style={{ color: P.ink2 }} /> Move back to list
                      </button>
                    ) : (
                      <button onClick={() => { setRowMenuId(null); toggleThreadArchived(t.id, true); }} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", border: "none", background: "transparent", color: P.ink, fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: "pointer", textAlign: "left" }}>
                        <Icon name="folder" size={14} style={{ color: P.ink2 }} /> Archive
                      </button>
                    )}
                    <button onClick={() => { setRowMenuId(null); setPendingDeleteThreadId(t.id); }} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "8px 10px", border: "none", background: "transparent", color: statusBad(P), fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: "pointer", textAlign: "left" }}>
                      <Icon name="trash" size={14} /> Delete
                    </button>
                  </div>
                )}
                </div>
              );
            })}
            {/* Message content results: the words inside
                conversations, under the name matches. Server results
                cover the conversations the server can read; the open
                encrypted conversation's results are found on this
                device (localMsgResults) and merged in. Tapping one
                opens its conversation. */}
            {!showArchived && threadQuery.trim().length >= 2 && (
              <div style={{ padding: "14px 8px 4px" }}>
                <div style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, letterSpacing: TRACKING.labelTight, color: P.faint, fontFamily: "var(--cb-font)", textTransform: "uppercase", marginBottom: 4 }}>Messages</div>
                {msgSearchState === "searching" && msgResults.length === 0 && localMsgResults.length === 0 && (
                  <div style={{ padding: "10px 4px", fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)" }}>Searching messages…</div>
                )}
                {msgSearchState === "failed" && (
                  <div style={{ padding: "10px 4px", fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)", lineHeight: 1.5 }}>Message search did not answer. Names above still match as you type.</div>
                )}
                {[...localMsgResults, ...msgResults].map((r) => (
                  <button key={(r.onDevice ? "local-" : "srv-") + r.messageId} onClick={() => openThreadAtMessage(r.threadId, r.messageId)} className="cb-row" style={{ minHeight: 44, width: "100%", textAlign: "left", padding: "9px 10px", borderRadius: RADIUS.md, border: "none", cursor: "pointer", background: "transparent", display: "block", fontFamily: "var(--cb-font)" }}>
                    <span style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "baseline" }}>
                      <span style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: P.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.threadName}</span>
                      <span style={{ fontSize: FONT_SIZES.caption, color: P.faint, flexShrink: 0 }}>{relativeTime(r.createdAt)}</span>
                    </span>
                    <span style={{ display: "block", fontSize: FONT_SIZES.caption, color: P.faint, marginTop: 2, lineHeight: 1.5, overflow: "hidden" }}>
                      {r.matchedIn === "transcript" ? "Voice note: " : ""}{r.snippet}
                    </span>
                  </button>
                ))}
                {msgSearchState === "done" && msgResults.length === 0 && localMsgResults.length === 0 && (
                  <div style={{ padding: "10px 4px", fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)", lineHeight: 1.5 }}>No messages match "{threadQuery}". Try different words, or check the spelling.</div>
                )}
                {(encryptedExcluded > 0 || threads.some((t) => t.encrypted)) && (
                  <div style={{ padding: "8px 4px 2px", fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)", lineHeight: 1.5 }}>
                    Encrypted conversations are not searched on the server. Open one to search it on this device.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

            {/* Interiors wave, 2026-10-26: the conversation column gets a
          register of its own. The ground is the page tone, the header
          and the shared shelf form a surface band at the top, and the
          composer docks on the ground at the bottom, where the list
          beside it is one uniform surface panel.
          2026-12-07 (Wave 2, M4): the column is square cornered with
          no shadow, per the register edge, like the list beside it. */}
      {showThread && (
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", height: "100%", maxHeight: isMobile ? `calc(100dvh - 56px - 72px - env(safe-area-inset-bottom, 0px) - ${keyboardInset}px)` : "100%", background: P.bg, border: isMobile ? "none" : `1px solid ${P.line}`, borderRadius: 0, boxShadow: "none", overflow: "hidden" }}>
          {activeThread && activeThread.id === activeId ? (<>
            <div className="cb-inbox-thread-in" style={{ padding: `${SP.md}px ${SP.lg}px`, borderBottom: `1px solid ${P.line}`, background: P.surface, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                {isMobile && (
                  <button onClick={() => { if (!historyNav.requestBack("thread", String(activeId))) setActiveId(null); }} aria-label="Back to conversations" style={{ background: "none", border: `1px solid ${P.line}`, borderRadius: RADIUS.md, color: P.ink2, cursor: "pointer", width: 48, height: 48, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon name="arrowRight" size={16} style={{ transform: "rotate(180deg)" }} />
                  </button>
                )}
                <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: activeThread.kind === "group" ? RADIUS.md : "50%", ...avatarSkin(activeThread.name || activeThread.id), display: "flex", alignItems: "center", justifyContent: "center", fontSize: FONT_SIZES.label, fontWeight: 500, fontFamily: "var(--cb-font)", flexShrink: 0 }}>
                  {activeThread.kind === "group" ? <Icon name="network" size={16} /> : (activeThread.name || "?").split(" ").map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase()}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                    {activeThread.kind === "group" ? (
                      // The name + member count are the way in: tapping them
                      // opens the group info panel (roster, add/remove,
                      // rename, leave). DMs keep the plain text name.
                      <button onClick={openGroupInfo} aria-label={`Group info for ${activeThread.name}`} style={{ background: "none", border: "none", padding: 0, margin: 0, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0, fontFamily: "var(--cb-font)", color: P.ink, textAlign: "left" }}>
                        <span style={{ fontSize: FONT_SIZES.body, fontWeight: 500, color: P.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{activeThread.name}</span>
                        {activeThread.memberCount ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT_SIZES.caption, fontWeight: 500, color: P.faint, background: P.dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)", padding: "3px 8px", borderRadius: RADIUS.viewport, flexShrink: 0, fontFamily: "var(--cb-font)" }}>
                            <Icon name="network" size={11} /> {activeThread.memberCount}
                          </span>
                        ) : null}
                      </button>
                    ) : (
                      <div style={{ fontSize: FONT_SIZES.body, fontWeight: 500, color: P.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{activeThread.name}</div>
                    )}
                    {/* E2EE Phase 1.4 — the badge renders ONLY when the server
                        says this thread is encrypted. No badge on plaintext
                        threads, ever: a badge is a promise. On mobile the
                        badge is the lock alone (2026-10-16, layout audit
                        finding 15): the full badge would not shrink and
                        crushed the person name to nothing at phone widths.
                        The word stays available as the label. */}
                    {activeThread.encrypted && (
                      <span aria-label={isMobile ? "Encrypted" : undefined} title={isMobile ? "Encrypted" : undefined} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT_SIZES.caption, fontWeight: 500, color: statusGood(P), background: withAlpha(STATUS.good, 0.12), padding: "3px 8px", borderRadius: RADIUS.viewport, flexShrink: 0, fontFamily: "var(--cb-font)", letterSpacing: TRACKING.labelTight }}>
                        <Icon name="lock" size={11} />{isMobile ? null : " Encrypted"}
                      </span>
                    )}
                  </div>
                  {subtitle && <div style={{ fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)" }}>{subtitle}</div>}
                </div>
              </div>
                {/* Conversation options menu. It started as Commit 48's
                    block/report menu — DM-only, because blocking is (see
                    user_blocks' scope note in schema.sql: groups have no
                    membership-removal flow to pair blocking with yet),
                    and those two items still are. The menu itself now
                    renders for every thread kind because its first item,
                    Mark as unread, applies to groups exactly as it does
                    to DMs. Block and Report additionally wait until the
                    thread fetch has resolved who "the other person" is. */}
                <div style={{ position: "relative" }}>
                    <UIButton P={P} variant="ghost" onClick={() => setMenuOpen((v) => !v)} aria-label="Conversation options" aria-haspopup="true" aria-expanded={menuOpen} style={{ width: 48, height: 48, borderRadius: RADIUS.md, border: "none", background: menuOpen ? withAlpha(accent, 0.12) : "transparent", color: P.ink2, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon name="moreVertical" size={17} />
                    </UIButton>
                    {menuOpen && (<>
                      <div onClick={() => setMenuOpen(false)} aria-hidden="true" style={{ position: "fixed", inset: 0, zIndex: Z.dropdown }} />
                      <div className="cb-inbox-menu-in" style={{
                        position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: Z.dropdownMenu, minWidth: 200,
                        background: P.dark ? "#161822" : "#fff", border: `1px solid ${P.line}`, borderRadius: RADIUS.md,
                        boxShadow: "none", padding: 6, display: "flex", flexDirection: "column",
                      }}>
                        <UIButton P={P} variant="ghost" onClick={markThreadUnread} disabled={markUnreadBusy} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "9px 12px", borderRadius: RADIUS.md, border: "none", background: "transparent", color: P.ink, fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: markUnreadBusy ? "default" : "pointer", textAlign: "left" }}>
                          <Icon name="mail" size={15} style={{ color: P.ink2, flexShrink: 0 }} /> Mark as unread
                        </UIButton>
                        {/* Pin and Mute apply to every thread kind, like
                            Mark as unread above them: they are the
                            reader's own list state, stored on their
                            participant row, so they sit outside the DM
                            only block and report gate below. */}
                        <UIButton P={P} variant="ghost" onClick={toggleThreadPinned} disabled={!!prefBusy} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "9px 12px", borderRadius: RADIUS.md, border: "none", background: "transparent", color: P.ink, fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: prefBusy ? "default" : "pointer", textAlign: "left" }}>
                          <Icon name={activeThread.pinned ? "pinFilled" : "pin"} size={15} style={{ color: P.ink2, flexShrink: 0 }} /> {activeThread.pinned ? "Unpin" : "Pin"}
                        </UIButton>
                        <UIButton P={P} variant="ghost" onClick={toggleThreadMuted} disabled={!!prefBusy} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "9px 12px", borderRadius: RADIUS.md, border: "none", background: "transparent", color: P.ink, fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: prefBusy ? "default" : "pointer", textAlign: "left" }}>
                          <Icon name="volumeOff" size={15} style={{ color: P.ink2, flexShrink: 0 }} /> {activeThread.muted ? "Unmute" : "Mute"}
                        </UIButton>
                        <UIButton P={P} variant="ghost" onClick={() => toggleThreadArchived()} disabled={!!prefBusy} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "9px 12px", borderRadius: RADIUS.md, border: "none", background: "transparent", color: P.ink, fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: prefBusy ? "default" : "pointer", textAlign: "left" }}>
                          <Icon name="folder" size={15} style={{ color: P.ink2, flexShrink: 0 }} /> Archive
                        </UIButton>
                        <button onClick={() => { setMenuOpen(false); setPendingDeleteThreadId(activeId); }} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "9px 12px", borderRadius: RADIUS.md, border: "none", background: "transparent", color: statusBad(P), fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: "pointer", textAlign: "left" }}>
                          <Icon name="trash" size={15} style={{ flexShrink: 0 }} /> Delete conversation
                        </button>
                        {activeThread.kind === "dm" && activeThread.otherId && (<>
                        <UIButton P={P} variant="ghost" onClick={toggleBlock} disabled={blockBusy} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "9px 12px", borderRadius: RADIUS.md, border: "none", background: "transparent", color: P.ink, fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: blockBusy ? "default" : "pointer", textAlign: "left" }}>
                          <Icon name="block" size={15} style={{ minHeight: 44, color: P.ink2, flexShrink: 0 }} /> {activeBlock.byMe ? "Unblock" : "Block"} {activeThread.name}
                        </UIButton>
                        <button onClick={() => { setMenuOpen(false); setReportModal({ kind: "user" }); }} style={{ minHeight: 48, display: "flex", alignItems: "center", gap: 9, padding: "9px 12px", borderRadius: RADIUS.md, border: "none", background: "transparent", color: statusBad(P), fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, fontWeight: 500, cursor: "pointer", textAlign: "left" }}>
                          <Icon name="flag" size={15} style={{ flexShrink: 0 }} /> Report {activeThread.name}
                        </button>
                        </>)}
                      </div>
                    </>)}
                  </div>
            </div>
            {sharedTotal > 0 && (
              /* Interiors wave, 2026-10-26: the shelf is the second row
                 of the header band, on the same surface, and its counts
                 ride as record chips in the list chip's treatment
                 (raised ground, hairline border, small radius), so the
                 shared work reads one way in the list, on the shelf,
                 and in the thread itself. */
              <div className="cb-inbox-thread-in" style={{ padding: `${SP.sm}px ${SP.lg}px ${SP.sm}px`, borderBottom: `1px solid ${P.line}`, background: P.surface, fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)", display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", animationDelay: "50ms" }}>
                <Icon name="bookOpen" size={12} style={{ color: accent, flexShrink: 0 }} />
                <span>Shared in this conversation</span>
                {sharedCounts.paper > 0 && <span style={{ color: P.ink, fontWeight: 500, background: P.raised || P.surface, border: `1px solid ${P.line}`, borderRadius: RADIUS.sm, padding: "2px 8px" }}>{sharedCounts.paper} {sharedCounts.paper === 1 ? "paper" : "papers"}</span>}
                {sharedCounts.image > 0 && <span style={{ color: P.ink, fontWeight: 500, background: P.raised || P.surface, border: `1px solid ${P.line}`, borderRadius: RADIUS.sm, padding: "2px 8px" }}>{sharedCounts.image} {sharedCounts.image === 1 ? "image" : "images"}</span>}
              </div>
            )}
            {(activeBlock.byMe || activeBlock.byThem) && (
              <div className="cb-inbox-thread-in" style={{ padding: `${SP.md}px ${SP.xl}px`, background: withAlpha(STATUS.bad, 0.08), borderBottom: `1px solid ${P.line}`, fontSize: FONT_SIZES.caption, color: P.ink2, display: "flex", alignItems: "center", gap: 8, animationDelay: "70ms" }}>
                <Icon name="block" size={14} style={{ color: statusBad(P), flexShrink: 0 }} />
                {activeBlock.byMe && activeBlock.byThem
                  ? <>You and {activeThread.name} have blocked each other. Neither of you can send messages here. You can remove your block from the menu above, but theirs stays until they remove it.</>
                  : activeBlock.byThem && !activeBlock.byMe
                    ? <>{activeThread.name} blocked you. You cannot send messages here. Only they can remove that block.</>
                    : <>You blocked {activeThread.name}. Neither of you can send messages here until you unblock them from the menu above.</>}
              </div>
            )}
            {/* Commit 87 — messages sat at the TOP of the pane.
                A conversation with four messages rendered them in the top
                quarter of a 900px column with the rest empty below, which
                is how no messaging app anywhere behaves and is most of why
                this screen read as a mock-up. `justifyContent: flex-end`
                keeps a short thread resting on the composer, exactly as it
                does everywhere else, and has no effect once the thread is
                long enough to scroll. */}
            {/* Correct fix: the trust wiring lives in a compact strip
                inside the restored thread panel. It uses the panel's
                own palette ground and ink together, prints the safety
                number in mono when there is one, and gives upgrade and
                verification real actions without replacing the
                conversation layout. */}
            <div className="cb-inbox-thread-in" style={{ borderBottom: `1px solid ${P.line}`, padding: `${SP.md}px ${SP.xl}px`, background: P.surface, color: P.ink2, fontFamily: "var(--cb-font)", animationDelay: "80ms" }}>
              {/* 2026-12-07 (Wave 2, L6): on a phone the notice text
                  sat squeezed beside the upgrade link in a cramped
                  three line stack. On narrow widths the notice is its
                  own row and the link drops below it. */}
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start", flexDirection: isMobile ? "column" : "row" }}>
                <div style={{ display: "flex", gap: 10, alignItems: "flex-start", flex: 1, minWidth: 0 }}>
                <Icon name="lock" size={15} style={{ color: activeThread.encrypted ? statusGood(P) : P.faint, flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1, minWidth: 0, fontSize: FONT_SIZES.label, lineHeight: 1.55 }}>
                  {activeThread.kind === "group" ? (
                    <div>Group messages are not locked the way one to one encrypted messages are, so the server can read them.</div>
                  ) : !activeThread.encrypted ? (
                    <div>This conversation is not encrypted. The server can read these messages.</div>
                  ) : safetyLoadFailed ? (
                    <div>The key fingerprint could not be loaded on this device. Verification is unavailable until it loads.</div>
                  ) : !safety ? (
                    <div>Checking the key fingerprint for this conversation.</div>
                  ) : safety.changed ? (
                    <div role="alert" style={{ color: P.ink }}>The key for this conversation changed since you verified it. Compare the safety number with {activeThread.name || "them"} over a channel you already trust, then mark it verified. Only that clears this line.</div>
                  ) : safety.verified ? (
                    <div>You verified this key. If it ever changes, a warning will stand here in its place.</div>
                  ) : (
                    <div>This conversation is encrypted, but you have not verified the key yet. Verifying proves the messages reach {activeThread.name || "the person you mean"} and no one else.</div>
                  )}
                  {activeThread.kind === "dm" && activeThread.encrypted && safety && safety.number && (
                    <div style={{ fontFamily: "var(--cb-mono)", fontSize: 13, letterSpacing: "0.05em", color: P.ink, marginTop: 7, lineHeight: 1.8, wordBreak: "break-all" }}>{safety.number}</div>
                  )}
                  {activeThread.kind === "dm" && activeThread.encrypted && backupInfo && !backupInfo.at && (
                    <div style={{ marginTop: 4 }}>Recovery is not set up on this device. If you lose this device, your encrypted messages cannot be restored. You can set up a recovery phrase in Settings, under Privacy.</div>
                  )}
                </div>
                </div>
                {activeThread.kind === "dm" && !activeThread.encrypted && (
                  <TrustStripAction color={accentInk(P, accent)} onClick={doUpgradeConversation} disabled={upgradeBusy}>
                    {upgradeBusy ? "Upgrading…" : "Upgrade this conversation"}
                  </TrustStripAction>
                )}
                {activeThread.kind === "dm" && activeThread.encrypted && safety && safety.number && (
                  <TrustStripAction color={accentInk(P, accent)} onClick={() => setVerifyOpen(true)}>
                    {safety.verified ? "See the safety number" : "Verify the safety number"}
                  </TrustStripAction>
                )}
              </div>
            </div>
            <div ref={msgPaneRef} onScroll={handleMsgScroll} className="cb-inbox-thread-in" style={{ flex: 1, overflowY: "auto", padding: isMobile ? `${SP.lg}px ${SP.md}px` : `${SP.xl}px ${SP.xl}px`, display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: SP.md, minHeight: 0, background: P.bg, animationDelay: "90ms" }}>
              {(activeThread.messages || []).length === 0 && (
                <div style={{ textAlign: "center", color: P.faint, fontSize: FONT_SIZES.label, marginTop: 20, lineHeight: 1.6 }}>No messages yet. Write the first one below.</div>
              )}
              {activeThread.hasMore && (
                <button onClick={loadEarlier} disabled={loadingEarlier} style={{ alignSelf: "center", minHeight: 44, padding: "8px 18px", borderRadius: RADIUS.pill, border: `1px solid ${P.line}`, background: P.surface, color: P.ink2, fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: loadingEarlier ? "default" : "pointer", opacity: loadingEarlier ? 0.6 : 1 }}>
                  {loadingEarlier ? "Loading earlier messages…" : "Show earlier messages"}
                </button>
              )}
              {(activeThread.messages || []).map((m, i) => {
                const key = m.id || i;
                // E2EE Phase 1.3 — display model for cipher rows. Rows
                // addressed to another of this user's devices vanish
                // silently; failed decryptions render as an honest inline
                // error; raw ciphertext never reaches the DOM.
                if (m.e2ee && m.e2ee.skipped) return null;
                const isCipher = m.msgKind === "cipher";
                const e2eeOk = isCipher && m.e2ee && m.e2ee.ok;
                const displayText = isCipher ? (e2eeOk ? m.e2ee.text : null) : m.text;
                const e2eeError = isCipher && !e2eeOk
                  ? ((m.e2ee && m.e2ee.error) || "Couldn't decrypt this message.")
                  : null;
                const bubbleText = displayText || e2eeError;
                // Commit 56 — a date separator whenever the day changes, so
                // a conversation that spans weeks stops reading as one
                // undifferentiated column of bubbles with no sense of when
                // anything was said.
                const prev = i > 0 ? activeThread.messages[i - 1] : null;
                const dayOf = (ts) => (ts ? new Date(ts).toDateString() : "");
                const showDay = !!m.createdAt && dayOf(m.createdAt) !== dayOf(prev && prev.createdAt);
                const dayLabel = (() => {
                  if (!m.createdAt) return "";
                  const d = new Date(m.createdAt), now = new Date();
                  const days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 86400000);
                  if (days === 0) return "Today";
                  if (days === 1) return "Yesterday";
                  return d.toLocaleDateString(undefined, { month: "long", day: "numeric", ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
                })();
                const timeLabel = m.createdAt ? new Date(m.createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "";
                // E2EE Phase 1.4 — legacy divider. The first encrypted
                // message after plaintext history gets a marker: everything
                // above it was readable by the server, everything below it
                // wasn't. Skipped rows (other-device) don't count as
                // history either way.
                const showLegacyDivider = isCipher && i === legacyDividerIdx;
                // Consecutive messages from one person inside five
                // minutes read as one thought: the sender label opens
                // the group, the timestamp closes it, and the bubbles
                // between them sit closer together.
                // Depth wave, 2026-10-26: the stream's rhythm is now
                // two beats, stated in the wrapper's margin against
                // the pane's 14px gap. A continuation sits 4px under
                // its predecessor (marginTop -10), one block of one
                // thought; a group opening stands 20px clear of what
                // came before (marginTop 6), so the timestamp that
                // closes a group belongs to that group and the eye
                // crosses a real joint before the next one opens.
                const senderKey = m.senderId || m.who || "";
                const next = i + 1 < (activeThread.messages || []).length ? activeThread.messages[i + 1] : null;
                const sameSender = (a, b) => !!a && !!b && a.mine === b.mine && (a.senderId || a.who || "") === (b.senderId || b.who || "");
                const nearInTime = (a, b) => Math.abs(((a && a.createdAt) || 0) - ((b && b.createdAt) || 0)) < 5 * 60 * 1000;
                const groupedWithPrev = sameSender(prev, m) && nearInTime(prev, m) && !showDay;
                const groupedWithNext = sameSender(m, next) && nearInTime(m, next) && (!next || dayOf(next.createdAt) === dayOf(m.createdAt));
                const showUnreadDivider = i === firstUnreadIdx;
                return (
                <React.Fragment key={key}>
                {showUnreadDivider && (
                  <div role="separator" aria-label="New messages" style={{ display: "flex", alignItems: "center", gap: 10, margin: "8px 0 2px" }}>
                    <span style={{ flex: 1, height: 1, background: withAlpha(STATUS.bad, 0.45) }} />
                    <span style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: statusBad(P), fontFamily: "var(--cb-font)", letterSpacing: TRACKING.tight }}>New messages</span>
                    <span style={{ flex: 1, height: 1, background: withAlpha(STATUS.bad, 0.45) }} />
                  </div>
                )}
                {showLegacyDivider && (
                  <div style={{ alignSelf: "center", margin: "12px 0 4px", padding: "6px 16px", fontSize: FONT_SIZES.caption, fontWeight: 500, color: P.faint, fontFamily: "var(--cb-font)", letterSpacing: TRACKING.tight, border: `1px solid ${P.line}`, borderRadius: RADIUS.viewport, background: P.dark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)", display: "flex", alignItems: "center", gap: 6 }}>
                    <Icon name="lock" size={11} style={{ flexShrink: 0 }} />
                    Messages sent before this conversation was locked. The server could read those older ones.
                  </div>
                )}
                {showDay && (
                  <div style={{ alignSelf: "center", margin: "10px 0 2px", padding: "4px 12px", background: P.raised || P.surface, border: `1px solid ${P.line}`, borderRadius: RADIUS.pill, fontSize: FONT_SIZES.caption, fontWeight: 500, color: P.faint, fontFamily: "var(--cb-font)", letterSpacing: TRACKING.tight }}>{dayLabel}</div>
                )}
                <div className="cb-msg-bubble cb-inbox-bubble" id={m.id ? "cb-msg-" + m.id : undefined} style={{ maxWidth: 460, alignSelf: m.mine ? "flex-end" : "flex-start", marginTop: groupedWithPrev ? -10 : 6, borderRadius: RADIUS.lg, ...(highlightMessageId && m.id === highlightMessageId ? { outline: `2px solid ${accent}`, outlineOffset: 3, background: withAlpha(accent, 0.07) } : {}) }}
                  onMouseEnter={() => setHoverMsgId(key)} onMouseLeave={() => setHoverMsgId((h) => (h === key ? null : h))}
                  onTouchStart={() => { if (longPressRef.current) clearTimeout(longPressRef.current); longPressRef.current = setTimeout(() => setActionMsgId(m.id || key), 450); }}
                  onTouchEnd={() => { if (longPressRef.current) clearTimeout(longPressRef.current); }}
                  onTouchMove={() => { if (longPressRef.current) clearTimeout(longPressRef.current); }}
                  onContextMenu={isTouch ? (e) => { e.preventDefault(); setActionMsgId(m.id || key); } : undefined}
                >
                  {/* Group threads show who said what — DMs don't need it, you
                      already know who you're talking to. One label per
                      group of messages, with the person's own color. */}
                  {activeThread?.kind === "group" && !m.mine && m.who && !groupedWithPrev && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4, paddingLeft: 2 }}>
                      <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: "50%", ...avatarSkin(senderKey), display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 500, fontFamily: "var(--cb-font)" }}>{(m.who || "?").split(" ").map((w) => w[0]).filter(Boolean).slice(0, 2).join("").toUpperCase()}</span>
                      <span style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: senderColor(senderKey, accent, P), fontFamily: "var(--cb-font)", letterSpacing: TRACKING.tight }}>{m.who}</span>
                    </div>
                  )}
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 5, flexDirection: m.mine ? "row-reverse" : "row" }}>
                    <div style={{ minWidth: 0 }}>
                      {bubbleText && (
                        /* Depth wave, 2026-10-26: the bubble's corners
                           now follow its place in the group. The
                           pinched closing corner (sm) belongs only to
                           the bubble that closes a group, on the
                           side the group points from; a bubble the
                           group continues through takes the straighter
                           md corner on the shared side, and a bubble
                           a group continues into does the same at its
                           top. Before, every bubble wore the pinch,
                           so a run of one person's messages read as
                           separate pills instead of one thought with
                           a tail. Both sides also take the extra
                           small shadow, the same lift the room's
                           records and its composer dock carry, so a
                           bubble reads as an object in this room and
                           not a flat tint on the page ground. */
                        <div style={{
                          padding: "11px 15px", fontSize: FONT_SIZES.body, lineHeight: 1.55,
                          borderRadius: m.mine
                            ? `${RADIUS.xl}px ${groupedWithPrev ? RADIUS.md : RADIUS.xl}px ${groupedWithNext ? RADIUS.md : RADIUS.sm}px ${RADIUS.xl}px`
                            : `${groupedWithPrev ? RADIUS.md : RADIUS.xl}px ${RADIUS.xl}px ${RADIUS.xl}px ${groupedWithNext ? RADIUS.md : RADIUS.sm}px`,
                          color: m.mine ? at : P.ink,
                          background: m.mine ? accent : (P.raised || P.surface),
                          border: m.mine ? "none" : `1px solid ${P.line}`,
                          boxShadow: SHADOW.xs(P),
                          ...(e2eeError ? { color: P.ink2 } : {}),
                        }}>{e2eeError ? (<span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Icon name="lock" size={13} style={{ flexShrink: 0 }} />{bubbleText}</span>) : renderLinkedText(bubbleText)}</div>
                      )}
                      {/* Image: shown at real size in the thread (a figure
                          you have to click to evaluate is a figure you
                          won't evaluate), click to open full-screen. */}
                      {m.attachmentKind === "image" && m.attachmentData && (
                        <img
                          src={m.attachmentData}
                          alt={m.attachmentTitle || "Attached image"}
                          onClick={() => setLightbox(m.attachmentData)}
                          role="button" tabIndex={0} aria-label={(m.attachmentTitle || "Attached image") + ". Activate to view full size."}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setLightbox(m.attachmentData); } }}
                          style={{
                            marginTop: m.text ? 8 : 0, display: "block", maxWidth: "100%", maxHeight: 340,
                            borderRadius: RADIUS.lg, cursor: "zoom-in", border: `1px solid ${P.line}`, objectFit: "cover",
                          }}
                        />
                      )}
                      {m.attachmentKind === "image" && !m.attachmentData && m.attachmentHasData && (
                        <button onClick={() => loadAttachment(m)} style={{ marginTop: m.text ? 8 : 0, minHeight: 44, padding: "9px 16px", borderRadius: RADIUS.lg, border: `1px solid ${P.line}`, background: P.raised || P.surface, color: accent, fontSize: FONT_SIZES.label, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer" }}>
                          Show image{m.attachmentTitle ? ": " + m.attachmentTitle : ""}
                        </button>
                      )}
                      {/* Voice note: the player and, underneath it, the
                          transcript captured when it was recorded. The transcript
                          is the point — it makes the note skimmable, and
                          readable at all by someone who can't play audio. */}
                      {m.attachmentKind === "audio" && m.attachmentData && (
                        <div style={{
                          marginTop: m.text ? 8 : 0, padding: "12px 12px", borderRadius: RADIUS.lg, minWidth: 220,
                          background: m.mine ? withAlpha(at, 0.14) : (P.dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)"),
                          border: `1px solid ${m.mine ? withAlpha(at, 0.25) : P.line}`,
                        }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <Icon name="mic" size={14} style={{ color: m.mine ? at : accent, flexShrink: 0 }} />
                            <audio controls src={m.attachmentData} style={{ height: 32, maxWidth: 210 }} />
                          </div>
                          {m.attachmentMeta && m.attachmentMeta.transcript && (
                            <div style={{ marginTop: 8, fontSize: FONT_SIZES.caption, lineHeight: 1.55, color: m.mine ? at : P.ink2 }}>
                              “{m.attachmentMeta.transcript}”
                            </div>
                          )}
                        </div>
                      )}
                      {m.attachmentKind === "audio" && !m.attachmentData && m.attachmentHasData && (
                        <button onClick={() => loadAttachment(m)} style={{ marginTop: m.text ? 8 : 0, minHeight: 44, padding: "9px 16px", borderRadius: RADIUS.lg, border: `1px solid ${P.line}`, background: P.raised || P.surface, color: accent, fontSize: FONT_SIZES.label, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer" }}>
                          Load voice note
                        </button>
                      )}
                      {/* A shared paper. Distinct from a plain link: it keeps
                          the citation metadata, so a source sent in a DM
                          still reads like a source. */}
                      {m.attachmentKind === "paper" && m.attachmentTitle && (
                        /* Interiors wave, 2026-10-26: a shared paper is a
                           record, in the same treatment the list chip and
                           the shelf promise: raised ground, hairline
                           border, the book glyph. The accent wash it wore
                           before read as a tinted bubble, not a source. */
                        <a
                          href={safeHref(m.attachmentUrl || "#")} target="_blank" rel="noopener noreferrer"
                          style={{
                            marginTop: m.text ? 8 : 0, padding: "12px 16px", borderRadius: RADIUS.lg, display: "block",
                            background: P.raised || P.surface, border: `1px solid ${P.line}`, textDecoration: "none",
                            boxShadow: SHADOW.xs(P),
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 5 }}>
                            <Icon name="bookOpen" size={13} style={{ color: P.ink2, flexShrink: 0 }} />
                            <span style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: P.ink2, fontFamily: "var(--cb-font)", letterSpacing: TRACKING.tight }}>Paper</span>
                          </div>
                          <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, lineHeight: 1.4 }}>{m.attachmentTitle}</div>
                          {m.attachmentMeta && (m.attachmentMeta.journal || m.attachmentMeta.year) && (
                            <div style={{ fontSize: FONT_SIZES.caption, color: P.faint, marginTop: 4 }}>
                              {[m.attachmentMeta.journal, m.attachmentMeta.year].filter(Boolean).join(" · ")}
                            </div>
                          )}
                        </a>
                      )}
                      {m.attachmentKind !== "image" && m.attachmentKind !== "audio" && m.attachmentKind !== "paper" && m.attachmentTitle && (
                        <div style={{
                          marginTop: 8, padding: "12px 16px", borderRadius: RADIUS.md, display: "flex", alignItems: "center", gap: 10,
                          background: P.raised || P.surface, border: `1px solid ${P.line}`,
                        }}>
                          <Icon name="external" size={15} style={{ color: accent, flexShrink: 0 }} />
                          <span style={{ fontSize: FONT_SIZES.label, color: P.ink, fontWeight: 500 }}>Attached: {m.attachmentTitle}</span>
                        </div>
                      )}
                    </div>
                    {/* Commit 48: per-message report — someone else's message
                        only (m.id is always set for a real row; the || i
                        fallback key above never has one), faded in on hover
                        rather than a permanent extra icon on every bubble.
                        The glyph stays small and quiet, but the button
                        itself is a full 40px target: a 21px flag is a
                        control a thumb cannot reliably hit. */}
                    {m.mine && m.id && !m.pending && (
                      <button
                        onClick={() => deleteOwnMessage(m.id)}
                        aria-label="Delete this message" title="Delete this message"
                        style={{
                          opacity: hoverMsgId === key || actionMsgId === (m.id || key) ? 1 : 0, transition: "opacity 150ms ease",
                          background: "none", border: "none", color: P.faint, cursor: "pointer",
                          width: 40, height: 40, padding: 0, flexShrink: 0,
                          display: "inline-flex", alignItems: "center", justifyContent: "center",
                        }}
                      >
                        <Icon name="trash" size={13} />
                      </button>
                    )}
                    {!m.mine && m.id && (
                      <button
                        onClick={() => setReportModal({ kind: "message", messageId: m.id })}
                        aria-label="Report this message" title="Report this message"
                        className="cb-msg-report"
                        style={{
                          opacity: hoverMsgId === key || actionMsgId === (m.id || key) ? 1 : 0, transition: "opacity 150ms ease",
                          background: "none", border: "none", color: P.faint, cursor: "pointer",
                          width: 40, height: 40, padding: 0, flexShrink: 0,
                          display: "inline-flex", alignItems: "center", justifyContent: "center",
                        }}
                      >
                        <Icon name="flag" size={14} />
                      </button>
                    )}
                  </div>
                  {actionMsgId === (m.id || key) && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, justifyContent: m.mine ? "flex-end" : "flex-start", flexWrap: "wrap" }}>
                      {!m.mine && m.id && (
                        <button onClick={() => { setActionMsgId(null); setReportModal({ kind: "message", messageId: m.id }); }} style={{ minHeight: 44, padding: "7px 14px", borderRadius: RADIUS.pill, border: `1px solid ${P.line}`, background: P.surface, color: statusBad(P), fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer" }}>Report this message</button>
                      )}
                      {m.mine && m.id && !m.pending && (
                        <button onClick={() => { setActionMsgId(null); deleteOwnMessage(m.id); }} style={{ minHeight: 44, padding: "7px 14px", borderRadius: RADIUS.pill, border: `1px solid ${P.line}`, background: P.surface, color: statusBad(P), fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer" }}>Delete this message</button>
                      )}
                      <button onClick={() => setActionMsgId(null)} style={{ minHeight: 44, padding: "7px 14px", borderRadius: RADIUS.pill, border: `1px solid ${P.line}`, background: P.surface, color: P.ink2, fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer" }}>Close</button>
                    </div>
                  )}
                  {(!groupedWithNext || (m.mine && lastMineMessage?.id === m.id)) && (
                  <div style={{
                    display: "flex", alignItems: "center", gap: 6, marginTop: 4,
                    justifyContent: m.mine ? "flex-end" : "flex-start",
                    fontSize: FONT_SIZES.caption, color: P.faint,
                  }}>
                    {/* A message with no time on it is a message you can't
                        place in a conversation. Inside a group of
                        messages from one person, only the last one
                        carries it: the rest are the same moment. */}
                    {timeLabel && <span style={{ fontFamily: "var(--cb-font)" }}>{timeLabel}</span>}
                    {m.mine && m.id && !m.pending && lastMineMessage?.id === m.id && activeThread?.kind === "dm" && (
                      <span>· {seenLastMine ? "Seen" : "Delivered"}</span>
                    )}
                    {m.mine && m.id && !m.pending && lastMineMessage?.id === m.id && activeThread?.kind === "group" && (
                      <span title={groupSeenNames.length > 0 ? `Seen by ${groupSeenNames.join(", ")}` : "No one has seen this yet"}>
                        · {groupSeenCount > 0 ? `Seen by ${groupSeenCount}` : "Sent"}
                      </span>
                    )}
                  </div>
                  )}
                  {/* The send state lives on the row itself: a message
                      being sent says so, a failed one stays put with
                      its Retry instead of vanishing into a toast, and
                      a partial encrypted send admits exactly how far
                      it got. */}
                  {m.mine && m.pending === "sending" && (
                    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4, fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)" }}>Sending…</div>
                  )}
                  {m.mine && m.pending === "failed" && (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                      <span style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: statusBad(P), fontFamily: "var(--cb-font)" }}>Failed to send</span>
                      <button onClick={() => retrySend(m.id)} style={{ minHeight: 44, padding: "6px 14px", borderRadius: RADIUS.pill, border: `1px solid ${P.line}`, background: P.surface, color: accent, fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer" }}>Retry</button>
                      <button onClick={() => discardSend(m.id)} style={{ minHeight: 44, padding: "6px 14px", borderRadius: RADIUS.pill, border: `1px solid ${P.line}`, background: P.surface, color: P.faint, fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer" }}>Discard</button>
                    </div>
                  )}
                  {m.mine && m.pending === "partial" && (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
                      <span style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: statusBad(P), fontFamily: "var(--cb-font)" }}>Sent to {m.partialSent} of {m.partialTotal} devices</span>
                      <button onClick={() => discardSend(m.id)} style={{ minHeight: 44, padding: "6px 14px", borderRadius: RADIUS.pill, border: `1px solid ${P.line}`, background: P.surface, color: P.faint, fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer" }}>Discard</button>
                    </div>
                  )}
                </div>
                </React.Fragment>
                );
              })}
            </div>
            {showNewMessages && (
              <div className="cb-inbox-pop-in" style={{ display: "flex", justifyContent: "center", padding: "9px 0", background: P.surface, borderTop: `1px solid ${P.line}` }}>
                <button onClick={jumpToLatest} className="cb-press" style={{ minHeight: 48, padding: "7px 18px", borderRadius: RADIUS.pill, border: "none", background: accent, color: at, fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer", boxShadow: SHADOW.sm(P) }}>
                  New messages ↓
                </button>
              </div>
            )}
            {/* Interiors wave, 2026-10-26: the composer zone sits on the
                reading ground and the controls dock in a raised tray
                lifted on the small shadow, a designed place at the foot
                of the column instead of a leftover row on the surface. */}
            <div className="cb-inbox-thread-in" style={{ padding: `${SP.md}px ${SP.lg}px ${SP.md}px`, borderTop: showNewMessages ? "none" : `1px solid ${P.line}`, background: P.bg, animationDelay: "150ms" }}>
              {/* The durable outbox could not be written (storage full
                  or unavailable): failed sends are NOT saved for retry
                  in this browser right now, and pretending otherwise
                  would cost the reader a message the first time a send
                  fails and the tab closes. Plain words, at the
                  composer, for as long as the failure lasts. */}
              {outboxSaveFailed && (
                <div role="alert" style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, padding: "9px 12px", borderRadius: RADIUS.md, border: `1px solid ${withAlpha(STATUS.bad, 0.35)}`, background: withAlpha(STATUS.bad, 0.07), fontSize: FONT_SIZES.caption, color: P.ink2, fontFamily: "var(--cb-font)", lineHeight: 1.45 }}>
                  <Icon name="warning" size={14} style={{ color: statusBad(P), flexShrink: 0 }} />
                  <span>This browser could not save messages for retry. If a send fails and you close this tab, that message will be lost.</span>
                </div>
              )}
              {(activeBlock.byMe || activeBlock.byThem) ? (
                <div style={{ textAlign: "center", fontSize: FONT_SIZES.caption, color: P.faint, padding: "8px 0" }}>
                  {activeBlock.byMe && activeBlock.byThem
                    ? <>You and {activeThread.name} have blocked each other, so messages cannot go through here.</>
                    : activeBlock.byThem && !activeBlock.byMe
                      ? <>{activeThread.name} blocked you, so you cannot send messages here.</>
                      : <>You blocked {activeThread.name}. Unblock them from the menu above to send a message.</>}
                </div>
              ) : (<>
                <div className="cb-inbox-composer" style={{ display: "flex", gap: 8, alignItems: "flex-end", background: P.raised || P.surface, border: `1px solid ${P.line}`, borderRadius: RADIUS.xl, boxShadow: SHADOW.sm(P), padding: 8 }}>
                  <input ref={imageInputRef} type="file" accept="image/*" onChange={handleImagePick} style={{ display: "none" }} aria-hidden="true" />
                  <UIButton P={P} variant="ghost"
                    onClick={() => imageInputRef.current?.click()}
                    disabled={attachBusy}
                    aria-label="Attach an image" title="Attach an image"
                    style={{ width: 48, height: 48, borderRadius: RADIUS.lg, flexShrink: 0, background: "transparent", border: "none", color: P.ink2, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                  ><Icon name={attachBusy ? "refresh" : "image"} size={16} className={attachBusy ? "cb-spin" : undefined} /></UIButton>
                  <textarea
                    ref={composerRef}
                    value={draft}
                    maxLength={MESSAGE_TEXT_LIMIT}
                    onChange={(e) => updateDraft(e.target.value)}
                    placeholder={`Message ${activeThread.name}…`}
                    aria-label="Reply"
                    rows={1}
                    style={{ flex: 1, padding: "11px 14px", borderRadius: RADIUS.lg, border: `1px solid ${P.line}`, background: P.surface, color: P.ink, fontFamily: "var(--cb-font)", fontSize: 16, lineHeight: 1.45, resize: "none", maxHeight: 140, overflowY: "auto", outline: "none" }}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !isTouch) { e.preventDefault(); sendMessage(); } }}
                  />
                  <button onClick={() => sendMessage()} disabled={!draft.trim()} aria-label="Send" className="cb-magnetic" style={{ width: 48, height: 48, borderRadius: RADIUS.lg, background: accent, color: at, border: "none", cursor: draft.trim() ? "pointer" : "default", opacity: draft.trim() ? 1 : 0.5, transition: "opacity 180ms var(--cb-ease)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon name="send" size={16} />
                  </button>
                </div>
                {!isMobile && !isTouch && (
                  <div style={{ fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)", marginTop: 8, paddingLeft: 22 }}>Press Enter to send. Press Shift and Enter together for a new line. Your unfinished message is saved here if you switch conversations.</div>
                )}
                {(isMobile || isTouch) && (
                  <div style={{ fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)", marginTop: 8, paddingLeft: 22 }}>Return starts a new line. Tap Send to send.</div>
                )}
                {draft.length >= MESSAGE_TEXT_LIMIT - 400 && (
                  <div role="status" style={{ fontSize: FONT_SIZES.caption, color: draft.length >= MESSAGE_TEXT_LIMIT ? statusBad(P) : P.faint, fontFamily: "var(--cb-font)", marginTop: 8, paddingLeft: 22, textAlign: "right" }}>
                    {draft.length} of {MESSAGE_TEXT_LIMIT}{draft.length >= MESSAGE_TEXT_LIMIT ? ". Message limit reached. Send this part, then write the rest in a second message." : ""}
                  </div>
                )}
              </>)}
            </div>
          </>) : threadError ? (
            /* A failed first open gets its own pane: naming the
               problem and offering the retry beats the placeholder
               below, which cannot tell "nothing picked yet" from
               "the conversation would not load". */
            <div role="alert" className="cb-inbox-pop-in" style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 32, gap: 10 }}>
              <div style={{
                width: 46, height: 46, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
                background: withAlpha(STATUS.bad, 0.1), color: statusBad(P), marginBottom: 2,
              }}><Icon name="warning" size={20} /></div>
              <div style={{ fontSize: FONT_SIZES.subhead, fontWeight: 500, color: P.ink, fontFamily: "var(--cb-font)", letterSpacing: TYPE.heading.letterSpacing }}>This conversation did not load</div>
              <div style={{ fontSize: FONT_SIZES.label, color: P.faint, lineHeight: 1.65, maxWidth: 380 }}>
                {threadError}
              </div>
              <button onClick={() => { setThreadError(null); setLoadingThread(true); setThreadRetryNonce((n) => n + 1); }} className="cb-press" style={{ minHeight: 44,
                marginTop: 8, padding: "9px 24px", borderRadius: RADIUS.pill, cursor: "pointer",
                background: accent, color: at, border: "none",
                fontSize: FONT_SIZES.caption, fontFamily: "var(--cb-font)", fontWeight: 500,
              }}>Retry</button>
            </div>
          ) : (
            /* Commit 100 — this pane is the largest single area on the
               Inbox and it held one grey sentence, centred, with nothing
               else. "Nothing here yet." in the middle of a 900px column is
               indistinguishable from a page that failed to load. */
            <div className="cb-inbox-pop-in" style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: 32, gap: 10 }}>
              {loadingThread ? (
                <div style={{ color: P.faint, fontSize: FONT_SIZES.label, fontFamily: "var(--cb-font)" }}>Opening thread…</div>
              ) : threads.length === 0 ? (
                <>
                  <div style={{
                    width: 46, height: 46, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
                    background: withAlpha(accent, 0.1), color: accent, marginBottom: 2,
                  }}><Icon name="mail" size={20} /></div>
                  <div style={{ fontSize: FONT_SIZES.subhead, fontWeight: 500, color: P.ink, fontFamily: "var(--cb-font)", letterSpacing: TYPE.heading.letterSpacing }}>Your conversations live here</div>
                  <div style={{ fontSize: FONT_SIZES.label, color: P.faint, lineHeight: 1.65, maxWidth: 380 }}>
                    This is where your messages and shared papers will appear. Find someone first, then start a conversation with them.
                  </div>
                  <button onClick={onCompose} className="cb-press" style={{ minHeight: 44,
                    marginTop: 8, padding: "9px 24px", borderRadius: RADIUS.pill, cursor: "pointer",
                    background: accent, color: at, border: "none",
                    fontSize: FONT_SIZES.caption, fontFamily: "var(--cb-font)", fontWeight: 500,
                  }}>Find someone to message</button>
                </>
              ) : (
                <div style={{ color: P.faint, fontSize: FONT_SIZES.body, lineHeight: 1.6 }}>Pick a conversation from the list to read it and reply.</div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
    {/* Full-screen image view. A figure shared in a conversation has to be
        inspectable at full size — a 340px-tall thumbnail is a notification
        that an image exists, not the image. */}
    {lightbox && (
      <Dialog label="Attached image" onClose={() => setLightbox(null)} zIndex={260}
        scrimStyle={{ background: "rgba(0,0,0,0.9)", padding: 28 }}
        panelStyle={{ background: "transparent", border: "none", boxShadow: "none", borderRadius: 0, overflow: "visible", alignItems: "center", justifyContent: "center", cursor: "zoom-out", maxHeight: "92dvh", width: "auto" }}
      >
        <img src={lightbox} alt="Attached" role="button" tabIndex={0} aria-label="Attached image. Activate to close." className="cb-inbox-pop-in"
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setLightbox(null); } }}
          style={{ maxWidth: "100%", maxHeight: "100%", borderRadius: RADIUS.lg, objectFit: "contain" }} onClick={() => setLightbox(null)} />
      </Dialog>
    )}
    {verifyOpen && activeThread && safety && safety.number && (
      <Dialog label="Safety number" onClose={() => setVerifyOpen(false)} zIndex={260}
        panelStyle={{ background: P.surface, border: `1px solid ${P.line2}`, borderRadius: RADIUS.md, padding: "26px", outline: "none", fontFamily: "var(--cb-font)", boxShadow: SHADOW.xl(P) }}>
        <div style={{ padding: "6px 2px", maxWidth: 460 }}>
          <div style={{ fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.section, fontWeight: 500, color: P.ink }}>{activeThread.name || "Safety number"}</div>
          <div style={{ fontFamily: "var(--cb-mono)", fontSize: 15, letterSpacing: "0.05em", color: P.ink, marginTop: 12, lineHeight: 2, wordBreak: "break-all" }}>{safety.number}</div>
          <p style={{ fontSize: FONT_SIZES.label, color: P.ink2, lineHeight: 1.6, marginTop: 12 }}>
            This number fingerprints the device keys of both of you, yours and theirs together. Read it with {activeThread.name || "them"} over a channel you already trust, like a voice call. If every group matches the number on their device, mark it verified.
          </p>
          {safety.changed && (
            <p role="alert" style={{ fontSize: FONT_SIZES.label, color: P.ink, lineHeight: 1.6, marginTop: 8 }}>
              This number changed since you last verified it. A new device is the usual reason. Treat it as unverified until the comparison above is done.
            </p>
          )}
          <div style={{ display: "flex", gap: 18, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
            {!safety.verified && <TrustStripAction color={accentInk(P, accent)} onClick={doMarkVerified}>Mark as verified</TrustStripAction>}
            {safety.verified && <span style={{ fontSize: FONT_SIZES.label, color: P.ink2 }}>Verified on this device.</span>}
            <TrustStripAction color={accentInk(P, accent)} onClick={() => setVerifyOpen(false)}>Close</TrustStripAction>
          </div>
        </div>
      </Dialog>
    )}
    {recoveryDue && (
      <Dialog label="Your recovery phrase" onClose={() => setRecoveryDue(null)} zIndex={270}
        panelStyle={{ background: P.surface, border: `1px solid ${P.line2}`, borderRadius: RADIUS.md, padding: "26px", outline: "none", fontFamily: "var(--cb-font)", boxShadow: SHADOW.xl(P) }}>
        <div style={{ padding: "6px 2px", maxWidth: 460 }}>
          <div style={{ fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.section, fontWeight: 500, color: P.ink }}>Your recovery phrase</div>
          <p style={{ fontSize: FONT_SIZES.label, color: P.ink2, lineHeight: 1.6, marginTop: 10 }}>
            Upgrading created a recovery phrase for your encrypted messages on this device. If you lose this device, the phrase is the only way back into them. Write it down and keep it somewhere safe. Anyone who has it can restore your encrypted messages, so treat it like a key.
          </p>
          <div style={{ fontFamily: "var(--cb-mono)", fontSize: 15, letterSpacing: "0.04em", color: P.ink, marginTop: 12, lineHeight: 2, wordBreak: "break-word", borderTop: `1px solid ${P.line}`, borderBottom: `1px solid ${P.line}`, padding: "10px 0" }}>{recoveryDue}</div>
          <div style={{ display: "flex", gap: 18, alignItems: "center", marginTop: 10 }}>
            <TrustStripAction color={accentInk(P, accent)} onClick={doConfirmRecovery}>I wrote it down</TrustStripAction>
          </div>
        </div>
      </Dialog>
    )}
    {reportModal && activeThread && (
      <ReportConductModal
        P={P} accent={accent} at={at}
        kind={reportModal.kind}
        targetLabel={activeThread.name}
        threadId={activeId}
        reportedUserId={activeThread.otherId}
        messageId={reportModal.messageId}
        onClose={() => setReportModal(null)}
      />
    )}
    {/* Delete a conversation for this reader, behind a confirm. */}
    {pendingDeleteThreadId && (
      <ModalChrome
        P={P} onClose={() => setPendingDeleteThreadId(null)}
        label="Delete conversation" eyebrow="Inbox"
        title="Delete this conversation?"
        sub="It leaves your list. Other people keep their copies."
      >
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap", marginTop: 6 }}>
          <button onClick={() => setPendingDeleteThreadId(null)} style={{ minHeight: 44, padding: "8px 16px", fontSize: FONT_SIZES.label, fontWeight: 500, background: "transparent", color: P.ink2, border: `1px solid ${P.line}`, borderRadius: RADIUS.viewport, cursor: "pointer", fontFamily: "var(--cb-font)" }}>
            Keep it
          </button>
          <button onClick={deleteThreadForMe} style={{ minHeight: 44, padding: "8px 16px", fontSize: FONT_SIZES.label, fontWeight: 500, background: withAlpha(STATUS.bad, 0.16), color: statusBad(P), border: `1px solid ${withAlpha(STATUS.bad, 0.4)}`, borderRadius: RADIUS.viewport, cursor: "pointer", fontFamily: "var(--cb-font)" }}>
            Delete
          </button>
        </div>
      </ModalChrome>
    )}
    {/* Group creation — name the group, search for people, add 2+. Groups
        are plaintext (no multiparty E2EE yet); the modal says so plainly. */}
    {groupModalOpen && (
      <ModalChrome
        label="New group" eyebrow="Inbox"
        title="New group"
        onClose={() => { setGroupModalOpen(false); setGroupName(""); setGroupQuery(""); setGroupResults([]); setGroupMembers([]); }}
        accent={accent} P={P} drawer={isMobile} width={520}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.faint, fontFamily: "var(--cb-font)", letterSpacing: "normal", marginBottom: 6 }}>Group name</div>
            <input
              value={groupName}
              onChange={(e) => setGroupName(e.target.value.slice(0, 80))}
              placeholder="e.g. Lab journal club"
              aria-label="Group name"
              autoFocus={!isMobile}
              style={{
                width: "100%", padding: "12px 12px", borderRadius: RADIUS.md, fontSize: 16,
                background: P.surface,
                border: `1px solid ${P.line}`, color: P.ink, outline: "none", fontFamily: "var(--cb-font)",
              }}
            />
          </div>
          <div>
            <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.faint, fontFamily: "var(--cb-font)", letterSpacing: "normal", marginBottom: 6 }}>Add people ({groupMembers.length} added). Pick at least two.</div>
            {groupMembers.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                {groupMembers.map((m) => (
                  <span key={m.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 6px 6px 12px", borderRadius: RADIUS.viewport, background: withAlpha(accent, 0.12), border: `1px solid ${withAlpha(accent, 0.3)}`, fontSize: FONT_SIZES.caption, fontWeight: 500, color: P.ink, fontFamily: "var(--cb-font)" }}>
                    {m.name || m.username}
                    {/* The visual circle stays 24px so the chip keeps its
                        size; the hit area is a full 44px via an invisible
                        overflow span (the .cb-cite pattern), never a
                        24px target. */}
                    <button onClick={() => setGroupMembers((prev) => prev.filter((x) => x.id !== m.id))} aria-label={`Remove ${m.name || m.username}`} style={{ position: "relative", width: 24, height: 24, minWidth: 24, minHeight: 24, borderRadius: "50%", border: "none", background: "rgba(0,0,0,0.15)", color: P.ink, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", padding: 0 }}>
                      <span aria-hidden="true" style={{ position: "absolute", inset: -10, borderRadius: "50%" }} />
                      <Icon name="close" size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <input
              value={groupQuery}
              onChange={(e) => setGroupQuery(e.target.value)}
              placeholder="Search a name or @username"
              aria-label="Search people to add"
              style={{
                width: "100%", padding: "12px 12px", borderRadius: RADIUS.md, fontSize: 16,
                background: P.surface,
                border: `1px solid ${P.line}`, color: P.ink, outline: "none", fontFamily: "var(--cb-font)",
              }}
            />
            {groupSearching && <div style={{ padding: "12px 4px", fontSize: FONT_SIZES.caption, color: P.faint }}>Searching…</div>}
            {!groupSearching && groupSearchFailed && groupQuery.trim().length >= 2 && (
              <div style={{ padding: "12px 4px", fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.5 }}>
                Search did not load. Check your connection, then try again.
                <button type="button" onClick={() => setGroupSearchRetry((n) => n + 1)} style={{ display: "block", marginTop: 8, minHeight: 40, padding: "0 16px", borderRadius: RADIUS.md, border: `1px solid ${P.line}`, background: "transparent", color: P.ink, cursor: "pointer", fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label }}>Try again</button>
              </div>
            )}
            {!groupSearching && !groupSearchFailed && groupQuery.trim().length >= 2 && groupResults.length === 0 && (
              <div style={{ padding: "12px 4px", fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.5 }}>Nobody matches that. Try their full name or their @username.</div>
            )}
            {groupResults.length > 0 && (
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4, maxHeight: 220, overflowY: "auto" }}>
                {groupResults.map((r) => (
                  <button key={r.id} onClick={() => { setGroupMembers((prev) => [...prev, r]); setGroupQuery(""); }} className="cb-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: RADIUS.md, border: "none", background: "transparent", cursor: "pointer", textAlign: "left", fontFamily: "var(--cb-font)", minHeight: 48 }}>
                    <span style={{ width: 32, height: 32, borderRadius: "50%", background: withAlpha(accent, 0.14), color: accent, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: FONT_SIZES.caption, fontWeight: 500, flexShrink: 0 }}>
                      {(r.name || r.username || "?").charAt(0).toUpperCase()}
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name || r.username}</span>
                      {r.username && <span style={{ display: "block", fontSize: FONT_SIZES.caption, color: P.faint }}>@{r.username}</span>}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div style={{ fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.5 }}>
            Group messages are not locked the way one to one encrypted messages are, so the server can read them. Groups have no admins. Any member can rename the group or remove people.
          </div>
          <UIButton
            P={P} variant="primary" accent={accent} at={at}
            onClick={createGroup}
            disabled={!groupName.trim() || groupMembers.length < 2 || groupCreating}
            style={{ minHeight: 48, opacity: (!groupName.trim() || groupMembers.length < 2 || groupCreating) ? 0.5 : 1 }}
          >
            {groupCreating ? "Creating…" : `Create group${groupMembers.length >= 2 ? ` (${groupMembers.length + 1} people)` : ""}`}
          </UIButton>
        </div>
      </ModalChrome>
    )}
    {/* Group info panel — the full roster, rename, add people, remove
        people, leave. The plaintext + no-admins-yet lines stay honest:
        groups aren't encrypted and anyone in one can rename or remove. */}
    {groupInfoOpen && activeThread?.kind === "group" && (
      <ModalChrome
        label="Group info" eyebrow="Inbox"
        title="Group info"
        onClose={() => { setGroupInfoOpen(false); setConfirmRemoveId(null); }}
        accent={accent} P={P} drawer={isMobile} width={520}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.faint, fontFamily: "var(--cb-font)", letterSpacing: "normal", marginBottom: 6 }}>Group name</div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                value={settingsName}
                onChange={(e) => setSettingsName(e.target.value.slice(0, 80))}
                aria-label="Group name"
                style={{
                  flex: 1, minWidth: 0, padding: "12px 12px", borderRadius: RADIUS.md, fontSize: 16,
                  background: P.surface,
                  border: `1px solid ${P.line}`, color: P.ink, outline: "none", fontFamily: "var(--cb-font)",
                }}
              />
              <UIButton
                P={P} variant="primary" accent={accent} at={at}
                onClick={renameGroup}
                disabled={!settingsName.trim() || settingsBusy === "rename"}
                style={{ minHeight: 48, padding: "0 18px", opacity: (!settingsName.trim() || settingsBusy === "rename") ? 0.5 : 1 }}
              >
                {settingsBusy === "rename" ? "Saving…" : "Save"}
              </UIButton>
            </div>
          </div>
          <div>
            <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.faint, fontFamily: "var(--cb-font)", letterSpacing: "normal", marginBottom: 6 }}>Members ({(activeThread.members || []).length})</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 2, maxHeight: 260, overflowY: "auto" }}>
              {(activeThread.members || []).map((m) => (
                <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 4px", minHeight: 44 }}>
                  <span style={{ width: 32, height: 32, borderRadius: "50%", background: withAlpha(accent, 0.14), color: accent, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: FONT_SIZES.caption, fontWeight: 500, flexShrink: 0 }}>
                    {(m.name || m.username || "?").charAt(0).toUpperCase()}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {m.name || m.username}{m.mine ? " (you)" : ""}
                    </span>
                    {m.username && <span style={{ display: "block", fontSize: FONT_SIZES.caption, color: P.faint }}>@{m.username}</span>}
                  </span>
                  {!m.mine && (
                    <UIButton
                      P={P} variant="ghost"
                      onClick={() => {
                        if (settingsBusy) return;
                        if (confirmRemoveId === m.id) {
                          setConfirmRemoveId(null);
                          if (removeArmTimerRef.current) clearTimeout(removeArmTimerRef.current);
                          removeGroupMember(m);
                        } else {
                          // First tap only arms the button. Removing
                          // someone sat one stray tap away from done,
                          // so it asks once, in place, before it acts.
                          setConfirmRemoveId(m.id);
                          if (removeArmTimerRef.current) clearTimeout(removeArmTimerRef.current);
                          removeArmTimerRef.current = setTimeout(() => setConfirmRemoveId(null), 3500);
                        }
                      }}
                      onBlur={() => { if (confirmRemoveId === m.id) setConfirmRemoveId(null); }}
                      disabled={settingsBusy === "remove:" + m.id}
                      aria-label={confirmRemoveId === m.id ? `Tap again to remove ${m.name || m.username}` : `Remove ${m.name || m.username}`}
                      title={confirmRemoveId === m.id ? "Tap again to remove" : `Remove ${m.name || m.username}`}
                      style={confirmRemoveId === m.id
                        ? { minWidth: 44, height: 44, padding: "0 14px", borderRadius: RADIUS.md, border: `1px solid ${withAlpha(STATUS.bad, 0.4)}`, background: withAlpha(STATUS.bad, 0.1), color: statusBad(P), fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }
                        : { width: 44, height: 44, borderRadius: RADIUS.md, border: "none", background: "transparent", color: P.faint, cursor: settingsBusy === "remove:" + m.id ? "default" : "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
                    >
                      {settingsBusy === "remove:" + m.id ? <span style={{ fontSize: FONT_SIZES.caption }}>…</span> : confirmRemoveId === m.id ? "Remove?" : <Icon name="close" size={13} />}
                    </UIButton>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div>
            <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.faint, fontFamily: "var(--cb-font)", letterSpacing: "normal", marginBottom: 6 }}>Add people</div>
            <input
              value={settingsQuery}
              onChange={(e) => setSettingsQuery(e.target.value)}
              placeholder="Search a name or @username"
              aria-label="Search people to add"
              style={{
                width: "100%", padding: "12px 12px", borderRadius: RADIUS.md, fontSize: 16,
                background: P.surface,
                border: `1px solid ${P.line}`, color: P.ink, outline: "none", fontFamily: "var(--cb-font)",
              }}
            />
            {settingsSearching && <div style={{ padding: "12px 4px", fontSize: FONT_SIZES.caption, color: P.faint }}>Searching…</div>}
            {!settingsSearching && settingsSearchFailed && settingsQuery.trim().length >= 2 && (
              <div style={{ padding: "12px 4px", fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.5 }}>
                Search did not load. Check your connection, then try again.
                <button type="button" onClick={() => setSettingsSearchRetry((n) => n + 1)} style={{ display: "block", marginTop: 8, minHeight: 40, padding: "0 16px", borderRadius: RADIUS.md, border: `1px solid ${P.line}`, background: "transparent", color: P.ink, cursor: "pointer", fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label }}>Try again</button>
              </div>
            )}
            {!settingsSearching && !settingsSearchFailed && settingsQuery.trim().length >= 2 && settingsResults.length === 0 && (
              <div style={{ padding: "12px 4px", fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.5 }}>Nobody matches that. Try their full name or their @username.</div>
            )}
            {settingsResults.length > 0 && (
              <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4, maxHeight: 220, overflowY: "auto" }}>
                {settingsResults.map((r) => (
                  <button key={r.id} onClick={() => addGroupMembers([r.id])} disabled={settingsBusy === "add"} className="cb-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: RADIUS.md, border: "none", background: "transparent", cursor: settingsBusy === "add" ? "default" : "pointer", textAlign: "left", fontFamily: "var(--cb-font)", minHeight: 48, opacity: settingsBusy === "add" ? 0.5 : 1 }}>
                    <span style={{ width: 32, height: 32, borderRadius: "50%", background: withAlpha(accent, 0.14), color: accent, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: FONT_SIZES.caption, fontWeight: 500, flexShrink: 0 }}>
                      {(r.name || r.username || "?").charAt(0).toUpperCase()}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.name || r.username}</span>
                      {r.username && <span style={{ display: "block", fontSize: FONT_SIZES.caption, color: P.faint }}>@{r.username}</span>}
                    </span>
                    <span style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: accent, flexShrink: 0 }}>{settingsBusy === "add" ? "Adding…" : "Add"}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div style={{ fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.5 }}>
            Group messages are not locked the way one to one encrypted messages are, so the server can read them. There are no admins. Any member can rename the group or remove people.
          </div>
          <UIButton
            P={P} variant="ghost"
            onClick={leaveGroup}
            disabled={settingsBusy === "leave"}
            style={{ minHeight: 48, color: statusBad(P), border: `1px solid ${withAlpha(statusBad(P), 0.35)}`, opacity: settingsBusy === "leave" ? 0.5 : 1 }}
          >
            {settingsBusy === "leave" ? "Leaving…" : "Leave group"}
          </UIButton>
        </div>
      </ModalChrome>
    )}
    </>
  );
}
export { InboxView, ReportConductModal, PaperSharePicker, paperAttachmentFromSource };

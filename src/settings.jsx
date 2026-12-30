/**
 * settings.jsx — Settings page and sub-panels.
 *
 * Extracted from CerebrumApp.jsx (monolith split, 2026-10-07).
 * SettingsView plus all settings-exclusive panels (Pro, API keys, vault,
 * privacy, encryption, TTS, system/config status).
 */

import { APP_VERSION_LABEL, accentInk, apiAuth, apiDataAction, apiDataGet, apiDataPost, apiProPost, cbNotify, download, ensureDyslexicFont, kbdLabel, notifyPref, relativeTime, setNotifyPref, statusBad, statusWarn, statusGood, toast, useIsMobile } from "./appUtils.js";
import { FONT_SIZES, Icon, LAYOUT, PRO, ProBadge, RADIUS, SP, STATUS, TRACKING, TYPE, TierBadge, UIButton, UISelect, UIRow, Z, withAlpha } from "./designSystem.jsx";
import { isProPalette } from "./palettes.js";
import { Sfx } from "./sfx.js";
import { Dialog } from "./flowcharts.jsx";
import { buildCortexExport, parseCortexImport, applyCortexImport } from "./LearnView.jsx";
import { clearE2EEMemory, confirmRecoveryPhrase, ensureE2EEDevice, getBackupInfo, getRecoveryPhrase, listBackups, listDevices, restoreFromPhrase, revokeDevice, uploadBackupNow } from "./e2ee/messaging.js";
import { ZkSession, isValidRecoveryPhrase, makeItemId } from "./zkData.js";
import { normalizePhrase } from "./e2ee/recovery.js";
import { DOCMODE_STORE_KEY, clearDocStore } from "./docReader.js";
import React, { useCallback, useEffect, useRef, useState } from "react";

// Web Push VAPID public key — public by design (it goes into
// PushManager.subscribe on every browser). The private half lives only as
// the VAPID_PRIVATE_KEY server secret. Generated 2026-10-08.
const VAPID_PUBLIC_KEY = "BNkVJMCVa6LUAYd7O5lMdgZcfyLQir-roz4E_vAyJ0dYgKEOFD4K-bIguz9dm65DNFJ618EPnO5T7itboMs56PY";

// base64url → Uint8Array for PushManager.subscribe's applicationServerKey.
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

function TtsVoiceSetting({ P, accent, at, S, sfx }) {
  const [voice, setVoice] = useState(() => { try { return localStorage.getItem("cb_tts_voice") || "female"; } catch { return "female"; } });
  const set = (v) => { setVoice(v); try { localStorage.setItem("cb_tts_voice", v); } catch (cbErr) { console.error("[Cerebrum] settings.jsx set: localStorage.setItem('cb_tts_voice', v); }:", cbErr); } sfx(); };
  return (
    <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
      {[["female", "Female"], ["male", "Male"]].map(([v, label]) => (
        <UIButton P={P} variant="ghost" key={v} onClick={() => set(v)} style={{ minHeight: 48, flex: 1, padding: "9px 6px", fontSize: FONT_SIZES.label, fontWeight: 500, background: voice === v ? accent : "transparent", color: voice === v ? at : P.ink2, border: `1px solid ${voice === v ? accent : P.line}`, borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "inherit" }}>{label}</UIButton>
      ))}
    </div>
  );
}

/* ── Reading Profiles ──
   One-tap comfort bundles. Each profile sets 6 to 8 individual settings
   coherently, so nobody has to discover and combine eight scattered toggles
   on their own. Applying a profile is exactly equivalent to flipping each
   switch by hand: every individual row below stays live, and tweaking any
   of them after applying a profile marks it "Custom" rather than lying
   about which profile is active.
   The profile NAME syncs to the account (reading_profile column); the
   underlying settings remain cookie-local like every other appearance
   preference, so a profile applied on desktop follows you to mobile. */
const READING_PROFILES = {
  dyslexia: {
    label: "Dyslexia",
    desc: "OpenDyslexic typeface, loose spacing, larger text, warm theme",
    icon: "bookOpen",
    settings: { dyslexicFont: true, lineSpacing: "loose", fontSize: "large", paletteName: "Sage", dataDensity: "comfortable", focusHighlight: true },
  },
  lowvision: {
    label: "Low vision",
    desc: "Extra large text, maximum contrast, strong focus rings",
    icon: "eye",
    settings: { fontSize: "xlarge", highContrast: true, focusHighlight: true, dataDensity: "comfortable", lineSpacing: "relaxed", reducedTransparency: true },
  },
  migraine: {
    label: "Migraine",
    desc: "Dark and still. No motion, no transparency, minimal sound",
    icon: "volumeOff",
    settings: { paletteName: "Dark", reducedTransparency: true, animationMode: "off", soundMode: "minimal", fontSize: "large", muted: true },
  },
  focus: {
    label: "Focus",
    desc: "Typewriter answers, gentle motion, clear focus rings",
    icon: "zap",
    settings: { focusHighlight: true, typewriter: true, animationMode: "subtle", dataDensity: "comfortable", lineSpacing: "relaxed" },
  },
};
const READING_PROFILE_KEYS = Object.keys(READING_PROFILES);

// A short, realistic answer excerpt used for the live preview. The copy is
// fixed and dash free; only the styling changes per profile.
const PROFILE_PREVIEW = {
  kicker: "Answer · 3 min read · 12 cited papers",
  title: "Does creatine cause hair loss?",
  body: "The short answer is no. No well designed study has found that creatine supplementation increases hair loss. The concern traces to a single 2009 trial that measured a rise in DHT but never measured hair loss itself, and its findings have not been replicated.",
};

/* ── Passkeys ──
   "Skip codes next time." One tap registers this device's platform
   authenticator (Face ID, Touch ID, Windows Hello, Android) via WebAuthn.
   Registration and sign-in ceremonies run against /api/auth; the private
   key never leaves the device. Listed credentials can be removed
   individually; removing the last one returns the account to email codes. */
function PasskeyPanel({ P, accent, at, Section, Row, sfx, onRegisterPasskey }) {
  const [creds, setCreds] = useState(null);
  const [busy, setBusy] = useState(false);
  const supported = typeof window !== "undefined" && !!window.PublicKeyCredential;

  const load = useCallback(() => {
    apiAuth("passkey-status", {}).then((st) => {
      if (st && st.ok) setCreds(st.credentials || []);
    }).catch(() => setCreds([]));
  }, []);
  useEffect(() => { load(); }, [load]);

  const remove = async (id) => {
    if (busy) return;
    setBusy(true);
    try {
      await apiAuth("passkey-remove", { credentialId: id });
      sfx();
      load();
      toast("Passkey removed.");
    } catch (e) {
      toast(e.message || "Couldn't remove that passkey.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const register = async () => {
    if (busy || !onRegisterPasskey) return;
    setBusy(true);
    try {
      sfx();
      const ok = await onRegisterPasskey();
      if (ok) load();
    } finally {
      setBusy(false);
    }
  };

  /* 2026-10-19 (S7b, tail 33): a browser without WebAuthn gets the
     section with a disabled row and the reason, not a vanished panel. */
  if (!supported) {
    return (
      <Section title="Passkeys" footer="A passkey signs you in with one tap. No codes, no email round trip.">
        <Row label="Passkeys are not available here"
          desc="This browser does not support passkeys on this device, so sign in with an email code instead."
          control={
            <button disabled style={{ minHeight: 48, padding: "8px 16px", fontSize: FONT_SIZES.label, fontWeight: 500, background: "none", border: `1px solid ${P.line2}`, borderRadius: RADIUS.md, color: P.faint, cursor: "default", opacity: 0.6, fontFamily: "var(--cb-font)" }}>
              Not available
            </button>
          } last />
      </Section>
    );
  }
  return (
    <Section title="Passkeys" footer="A passkey signs you in with one tap. No codes, no email round trip.">
      {creds === null ? (
        <Row label="Checking…" last />
      ) : creds.length === 0 ? (
        <Row label="No passkeys yet"
          desc="Set one up on this device and skip the email code next time."
          control={
            <button onClick={register} disabled={busy} style={{ minHeight: 48, padding: "8px 16px", fontSize: FONT_SIZES.label, fontWeight: 500, background: accent, color: at, border: "none", borderRadius: RADIUS.md, cursor: busy ? "default" : "pointer", opacity: busy ? 0.7 : 1, fontFamily: "var(--cb-font)" }}>
              {busy ? "Waiting…" : "Set up passkey"}
            </button>
          } last />
      ) : (<>
        {creds.map((c) => (
          <Row key={c.id}
            label={c.label || "Passkey"}
            desc={c.lastUsedAt ? `Last used ${relativeTime(c.lastUsedAt)}` : "Registered, not used yet"}
            control={
              <button onClick={() => remove(c.id)} disabled={busy} aria-label={`Remove ${c.label || "passkey"}`}
                style={{ minHeight: 48, padding: "8px 12px", fontSize: FONT_SIZES.label, fontWeight: 500, background: "none", border: `1px solid ${P.line2}`, borderRadius: RADIUS.md, color: P.ink2, cursor: busy ? "default" : "pointer", fontFamily: "var(--cb-font)" }}>
                Remove
              </button>
            } />
        ))}
        <Row label="Add another device"
          desc="Register a passkey on this device too."
          control={
            <button onClick={register} disabled={busy} style={{ minHeight: 48, padding: "8px 16px", fontSize: FONT_SIZES.label, fontWeight: 500, background: "none", border: `1px solid ${P.line2}`, borderRadius: RADIUS.md, color: P.ink2, cursor: busy ? "default" : "pointer", fontFamily: "var(--cb-font)" }}>
              {busy ? "Waiting…" : "Add passkey"}
            </button>
          } last />
      </>)}
    </Section>
  );
}

function ProAccountSection({ P, accent, at, user, proStatus, onOpenPro, Section, Row }) {
  const [portalBusy, setPortalBusy] = useState(false);
  const openPortal = async () => {
    if (portalBusy) return;
    setPortalBusy(true);
    try {
      const r = await apiProPost("create-portal", {});
      window.location.href = r.url;
    } catch (e) {
      toast(e.message || "Couldn't open billing. Try again?", { tone: "error" });
      setPortalBusy(false);
    }
  };
  // Refill countdown off the same 5-day grid the backend enforces
  // (proStatus.quotaPeriod.resetsInMs). Ticks once a minute — a meter that
  // counts down in real time at 1s granularity is a battery drain for a
  // number nobody acts on within the minute.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  const fetchedAtRef = useRef(Date.now());
  const prevStatusRef = useRef(proStatus);
  if (prevStatusRef.current !== proStatus) { prevStatusRef.current = proStatus; fetchedAtRef.current = Date.now(); }
  const periodMs = proStatus?.quotaPeriod?.resetsInMs;
  const refillMs = periodMs != null ? Math.max(0, fetchedAtRef.current + periodMs - now) : null;
  const fmtRefill = (ms) => {
    if (ms == null) return "refills every 5 days";
    const m = Math.floor(ms / 60000);
    const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    if (d > 0) return `refills in ${d}d ${h}h`;
    if (h > 0) return `refills in ${h}h ${mm}m`;
    if (mm > 0) return `refills in ${mm}m`;
    return "refilling now";
  };

  const tier = proStatus?.tier || "free";
  const isPro = tier === "pro" || !!user?.isPro;
  const isLite = tier === "lite" || !!proStatus?.isLite;
  const rank = isPro ? "pro" : isLite ? "lite" : "free";
  const q = proStatus?.quota;
  const dq = proStatus?.docReads;
  const fq = proStatus?.flowcharts;
  const canManage = proStatus?.hasBilling && proStatus?.proConfigured;

  // The Pro action button: a flat fill in the Pro action color from
  // the PRO tokens in designSystem.jsx, with the one ink for that fill.
  // Gold is the Pro identity color and never fills a button (M58).
  const proBtn = (label, onClick, disabled) => (
    <UIButton P={P} variant="ghost" onClick={onClick} disabled={disabled} style={{
      padding: "9px 16px", minHeight: 48, fontSize: FONT_SIZES.label, fontWeight: 500,
      background: PRO.action, color: PRO.actionInk, border: "none", borderRadius: 0,
      cursor: disabled ? "default" : "pointer", fontFamily: "var(--cb-font)",
      whiteSpace: "nowrap", flexShrink: 0, opacity: disabled ? 0.6 : 1,
    }}>{label}</UIButton>
  );
  const quietBtn = (label, onClick, disabled) => (
    <UIButton P={P} variant="ghost" onClick={onClick} disabled={disabled} style={{
      padding: "8px 16px", minHeight: 48, fontSize: FONT_SIZES.label, fontWeight: 500,
      background: "transparent", color: P.ink, border: `1px solid ${P.line2}`,
      borderRadius: RADIUS.md, cursor: disabled ? "default" : "pointer", fontFamily: "var(--cb-font)",
      whiteSpace: "nowrap", flexShrink: 0,
    }}>{label}</UIButton>
  );

  /* Composition wave, 2026-10-26: usage reads at full width. The
     meter is a block of its own (label and count on one line, the
     bar under it at full panel width) instead of a 92px sliver
     parked in a row's control slot. Same numbers, same refill math. */
  const meterRow = (label, used, cap) => {
    const pct = cap && cap > 0 ? Math.min(100, Math.round((used / cap) * 100)) : 0;
    return (
      <div key={label} style={{ padding: "13px 2px", borderTop: `1px solid ${P.line}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
          <span style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, fontFamily: "var(--cb-font)" }}>{label}</span>
          <span style={{ fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)", fontVariantNumeric: "tabular-nums" }}>{used} of {cap} used · {fmtRefill(refillMs)}</span>
        </div>
        <div role="progressbar" aria-valuenow={used} aria-valuemax={cap} aria-label={`${label} usage`} style={{ marginTop: 9, height: 8, borderRadius: RADIUS.pill, background: P.raised, overflow: "hidden" }}>
          {/* Settings polish, 2026-10-28: the fill grows by transform
              scale instead of animating its width, so a quota change
              moves on the compositor. Same percentage, same math. */}
          <div style={{ width: "100%", height: "100%", borderRadius: RADIUS.pill, background: accent, transformOrigin: "left center", transform: `scaleX(${pct / 100})`, transition: "transform 300ms var(--cb-ease)" }} />
        </div>
      </div>
    );
  };

  const capacityLine = isPro
    ? (user?.proSource === "lifetime" ? "Lifetime member: unlimited AI answers, document reads and diagrams. No billing, ever."
      : proStatus?.billing?.plan === "annual" ? "Annual billing · unlimited AI answers, document reads and diagrams."
      : proStatus?.billing?.plan === "monthly" ? "Monthly billing · unlimited AI answers, document reads and diagrams."
      : "Unlimited AI answers, document reads and diagrams.")
    : isLite
    ? (proStatus?.billing?.plan === "annual" ? "Annual billing · " : proStatus?.billing?.plan === "monthly" ? "Monthly billing · " : "")
      + "500 AI answers, 30 document reads and 10 diagrams every 5 days: 10 times the free plan."
    : "50 AI answers, 3 document reads and 1 diagram every 5 days.";
  const tierName = isPro ? "Pro" : isLite ? "Pro Lite" : "Free";

  return (
    <Section title="Membership">
      {!user ? (
        <Row label="Cerebrum Pro" desc="Unlimited AI answers, document reads and diagrams, the Pro badge and the Pro themes."
          control={proBtn("See plans", onOpenPro)} last />
      ) : (
        <>
          {/* Composition wave, 2026-10-26: the membership opens with
              its own header band: the badge and the tier name at
              heading presence, the capacity line under it, and the
              billing action at the side. It reads as the account you
              hold, not as one more preference row. */}
          <div style={{ background: withAlpha(accent, 0.07), border: `1px solid ${P.line}`, borderRadius: RADIUS.lg, padding: "16px 18px", marginBottom: 4 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <TierBadge tier={rank} P={P} />
              <span style={{ ...TYPE.heading, color: P.ink, fontFamily: "var(--cb-font)" }}>{tierName}</span>
              {canManage && <span style={{ marginLeft: "auto" }}>{quietBtn(portalBusy ? "Opening…" : "Manage subscription", openPortal, portalBusy)}</span>}
            </div>
            <div style={{ fontSize: FONT_SIZES.label, color: P.ink2, marginTop: 9, lineHeight: 1.55, fontFamily: "var(--cb-font)" }}>{capacityLine}</div>
          </div>
          {!isPro && meterRow("AI answers", q?.used || 0, q?.cap || (isLite ? 500 : 50))}
          {!isPro && meterRow("Document reads", dq?.used || 0, dq?.cap || (isLite ? 30 : 3))}
          {!isPro && meterRow("Diagrams", fq?.used || 0, fq?.cap || (isLite ? 10 : 1))}
          {rank === "free" && (
            <Row
              label="Pro Lite"
              desc="500 AI answers every 5 days: 10 times your current limit, plus 30 document reads and 10 diagrams. $3.99/month or $39/year."
              control={proBtn("See plans", onOpenPro)}
            />
          )}
          {rank !== "pro" && (
            <Row
              label="Pro Student"
              desc="Full Pro for $7.99/month for the first 12 months with a verified college email (.edu or .ac.uk). Renews at the standard $20/month after the first 12 months unless cancelled."
              control={proBtn("See plans", () => onOpenPro("student"))}
            />
          )}
          {rank !== "pro" && (
            <Row
              label="Pro"
              desc="No meter. Unlimited AI answers, document reads and diagrams, investigation templates, API access, the badge, and four Pro themes. $20/month or $144/year."
              control={rank === "free" ? proBtn("Go Pro", onOpenPro) : quietBtn("Go Pro", onOpenPro)}
              last
            />
          )}
        </>
      )}
    </Section>
  );
}

function ApiKeyPanel({ P, accent, at, Section, Row }) {
  const isMobile = useIsMobile();
  const [keys, setKeys] = useState(null);
  const [usage, setUsage] = useState(null); // per-key usage dashboard
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [newKey, setNewKey] = useState(null);
  const [msg, setMsg] = useState(null);
  const [copied, setCopied] = useState(false);

  const refresh = async () => {
    try {
      const r = await apiProPost("api-key-list", {});
      setKeys(r.keys || []);
      // Usage is best-effort: the key list is the source of truth and a
      // usage-table hiccup must not hide it.
      try {
        const u = await apiProPost("api-key-usage", {});
        const byId = {};
        for (const x of (u.usage || [])) byId[x.id] = x;
        setUsage(byId);
      } catch { setUsage({}); }
    } catch (e) {
      setKeys([]);
      setMsg({ tone: "bad", text: e.message || "Couldn't load API keys." });
    }
  };
  useEffect(() => { refresh(); }, []);

  const create = async () => {
    if (busy) return;
    setBusy(true); setMsg(null); setCopied(false);
    try {
      const r = await apiProPost("api-key-create", { name: name.trim() });
      setNewKey(r.key);
      setName("");
      await refresh();
    } catch (e) {
      setMsg({ tone: "bad", text: e.message || "Couldn't create the key." });
    }
    setBusy(false);
  };

  const revoke = async (id) => {
    if (busy) return;
    if (!window.confirm("Revoke this API key? Anything using it stops working immediately.")) return;
    setBusy(true); setMsg(null);
    try {
      await apiProPost("api-key-revoke", { id });
      await refresh();
    } catch (e) {
      setMsg({ tone: "bad", text: e.message || "Couldn't revoke the key." });
    }
    setBusy(false);
  };

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(newKey.key);
      setCopied(true);
    } catch {
      setMsg({ tone: "bad", text: "Copy failed. Select the key text manually." });
    }
  };

  const fmtDate = (ts) => ts ? new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "n/a";

  /* The new key control, shared by both row shapes below. On
     mobile the input flexes to fill its line instead of holding
     the fixed 170px that crushed the row label (2026-10-16,
     layout audit finding 17). */
  const keyNameControl = (
    <div style={{ display: "flex", gap: 8, width: isMobile ? "100%" : undefined }}>
      <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") create(); }}
        placeholder="Key name, e.g. my script" autoComplete="off" aria-label="API key name"
        style={{ padding: "8px 12px", minHeight: 48, fontSize: 16, background: P.surface, color: P.ink, border: `1px solid ${P.line2}`, borderRadius: RADIUS.md, fontFamily: "var(--cb-font)", width: isMobile ? undefined : 170, flex: isMobile ? "1 1 auto" : undefined, minWidth: 0 }} />
      <UIButton P={P} accent={accent} at={at} variant="ghost" onClick={create} disabled={busy || (keys && keys.length >= 5)} style={{ minHeight: 48, flexShrink: 0 }}>
        {busy ? "…" : "Create key"}
      </UIButton>
    </div>
  );

  return (
    <Section title="API access" footer="Pro members can call /api/search with an API key instead of a browser session. Keys inherit your Pro quota (unlimited) and stop working if Pro lapses. Never share a key. It acts as you.">
      {newKey && (
        <div style={{ margin: "0 0 12px", padding: 14, borderRadius: RADIUS.lg, border: `1px solid ${STATUS.good}`, background: withAlpha(STATUS.good, 0.07) }}>
          <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, fontFamily: "var(--cb-font)", marginBottom: 6 }}>
            Your new key. Copy it now, it won't be shown again
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <code style={{ flex: 1, fontSize: FONT_SIZES.label, color: P.ink, background: P.surface, border: `1px solid ${P.line}`, borderRadius: RADIUS.md, padding: "8px 12px", overflowX: "auto", whiteSpace: "nowrap", fontFamily: TYPE.mono.fontFamily }}>
              {newKey.key}
            </code>
            <UIButton P={P} accent={accent} at={at} variant="ghost" onClick={copyKey} style={{ minHeight: 48, flexShrink: 0 }}>
              {copied ? "Copied" : "Copy"}
            </UIButton>
          </div>
          <div style={{ marginTop: 8 }}>
            <UIButton P={P} variant="ghost" onClick={() => setNewKey(null)} style={{ minHeight: 48, fontSize: FONT_SIZES.label }}>
              Done
            </UIButton>
          </div>
        </div>
      )}
      {isMobile ? (
        /* Mobile shape (2026-10-16, layout audit finding 17): the
           shared Row never shrinks its control, so the fixed width
           input and button crushed the label into a sliver. Here
           the label and description take the full width and the
           input and button sit on their own full width line under
           them, in the Row's own padding and type. */
        <div style={{ padding: "9px 2px", minHeight: 48, borderBottom: (keys && keys.length) ? `1px solid ${P.line}` : "none" }}>
          <div style={{ fontSize: FONT_SIZES.body, fontWeight: 500, color: P.ink, fontFamily: "var(--cb-font)" }}>New API key</div>
          <div style={{ fontSize: FONT_SIZES.label, fontWeight: 400, color: P.ink2, lineHeight: 1.5, marginTop: 2 }}>Up to 5 active keys. 60 requests per minute per key.</div>
          <div style={{ marginTop: 10 }}>{keyNameControl}</div>
        </div>
      ) : (
        <Row
          label="New API key"
          desc="Up to 5 active keys. 60 requests per minute per key."
          control={keyNameControl}
          last={!(keys && keys.length)} />
      )}
      {msg && (
        <div style={{ padding: "0 12px 12px", fontSize: FONT_SIZES.label, color: msg.tone === "good" ? "#3fb96c" : "#e5484d", fontFamily: "var(--cb-font)" }}>{msg.text}</div>
      )}
      {keys == null ? (
        <Row label="Loading…" desc="" control={null} last />
      ) : keys.length === 0 ? (
        <Row label="No API keys yet" desc="Create one above to call the search API from your own scripts." control={null} last />
      ) : keys.map((k, i) => {
        const u = usage && usage[k.id];
        // Usage line: today + 7d + lifetime, error rate when nonzero.
        // Compact one-liner under the key name — the panel is a list, not
        // a dashboard page.
        let usageLine = `${k.name} · created ${fmtDate(k.createdAt)} · last used ${fmtDate(k.lastUsedAt)}`;
        if (u) {
          const errBit = u.totalErrors > 0 ? ` · ${u.totalErrors} error${u.totalErrors === 1 ? "" : "s"}` : "";
          usageLine = `${k.name} · ${u.callsToday} today · ${u.calls7d} last 7d · ${u.totalCalls} total${errBit}`;
        }
        return (
        <Row key={k.id}
          label={<span style={{ fontFamily: TYPE.mono.fontFamily, fontSize: FONT_SIZES.label }}>{k.keyPrefix}…</span>}
          desc={usageLine}
          control={
            <UIButton P={P} variant="ghost" onClick={() => revoke(k.id)} disabled={busy}
              style={{ minHeight: 48, padding: "6px 12px", fontSize: FONT_SIZES.label, fontWeight: 500, background: "transparent", color: "#e5484d", border: "1px solid rgba(229,72,77,0.4)", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "var(--cb-font)" }}>
              Revoke
            </UIButton>
          }
          last={i === keys.length - 1} />
        );
      })}
    </Section>
  );
}

function ProGrantPanel({ P, accent, at, Section, Row, onProChanged }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { tone, text }
  const [list, setList] = useState(null);
  const refreshList = async () => {
    try {
      const r = await apiProPost("list-lifetime", {});
      setList(r.lifetime || []);
    } catch { setList([]); }
  };
  useEffect(() => { refreshList(); }, []);
  const run = async (action, targetEmail) => {
    if (busy) return;
    setBusy(true); setMsg(null);
    try {
      const r = await apiProPost(action, { email: targetEmail });
      // Backend returns { ok, email, already, lifetime } — read r.email, not r.user.email.
      setMsg({ tone: "good", text: action === "grant" ? `Permanent Pro granted to ${r.email}.` : `Pro revoked for ${r.email}.` });
      setEmail("");
      await refreshList();
      if (onProChanged) await onProChanged();
    } catch (e) {
      setMsg({ tone: "bad", text: e.message || "That didn't work. Try again?" });
    }
    setBusy(false);
  };
  return (
    <Section title="Grant Pro access" footer="Founder only. A grant is permanent: it survives cancellations, failed payments, and every Stripe webhook. Nothing on this page is visible to anyone but you.">
      <Row
        label="Grant permanent Pro"
        desc="Enter the account's email address. They get everything Pro has, forever, with no billing."
        control={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") run("grant", email); }}
              placeholder="name@example.com" type="email" autoComplete="off" aria-label="Email address to grant access"
              style={{ padding: "8px 12px", minHeight: 48, fontSize: 16, background: P.surface, color: P.ink, border: `1px solid ${P.line2}`, borderRadius: RADIUS.md, fontFamily: "var(--cb-font)", flex: "1 1 160px", minWidth: 0, maxWidth: 260 }} />
            <UIButton P={P} variant="ghost" onClick={() => run("grant", email)} disabled={busy || !email.trim()} style={{ padding: "8px 16px", minHeight: 48, fontSize: FONT_SIZES.label, fontWeight: 500, background: busy ? P.raised : PRO.action, color: busy ? P.faint : PRO.actionInk, border: "none", borderRadius: RADIUS.md, cursor: busy || !email.trim() ? "default" : "pointer", fontFamily: "var(--cb-font)", flexShrink: 0 }}>
              {busy ? "…" : "Grant"}
            </UIButton>
          </div>
        } />
      {msg && (
        <div style={{ padding: "0 12px 12px", fontSize: FONT_SIZES.label, color: msg.tone === "good" ? "#3fb96c" : "#e5484d", fontFamily: "var(--cb-font)" }}>{msg.text}</div>
      )}
      <Row
        label="Lifetime Pro members"
        desc={list == null ? "Loading…" : list.length === 0 ? "Nobody yet." : `${list.length} member${list.length === 1 ? "" : "s"}`}
        control={null}
        last={!(list && list.length)} />
      {list && list.map((m) => (
        <Row key={m.email} label={m.email} desc={m.granted_at ? `Granted ${new Date(m.granted_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : "Lifetime member"}
          control={<UIButton P={P} variant="ghost" onClick={() => run("revoke", m.email)} disabled={busy} style={{ minHeight: 48, padding: "6px 12px", fontSize: FONT_SIZES.label, fontWeight: 500, background: "transparent", color: "#e5484d", border: "1px solid rgba(229,72,77,0.4)", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "var(--cb-font)" }}>Revoke</UIButton>}
          last={m === list[list.length - 1]} />
      ))}
    </Section>
  );
}

function RestorePhrasePanel({ P, accent, backups, restoreDeviceId, setRestoreDeviceId, restorePhrase, setRestorePhrase, doRestore, busy, pillBtn, sfx }) {
  return (
    <div className="cb-set-panel" style={{ padding: "16px 16px", background: P.dark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)", borderTop: `1px solid ${P.line}` }}>
      {backups.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: P.ink2, marginBottom: 6, fontFamily: "var(--cb-font)" }}>Which device's backup is this for?</div>
          <UISelect P={P} accent={accent} value={restoreDeviceId} onChange={(v) => { sfx(); setRestoreDeviceId(v); }}
            options={backups.map((b) => ({ value: b.deviceId, label: `${b.label}, backed up ${relativeTime(b.updatedAt)}` }))}
            ariaLabel="Which device's backup is this for" style={{ width: "100%", fontSize: 16 }} />
        </div>
      )}
      <div style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: P.ink2, marginBottom: 6, fontFamily: "var(--cb-font)" }}>Your 24 word recovery phrase</div>
      <textarea
        aria-label="Your 24 word recovery phrase"
        value={restorePhrase}
        onChange={(e) => setRestorePhrase(e.target.value)}
        rows={3} autoComplete="off" autoCapitalize="off" spellCheck={false}
        placeholder="Enter the 24 words in order, separated by spaces"
        style={{ width: "100%", padding: "12px 12px", fontSize: 16, fontFamily: "var(--cb-font)", color: P.ink, background: P.surface, border: `1px solid ${P.line}`, borderRadius: RADIUS.md, outline: "none", resize: "vertical", marginBottom: 10 }}
      />
      <button onClick={doRestore} disabled={!restorePhrase.trim() || busy === "restore"} style={{ ...pillBtn, opacity: !restorePhrase.trim() ? 0.45 : 1 }}>
        {busy === "restore" ? "Restoring…" : "Restore encrypted messaging"}
      </button>
    </div>
  );
}

function EncryptionSettings({ P, accent, at, sfx, Section, Row }) {
  const isMobile = useIsMobile();
  const [loading, setLoading] = useState(true);
  const [setUp, setSetUp] = useState(false);
  const [deviceId, setDeviceId] = useState(null);
  const [phrase, setPhrase] = useState(null);           // 24 word string while visible
  const [phraseMode, setPhraseMode] = useState(null);   // "setup" | "revealed" | null
  const [challenges, setChallenges] = useState([]);      // [{ index, typed }]
  const [challengeOn, setChallengeOn] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [backupInfo, setBackupInfo] = useState(null);
  const [devices, setDevices] = useState([]);
  const [backups, setBackups] = useState([]);
  const [showRestore, setShowRestore] = useState(false);
  const [restorePhrase, setRestorePhrase] = useState("");
  const [restoreDeviceId, setRestoreDeviceId] = useState("");
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [busy, setBusy] = useState("");

  const pillBtn = {
    minHeight: 48, padding: "7px 16px", fontSize: FONT_SIZES.label, fontWeight: 500,
    background: withAlpha(accent, 0.16), color: accent,
    border: `1px solid ${withAlpha(accent, 0.35)}`, borderRadius: RADIUS.viewport,
    cursor: "pointer", fontFamily: "var(--cb-font)", whiteSpace: "nowrap",
  };
  const dangerBtn = {
    ...pillBtn, background: withAlpha(STATUS.bad, 0.1), color: statusBad(P),
    border: `1px solid ${withAlpha(STATUS.bad, 0.35)}`,
  };
  const statusPill = (text, color) => (
    <span style={{
      fontSize: FONT_SIZES.caption, fontFamily: "var(--cb-font)", letterSpacing: "normal",
      padding: "4px 12px", borderRadius: RADIUS.viewport, color, background: withAlpha(color, 0.12),
      whiteSpace: "nowrap",
    }}>{text}</span>
  );

  const refresh = async () => {
    setLoading(true);
    try {
      // getRecoveryPhrase is a safe probe: it never creates a device, so
      // merely opening Settings can't silently enroll the user.
      const existing = await getRecoveryPhrase().catch(() => null);
      if (!mountedRef.current) return;
      if (!existing) { setSetUp(false); setDeviceId(null); return; }
      setSetUp(true);
      const [dev, info] = await Promise.all([
        listDevices(apiDataAction).catch(() => null),
        getBackupInfo().catch(() => null),
      ]);
      if (!mountedRef.current) return;
      setDeviceId(dev ? dev.currentDeviceId : null);
      setDevices(dev ? dev.devices : []);
      setBackupInfo(info);
      setConfirmed(!!(info && info.phraseConfirmed));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  };

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    refresh();
    return () => { mountedRef.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pickChallenges = () => {
    const idx = new Set();
    while (idx.size < 3) idx.add(Math.floor(Math.random() * 24));
    return [...idx].sort((a, b) => a - b).map((i) => ({ index: i, typed: "" }));
  };

  const doSetup = async () => {
    if (busy) return;
    setBusy("setup");
    try {
      sfx();
      const res = await ensureE2EEDevice(apiDataAction);
      setDeviceId(res.deviceId);
      setSetUp(true);
      setPhrase(res.recoveryPhrase || await getRecoveryPhrase().catch(() => null));
      setPhraseMode("setup");
      setChallenges(pickChallenges());
      setChallengeOn(false);
      const info = await getBackupInfo().catch(() => null);
      setBackupInfo(info);
      setConfirmed(!!(info && info.phraseConfirmed));
      const dev = await listDevices(apiDataAction).catch(() => null);
      setDevices(dev ? dev.devices : []);
    } catch (e) {
      toast(e.message || "Couldn't set up encrypted messaging.", { tone: "error" });
    } finally {
      setBusy("");
    }
  };

  const words = (phrase || "").trim().split(/\s+/).filter(Boolean);
  const challengesOk = challenges.length === 3 && words.length === 24 &&
    challenges.every((c) => c.typed.trim().toLowerCase() === (words[c.index] || "").toLowerCase());

  const doConfirmPhrase = async () => {
    if (!challengesOk || busy) return;
    setBusy("confirm");
    try {
      sfx();
      await confirmRecoveryPhrase();
      setConfirmed(true);
      setChallengeOn(false);
      setPhraseMode(null);
      setPhrase(null);
      toast("Recovery phrase confirmed. Keep a copy somewhere safe. It is the only way back into your encrypted conversations.");
      const info = await getBackupInfo().catch(() => null);
      setBackupInfo(info);
    } catch (e) {
      toast(e.message || "Couldn't confirm the phrase.", { tone: "error" });
    } finally {
      setBusy("");
    }
  };

  const doReveal = async () => {
    if (busy) return;
    setBusy("reveal");
    try {
      sfx();
      const p = await getRecoveryPhrase();
      if (!p) throw new Error("No recovery phrase on this device.");
      setPhrase(p);
      setPhraseMode("revealed");
    } catch (e) {
      toast(e.message || "Couldn't show the recovery phrase.", { tone: "error" });
    } finally {
      setBusy("");
    }
  };

  const doBackupNow = async () => {
    if (busy) return;
    setBusy("backup");
    try {
      sfx();
      await uploadBackupNow(apiDataAction);
      const info = await getBackupInfo().catch(() => null);
      setBackupInfo(info);
      toast("Encrypted backup saved.");
    } catch (e) {
      toast(e.message || "Couldn't save the backup.", { tone: "error" });
    } finally {
      setBusy("");
    }
  };

  const doRevoke = async (id) => {
    if (busy) return;
    setBusy("revoke:" + id);
    try {
      sfx();
      const res = await revokeDevice(apiDataAction, id);
      setRevokeTarget(null);
      if (res.wasCurrent) {
        // This device is out. Local keys are wiped; the user starts over
        // explicitly rather than failing closed forever on a dead id.
        clearE2EEMemory();
        setSetUp(false);
        setDeviceId(null);
        setDevices([]);
        setPhrase(null);
        setPhraseMode(null);
        toast("This device was removed from encrypted messaging. Set it up again to rejoin.");
      } else {
        toast("Device removed.");
        const dev = await listDevices(apiDataAction).catch(() => null);
        setDevices(dev ? dev.devices : []);
      }
    } catch (e) {
      toast(e.message || "Couldn't remove that device.", { tone: "error" });
    } finally {
      setBusy("");
    }
  };

  // Ref mirror of showRestore: the toggle below must branch on the LATEST
  // intent, not the render closure — a fast double-click otherwise closes
  // the panel while the stale `showRestore` still reads false and fires
  // listBackups anyway.
  const showRestoreRef = useRef(false);
  const openRestore = async () => {
    sfx();
    const next = !showRestoreRef.current;
    showRestoreRef.current = next;
    setShowRestore(next);
    if (next) {
      try {
        const b = await listBackups(apiDataAction).catch(() => []);
        setBackups(b || []);
        if (b && b.length > 0 && !restoreDeviceId) setRestoreDeviceId(b[0].deviceId);
      } catch (cbErr) { console.error("[Cerebrum] settings.jsx if: const b = await listBackups(apiDataAction).catch(() => []);:", cbErr); }
    }
  };

  const doRestore = async () => {
    const p = restorePhrase.trim();
    if (!p || busy) return;
    setBusy("restore");
    try {
      sfx();
      await restoreFromPhrase(apiDataAction, p, restoreDeviceId || null);
      showRestoreRef.current = false;
      setShowRestore(false);
      setRestorePhrase("");
      setPhrase(null);
      setPhraseMode(null);
      toast("Encrypted messaging restored on this device.");
      await refresh();
    } catch (e) {
      toast(e.message || "Couldn't restore from that phrase.", { tone: "error" });
    } finally {
      setBusy("");
    }
  };

  const backupDesc = !backupInfo ? "No backup yet."
    : backupInfo.at ? `Last backed up ${relativeTime(backupInfo.at)}.${backupInfo.pending ? " Changes since then aren't backed up yet." : ""}`
    : "No backup yet.";

  const phraseGrid = phrase && words.length === 24 && (
    <div className="cb-set-panel" style={{ padding: "16px 16px", background: P.dark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)", borderTop: `1px solid ${P.line}` }}>
      {/* Two columns on mobile (2026-10-16, layout audit finding 24):
          at three columns a long word had about 42px and spilled into
          the next cell; two columns give each word about 92px. */}
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "repeat(2, 1fr)" : "repeat(3, 1fr)", gap: 8, marginBottom: 12 }}>
        {words.map((w, i) => (
          <div key={i} style={{
            display: "flex", alignItems: "baseline", gap: 8, padding: "8px 12px",
            background: P.dark ? "rgba(255,255,255,0.05)" : "#fff",
            border: `1px solid ${P.line}`, borderRadius: RADIUS.md,
            fontSize: FONT_SIZES.label, fontFamily: "var(--cb-font)",
          }}>
            <span style={{ color: P.faint, fontSize: FONT_SIZES.caption, minWidth: 18 }}>{i + 1}</span>
            <span style={{ color: P.ink, fontWeight: 500, userSelect: "all" }}>{w}</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: FONT_SIZES.caption, color: P.ink2, lineHeight: 1.5, marginBottom: phraseMode === "setup" && !challengeOn ? 12 : 0 }}>
        <Icon name="warning" size={15} style={{ color: STATUS.bad, flexShrink: 0, marginTop: 1 }} />
        <span>Write these down on paper and keep them somewhere safe. Anyone with these words can read your encrypted messages. Cerebrum can't recover them for you.</span>
      </div>
      {phraseMode === "setup" && !challengeOn && (
        <UIButton P={P} variant="ghost" onClick={() => { sfx(); setChallengeOn(true); }} style={pillBtn}>I've written them down</UIButton>
      )}
      {phraseMode === "setup" && challengeOn && (
        <div style={{ marginTop: 4 }}>
          <div style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink, marginBottom: 8, fontFamily: "var(--cb-font)" }}>
            Prove you wrote them down. Type the requested words:
          </div>
          {challenges.map((c) => (
            <div key={c.index} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <label htmlFor={"cb-challenge-" + c.index} style={{ fontSize: FONT_SIZES.label, color: P.ink2, minWidth: 74, fontFamily: "var(--cb-font)" }}>Word {c.index + 1}</label>
              <input
                id={"cb-challenge-" + c.index}
                value={c.typed}
                onChange={(e) => setChallenges((prev) => prev.map((x) => x.index === c.index ? { ...x, typed: e.target.value } : x))}
                autoComplete="off" autoCapitalize="off" spellCheck={false}
                style={{
                  flex: 1, minHeight: 48, padding: "9px 12px", fontSize: 16, fontFamily: "var(--cb-font)",
                  color: P.ink, background: P.surface,
                  border: `1px solid ${P.line}`, borderRadius: RADIUS.md, outline: "none",
                }}
              />
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button onClick={doConfirmPhrase} disabled={!challengesOk || busy === "confirm"} style={{ ...pillBtn, opacity: !challengesOk ? 0.45 : 1, cursor: !challengesOk ? "default" : "pointer" }}>
              {busy === "confirm" ? "Confirming…" : "Confirm"}
            </button>
            <UIButton P={P} variant="ghost" onClick={() => { sfx(); setChallenges(pickChallenges()); }} style={{ ...pillBtn, background: "transparent", border: `1px solid ${P.line}`, color: P.ink2 }}>
              Pick different words
            </UIButton>
          </div>
        </div>
      )}
      {phraseMode === "revealed" && (
        <div style={{ marginTop: 4 }}>
          <UIButton P={P} variant="ghost" onClick={() => { sfx(); setPhrase(null); setPhraseMode(null); }} style={{ ...pillBtn, background: "transparent", border: `1px solid ${P.line}`, color: P.ink2 }}>Hide</UIButton>
        </div>
      )}
    </div>
  );

  return (<>
    <Section
      title="Encrypted messaging"
      footer="Encrypted conversations can only be read on your devices, not by Cerebrum, not by anyone in between. Your recovery phrase is the only way back in if you lose a device, so write it down."
    >
      {loading ? (
        <Row label="Checking this device…" last />
      ) : !setUp ? (<>
        <Row
          label="Encrypted messaging"
          desc="Set it up on this device to start private conversations. You'll get a recovery phrase, the only way to get back in if you lose this device."
          control={<button onClick={doSetup} disabled={busy === "setup"} style={pillBtn}>{busy === "setup" ? "Setting up…" : "Set up"}</button>}
        />
        <Row
          label="Restore from recovery phrase"
          desc="Already set up encrypted messaging on another device? Bring this device in with your 24 word phrase."
          control={<UIButton P={P} variant="ghost" onClick={openRestore} style={{ ...pillBtn, background: "transparent", border: `1px solid ${P.line}`, color: P.ink2 }}>{showRestore ? "Close" : "Restore"}</UIButton>}
          last={!showRestore}
        />
        {showRestore && (
          <RestorePhrasePanel P={P} accent={accent} backups={backups} restoreDeviceId={restoreDeviceId} setRestoreDeviceId={setRestoreDeviceId} restorePhrase={restorePhrase} setRestorePhrase={setRestorePhrase} doRestore={doRestore} busy={busy} pillBtn={pillBtn} sfx={sfx} />
        )}
      </>) : (<>
        <Row
          label="Encrypted messaging"
          desc="This device can send and read encrypted messages."
          control={statusPill("On", statusGood(P))}
        />
        {!confirmed && (
          <Row
            label="Recovery phrase"
            desc="You haven't confirmed your recovery phrase yet. Without it, losing this device means losing your encrypted conversations."
            control={phraseMode === "setup"
              ? <UIButton P={P} variant="ghost" onClick={() => { sfx(); setPhrase(null); setPhraseMode(null); }} style={{ ...pillBtn, background: "transparent", border: `1px solid ${P.line}`, color: P.ink2 }}>Hide</UIButton>
              : <button onClick={doSetup} disabled={busy === "setup"} style={pillBtn}>{busy === "setup" ? "Loading…" : "Show phrase"}</button>}
          />
        )}
        {confirmed && (
          <Row
            label="Recovery phrase"
            desc="Written down and confirmed. You can look at it again any time."
            control={phraseMode === "revealed"
              ? <UIButton P={P} variant="ghost" onClick={() => { sfx(); setPhrase(null); setPhraseMode(null); }} style={{ ...pillBtn, background: "transparent", border: `1px solid ${P.line}`, color: P.ink2 }}>Hide</UIButton>
              : <UIButton P={P} variant="ghost" onClick={doReveal} disabled={busy === "reveal"} style={{ ...pillBtn, background: "transparent", border: `1px solid ${P.line}`, color: P.ink2 }}>{busy === "reveal" ? "Loading…" : "Show"}</UIButton>}
          />
        )}
        {phraseGrid}
        <Row
          label="Back up now"
          desc={backupDesc}
          control={<button onClick={doBackupNow} disabled={busy === "backup"} style={pillBtn}>{busy === "backup" ? "Saving…" : "Back up"}</button>}
        />
        <Row
          label="Restore from recovery phrase"
          desc="Move encrypted messaging to a fresh device, or recover after losing one."
          control={<UIButton P={P} variant="ghost" onClick={openRestore} style={{ ...pillBtn, background: "transparent", border: `1px solid ${P.line}`, color: P.ink2 }}>{showRestore ? "Close" : "Restore"}</UIButton>}
          last={!showRestore}
        />
        {showRestore && (
          <RestorePhrasePanel P={P} accent={accent} backups={backups} restoreDeviceId={restoreDeviceId} setRestoreDeviceId={setRestoreDeviceId} restorePhrase={restorePhrase} setRestorePhrase={setRestorePhrase} doRestore={doRestore} busy={busy} pillBtn={pillBtn} sfx={sfx} />
        )}
      </>)}
    </Section>

    {setUp && !loading && (
      <Section
        title="Devices"
        footer="Every device you use gets its own keys. Removing a device stops it from reading new messages right away. It can't sneak back in later."
      >
        {devices.length === 0 && <Row label="No other devices yet" desc="Set up encrypted messaging on another device and it will appear here." last />}
        {devices.map((d, i) => (
          <Row
            key={d.deviceId}
            label={<span>{d.label || "Device"}{d.current && <span style={{ marginLeft: 8 }}>{statusPill("This device", accent)}</span>}{d.revokedAt && <span style={{ marginLeft: 8 }}>{statusPill("Removed", statusBad(P))}</span>}</span>}
            desc={d.revokedAt ? `Removed ${relativeTime(d.revokedAt)}` : d.lastSeenAt ? `Last active ${relativeTime(d.lastSeenAt)}` : "No recent activity"}
            control={d.revokedAt ? null : revokeTarget === d.deviceId ? (
              <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                <span style={{ fontSize: FONT_SIZES.caption, color: P.ink2, fontFamily: "var(--cb-font)" }}>Remove{d.current ? " this device" : ""}?</span>
                <button onClick={() => doRevoke(d.deviceId)} disabled={busy === "revoke:" + d.deviceId} style={dangerBtn}>{busy === "revoke:" + d.deviceId ? "Removing…" : "Yes, remove"}</button>
                <UIButton P={P} variant="ghost" onClick={() => { sfx(); setRevokeTarget(null); }} style={{ ...pillBtn, background: "transparent", border: `1px solid ${P.line}`, color: P.ink2 }}>Keep</UIButton>
              </span>
            ) : (
              <button onClick={() => { sfx(); setRevokeTarget(d.deviceId); }} style={{ ...dangerBtn, background: "transparent" }}>Remove</button>
            )}
            last={i === devices.length - 1}
          />
        ))}
      </Section>
    )}
  </>);
}

function PrivateVaultSettings({ P, accent, sfx, Section, Row, user, saved, setSaved, history, setHistory, collections, setCollections, vaultCtl }) {
  const [busy, setBusy] = useState("");
  const [enableStep, setEnableStep] = useState(null);   // null | "warnings" | "phrase" | "migrating"
  const [needE2ee, setNeedE2ee] = useState(false);
  const [typedPhrase, setTypedPhrase] = useState("");
  const [purgeNeeded, setPurgeNeeded] = useState(false);
  const [unlockPhrase, setUnlockPhrase] = useState("");
  const [showUnlock, setShowUnlock] = useState(false);
  const [disableStep, setDisableStep] = useState(false);
  const [disableConsent, setDisableConsent] = useState(false);
  /* Plaintext collections already recreated by a writeback attempt,
     keyed by the vault collection id and by the new id alike, so a
     retry after a partial writeback reuses the shelves it made
     instead of piling up empty duplicates (2026-12-15). */
  const writebackColsRef = useRef(new Map());

  const mode = vaultCtl.mode;

  const pillBtn = {
    minHeight: 48, padding: "7px 16px", fontSize: FONT_SIZES.label, fontWeight: 500,
    background: withAlpha(accent, 0.16), color: accent,
    border: `1px solid ${withAlpha(accent, 0.35)}`, borderRadius: RADIUS.viewport,
    cursor: "pointer", fontFamily: "var(--cb-font)", whiteSpace: "nowrap",
  };
  const dangerBtn = {
    ...pillBtn, background: withAlpha(STATUS.bad, 0.1), color: statusBad(P),
    border: `1px solid ${withAlpha(STATUS.bad, 0.35)}`,
  };
  const ghostBtn = { ...pillBtn, background: "transparent", border: `1px solid ${P.line}`, color: P.ink2 };
  const statusPill = (text, color) => (
    <span style={{
      fontSize: FONT_SIZES.caption, fontFamily: "var(--cb-font)", letterSpacing: "normal",
      padding: "4px 12px", borderRadius: RADIUS.viewport, color, background: withAlpha(color, 0.12),
      whiteSpace: "nowrap",
    }}>{text}</span>
  );
  const noteBox = {
    padding: "16px 16px", background: P.dark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)",
    borderTop: `1px solid ${P.line}`,
  };
  const warnLine = {
    display: "flex", alignItems: "flex-start", gap: 8, fontSize: FONT_SIZES.label,
    color: P.ink2, lineHeight: 1.5, marginBottom: 10, fontFamily: "var(--cb-font)",
  };
  const fieldLabel = {
    fontSize: FONT_SIZES.caption, fontWeight: 500, color: P.ink2, marginBottom: 6, fontFamily: "var(--cb-font)",
  };
  const textArea = {
    width: "100%", padding: "12px 12px", fontSize: 16, fontFamily: "var(--cb-font)",
    color: P.ink, background: P.surface,
    border: `1px solid ${P.line}`, borderRadius: RADIUS.md, outline: "none", resize: "vertical", marginBottom: 10,
  };

  // Enable is fail-closed on the recovery phrase: the vault is keyed by
  // the same phrase as encrypted conversations, so without it on this
  // device there is nothing to enable with.
  const startEnable = async () => {
    if (busy) return;
    sfx();
    if (!user || !user.id) { toast("Sign in first to use Private Vault."); return; }
    const devicePhrase = await getRecoveryPhrase().catch(() => null);
    if (!devicePhrase) { setNeedE2ee(true); return; }
    setNeedE2ee(false);
    setEnableStep("warnings");
  };

  const doEnable = async () => {
    if (busy) return;
    const devicePhrase = await getRecoveryPhrase().catch(() => null);
    if (!devicePhrase) { setNeedE2ee(true); setEnableStep(null); return; }
    const typed = typedPhrase.trim();
    // isValidRecoveryPhrase is async in the production bundle (the vite
    // alias routes e2ee/recovery.js through the lazy facade): a bare call
    // returns a Promise, which is always truthy, silently bypassing this
    // validation. Await it.
    if (!(await isValidRecoveryPhrase(typed))) { toast("That doesn't look like a valid 24 word recovery phrase.", { tone: "error" }); return; }
    // The typed phrase must be THIS device's phrase: enabling under any
    // other phrase would lock the vault to a key this device doesn't hold.
    if (normalizePhrase(typed) !== normalizePhrase(devicePhrase)) { toast("That doesn't match the recovery phrase on this device.", { tone: "error" }); return; }
    setBusy("enable");
    setEnableStep("migrating");
    vaultCtl.holdLegacy(true);
    // Set the moment the vault row exists on the server. From then on a
    // failure must land in "locked" (fail-closed) — never "off", which
    // would let the plaintext sync path resume under an existing vault.
    let vaultLive = false;
    try {
      sfx();
      const phrase = normalizePhrase(typed);
      const session = new ZkSession({ userId: user.id, post: vaultCtl.post, getPhrase: getRecoveryPhrase });
      const vs = await session.getVaultState().catch(() => null);
      const exists = !!(vs && (vs.exists || vs.dekId || vs.dek_id || vs.wrappedDek || vs.wrapped_dek));
      if (exists) await session.unlock(phrase);
      else await session.enable(phrase);
      vaultLive = true;
      // Everything currently in the library, encrypted. Migrated items
      // carry the permanent honest label.
      const savedRows = [], historyRows = [], colRows = [];
      for (const s of saved || []) {
        const id = s.zkId || makeItemId("paper");
        savedRows.push({ id, kind: "paper", collectionId: s.collectionId || null, payload: { ...vaultCtl.paperPayload(s), zkMigrated: true }, rev: vaultCtl.nextRev(id) });
      }
      for (const h of history || []) {
        const id = h.zkId || h.id || makeItemId("inv");
        historyRows.push({ id, kind: "investigation", collectionId: null, payload: { ...vaultCtl.invPayload(h), zkMigrated: true }, rev: vaultCtl.nextRev(id) });
      }
      for (const c of collections || []) {
        colRows.push({ id: c.id, kind: "collection-meta", collectionId: null, payload: { ...vaultCtl.colPayload(c), zkMigrated: true }, rev: vaultCtl.nextRev(c.id) });
      }
      // Id write-back BEFORE the upload: ids are stable, so a retry of a
      // half-finished migration can never duplicate rows.
      vaultCtl.setSession(session);
      vaultCtl.setMode("unlocked");
      vaultCtl.setMigPending(false);
      vaultCtl.seedPushed(savedRows.map((r) => r.id), historyRows.map((r) => r.id));
      vaultCtl.writeBackSaved(savedRows);
      vaultCtl.writeBackHistory(historyRows);
      vaultCtl.writeBackCollections(colRows);
      const allRows = [...savedRows, ...historyRows, ...colRows];
      if (allRows.length) await vaultCtl.pushBatched(session, allRows);
      // The vault is live from here: the verified purge of old plaintext.
      let deleted = null;
      let purgeFailed = false;
      try {
        const res = await session.purgeLegacy();
        deleted = (res && (res.deleted || res.counts)) || null;
      } catch (e) {
        // Ciphertext is up and the vault is on; only the cleanup failed.
        // Say so loudly and offer the retry — never pretend it's gone.
        purgeFailed = true;
        setPurgeNeeded(true);
        toast("Private Vault is on, but the old readable copies couldn't be removed. Use \"Remove old readable copies\" below to try again.", { tone: "error" });
      }
      setTypedPhrase("");
      setEnableStep(null);
      if (deleted) {
        setPurgeNeeded(false);
        toast(`Private Vault is on. Removed the old readable copies: ${deleted.saved || 0} saved, ${deleted.history || 0} investigations, ${deleted.collections || 0} collections.`);
      } else if (!purgeFailed) {
        setPurgeNeeded(false);
        toast("Private Vault is on.");
      }
    } catch (e) {
      // Anything before the vault row existed: abort cleanly, nothing was
      // made private, so nothing is claimed. Once the vault row exists,
      // fail closed into "locked" with the migration marked unfinished —
      // Settings offers "Finish turning on Private Vault" to retry.
      vaultCtl.setSession(null);
      vaultCtl.setMode(vaultLive ? "locked" : "off");
      vaultCtl.setMigPending(vaultLive);
      toast(vaultCtl.errorMessage(e, "Couldn't turn on Private Vault."), { tone: "error" });
      setEnableStep(vaultLive ? null : "phrase");
    } finally {
      vaultCtl.holdLegacy(false);
      setBusy("");
    }
  };

  // Retry for a half-finished enable: the vault row exists on the server
  // but the encrypted upload didn't complete. Ids were written back
  // before the first upload attempt, so re-running reuses the same ids
  // and can never duplicate rows.
  const doFinishMigration = async () => {
    if (busy) return;
    if (!user || !user.id) { toast("Sign in first."); return; }
    const devicePhrase = await getRecoveryPhrase().catch(() => null);
    // Awaited: isValidRecoveryPhrase is async in the production bundle
    // (lazy facade via the vite alias); a bare call is always truthy.
    if (!devicePhrase || !(await isValidRecoveryPhrase(devicePhrase))) {
      toast("Couldn't find your recovery phrase on this device. Set up encrypted conversations first.", { tone: "error" });
      return;
    }
    setBusy("finish");
    vaultCtl.holdLegacy(true);
    try {
      const session = new ZkSession({ userId: user.id, post: vaultCtl.post, getPhrase: getRecoveryPhrase });
      await session.unlock(normalizePhrase(devicePhrase));
      const savedRows = [], historyRows = [], colRows = [];
      for (const s of saved || []) {
        const id = s.zkId || makeItemId("paper");
        savedRows.push({ id, kind: "paper", collectionId: s.collectionId || null, payload: { ...vaultCtl.paperPayload(s), zkMigrated: true }, rev: vaultCtl.nextRev(id) });
      }
      for (const h of history || []) {
        const id = h.zkId || h.id || makeItemId("inv");
        historyRows.push({ id, kind: "investigation", collectionId: null, payload: { ...vaultCtl.invPayload(h), zkMigrated: true }, rev: vaultCtl.nextRev(id) });
      }
      for (const c of collections || []) {
        colRows.push({ id: c.id, kind: "collection-meta", collectionId: null, payload: { ...vaultCtl.colPayload(c), zkMigrated: true }, rev: vaultCtl.nextRev(c.id) });
      }
      vaultCtl.setSession(session);
      vaultCtl.setMode("unlocked");
      vaultCtl.seedPushed(savedRows.map((r) => r.id), historyRows.map((r) => r.id));
      vaultCtl.writeBackSaved(savedRows);
      vaultCtl.writeBackHistory(historyRows);
      vaultCtl.writeBackCollections(colRows);
      const allRows = [...savedRows, ...historyRows, ...colRows];
      if (allRows.length) await vaultCtl.pushBatched(session, allRows);
      /* The migration counts as finished only once the upload has
         landed (2026-12-15). Clearing the pending flag before the
         push, with no restore on failure, hid the Finish row and
         let a later unlock swap this library for an empty vault. */
      vaultCtl.setMigPending(false);
      let deleted = null;
      let purgeFailed = false;
      try {
        const res = await session.purgeLegacy();
        deleted = (res && (res.deleted || res.counts)) || null;
      } catch (e) {
        purgeFailed = true;
        setPurgeNeeded(true);
        toast("Private Vault is on, but the old readable copies couldn't be removed. Use \"Remove old readable copies\" below to try again.", { tone: "error" });
      }
      if (deleted) {
        setPurgeNeeded(false);
        toast(`Private Vault is on. Removed the old readable copies: ${deleted.saved || 0} saved, ${deleted.history || 0} investigations, ${deleted.collections || 0} collections.`);
      } else if (!purgeFailed) {
        setPurgeNeeded(false);
        toast("Private Vault is on.");
      }
    } catch (e) {
      vaultCtl.setSession(null);
      vaultCtl.setMode("locked");
      vaultCtl.setMigPending(true);
      toast(vaultCtl.errorMessage(e, "Couldn't finish turning on Private Vault."), { tone: "error" });
    } finally {
      vaultCtl.holdLegacy(false);
      setBusy("");
    }
  };

  const doRotate = async () => {
    if (busy) return;
    const session = vaultCtl.getSession();
    if (!session) return;
    const phrase = await getRecoveryPhrase().catch(() => null);
    if (!phrase) {
      vaultCtl.setMode("locked");
      toast("Private Vault is locked on this device. Confirm your recovery phrase in Settings to resume syncing.");
      return;
    }
    setBusy("rotate");
    try {
      sfx();
      await session.rotate(phrase);
      const pulled = await session.pullItems();
      vaultCtl.applyItems(session, pulled.items, pulled.quarantined);
      toast("Vault key rotated. Anything encrypted under the old key can no longer be written to.");
    } catch (e) {
      toast(vaultCtl.errorMessage(e, "Couldn't rotate the vault key."), { tone: "error" });
    } finally { setBusy(""); }
  };

  const doPurgeRetry = async () => {
    if (busy) return;
    const session = vaultCtl.getSession();
    if (!session) return;
    setBusy("purge");
    try {
      sfx();
      const res = await session.purgeLegacy();
      const d = (res && (res.deleted || res.counts)) || {};
      setPurgeNeeded(false);
      toast(`Old readable copies removed: ${d.saved || 0} saved, ${d.history || 0} investigations, ${d.collections || 0} collections.`);
    } catch (e) {
      toast(vaultCtl.errorMessage(e, "Couldn't remove the old copies."), { tone: "error" });
    } finally { setBusy(""); }
  };

  const doUnlock = async () => {
    if (busy) return;
    const typed = unlockPhrase.trim();
    // Awaited: isValidRecoveryPhrase is async in the production bundle
    // (lazy facade via the vite alias); a bare call is always truthy.
    if (!(await isValidRecoveryPhrase(typed))) { toast("That doesn't look like a valid 24 word recovery phrase.", { tone: "error" }); return; }
    setBusy("unlock");
    try {
      sfx();
      let session = vaultCtl.getSession();
      if (!session) {
        if (!user || !user.id) throw new Error("Sign in first to use Private Vault.");
        session = new ZkSession({ userId: user.id, post: vaultCtl.post, getPhrase: getRecoveryPhrase });
      }
      await session.unlock(normalizePhrase(typed));
      const pulled = await session.pullItems();
      vaultCtl.setSession(session);
      /* An empty pull over a library this browser still holds is
         never applied on sight (2026-12-15): a half finished
         migration, or a vault turned on empty elsewhere, would swap
         the visible library for nothing. With a migration pending
         the library stays and the Finish row does the moving.
         Otherwise the person is asked plainly before any swap. */
      const localCount = (saved || []).length + (history || []).length + (collections || []).length;
      let applyPulled = true;
      if ((pulled.items || []).length === 0 && (vaultCtl.migPending || localCount > 0)) {
        applyPulled = !vaultCtl.migPending && window.confirm(
          "Private Vault came back empty, but this browser still holds " + localCount +
          " library item" + (localCount === 1 ? "" : "s") +
          ". Replace what this browser shows with the empty vault? Choose Cancel to keep this browser copy and finish moving it into the vault."
        );
        if (!applyPulled) {
          vaultCtl.setMode("locked");
          vaultCtl.setMigPending(true);
          toast("Private Vault wasn't finished turning on. Use \"Finish turning on Private Vault\" below to move your library into the vault.");
        }
      }
      if (applyPulled) {
        vaultCtl.applyItems(session, pulled.items, pulled.quarantined);
        vaultCtl.setMode("unlocked");
        setUnlockPhrase("");
        setShowUnlock(false);
        toast("Private Vault unlocked on this device.");
      }
    } catch (e) {
      toast(vaultCtl.errorMessage(e, "Couldn't unlock Private Vault with that phrase."), { tone: "error" });
    } finally { setBusy(""); }
  };

  // Writes the current browser library back as ordinary readable rows.
  // Collections are recreated (they get new server ids), saved papers'
  // collection links are remapped onto those new ids, then saved/history
  // are replaced. Vault bookkeeping (zkId/zkRev) is stripped everywhere.
  const writePlaintextLibrary = async () => {
    const strip = (s) => { const { zkId, zkRev, ...rest } = s || {}; return rest; };
    const idMap = new Map();
    const freshCols = [];
    const failedCols = [];
    for (const c of collections || []) {
      const made = writebackColsRef.current.get(c.id);
      if (made) {
        freshCols.push({ id: made.id, name: made.name, created_at: Date.now() });
        idMap.set(c.id, made.id);
        continue;
      }
      try {
        const r = await apiDataPost("collections", { action: "create", name: c.name });
        freshCols.push({ id: r.id, name: r.name, created_at: Date.now() });
        idMap.set(c.id, r.id);
        writebackColsRef.current.set(c.id, { id: r.id, name: r.name });
        writebackColsRef.current.set(r.id, { id: r.id, name: r.name });
      } catch (e) {
        // Never silently drop a collection: items filed under a collection
        // that failed to recreate would lose their shelf. Surface it.
        failedCols.push(c.name || "Untitled collection");
      }
    }
    if (failedCols.length) {
      throw new Error(
        "Couldn't write back " + failedCols.length + " collection" + (failedCols.length === 1 ? "" : "s") +
        " (" + failedCols.slice(0, 3).join(", ") + (failedCols.length > 3 ? ", …" : "") +
        "). Try again in a moment."
      );
    }
    const remap = (s) => {
      const st = strip(s);
      const cid = st.collectionId;
      st.collectionId = cid && idMap.has(cid) ? idMap.get(cid) : null;
      return st;
    };
    await apiDataPost("saved", { action: "replace-all", items: (saved || []).map(remap) });
    await apiDataPost("history", { action: "replace-all", items: (history || []).map(strip) });
    // Keep the UI consistent with what the server now holds.
    setSaved((prev) => (prev || []).map(remap));
    setHistory((prev) => (prev || []).map(strip));
    setCollections(freshCols);
  };

  const doDisable = async () => {
    if (busy) return;
    const session = vaultCtl.getSession();
    setBusy("disable");
    vaultCtl.holdLegacy(true);
    /* Stage names where a failure landed, so the copy can say
       exactly what state the library is in (2026-12-15). With
       consent the readable writeback lands first and the encrypted
       vault is dropped only after it is confirmed: dropping first
       meant a failed writeback left no copy on the server at all
       while the toast implied nothing had changed. */
    let stage = "drop";
    try {
      sfx();
      if (disableConsent) {
        // Explicitly consented, never silent: write the current library
        // back as ordinary readable rows so other devices see it again.
        stage = "writeback";
        await writePlaintextLibrary();
        stage = "dropAfterWriteback";
        if (session) await session.dropAll();
        vaultCtl.lockAll(); // wipes keys from memory, vault mode -> off
        vaultCtl.setLocalOnly(false);
        toast("Private Vault is off. Your library was written back as readable data.");
      } else {
        // No consent: the library stays in this browser only. Readable
        // syncing is paused until it's explicitly resumed in Settings.
        // Nothing is written back as plaintext on its own.
        if (session) await session.dropAll();
        vaultCtl.lockAll(); // wipes keys from memory, vault mode -> off
        vaultCtl.setLocalOnly(true);
        toast("Private Vault is off. Your library stays in this browser only. Resume readable syncing in Settings if you want it on Cerebrum's servers.");
      }
      setDisableStep(false);
      setDisableConsent(false);
      setPurgeNeeded(false);
    } catch (e) {
      if (stage === "writeback") {
        toast("Private Vault is still on. Your library could not be written back as readable data, so the encrypted copy was kept. Try again in a moment.", { tone: "error" });
      } else if (stage === "dropAfterWriteback") {
        toast("Your library was written back as readable data, but Private Vault could not be turned off. It is still on. Try turning it off again.", { tone: "error" });
      } else {
        toast("Couldn't turn off Private Vault. It is still on. Try again in a moment.", { tone: "error" });
      }
    } finally {
      vaultCtl.holdLegacy(false);
      setBusy("");
    }
  };

  // Explicit consent to readable syncing after a no-consent disable.
  // This is the intentionally-designed action that lifts the local-only
  // block — nothing else does.
  const doResumeReadable = async () => {
    if (busy) return;
    setBusy("resume");
    try {
      sfx();
      await writePlaintextLibrary();
      vaultCtl.setLocalOnly(false);
      toast("Readable syncing resumed. Your library is on Cerebrum's servers as readable data again.");
    } catch (e) {
      toast("Couldn't resume readable syncing. Your library is still only in this browser.", { tone: "error" });
    } finally {
      setBusy("");
    }
  };

  return (
    <Section
      title="Private Vault"
      footer="Private Vault encrypts your saved papers, investigations, and collection names on this device before they sync, so Cerebrum's servers store them without being able to read them. This part of Cerebrum has not been independently audited."
    >
      {mode === "off" && (<>
        <Row
          label="Private Vault"
          desc="Keep your saved papers, investigations, and collection names private: they're encrypted on your device with your recovery phrase, and Cerebrum's servers can't read them."
          control={<UIButton P={P} variant="ghost" onClick={startEnable} disabled={busy === "enable"} style={pillBtn}>{busy === "enable" ? "Working…" : "Make my library private"}</UIButton>}
          last={!needE2ee && !enableStep && !vaultCtl.localOnly}
        />
        {vaultCtl.localOnly && (
          <Row
            label="Readable syncing paused"
            desc="Your library is only in this browser. Nothing is written to Cerebrum's servers as readable data until you say so."
            control={<UIButton P={P} variant="ghost" onClick={doResumeReadable} disabled={busy === "resume"} style={pillBtn}>{busy === "resume" ? "Resuming…" : "Resume readable syncing"}</UIButton>}
            last={!needE2ee && !enableStep}
          />
        )}
        {needE2ee && (
          <div className="cb-set-panel" style={noteBox}>
            <div style={warnLine}>
              <Icon name="warning" size={15} style={{ color: statusWarn(P), flexShrink: 0, marginTop: 1 }} />
              <span>Private Vault uses the same recovery phrase as encrypted conversations, and this device doesn't have one yet. Set up encrypted conversations above first, then come back here.</span>
            </div>
            <UIButton P={P} variant="ghost" onClick={() => { sfx(); setNeedE2ee(false); }} style={ghostBtn}>OK</UIButton>
          </div>
        )}
        {enableStep === "warnings" && (
          <div className="cb-set-panel" style={noteBox}>
            <div style={{ ...fieldLabel, fontSize: FONT_SIZES.label, color: P.ink, marginBottom: 10 }}>Before you turn this on, three things you should know:</div>
            <div style={warnLine}>
              <Icon name="warning" size={15} style={{ color: STATUS.bad, flexShrink: 0, marginTop: 1 }} />
              <span>If you lose your recovery phrase and lose all your devices, your saved papers and investigations are gone forever. Cerebrum cannot get them back. There is no backdoor, and support can't override this.</span>
            </div>
            <div style={warnLine}>
              <Icon name="warning" size={15} style={{ color: statusWarn(P), flexShrink: 0, marginTop: 1 }} />
              <span>Anything you saved before today was readable from Cerebrum's servers. Those items stay labeled that way, honestly. Encryption can't rewrite history.</span>
            </div>
            <div style={{ ...warnLine, marginBottom: 14 }}>
              <Icon name="warning" size={15} style={{ color: statusWarn(P), flexShrink: 0, marginTop: 1 }} />
              <span>Server backups may keep old readable copies until the backup retention window passes.</span>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <UIButton P={P} variant="ghost" onClick={() => { sfx(); setEnableStep("phrase"); }} style={pillBtn}>I understand, continue</UIButton>
              <UIButton P={P} variant="ghost" onClick={() => { sfx(); setEnableStep(null); }} style={ghostBtn}>Not now</UIButton>
            </div>
          </div>
        )}
        {enableStep === "phrase" && (
          <div className="cb-set-panel" style={noteBox}>
            <div style={fieldLabel}>Type your 24 word recovery phrase</div>
            <div style={{ ...warnLine, marginBottom: 10 }}>
              <span>This proves the phrase is really yours, and it's the phrase your vault will be locked with. It never leaves this device.</span>
            </div>
            <textarea
              aria-label="Type your 24 word recovery phrase"
              value={typedPhrase}
              onChange={(e) => setTypedPhrase(e.target.value)}
              rows={3} autoComplete="off" autoCapitalize="off" spellCheck={false}
              placeholder="Enter the 24 words in order, separated by spaces"
              style={textArea}
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button onClick={doEnable} disabled={!typedPhrase.trim() || busy === "enable"} style={{ ...pillBtn, opacity: !typedPhrase.trim() ? 0.45 : 1 }}>
                {busy === "enable" ? "Working…" : "Make my library private"}
              </button>
              <UIButton P={P} variant="ghost" onClick={() => { sfx(); setEnableStep("warnings"); setTypedPhrase(""); }} style={ghostBtn}>Back</UIButton>
            </div>
          </div>
        )}
        {enableStep === "migrating" && (
          <div className="cb-set-panel" style={noteBox}>
            <div style={{ fontSize: FONT_SIZES.label, color: P.ink2, fontFamily: "var(--cb-font)", lineHeight: 1.5 }}>
              Making your library private: encrypting everything on this device, uploading it, then removing the old readable copies. Keep this tab open.
            </div>
          </div>
        )}
      </>)}
      {mode === "locked" && (<>
        <Row
          label="Private Vault"
          desc="Private Vault is locked on this device."
          control={statusPill("Locked", statusWarn(P))}
        />
        {vaultCtl.migPending && (
          <Row
            label="Finish turning on Private Vault"
            desc="The vault was created but your library didn't finish moving into it. Finish now. Your library stays exactly as it is until the encrypted upload succeeds."
            control={<button onClick={doFinishMigration} disabled={busy === "finish"} style={pillBtn}>{busy === "finish" ? "Finishing…" : "Finish"}</button>}
          />
        )}
        <Row
          label="Unlock with recovery phrase"
          desc="Type your 24 word recovery phrase to unlock the vault on this device and resume syncing."
          control={<UIButton P={P} variant="ghost" onClick={() => { sfx(); setShowUnlock((v) => !v); }} style={ghostBtn}>{showUnlock ? "Close" : "Unlock"}</UIButton>}
          last={!showUnlock}
        />
        {showUnlock && (
          <div className="cb-set-panel" style={noteBox}>
            <div style={fieldLabel}>Your 24 word recovery phrase</div>
            <textarea
              aria-label="Your 24 word recovery phrase"
              value={unlockPhrase}
              onChange={(e) => setUnlockPhrase(e.target.value)}
              rows={3} autoComplete="off" autoCapitalize="off" spellCheck={false}
              placeholder="Enter the 24 words in order, separated by spaces"
              style={textArea}
            />
            <button onClick={doUnlock} disabled={!unlockPhrase.trim() || busy === "unlock"} style={{ ...pillBtn, opacity: !unlockPhrase.trim() ? 0.45 : 1 }}>
              {busy === "unlock" ? "Unlocking…" : "Unlock Private Vault"}
            </button>
          </div>
        )}
      </>)}
      {mode === "unlocked" && (<>
        <Row
          label="Private Vault"
          desc="Private Vault is on. Cerebrum's servers cannot read these items."
          control={statusPill("On", statusGood(P))}
        />
        <Row
          label="Rotate vault key"
          desc="Creates a fresh key and encrypts everything again. Do this if you think a device was compromised. The old key stops working immediately."
          control={<button onClick={doRotate} disabled={busy === "rotate"} style={pillBtn}>{busy === "rotate" ? "Rotating…" : "Rotate"}</button>}
          last={!purgeNeeded && !disableStep}
        />
        {purgeNeeded && (
          <Row
            label="Remove old readable copies"
            desc="The old readable copies of your library are still on Cerebrum's servers. Remove them now."
            control={<button onClick={doPurgeRetry} disabled={busy === "purge"} style={pillBtn}>{busy === "purge" ? "Removing…" : "Remove"}</button>}
            last={!disableStep}
          />
        )}
        <Row
          label="Turn off Private Vault"
          desc="Deletes the encrypted vault from Cerebrum's servers. Your library stays decrypted in this browser."
          control={<button onClick={() => { sfx(); setDisableStep((v) => !v); }} style={{ ...dangerBtn, background: "transparent" }}>{disableStep ? "Keep it on" : "Turn off…"}</button>}
          last={!disableStep}
          destructive={disableStep}
        />
        {disableStep && (
          <div className="cb-set-panel" style={noteBox}>
            <div style={{ ...warnLine, marginBottom: 12 }}>
              <Icon name="warning" size={15} style={{ color: STATUS.bad, flexShrink: 0, marginTop: 1 }} />
              <span>Turning it off deletes the encrypted vault from Cerebrum's servers. Your library stays decrypted in this browser, exactly as you see it now.</span>
            </div>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", marginBottom: 12, minHeight: 48 }}>
              <input
                type="checkbox" checked={disableConsent} onChange={(e) => { sfx(); setDisableConsent(e.target.checked); }}
                style={{ width: 20, height: 20, marginTop: 2, accentColor: accent, flexShrink: 0, cursor: "pointer" }}
              />
              <span style={{ fontSize: FONT_SIZES.label, color: P.ink2, lineHeight: 1.5, fontFamily: "var(--cb-font)" }}>
                Also write my library back to my account as readable data, so my other devices see it again. Cerebrum's servers will be able to read it.
              </span>
            </label>
            {!disableConsent && (
              <div style={{ ...warnLine, marginBottom: 12 }}>
                <span>Unchecked, your library stays only in this browser until you save or change something. Then normal syncing resumes as readable data.</span>
              </div>
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button onClick={doDisable} disabled={busy === "disable"} style={dangerBtn}>
                {busy === "disable" ? "Turning off…" : "Turn off Private Vault"}
              </button>
              <UIButton P={P} variant="ghost" onClick={() => { sfx(); setDisableStep(false); setDisableConsent(false); }} style={ghostBtn}>Keep it on</UIButton>
            </div>
          </div>
        )}
      </>)}
    </Section>
  );
}

function PrivacySettings({ P, accent, at, sfx, Section, Row, Switch, Picker, user }) {
  const [state, setState] = useState(null);
  const [failed, setFailed] = useState(false);
  const [loadNonce, setLoadNonce] = useState(0);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiDataGet("profile")
      // 2026-12-07 (Wave 2, L3): a failed fetch, or a profile with
      // no privacy block, used to leave state null forever and the
      // section reading "Loading your privacy settings…" with no
      // error and no retry. It fails closed now, like the watchlist
      // loader beside it.
      .then((res) => { if (cancelled) return; if (res && res.privacy) setState(res.privacy); else setFailed(true); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [loadNonce]);

  const write = async (patch, key) => {
    if (busy) return;
    setBusy(key);
    const prev = state;
    setState((s) => ({ ...s, ...patch }));
    try {
      await apiDataAction("update-profile", {
        ...(patch.discoverable !== undefined ? { discoverable: patch.discoverable } : {}),
        ...(patch.showAffiliation !== undefined ? { show_affiliation: patch.showAffiliation } : {}),
        ...(patch.dmPolicy !== undefined ? { dm_policy: patch.dmPolicy } : {}),
      });
      sfx();
    } catch (e) {
      // Roll the switch back rather than leaving it showing a setting that
      // did not save. A privacy toggle that lies is worse than one that
      // fails loudly.
      setState(prev);
      toast(e.message || "Couldn't save that setting.", { tone: "error" });
    } finally { setBusy(""); }
  };

  if (!state) {
    // Guests have no profile row, so this never resolves — say so instead
    // of spinning forever.
    if (!user) {
      return (
        <Section title="Privacy" footer="Sign in to control who can find you.">
          <Row label="Privacy settings live here" desc="Sign in and this becomes your discoverability controls." last />
        </Section>
      );
    }
    if (failed) {
      return (
        <Section title="Privacy">
          <Row label="Privacy settings did not load" desc="The profile did not answer. Your settings are unchanged." control={(
            <button onClick={() => { setFailed(false); setLoadNonce((n) => n + 1); }} style={{
              minHeight: 44, padding: "8px 14px", borderRadius: RADIUS.md, border: `1px solid ${P.line2}`,
              background: "transparent",
              color: accent, fontSize: FONT_SIZES.label, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer", whiteSpace: "nowrap",
            }}>Try again</button>
          )} last />
        </Section>
      );
    }
    return (
      <Section title="Privacy">
        <Row label="Loading your privacy settings…" last />
      </Section>
    );
  }

  return (
    <Section
      title="Privacy"
      footer="Cerebrum has no member directory, no institution pages, and no follower lists. Nobody can browse their way to you. They have to search your name or your @username, and these settings decide whether even that works."
    >
      <Row
        label="Let people find me in search"
        desc="When this is off, searching your name or @username returns nothing. Your profile link stops working for anyone who does not already follow you. People already following you keep seeing your profile, and a conversation you already have stays open."
        control={<Switch on={state.discoverable} onChange={(v) => write({ discoverable: v }, "disc")} label="Findable in search" />}
      />
      <Row
        label="Show my institution on my profile"
        desc="Your affiliation is never searchable and never links anywhere, because there are no institution pages on Cerebrum. This only decides whether it appears on your profile at all."
        control={<Switch on={state.showAffiliation} onChange={(v) => write({ showAffiliation: v }, "aff")} label="Show institution" />}
      />
      <Row
        label="Who can start a conversation with you"
        desc={state.dmPolicy === "anyone"
          ? "Anyone signed in can message you out of the blue."
          : "Only people you follow can open a new conversation. Conversations you're already in stay open either way."}
        control={
          <Picker
            value={state.dmPolicy}
            options={[["following", "People I follow"], ["anyone", "Anyone"]]}
            onChange={(v) => write({ dmPolicy: v }, "dm")}
            ariaLabel="Who can start a conversation with you"
          />
        }
        last
      />
    </Section>
  );
}

function LocalSlider({ label, value, min, max, step, format, onCommit, accent, P }) {
  const [local, setLocal] = useState(value);
  useEffect(() => { setLocal(value); }, [value]);
  const commit = () => { if (local !== value) onCommit(local); };
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <span style={{ fontSize: FONT_SIZES.label, color: P.ink2 }}>{label}</span>
        <span style={{ fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)" }}>{format(local)}</span>
      </div>
      <div style={{ minHeight: 48, display: "flex", alignItems: "center" }}>
        <input type="range" min={min} max={max} step={step} value={local} aria-label={label} onChange={(e) => setLocal(parseFloat(e.target.value))} onMouseUp={commit} onTouchEnd={commit} onKeyUp={commit} style={{ width: "100%", accentColor: accent, cursor: "pointer" }} />
      </div>
    </div>
  );
}

function SystemStatus({ P, accent }) {
  const [rows, setRows] = useState(null);
  const check = useCallback(async () => {
    // Commit 70 — these were all GETs, which only ever proved "the file is
    // deployed". A user hit "Calls aren't set up on the server" while this
    // panel cheerfully reported signaling as live, because the thing that
    // was failing was the WRITE path and nothing here ever wrote.
    //
    // The signaling probe is now a POST with deliberately invalid ids. It
    // exercises origin, session, rate limit, payload validation, the
    // self-healing schema, and the thread-membership query — everything a
    // real ring does except the final insert — and a healthy server answers
    // 403 ("not authorized for this call"), which is a pass. A 500 here
    // means the call path is genuinely broken, which is what we needed to
    // be able to see.
    const probes = [
      ["Calling: signaling", "/api/callsignal", "callsignal.js", "POST"],
      ["Calling: ring delivery", "/api/data?resource=incoming-calls", "data.js"],
      ["Calling: network relay", "/api/iceservers", "iceservers.js"],
      ["Trending feed", "/api/trending", "trending.js"],
      // Commit 76 — the card-imagery engine, checked end to end rather
      // than by existence. This is the probe that would have caught "no
      // images in Trending" before it shipped: it asks for a picture of
      // something every source should know about and reports which one
      // actually answered. (Renamed in Commit 92 — this was labelled
      // "Illustrations", which is now the name of a feature that no
      // longer exists. It has always been the photo resolver behind
      // trending cards, which is very much still here.)
      ["Card imagery", "/api/image?q=spiral%20galaxy&debug=1", "image.js", null, "image"],
    ];
    const out = [];
    for (const [label, url, file, method, kind] of probes) {
      let state = "down", detail = "";
      try {
        const res = method === "POST"
          ? await fetch(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ threadId: "__probe__", clientId: "__probe__", type: "bye", payload: {} }),
            })
          : await fetch(url);
        // Commit 77 — how "not deployed" actually presents on Cloudflare
        // Pages, learned from a real 405 in the wild.
        //
        // Pages falls back to the static asset handler for any path no
        // Function claims. That handler answers a GET with index.html
        // (HTTP 200 — which is why these probes cheerfully reported "live"
        // for an endpoint that did not exist) and answers a POST with
        // 405 Method Not Allowed, because you cannot POST to a static
        // file. Neither is a 404. So:
        //   • 405 on the POST probe  -> the Function file is missing
        //   • HTML body on a GET     -> the Function file is missing
        // Both now say so by name instead of showing a raw status code.
        const ctype = res.headers.get("content-type") || "";
        if (res.status === 404 || (method === "POST" && res.status === 405)) {
          state = "missing";
          detail = file + " isn't deployed, Cloudflare is serving the app shell for this path";
        }
        else if (res.ok && !ctype.includes("json")) {
          state = "missing";
          detail = file + " isn't deployed: this path returned the page, not the API";
        }
        // 401/403 mean the endpoint EXISTS and answered — it just wants a
        // session or rejected this probe's fake ids. For "is it deployed?"
        // that is a pass, and treating it as a failure would be a false
        // alarm for every signed-out visitor.
        else if (kind === "image" && res.ok) {
          // A 200 with no picture in it is not a healthy illustration
          // engine, it is the exact failure being diagnosed. Report which
          // source answered, or that none did.
          const d = await res.json().catch(() => null);
          const hits = ((d && d.sources) || []).filter((x) => x.result === "hit");
          const errs = ((d && d.sources) || []).filter((x) => x.result === "error");
          if (d && d.image && d.image.url) { state = "ok"; detail = "via " + (d.image.source || "?"); }
          else if (errs.length) { state = "down"; detail = errs[0].source + ": " + (errs[0].error || "error"); }
          else { state = "down"; detail = "no source returned a picture"; }
          // Keep the failure detail next to the warn dot: a "via X" from a
          // surviving source must not overwrite e.g. "openverse: 500".
          if (hits.length && state === "down") detail += " · via " + hits[0].source;
        }
        else if (res.ok || res.status === 401 || res.status === 403 || res.status === 400) { state = "ok"; }
        else {
          state = "down";
          // Carry the server's own explanation through — "HTTP 500" tells
          // nobody anything, and this panel is where someone is sent when
          // a call fails.
          let msg = "";
          try { msg = (await res.json()).error || ""; } catch (cbErr) { console.error("[Cerebrum] settings.jsx if: msg = (await res.json()).error || ''; }:", cbErr); }
          detail = msg ? msg.slice(0, 90) : "HTTP " + res.status;
        }
      } catch { state = "down"; detail = "no response"; }
      out.push({ label, state, detail, file });
    }
    setRows(out);
  }, []);
  useEffect(() => { check(); }, [check]);
  const tone = (st) => (st === "ok" ? statusGood(P) : st === "missing" ? statusBad(P) : statusWarn(P));
  return (
    <div>
      {(rows || []).map((r) => (
        // 2026-12-07 (Wave 2, L5): the label used to share one row
        // with the message, and the label column was too narrow, so
        // "Calling: network relay", "Trending feed" and "Card imagery"
        // wrapped mid phrase. The label now sits on its own line
        // above the message, so it never wraps against it.
        <div key={r.label} style={{ padding: "11px 0", borderBottom: `1px solid ${P.line}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: tone(r.state), flexShrink: 0 }} />
            <span style={{ fontSize: FONT_SIZES.label, color: P.ink }}>{r.label}</span>
          </div>
          <div style={{ fontSize: FONT_SIZES.caption, color: r.state === "ok" ? P.faint : tone(r.state), fontFamily: "var(--cb-font)", marginLeft: 18, marginTop: 3 }}>
            {r.state === "ok" ? "live" : r.detail || r.state}
          </div>
        </div>
      ))}
      {!rows && <div style={{ fontSize: FONT_SIZES.label, color: P.faint, padding: "12px 0" }}>Checking…</div>}
      <UIButton P={P} variant="ghost" onClick={check} style={{ minHeight: 48,
        marginTop: 14, padding: "8px 16px", borderRadius: RADIUS.viewport, cursor: "pointer",
        background: "transparent", border: `1px solid ${P.line2}`, color: P.ink2,
        fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)",
      }}>Check again</UIButton>
    </div>
  );
}

function ConfigStatus({ P, accent }) {
  const [state, setState] = useState({ status: "loading", data: null });
  const load = useCallback(async () => {
    setState({ status: "loading", data: null });
    try {
      const r = await fetch("/api/config", { credentials: "include" });
      if (r.status === 403) return setState({ status: "forbidden", data: null });
      if (!r.ok) return setState({ status: "error", data: null, detail: "HTTP " + r.status });
      const ct = r.headers.get("content-type") || "";
      if (!ct.includes("json")) return setState({ status: "missing", data: null });
      try {
        setState({ status: "ready", data: await r.json() });
      } catch {
        setState({ status: "error", data: null, detail: "unreadable response" });
      }
    } catch (e) {
      /* Fetch itself threw — network down, content blocker, or the browser
         refused the request. Surface the reason so the panel diagnoses
         itself instead of just saying "couldn't read". */
      const msg = (e && (e.message || String(e))) || "network error";
      setState({ status: "error", data: null, detail: "request failed: " + msg });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (state.status === "loading") {
    return <div style={{ fontSize: FONT_SIZES.label, color: P.faint, padding: "12px 0" }}>Checking configuration…</div>;
  }
  if (state.status === "forbidden") {
    return <div style={{ fontSize: FONT_SIZES.label, color: P.faint, padding: "12px 0", lineHeight: 1.6 }}>
      Configuration is visible to the account listed in FOUNDER_EMAIL. If that should be you, check that the variable is set in Cloudflare and matches the address you signed in with.
    </div>;
  }
  if (state.status === "missing") {
    return <div style={{ fontSize: FONT_SIZES.label, color: P.faint, padding: "12px 0", lineHeight: 1.6 }}>
      /api/config isn't answering. It may not be deployed yet.
    </div>;
  }
  if (state.status !== "ready" || !state.data) {
    return <div style={{ fontSize: FONT_SIZES.label, color: P.faint, padding: "12px 0" }}>
      Couldn't read the configuration just now{state.detail ? ` (${state.detail})` : ""}. <button onClick={load} style={{ background: "none", border: "none", color: accent, cursor: "pointer", font: "inherit", textDecoration: "underline", padding: 0 }}>Try again</button>
    </div>;
  }

  const groups = [];
  for (const v of state.data.vars || []) {
    let g = groups.find((x) => x.name === v.group);
    if (!g) { g = { name: v.group, items: [] }; groups.push(g); }
    g.items.push(v);
  }
  const padded = (state.data.vars || []).filter((v) => v.trimmedDiffers);
  const bindings = state.data.bindings || {};

  const pill = (ok, label) => (
    <span style={{
      flexShrink: 0, fontSize: FONT_SIZES.caption, fontWeight: 500, fontFamily: "var(--cb-font)",
      padding: "2px 9px", borderRadius: RADIUS.pill,
      color: ok ? accent : P.faint,
      background: ok ? withAlpha(accent, 0.12) : (P.dark ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)"),
      border: `1px solid ${ok ? withAlpha(accent, 0.3) : P.line}`,
    }}>{label}</span>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {padded.length > 0 && (
        <div style={{
          padding: "12px 16px", borderRadius: RADIUS.md,
          border: `1px solid ${withAlpha(STATUS.bad, 0.4)}`, background: withAlpha(STATUS.bad, 0.08),
          fontSize: FONT_SIZES.caption, color: P.ink, lineHeight: 1.6, fontFamily: "var(--cb-font)",
        }}>
          <strong>{padded.map((v) => v.name).join(", ")}</strong> {padded.length === 1 ? "has" : "have"} a space or newline around the value. That is invisible in the Cloudflare dashboard and will fail every request. Paste it again without the trailing character.
        </div>
      )}

      <div style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 8 }}>
        {[["Database", bindings.DB], ["Workers AI", bindings.AI], ["Shared rate limit", bindings.RATE_LIMIT_D1]].map(([label, ok]) => (
          <span key={label} style={{
            display: "inline-flex", alignItems: "center", gap: 7, fontSize: FONT_SIZES.caption,
            padding: "5px 11px", borderRadius: RADIUS.pill, fontFamily: "var(--cb-font)",
            color: ok ? P.ink : P.faint,
            border: `1px solid ${ok ? withAlpha(accent, 0.3) : P.line}`,
            background: ok ? withAlpha(accent, 0.08) : "transparent",
          }}>
            <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: "50%", background: ok ? accent : P.faint }} />
            {label}
          </span>
        ))}
      </div>

      {groups.map((g) => (
        <div key={g.name}>
          <div style={{ ...TYPE.label, fontSize: FONT_SIZES.caption, fontWeight: 500, color: P.faint, fontFamily: "var(--cb-font)", marginBottom: SP.sm }}>{g.name}</div>
          {g.items.map((v, i) => (
            <div key={v.name} style={{
              display: "flex", alignItems: "flex-start", gap: 12, padding: "9px 0",
              borderTop: i > 0 ? `1px solid ${P.line}` : "none",
            }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: FONT_SIZES.caption, fontWeight: 500, color: v.present ? P.ink : P.ink2, fontFamily: "var(--cb-font)" }}>{v.name}</div>
                <div style={{ fontSize: FONT_SIZES.caption, color: P.faint, marginTop: 3, lineHeight: 1.5, fontFamily: "var(--cb-font)" }}>
                  {v.present ? v.does : v.breaks}
                </div>
              </div>
              {pill(v.present, v.present ? "set" : "not set")}
            </div>
          ))}
        </div>
      ))}

      <button onClick={load} style={{ minHeight: 48,
        alignSelf: "flex-start", background: "none", border: `1px solid ${P.line2}`,
        color: P.ink2, cursor: "pointer", fontSize: FONT_SIZES.caption, fontFamily: "var(--cb-font)",
        padding: "6px 16px", borderRadius: RADIUS.pill,
      }}>Check again</button>
    </div>
  );
}

/* ── Workspace export and import (2026-11-06, export honesty) ────
   The Workspace section names what the document carries, and the
   document carries those stores: the library (saved, history),
   collections, diagrams, the account profile, inbox drafts and
   outbox, the Nova learning record, and preferences. It does not
   carry the documents shelf, the watched topics, or what Nova
   remembers about visits in this browser, and the section footer
   says so plainly (2026-12-16). Watched topics live on the
   account server, so an import could not restore them inside the
   storage transaction, and the documents shelf merges snapshots
   against tombstones, so replacing it wholesale from a file
   could resurrect documents the reader deleted. Naming the
   coverage honestly is the safe half of that pair. The Nova section is the versioned Nova progress
   document itself, built, validated, and applied by LearnView's own
   export module (buildCortexExport, parseCortexImport,
   applyCortexImport), never a parallel shape invented here.
   Import validates the whole file into a plan before anything is
   applied, then replaces each store the file carries. A store the
   file does not carry is left exactly as it stands, so a file can
   never half replace the workspace or leave a stale copy of a store
   it did carry standing beside the imported one.
   Bench state joined the document on 2026-11-15: the Nova section
   above still carries only the retired Learn record, so a workspace
   export silently dropped every Bench session and review state even
   though the import confirm names Nova progress. The bench section
   now carries the five keys Nova keeps at The Bench, in the exact
   shapes the stores keep them, planned field by field and applied
   all or nothing by applyWorkspaceBenchState below. */
const WORKSPACE_INBOX_DRAFTS_KEY = "cb_inbox_drafts_v1";
const WORKSPACE_INBOX_OUTBOX_KEY = "cb_inbox_outbox_v1";
const WORKSPACE_LEARN_KEYS = { courses: "cerebrum-learn2-courses", claims: "cerebrum-learn2-claims", profile: "cerebrum-learn2-profile", progress: "cerebrum-learn2-progress", sound: "cerebrum-learn2-sound" };
const WORKSPACE_BENCH_KEYS = { sessions: "cerebrum-bench-sessions", lastVisit: "cerebrum-bench-lastvisit", read: "cerebrum-fieldnotes-read", reviews: "cerebrum-fieldnotes-reviews", days: "cerebrum-fieldnotes-days" };
/* The step checker working lives in one localStorage document of
   its own (cerebrum-derive-v1, written by deriveStore.js), outside
   every store the workspace document already carried. Until
   2026-11-29 it joined neither export nor Clear everything, so a
   cleared workspace still held a working, and an exported one
   silently dropped it. It rides the document now in its stored
   shape, the way the Bench section does. */
const WORKSPACE_DERIVE_KEY = "cerebrum-derive-v1";
/* The away news reading position (propagation slice one,
   2026-11-29): one localStorage document holding the Desk's last
   visit stamp and the event ids already shown, written by
   awayChanges.js. It joins the workspace document the way the
   derive store did, in its stored shape, so an export carries
   where the user stands in the evidence event log and a clear
   removes the position with the rest. */
const WORKSPACE_AWAY_KEY = "cerebrum-away-v1";

function workspaceIsPlainObject(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
function workspaceReadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return fallback;
    const v = JSON.parse(raw);
    return v == null ? fallback : v;
  } catch { return fallback; }
}

/* The Nova learning record as LearnView keeps it in local storage,
   in the exact state shape buildCortexExport consumes. The profile
   bridge mirrors loadProfile in LearnView: XP earned before the
   profile record existed lives under the legacy key. */
export function readWorkspaceLearnState() {
  let profile = workspaceReadJSON(WORKSPACE_LEARN_KEYS.profile, null);
  if (!workspaceIsPlainObject(profile)) {
    let xp = 0;
    try { xp = parseInt(localStorage.getItem("cerebrum-learn-xp") || "0", 10) || 0; } catch { xp = 0; }
    profile = { xp, days: [], bridged: [], freezes: 2, freezeMilestone: 0, sparks: 0, loopDay: "", loop: null, reminderHour: null, leaguesOptIn: false };
  }
  const courses = workspaceReadJSON(WORKSPACE_LEARN_KEYS.courses, []);
  const claims = workspaceReadJSON(WORKSPACE_LEARN_KEYS.claims, {});
  const builtinProgress = workspaceReadJSON(WORKSPACE_LEARN_KEYS.progress, null);
  return {
    courses: Array.isArray(courses) ? courses : [],
    claims: workspaceIsPlainObject(claims) ? claims : {},
    profile,
    builtinProgress: workspaceIsPlainObject(builtinProgress) ? builtinProgress : { lessons: {}, lastPathId: "", lastLessonId: "" },
    sound: workspaceReadJSON(WORKSPACE_LEARN_KEYS.sound, false) === true,
  };
}

/* The Bench state as Nova keeps it in this browser, in the stored
   shapes themselves: sessions and reviews are JSON objects keyed by
   entry, read and days are JSON lists, and the last visit stamp is
   the raw number string the Bench writes, carried as it stands. */
export function readWorkspaceBenchState() {
  const sessions = workspaceReadJSON(WORKSPACE_BENCH_KEYS.sessions, {});
  const reviews = workspaceReadJSON(WORKSPACE_BENCH_KEYS.reviews, {});
  const read = workspaceReadJSON(WORKSPACE_BENCH_KEYS.read, []);
  const days = workspaceReadJSON(WORKSPACE_BENCH_KEYS.days, []);
  let lastVisit = "";
  try { lastVisit = localStorage.getItem(WORKSPACE_BENCH_KEYS.lastVisit) || ""; } catch { lastVisit = ""; }
  return {
    sessions: workspaceIsPlainObject(sessions) ? sessions : {},
    lastVisit: typeof lastVisit === "string" ? lastVisit : "",
    read: Array.isArray(read) ? read : [],
    reviews: workspaceIsPlainObject(reviews) ? reviews : {},
    days: Array.isArray(days) ? days : [],
  };
}

/* The step checker state as deriveStore.js keeps it in this
   browser: one document holding the working (doc, with its steps,
   scars, and per step history), the review ladder records for
   its broken steps, and the kept claim form beside them. Carried
   in the stored shape itself. Returns null when none of the
   three is held, so an export of a browser that never opened
   the checker carries no derive section. The claim form joined
   on 2026-12-30: it was the one part of the store export
   dropped and import then wiped, so a kept claim silently
   vanished on a round trip. */
export function readWorkspaceDeriveState() {
  const raw = workspaceReadJSON(WORKSPACE_DERIVE_KEY, null);
  if (!workspaceIsPlainObject(raw)) return null;
  const doc = workspaceIsPlainObject(raw.doc) && Array.isArray(raw.doc.steps) ? raw.doc : null;
  const ladder = workspaceIsPlainObject(raw.ladder) ? raw.ladder : {};
  const claimForm = workspaceIsPlainObject(raw.claimForm) ? {
    statement: typeof raw.claimForm.statement === "string" ? raw.claimForm.statement.slice(0, 4000) : "",
    justification: typeof raw.claimForm.justification === "string" ? raw.claimForm.justification.slice(0, 4000) : "",
    doi: typeof raw.claimForm.doi === "string" ? raw.claimForm.doi.slice(0, 300) : "",
    title: typeof raw.claimForm.title === "string" ? raw.claimForm.title.slice(0, 1000) : "",
  } : null;
  if (!doc && !Object.keys(ladder).length && !claimForm) return null;
  return { doc, ladder, claimForm };
}

/* The per DOI away reading position, bounded the way
   awayChanges.js bounds it: DOI shaped keys with a real stamp,
   at most 5000 of them, newest first. Anything else is dropped,
   never guessed at, and awayChanges reads the result through
   its own DOI rule when the Desk next checks. */
export function workspaceCheckedDois(raw) {
  const out = {};
  if (!workspaceIsPlainObject(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    const ms = Number(value);
    if (typeof key === "string" && key.length <= 300 && !/\s/.test(key)
        && Number.isFinite(ms) && ms > 0) {
      out[key] = Math.floor(ms);
    }
  }
  const entries = Object.entries(out);
  if (entries.length <= 5000) return out;
  entries.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(entries.slice(0, 5000));
}

/* The away news reading position as awayChanges.js keeps it in
   this browser: the last visit stamp and the ids of the evidence
   events already shown on the Desk. Carried in the stored shape
   itself. Returns null when the Desk was never visited, so an
   export of a browser that never opened it carries no away
   section. */
export function readWorkspaceAwayState() {
  const raw = workspaceReadJSON(WORKSPACE_AWAY_KEY, null);
  if (!workspaceIsPlainObject(raw)) return null;
  const lastVisitMs = Number(raw.lastVisitMs) || 0;
  const seenIds = Array.isArray(raw.seenIds) ? raw.seenIds.filter((n) => Number.isFinite(Number(n))).map(Number) : [];
  const checkedDois = workspaceCheckedDois(raw.checkedDois);
  const checkedSeeded = raw.checkedSeeded === true;
  if (!lastVisitMs && !seenIds.length && !checkedSeeded && !Object.keys(checkedDois).length) return null;
  return {
    lastVisitMs, seenIds,
    ...(checkedSeeded || Object.keys(checkedDois).length ? { checkedDois, checkedSeeded } : {}),
  };
}

/* Assemble the workspace document from its parts. Every store is
   written even when empty, so an import of this file replaces every
   store wholesale, empty ones included. The checker and away
   readers return null for an empty browser, so null here becomes
   the explicit empty section (2026-12-15): writing null planned as
   no section at all, and importing a genuine empty export onto a
   browser holding a working resurrected that working instead of
   clearing it. Files written before this carry null and still plan
   as absent, so old backups keep their old meaning. */
export function buildWorkspaceDocument(parts) {
  const p = workspaceIsPlainObject(parts) ? parts : {};
  const inbox = workspaceIsPlainObject(p.inbox) ? p.inbox : {};
  return {
    version: typeof p.version === "string" ? p.version : "",
    exported: typeof p.exported === "string" ? p.exported : "",
    saved: Array.isArray(p.saved) ? p.saved : [],
    history: Array.isArray(p.history) ? p.history : [],
    collections: Array.isArray(p.collections) ? p.collections : [],
    diagrams: Array.isArray(p.diagrams) ? p.diagrams : [],
    profile: workspaceIsPlainObject(p.profile) ? p.profile : {},
    inbox: {
      drafts: workspaceIsPlainObject(inbox.drafts) ? inbox.drafts : {},
      outbox: workspaceIsPlainObject(inbox.outbox) ? inbox.outbox : {},
    },
    nova: workspaceIsPlainObject(p.nova) ? p.nova : null,
    bench: workspaceIsPlainObject(p.bench) ? p.bench : null,
    derive: workspaceIsPlainObject(p.derive) ? p.derive : { doc: null, ladder: {}, claimForm: null },
    away: workspaceIsPlainObject(p.away) ? p.away : { lastVisitMs: 0, seenIds: [] },
    preferences: workspaceIsPlainObject(p.preferences) ? p.preferences : {},
  };
}

/* Validate an imported preferences object field by field, against
   the same enums the settings controls themselves write, and return
   the values to apply as plain values (booleans restored from the
   "1" and "0" the export writes). A field that is absent or fails
   its check is simply not in the result: that preference is left
   alone, never guessed at. */
export function planWorkspacePreferences(p) {
  const out = {};
  if (!workspaceIsPlainObject(p)) return out;
  const inSet = (v, set) => set.includes(v);
  const shortString = (v) => typeof v === "string" && v.length <= 500;
  if (shortString(p.paletteName)) out.paletteName = p.paletteName;
  if (shortString(p.accentName)) out.accentName = p.accentName;
  if (shortString(p.customAccent)) out.customAccent = p.customAccent;
  if (inSet(p.answerLength, ["short", "medium", "long"])) out.answerLength = p.answerLength;
  if (p.factCheck === "1" || p.factCheck === "0") out.factCheck = p.factCheck === "1";
  if (p.muted === "1" || p.muted === "0") out.muted = p.muted === "1";
  if (inSet(p.soundMode, ["pulse", "shimmer", "warm", "minimal"])) out.soundMode = p.soundMode;
  if (inSet(p.citationStyle, ["vancouver", "apa", "mla", "chicago", "bibtex"])) out.citationStyle = p.citationStyle;
  if (inSet(p.animationMode, ["off", "subtle", "cinematic"])) out.animationMode = p.animationMode;
  if (inSet(p.dataDensity, ["comfortable", "compact"])) out.dataDensity = p.dataDensity;
  if (typeof p.animSpeed === "number" && p.animSpeed >= 0.25 && p.animSpeed <= 4) out.animSpeed = p.animSpeed;
  if (p.highContrast === "1" || p.highContrast === "0") out.highContrast = p.highContrast === "1";
  if (inSet(p.fontSize, ["small", "medium", "large", "xlarge"])) out.fontSize = p.fontSize;
  if (p.reducedTransparency === "1" || p.reducedTransparency === "0") out.reducedTransparency = p.reducedTransparency === "1";
  if (p.autoplay === "1" || p.autoplay === "0") out.autoplay = p.autoplay === "1";
  if (p.dyslexicFont === "1" || p.dyslexicFont === "0") out.dyslexicFont = p.dyslexicFont === "1";
  if (inSet(p.lineSpacing, ["normal", "relaxed", "loose"])) out.lineSpacing = p.lineSpacing;
  if (p.focusHighlight === "1" || p.focusHighlight === "0") out.focusHighlight = p.focusHighlight === "1";
  if (typeof p.readingProfile === "string" && (p.readingProfile === "none" || READING_PROFILE_KEYS.includes(p.readingProfile))) out.readingProfile = p.readingProfile;
  if (p.typewriter === "1" || p.typewriter === "0") out.typewriter = p.typewriter === "1";
  if (workspaceIsPlainObject(p.notify)) { const n = { call: true, message: true, watch: true }; for (const k of ["call", "message", "watch"]) if (typeof p.notify[k] === "boolean") n[k] = p.notify[k]; out.notify = n; }
  if (typeof p.ttsVoice === "string" && p.ttsVoice && p.ttsVoice.length <= 500) out.ttsVoice = p.ttsVoice;
  return out;
}

/* Validate an imported bench section field by field, against the
   shapes the Bench stores keep. A field that is absent or fails its
   check is simply not in the result: that store is left alone,
   never guessed at. The last visit stamp is carried as the raw
   string the Bench writes; a number is accepted and written back
   in that same string shape. Returns null when no field survives,
   so a section holding nothing readable plans as no bench section
   at all. */
export function planWorkspaceBenchState(b) {
  if (!workspaceIsPlainObject(b)) return null;
  const out = {};
  /* Numeric fields (2026-12-16): a review record is arithmetic the
     Bench does later, step plus one, attempts plus one, dueAt
     compared to now. A record carrying step "x", attempts "y", and
     dueAt [] used to plan clean, read as due now, then persist
     step NaN and attempts "y1" after one answer, killing that
     entry ladder for good. A numeric field that is present must
     now be a finite number at or above zero, with a numeric string
     accepted and written back as the number it names, the same
     sane variant the last visit stamp already allows. A review
     field that is absent takes the zero the scheduler defaults a
     missing record to, so a partial record cannot turn attempts
     into NaN either. A field holding a record that fails is left
     out of the plan and named on plan.skipped by the caller, the
     field by field refusal the rest of this planner already uses,
     so one bad record never installs and never sinks the file. */
  const benchNumber = (v) => {
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
    if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0) return Number(v);
    return null;
  };
  const sessionOk = (rec) => {
    if (!workspaceIsPlainObject(rec)) return null;
    const copy = { ...rec };
    for (const field of ["openedAt", "answeredAt", "updatedAt"]) {
      if (rec[field] == null) continue;
      const n = benchNumber(rec[field]);
      if (n === null) return null;
      copy[field] = n;
    }
    if (rec.correct != null && typeof rec.correct !== "boolean") return null;
    return copy;
  };
  const reviewOk = (rec) => {
    if (!workspaceIsPlainObject(rec)) return null;
    const copy = { ...rec };
    for (const field of ["step", "attempts", "dueAt"]) {
      if (rec[field] == null) { copy[field] = 0; continue; }
      const n = benchNumber(rec[field]);
      if (n === null) return null;
      copy[field] = n;
    }
    if (rec.lastCorrect != null && typeof rec.lastCorrect !== "boolean") return null;
    return copy;
  };
  const recordMapOk = (map, check) => {
    const outMap = {};
    for (const [id, rec] of Object.entries(map)) {
      const checked = check(rec);
      if (!checked) return null;
      outMap[id] = checked;
    }
    return outMap;
  };
  /* Entry level check (2026-12-14): sessions and reviews are maps
     of records. A value that is not a plain object would be
     installed as a session or review the Bench then dereferences,
     so the section reports itself invalid and the import planner
     refuses the whole file. A container of the wrong type keeps
     the older field by field refusal above. */
  /* Count caps (2026-12-15): a hostile file could install a Bench
     store with hundreds of thousands of entries and freeze every
     later visit. The caps sit far above a real Bench, which holds
     one record per field note entry. An oversized field refuses
     the whole file, like a hostile entry already does. A field of
     the wrong type keeps the field by field refusal, and the
     import planner now reports it as skipped. */
  if (workspaceIsPlainObject(b.sessions)) {
    if (Object.keys(b.sessions).length > 10000) return { invalid: true };
    if (!Object.values(b.sessions).every(workspaceIsPlainObject)) return { invalid: true };
    const sessions = recordMapOk(b.sessions, sessionOk);
    if (sessions) out.sessions = sessions;
  }
  if (typeof b.lastVisit === "string" && (b.lastVisit === "" || Number.isFinite(Number(b.lastVisit)))) out.lastVisit = b.lastVisit;
  else if (typeof b.lastVisit === "number" && Number.isFinite(b.lastVisit)) out.lastVisit = String(b.lastVisit);
  if (Array.isArray(b.read)) {
    if (b.read.length > 10000) return { invalid: true };
    if (b.read.every((x) => typeof x === "string" && x.length <= 500)) out.read = b.read;
  }
  if (workspaceIsPlainObject(b.reviews)) {
    if (Object.keys(b.reviews).length > 10000) return { invalid: true };
    if (!Object.values(b.reviews).every(workspaceIsPlainObject)) return { invalid: true };
    const reviews = recordMapOk(b.reviews, reviewOk);
    if (reviews) out.reviews = reviews;
  }
  if (Array.isArray(b.days)) {
    if (b.days.length > 10000) return { invalid: true };
    if (b.days.every((x) => typeof x === "string" && x.length <= 500)) out.days = b.days;
  }
  return Object.keys(out).length ? out : null;
}

/* Validate a parsed workspace file into an import plan. Only the
   stores the file actually carries enter the plan, each checked to
   the shape its store keeps. A file carrying no recognizable store
   at all is refused outright: importing it would change nothing
   while announcing success. The Nova document is carried through
   as data; the caller validates it with parseCortexImport before
   anything is applied. */
export function planWorkspaceImport(data) {
  if (!workspaceIsPlainObject(data)) return { ok: false, error: "That file is not a Cerebrum workspace file. Nothing was imported." };
  /* Honest sections (2026-12-15): a section the file carries but
     cannot be read used to be dropped while the import announced
     success, leaving the old store standing beside the new ones.
     A present section of the wrong type now refuses the whole
     file, naming the section. Null still means the file does not
     carry that section, which is how older exports wrote an empty
     checker, away record, Bench, and Nova section. Subfields that
     are refused one by one, inside the Bench, inbox, and
     preferences sections, are collected on plan.skipped so the
     handler can say plainly what was left as it was. */
  const present = (k) => data[k] !== undefined && data[k] !== null;
  const damaged = (label) => ({ ok: false, error: "That file has a damaged " + label + " section. Nothing was imported." });
  const tooBig = (label) => ({ ok: false, error: "That file holds more " + label + " than Cerebrum can import. Nothing was imported." });
  const sectionKinds = [
    ["saved", "saved papers", Array.isArray], ["history", "history", Array.isArray],
    ["collections", "collections", Array.isArray], ["diagrams", "diagrams", Array.isArray],
    ["profile", "profile", workspaceIsPlainObject], ["inbox", "inbox", workspaceIsPlainObject],
    ["nova", "Nova progress", workspaceIsPlainObject], ["bench", "Bench", workspaceIsPlainObject],
    ["derive", "step checker", workspaceIsPlainObject], ["away", "away news", workspaceIsPlainObject],
    ["preferences", "preferences", workspaceIsPlainObject],
  ];
  for (const [key, label, kindOk] of sectionKinds) {
    if (present(key) && !kindOk(data[key])) return damaged(label);
  }
  /* Entry level validation (2026-12-14): checking only that each
     store is an array let a file like {"saved":[null]} install a
     null the Library dereferences on every visit, persisted. Each
     entry must now be a plain object, and the fields consumers
     render or call methods on must be strings when present. Only
     what prevents a crash is required, so a current export, which
     writes exactly these shapes, still imports unchanged. One bad
     entry refuses the whole file before anything is applied.
     Count and length caps (2026-12-15) sit far above the account
     limits the server already keeps, so a genuine export never
     meets them, while a hostile file with hundreds of thousands
     of entries or a megabyte title cannot plan ok and install a
     library that freezes every later visit. */
  const refuse = () => ({ ok: false, error: "That file is not a Cerebrum workspace file. Nothing was imported." });
  const stringsIfPresent = (o, keys, max) => keys.every((k) => o[k] == null || (typeof o[k] === "string" && o[k].length <= max));
  const idOk = (v) => (typeof v === "string" && v !== "" && v.length <= 500) || (typeof v === "number" && Number.isFinite(v));
  /* authorsFull and summary (2026-12-16): the export writes both
     as plain strings, and the citation writers tolerate a list of
     author names, so a string or a list of strings is accepted.
     Anything else used to plan clean and surface later as the
     literal text [object Object] in an Excel cell or a summary
     the Library renders as garbage. */
  const stringOrStringList = (v, max) => v == null
    || (typeof v === "string" && v.length <= max)
    || (Array.isArray(v) && v.length <= 1000 && v.every((x) => typeof x === "string" && x.length <= max));
  const savedOk = (s) => workspaceIsPlainObject(s)
    && stringsIfPresent(s, ["title", "authors", "journal", "url", "doi", "type"], 5000)
    && stringsIfPresent(s, ["abstract"], 50000)
    && stringOrStringList(s.authorsFull, 5000)
    && stringOrStringList(s.summary, 50000)
    && (s.year == null || typeof s.year === "string" || typeof s.year === "number")
    && (s.id == null || idOk(s.id))
    && (s.collectionId == null || idOk(s.collectionId));
  const historyOk = (h) => workspaceIsPlainObject(h)
    && stringsIfPresent(h, ["title"], 5000)
    && (h.id == null || idOk(h.id))
    && (h.turns == null || (Array.isArray(h.turns) && h.turns.length <= 1000
      && h.turns.every((t) => workspaceIsPlainObject(t) && stringsIfPresent(t, ["q", "title"], 50000))))
    && (h.allSources == null || (Array.isArray(h.allSources) && h.allSources.length <= 1000
      && h.allSources.every((t) => workspaceIsPlainObject(t) && stringsIfPresent(t, ["title"], 5000))));
  const collectionOk = (c) => workspaceIsPlainObject(c)
    && idOk(c.id)
    && stringsIfPresent(c, ["name"], 1000)
    && (c.paperKeys == null || (Array.isArray(c.paperKeys) && c.paperKeys.length <= 10000
      && c.paperKeys.every((k) => typeof k === "string" || typeof k === "number")));
  const diagramOk = (d) => workspaceIsPlainObject(d)
    && idOk(d.id)
    && stringsIfPresent(d, ["title"], 1000)
    && Array.isArray(d.nodes) && d.nodes.length <= 5000 && d.nodes.every(workspaceIsPlainObject)
    && (d.edges == null || (Array.isArray(d.edges) && d.edges.length <= 5000 && d.edges.every(workspaceIsPlainObject)))
    && (d.sources == null || (Array.isArray(d.sources) && d.sources.length <= 1000));
  const profileOk = (pr) => stringsIfPresent(pr, ["name", "handle", "username", "display_name", "displayName", "affiliation", "degree", "bio", "link_site", "link_orcid", "link_scholar"], 5000)
    && stringsIfPresent(pr, ["avatar_base64"], 1000000)
    && (pr.grad_year == null || typeof pr.grad_year === "string" || typeof pr.grad_year === "number")
    && (pr.interests == null || (Array.isArray(pr.interests) && pr.interests.length <= 1000 && pr.interests.every((x) => typeof x === "string" && x.length <= 1000)))
    && (pr.pinned == null || (Array.isArray(pr.pinned) && pr.pinned.length <= 1000 && pr.pinned.every((x) => typeof x === "string" && x.length <= 1000)));
  const plan = { ok: true };
  const skipped = [];
  if (present("saved")) {
    if (data.saved.length > 10000) return tooBig("saved papers");
    if (!data.saved.every(savedOk)) return refuse();
    plan.saved = data.saved;
  }
  if (present("history")) {
    if (data.history.length > 5000) return tooBig("history entries");
    if (!data.history.every(historyOk)) return refuse();
    plan.history = data.history;
  }
  if (present("collections")) {
    if (data.collections.length > 1000) return tooBig("collections");
    if (!data.collections.every(collectionOk)) return refuse();
    plan.collections = data.collections;
  }
  if (present("diagrams")) {
    if (data.diagrams.length > 1000) return tooBig("diagrams");
    if (!data.diagrams.every(diagramOk)) return refuse();
    plan.diagrams = data.diagrams;
  }
  if (present("profile")) {
    if (!profileOk(data.profile)) return refuse();
    plan.profile = data.profile;
  }
  if (present("inbox")) {
    const inbox = {};
    const drafts = data.inbox.drafts;
    if (drafts !== undefined && drafts !== null) {
      const draftsOk = workspaceIsPlainObject(drafts) && Object.keys(drafts).length <= 10000
        && Object.values(drafts).every((v) => typeof v === "string" && v.length <= 100000);
      if (draftsOk) inbox.drafts = drafts;
      else skipped.push("the inbox drafts");
    }
    const outbox = data.inbox.outbox;
    if (outbox !== undefined && outbox !== null) {
      /* The fields the consumer requires (2026-12-16): the inbox
         loader keeps an entry only when it carries a clientMsgId
         string and a text string, drops encrypted entries and
         duplicate ids, and drops an empty text with no readable
         attachment. This check used to look at a body field the
         export never writes, so an entry the loader would drop on
         sight still planned clean and the import announced success
         for unsent messages that vanished. The check now mirrors
         the loader, so what plans is what survives the load. */
      const attachmentOk = (a) => a == null || (workspaceIsPlainObject(a)
        && typeof a.kind === "string" && a.kind !== "" && a.kind.length <= 500
        && stringsIfPresent(a, ["title", "data", "url"], 100000));
      const entryOk = (e) => workspaceIsPlainObject(e)
        && typeof e.clientMsgId === "string" && e.clientMsgId !== "" && e.clientMsgId.length <= 500
        && typeof e.text === "string" && e.text.length <= 100000
        && !e.encrypted
        && attachmentOk(e.attachment)
        && (e.text !== "" || e.attachment != null);
      const threadOk = (threadId, entries) => threadId !== ""
        && threadId !== "__proto__" && threadId !== "constructor" && threadId !== "prototype"
        && Array.isArray(entries) && entries.length <= 1000
        && entries.every(entryOk)
        && new Set(entries.map((e) => e.clientMsgId)).size === entries.length;
      const outboxOk = workspaceIsPlainObject(outbox) && Object.keys(outbox).length <= 10000
        && Object.entries(outbox).every(([threadId, entries]) => threadOk(threadId, entries));
      if (outboxOk) inbox.outbox = outbox;
      else skipped.push("the inbox outbox");
    }
    if (Object.keys(inbox).length) plan.inbox = inbox;
  }
  if (present("nova")) plan.nova = data.nova;
  if (present("bench")) {
    const bench = planWorkspaceBenchState(data.bench);
    if (bench && bench.invalid) return damaged("Bench");
    if (bench) plan.bench = bench;
    const benchLabels = { sessions: "the Bench sessions", lastVisit: "the Bench last visit", read: "the Bench read marks", reviews: "the Bench reviews", days: "the Bench days" };
    let benchSkipped = false;
    for (const field of Object.keys(benchLabels)) {
      if (data.bench[field] !== undefined && data.bench[field] !== null && !(bench && field in bench)) {
        skipped.push(benchLabels[field]);
        benchSkipped = true;
      }
    }
    if (!bench && !benchSkipped) skipped.push("the Bench section");
  }
  if (present("derive")) {
    const derive = planWorkspaceDeriveState(data.derive);
    if (!derive || derive.invalid) return damaged("step checker");
    plan.derive = derive;
  }
  /* The away section plans through its own validator when one is
     in scope; contexts that lift this planner without it (older
     test harnesses) simply leave the section unplanned, the same
     as a file that carries no away section at all. */
  if (present("away") && typeof planWorkspaceAwayState === "function") {
    const away = planWorkspaceAwayState(data.away);
    if (!away) return damaged("away news");
    plan.away = away;
  }
  if (present("preferences")) {
    plan.preferences = planWorkspacePreferences(data.preferences);
    const prefLabels = {
      paletteName: "the palette preference", accentName: "the accent preference",
      customAccent: "the custom accent preference", answerLength: "the answer length preference",
      factCheck: "the fact check preference", muted: "the sound preference",
      soundMode: "the sound mode preference", citationStyle: "the citation style preference",
      animationMode: "the animation preference", dataDensity: "the density preference",
      animSpeed: "the animation speed preference", highContrast: "the contrast preference",
      fontSize: "the font size preference", reducedTransparency: "the transparency preference",
      autoplay: "the autoplay preference", dyslexicFont: "the reading font preference",
      lineSpacing: "the line spacing preference", focusHighlight: "the focus highlight preference",
      readingProfile: "the reading profile preference", typewriter: "the typewriter preference",
      notify: "the notification preference", ttsVoice: "the voice preference",
    };
    for (const key of Object.keys(data.preferences)) {
      if (key in plan.preferences) continue;
      if (key === "ttsVoice" && data.preferences[key] === "") continue;
      const label = prefLabels[key] || "a preference";
      if (!skipped.includes(label)) skipped.push(label);
    }
  }
  if (skipped.length) plan.skipped = skipped;
  /* A file carrying only an empty profile or preferences that all
     failed validation would change nothing while announcing
     success (2026-12-15). Those two sections count only when they
     hold a value. An empty list store still counts: replacing the
     library with an empty one is a real change the file asked for.
     An empty checker or away section counts too: clearing that
     target is the change the file asked for. */
  const stores = ["saved", "history", "collections", "diagrams", "inbox", "nova", "bench", "derive", "away"];
  const meaningful = stores.some((k) => k in plan)
    || (plan.profile && Object.keys(plan.profile).length > 0)
    || (plan.preferences && Object.keys(plan.preferences).length > 0);
  if (!meaningful) return { ok: false, error: "That file does not look like a Cerebrum workspace file. Nothing was imported." };
  return plan;
}

/* Write a planned bench section to its five stores, all of it or
   none of it, the same transaction shape applyCortexImport uses:
   the prior value of every key is snapshotted first, each write is
   read back, and any failure restores every key, so a half written
   Bench is never reported as imported. Only the stores the section
   carries are written; a store it does not carry is left exactly
   as it stands. Storage is any localStorage shaped object, which
   keeps the transaction testable without a DOM. */
export function applyWorkspaceBenchState(bench, storage) {
  const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store || typeof store.getItem !== "function" || typeof store.setItem !== "function") {
    return { ok: false, error: "This browser would not store the import. Nothing was imported." };
  }
  if (!workspaceIsPlainObject(bench)) return { ok: true };
  const entries = [];
  if (workspaceIsPlainObject(bench.sessions)) entries.push([WORKSPACE_BENCH_KEYS.sessions, JSON.stringify(bench.sessions)]);
  if (typeof bench.lastVisit === "string") entries.push([WORKSPACE_BENCH_KEYS.lastVisit, bench.lastVisit]);
  if (Array.isArray(bench.read)) entries.push([WORKSPACE_BENCH_KEYS.read, JSON.stringify(bench.read)]);
  if (workspaceIsPlainObject(bench.reviews)) entries.push([WORKSPACE_BENCH_KEYS.reviews, JSON.stringify(bench.reviews)]);
  if (Array.isArray(bench.days)) entries.push([WORKSPACE_BENCH_KEYS.days, JSON.stringify(bench.days)]);
  let prior;
  try { prior = entries.map(([key]) => [key, store.getItem(key)]); }
  catch { return { ok: false, error: "This browser would not store the import. Nothing was imported." }; }
  const rollback = () => {
    for (const [key, raw] of prior) {
      try {
        if (raw == null) { if (typeof store.removeItem === "function") store.removeItem(key); }
        else store.setItem(key, raw);
      } catch { /* rollback is best effort; the failure is reported either way */ }
    }
  };
  for (const [key, raw] of entries) {
    try {
      store.setItem(key, raw);
      if (store.getItem(key) !== raw) throw new Error("stored value did not read back");
    } catch {
      rollback();
      return { ok: false, error: "The Bench part of the import could not be fully saved in this browser, so none of it was changed. Your existing Bench progress is untouched." };
    }
  }
  return { ok: true };
}

/* Remove The Bench's five stores outright (2026-11-17). Clear
   everything promises the Bench goes with the rest, but Bench
   state is written straight to localStorage by bench.js and
   FieldNotesView, outside the sessions, saved, and history
   setters the clear handler drives, so the handler calls this
   alongside them; before this, the clear left every Bench store
   standing. Removal is per key: a storage that refuses one key
   must not stop the rest of the clear, and the refused keys are
   returned so the dialog can say what is still standing. Storage
   is any localStorage shaped object, like applyWorkspaceBenchState. */
export function clearWorkspaceBenchState(storage) {
  const keys = Object.values(WORKSPACE_BENCH_KEYS);
  const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store || typeof store.removeItem !== "function") return keys.slice();
  const failed = [];
  for (const key of keys) {
    try {
      store.removeItem(key);
      if (typeof store.getItem === "function" && store.getItem(key) != null) failed.push(key);
    } catch { failed.push(key); }
  }
  return failed;
}

/* Validate an imported derive section against the shape
   deriveStore.js keeps: a working document with a steps array, or
   no working, beside a ladder of records. Anything else in the
   section is not guessed at. Returns null when nothing readable
   survives, so the section plans as absent. */
export function planWorkspaceDeriveState(d) {
  if (!workspaceIsPlainObject(d)) return null;
  /* Entry level validation (2026-12-14): the surface renders the
     title as a child and statements as input values, so an object
     title crashed every checker open and an object statement
     printed as garbage, with no cap on step count or length. A
     section whose entries are hostile reports itself invalid and
     the import planner refuses the whole file. A section with no
     readable working at all keeps planning as absent, as before.
     The caps sit far above a real working: stored steps always
     carry a string statement, and the checker endpoint itself
     reads at most 4000 characters of one. */
  const stringsIfPresent = (o, keys) => keys.every((k) => o[k] == null || typeof o[k] === "string");
  const stepOk = (st) => workspaceIsPlainObject(st)
    && typeof st.statement === "string" && st.statement.length <= 4000
    && stringsIfPresent(st, ["id", "kind", "title", "lastState", "lastReason", "lastFault", "inheritedFrom"])
    && (st.justification == null || (typeof st.justification === "string" && st.justification.length <= 4000))
    && (st.source == null || (workspaceIsPlainObject(st.source) && stringsIfPresent(st.source, ["doi", "title"])))
    && (st.restsOn == null || (Array.isArray(st.restsOn) && st.restsOn.every((x) => typeof x === "string")))
    && (st.history == null || (Array.isArray(st.history) && st.history.every(workspaceIsPlainObject)));
  /* A doc that is present but unreadable, or a ladder of the wrong
     type, makes the whole section unreadable (2026-12-15). Planning
     the readable half silently dropped the working while the
     import announced success. An explicitly empty section is the
     opposite case: it plans as a clear, so importing an empty
     export removes the target working instead of resurrecting it. */
  if (d.doc != null && !(workspaceIsPlainObject(d.doc) && Array.isArray(d.doc.steps))) return null;
  if (d.ladder != null && !workspaceIsPlainObject(d.ladder)) return null;
  /* The claim form is held to its stored shape: four text fields
     at the surface caps. An object in a text field would reach
     the surface as an input value, so the file is refused whole.
     A file written before the form joined the document carries
     no claimForm field at all; that absence plans as no opinion,
     and the apply step keeps the form already in this browser
     instead of wiping it for a field the file never carried. */
  let claimForm;
  if ("claimForm" in d) {
    if (d.claimForm == null) claimForm = null;
    else if (!workspaceIsPlainObject(d.claimForm)
      || !(d.claimForm.statement == null || (typeof d.claimForm.statement === "string" && d.claimForm.statement.length <= 4000))
      || !(d.claimForm.justification == null || (typeof d.claimForm.justification === "string" && d.claimForm.justification.length <= 4000))
      || !(d.claimForm.doi == null || (typeof d.claimForm.doi === "string" && d.claimForm.doi.length <= 300))
      || !(d.claimForm.title == null || (typeof d.claimForm.title === "string" && d.claimForm.title.length <= 1000))) {
      return { invalid: true };
    } else claimForm = {
      statement: d.claimForm.statement || "",
      justification: d.claimForm.justification || "",
      doi: d.claimForm.doi || "",
      title: d.claimForm.title || "",
    };
  }
  const doc = workspaceIsPlainObject(d.doc) && Array.isArray(d.doc.steps) ? d.doc : null;
  if (doc) {
    const docOk = stringsIfPresent(doc, ["id", "form"])
      && (doc.title == null || (typeof doc.title === "string" && doc.title.length <= 1000))
      && (doc.prompt == null || (typeof doc.prompt === "string" && doc.prompt.length <= 4000))
      && doc.steps.length <= 200 && doc.steps.every(stepOk)
      && (doc.scars == null || Array.isArray(doc.scars))
      && (doc.disputes == null || Array.isArray(doc.disputes))
      && (doc.seedStatements == null || (Array.isArray(doc.seedStatements) && doc.seedStatements.every((x) => typeof x === "string")));
    if (!docOk) return { invalid: true };
  }
  const ladder = workspaceIsPlainObject(d.ladder) ? d.ladder : {};
  if (Object.keys(ladder).length > 1000) return { invalid: true };
  if (!Object.values(ladder).every(workspaceIsPlainObject)) return { invalid: true };
  return claimForm === undefined ? { doc, ladder } : { doc, ladder, claimForm };
}

/* Write a planned derive section to its one store, with the same
   snapshot and read back discipline as the Bench transaction: a
   write that does not read back restores the prior value, so a
   half written checker state is never reported as imported. */
export function applyWorkspaceDeriveState(derive, storage) {
  const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store || typeof store.getItem !== "function" || typeof store.setItem !== "function") {
    return { ok: false, error: "This browser would not store the import. Nothing was imported." };
  }
  if (!workspaceIsPlainObject(derive)) return { ok: true };
  let prior;
  try { prior = store.getItem(WORKSPACE_DERIVE_KEY); }
  catch { return { ok: false, error: "This browser would not store the import. Nothing was imported." }; }
  /* A plan with no claimForm field came from a file written
     before the form joined the document. Keep the form already
     stored here rather than wiping it for a field the file
     never carried. A plan carrying claimForm null is the
     explicit empty section and clears it. */
  let claimForm = derive.claimForm;
  if (!("claimForm" in derive)) {
    try {
      const held = prior ? JSON.parse(prior) : null;
      claimForm = held && workspaceIsPlainObject(held.claimForm) ? {
        statement: typeof held.claimForm.statement === "string" ? held.claimForm.statement.slice(0, 4000) : "",
        justification: typeof held.claimForm.justification === "string" ? held.claimForm.justification.slice(0, 4000) : "",
        doi: typeof held.claimForm.doi === "string" ? held.claimForm.doi.slice(0, 300) : "",
        title: typeof held.claimForm.title === "string" ? held.claimForm.title.slice(0, 1000) : "",
      } : null;
    } catch { claimForm = null; }
  }
  const raw = JSON.stringify({ doc: derive.doc || null, ladder: derive.ladder || {}, claimForm: claimForm || null });
  try {
    store.setItem(WORKSPACE_DERIVE_KEY, raw);
    if (store.getItem(WORKSPACE_DERIVE_KEY) !== raw) throw new Error("stored value did not read back");
  } catch {
    try {
      if (prior == null) { if (typeof store.removeItem === "function") store.removeItem(WORKSPACE_DERIVE_KEY); }
      else store.setItem(WORKSPACE_DERIVE_KEY, prior);
    } catch { /* rollback is best effort; the failure is reported either way */ }
    return { ok: false, error: "The step checker part of the import could not be saved in this browser, so it was not changed. Your existing working is untouched." };
  }
  return { ok: true };
}

/* Remove the step checker store outright, beside the Bench clear:
   Clear everything promises the working goes with the rest, but
   the derive store is written straight to localStorage by
   deriveStore.js, outside the setters the clear handler drives. */
export function clearWorkspaceDeriveState(storage) {
  /* The desk worked example's dispute record is the checker
     family's other local record; it clears with the working. */
  const keys = [WORKSPACE_DERIVE_KEY, "cerebrum-desk-example-disputed"];
  const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store || typeof store.removeItem !== "function") return keys.slice();
  const failed = [];
  for (const key of keys) {
    try {
      store.removeItem(key);
      if (typeof store.getItem === "function" && store.getItem(key) != null) failed.push(key);
    } catch { failed.push(key); }
  }
  return failed;
}

/* Validate an imported away section against the shape
   awayChanges.js keeps: a last visit stamp and the list of event
   ids already shown. Anything else in the section is not guessed
   at. Returns null when nothing readable survives, so the
   section plans as absent. */
export function planWorkspaceAwayState(d) {
  if (!workspaceIsPlainObject(d)) return null;
  /* An explicitly empty section plans as a clear (2026-12-15), the
     same as the checker section, so an empty export removes the
     target reading position. A section carrying seen ids with no
     readable stamp, a stamp that is not a number, or a seen list
     of the wrong type is unreadable and plans as absent, which the
     import planner now refuses instead of dropping silently. */
  if (d.seenIds != null && !Array.isArray(d.seenIds)) return null;
  if (Array.isArray(d.seenIds) && d.seenIds.length > 10000) return null;
  if (d.checkedDois != null && !workspaceIsPlainObject(d.checkedDois)) return null;
  if (workspaceIsPlainObject(d.checkedDois) && Object.keys(d.checkedDois).length > 10000) return null;
  const hasStamp = d.lastVisitMs != null && d.lastVisitMs !== "";
  const checkedDois = workspaceCheckedDois(d.checkedDois);
  const checkedSeeded = d.checkedSeeded === true;
  const checkedPart = checkedSeeded || Object.keys(checkedDois).length
    ? { checkedDois, checkedSeeded }
    : {};
  if (!hasStamp) {
    return (!Array.isArray(d.seenIds) || !d.seenIds.length)
      ? { lastVisitMs: 0, seenIds: [], ...checkedPart }
      : null;
  }
  const lastVisitMs = Number(d.lastVisitMs);
  if (!Number.isFinite(lastVisitMs) || lastVisitMs < 0) return null;
  const seenIds = Array.isArray(d.seenIds)
    ? d.seenIds.filter((n) => Number.isFinite(Number(n))).map(Number).slice(-500)
    : [];
  return { lastVisitMs: Math.floor(lastVisitMs), seenIds, ...checkedPart };
}

/* Write a planned away section to its one store, with the same
   snapshot and read back discipline as the derive transaction:
   a write that does not read back restores the prior value. */
export function applyWorkspaceAwayState(away, storage) {
  const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store || typeof store.getItem !== "function" || typeof store.setItem !== "function") {
    return { ok: false, error: "This browser would not store the import. Nothing was imported." };
  }
  if (!workspaceIsPlainObject(away)) return { ok: true };
  const checkedDois = workspaceCheckedDois(away.checkedDois);
  const checkedSeeded = away.checkedSeeded === true;
  const raw = JSON.stringify({
    lastVisitMs: Number(away.lastVisitMs) || 0,
    seenIds: Array.isArray(away.seenIds) ? away.seenIds : [],
    ...(checkedSeeded || Object.keys(checkedDois).length ? { checkedDois, checkedSeeded } : {}),
  });
  let prior;
  try { prior = store.getItem(WORKSPACE_AWAY_KEY); }
  catch { return { ok: false, error: "This browser would not store the import. Nothing was imported." }; }
  try {
    store.setItem(WORKSPACE_AWAY_KEY, raw);
    if (store.getItem(WORKSPACE_AWAY_KEY) !== raw) throw new Error("stored value did not read back");
  } catch {
    try {
      if (prior == null) { if (typeof store.removeItem === "function") store.removeItem(WORKSPACE_AWAY_KEY); }
      else store.setItem(WORKSPACE_AWAY_KEY, prior);
    } catch { /* rollback is best effort; the failure is reported either way */ }
    return { ok: false, error: "The away news part of the import could not be saved in this browser, so it was not changed. Your existing reading position is untouched." };
  }
  return { ok: true };
}

/* Remove the away news reading position outright, beside the
   derive clear: Clear everything promises the record of what
   was already shown goes with the rest, or the Desk would greet
   a cleared workspace as a returning reader who had seen news
   they never saw. */
export function clearWorkspaceAwayState(storage) {
  const keys = [WORKSPACE_AWAY_KEY];
  const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store || typeof store.removeItem !== "function") return keys.slice();
  const failed = [];
  for (const key of keys) {
    try {
      store.removeItem(key);
      if (typeof store.getItem === "function" && store.getItem(key) != null) failed.push(key);
    } catch { failed.push(key); }
  }
  return failed;
}

/* The largest workspace file import will read (2026-12-15). A real
   export is bounded by what this browser and the account hold, far
   under this. The cap exists so a huge wrong file is refused with
   plain words instead of freezing the tab while it is read whole. */
export const WORKSPACE_IMPORT_MAX_BYTES = 50 * 1024 * 1024;

/* Apply every storage section of an import plan as one transaction
   (2026-12-15). Each section apply was already all or nothing for
   its own keys, but the handler ran the library setters and the
   inbox writes first, so a Bench refusal arrived after the library
   had already been replaced while its copy claimed nothing had
   changed, and an inbox write failure was only logged before the
   success toast. Now the prior value of every key any section can
   touch is snapshotted first, the sections run in one place, and
   any refusal restores the snapshot, so the refusal copy is true
   for the whole file. The caller runs the state setters only after
   this returns ok, so a refused import changes nothing at all.
   Storage is any localStorage shaped object. */
export function applyWorkspaceStorageSections(plan, novaState, storage) {
  const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store || typeof store.getItem !== "function" || typeof store.setItem !== "function") {
    return { ok: false, error: "This browser would not store the import. Nothing was imported." };
  }
  const keys = [
    WORKSPACE_INBOX_DRAFTS_KEY, WORKSPACE_INBOX_OUTBOX_KEY,
    ...Object.values(WORKSPACE_LEARN_KEYS),
    ...Object.values(WORKSPACE_BENCH_KEYS),
    WORKSPACE_DERIVE_KEY, WORKSPACE_AWAY_KEY,
  ];
  let prior;
  try { prior = keys.map((key) => [key, store.getItem(key)]); }
  catch { return { ok: false, error: "This browser would not store the import. Nothing was imported." }; }
  const rollback = () => {
    for (const [key, raw] of prior) {
      try {
        if (raw == null) { if (typeof store.removeItem === "function") store.removeItem(key); }
        else store.setItem(key, raw);
      } catch { /* rollback is best effort; the failure is reported either way */ }
    }
  };
  const fail = (error) => { rollback(); return { ok: false, error }; };
  if (plan.inbox) {
    const inboxEntries = [];
    if (plan.inbox.drafts) inboxEntries.push([WORKSPACE_INBOX_DRAFTS_KEY, JSON.stringify(plan.inbox.drafts)]);
    if (plan.inbox.outbox) inboxEntries.push([WORKSPACE_INBOX_OUTBOX_KEY, JSON.stringify(plan.inbox.outbox)]);
    for (const [key, raw] of inboxEntries) {
      try {
        store.setItem(key, raw);
        if (store.getItem(key) !== raw) throw new Error("stored value did not read back");
      } catch {
        return fail("Part of that file could not be saved in this browser. Nothing was imported.");
      }
    }
  }
  if (novaState) {
    const appliedNova = applyCortexImport(novaState, store);
    if (!appliedNova.ok) return fail(appliedNova.error);
  }
  if (plan.bench) {
    const appliedBench = applyWorkspaceBenchState(plan.bench, store);
    if (!appliedBench.ok) return fail(appliedBench.error);
  }
  if (plan.derive) {
    const appliedDerive = applyWorkspaceDeriveState(plan.derive, store);
    if (!appliedDerive.ok) return fail(appliedDerive.error);
  }
  if (plan.away) {
    const appliedAway = applyWorkspaceAwayState(plan.away, store);
    if (!appliedAway.ok) return fail(appliedAway.error);
  }
  return { ok: true };
}

/* Remove the local records Clear everything used to leave standing
   unnamed (2026-12-15): inbox drafts and the unsent outbox, the
   unsent question draft, and the retired Learn record export still
   read back after a clear, legacy XP key included. All of these
   live only in this browser, proven by their writers in inbox.jsx,
   CerebrumApp.jsx, and LearnView.jsx. Diagrams and the profile
   sync to the account, so they are not touched here; the dialog
   names them as kept instead. Refused keys are returned, per key. */
export function clearWorkspaceLocalRecords(storage) {
  const keys = [
    WORKSPACE_INBOX_DRAFTS_KEY, WORKSPACE_INBOX_OUTBOX_KEY,
    "cb_composer_draft_v1",
    ...Object.values(WORKSPACE_LEARN_KEYS),
    "cerebrum-learn-xp",
    /* What Nova remembers about the reader in this browser
       (2026-12-16): her quirks memory of visits and pokes, the
       tips already seen, and the tour stamp. None of the three
       was named here, so Clear everything left her remembering
       the reader while the dialog said her progress goes.
       The last visit stamp and the egg store joined them on
       2026-12-18 (lane D item L1): the return greeting still
       knew the gap since the last visit after a clear, and the
       egg still remembered its dismissals and cooldown, under
       dialog copy that says what Nova remembers about your
       visits goes too. The egg session key is not here on
       purpose: it lives in sessionStorage, holds only a random
       id for the open tab, and dies when the tab closes, so it
       carries no visit memory for this clear to remove. */
    "cerebrum-learn2-quirks", "cerebrum-learn2-seentips", "cerebrum-nova-tour-v2",
    "cerebrum-learn2-lastvisit", "cerebrum-novaegg",
    /* Search and library residue (2026-12-30): the zero result
       log holds the words of questions that found nothing, and
       the export log holds what was exported and when. Both sat
       outside every clear list while the dialog promised search
       history and the library go. The corrupt backups of the
       saved and history stores go with them for the same reason:
       unreadable is still the reader writing. Collections,
       diagrams, and the profile are kept by the dialog, so
       their backups stay with the stores they belong to. */
    "cb_zero_results", "cb_export_log_v1",
    "cb_saved.corrupt", "cb_history.corrupt",
  ];
  const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store || typeof store.removeItem !== "function") return keys.slice();
  const failed = [];
  for (const key of keys) {
    try {
      store.removeItem(key);
      if (typeof store.getItem === "function" && store.getItem(key) != null) failed.push(key);
    } catch { failed.push(key); }
  }
  return failed;
}

/* Clear the documents opened in this browser, beside the records
   above (2026-12-15). The shelf lives in one localStorage store
   written by docReader.js, and Clear everything used to leave it
   standing while the dialog promised documents were kept. It must
   go through clearDocStore, never removeItem on the shelf key:
   clearDocStore tombstones every document, so a stale tab saving
   its old snapshot afterwards cannot bring the shelf back, where
   removing the key would let that save resurrect it whole. A
   refused clear returns the shelf key so the failure copy below
   can name it. The
   clear function is a parameter only so tests can refuse it. */
export function clearWorkspaceDocuments(clearDocuments) {
  const clear = typeof clearDocuments === "function" ? clearDocuments : clearDocStore;
  try {
    return clear() ? [] : [DOCMODE_STORE_KEY];
  } catch {
    return [DOCMODE_STORE_KEY];
  }
}

/* Plain words for a clear this browser partly refused (2026-12-15).
   The helpers above used to swallow every removeItem failure and
   the dialog toasted Cleared either way, so records the person
   asked to remove could still be standing under a success message.
   Returns null when nothing failed, so the handler keeps its
   success toast for a clear that really cleared. */
export function clearEverythingFailureCopy(failedKeys) {
  if (!Array.isArray(failedKeys) || !failedKeys.length) return null;
  const has = (pred) => failedKeys.some(pred);
  const parts = [];
  if (has((k) => Object.values(WORKSPACE_BENCH_KEYS).includes(k))) parts.push("your Bench sessions and reviews");
  if (has((k) => k === WORKSPACE_DERIVE_KEY || k === "cerebrum-desk-example-disputed")) parts.push("your step checker workings");
  if (has((k) => k === WORKSPACE_AWAY_KEY)) parts.push("your away news record");
  if (has((k) => [WORKSPACE_INBOX_DRAFTS_KEY, WORKSPACE_INBOX_OUTBOX_KEY, "cb_composer_draft_v1"].includes(k))) parts.push("your inbox drafts and unsent writing");
  if (has((k) => Object.values(WORKSPACE_LEARN_KEYS).includes(k) || k === "cerebrum-learn-xp")) parts.push("your old Nova learning record");
  if (has((k) => ["cerebrum-learn2-quirks", "cerebrum-learn2-seentips", "cerebrum-nova-tour-v2", "cerebrum-learn2-lastvisit", "cerebrum-novaegg"].includes(k))) parts.push("what Nova remembers about your visits");
  if (has((k) => k === "cb_docmode_docs_v1")) parts.push("your documents");
  if (has((k) => ["cb_zero_results", "cb_export_log_v1", "cb_saved.corrupt", "cb_history.corrupt"].includes(k))) parts.push("your search record and export log in this browser");
  if (!parts.length) parts.push("some records in this browser");
  const list = parts.length === 1 ? parts[0] : parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1];
  return "Cleared what this browser allowed. It would not remove " + list + ". That part is still here, so try clearing again.";
}

function SettingsView({ P, accent, at, S, PALETTES, ACCENTS, paletteName, setPaletteName, accentName, setAccentName, customAccent, setCustomAccent, answerLength, setAnswerLength, factCheck, setFactCheck, typewriter, setTypewriter, muted, setMuted, soundMode, setSoundMode, animationMode, setAnimationMode, animSpeed, setAnimSpeed, sfx, setSessions, setSaved, saved, history, setHistory, onClearHistory, highContrast, setHighContrast, fontSize, setFontSize, reducedTransparency, setReducedTransparency, autoplay, setAutoplay, dyslexicFont, setDyslexicFont, lineSpacing, setLineSpacing, focusHighlight, setFocusHighlight, citationStyle, setCitationStyle, readingProfile, setReadingProfile, user, onSignOut, onAccountDeleted, onOpenAuth, initialTab, onTabChange, close, dataDensity, setDataDensity, collections, setCollections, flowcharts, setFlowcharts, profile, setProfile, vaultCtl, proStatus, onOpenPro, onProChanged, onRegisterPasskey }) {
  const isMobile = useIsMobile();
  const [tab, setTab] = useState(initialTab || "account");
  // 2026-12-07 (Wave 2, L7): the app shell times the passkey card
  // off which Settings section is on screen, so report the tab up
  // and clear it when Settings closes.
  useEffect(() => { if (onTabChange) onTabChange(tab); }, [tab, onTabChange]);
  useEffect(() => () => { if (onTabChange) onTabChange(null); }, [onTabChange]);
  // Wave 3 — the three destructive confirmations used to be inline
  // expanders inside their rows (Delete/Cancel pairs that shifted the
  // whole list down and broke the one-row-one-action anatomy). They are
  // real Dialog sheets now, opened from quiet label rows.
  const [clearOpen, setClearOpen] = useState(false);
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // Commit 67
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState("");
  const highlightTimer = useRef(null);
  const [notify, setNotify] = useState(() => notifyPref());
  /* Apply a validated workspace preferences plan (planWorkspace
     Preferences above). Each field present in the plan is applied
     through the same setter the matching control uses. The dyslexic
     font also runs the font loader, the same path the manual toggle
     takes: setting the state alone would leave an imported profile
     showing the font on while the font itself never loads until
     some later manual toggle (2026-11-06 coordination note from
     the settings debug lane). */
  const applyWorkspacePreferences = (prefs) => {
    if (!prefs) return;
    if (prefs.paletteName !== undefined) setPaletteName(prefs.paletteName);
    if (prefs.accentName !== undefined) setAccentName(prefs.accentName);
    if (prefs.customAccent !== undefined) setCustomAccent(prefs.customAccent);
    if (prefs.answerLength !== undefined) setAnswerLength(prefs.answerLength);
    if (prefs.factCheck !== undefined) setFactCheck(prefs.factCheck);
    if (prefs.muted !== undefined) setMuted(prefs.muted);
    if (prefs.soundMode !== undefined) setSoundMode(prefs.soundMode);
    if (prefs.citationStyle !== undefined) setCitationStyle(prefs.citationStyle);
    if (prefs.animationMode !== undefined) setAnimationMode(prefs.animationMode);
    if (prefs.dataDensity !== undefined) setDataDensity(prefs.dataDensity);
    if (prefs.animSpeed !== undefined) setAnimSpeed(prefs.animSpeed);
    if (prefs.highContrast !== undefined) setHighContrast(prefs.highContrast);
    if (prefs.fontSize !== undefined) setFontSize(prefs.fontSize);
    if (prefs.reducedTransparency !== undefined) setReducedTransparency(prefs.reducedTransparency);
    if (prefs.autoplay !== undefined) setAutoplay(prefs.autoplay);
    if (prefs.dyslexicFont !== undefined) { if (prefs.dyslexicFont) ensureDyslexicFont(); setDyslexicFont(prefs.dyslexicFont); }
    if (prefs.lineSpacing !== undefined) setLineSpacing(prefs.lineSpacing);
    if (prefs.focusHighlight !== undefined) setFocusHighlight(prefs.focusHighlight);
    if (prefs.readingProfile !== undefined) setReadingProfile(prefs.readingProfile);
    if (prefs.typewriter !== undefined) setTypewriter(prefs.typewriter);
    if (prefs.notify !== undefined) { setNotify(prefs.notify); setNotifyPref(prefs.notify); }
    if (prefs.ttsVoice !== undefined) { try { localStorage.setItem("cb_tts_voice", prefs.ttsVoice); } catch (cbErr) { console.error("[Cerebrum] settings.jsx applyWorkspacePreferences: localStorage.setItem('cb_tts_voice', prefs.ttsVoice); }:", cbErr); } }
  };
  const [notifPerm, setNotifPerm] = useState(() => {
    try { return "Notification" in window ? Notification.permission : "unsupported"; } catch { return "unsupported"; }
  });
  // Web Push (background notifications) — the Notification API above only
  // fires while a tab is open. PushManager + the service worker wake a
  // closed browser. "unknown" until we check the service worker.
  const [pushState, setPushState] = useState("unknown"); // unknown|unsupported|off|on|working
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        if (!("serviceWorker" in navigator) || !("PushManager" in window)) { if (!dead) setPushState("unsupported"); return; }
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (!dead) setPushState(sub ? "on" : "off");
      } catch { if (!dead) setPushState("unsupported"); }
    })();
    return () => { dead = true; };
  }, []);
  const setPushEnabled = async (enable) => {
    setPushState("working");
    try {
      const reg = await navigator.serviceWorker.ready;
      if (enable) {
        // Subscribe with the server's own key, fetched live. This used a
        // copy hardcoded in this file; if the server key ever differed,
        // the subscription was created under the wrong key and every
        // push failed silently at the push service. An existing
        // subscription made under a different key is rotated out first,
        // because PushManager will otherwise hand it straight back.
        let serverKey = VAPID_PUBLIC_KEY;
        try {
          const cfgRes = await fetch("/api/push/config");
          if (cfgRes.ok) {
            const cfg = await cfgRes.json().catch(() => null);
            if (cfg && typeof cfg.publicKey === "string" && cfg.publicKey.length > 40) serverKey = cfg.publicKey;
          }
        } catch { /* fall back to the bundled copy */ }
        const desiredKey = urlBase64ToUint8Array(serverKey);
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          const current = existing.options && existing.options.applicationServerKey
            ? new Uint8Array(existing.options.applicationServerKey) : null;
          const mismatch = !current || current.length !== desiredKey.length || current.some((b, i) => b !== desiredKey[i]);
          if (mismatch) { try { await existing.unsubscribe(); } catch { /* noop */ } }
        }
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: desiredKey,
        });
        const res = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subscription: sub.toJSON() }),
        });
        if (!res.ok) {
          try { await sub.unsubscribe(); } catch { /* noop */ }
          throw new Error("server rejected the subscription");
        }
        setPushState("on");
        toast("Background notifications on. Calls and messages will reach you with the tab closed.");
      } else {
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          const endpoint = sub.endpoint;
          try { await sub.unsubscribe(); } catch { /* noop */ }
          try {
            await fetch("/api/push/unsubscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ endpoint }),
            });
          } catch { /* server cleanup is best-effort */ }
        } else {
          // No local subscription but the server may still hold one for
          // this browser from before — clear them all.
          try {
            await fetch("/api/push/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
          } catch { /* noop */ }
        }
        setPushState("off");
        toast("Background notifications off.");
      }
    } catch (e) {
      console.error("push toggle failed:", e);
      // Re-check the real state rather than guessing.
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        setPushState(sub ? "on" : "off");
      } catch { setPushState("off"); }
      toast("Couldn't change that. The browser may be blocking notifications.");
    }
    sfx();
  };
  // Commit 75 — founder diagnostics. Loaded only on the Account tab.
  const [founderStatus, setFounderStatus] = useState(null);
  useEffect(() => {
    // Founder's eyes only (Dusty's standing order): non-founder accounts
    // never even ask the server for owner status.
    if (tab !== "account" || !user || !user.isFounder) return;
    let dead = false;
    apiDataGet("founder-status").then((d) => { if (!dead && d) setFounderStatus(d); }).catch(() => {});
    return () => { dead = true; };
  }, [tab, user]);
  const setNotifyKind = (k, v) => {
    const next = { ...notify, [k]: v };
    setNotify(next); setNotifyPref(next); sfx();
  };

  // Commit 67 — watched-topic management on the History & Data tab.
  const [watchlist, setWatchlist] = useState([]);
  const [wlLoading, setWlLoading] = useState(false);
  const loadWatchlist = useCallback(async () => {
    if (!user) { setWatchlist([]); return; }
    setWlLoading(true);
    try {
      const d = await apiDataGet("watchlist");
      setWatchlist(d && Array.isArray(d.items) ? d.items : []);
    } catch (e) {
      // Never leave the loading state stuck on: a failed fetch shows an
      // empty watchlist rather than "Loading your watchlist…" forever.
      setWatchlist([]);
    } finally {
      setWlLoading(false);
    }
  }, [user]);
  // Only fetched when the tab is actually open — this costs a live
  // literature query per topic upstream, and paying for it on every visit
  // to Settings regardless of which tab you wanted would be rude to both
  // the user and Europe PMC.
  useEffect(() => { if (tab === "privacy") loadWatchlist(); }, [tab, loadWatchlist]);

  // Commit 67 — reset every preference to its default.
  //
  // Deliberately drives the React setters rather than deleting the cb_*
  // cookies and reloading: each setter is already wired to write its own
  // cookie AND apply its live effect (font swap, density, contrast class),
  // so going through them means the page reflects the reset instantly and
  // there is exactly one place that knows how each preference is stored.
  // A cookie-wipe-and-reload would drift the moment a preference gains a
  // side effect.
  function resetAllSettings() {
    // Every value below is copied from that preference's own useState
    // initializer in App() — the cookie-absent default. Getting one wrong
    // would make "reset" quietly set a NEW value rather than restore the
    // original, which is worse than having no reset at all.
    setPaletteName("Sage");          // cb_pal
    setAccentName("Amber");         // cb_accent, the App initializer default (corrected 2026-10-16, bug audit finding 9; this said Sage)
    setCustomAccent("");            // cb_ca
    setAnswerLength("medium");      // cb_len
    setFactCheck(true);             // cb_fc !== "0"
    setMuted(true);                 // cb_muted !== "0"
    setSoundMode("pulse");          // cb_snd
    setAnimationMode("cinematic");  // cb_anim2
    setAnimSpeed(1);                // cb_animS
    setHighContrast(false);         // cb_hc !== "1"
    setFontSize("medium");          // cb_fs
    setReducedTransparency(false);  // cb_rt !== "1"
    setAutoplay(false);             // cb_ap === "1"
    setDyslexicFont(false);         // cb_df !== "1"
    setLineSpacing("normal");       // cb_ls
    setFocusHighlight(false);
    setReadingProfile("none");       // cb_fh !== "1"
    setCitationStyle("vancouver");  // cb_cite
    setDataDensity("comfortable");  // cb_density
    setTypewriter(false);           // cb_tw === "1", the App initializer default (corrected 2026-10-16, bug audit finding 9; this said true)
    const allOn = { call: true, message: true, watch: true };
    setNotify(allOn); setNotifyPref(allOn);
    try { localStorage.removeItem("cb_tts_voice"); } catch (cbErr) { console.error("[Cerebrum] settings.jsx: localStorage.removeItem('cb_tts_voice'); }:", cbErr); } // TTS voice lives in localStorage, not a cookie
    setResetOpen(false);
    sfx();
    toast("Settings reset to defaults.");
  }
  const [delBusy, setDelBusy] = useState(false);
  // v6.7: the tab bar's sliding underline used to assume all 6 tabs were
  // equal width (`left`/`width` as `index/count` and `1/count` percentages)
  // — true on desktop, where flex:1 with enough room does divide them
  // evenly, but on a narrow phone viewport there isn't enough width for
  // "Sound & motion"/"Privacy & data" to fit at their natural size, and the
  // fixed `flex:1` sizing plus no way to scroll meant the bar just
  // overflowed the dialog with the last tab ("History & Data") clipped
  // clean off the edge — genuinely unreachable, not just visually off.
  // Making the bar horizontally scrollable fixes reachability; measuring
  // the active tab's real DOM position (instead of assuming equal widths)
  // keeps the underline correct at both sizes instead of just re-breaking
  // it for the scrollable case.
  const tabBtnRefs = useRef({});
  const [tabUnderline, setTabUnderline] = useState({ left: 0, width: 0 });
  /* Cold demo next6 Dec 22: the phone tabs stand in two
     rows of three, all six on screen. The scrolling strip
     before it held 545px of tabs in a 354px window at 390,
     Sound and motion cut mid word, the last two sections
     past the edge behind a chevron. */
  useEffect(() => {
    const el = tabBtnRefs.current[tab];
    if (el && !isMobile) {
      setTabUnderline({ left: el.offsetLeft, width: el.offsetWidth });
    }
  }, [tab, isMobile]);

  async function submitDeleteAccount() {
    setDelBusy(true);
    try { await apiAuth("delete-account", { confirm: true }); onAccountDeleted(); close(); }
    catch (err) { toast(err.message || "Couldn't delete account.", { tone: "error" }); setDelBusy(false); }
  }

  // Commit 67 — Notifications is new. Cerebrum raises three kinds of
  // desktop notification (calls, messages, watched-topic alerts) and until
  // now had no in-app control over any of them; see notifyPref/cbNotify.
  // Each tab carries an icon because the desktop layout below is a vertical
  // rail, and a rail of bare words reads as a list of links rather than as
  // navigation.
  /* ══════════════════════════════════════════════════════════════
     Commit 88 — four tabs, not seven.

     Seven sections held about twenty-five settings, so every single one
     was thin: General was four rows, Audio & Voice was three. On a 1000px
     window that rendered as a small block of controls with six hundred
     pixels of empty black beneath it, sitting beside a SECOND vertical
     navigation column immediately to the right of the app's primary one.
     Two rails and a void is what an unfinished settings screen looks
     like, and no amount of alignment fixes a page that has nothing on it.

     Regrouped by the question being asked rather than by the mechanism:
     Answers (what comes back, and how it is read aloud), Appearance (how
     it looks, including everything that was under Accessibility — the
     split between "appearance" and "accessibility" was ours, not the
     user's; someone turning up contrast is doing the same job as someone
     picking a theme), Notifications & data, and Account.

     Nothing was removed. SETTINGS_INDEX below still maps every individual
     row to its tab, so search jumps to the right place.
     ══════════════════════════════════════════════════════════════ */
  /* ══════════════════════════════════════════════════════════════
     Wave 3 — the six sections. The old five-tab map split "appearance"
     from "accessibility" (a distinction that was ours, not the user's)
     and filed sound under Answers, motion under Appearance, notifications
     under their own tab, and diagnostics next to library management.
     These are grouped by the question being asked: who am I here, what
     comes back, how does it look, how does it sound and move, who sees
     what and where my data lives, and what's under the hood.

     Nothing was removed. SETTINGS_INDEX below still maps every individual
     row to its section, so search jumps to the right place.
     ══════════════════════════════════════════════════════════════ */
  const TABS = [
    ["account", "Account", "user"],
    ["answers", "Answers", "settings"],
    ["appearance", "Appearance", "eye"],
    ["sound", "Sound & motion", "volumeOn"],
    ["privacy", "Privacy & data", "shield"],
    ["about", "About", "question"],
  ];

  // Commit 67 — settings search.
  //
  // The sections grew from five to six, so someone is even less likely to
  // guess which one holds "reduce transparency". This index is maintained
  // by hand rather than derived from the rendered tree: deriving it would
  // mean rendering every section's contents on every keystroke to read
  // the labels back out, and a hand-list is honest about the fact that a
  // new setting has to be registered here to be findable.
  const SETTINGS_INDEX = [
    ["Answer length", "answers", "concise standard detailed response verbosity"],
    ["Check answers against their sources", "answers", "verify verification accuracy claims fact check"],
    ["Animated typing", "answers", "typewriter reveal progressive"],
    // Commit 100 — the privacy controls are findable by the words people
    // actually search for when they go looking for them, which is rarely
    // the word on the switch.
    ["Let people find me in search", "privacy", "privacy discoverable hidden invisible directory find people search"],
    ["Show my institution on my profile", "privacy", "privacy affiliation university college hide institution"],
    ["Who can start a conversation with you", "privacy", "privacy dm direct message strangers block messages"],
    ["Theme", "appearance", "dark light palette colour color"],
    ["Accent color", "appearance", "colour highlight brand"],
    ["Motion", "sound", "background animation motion particles effects reduce"],
    ["Animation speed", "sound", "motion speed particles rate"],
    ["Reduce transparency", "sound", "glass blur frosted solid"],
    ["Data density", "appearance", "compact comfortable spacing padding layout"],
    ["Desktop notifications", "privacy", "permission browser alerts push"],
    ["Incoming calls", "privacy", "ring call video audio"],
    ["Direct messages", "privacy", "inbox dm chat message"],
    ["Watched topics", "privacy", "papers literature alerts new research watchlist unwatch topics manage"],
    ["High contrast", "appearance", "contrast vision legibility"],
    ["Text size", "appearance", "font size larger bigger zoom"],
    ["Line spacing", "appearance", "leading line height readability"],
    ["Focus indicators", "appearance", "keyboard ring outline focus"],
    ["Dyslexia friendly font", "appearance", "opendyslexic typeface reading"],
    ["Reading profiles", "appearance", "dyslexia low vision migraine focus comfort profiles reading"],
    ["Auto read answers", "sound", "speech tts read aloud voice"],
    ["Sound effects", "sound", "mute clicks sfx sounds"],
    ["Search ambience", "sound", "tone background ambient sound"],
    ["Text to speech", "answers", "voice narration tts"],
    ["Saved conversations", "privacy", "history conversations clear delete"],
    // E2EE Phase 1.4 — encrypted messaging settings.
    ["Encrypted messaging", "privacy", "encryption e2ee secure devices recovery phrase"],
    ["Recovery phrase", "privacy", "recovery phrase backup restore"],
    ["Devices", "privacy", "devices remove revoke"],
    ["Saved articles", "privacy", "papers sources saved storage"],
    ["Export workspace", "privacy", "backup download json export"],
    ["Import workspace", "privacy", "restore upload json import"],
    ["Reset all settings", "privacy", "defaults restore factory reset"],
    ["Clear all data", "privacy", "erase wipe delete everything storage"],
    ["Keyboard shortcuts", "about", "hotkeys keys shortcuts"],
    ["System status", "about", "health uptime api diagnostics"],
    ["Configuration", "about", "env environment variables cloudflare"],
    ["Version", "about", "build number release"],
    ["Sign out", "account", "logout leave session"],
    ["Delete account", "account", "remove erase danger"],
    ["Membership", "account", "pro lite free subscription billing quota usage"],
  ];
  const searchHits = query.trim().length < 2 ? [] : (() => {
    const q = query.trim().toLowerCase();
    return SETTINGS_INDEX
      .map(([label, tabId, kw]) => {
        const l = label.toLowerCase();
        // Rank a prefix match on the label itself above a hit that only
        // matched a keyword, so typing "text" surfaces "Text size" before
        // "Text to speech"'s keyword blob.
        const score = l.startsWith(q) ? 0 : l.includes(q) ? 1 : kw.includes(q) ? 2 : -1;
        return { label, tabId, score };
      })
      .filter((h) => h.score >= 0)
      .sort((a2, b2) => a2.score - b2.score)
      .slice(0, 7);
  })();
  const tabLabel = (id) => (TABS.find((t) => t[0] === id) || [null, id])[1];
  const jumpTo = (hit) => {
    sfx();
    setTab(hit.tabId);
    setQuery("");
    // Flash the row so the eye lands on it — arriving on a tab of twenty
    // controls with no indication which one you searched for is barely
    // better than not searching. The previous timer is cleared so quick
    // successive jumps don't erase the new highlight early.
    setHighlight(hit.label);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlight(""), 2400);
  };

  /* ── Building blocks. Pass 4 — Settings is a sober preference table,
     not a stack of panels: each section is a compact caption followed by
     rows separated by hairline dividers, on the page background. Nothing
     here is glass, and nothing pretends to be a card. ── */
  const divider = P.dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.06)";

  const Section = ({ title, footer, tone, children }) => (
    /* Composition wave, 2026-10-26: a section sat on its own
       surfaced panel with a border and room inside it, so the eye
       landed somewhere as it moved down the page. The audit wave
       (step 10, 2026-11-01) flattens that: the panel repeated the
       card down the whole page until the page itself disappeared.
       A section is now spacing and one hairline, on the page
       ground, with its title doing the naming; the danger tone
       keeps its title in the bad ink and loses the tint border
       with the rest. Rows inside keep their hairlines and every
       handler is unchanged. The ground colour under Settings is
       not changed here; that choice waits on the palette ruling. */
    <div style={{
      marginBottom: 40, paddingTop: 28,
      borderTop: `1px solid ${P.line}`,
    }}>
      {title && <div style={{ ...TYPE.subhead, color: tone === "danger" ? statusBad(P) : P.ink, marginBottom: SP.md, fontFamily: "var(--cb-font)" }}>{title}</div>}
      <div>{children}</div>
      {footer && <div style={{ fontSize: FONT_SIZES.label, color: P.faint, marginTop: 8, lineHeight: 1.5, fontFamily: "var(--cb-font)" }}>{footer}</div>}
    </div>
  );

  // Commit 67 — `highlight` is the label that settings-search just jumped
  // to. The row gets a ring and a wash for a couple of seconds so the eye
  // lands on it; without that, search drops you on a tab of twenty controls
  // with no idea which one you were looking for.
  /* Commit 84 — delegates to UIRow. The only thing this still owns is
     the search-jump highlight, which is Settings-specific. */
  const litStyle = {
    background: withAlpha(accent, 0.16),
    boxShadow: `none`,
    transition: "background-color 350ms var(--cb-ease)",
  };
  const Row = ({ icon, label, desc, control, onClick, last, destructive, searchKey }) => {
    // The membership row's label is JSX (badge + tier name), so a plain
    // string comparison can never match it. searchKey gives such rows a
    // stable string the settings-search highlight can find.
    const lit = highlight && (highlight === label || (searchKey && highlight === searchKey));
    return (
      <UIRow
        P={P} accent={accent} label={label} desc={desc} last={last} paletteName={paletteName}
        onClick={onClick} tone={destructive ? "bad" : undefined}
        control={control || (onClick ? <span style={{ color: P.faint, fontSize: FONT_SIZES.subhead }}>›</span> : null)}
        style={{
          /* Pass 4 — compact preference-table rows: tighter padding and
             no side gutters, so the rows read as one ledger. */
          padding: "9px 2px", minHeight: 48,
          ...(lit ? litStyle : { transition: "background-color 350ms var(--cb-ease)" }),
        }}
      />
    );
  };

  const Switch = ({ on, onChange, label }) => (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => { sfx(); onChange(!on); }}
      style={{ width: 52, height: 48, background: "transparent", border: "none", cursor: "pointer", padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
      <span aria-hidden="true" style={{ width: 44, height: 26, borderRadius: RADIUS.viewport, position: "relative", flexShrink: 0, display: "block", background: on ? accent : P.dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.14)", transition: "background 280ms var(--cb-ease)" }}>
        <span style={{ position: "absolute", top: 2, left: 2, width: 22, height: 22, borderRadius: "50%", background: "#fff", transform: on ? "translateX(18px)" : "translateX(0)", transition: "transform 280ms var(--cb-ease)", boxShadow: "none" }} />
      </span>
    </button>
  );

  const Picker = ({ value, options, onChange, ariaLabel }) => (
    <UISelect P={P} accent={accent} value={value} options={options}
      onChange={(v) => { sfx(); onChange(v); }} ariaLabel={ariaLabel} style={{ fontSize: 16 }} />
  );

  /* ── Reading Profiles: apply + match + preview ── */
  const currentSettingsSnapshot = () => ({ dyslexicFont, lineSpacing, fontSize, paletteName, dataDensity, focusHighlight, highContrast, reducedTransparency, animationMode, soundMode, muted, typewriter });
  const profileMatches = (key) => {
    const prof = READING_PROFILES[key];
    if (!prof) return false;
    const cur = currentSettingsSnapshot();
    return Object.entries(prof.settings).every(([k, v]) => cur[k] === v);
  };
  // Which profile the current settings actually match, regardless of what
  // readingProfile claims. If none matches but readingProfile names one,
  // the user tweaked something after applying: that's "Custom".
  const matchedProfile = READING_PROFILE_KEYS.find(profileMatches) || null;
  const effectiveProfile = matchedProfile || (readingProfile && readingProfile !== "none" ? "custom" : "none");

  const applyReadingProfile = (key) => {
    const prof = READING_PROFILES[key];
    if (!prof) return;
    sfx();
    const s = prof.settings;
    if (s.dyslexicFont !== undefined) { if (s.dyslexicFont) ensureDyslexicFont(); setDyslexicFont(s.dyslexicFont); }
    if (s.lineSpacing) setLineSpacing(s.lineSpacing);
    if (s.fontSize) setFontSize(s.fontSize);
    if (s.paletteName) setPaletteName(s.paletteName);
    if (s.dataDensity) setDataDensity(s.dataDensity);
    if (s.focusHighlight !== undefined) setFocusHighlight(s.focusHighlight);
    if (s.highContrast !== undefined) setHighContrast(s.highContrast);
    if (s.reducedTransparency !== undefined) setReducedTransparency(s.reducedTransparency);
    if (s.animationMode) setAnimationMode(s.animationMode);
    if (s.soundMode) setSoundMode(s.soundMode);
    if (s.muted !== undefined) setMuted(s.muted);
    if (s.typewriter !== undefined) setTypewriter(s.typewriter);
    setReadingProfile(key);
    // Sync the profile name to the account so it follows the user across
    // devices. Fire and forget: the cookies are the source of truth on
    // this device, the account column is the roaming copy.
    if (user) apiDataAction("update-profile", { reading_profile: key }).catch(() => {});
    toast(`${prof.label} reading profile applied.`);
  };

  const clearReadingProfile = () => {
    sfx();
    setReadingProfile("none");
    if (user) apiDataAction("update-profile", { reading_profile: "none" }).catch(() => {});
  };

  // Live preview: renders the fixed sample answer with a profile's visual
  // settings applied, so the choice is felt before it is committed.
  const [previewKey, setPreviewKey] = useState(null);
  /* Touch preview guard (2026 10 23, mobile audit): previews were
     hover driven, so on touch the first tap committed the profile
     before anyone saw the preview. A touch press records here
     whether that card was already previewed when the press began,
     before the synthetic focus and hover events a tap also fires
     can set the preview themselves. The click that follows reads
     it: a first touch tap only previews, a tap on the already
     previewed card applies, and the Apply button under the
     preview is the explicit path that always commits. */
  const profileTapRef = useRef(null);
  const previewProfileKey = previewKey || (matchedProfile ? matchedProfile : null);
  const ProfilePreview = () => {
    const pk = previewProfileKey;
    const ps = pk ? READING_PROFILES[pk].settings : {};
    const pvFontSize = { small: 13, medium: 15, large: 17, xlarge: 19 }[ps.fontSize || fontSize] || 15;
    const pvLineHeight = { normal: 1.6, relaxed: 1.8, loose: 2.0 }[ps.lineSpacing || lineSpacing] || 1.6;
    const pvDyslexic = ps.dyslexicFont !== undefined ? ps.dyslexicFont : dyslexicFont;
    const pvHighContrast = ps.highContrast !== undefined ? ps.highContrast : highContrast;
    const ink = pvHighContrast ? (P.dark ? "#ffffff" : "#000000") : P.ink;
    const ink2 = pvHighContrast ? (P.dark ? "#e8e8e8" : "#1a1a1a") : P.ink2;
    const faint = pvHighContrast ? (P.dark ? "#c9c9c9" : "#333333") : P.faint;
    return (
      <div aria-live="polite" style={{ marginTop: 12, border: `1px solid ${P.line2}`, borderRadius: RADIUS.lg, padding: 16, background: P.surface }}>
        <div style={{ fontSize: FONT_SIZES.caption, letterSpacing: "0.12em", textTransform: "none", color: faint, fontWeight: 500, marginBottom: 8, fontFamily: "var(--cb-font)" }}>
          Preview{pk ? ` · ${READING_PROFILES[pk].label}` : " · current settings"}
        </div>
        <div style={{ fontSize: FONT_SIZES.caption, color: faint, marginBottom: 6, fontFamily: pvDyslexic ? "OpenDyslexic, var(--cb-font)" : "var(--cb-font)" }}>{PROFILE_PREVIEW.kicker}</div>
        <div style={{ fontSize: pvFontSize + 3, fontWeight: 500, color: ink, marginBottom: 8, lineHeight: 1.25, fontFamily: pvDyslexic ? "OpenDyslexic, var(--cb-font)" : "var(--cb-font)" }}>{PROFILE_PREVIEW.title}</div>
        <p style={{ fontSize: pvFontSize, lineHeight: pvLineHeight, color: ink2, margin: 0, fontFamily: pvDyslexic ? "OpenDyslexic, var(--cb-font)" : "var(--cb-font)" }}>{PROFILE_PREVIEW.body}</p>
      </div>
    );
  };

  return (
    // position/zIndex here are load-bearing — see pageView's own comment
    // (makeStyles) for why a plain static box never wins a stacking fight
    // against LivingBackground's absolutely-positioned canvas, opaque
    // background or not, past the first screenful of scroll.
    <div role="region" aria-label="Settings" style={{ flex: 1, minHeight: "100%", background: P.bg, display: "flex", flexDirection: "column", overflowY: "auto", position: "relative", zIndex: Z.content }}>
      {/* 62px of top padding on mobile clears the fixed menu button — see
          pageViewInner's comment; Settings sets its own padding and so
          needed the same correction independently. */}
      {/* Pass 4 — Settings is a single sober preference table, capped at
          760px on every viewport. A wider column turned the short tabs
          into a small block of controls beside a void; 760 keeps the table
          dense and readable. */}
      {/* Settings polish, 2026-10-28: the mobile bottom padding grows
          by the device safe area inset, so the last panel and any
          action at the foot of the page never sit under a home
          indicator. Desktop spacing is unchanged. */}
      <div style={{ width: "100%", maxWidth: LAYOUT.page, margin: "0 auto", padding: isMobile ? "62px 18px calc(48px + env(safe-area-inset-bottom))" : "34px 24px 68px", display: "flex", flexDirection: "column", fontFamily: "var(--cb-font)" }}>

        {/* Header. Settings became a full page (not a dialog) in Commit 62,
            but kept the dialog's horizontally-scrolling tab strip — a
            control that exists because a modal is short on width, on a page
            that has 1020px of it. Desktop now gets a vertical rail; mobile,
            where width really is scarce, keeps the strip. */}
        <div style={{ flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 20, flexWrap: "wrap" }}>
            {/* The resident header Nova that used to sit left of
                this title is removed (audit wave step 7, 2026-11-01),
                with the same reasoning as the WorkspacePage header:
                one Nova, not one per surface. */}
            {/* Phone shell bar already says Settings (next4
                lane C). The display title repeats it and pushes
                search and the tabs down, so it stands on
                desktop only, where no shell bar names the page. */}
            {!isMobile && (
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ ...TYPE.heading, fontSize: FONT_SIZES.display, color: P.ink, fontFamily: "var(--cb-serif)" }}>Settings</div>
            </div>
            )}

            {/* Commit 67 — search. See SETTINGS_INDEX. */}
            <div style={{ position: "relative", flex: isMobile ? "1 1 100%" : "0 1 320px", minWidth: 200 }}>
              <span aria-hidden="true" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: P.faint, display: "inline-flex", pointerEvents: "none" }}>
                <Icon name="search" size={15} />
              </span>
              <input
                value={query} onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") { setQuery(""); e.currentTarget.blur(); }
                  if (e.key === "Enter" && searchHits.length) jumpTo(searchHits[0]);
                }}
                placeholder="Search settings"
                aria-label="Search settings"
                style={{
                  width: "100%", padding: "9px 12px 9px 34px", minHeight: 48, borderRadius: RADIUS.viewport,
                  background: P.surface,
                  border: `1px solid ${P.line}`, color: P.ink, outline: "none",
                  fontSize: 16, fontFamily: "var(--cb-font)",
                  transition: "border-color 150ms var(--cb-ease)",
                }}
              />
              {query.trim().length >= 2 && (
                <div className="cb-set-panel" style={{
                  position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, zIndex: Z.header,
                  background: P.bg, border: `1px solid ${P.line2}`, borderRadius: RADIUS.lg,
                  boxShadow: "none", overflow: "hidden",
                }}>
                  {searchHits.length === 0 ? (
                    <div style={{ padding: "12px 16px", fontSize: FONT_SIZES.label, color: P.faint }}>
                      Nothing matches that.
                    </div>
                  ) : searchHits.map((h) => (
                    <button key={h.tabId + h.label} onClick={() => jumpTo(h)} className="cb-row" style={{ minHeight: 48,
                      display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between", gap: 10,
                      padding: "12px 16px", background: "transparent", border: "none", cursor: "pointer",
                      textAlign: "left", fontFamily: "var(--cb-font)",
                    }}>
                      <span style={{ fontSize: FONT_SIZES.label, color: P.ink, fontWeight: 500 }}>{h.label}</span>
                      <span style={{ fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)", letterSpacing: TRACKING.tight, whiteSpace: "nowrap" }}>{tabLabel(h.tabId)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {isMobile && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", borderBottom: `1px solid ${P.line}`, marginBottom: 18 }}>
              {TABS.map(([id, label]) => (
                <button key={id} ref={(el) => { tabBtnRefs.current[id] = el; }} onClick={() => { sfx(); setTab(id); }}
                  aria-current={tab === id ? "page" : undefined}
                  style={{ minHeight: 48, padding: "8px 6px 10px", fontSize: FONT_SIZES.caption, fontWeight: 500, background: "transparent", color: tab === id ? P.ink : P.faint, border: "none", boxShadow: tab === id ? `inset 0 -2px 0 ${accent}` : "none", cursor: "pointer", fontFamily: "var(--cb-font)", letterSpacing: TYPE.heading.letterSpacing, lineHeight: 1.3, transition: "color 200ms var(--cb-ease)" }}>{label}</button>
              ))}
            </div>
          )}
        </div>

        {/* Commit 87 — the settings page used to be a 208px rail and a
            content column pinned to the left of a 1180px workspace, so the
            General tab (four rows) rendered as a small block of controls
            with roughly 600px of empty black to its right and below. Two
            vertical navigation columns side by side, then a void. Capping
            the pair and centring it makes the remaining space read as
            margin rather than as a page that failed to load. The real
            long-term fix is fewer, denser tabs — seven sections for about
            twenty-five settings is why any one of them looks empty. */}
        <div style={{ display: "flex", gap: 32, alignItems: "flex-start", width: "100%" }}>
          {/* Desktop rail. Sticky, so the navigation stays reachable on the
              long tabs (Appearance and Accessibility both scroll well past
              a viewport) instead of scrolling away and forcing a trip back
              to the top to change section. */}
          {!isMobile && (
            <nav aria-label="Settings sections" style={{ position: "sticky", top: 44, flex: "0 0 208px", display: "flex", flexDirection: "column", gap: 2 }}>
              {TABS.map(([id, label, icon]) => (
                <button key={id} ref={(el) => { tabBtnRefs.current[id] = el; }} onClick={() => { sfx(); setTab(id); }}
                  aria-current={tab === id ? "page" : undefined}
                  className="cb-row"
                  style={{ minHeight: 48,
                    display: "flex", alignItems: "center", gap: 11, width: "100%",
                    padding: "12px 12px", borderRadius: RADIUS.md, border: "none", cursor: "pointer",
                    textAlign: "left", fontFamily: "var(--cb-font)",
                    fontSize: FONT_SIZES.label, fontWeight: 500,
                    letterSpacing: TYPE.heading.letterSpacing,
                    background: tab === id ? withAlpha(accent, 0.11) : "transparent",
                    color: tab === id ? P.ink : P.ink2,
                    transition: "background-color 200ms var(--cb-ease), color 200ms var(--cb-ease)",
                  }}>
                  <span style={{ display: "inline-flex", color: tab === id ? accent : P.faint, flexShrink: 0 }}>
                    <Icon name={icon} size={16} />
                  </span>
                  {label}
                </button>
              ))}
            </nav>
          )}

        {/* Content. Settings polish, 2026-10-28: switching sections
            remounts this stack under the tab key and the cb-set-panel
            class moves it in as one region on the one curve, where
            the old cb-fade only cross faded it in place. */}
        <div key={tab} className="cb-set-panel" style={{ flex: 1, minWidth: 0, padding: isMobile ? "0 0 16px" : "0 0 16px", overflowY: "auto", WebkitOverflowScrolling: "touch" }}>

          {tab === "account" && (<>
            {!user ? (
              <>
              <Section footer="An account syncs your library across devices. Guest mode keeps working forever if you'd rather not.">
                <Row label="You're browsing as a guest" desc="Nothing here leaves this browser." control={
                  <button onClick={() => onOpenAuth("login")} style={{ minHeight: 48, padding: "8px 16px", fontSize: FONT_SIZES.label, fontWeight: 500, background: accent, color: at, border: "none", borderRadius: RADIUS.md, cursor: "pointer" }}>Sign in</button>
                } last />
              </Section>
              <ProAccountSection P={P} accent={accent} at={at} user={user} proStatus={proStatus} onOpenPro={onOpenPro} Section={Section} Row={Row} />
              </>
            ) : (<>
              <Section>
                <Row label={user.email} desc="Signed in" last />
              </Section>
              <PasskeyPanel P={P} accent={accent} at={at} Section={Section} Row={Row} sfx={sfx} onRegisterPasskey={onRegisterPasskey} />
              {/* Pro membership: status, usage meter, upgrade/manage. */}
              <ProAccountSection P={P} accent={accent} at={at} user={user} proStatus={proStatus} onOpenPro={onOpenPro} Section={Section} Row={Row} />
              {/* Pro API keys. Rendered for Pro members; the server re-checks
                  the Pro gate on every key action, so this is courtesy. */}
              {(proStatus?.tier === "pro" || !!user?.isPro) && (
                <ApiKeyPanel P={P} accent={accent} at={at} Section={Section} Row={Row} />
              )}
              {/* Lite upsell nudge: Lite members see what full Pro unlocks
                  beyond their tier — API keys, investigation templates, and
                  the priority search queue. One row, honest, no dark pattern. */}
              {(proStatus?.tier === "lite" || !!proStatus?.isLite) && !(proStatus?.tier === "pro" || !!user?.isPro) && (
                <Section title="What full Pro adds" footer="You're on Pro Lite. This is what full Pro adds on top.">
                  <Row label="API access, templates & priority queue"
                    desc="API keys with usage dashboards, 4 investigation templates, and priority search when it is busy."
                    control={
                      <UIButton P={P} accent={accent} at={at} variant="primary" onClick={onOpenPro} style={{ minHeight: 48, flexShrink: 0 }}>
                        See Pro
                      </UIButton>
                    } last />
                </Section>
              )}
              {/* Founder-only: permanent Pro grants. Rendered only for the
                  founder; the server re-checks FOUNDER_EMAIL on every call. */}
              {user.isFounder && (
                <ProGrantPanel P={P} accent={accent} at={at} Section={Section} Row={Row} onProChanged={onProChanged} />
              )}
              {/* Commit 100 — privacy used to sit here, under the account it
                  governs. It moved to Privacy & data: "who can see me" and
                  "where does my data live" are one question now. */}
              {/* The Password section is gone. Cerebrum signs you in with an
                  emailed code and nothing else; the password endpoints behind
                  this form created a credential that no sign-in path would
                  ever accept, while carrying PBKDF2 verification, an account-
                  existence oracle and an unverified-email signup route that
                  let someone claim an address they did not own. A control
                  that does nothing but add attack surface is not a feature. */}
              {/* Commit 75 — the founder badge depends on a Cloudflare
                  environment variable, and an env var is not part of a git
                  push. This panel exists to make that failure visible in the
                  app instead of over a screenshot. Per Dusty's standing order
                  (2026-09-15), it renders ONLY on the founder account —
                  nobody else ever sees owner verification, not even the
                  "not configured" state. */}
              {/* Owner verification panel: the founder's eyes only. Dusty's standing
                  order — nobody else ever sees this section, including the
                  "not configured" state. The operator IS the founder account. */}
              {user.isFounder && founderStatus && (
                <Section
                  title="Owner verification"
                  footer={
                    !founderStatus.configured
                      ? "Set FOUNDER_EMAIL in Cloudflare Pages → Settings → Environment variables, then redeploy. Pushing code does not set environment variables. That is a separate step in the Cloudflare dashboard."
                      : founderStatus.youAreFounder
                        ? "This account carries the Founder & Owner badge and the verified check."
                        : "FOUNDER_EMAIL is set, but it doesn't match this account's email address. Either change the variable to this account's address, or sign in with the address the variable names."
                  }
                >
                  <Row
                    label="FOUNDER_EMAIL"
                    desc={founderStatus.configured ? `Set to ${founderStatus.configuredValue}` : "Not set on the server"}
                    control={
                      <span style={{
                        fontSize: FONT_SIZES.caption, fontFamily: "var(--cb-font)", letterSpacing: "normal",
                        padding: "4px 12px", borderRadius: RADIUS.viewport,
                        color: founderStatus.configured ? statusGood(P) : statusBad(P, paletteName),
                        background: withAlpha(founderStatus.configured ? STATUS.good : STATUS.bad, 0.12),
                      }}>{founderStatus.configured ? "Configured" : "Missing"}</span>
                    }
                  />
                  <Row label="This account" desc={founderStatus.yourEmail || "Not available"} />
                  <Row
                    label="Match"
                    desc={founderStatus.matchedUser ? `Resolves to @${founderStatus.matchedUser}` : "No account matches that address"}
                    control={
                      <span style={{
                        fontSize: FONT_SIZES.caption, fontFamily: "var(--cb-font)", letterSpacing: "normal",
                        padding: "4px 12px", borderRadius: RADIUS.viewport,
                        color: founderStatus.youAreFounder ? statusGood(P) : P.faint,
                        background: withAlpha(founderStatus.youAreFounder ? STATUS.good : P.faint, 0.12),
                      }}>{founderStatus.youAreFounder ? "You" : "No"}</span>
                    }
                    last
                  />
                </Section>
              )}

              <Section title="Session">
                <Row label="Sign out" desc="Switches this browser back to guest mode. Your documents on this browser are removed. Your steps in the step checker on this browser are removed too, and there is no copy on our servers to bring them back. Your Nova progress stays on this browser." onClick={() => { onSignOut(); close(); }} last />
              </Section>
              <Section title="Danger zone" tone="danger" footer="Deletes your email, password, library and history from our servers. Immediately, and for good.">
                {/* Wave 3 — the old inline Delete/Cancel expander shifted
                    the whole list down and doubled the row anatomy. One
                    quiet row; the confirmation is a Dialog sheet. */}
                <Row label="Delete account" destructive onClick={() => setDeleteOpen(true)} last />
              </Section>
            </>)}
          </>)}

          {tab === "answers" && (<>
            <Section title="Responses">
              <Row label="Answer length" control={
                <Picker value={answerLength} options={[["short", "Concise"], ["medium", "Standard"], ["long", "Detailed"]]} onChange={setAnswerLength} ariaLabel="Answer length" />
              } />
              <Row label="Check answers against their sources" desc="Before showing an answer, go back through it and confirm each claim really appears in the papers it cites. Adds a few seconds." control={<Switch on={factCheck} onChange={(v) => { sfx(); setFactCheck(v); }} label="Fact check pass" />} />
              {/* RESTORED 2026-09-17: animated typing — the answer reveals
                  over about a second on fresh turns. */}
              <Row label="Animated typing" desc="Answers type themselves in as they are ready" control={<Switch on={typewriter} onChange={(v) => { sfx(); setTypewriter(v); }} label="Animated typing" />} last />
              {/* Citation format lives on each answer's References section,
                  where the decision is made — not duplicated here. */}
            </Section>

            {/* Wave 3 — how an answer is spoken is part of what an answer
                is, so the voice and key pickers live here. Auto-read (the
                when) lives under Sound & motion. */}
            <Section title="Read aloud" footer="The voice that comes with your browser is free and needs no setup. Answers are read aloud on this device using your browser's voice.">
              {/* The voice picker is not a Row, so the settings search
                  highlight for "Text to speech" lands on this wrapper
                  the way a Row searchKey would land it (2026-12-16).
                  Without it the jump switched tab and lit nothing. */}
              <div style={{
                padding: "9px 2px",
                ...(highlight === "Text to speech" ? litStyle : { transition: "background-color 350ms var(--cb-ease)" }),
              }}>
                <TtsVoiceSetting P={P} accent={accent} at={at} S={S} sfx={sfx} />
              </div>
            </Section>

          </>)}

          {tab === "appearance" && (<>
            <Section title="Reading profiles" footer="One tap sets up comfortable reading. Every switch below stays live, so you can fine tune after.">
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "1fr 1fr 1fr 1fr", gap: 10, padding: "12px 2px 4px" }}>
                {READING_PROFILE_KEYS.map((key) => {
                  const prof = READING_PROFILES[key];
                  const isActive = effectiveProfile === key;
                  return (
                    <button key={key} type="button"
                      onPointerDown={(e) => { profileTapRef.current = { key, touch: e.pointerType === "touch" || e.pointerType === "pen", previewed: previewKey === key }; }}
                      onClick={() => {
                        const tap = profileTapRef.current;
                        profileTapRef.current = null;
                        if (tap && tap.touch && tap.key === key && !tap.previewed) { setPreviewKey(key); return; }
                        if (previewKey === key) applyReadingProfile(key);
                        else setPreviewKey(key);
                      }}
                      onMouseEnter={() => setPreviewKey(key)}
                      onMouseLeave={() => setPreviewKey(null)}
                      onFocus={() => setPreviewKey(key)}
                      onBlur={() => setPreviewKey(null)}
                      aria-pressed={isActive}
                      aria-label={`Apply ${prof.label} reading profile. ${prof.desc}`}
                      style={{
                        minHeight: 48, padding: "12px 10px", borderRadius: RADIUS.lg, cursor: "pointer",
                        border: isActive ? `2px solid ${accent}` : `1px solid ${P.line2}`,
                        background: isActive ? withAlpha(accent, 0.1) : P.surface,
                        display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6,
                        fontFamily: "var(--cb-font)", textAlign: "left",
                        boxShadow: isActive ? `0 0 0 2px ${withAlpha(accent, 0.25)}` : "none",
                        transition: "background-color 200ms var(--cb-ease), border-color 200ms var(--cb-ease), box-shadow 200ms var(--cb-ease)",
                      }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 8, width: "100%" }}>
                        <Icon name={prof.icon} size={18} style={{ color: isActive ? accent : P.ink2, flexShrink: 0 }} />
                        <span style={{ fontSize: FONT_SIZES.label, fontWeight: 500, color: P.ink }}>{prof.label}</span>
                        {isActive && (
                          <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 500, letterSpacing: "0.08em", textTransform: "none", color: accent }}>Active</span>
                        )}
                      </span>
                      <span style={{ fontSize: FONT_SIZES.caption, color: P.faint, lineHeight: 1.45 }}>{prof.desc}</span>
                      {previewKey === key && !isActive && (
                        <span style={{ fontSize: FONT_SIZES.caption, color: accent, fontWeight: 500, lineHeight: 1.45 }}>Previewing. Tap again to apply.</span>
                      )}
                    </button>
                  );
                })}
              </div>
              {effectiveProfile === "custom" && (
                <div style={{ padding: "8px 2px 0", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span style={{ fontSize: FONT_SIZES.label, color: P.ink2, fontFamily: "var(--cb-font)" }}>Customized. You tweaked a profile by hand.</span>
                  <button type="button" onClick={clearReadingProfile} style={{ background: "none", border: "none", padding: 0, color: accent, fontWeight: 500, cursor: "pointer", fontFamily: "var(--cb-font)", fontSize: FONT_SIZES.label, minHeight: 48 }}>Clear profile</button>
                </div>
              )}
              <div style={{ padding: "4px 2px 12px" }}>
                <ProfilePreview />
                {previewKey && previewKey !== effectiveProfile && READING_PROFILES[previewKey] && (
                  <button type="button" onClick={() => applyReadingProfile(previewKey)}
                    style={{ minHeight: 48, marginTop: 10, padding: "9px 20px", borderRadius: RADIUS.pill, border: "none", background: accent, color: at, fontSize: FONT_SIZES.label, fontWeight: 500, fontFamily: "var(--cb-font)", cursor: "pointer" }}>
                    Apply {READING_PROFILES[previewKey].label} profile
                  </button>
                )}
              </div>
            </Section>
            <Section title="Theme">
              <div style={{ display: "flex", gap: 8, padding: 12, flexWrap: "wrap" }}>
                {/* The Pro palette is members-only: it is not offered in the
                    picker at all unless the signed-in account is Pro. */}
                {Object.keys(PALETTES).filter((pn) => !isProPalette(pn) || (user && user.isPro)).map((pn) => (
                  <button key={pn} onClick={() => { sfx(); setPaletteName(pn); }}
                    style={{ flex: "1 1 100px", minWidth: 0, minHeight: 48, padding: "16px 12px 12px", borderRadius: RADIUS.md, cursor: "pointer", border: paletteName === pn ? `2px solid ${accent}` : `1px solid ${divider}`, background: PALETTES[pn].bg, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, transition: "border-color 150ms var(--cb-ease)" }}>
                    <div style={{ display: "flex", gap: 4 }}>
                      <span style={{ width: 22, height: 22, borderRadius: RADIUS.md, background: PALETTES[pn].surface, border: `1px solid ${PALETTES[pn].line2}` }} />
                      <span style={{ width: 22, height: 22, borderRadius: RADIUS.md, background: accent }} />
                    </div>
                    <span style={{ fontSize: FONT_SIZES.label, color: PALETTES[pn].ink, fontWeight: 500, fontFamily: "var(--cb-font)" }}>{pn}</span>
                  </button>
                ))}
              </div>
              {!(user && user.isPro) && (
                <div style={{ padding: "0 12px 12px", fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)", display: "flex", alignItems: "center", gap: 8 }}>
                  <ProBadge />
                  <span>The four Pro themes come with Cerebrum Pro, along with the badge and unlimited answers. <button onClick={onOpenPro} style={{ background: "none", border: "none", padding: 0, color: P.dark ? PRO.action : PRO.actionOnLight, fontSize: FONT_SIZES.caption, fontWeight: 500, cursor: "pointer", fontFamily: "var(--cb-font)", textDecoration: "underline" }}>see plans</button></span>
                </div>
              )}
            </Section>

            {/* Wave 3 — the Pro reel lives under Sound & motion with the
                rest of the backdrop controls, not beside the palette. */}
            <Section title="Accent color">
              {/* v7.0 redesign: these were full circles — a row of bright
                  candy-colored dots reads more "pick a crayon" than
                  "configure an instrument." Rounded squares (squircles)
                  read as precision swatches/chips instead, matching the
                  radius scale used on every other control in this panel. */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, padding: "16px 16px", alignItems: "center" }}>
                {Object.keys(ACCENTS).map((an) => (
                  <button key={an} title={an} aria-label={an} onClick={() => { sfx(); setCustomAccent(""); setAccentName(an); }}
                    style={{ width: 48, height: 48, minHeight: 48, borderRadius: RADIUS.md, background: ACCENTS[an], border: (!customAccent && accentName === an) ? `2px solid ${P.ink}` : "2px solid transparent", cursor: "pointer", boxShadow: (!customAccent && accentName === an) ? `0 0 0 2px ${ACCENTS[an]}` : "none", transition: "border-color 150ms var(--cb-ease), box-shadow 150ms var(--cb-ease), transform 150ms var(--cb-ease)" }} />
                ))}
                <label style={{ width: 48, height: 48, minHeight: 48, borderRadius: RADIUS.md, border: `2px dashed ${P.faint}`, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }} title="Custom">
                  <input type="color" value={accent} aria-label="Custom accent color" onChange={(e) => setCustomAccent(e.target.value)} style={{ opacity: 0, width: 0, height: 0, position: "absolute" }} />
                  <span style={{ fontSize: FONT_SIZES.subhead, color: P.faint, lineHeight: 1 }}>+</span>
                </label>
              </div>
            </Section>

            {/* Typography and Vision used to live on a separate
                "Accessibility" tab. The split between "appearance" and
                "accessibility" was ours, not the user's: someone turning
                up contrast is doing the same job as someone picking a
                theme. */}
            <Section title="Typography" footer="All changes apply immediately and persist across sessions.">
              <Row label="Text size" control={
                <Picker value={fontSize} options={[["small", "Small"], ["medium", "Default"], ["large", "Large"], ["xlarge", "Extra Large"]]} onChange={(v) => { sfx(); setFontSize(v); }} ariaLabel="Text size" />
              } />
              <Row label="Dyslexia friendly font" desc="OpenDyslexic, designed for easier reading with dyslexia" control={<Switch on={dyslexicFont} onChange={(v) => { sfx(); if (v) ensureDyslexicFont(); setDyslexicFont(v); }} label="Dyslexic font" />} />
              <Row label="Line spacing" desc="Increases space between lines of text" control={
                <Picker value={lineSpacing} options={[["normal", "Normal"], ["relaxed", "Relaxed"], ["loose", "Loose"]]} onChange={(v) => { sfx(); setLineSpacing(v); }} ariaLabel="Line spacing" />
              } last />
            </Section>

            <Section title="Vision">
              <Row label="High contrast" desc="Maximum contrast between text and background" control={<Switch on={highContrast} onChange={(v) => { sfx(); setHighContrast(v); }} label="High contrast" />} />
              <Row label="Focus indicators" desc="Shows a visible ring around the focused element" control={<Switch on={focusHighlight} onChange={(v) => { sfx(); setFocusHighlight(v); }} label="Focus indicators" />} last />
            </Section>

            <Section title="Layout density" footer="Tighter spacing. Good for long source lists.">
              <Row label="Data density" control={
                <Picker value={dataDensity} options={[["comfortable", "Comfortable"], ["compact", "Compact"]]} onChange={(v) => { sfx(); setDataDensity(v); }} ariaLabel="Data density" />
              } last />
            </Section>
          </>)}

          {tab === "privacy" && (<>
            {/* Commit 100 — the privacy controls used to sit on the Account
                tab, directly under the identity they govern. They move here
                because "who can see me" and "where does my data live" are
                one question, and the notifications that touch that data are
                part of the same answer. */}
            <PrivacySettings P={P} accent={accent} at={at} sfx={sfx} Section={Section} Row={Row} Switch={Switch} Picker={Picker} user={user} />

            {/* Commit 67. Cerebrum was raising three kinds of desktop
                notification with no way to turn any of them off short of
                revoking the browser permission for all three — see
                notifyPref/cbNotify. */}
            <Section
              title="Desktop notifications"
              footer={
                notifPerm === "unsupported" ? "This browser doesn't support desktop notifications."
                : notifPerm === "denied" ? "Your browser is blocking notifications for this site. Allow them again in the padlock menu in the address bar: Cerebrum can't undo that from here."
                : notifPerm === "granted" ? (pushState === "on"
                    ? "Background notifications are on: calls and messages reach you even with Cerebrum closed."
                    : "Cerebrum only notifies you while this tab is in the background. Enable background notifications below to be reached with the tab closed.")
                : "Cerebrum will ask your browser for permission the first time it has something to tell you."
              }
            >
              <Row
                label="Desktop notifications"
                desc={
                  notifPerm === "granted" ? "Allowed by this browser"
                  : notifPerm === "denied" ? "Blocked by this browser"
                  : notifPerm === "unsupported" ? "Not available here"
                  : "Not yet requested"
                }
                control={
                  notifPerm === "default" ? (
                    <button onClick={() => {
                      sfx();
                      try {
                        Notification.requestPermission().then((perm) => setNotifPerm(perm));
                      } catch { setNotifPerm("unsupported"); }
                    }} style={{ minHeight: 48, padding: "7px 16px", fontSize: FONT_SIZES.label, fontWeight: 500, background: withAlpha(accent, 0.16), color: accent, border: `1px solid ${withAlpha(accent, 0.35)}`, borderRadius: RADIUS.viewport, cursor: "pointer", fontFamily: "var(--cb-font)" }}>
                      Allow
                    </button>
                  ) : (
                    <span style={{
                      fontSize: FONT_SIZES.caption, fontFamily: "var(--cb-font)", letterSpacing: "normal",
                      padding: "4px 12px", borderRadius: RADIUS.viewport,
                      color: notifPerm === "granted" ? statusGood(P) : P.faint,
                      background: withAlpha(notifPerm === "granted" ? STATUS.good : P.faint, 0.12),
                    }}>{notifPerm === "granted" ? "On" : notifPerm === "denied" ? "Blocked" : "Unavailable"}</span>
                  )
                }
                last
              />
              {/* Web Push — wakes a closed browser via the service worker.
                  The row above (Notification API) only fires while a tab is
                  open; this one covers calls and messages when Cerebrum
                  isn't running at all. */}
              <Row
                label="Background notifications"
                desc={
                  pushState === "on" ? "Calls and messages reach you with the tab closed"
                  : pushState === "unsupported" ? "Not available in this browser"
                  : pushState === "unknown" || pushState === "working" ? "Checking…"
                  : "Get notified even when Cerebrum is closed"
                }
                control={
                  pushState === "on" ? (
                    <Switch on={true} onChange={() => setPushEnabled(false)} label="Background notifications" />
                  ) : pushState === "off" ? (
                    notifPerm === "granted" ? (
                      <button onClick={() => setPushEnabled(true)}
                        aria-label="Enable background notifications"
                        style={{ minHeight: 48, padding: "7px 16px", fontSize: FONT_SIZES.label, fontWeight: 500, background: withAlpha(accent, 0.16), color: accent, border: `1px solid ${withAlpha(accent, 0.35)}`, borderRadius: RADIUS.viewport, cursor: "pointer", fontFamily: "var(--cb-font)" }}>
                        Enable
                      </button>
                    ) : (
                      <span style={{ fontSize: FONT_SIZES.caption, color: P.faint, fontFamily: "var(--cb-font)" }}>
                        Allow desktop notifications first
                      </span>
                    )
                  ) : (
                    <span style={{ fontSize: FONT_SIZES.caption, fontFamily: "var(--cb-font)", letterSpacing: "normal", padding: "4px 12px", borderRadius: RADIUS.viewport, color: P.faint, background: withAlpha(P.faint, 0.12) }}>
                      {pushState === "unsupported" ? "Unavailable" : "…"}
                    </span>
                  )
                }
                last
              />
            </Section>

            {/* The footer is conditional on sign in (audit wave
                step 11, 2026-11-01): the signed in sentence
                promised a guest an Inbox, incoming calls, and a
                watchlist, none of which a guest has. A guest is
                told plainly that these switches belong to an
                account; the signed in sentence is unchanged. */}
            <Section
              title="What to notify me about"
              footer={user
                ? "These live in this browser, like every other preference here. Turning one off stops the notification only. The call still rings in the app, the message still arrives in your Inbox, and the papers still appear on your watchlist."
                : "These live in this browser, like every other preference here. Calls, messages, and watched topics belong to an account, so these switches take effect when you sign in. Turning one off will stop the notification only, never the thing itself."}
            >
              <Row label="Incoming calls" desc="Someone is calling you right now" control={
                <Switch on={notify.call} onChange={(v) => setNotifyKind("call", v)} label="Notify me about incoming calls" />
              } />
              <Row label="Direct messages" desc="A new message in a conversation you're part of" control={
                <Switch on={notify.message} onChange={(v) => setNotifyKind("message", v)} label="Notify me about direct messages" />
              } />
              <Row label="Watched topics" desc="New papers indexed on a topic you're watching" control={
                <Switch on={notify.watch} onChange={(v) => setNotifyKind("watch", v)} label="Notify me about watched topics" />
              } last />
            </Section>

            {notifPerm === "granted" && (
              <Section title="Test" footer="Switch tabs after pressing it. Notifications never fire on the page you're looking at.">
                <Row
                  label="Send a test notification"
                  desc="Confirms notifications actually reach your desktop"
                  onClick={() => {
                    sfx();
                    // No `kind`, so this is never filtered by the toggles
                    // above — a test that silently does nothing because of
                    // a setting is worse than no test.
                    setTimeout(() => cbNotify("Cerebrum", "Notifications are working.", "cb-test"), 2500);
                    toast("Switch away from this tab: the test fires in a few seconds.");
                  }}
                  last
                />
              </Section>
            )}

            {/* E2EE Phase 1.4 — encrypted messaging: recovery phrase, devices,
                backups. Lives on Privacy & data because "who can read my
                messages" is a privacy question. */}
            <EncryptionSettings P={P} accent={accent} at={at} sfx={sfx} Section={Section} Row={Row} />
            {/* Private Vault (zero-knowledge saved work): encrypted saved
                papers, investigations, and collection names. Same tab —
                "who can read my library" is the same privacy question. */}
            <PrivateVaultSettings P={P} accent={accent} sfx={sfx} Section={Section} Row={Row}
              user={user} saved={saved} setSaved={setSaved} history={history} setHistory={setHistory}
              collections={collections} setCollections={setCollections} vaultCtl={vaultCtl} />
          </>)}

          {/* Wave 3 — the contents of this old block were split where they
              belong: Vision and Reading live in the Appearance tab now,
              and Auto-read answers moved to Sound & motion. Nothing was
              removed; the rows are just addressed differently. */}

          {/* Commit 88 — folded into Answers: how an answer is spoken is part
              of what an answer is. */}
          {tab === "sound" && (<>
            <Section title="Sounds">
              <Row label="Sound effects" desc="Click sounds and ambient tones while searching" control={<Switch on={!muted} onChange={(v) => setMuted(!v)} label="Sound effects" />} />
              <Row label="Search ambience" desc="Background tone while a search runs" control={
                <Picker value={soundMode} options={[["pulse", "Pulse"], ["shimmer", "Shimmer"], ["warm", "Warm"], ["minimal", "Minimal"]]} onChange={(v) => { setSoundMode(v); Sfx.preview(v); }} ariaLabel="Search ambience" />
              } last />
            </Section>

            {/* Motion lives here, once — it used to also have a duplicate
                on/off toggle over on the Accessibility tab that read a ref
                (`lastAnimModeRef`) never passed into this component, which
                threw a ReferenceError the instant anyone touched it. One
                control, one place, no crash. */}
            <Section title="Motion" footer="Off quiets every animated surface: backgrounds, the search instrument, video crossfades, entrance effects. Your device's Reduce Motion setting is honored automatically either way.">
              <Row label="Motion" desc="Backgrounds, the search instrument, and entrance effects" control={
                <Picker value={animationMode} options={[["off", "Off"], ["subtle", "Subtle"], ["cinematic", "Full"]]} onChange={setAnimationMode} ariaLabel="Motion" />
              } last={animationMode === "off" && !(user && user.isPro)} />
              {/* 2026-10-05: the members-only footage toggle lived here. The
                  workspace no longer plays film behind it (cinema lives at
                  the door only), so the toggle had nothing to switch. */}
              {/* Settings fix (2026-11-06, defect S4): the speed
                  scales the ambient clock in IntroAtmosphere, the
                  living background on the door and the search
                  home. Shown only in Full: under Subtle the
                  atmosphere draws a still, so a speed control
                  there would govern nothing. The components the
                  old v6.9 comment named no longer exist. */}
              {animationMode === "cinematic" && (
                <div style={{ padding: "12px 0 4px" }}>
                  <LocalSlider label="Animation speed" value={animSpeed} min={0.25} max={2} step={0.25}
                    format={(v) => `${v}×`} onCommit={(v) => { sfx(); setAnimSpeed(v); }} accent={accent} P={P} />
                </div>
              )}
              <Row label="Reduce transparency" desc="Makes panels solid instead of frosted glass" control={<Switch on={reducedTransparency} onChange={(v) => { sfx(); setReducedTransparency(v); }} label="Reduce transparency" />} last />
            </Section>

            <Section title="Auto read" footer="Voice selection is on the Answers tab.">
              <Row label="Auto read answers" desc="Reads new answers aloud automatically" control={<Switch on={autoplay} onChange={(v) => { sfx(); setAutoplay(v); }} label="Auto read" />} last />
            </Section>
          </>)}

          {/* Continues Privacy & data: history, library, watchlist,
              workspace and the two destructive confirmations. A second
              conditional block under the same tab id is deliberate — it
              keeps each block short enough to read at a glance. */}
          {tab === "privacy" && (<>
            <Section title="History & storage" footer={user
              ? "Kept in this browser and synced to your account, so your work follows you to other devices. Erase removes both copies. Queries go to our server to run the search: details in Privacy, above."
              : "Kept in this browser. They never leave your device. Queries go to our server to run the search: details in Privacy, above."}>
              <Row label="Saved conversations" desc={`${(history || []).length} conversation${(history || []).length === 1 ? "" : "s"} kept`} />
              <Row label="Saved articles" desc={`${saved.length} article${saved.length === 1 ? "" : "s"} saved`} last={(history || []).length === 0} />
              {(history || []).length > 0 && (
                <Row label="Clear conversation history" destructive control={
                  <button onClick={() => setClearHistoryOpen(true)} style={{ padding: "6px 16px", minHeight: 48, fontSize: FONT_SIZES.label, color: statusBad(P, paletteName), background: "transparent", border: "none", cursor: "pointer", fontWeight: 500, fontFamily: "var(--cb-font)" }}>Clear</button>
                } last />
              )}
            </Section>

            {/* Wave 3 — the old "Storage" section's Clear-all-data row used
                the same inline Delete/Cancel expander pattern as the other
                destructive confirmations. It is a Dialog sheet now. */}
            <Section title="Erase" footer="Clears conversations, saved articles, and search history, in this browser and in your account's synced copy, and the documents you opened in this browser. Preferences, watched topics, collections, and device encryption keys are kept.">
              <Row label="Clear all data" destructive onClick={() => setClearOpen(true)} last />
            </Section>

            {/* Commit 67 — watched topics were manageable only from the
                home screen's deck card, which meant no way to review or
                prune them once the deck stopped showing them all. */}
            {user && (
              <Section title="Watched topics" footer="You'll hear when new papers land. Silence means nothing was published.">
                {wlLoading ? (
                  <Row label="Loading your watchlist…" last />
                ) : watchlist.length === 0 ? (
                  <Row label="You're not watching any topics" desc="Finish an answer and press 'Watch this topic' to start." last />
                ) : (
                  watchlist.map((w, i) => (
                    <Row
                      key={w.id}
                      label={w.topic}
                      desc={
                        w.newCount > 0
                          ? `${w.newCount} new paper${w.newCount === 1 ? "" : "s"} since you looked`
                          : (w.live ? "Nothing new yet" : "Couldn't check just now")
                      }
                      control={
                        <UIButton P={P} variant="ghost" onClick={async () => {
                          sfx();
                          setWatchlist((prev) => prev.filter((x) => x.id !== w.id));
                          try { await apiDataAction("unwatch-topic", { topic: w.topic }); }
                          catch { loadWatchlist(); }
                        }} style={{ minHeight: 48, padding: "5px 12px", fontSize: FONT_SIZES.label, fontWeight: 500, background: "transparent", color: P.ink2, border: `1px solid ${P.line2}`, borderRadius: RADIUS.viewport, cursor: "pointer", fontFamily: "var(--cb-font)" }}>
                          Unwatch
                        </UIButton>
                      }
                      last={i === watchlist.length - 1}
                    />
                  ))
                )}
              </Section>
            )}

            <Section title="Workspace" footer="Your library, history, collections, diagrams, profile, inbox drafts and unsent messages, Nova progress, Bench sessions and reviews, step checker workings, away news record, and preferences, as JSON. Reimport it anywhere. Documents you opened, watched topics, and what Nova remembers about your visits are not in the file. Note: this exports your data decrypted. If Private Vault is on, the file is readable by anyone who gets it.">
              <Row label="Export workspace" desc="Download your workspace as JSON" control={
                <button onClick={() => {
                  let ttsVoice = "";
                  try { ttsVoice = localStorage.getItem("cb_tts_voice") || ""; } catch (cbErr) { console.error("[Cerebrum] settings.jsx: ttsVoice = localStorage.getItem('cb_tts_voice') || ''; }:", cbErr); }
                  /* Export honesty (2026-11-06): the document now
                     carries every store the section promises, not
                     just the library and preferences: collections,
                     diagrams, the account profile, inbox drafts and
                     outbox, and the Nova learning record as the
                     versioned Nova progress document itself. The
                     bench section (2026-11-15) carries the Bench
                     state the Nova section never held: sessions,
                     reviews, read marks, days, and the last visit
                     stamp, in their stored shapes. */
                  const workspace = buildWorkspaceDocument({
                    version: APP_VERSION_LABEL,
                    exported: new Date().toISOString(),
                    saved, history, collections, diagrams: flowcharts, profile,
                    inbox: {
                      drafts: workspaceReadJSON(WORKSPACE_INBOX_DRAFTS_KEY, {}),
                      outbox: workspaceReadJSON(WORKSPACE_INBOX_OUTBOX_KEY, {}),
                    },
                    nova: buildCortexExport(readWorkspaceLearnState(), new Date()),
                    bench: readWorkspaceBenchState(),
                    derive: readWorkspaceDeriveState(),
                    away: readWorkspaceAwayState(),
                    preferences: { paletteName, accentName, customAccent, answerLength, factCheck: factCheck ? "1" : "0", muted: muted ? "1" : "0", soundMode, citationStyle, animationMode, dataDensity, animSpeed, highContrast: highContrast ? "1" : "0", fontSize, reducedTransparency: reducedTransparency ? "1" : "0", autoplay: autoplay ? "1" : "0", dyslexicFont: dyslexicFont ? "1" : "0", lineSpacing, focusHighlight: focusHighlight ? "1" : "0", typewriter: typewriter ? "1" : "0", readingProfile, notify, ttsVoice },
                  });
                  const blob = new Blob([JSON.stringify(workspace, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url; a.download = `cerebrum-workspace-${Date.now()}.json`;
                  document.body.appendChild(a); a.click(); document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                  sfx();
                  toast("Workspace exported.");
                }} style={{ minHeight: 48, padding: "6px 16px", fontSize: FONT_SIZES.label, fontWeight: 500, background: withAlpha(accent, 0.12), color: accent, border: "none", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "var(--cb-font)" }}>Export JSON</button>
              } />
              <Row label="Import workspace" desc="Restore from a previously exported file" control={
                <label style={{ minHeight: 48, display: "inline-flex", alignItems: "center", padding: "6px 16px", fontSize: FONT_SIZES.label, fontWeight: 500, background: withAlpha(accent, 0.12), color: accent, border: "none", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "var(--cb-font)" }}>
                  Import
                  <input type="file" accept=".json" style={{ display: "none" }} onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    /* Vault locked or readable syncing paused refuses
                       the import the same way it refuses a library
                       change (Dec 17 2026, afternoon Lane E): the
                       imported library would live only in memory and
                       vanish on unlock, or never reach the account. */
                    if (vaultCtl.refuseChange()) return;
                    if (file.size > WORKSPACE_IMPORT_MAX_BYTES) { toast("That file is too large to import here. Nothing was imported.", { tone: "error" }); return; }
                    const reader = new FileReader();
                    reader.onerror = () => { toast("That file could not be read. Nothing was imported.", { tone: "error" }); };
                    reader.onload = () => {
                      /* Validate the whole file into a plan first, and
                         only then ask to replace the workspace. The
                         confirm used to fire before validation, so a
                         file that was never going to import still
                         asked permission to replace everything. */
                      let data;
                      try { data = JSON.parse(reader.result); }
                      catch { toast("Couldn't import that file. It isn't valid workspace JSON.", { tone: "error" }); return; }
                      try {
                        const plan = planWorkspaceImport(data);
                        if (!plan.ok) { toast(plan.error, { tone: "error" }); return; }
                        /* The Nova section is validated by LearnView's own
                           import parser before anything is applied, so a
                           bad learning section refuses the whole file with
                           nothing changed. */
                        let novaState = null;
                        if (plan.nova) {
                          const parsedNova = parseCortexImport(JSON.stringify(plan.nova));
                          if (!parsedNova.ok) { toast(parsedNova.error, { tone: "error" }); return; }
                          novaState = parsedNova.state;
                        }
                        if (vaultCtl.refuseChange()) return;
                        if (!window.confirm("Replace your current workspace (library, history, collections, diagrams, profile, Nova progress, Bench sessions and reviews, step checker workings, away news record, inbox drafts, preferences) with this file? This can't be undone.")) return;
                        /* Every section that can refuse runs first, as
                           one transaction with rollback. The state
                           setters run only after all of it is stored,
                           so a refusal leaves the library standing
                           exactly as it was. */
                        const applied = applyWorkspaceStorageSections(plan, novaState, localStorage);
                        if (!applied.ok) { toast(applied.error, { tone: "error" }); return; }
                        if (plan.saved) setSaved(plan.saved);
                        if (plan.history) setHistory(plan.history);
                        if (plan.collections) setCollections(plan.collections);
                        if (plan.diagrams) setFlowcharts(plan.diagrams);
                        if (plan.profile) setProfile(plan.profile);
                        // Export writes preferences; restore them too so an
                        // import actually brings the workspace back whole.
                        if (plan.preferences) applyWorkspacePreferences(plan.preferences);
                        sfx();
                        if (plan.skipped && plan.skipped.length) {
                          toast("Workspace imported. Some parts could not be read and were left as they were: " + plan.skipped.join(", ") + ".", { tone: "error" });
                        } else {
                          toast("Workspace imported.");
                        }
                      } catch {
                        toast("Couldn't import that file. It isn't valid workspace JSON.", { tone: "error" });
                      }
                    };
                    reader.readAsText(file);
                  }} />
                </label>
              } last />
            </Section>

            {/* Commit 67 — there was no way back. Every control on the
                Appearance and Sound & motion tabs writes a cookie, and a
                person who changed eight of them experimenting had to
                remember and reverse each one by hand. */}
            <Section title="Preferences" footer="Preferences only. Your library and history are untouched.">
              <Row label="Reset all settings" desc="Puts every preference back to its default" onClick={() => setResetOpen(true)} last />
            </Section>
          </>)}

          {/* Wave 3 — diagnostics and credits are no longer filed next to
              library management. About is where you look when something
              feels wrong or you want to know what you're running. */}
          {tab === "about" && (<>
            <Section title="Keyboard shortcuts">
              <div style={{ padding: "4px 0" }}>
                {[[kbdLabel("K"), "Search"], [kbdLabel("J"), "New investigation"], [kbdLabel("B"), "Saved articles"], [kbdLabel("/"), "Settings"], [kbdLabel("D"), "Toggle light / dark"], ["Esc", "Back to search"]].map(([key, desc], i, arr) => (
                  <div key={desc} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: i < arr.length - 1 ? `1px solid ${divider}` : "none" }}>
                    <span style={{ fontSize: FONT_SIZES.body, color: P.ink, fontWeight: 500, fontFamily: "var(--cb-font)" }}>{desc}</span>
                    <kbd style={{ fontSize: FONT_SIZES.label, fontFamily: TYPE.mono.fontFamily, color: P.faint, background: P.dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)", padding: "3px 8px", borderRadius: RADIUS.md, fontWeight: 500 }}>{key}</kbd>
                  </div>
                ))}
              </div>
            </Section>

            {/* Commit 59 — surfaced here rather than hidden behind a
                developer flag: on this project a feature can be fully built
                and still appear broken because one backend file didn't make
                it into the repo, and until now the only symptom was silence. */}
            <Section title="System status">
              <SystemStatus P={P} accent={accent} />
            </Section>

            {/* Commit 91 — presence of every environment variable the app
                reads, in one place. Founder-only. */}
            <Section title="Configuration" footer="Which environment variables Cloudflare is actually serving. Values are never shown, only whether one is present.">
              <ConfigStatus P={P} accent={accent} />
            </Section>

            <Section title="About">
              <Row label="Version" control={<span style={{ fontSize: FONT_SIZES.body, color: P.faint, fontFamily: "var(--cb-font)" }}>{APP_VERSION_LABEL}</span>} />
              <Row label="Built by" control={<span style={{ fontSize: FONT_SIZES.body, color: accent, fontWeight: 500 }}>Vaticay</span>} last />
            </Section>
          </>)}
        </div>
        </div>
      </div>

      {/* Wave 3 — the destructive confirmations. Sheets on mobile, small
          dialogs on desktop, via the Dialog primitive (focus trap, Escape,
          scroll lock). Each restates exactly what will happen and what
          will not, and each has one primary action. */}
      {clearOpen && (
        <Dialog label="Clear all data" onClose={() => setClearOpen(false)} zIndex={240}>
          <p style={{ fontSize: FONT_SIZES.body, fontWeight: 400, color: P.ink, lineHeight: 1.6, margin: "0 0 8px", fontFamily: "var(--cb-font)" }}>
            Clear your conversations, saved articles, and search history, in this browser and in your account's synced copy, and your Bench sessions, Nova progress, and step checker workings in this browser, along with the record of which away news the Desk has already shown you. Your inbox drafts, unsent question draft, and old Nova learning record in this browser go too, and so do the documents you opened in this browser. What Nova remembers about your visits goes too.
          </p>
          <p style={{ fontSize: FONT_SIZES.label, fontWeight: 400, color: P.ink2, lineHeight: 1.6, margin: 0, fontFamily: "var(--cb-font)" }}>
            Preferences, watched topics, collections, diagrams, your profile, and this device's encryption keys are kept. This can't be undone.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20, flexWrap: "wrap" }}>
            <UIButton P={P} variant="ghost" onClick={() => setClearOpen(false)} style={{ padding: "12px 16px", minHeight: 48, fontSize: FONT_SIZES.label, fontWeight: 500, background: "transparent", color: P.ink2, border: `1px solid ${P.line2}`, borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "var(--cb-font)" }}>Keep my data</UIButton>
            <UIButton P={P} variant="ghost" onClick={() => { if (vaultCtl.refuseChange()) return; setSessions([]); setSaved([]); if (onClearHistory) onClearHistory(); else setHistory([]); const failed = [...clearWorkspaceBenchState(localStorage), ...clearWorkspaceDeriveState(localStorage), ...clearWorkspaceAwayState(localStorage), ...clearWorkspaceLocalRecords(localStorage), ...clearWorkspaceDocuments()]; setClearOpen(false); sfx(); const failureCopy = clearEverythingFailureCopy(failed); if (failureCopy) toast(failureCopy, { tone: "error" }); else toast("Cleared. Your library, history and Bench are empty."); }} style={{ padding: "12px 16px", minHeight: 48, fontSize: FONT_SIZES.label, fontWeight: 500, background: "#d13438", color: "#fff", border: "none", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "var(--cb-font)" }}>Clear everything</UIButton>
          </div>
        </Dialog>
      )}
      {clearHistoryOpen && (
        <Dialog label="Clear conversation history" onClose={() => setClearHistoryOpen(false)} zIndex={240}>
          <p style={{ fontSize: FONT_SIZES.body, fontWeight: 400, color: P.ink, lineHeight: 1.6, margin: "0 0 8px", fontFamily: "var(--cb-font)" }}>
            Clear your conversation history, in this browser and in your account's synced copy.
          </p>
          <p style={{ fontSize: FONT_SIZES.label, fontWeight: 400, color: P.ink2, lineHeight: 1.6, margin: 0, fontFamily: "var(--cb-font)" }}>
            Your saved articles, preferences, watched topics, collections, and documents are kept. This can't be undone.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20, flexWrap: "wrap" }}>
            <UIButton P={P} variant="ghost" onClick={() => setClearHistoryOpen(false)} style={{ padding: "12px 16px", minHeight: 48, fontSize: FONT_SIZES.label, fontWeight: 500, background: "transparent", color: P.ink2, border: `1px solid ${P.line2}`, borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "var(--cb-font)" }}>Keep my history</UIButton>
            <UIButton P={P} variant="ghost" onClick={() => { if (vaultCtl.refuseChange()) return; if (onClearHistory) onClearHistory(); else setHistory([]); setClearHistoryOpen(false); sfx(); }} style={{ padding: "12px 16px", minHeight: 48, fontSize: FONT_SIZES.label, fontWeight: 500, background: "#d13438", color: "#fff", border: "none", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "var(--cb-font)" }}>Clear history</UIButton>
          </div>
        </Dialog>
      )}
      {resetOpen && (
        <Dialog label="Reset all settings" onClose={() => setResetOpen(false)} zIndex={240}>
          <p style={{ fontSize: FONT_SIZES.body, fontWeight: 400, color: P.ink, lineHeight: 1.6, margin: "0 0 8px", fontFamily: "var(--cb-font)" }}>
            Put every preference back to its default: theme, accent, sounds, motion, answer style, notifications, everything on the Appearance, Sound & motion, and Answers tabs.
          </p>
          <p style={{ fontSize: FONT_SIZES.label, fontWeight: 400, color: P.ink2, lineHeight: 1.6, margin: 0, fontFamily: "var(--cb-font)" }}>
            Your library, history and watchlist are untouched.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20, flexWrap: "wrap" }}>
            <UIButton P={P} variant="ghost" onClick={() => setResetOpen(false)} style={{ padding: "12px 16px", minHeight: 48, fontSize: FONT_SIZES.label, fontWeight: 500, background: "transparent", color: P.ink2, border: `1px solid ${P.line2}`, borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "var(--cb-font)" }}>Cancel</UIButton>
            <button onClick={() => { resetAllSettings(); setResetOpen(false); }} style={{ padding: "12px 16px", minHeight: 48, fontSize: FONT_SIZES.label, fontWeight: 500, background: accent, color: at, border: "none", borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "var(--cb-font)" }}>Reset settings</button>
          </div>
        </Dialog>
      )}
      {deleteOpen && (
        <Dialog label="Delete account" onClose={() => setDeleteOpen(false)} zIndex={240}>
          <p style={{ fontSize: FONT_SIZES.body, fontWeight: 400, color: P.ink, lineHeight: 1.6, margin: "0 0 8px", fontFamily: "var(--cb-font)" }}>
            Permanently delete your account and all its data: email, library, history, everything on our servers. The documents you opened in this browser are removed from this browser too. Your steps in the step checker are removed from this browser too. They live only in this browser, so there is no copy to bring back. Nova progress lives in this browser, not on our servers, so it stays in this browser after deletion. Clear all data in Settings removes it too.
          </p>
          <p style={{ fontSize: FONT_SIZES.label, fontWeight: 400, color: P.ink2, lineHeight: 1.6, margin: 0, fontFamily: "var(--cb-font)" }}>
            Immediately, and for good. If you have an active subscription,{" "}
            <button onClick={async () => { try { const r = await apiProPost("create-portal", {}); window.location.href = r.url; } catch { toast("Couldn't open billing. Try again?", { tone: "error" }); } }} style={{ background: "none", border: "none", padding: 0, color: accent, cursor: "pointer", fontSize: "inherit", fontWeight: 500, fontFamily: "var(--cb-font)", textDecoration: "underline" }}>cancel it in the billing portal</button>{" "}
            first. We will not delete the account while a subscription is still live.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20, flexWrap: "wrap" }}>
            <UIButton P={P} variant="ghost" onClick={() => setDeleteOpen(false)} style={{ padding: "12px 16px", minHeight: 48, fontSize: FONT_SIZES.label, fontWeight: 500, background: "transparent", color: P.ink2, border: `1px solid ${P.line2}`, borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "var(--cb-font)" }}>Keep my account</UIButton>
            <button onClick={async () => { await submitDeleteAccount(); }} disabled={delBusy} style={{ padding: "12px 16px", minHeight: 48, fontSize: FONT_SIZES.label, fontWeight: 500, background: "#d13438", color: "#fff", border: "none", borderRadius: RADIUS.md, cursor: delBusy ? "default" : "pointer", fontFamily: "var(--cb-font)", opacity: delBusy ? 0.6 : 1 }}>{delBusy ? "Deleting…" : "Delete my account"}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
export { SettingsView };

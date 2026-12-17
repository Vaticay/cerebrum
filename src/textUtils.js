/**
 * textUtils.js — pure text, citation, and formatting utilities.
 *
 * Extracted from CerebrumApp.jsx (monolith split, 2026-10-07).
 * No React state, no DOM, no side effects (except React.createElement in
 * renderCleanTitle). Safe to import anywhere, including tests.
 */

import React from "react";

/* Pass 6: Zotero failures reach the user as plain sentences, never a raw
   fetch/HTTP error string. Shared by the evidence view's inline form and
   the conversation-level send. */
export function zoteroErrorMessage(e) {
  const raw = String(e && e.message || "");
  if (/401|403|forbidden|unauthorized/i.test(raw)) return "That API key or user ID looks wrong: double-check them in your Zotero account settings.";
  if (/network|fetch|failed to fetch/i.test(raw)) return "Couldn't reach Zotero. Check your connection and try again.";
  return "Couldn't save to Zotero right now. Try again in a moment.";
}
// Paper metadata (title, authors, journal) comes from external scholarly APIs
// — several of which (Zenodo, DOAJ, CORE, BASE, OpenAIRE) index self-deposited
// records with no HTML sanitization on the backend. Any of those fields can
// contain raw markup. This MUST be applied before anything derived from them
// is passed to dangerouslySetInnerHTML, or a maliciously-titled "paper" could
// run arbitrary script in every visitor's browser on this origin.
export function escapeHtml(str) {
  return String(str == null ? "" : str).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

// Upstream entities can still reach the answer body itself: the model copies
// strings like "&#x2009;" verbatim out of source abstracts into its prose.
// Decoded at render so readers never see raw entities. Rendered as React
// text children (never innerHTML), so decoding cannot introduce markup.
export const HTML_NAMED_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'",
  nbsp: " ", thinsp: " ", ensp: " ", emsp: " ",
  ndash: "–", mdash: "—", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  trade: "™", reg: "®", copy: "©", deg: "°",
  /* Greek letters and the common symbols abstracts actually carry.
     The old table covered about twenty names, so an answer copying
     &alpha;, &micro;, &plusmn; or &le; out of a source showed the
     reader raw entity text. Keys are case sensitive where the
     entity is: &Delta; and &delta; are different letters. */
  Alpha: "Α", Beta: "Β", Gamma: "Γ", Delta: "Δ", Epsilon: "Ε", Zeta: "Ζ",
  Eta: "Η", Theta: "Θ", Iota: "Ι", Kappa: "Κ", Lambda: "Λ", Mu: "Μ",
  Nu: "Ν", Xi: "Ξ", Omicron: "Ο", Pi: "Π", Rho: "Ρ", Sigma: "Σ",
  Tau: "Τ", Upsilon: "Υ", Phi: "Φ", Chi: "Χ", Psi: "Ψ", Omega: "Ω",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", zeta: "ζ",
  eta: "η", theta: "θ", iota: "ι", kappa: "κ", lambda: "λ", mu: "μ",
  nu: "ν", xi: "ξ", omicron: "ο", pi: "π", rho: "ρ", sigma: "σ",
  sigmaf: "ς", tau: "τ", upsilon: "υ", phi: "φ", chi: "χ", psi: "ψ",
  omega: "ω", thetasym: "ϑ", upsih: "ϒ", piv: "ϖ", micro: "µ", plusmn: "±",
  le: "≤", ge: "≥", ne: "≠", approx: "≈", times: "×", divide: "÷",
  minus: "−", infin: "∞", radic: "√", prop: "∝", part: "∂", nabla: "∇",
  isin: "∈", notin: "∉", ni: "∋", prod: "∏", sum: "∑", lowast: "∗",
  bull: "•", prime: "′", Prime: "″", oline: "‾", frasl: "⁄", real: "ℜ",
  image: "ℑ", alefsym: "ℵ", larr: "←", uarr: "↑", rarr: "→", darr: "↓",
  harr: "↔", crarr: "↵", forall: "∀", exist: "∃", empty: "∅", and: "∧",
  or: "∨", cap: "∩", cup: "∪", int: "∫", there4: "∴", sim: "∼",
  cong: "≅", equiv: "≡", sub: "⊂", sup: "⊃", nsub: "⊄", sube: "⊆",
  supe: "⊇", oplus: "⊕", otimes: "⊗", perp: "⊥", sdot: "⋅", lceil: "⌈",
  rceil: "⌉", lfloor: "⌊", rfloor: "⌋", lang: "⟨", rang: "⟩", loz: "◊",
  spades: "♠", clubs: "♣", hearts: "♥", diams: "♦", iexcl: "¡", cent: "¢",
  pound: "£", curren: "¤", yen: "¥", brvbar: "¦", sect: "§", uml: "¨",
  ordf: "ª", laquo: "«", not: "¬", shy: "\u00ad", macr: "¯", acute: "´",
  para: "¶", middot: "·", cedil: "¸", sup1: "¹", sup2: "²", sup3: "³",
  ordm: "º", raquo: "»", frac14: "¼", frac12: "½", frac34: "¾", iquest: "¿",
  Agrave: "À", Aacute: "Á", Acirc: "Â", Atilde: "Ã", Auml: "Ä", Aring: "Å",
  AElig: "Æ", Ccedil: "Ç", Egrave: "È", Eacute: "É", Ecirc: "Ê", Euml: "Ë",
  Igrave: "Ì", Iacute: "Í", Icirc: "Î", Iuml: "Ï", ETH: "Ð", Ntilde: "Ñ",
  Ograve: "Ò", Oacute: "Ó", Ocirc: "Ô", Otilde: "Õ", Ouml: "Ö", Oslash: "Ø",
  Ugrave: "Ù", Uacute: "Ú", Ucirc: "Û", Uuml: "Ü", Yacute: "Ý", THORN: "Þ",
  szlig: "ß", agrave: "à", aacute: "á", acirc: "â", atilde: "ã", auml: "ä",
  aring: "å", aelig: "æ", ccedil: "ç", egrave: "è", eacute: "é", ecirc: "ê",
  euml: "ë", igrave: "ì", iacute: "í", icirc: "î", iuml: "ï", eth: "ð",
  ntilde: "ñ", ograve: "ò", oacute: "ó", ocirc: "ô", otilde: "õ", ouml: "ö",
  oslash: "ø", ugrave: "ù", uacute: "ú", ucirc: "û", uuml: "ü", yacute: "ý",
  thorn: "þ", yuml: "ÿ", OElig: "Œ", oelig: "œ", Scaron: "Š", scaron: "š",
  Yuml: "Ÿ", fnof: "ƒ", circ: "ˆ", tilde: "˜", zwnj: "\u200c", zwj: "\u200d",
  lrm: "\u200e", rlm: "\u200f", sbquo: "‚", bdquo: "„", dagger: "†", Dagger: "‡",
  permil: "‰", lsaquo: "‹", rsaquo: "›", euro: "€",
};
export function decodeHtmlEntities(s) {
  return String(s == null ? "" : s).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, ent) => {
    if (ent[0] === "#") {
      const code = ent[1] === "x" || ent[1] === "X" ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      /* A surrogate code point is not a character; decoding it
         planted a lone surrogate in the answer text. Leave the raw
         entity standing instead. */
      if (Number.isFinite(code) && code > 0 && code < 0x110000 && !(code >= 0xd800 && code <= 0xdfff)) {
        try { return String.fromCodePoint(code); } catch { return m; }
      }
      return m;
    }
    const named = HTML_NAMED_ENTITIES[ent] !== undefined ? HTML_NAMED_ENTITIES[ent] : HTML_NAMED_ENTITIES[ent.toLowerCase()];
    return named !== undefined ? named : m;
  });
}

// v33: some upstream scholarly metadata (Crossref/PubMed/OpenAlex title
// fields, in particular) carries basic HTML formatting for chemical
// formulas and species/genus names — "CO<sub>2</sub> capture", "<i>E.
// coli</i> biofilms". Every title in this app rendered as a plain React
// text child, which is safe (React auto-escapes string children) but shows
// the literal tag characters to the reader instead of the subscript/italic
// they're meant to convey — the "<sub>0.5</sub>" bug this fixes. The fix is
// deliberately NOT dangerouslySetInnerHTML on raw title text — that would
// hand an upstream API this app doesn't control a way to run arbitrary
// HTML/script in every visitor's browser. Instead this parses ONLY four
// whitelisted, well-known-safe formatting tags into real React elements;
// everything else in the string — including any other tag-like substring —
// is emitted as a plain string segment, which React renders as an inert
// text node exactly like before, never as markup.
export const TITLE_SAFE_TAG_RE = /<(sub|sup|i|b)>([^<]*)<\/\1>/gi;
export function renderCleanTitle(raw) {
  const title = raw || "";
  if (!/<(sub|sup|i|b)>/i.test(title)) return title;
  const parts = [];
  let last = 0, m, key = 0;
  TITLE_SAFE_TAG_RE.lastIndex = 0;
  while ((m = TITLE_SAFE_TAG_RE.exec(title))) {
    if (m.index > last) parts.push(title.slice(last, m.index));
    parts.push(React.createElement(m[1].toLowerCase(), { key: key++ }, m[2]));
    last = TITLE_SAFE_TAG_RE.lastIndex;
  }
  if (last < title.length) parts.push(title.slice(last));
  return parts;
}

/* Plain-text twin of renderCleanTitle: for aria-labels and other string
   contexts. renderCleanTitle returns an ARRAY of React nodes when safe
   tags are present, which stringifies to "[object Object]" inside a
   template literal — this strips the tags instead. */
export function cleanTitleText(raw) {
  return String(raw || "").replace(/<\/?(sub|sup|i|b)>/gi, "");
}

/* Investigation titles are the user's own raw questions — "tempretures",
   "explain the phyla in BSFL gut". Display tidies them: trim, collapse
   whitespace, capitalise the first letter. The stored value is untouched
   (rename edits the real thing), so this is presentation only, applied
   everywhere an investigation title is shown. */
export function tidyQuestionTitle(raw) {
  const t = String(raw == null ? "" : raw).trim().replace(/\s+/g, " ");
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

/* Characters that occupy space in a string but paint nothing: the
   zero width family, word joiners, the soft hyphen, combining marks
   that attach to nothing, and the bidi marks. String.trim() does not
   remove most of them (they are format characters, not whitespace),
   so a title made only of them passes a trimmed length check and
   then renders as a blank line in every list that shows it. */
export const INVISIBLE_TITLE_CHARS_RE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u206A-\u206F\u2800\uFEFF\uFFA0]/g;

/* The honest visible text of an investigation title, or "" when the
   title carries nothing a reader can see. Only a string or a number
   can be a title at all: a stored object or array carries no text
   of its own (an object would stringify to "[object Object]"),
   so it resolves to no visible text and the caller falls through
   to the question. For text, strips the invisible characters
   above, then trims and collapses whitespace the way
   tidyQuestionTitle does. Every surface that decides whether a
   stored title exists should ask this, not the raw string. */
export function visibleTitleText(raw) {
  if (typeof raw !== "string" && typeof raw !== "number") return "";
  return String(raw).replace(INVISIBLE_TITLE_CHARS_RE, "").trim().replace(/\s+/g, " ");
}

/* The label a history entry carries in answer lists: its own title
   when the title has visible text, else the first turn's question
   when that has visible text, else the caller's fallback. A stored
   record always keeps its question in the turns even when its title
   field is blank or invisible, so the question is the honest label
   before any placeholder is. */
export function historyEntryLabel(h, fallback = "Untitled answer") {
  const fromTitle = visibleTitleText(h && h.title);
  if (fromTitle) return fromTitle;
  const turns = (h && h.turns) || [];
  const first = turns[0];
  const fromTurn = visibleTitleText(first && first.q);
  if (fromTurn) return fromTurn;
  return fallback;
}

// Identity key for a source used across dedup / save / pin state. Was
// `(s.title || "").toLowerCase()` in half a dozen places — when two distinct
// sources both lack a title (not uncommon: some Zenodo/CORE/BASE records
// have no title field), they collapse to the same key "". That meant the
// second untitled source silently disappeared from dedup (bug), and toggling
// save/pin on one untitled source affected every other untitled source's
// state (bug). Falling back to `url` before giving up keeps two different
// untitled papers distinct in the overwhelmingly common case where they at
// least have different URLs.
/* Title identity, shared by sourceKey and sourceKeys so the two
   cannot drift. Letters and numbers in any script count: the old
   a to z filter stripped a Chinese, Arabic, or Cyrillic title down
   to nothing, so two different papers with no DOI and no URL both
   keyed to the empty url key and dedupe, save, and pin state
   treated them as one paper. Accents still fold through NFKD. */
function normalizedSourceTitle(s) {
  const title = s && (typeof s.title === "string" || typeof s.title === "number") ? String(s.title) : "";
  return title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}
function cleanDoiCandidate(raw) {
  let doi = String(raw || "").trim();
  try { doi = decodeURIComponent(doi); } catch { /* keep the raw form */ }
  doi = doi.replace(/^doi:\s*/i, "").replace(/^https?:\/\/(dx\.|www\.)?doi\.org\//i, "")
    .toLowerCase().trim().replace(/\/+$/, "").replace(/[.,;:!?)\]]+$/, "");
  return /^10\.\d{4,9}\//.test(doi) ? doi : "";
}
function normalizedSourceDoi(s) {
  if (!s || typeof s !== "object") return "";
  const raw = typeof s.doi === "string" || typeof s.doi === "number" ? s.doi : s.DOI;
  const fromField = cleanDoiCandidate(raw);
  if (fromField) return fromField;
  /* A DOI held only inside a doi.org url is still the paper DOI
     (2026-12-17, Library item 4): without mining it, the same paper
     saved once that way and once with a doi field keyed apart and
     saved twice. */
  const url = typeof s.url === "string" ? s.url.trim() : "";
  const m = url.match(/^(?:https?:\/\/)?(?:dx\.|www\.)?doi\.org\/(.+)$/i);
  return m ? cleanDoiCandidate(m[1]) : "";
}
export function sourceKey(s) {
  // DOI first when present: the backend dedupes on DOI-vs-title key
  // intersection, so the frontend key must agree or the same paper (one
  // record with a DOI, one without) accumulates as two entries in the
  // cumulative source list. Title is normalized the same way the backend
  // does (case/punctuation/whitespace-insensitive) so both ends collapse
  // the same pairs.
  if (!s) return "";
  const doi = normalizedSourceDoi(s);
  if (doi) return "doi:" + doi;
  const t = normalizedSourceTitle(s);
  if (t) return "title:" + t;
  const u = String(typeof s.url === "string" ? s.url : "").toLowerCase().trim();
  /* No title and no url is no identity at all (2026-12-17, Library
     item 4). The bare url key made every blank record the same
     record. Empty lets the index fallbacks at the call sites work. */
  return u ? "url:" + u : "";
}

/* Library record identity (2026-12-17, Library item 4). sourceKey
   alone collapses different papers that share a generic title, so
   removing one Editorial removed both. A saved record keys on its
   mined DOI first, else its normalized title with its year and its
   first author family name, else its url, else nothing. The url
   does not join a titled key, so the same paper reached through two
   urls still keys as one record. */
const FAMILY_PARTICLES = new Set([
  "van", "von", "der", "den", "de", "del", "della", "di", "le", "la",
  "bin", "ibn", "al", "ter", "ten", "vanden", "vander",
]);
function foldIdentityText(value) {
  return String(value || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}
function isInitialsToken(token) {
  const t = String(token || "").replace(/\./g, "");
  return /^\p{L}$/u.test(t) || /^[A-Z]{2,3}$/.test(t);
}
function familyFromNameTokens(tokens) {
  if (!tokens.length) return "";
  /* Display form puts the family name first and initials after it:
     Dong J, Storey KB, van Neerbos F. */
  let end = tokens.length;
  while (end > 1 && isInitialsToken(tokens[end - 1])) end--;
  if (end < tokens.length) return foldIdentityText(tokens.slice(0, end).join(" "));
  if (tokens.length === 1) return foldIdentityText(tokens[0]);
  const last = tokens[tokens.length - 1];
  const before = tokens[tokens.length - 2].toLowerCase().replace(/\./g, "");
  if (FAMILY_PARTICLES.has(before)) return foldIdentityText(before + " " + last);
  return foldIdentityText(last);
}
function firstAuthorFamily(s) {
  let value = "";
  for (const candidate of [s.authorsFull, s.allAuthors, s.authors, s.author]) {
    if (typeof candidate === "string" && candidate.trim()) { value = candidate; break; }
    if (Array.isArray(candidate) && candidate.length) { value = candidate[0]; break; }
    if (candidate && typeof candidate === "object" && (candidate.family || candidate.lastName || candidate.name)) { value = candidate; break; }
  }
  if (value && typeof value === "object") value = value.family || value.lastName || value.name || "";
  let raw = String(value || "").trim().replace(/\s+et\s+al\.?$/i, "").trim();
  if (!raw) return "";
  raw = raw.split(";")[0].split(/\s+and\s+/i)[0].trim();
  if (raw.includes(",")) {
    const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const firstTokens = parts[0].split(/\s+/).filter(Boolean);
      /* Doe, Jane names the family name before the comma. Jane Doe,
         John Smith and Dong J, Zhan X carry the whole first author
         before it. */
      if (firstTokens.length === 1) return foldIdentityText(parts[0]);
      return familyFromNameTokens(firstTokens);
    }
    raw = parts[0] || "";
  }
  return familyFromNameTokens(raw.split(/\s+/).filter(Boolean));
}
export function savedKey(s) {
  if (!s || typeof s !== "object") return "";
  const doi = normalizedSourceDoi(s);
  if (doi) return "doi:" + doi;
  const t = normalizedSourceTitle(s);
  if (t) {
    const yearMatch = String(s.year == null ? "" : s.year).match(/\d{4}/);
    return "saved:" + t + "|" + (yearMatch ? yearMatch[0] : "") + "|" + firstAuthorFamily(s);
  }
  const u = String(typeof s.url === "string" ? s.url : "").toLowerCase().trim();
  return u ? "url:" + u : "";
}

/* Every key a source record carries, strongest first — the frontend mirror
 * of the backend\u2019s paperDedupeKeys(). Two records are the same source
 * when ANY key intersects, which is what catches \u201cseen with DOI on one
 * turn, seen without on the next\u201d. Used by the cumulative source
 * accumulator; sourceKey() (single strongest key) remains for save/pin
 * identity. */
export function sourceKeys(s) {
  const keys = [];
  const push = (k) => { if (k && !keys.includes(k)) keys.push(k); };
  if (s) {
    const doi = normalizedSourceDoi(s);
    if (doi) push("doi:" + doi);
    const t = normalizedSourceTitle(s);
    if (t) push("title:" + t);
    const u = String(typeof s.url === "string" ? s.url : "").toLowerCase().trim();
    if (u) push("url:" + u);
  }
  return keys.length ? keys : [""];
}

// Only allow http(s) URLs into href/target=_blank. Paper URLs come from
// external, self-deposited scholarly metadata (Zenodo, DOAJ, CORE, BASE,
// OpenAIRE) with no guarantee they're sane — a "javascript:" or "data:" URL
// in that field would execute when clicked. Defense in depth alongside the
// HTML-escaping fix in BibEntry.
export function safeHref(url) {
  const u = (url || "").trim();
  return /^https?:\/\//i.test(u) ? u : "#";
}

/* Pass 4 — plain-text export helper. Answers are stored as markdown; the
   TXT export needs readable prose, not fences and hashes. This strips the
   common constructs (fences, headings, emphasis, links, list markers) and
   leaves everything else verbatim — it never invents or reorders content. */
export function stripMarkdown(md) {
  return String(md || "")
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/```/g, ""))
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Every video object search.js/videos.js hands back already carries a
// pre-validated 11-character id (see videos.js's YT_ID_RE check on the
// piped/invidious path) — prefer that directly and only fall back to
// parsing it out of the stored watch/shorts/youtu.be URL for anything
// older or from a path that didn't set `id`. Returns null rather than a
// guess when nothing usable is found, so a caller never embeds garbage.
export const YT_ID_RE = /^[\w-]{11}$/;
export function getYouTubeId(v) {
  if (v && v.id && YT_ID_RE.test(v.id)) return v.id;
  /* The host must actually be YouTube, and the id must be the whole
     segment or parameter. The old pattern matched a youtube.com
     path on any host and took the first 11 characters of a longer
     id, embedding a video nobody named. */
  let parsed;
  try { parsed = new URL(String((v && v.url) || "")); } catch { return null; }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  const host = parsed.hostname.toLowerCase();
  const segment = parsed.pathname.split("/").filter(Boolean);
  if (host === "youtu.be" || host === "www.youtu.be") {
    return segment.length === 1 && YT_ID_RE.test(segment[0]) ? segment[0] : null;
  }
  const youtubeHosts = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"]);
  if (!youtubeHosts.has(host)) return null;
  if (segment.length === 1 && segment[0] === "watch") {
    const id = parsed.searchParams.get("v") || "";
    return YT_ID_RE.test(id) ? id : null;
  }
  if (segment.length === 2 && ["shorts", "embed", "live", "v"].includes(segment[0])) {
    return YT_ID_RE.test(segment[1]) ? segment[1] : null;
  }
  return null;
}

/* Journal-name display casing.
   Venue names arrive from a dozen APIs with a dozen casings — "Frontiers
   in Genome Editing" from one, "frontiers in genome editing" from
   another. An all-lowercase venue in a citation list reads as a data bug
   even when the paper is real, so normalize the unambiguous cases:
   all-lowercase (or all-uppercase) names get title-cased with small words
   kept low. Anything already mixed-case ("Nature", "eLife", "PLOS ONE")
   is trusted as-is — the API knew better than we do. A short dictionary
   pins the stylings title-casing would mangle. */
export const JOURNAL_STYLE = {
  "plos one": "PLOS ONE", "pnas": "PNAS", "jama": "JAMA", "bmj": "BMJ",
  "elife": "eLife", "peerj": "PeerJ", "biorxiv": "bioRxiv",
  "medrxiv": "medRxiv", "arxiv": "arXiv", "f1000research": "F1000Research",
  "ssrn": "SSRN",
};
export const JOURNAL_SMALL_WORDS = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "in", "nor", "of", "on", "or", "per", "the", "to", "v", "v.", "via", "vs", "vs."]);
/* Names that are indexes, aggregators, or repositories — not publication
   venues. They arrive in the journal slot when an API has no real venue
   (a `publisher` of "eScholarship, University of California", a bare
   "CORE"), and rendering them as the venue misleads. Drop them; every
   display site already handles an empty venue gracefully. */
export const JOURNAL_DENYLIST = new Set([
  "core", "base", "openaire", "openalex", "semantic scholar", "crossref",
  "europe pmc", "europepmc", "pubmed", "pmc", "doaj", "web",
  "escholarship", "escholarship, university of california",
]);
export function formatJournalName(raw) {
  const j = String(raw || "").trim();
  if (!j) return j;
  const low = j.toLowerCase().replace(/\s+/g, " ");
  if (JOURNAL_DENYLIST.has(low)) return "";
  if (/[a-z]/.test(j) && /[A-Z]/.test(j)) return j; // already cased: trust it
  if (JOURNAL_STYLE[low]) return JOURNAL_STYLE[low];
  if (low.startsWith("plos ")) return "PLOS " + low.slice(5).replace(/\b\w/g, (c) => c.toUpperCase());
  if (low.startsWith("ieee ")) return "IEEE " + formatJournalName(low.slice(5));
  return low.split(/\s+/).map((w, i) =>
    (i > 0 && JOURNAL_SMALL_WORDS.has(w)) ? w : w.charAt(0).toUpperCase() + w.slice(1)
  ).join(" ");
}
/* Citation counts are a quality signal with a shelf life. "0 citations"
   on a paper published this year is expected, not informative — but on a
   ten-year-old paper it is a genuine red flag, and distinct from a count
   the APIs never returned. So: positive counts always show; an honest
   zero shows only when the paper is old enough that zero means something;
   otherwise nothing renders, and unknown stays unknown. */
export function formatCitationCount(citations, year, noun = "citation") {
  /* A count is a whole number or it is unknown. NaN used to fall
     through to the zero branch and print an invented 0 citations,
     Infinity printed as an infinity count, and a fraction printed
     as a fraction of a citation. Unknown stays unknown: nothing
     renders. */
  if (!Number.isInteger(citations) || citations < 0) return "";
  const word = typeof noun === "string" && noun ? noun : "citation";
  if (citations > 0) return `${citations.toLocaleString()} ${word}${citations === 1 ? "" : "s"}`;
  const y = parseInt(year, 10);
  if (y && y <= new Date().getFullYear() - 2) return `0 ${word}s`;
  return "";
}
export function formatCitation(source, style, index) {
  const s = source && typeof source === "object" ? source : {};
  /* Stored and server records do not all carry authors as one
     string; an array of names threw on authors.trim and took the
     whole bibliography export down. Names join the way the string
     form already reads, and anything unusable reads as no authors
     rather than as object text. The other fields get the same
     guard for the same reason. */
  const textField = (v) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
  const authors = Array.isArray(s.authors)
    ? s.authors.map((a) => textField(a && typeof a === "object" ? (a.name || a.fullName) : a).trim()).filter(Boolean).join(", ")
    : textField(s.authors);
  const title = textField(s.title) || "Untitled";
  const journal = formatJournalName(textField(s.journal));
  const year = textField(s.year) || "n.d.";
  const url = textField(s.url);
  // v28 fix: every style below used to unconditionally append ". " after
  // `authors` — fine when authors is a plain name list ("Smith J, Doe A"),
  // but the backend's own authors string sometimes already ends in "et
  // al." (already period-terminated), so blindly appending another "."
  // produced "et al.." — a real, visible double-period, not a one-off.
  // Trim first, then only add a period if one isn't already there.
  const authorsPart = (() => {
    const a = authors.trim();
    if (!a) return "";
    return (a.endsWith(".") ? a : a + ".") + " ";
  })();
  /* Commit 95 — the same double period, one field over.
     v28 fixed it for the author string and stopped there. Titles have
     exactly the same problem and it is far more visible: PubMed ships a
     great many titles already terminated with a full stop ("...Gut
     Microbiome Functions."), and every style below appends its own, so
     real bibliographies were rendering "Functions.." on most entries.
     Same treatment, applied to the two fields that can arrive
     pre-terminated. */
  const endPunct = (v) => {
    const t = String(v || "").trim();
    if (!t) return t;
    return /[.!?]$/.test(t) ? t : t + ".";
  };
  const titleDot = endPunct(title);
  const journalDot = endPunct(journal);
  switch (style) {
    case "vancouver": {
      const parts = [`${index}. ${authorsPart}${titleDot}`];
      if (journal) parts.push(` ${journalDot}`);
      parts.push(` ${year}.`);
      return parts.join("");
    }
    case "apa": {
      return `${authorsPart}(${year}). ${titleDot} ${journal ? "*" + journal + "*." : ""}`.trim();
    }
    case "mla": {
      return `${authorsPart}"${titleDot}" *${journal || "n.p."}*, ${year}${url ? ", " + url : ""}.`;
    }
    case "chicago": {
      return `${authorsPart}${year}. "${titleDot}" *${journal || "n.p."}*.`;
    }
    case "bibtex": {
      // Bug: this built the key from `year`, which defaults to the literal
      // string "n.d." above, producing a malformed key like "cerebrumn.d._1"
      // (periods aren't valid in a BibTeX citekey). The OTHER BibTeX
      // generator in this file, toBibTeX() above, already gets this right —
      // `cerebrum${s.year || ""}_${i+1}` — so the two exports disagreed for
      // any undated source. Match that convention here.
      const key = "cerebrum" + (year === "n.d." ? "" : year) + "_" + index;
      const fields = [];
      if (authors) fields.push(`  author = {${authors}}`);
      if (title) fields.push(`  title = {${title}}`);
      if (journal) fields.push(`  journal = {${journal}}`);
      if (year && year !== "n.d.") fields.push(`  year = {${year}}`);
      if (url) fields.push(`  url = {${url}}`);
      return `@article{${key},\n${fields.join(",\n")}\n}`;
    }
    default:
      return `${index}. ${authors} ${titleDot} ${journal} ${year}.`;
  }
}

export function formatBibliography(sources, style) {
  return (Array.isArray(sources) ? sources : [])
    .map((s, i) => formatCitation(s, style, i + 1))
    .join(style === "bibtex" ? "\n\n" : "\n\n");
}

// 2026-10-12: Scite-style keyword highlighting for student readability.
// The first version returned an HTML string, which would have forced
// dangerouslySetInnerHTML on upstream paper metadata — exactly what
// renderCleanTitle exists to avoid. This version is React safe: it
// walks the node list renderCleanTitle produces (strings plus the
// whitelisted tag elements) and wraps whole word matches in string
// segments with <mark> elements. Existing elements pass through
// untouched, so a species name keeps its italics and gains no nested
// markup.
const QUERY_STOPWORDS = new Set([
  "what", "which", "when", "where", "with", "from", "that", "this",
  "have", "been", "were", "they", "their", "does", "about", "into",
  "than", "then", "also", "more", "most", "some", "such", "only",
  "over", "under", "between", "using", "used", "effect", "effects",
]);
export function extractQueryTerms(query) {
  if (!query) return [];
  const terms = String(query).toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !QUERY_STOPWORDS.has(w));
  return [...new Set(terms)].sort((a, b) => b.length - a.length);
}
export function highlightKeywords(nodes, terms) {
  if (nodes == null || !terms || !terms.length) return nodes;
  const esc = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp("\\b(" + esc.join("|") + ")\\b", "gi");
  const list = Array.isArray(nodes) ? nodes : [nodes];
  const out = [];
  let key = 0;
  for (const node of list) {
    if (typeof node !== "string") { out.push(node); continue; }
    let last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(node))) {
      if (m.index > last) out.push(node.slice(last, m.index));
      out.push(React.createElement("mark", { className: "kw-highlight", key: "kw" + (key++) }, m[0]));
      last = m.index + m[0].length;
    }
    if (last < node.length) out.push(node.slice(last));
    else if (last === 0) out.push(node);
  }
  return out;
}

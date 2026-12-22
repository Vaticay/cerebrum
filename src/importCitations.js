/**
 * Citation import — the reverse of the Library's RIS/BibTeX export
 * (toRIS/toBibTeX in CerebrumApp.jsx).
 *
 * Plain JS module — no React, no DOM — so it can be unit-tested in plain
 * node and imported by the app without dragging anything extra into the
 * bundle.
 *
 * Supported inputs — the formats Zotero, Mendeley and most reference
 * managers export:
 *   - BibTeX (.bib): @article, @book, @inproceedings, @incollection,
 *     @proceedings, @misc, @phdthesis, @mastersthesis, @techreport, @manual
 *   - RIS (.ris): TY/AU/A1/TI/T1/JO/JF/T2/PY/Y1/DO/UR/AB
 *
 * Paper shape matches the library's saved papers:
 *   { authors (string), title, journal, year, url, doi, type, abstract }
 *
 * Every parser returns { papers, errors }: malformed entries are reported
 * as error strings, never thrown, so a partial parse still imports the
 * entries that did read cleanly.
 *
 * Honest limitations, surfaced in the import UI:
 *   - Summaries come along when the file carries them (the RIS AB tag,
 *     the BibTeX abstract field, both read since 2026-12-17); a file
 *     without them imports papers with an empty abstract.
 *   - LaTeX in BibTeX values (accents, braces) is decoded on a
 *     best-effort basis.
 */

import { normalizeDoiBare } from "./doiNormalize.js";

const MAX_PAPERS = 500;

const BIBTEX_TYPE_LABELS = {
  article: "journal-article",
  book: "book",
  booklet: "other",
  inbook: "book-chapter",
  incollection: "book-chapter",
  inproceedings: "proceedings-article",
  conference: "proceedings-article",
  manual: "report",
  mastersthesis: "dissertation",
  misc: "other",
  phdthesis: "dissertation",
  proceedings: "proceedings",
  techreport: "report",
  unpublished: "other",
};

const RIS_TYPE_LABELS = {
  JOUR: "journal-article",
  MGZN: "journal-article",
  BOOK: "book",
  CHAP: "book-chapter",
  CONF: "proceedings-article",
  THES: "dissertation",
  DISS: "dissertation",
  RPRT: "report",
  ELEC: "webpage",
  GEN: "other",
  DATA: "dataset",
  PAT: "patent",
  SER: "serial",
  NEWS: "news-article",
  BLOG: "blog-post",
  COMP: "software",
  ADVS: "other",
  ART: "artwork",
  CASE: "other",
  CTLG: "other",
  EJOUR: "journal-article",
  EBOOK: "book",
  ECHAP: "book-chapter",
  GOVDOC: "report",
  HEAR: "other",
  ICOMM: "other",
  JFULL: "journal-article",
  LEGAL: "other",
  MAP: "other",
  MUSIC: "other",
  PAMP: "other",
  SLIDE: "other",
  SOUND: "other",
  STAND: "other",
  UNBILL: "other",
  UNPB: "other",
  VIDEO: "other",
};

/* ── Small helpers ─────────────────────────────────────────────────── */

function clean(v) {
  return String(v == null ? "" : v).replace(/\s+/g, " ").trim();
}

/* The summary a file carries, cleaned like every other field and
   bounded (2026-12-17): the RIS AB tag and the BibTeX abstract field
   used to be dropped whole, so a Zotero import lost the judging text
   on every Library row. The cap sits well past any real abstract and
   well inside the account record size limit, so one crafted summary
   cannot crowd out the rest of the record. The cut lands on a word
   boundary when one is near. */
const MAX_ABSTRACT_CHARS = 10000;
function abstractOf(v) {
  const s = clean(v);
  if (s.length <= MAX_ABSTRACT_CHARS) return s;
  const head = s.slice(0, MAX_ABSTRACT_CHARS);
  const sp = head.lastIndexOf(" ");
  return (sp > MAX_ABSTRACT_CHARS - 200 ? head.slice(0, sp) : head).trimEnd();
}

/* The shared DOI rule (src/doiNormalize.js), so an imported
   paper and the same paper already in the library read as one
   however the file wrote the DOI. */
function normalizeDoi(v) {
  return normalizeDoiBare(clean(v)) || "";
}

function safeUrl(v) {
  const u = clean(v);
  return /^https?:\/\//i.test(u) ? u : "";
}

/* Anchored four digit year, any century (2026-12-15): classics
   before 1900 and dates past 2099 used to import with no year, and
   a five digit number used to donate its last four digits. The
   year must open the value, so 1859 and 1859-01-01 read, 12024
   does not. */
function yearOf(v) {
  const m = clean(v).match(/^(\d{4})(?!\d)/);
  return m ? m[1] : "";
}

/* LaTeX accent decoding for BibTeX values — best effort. Handles the
   common commands (\"u, \'e, \^o, \~n, \c{c}, \ae, \ss, ...) and strips
   any leftover braces. */
const LATEX_ACCENTS = {
  '"': { a: "ä", A: "Ä", e: "ë", E: "Ë", i: "ï", I: "Ï", o: "ö", O: "Ö", u: "ü", U: "Ü", y: "ÿ", Y: "Ÿ" },
  "'": { a: "á", A: "Á", e: "é", E: "É", i: "í", I: "Í", o: "ó", O: "Ó", u: "ú", U: "Ú", y: "ý", Y: "Ý", c: "ć", C: "Ć", n: "ń", N: "Ń", s: "ś", S: "Ś", z: "ź", Z: "Ź" },
  "`": { a: "à", A: "À", e: "è", E: "È", i: "ì", I: "Ì", o: "ò", O: "Ò", u: "ù", U: "Ù" },
  "^": { a: "â", A: "Â", e: "ê", E: "Ê", i: "î", I: "Î", o: "ô", O: "Ô", u: "û", U: "Û" },
  "~": { a: "ã", A: "Ã", n: "ñ", N: "Ñ", o: "õ", O: "Õ" },
  "c": { c: "ç", C: "Ç", s: "ş", S: "Ş" },
  "v": { s: "š", S: "Š", c: "č", C: "Č", z: "ž", Z: "Ž", n: "ň", r: "ř", R: "Ř", d: "ď", t: "ť", e: "ě" },
  "u": { a: "ă", A: "Ă", g: "ğ", G: "Ğ" },
  "H": { o: "ő", O: "Ő", u: "ű", U: "Ű" },
  ".": { z: "ż", Z: "Ż" },
  "=": { a: "ā", A: "Ā", e: "ē", E: "Ē", i: "ī", I: "Ī", o: "ō", O: "Ō", u: "ū", U: "Ū" },
  "k": { a: "ą", A: "Ą", e: "ę", E: "Ę" },
  "r": { a: "å", A: "Å" },
  "b": { o: "o̱" },
  "d": { h: "ḥ", H: "Ḥ", s: "ṣ", t: "ṭ", z: "ẓ" },
};

const LATEX_COMMANDS = {
  ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", ss: "ß", aa: "å", AA: "Å",
  o: "ø", O: "Ø", l: "ł", L: "Ł", ij: "ĳ", IJ: "Ĳ", dh: "ð", DH: "Ð", th: "þ", TH: "Þ",
};

function decodeBibTeXRaw(raw) {
  let s = String(raw == null ? "" : raw);
  // \"u and \"{u} style accents
  s = s.replace(/\\(["'`^~cvuH.=kbrd])\{?([A-Za-z])\}?/g, (m, acc, ch) => {
    const table = LATEX_ACCENTS[acc];
    return (table && table[ch]) || ch;
  });
  // \ae \ss \o style commands
  s = s.replace(/\\(ae|AE|oe|OE|ss|aa|AA|o|O|l|L|ij|IJ|dh|DH|th|TH)\b/g, (m, cmd) => LATEX_COMMANDS[cmd] || m);
  // Text commands the writer itself emits for backslash, tilde, and
  // caret (src/citationExport.js BIB_ESCAPES), with or without the
  // empty group. Decoded before the accent pass so the caret and
  // tilde forms are not misread as accent commands (2026-11-06,
  // exports leftovers lane, catalog 12).
  s = s.replace(/\\textbackslash(\{\})?/g, "\u0001")
    .replace(/\\textasciitilde(\{\})?/g, "\u0002")
    .replace(/\\textasciicircum(\{\})?/g, "\u0003");
  // Em/en dashes, tildes, escaped specials (the brace pair included:
  // the writer escapes \{ and \}, and until 2026-11-06 this pass left
  // the backslash standing in the reimported title, catalog 12)
  s = s.replace(/---/g, "—").replace(/--/g, "–").replace(/~/g, " ").replace(/\\([&%$#_{}])/g, "$1");
  // Restore the protected characters decoded above
  s = s.replace(/\u0001/g, "\\").replace(/\u0002/g, "~").replace(/\u0003/g, "^");
  // Strip any leftover grouping braces
  s = s.replace(/[{}]/g, "");
  return s;
}

/* Full decode + whitespace collapse for a finished field value. */
function decodeBibTeXValue(raw) {
  return clean(decodeBibTeXRaw(raw));
}

/* One canonical author shape in the library: "First Last" per
   person, people joined with ", " (2026-12-15). BibTeX writes
   "Last, First and Last2, First2" and RIS writes one "Last, First"
   per AU tag. RIS used to be stored as written, so two authors
   became "Doe, Jane, Smith, John" and every re export split that
   on commas into four invented authors. Both paths now flip each
   name the same way. A suffix is kept with its person, whether it
   arrives in BibTeX order "Doe, Jr., John" or RIS order
   "Doe, John, Jr.". */
const NAME_SUFFIXES = new Set([
  "jr", "sr", "ii", "iii", "iv", "v", "phd", "md", "esq", "dds", "edd", "dphil",
]);
function isNameSuffix(part) {
  return NAME_SUFFIXES.has(part.toLowerCase().replace(/\./g, ""));
}
function canonicalAuthorName(name) {
  const n = clean(name);
  if (!n.includes(",")) return n;
  const parts = n.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return parts[0] || "";
  const last = parts[0];
  if (parts.length === 3 && isNameSuffix(parts[1]) && !isNameSuffix(parts[2])) {
    return clean(`${parts[2]} ${last} ${parts[1]}`);
  }
  if (parts.length === 3 && isNameSuffix(parts[2]) && !isNameSuffix(parts[1])) {
    return clean(`${parts[1]} ${last} ${parts[2]}`);
  }
  return clean(`${parts.slice(1).join(" ")} ${last}`);
}

function bibtexAuthors(raw) {
  return clean(raw)
    .split(/\s+and\s+/i)
    .map(canonicalAuthorName)
    .filter(Boolean)
    .join(", ");
}

function risAuthors(list) {
  return list.map(canonicalAuthorName).filter(Boolean).join(", ");
}

/* ── Format detection ──────────────────────────────────────────────── */

export function detectCitationFormat(text) {
  if (!text || !String(text).trim()) return null;
  const src = String(text).replace(/^\uFEFF+/, "");
  const bibIdx = src.search(/@\s*[A-Za-z]+\s*[{(]/);
  const risMatch = src.match(/^\s*TY\s+-/mi);
  if (bibIdx !== -1 && risMatch) {
    return bibIdx < risMatch.index ? "bibtex" : "ris";
  }
  if (bibIdx !== -1) return "bibtex";
  if (risMatch) return "ris";
  return null;
}

/* ── BibTeX ────────────────────────────────────────────────────────── */

/* Split a .bib file into raw entries. Unbalanced entries are reported
   and skipped without losing the entries that came before or after.
   Single pass (2026-12-15): the old splitter rescanned to the end of
   the file for every unbalanced entry, so a small damaged file froze
   the tab. Here every entry start is a candidate on a delimiter
   stack. A candidate that starts inside an entry that did close is
   part of that entry, not a paper of its own. A candidate inside an
   entry that never closed still counts, which is how the entry
   after a broken one survives. Error strings are capped so a
   wrecked file cannot stack thousands of them.
   Delimiters only count where BibTeX counts them (2026-12-15,
   evening): a parenthesis inside a braced or quoted value is title
   text, never the end of a parenthesis delimited entry, and a brace
   inside a quoted value is text too. Counting every parenthesis
   anywhere skipped real entries whose titles held an unbalanced
   parenthesis, and cut others short at a closing parenthesis inside
   the title. */
const MAX_SPLIT_ERRORS = 20;
function splitBibTeXEntries(src) {
  const entries = [];
  const errors = [];
  // Strip full-line comments (% at line start, per BibTeX convention).
  const text = src.replace(/^\uFEFF+/, "").split(/\r?\n/).filter((l) => !/^\s*%/.test(l)).join("\n");
  const candidates = [];
  // Stack of open delimiters. A frame is { ch, cand } where cand is
  // the entry candidate that opened it, or null for a value brace or
  // a bare parenthesis at field level.
  const stack = [];
  let inQuote = false;
  const startRe = /@([A-Za-z]+)\s*([{(])/y;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuote) {
      if (ch === '"' && text[i - 1] !== "\\") inQuote = false;
      continue;
    }
    if (ch === "@") {
      startRe.lastIndex = i;
      const m = startRe.exec(text);
      if (m) {
        const cand = {
          type: m[1].toLowerCase(),
          start: i,
          bodyStart: i + m[0].length,
          end: -1,
        };
        candidates.push(cand);
        stack.push({ ch: m[2], cand });
        i = cand.bodyStart - 1;
        continue;
      }
    }
    const top = stack[stack.length - 1];
    if (ch === '"') {
      // A quote opens a value only at entry level, where the frame
      // on top is the entry itself. A quote inside a braced value
      // is title text and opens nothing.
      if (top && top.cand && top.cand.type !== "comment") inQuote = true;
    } else if (ch === "{") {
      if (text[i - 1] !== "\\") stack.push({ ch, cand: null });
    } else if (ch === "(") {
      // A parenthesis inside braces is text. At field level of a
      // parenthesis entry it nests, so its closing mate is not
      // mistaken for the end of the entry.
      if (top && top.ch === "(" && text[i - 1] !== "\\") {
        stack.push({ ch, cand: null });
      }
    } else if (ch === "}" || ch === ")") {
      const openCh = ch === "}" ? "{" : "(";
      if (top && top.ch === openCh && text[i - 1] !== "\\") {
        const frame = stack.pop();
        if (frame.cand) frame.cand.end = i;
      }
      // A closing delimiter that does not match the frame on top is
      // text inside a value, so it closes nothing.
    }
  }
  let closedUntil = -1;
  let suppressed = 0;
  for (const cand of candidates) {
    if (cand.start < closedUntil) continue;
    if (cand.end !== -1) {
      entries.push({ type: cand.type, body: text.slice(cand.bodyStart, cand.end) });
      if (cand.end > closedUntil) closedUntil = cand.end;
    } else if (errors.length < MAX_SPLIT_ERRORS) {
      errors.push(`Entry ${entries.length + 1} (@${cand.type}) is missing its closing brace, so it was skipped. The entries before it still imported.`);
    } else {
      suppressed++;
    }
  }
  if (suppressed) {
    errors.push(`And ${suppressed} more entries were missing a closing brace, so they were skipped too.`);
  }
  return { entries, errors };
}

/* Parse the field list of one entry body (everything after the
   citation key). Values may be {braced}, "quoted", bare tokens, or
   #-concatenations of those. A bare token that names an @string
   defined earlier in the file expands to that string, the way
   Zotero and JabRef write journal names. A quote inside a braced
   value is title text, so it never opens or closes a quoted value
   here either. */
function parseBibTeXFields(body, strings) {
  const fields = {};
  // Find the end of the citation key: first top-level comma.
  let depth = 0;
  let inQuote = false;
  let keyEnd = -1;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '"' && depth === 0 && body[i - 1] !== "\\") inQuote = !inQuote;
    else if (!inQuote && ch === "{") depth++;
    else if (!inQuote && ch === "}") depth--;
    else if (!inQuote && depth === 0 && ch === ",") { keyEnd = i; break; }
  }
  const rest = keyEnd === -1 ? "" : body.slice(keyEnd + 1);

  // Split into field chunks on top-level commas.
  const chunks = [];
  depth = 0; inQuote = false;
  let cur = "";
  for (let i = 0; i < rest.length; i++) {
    const ch = rest[i];
    if (ch === '"' && depth === 0 && rest[i - 1] !== "\\") { inQuote = !inQuote; cur += ch; }
    else if (!inQuote && ch === "{") { depth++; cur += ch; }
    else if (!inQuote && ch === "}") { depth--; cur += ch; }
    else if (!inQuote && depth === 0 && ch === ",") { chunks.push(cur); cur = ""; }
    else cur += ch;
  }
  if (cur.trim()) chunks.push(cur);

  for (const chunk of chunks) {
    const eq = chunk.indexOf("=");
    if (eq === -1) continue;
    const name = clean(chunk.slice(0, eq)).toLowerCase();
    if (!name) continue;
    fields[name] = parseBibTeXValue(chunk.slice(eq + 1).trim(), strings);
  }
  return fields;
}

/* The joined value before whitespace is collapsed, so a string
   defined with a trailing space keeps it when a field builds on
   it by concatenation. */
function parseBibTeXValueRaw(raw, strings) {
  // Handle #-concatenation: month = jan # { 2020 }
  const parts = [];
  let depth = 0;
  let inQuote = false;
  let cur = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"' && depth === 0 && raw[i - 1] !== "\\") { inQuote = !inQuote; cur += ch; }
    else if (!inQuote && ch === "{") { depth++; cur += ch; }
    else if (!inQuote && ch === "}") { depth--; cur += ch; }
    else if (!inQuote && depth === 0 && ch === "#") { parts.push(cur); cur = ""; }
    else cur += ch;
  }
  parts.push(cur);
  return parts.map((part) => {
    const t = part.trim();
    if (t.startsWith("{") && t.endsWith("}") && t.length >= 2) {
      return decodeBibTeXRaw(t.slice(1, -1));
    }
    if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) {
      /* Quoted values decode through the same path as braced ones
         (2026-12-15): accents and grouping braces in a quoted
         author or title used to survive raw into the library. */
      return decodeBibTeXRaw(t.slice(1, -1));
    }
    const macro = strings && strings.get(t.toLowerCase());
    if (macro != null) return macro;
    return decodeBibTeXRaw(t);
  }).join("");
}

function parseBibTeXValue(raw, strings) {
  // Join first, clean once: concatenation is literal in BibTeX, so
  // `{J. } # { Testing }` must keep the space between the parts.
  return clean(parseBibTeXValueRaw(raw, strings));
}

/* One @string definition: a name, an equals sign, and a value that
   may itself build on strings defined earlier. Returns false when
   the body holds no definition to read. */
function readBibTeXString(body, strings) {
  const eq = body.indexOf("=");
  if (eq === -1) return false;
  const name = clean(body.slice(0, eq)).toLowerCase();
  if (!name || /\s/.test(name)) return false;
  strings.set(name, parseBibTeXValueRaw(body.slice(eq + 1).trim(), strings));
  return true;
}

export function parseBibTeX(text) {
  const papers = [];
  const errors = [];
  const src = String(text == null ? "" : text);
  if (!src.trim()) {
    return { papers, errors: ["The file is empty. Pick a .bib file exported from Zotero, Mendeley, or another reference manager."] };
  }
  const { entries, errors: splitErrors } = splitBibTeXEntries(src);
  errors.push(...splitErrors);
  /* @string definitions are read in file order and @comment and
     @preamble carry no paper (2026-12-15): all three used to be
     reported as entries with no title, and a journal written as a
     string name imported as that literal name. */
  const strings = new Map();
  let paperEntries = 0;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.type === "comment" || entry.type === "preamble") continue;
    if (entry.type === "string") {
      if (!readBibTeXString(entry.body, strings)) {
        errors.push("A @string definition could not be read and was skipped.");
      }
      continue;
    }
    paperEntries++;
    const n = paperEntries;
    /* The cap actually stops the read (2026-12-14): the old check
       sat at the foot of a forEach callback, where return stopped
       nothing, so a 600 entry file imported all 600 and stacked a
       cap error per extra entry. Entries past the cap are not
       read, and the cap error is reported once. */
    if (papers.length >= MAX_PAPERS) {
      errors.push(`The file has more than ${MAX_PAPERS} entries. Only the first ${MAX_PAPERS} were read.`);
      break;
    }
    try {
      const f = parseBibTeXFields(entry.body, strings);
      const title = clean(f.title);
      if (!title) {
        errors.push(`Entry ${n} (@${entry.type}) has no title, so it was skipped.`);
        continue;
      }
      const doi = normalizeDoi(f.doi);
      const url = safeUrl(f.url) || (doi ? `https://doi.org/${doi}` : "");
      papers.push({
        authors: bibtexAuthors(f.author || ""),
        title,
        journal: clean(f.journal || f.booktitle || f.publisher || ""),
        year: yearOf(f.year || f.date || ""),
        url,
        doi,
        type: BIBTEX_TYPE_LABELS[entry.type] || "other",
        abstract: abstractOf(f.abstract),
      });
    } catch (e) {
      errors.push(`Entry ${n} (@${entry.type}) could not be read and was skipped.`);
    }
  }
  if (!paperEntries && !errors.length) {
    return { papers, errors: ["No BibTeX entries were found. Make sure the file has entries like @article{...}."] };
  }
  return { papers, errors };
}

/* ── RIS ───────────────────────────────────────────────────────────── */

const RIS_KNOWN_TAGS = new Set([
  "TY", "ER", "AU", "A1", "A2", "A3", "A4", "TI", "T1", "T2", "JO", "JF",
  "JA", "PY", "Y1", "Y2", "DO", "UR", "AB", "N2", "KW", "PB", "SN", "VL", "IS",
  "SP", "EP", "CY", "ED", "ET", "ID", "LA", "N1", "M1", "M2", "M3",
]);
function parseRisLine(line) {
  /* Known tags are matched without case and a leading byte order
     mark is ignored (2026-12-15): Windows exports carry the mark,
     and some tools write lowercase tags. Both used to import as
     nothing. An unknown lowercase pair stays a continuation line,
     so wrapped abstract text is not mistaken for a tag. */
  const m = line.replace(/^\uFEFF+/, "").match(/^([A-Za-z0-9]{2})\s*-\s?(.*)$/);
  if (!m) return null;
  const tag = m[1].toUpperCase();
  if (m[1] !== tag && !RIS_KNOWN_TAGS.has(tag)) return null;
  return { tag, value: m[2] == null ? "" : m[2].replace(/\s+$/, "") };
}

export function parseRIS(text) {
  const papers = [];
  const errors = [];
  const src = String(text == null ? "" : text).replace(/^\uFEFF+/, "");
  if (!src.trim()) {
    return { papers, errors: ["The file is empty. Pick a .ris file exported from Zotero, Mendeley, or another reference manager."] };
  }
  const lines = src.split(/\r?\n/);
  const records = [];
  let current = null;
  let lastTag = null;
  let sawRecord = false;

  const flush = () => {
    if (current) { records.push(current); current = null; }
    lastTag = null;
  };

  for (const line of lines) {
    if (!line.trim()) continue;
    const parsed = parseRisLine(line);
    if (!parsed) {
      // Possible continuation of the previous tag's value.
      if (current && lastTag) {
        const arr = current.tags[lastTag];
        if (arr && arr.length) arr[arr.length - 1] += " " + line.trim();
      }
      continue;
    }
    const { tag, value } = parsed;
    if (tag === "TY") {
      flush();
      current = { tags: {} };
      sawRecord = true;
      lastTag = "TY";
      (current.tags.TY = current.tags.TY || []).push(clean(value));
    } else if (tag === "ER") {
      sawRecord = true;
      flush();
    } else if (current) {
      (current.tags[tag] = current.tags[tag] || []).push(value);
      lastTag = tag;
    } else if (tag !== "TY") {
      // Tags before any TY line: ignore.
    }
  }
  flush();

  if (!sawRecord) {
    return { papers, errors: ["No RIS records were found. Make sure the file has TY and ER lines, like a Zotero or Mendeley RIS export."] };
  }

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const n = i + 1;
    /* Same cap stop as the BibTeX read above. */
    if (papers.length >= MAX_PAPERS) {
      errors.push(`The file has more than ${MAX_PAPERS} records. Only the first ${MAX_PAPERS} were read.`);
      break;
    }
    const tags = rec.tags;
    const first = (k) => (tags[k] && tags[k].length ? clean(tags[k][0]) : "");
    const all = (k) => (tags[k] || []).map(clean).filter(Boolean);
    const title = first("TI") || first("T1");
    if (!title) {
      errors.push(`Record ${n} has no title (TI), so it was skipped.`);
      continue;
    }
    const doi = normalizeDoi(first("DO"));
    const url = safeUrl(first("UR")) || (doi ? `https://doi.org/${doi}` : "");
    const ty = first("TY").toUpperCase();
    papers.push({
      /* A2 and ED name editors, not authors (2026-12-15): merging
         them in credited the editor of a chapter as one of its
         authors on every round trip. A3 and A4 stay, they name
         tertiary and subsidiary authors. */
      authors: risAuthors([...all("AU"), ...all("A1"), ...all("A3"), ...all("A4")]),
      title,
      /* T2 is the standard RIS tag for the container title, the book
         a chapter sits in or the journal a paper sits in
         (2026-12-16). It was known to the tag reader but never read
         into the record, so a chapter exported by another manager
         with its book in T2 imported with an empty journal and the
         round trip lost the book. JO and JF keep priority. */
      journal: first("JO") || first("JF") || first("T2"),
      year: yearOf(first("PY") || first("Y1")),
      url,
      doi,
      type: RIS_TYPE_LABELS[ty] || "other",
      /* AB is the abstract tag; some managers write the summary
         under N2 instead, so that reads as the fallback and AB
         wins when both are present (2026-12-17). Repeated AB tags
         join into one summary. */
      abstract: abstractOf(all("AB").join(" ") || all("N2").join(" ")),
    });
  }
  /* Never a silent empty success: a file that looked like RIS and
     yielded nothing says so, so the user has something to act on. */
  if (!papers.length && !errors.length) {
    errors.push("No RIS records were found. Make sure the file has TY and ER lines, like a Zotero or Mendeley RIS export.");
  }
  return { papers, errors };
}

/* ── Combined entry point ──────────────────────────────────────────── */

export function importCitations(text) {
  const src = String(text == null ? "" : text);
  const format = detectCitationFormat(src);
  if (format === "bibtex") return { format, ...parseBibTeX(src) };
  if (format === "ris") return { format, ...parseRIS(src) };
  return {
    format: null,
    papers: [],
    errors: ["This file doesn't look like BibTeX (.bib) or RIS (.ris). Export your library from Zotero or Mendeley in one of those formats and try again."],
  };
}

/* ── Dedup + merge ─────────────────────────────────────────────────── */

/* Identity parts for a paper. Unicode letters and numbers stay in
   the title key (2026-12-15): the old a to z filter erased Chinese,
   Cyrillic, and Greek titles whole, so those papers imported as
   skipped. Accents still fold through NFKD. */
function identityParts(p) {
  if (!p || typeof p !== "object") return { doi: "", title: "", year: "", url: "" };
  const url = safeUrl(p.url || "").toLowerCase().replace(/\/+$/, "");
  const doi = normalizeDoi(p.doi || p.DOI) || normalizeDoi(url);
  const title = clean(p.title).toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const yearText = clean(p.year);
  const yearMatch = yearText.match(/\b\d{4}\b/);
  return { doi: doi.toLowerCase(), title, year: yearMatch ? yearMatch[0] : yearText, url };
}

/* Identity key for a paper: DOI first, then title+year, then URL.
   Mirrors the library's own dedup (DOI, then title). */
export function citationIdentity(p) {
  const parts = identityParts(p);
  if (parts.doi) return "doi:" + parts.doi;
  if (parts.title) return "title:" + parts.title + "|year:" + parts.year;
  if (parts.url) return "url:" + parts.url;
  return "";
}

/* Merge incoming papers into the existing library. A paper matches
   on any of its alternate keys, DOI, title with a compatible year,
   or URL, so the same paper arriving once with a DOI and once
   without still collapses to one (2026-12-15). Same title in two
   different years stays two papers. Duplicates inside the incoming
   batch collapse too. New papers get a savedAt timestamp like
   papers saved from investigations. */
export function mergeCitationPapers(existing, incoming) {
  const seenDois = new Set();
  const seenUrls = new Set();
  const seenTitles = new Map();
  const index = (p) => {
    const parts = identityParts(p);
    if (parts.doi) seenDois.add(parts.doi);
    if (parts.url) seenUrls.add(parts.url);
    if (parts.title) {
      if (!seenTitles.has(parts.title)) seenTitles.set(parts.title, new Set());
      seenTitles.get(parts.title).add(parts.year);
    }
    return parts;
  };
  for (const p of existing || []) index(p);
  const merged = [...(existing || [])];
  let added = 0;
  let skipped = 0;
  for (const p of incoming || []) {
    const parts = identityParts(p);
    const years = parts.title ? seenTitles.get(parts.title) : null;
    const titleMatch = !!years && (!parts.year || years.has("") || years.has(parts.year));
    const duplicate = (parts.doi && seenDois.has(parts.doi))
      || (parts.url && seenUrls.has(parts.url))
      || titleMatch;
    if (duplicate || (!parts.doi && !parts.title && !parts.url)) { skipped++; continue; }
    index(p);
    merged.push({ ...p, savedAt: p.savedAt || Date.now() });
    added++;
  }
  return { merged, added, skipped };
}

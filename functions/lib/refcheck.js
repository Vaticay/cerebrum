// Reference Check core (2026-11-06, Scite audit wave, ballot
// decision 6: DOI list first). Pure parsing, metadata extraction,
// the editorial concern ordering, and a batched resolver with an
// injectable fetch, so every rule is unit testable without any
// network. The endpoint in functions/api/refcheck.js is a thin
// shell over this module.
//
// What one check answers per reference, and nothing more:
//   - Bibliography integrity: does the DOI resolve at Crossref,
//     and what paper does it actually name (title, authors, year,
//     journal straight from the Crossref work record).
//   - Publication integrity: the retraction and editorial notice
//     verdict from functions/lib/retraction.js, under that module's
//     multi signal rule, stated there and nowhere else. This module
//     never invents a second rule; it feeds the same three channels
//     (Crossref updated by, Europe PMC plus PubMed types, OpenAlex)
//     into combineRetractionSignals.
//   - Reception tallies are NOT resolved here: the client asks the
//     existing /api/tallies for the resolved DOIs, exactly the way
//     the answer bibliography already does.
//
// No claim level matching (whether a reference supports the
// sentence that cites it) and no PDF input in this wave: both are
// later steps on the ballot, named as such, not silently absent.

import { normalizeRetractionDoi, crossrefNotices, pubmedSignal, openAlexSignal, combineRetractionSignals } from "./retraction.js";

// A DOI anywhere inside a pasted reference line. The pattern is
// deliberately the loose half: normalizeRetractionDoi applies the
// strict shape check and trims the trailing punctuation a citation
// leaves behind (periods, closing brackets, commas). Angle
// brackets stay in the run because legacy SICI DOIs carry them
// between DOI characters; only an unbalanced trailing angle
// bracket, the wrapper a citation puts round a link, is trimmed
// here. A balanced trailing closing parenthesis is part of the
// DOI and the normalizer keeps it; an unbalanced one is trimmed.
const DOI_IN_LINE = /10\.\d{4,9}\/[^\s"'`]+/;

export function extractDoiFromLine(line) {
  const text = String(line || "");
  const m = text.match(DOI_IN_LINE);
  if (!m) return null;
  let raw = m[0];
  // Link form: a query string or fragment after a doi.org link is
  // tracking dressing, never part of the DOI it names.
  const before = text.slice(0, m.index);
  if (/(?:https?:\/\/)?(?:www\.)?(?:dx\.)?doi\.org\/$/i.test(before)) {
    raw = raw.split(/[?#]/)[0];
  }
  while (raw.length) {
    const last = raw.charAt(raw.length - 1);
    if (".,;:!?]}".includes(last)) { raw = raw.slice(0, -1); continue; }
    if (last === "<") { raw = raw.slice(0, -1); continue; }
    if (last === ">") {
      const opens = (raw.match(/</g) || []).length;
      const closes = (raw.match(/>/g) || []).length;
      if (closes > opens) { raw = raw.slice(0, -1); continue; }
    }
    if (last === ")") {
      const opens = (raw.match(/\(/g) || []).length;
      const closes = (raw.match(/\)/g) || []).length;
      if (closes > opens) { raw = raw.slice(0, -1); continue; }
    }
    break;
  }
  return normalizeRetractionDoi(raw);
}

// Split pasted text into one entry per non empty line. Duplicate
// DOIs collapse to their first line (a bibliography that lists a
// paper twice gets one verdict, shown once); lines without a DOI
// never collapse, each is its own unchecked entry.
export function parseReferenceLines(text) {
  const out = [];
  const seenDoi = new Set();
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const doi = extractDoiFromLine(line);
    if (doi) {
      if (seenDoi.has(doi)) continue;
      seenDoi.add(doi);
    }
    out.push({ line, doi });
  }
  return out;
}

function crossrefYear(message) {
  // No issued date means no year. The record created date is when
  // the deposit landed, and showing it as the publication year
  // states a fact the record never gave.
  const parts = (message && (message.issued || message.published || message["published-print"] || message["published-online"])) || null;
  const dp = parts && Array.isArray(parts["date-parts"]) ? parts["date-parts"][0] : null;
  const y = Array.isArray(dp) ? Number(dp[0]) : NaN;
  return Number.isFinite(y) && y > 0 ? y : null;
}

function crossrefAuthors(message) {
  const list = message && Array.isArray(message.author) ? message.author : [];
  const names = [];
  for (const a of list) {
    if (!a || typeof a !== "object") continue;
    if (a.name) { names.push(String(a.name)); continue; }
    const family = String(a.family || "").trim();
    const given = String(a.given || "").trim();
    if (!family && !given) continue;
    const initials = given.split(/[\s.]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase()).join("");
    names.push(initials ? `${family} ${initials}` : family);
  }
  return names.join(", ");
}

// One Crossref work message to the display metadata a reference
// row shows. Every field is the record's own value or null; a
// missing field renders as absent, never as a guess.
export function crossrefMeta(message) {
  if (!message || typeof message !== "object") return null;
  const title = Array.isArray(message.title) ? String(message.title[0] || "").trim() : "";
  const journal = Array.isArray(message["container-title"]) ? String(message["container-title"][0] || "").trim() : "";
  const first = message && Array.isArray(message.author) ? message.author.find((a) => a && (a.family || a.name)) : null;
  return {
    title: title || null,
    authors: crossrefAuthors(message) || null,
    firstAuthor: first ? String(first.family || first.name).trim() || null : null,
    year: crossrefYear(message),
    journal: journal || null,
  };
}

// Pasted line against the paper the DOI names. Conservative by
// design: a field is named only where the line plainly carries it
// and plainly disagrees. A bare DOI, a short line, a year one off
// (online against print), an abbreviated title that still shares
// its key words, and a line carrying several years all stay as
// they were. The result lists which of title, author, year
// disagreed, in that order.
const TITLE_STOP = new Set(("the a an and or of in on for with to from by at as is are was were be been " +
  "study studies effect effects analysis review research results using based among between during " +
  "patients patient human humans journal volume issue pages page doi et al").split(" "));

function plainWords(text) {
  return String(text || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
}

function stemWord(w) {
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 5 && (w.endsWith("ing") || w.endsWith("ed"))) return w.replace(/(ing|ed)$/, "");
  if (w.length > 4 && w.endsWith("es")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s")) return w.slice(0, -1);
  return w;
}

function significantWords(text) {
  const out = new Set();
  for (const w of plainWords(text)) {
    if (w.length < 3 || /^\d+$/.test(w) || TITLE_STOP.has(w)) continue;
    out.add(stemWord(w));
  }
  return out;
}

function lineWithoutDoi(line) {
  return String(line || "")
    .replace(/10\.\d{4,9}\/\S+/g, " ")
    .replace(/(?:https?:\/\/)?(?:www\.)?(?:dx\.)?doi\.org\/?/gi, " ")
    .replace(/\bdoi\b/gi, " ");
}

// The family name a line opens with, only where the opening has a
// plain author shape: family then initials, family comma initials,
// family et al, or initials then family with a comma or et al.
// Anything else carries no first author to compare.
function lineFirstAuthor(line) {
  const text = lineWithoutDoi(line).trim()
    .replace(/^[\[(]?\d+[\])]\s*/, "")
    .replace(/^\d+\.\s+/, "")
    .replace(/^["“”']+/, "");
  const name = "[\\p{Lu}][\\p{L}'’\\-]*";
  const particle = "(?:van|von|de|der|den|ten|la|le|di|del|della)";
  const family = `(?:${particle}(?:\\s+${particle})?\\s+${name}|${name}(?:\\s+${particle}\\s+${name})?)`;
  let m = text.match(new RegExp(`^(${family})\\s*(?:,\\s*(?:[\\p{Lu}]\\.?|et\\s+al\\b|\\(\\d{4}\\))|\\s+(?:[\\p{Lu}]\\.?\\s*){1,3}(?:,|;|\\.|et\\s+al\\b)|\\s+et\\s+al\\b)`, "u"));
  if (m) return m[1];
  m = text.match(new RegExp(`^(?:[\\p{Lu}]\\.?\\s+){1,3}(${name})\\s*(?:,|et\\s+al\\b)`, "u"));
  return m ? m[1] : null;
}

export function refCheckMismatch(line, meta) {
  if (!meta || !String(line || "").trim()) return [];
  const cleaned = lineWithoutDoi(line);
  const candidate = lineFirstAuthor(line);
  const mismatch = [];

  // Title: the line must carry at least four significant words of
  // its own, beyond the author and journal it names, before a
  // missing overlap counts as disagreement.
  const metaTitle = significantWords(meta.title);
  if (metaTitle.size >= 2) {
    const accounted = new Set([
      ...significantWords(meta.journal),
      ...significantWords(meta.authors),
      ...significantWords(meta.firstAuthor),
      ...significantWords(candidate),
    ]);
    const lineWords = [...significantWords(cleaned)].filter((w) => !accounted.has(w));
    const matched = lineWords.filter((w) => metaTitle.has(w)).length;
    if (lineWords.length >= 4 && (matched === 0 || (matched === 1 && metaTitle.size >= 7))) {
      mismatch.push("title");
    }
  }

  // Author: only a plain author opening, and never where the name
  // is one of the paper authors or a word of its title or journal.
  if (candidate && meta.firstAuthor) {
    const squash = (s) => plainWords(s).join("");
    const candidateKey = squash(candidate);
    const authorKeys = new Set(String(meta.authors || "").split(",").map((part) => squash(part.trim().split(/\s+/)[0] || "")));
    authorKeys.add(squash(meta.firstAuthor));
    for (const w of plainWords(meta.firstAuthor)) authorKeys.add(w);
    const titleJournal = new Set([...plainWords(meta.title), ...plainWords(meta.journal)]);
    if (candidateKey && !authorKeys.has(candidateKey) && !titleJournal.has(candidateKey)) {
      mismatch.push("author");
    }
  }

  // Year: one distinct year in the line, more than a year away
  // from the issued year. Several years means one of them may be
  // a cohort, access, or citation year, so nothing is claimed.
  if (meta.year) {
    const years = [...new Set((cleaned.match(/\b(?:18|19|20)\d{2}\b/g) || []).map(Number))];
    if (years.length === 1 && Math.abs(years[0] - meta.year) > 1) mismatch.push("year");
  }

  return mismatch;
}

// Attach the line judgement to a DOI level result. The cache in
// the endpoint stores the DOI level result only, so one line
// mismatch can never leak onto another line naming the same DOI.
// A mismatch outranks every verdict status, clean included, and
// orders with unresolved; the verdict itself stays in the result
// for the row to show beside it.
export function withLineMismatch(result, line) {
  const mismatch = result && result.resolves ? refCheckMismatch(line, result.meta) : [];
  return {
    ...result,
    line: line || "",
    mismatch,
    status: mismatch.length ? "mismatch" : result.status,
  };
}

// The editorial concern ordering, Scite's verified shape: notices
// first, most concerning first. Settled retraction (two or more
// channels) leads. A reference that does not resolve, and one
// whose DOI names a different paper than the line describes,
// follow together: both are bibliography failures a reader must
// fix before anything subtler matters. Then a single channel
// retraction report, an expression of concern, a correction, a
// clean resolution, and finally the ones no channel could answer
// for.
export const CONCERN_TIERS = {
  retracted: 0,
  unresolved: 1,
  mismatch: 1,
  reported: 2,
  concern: 3,
  corrected: 4,
  none: 5,
  unknown: 6,
};

// The status key a result carries, joining bibliography integrity
// with the retraction verdict: a parsed DOI that Crossref cannot
// find is "unresolved" whatever the other channels said (they had
// nothing to answer about), and a line with no DOI is "unresolved"
// with doi null.
export function refCheckStatus({ doi = null, resolves = false, verdict = null, mismatch = [] } = {}) {
  if (!doi) return "unresolved";
  if (!resolves) return "unresolved";
  if (Array.isArray(mismatch) && mismatch.length) return "mismatch";
  const s = verdict && verdict.status ? verdict.status : "unknown";
  if (s === "retracted" || s === "reported" || s === "concern" || s === "corrected" || s === "none") return s;
  return "unknown";
}

export function orderRefCheckResults(results) {
  return (results || [])
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const ta = CONCERN_TIERS[a.r.status] != null ? CONCERN_TIERS[a.r.status] : 6;
      const tb = CONCERN_TIERS[b.r.status] != null ? CONCERN_TIERS[b.r.status] : 6;
      return ta - tb || a.i - b.i;
    })
    .map(({ r }) => r);
}

// Batched resolution for parsed entries. fetchWithStatus(url) must
// return { status, json } or null on any transport failure; it is
// injectable for tests. Cost for N distinct DOIs: N Crossref calls
// (one per work; the same response yields resolution, metadata and
// the Crossref notice channel), one Europe PMC lite call, one
// PubMed esummary call, one OpenAlex call.
// Returns results in INPUT order; ordering is the caller's step
// (orderRefCheckResults), so a caller can also show input order.
export async function resolveReferenceChecks(entries, fetchWithStatus) {
  const list = Array.isArray(entries) ? entries : [];
  const dois = [...new Set(list.map((e) => e && e.doi).filter(Boolean))];
  const crossrefBy = {};   // doi -> { resolves, meta, notices }
  const openalexBy = {};
  const epmcBy = {};

  const crossrefCalls = dois.map(async (doi) => {
    const r = await fetchWithStatus("https://api.crossref.org/works/" + encodeURIComponent(doi));
    if (r && r.status === 404) { crossrefBy[doi] = { resolves: false, meta: null, notices: null }; return; }
    if (r && r.status === 200 && r.json && r.json.message) {
      crossrefBy[doi] = { resolves: true, meta: crossrefMeta(r.json.message), notices: crossrefNotices(r.json.message) };
      return;
    }
    // Any other outcome (rate limit, outage, malformed body): the
    // channel could not answer. Resolution stays unproven, which
    // the verdict layer reads as unknown, never as unresolved.
    crossrefBy[doi] = { resolves: null, meta: null, notices: null };
  });

  const openalexCall = (async () => {
    if (!dois.length) return;
    const filter = dois.map((d) => encodeURIComponent(d)).join("|");
    const r = await fetchWithStatus(`https://api.openalex.org/works?filter=doi:${filter}&select=id,doi,is_retracted&per-page=${Math.min(100, dois.length + 5)}`);
    const results = r && r.json && Array.isArray(r.json.results) ? r.json.results : [];
    for (const w of results) {
      const doi = normalizeRetractionDoi(w && w.doi);
      const sig = openAlexSignal(w);
      if (doi && sig) openalexBy[doi] = sig;
    }
  })();

  const epmcCall = (async () => {
    if (!dois.length) return;
    const q = dois.map((d) => `DOI:"${d}"`).join(" OR ");
    const r = await fetchWithStatus(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(q)}&format=json&resultType=lite&pageSize=${Math.min(100, dois.length + 5)}`);
    const results = r && r.json && r.json.resultList && Array.isArray(r.json.resultList.result) ? r.json.resultList.result : [];
    const pmidToDoi = {};
    for (const row of results) {
      const doi = normalizeRetractionDoi(row && row.doi);
      if (doi && row.pmid) pmidToDoi[String(row.pmid)] = doi;
    }
    const pmids = Object.keys(pmidToDoi);
    if (!pmids.length) return;
    const s = await fetchWithStatus(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmids.join(",")}&retmode=json`);
    const result = s && s.json && s.json.result && typeof s.json.result === "object" ? s.json.result : {};
    for (const pmid of pmids) {
      const sig = pubmedSignal(result[pmid]);
      if (sig) epmcBy[pmidToDoi[pmid]] = sig;
    }
  })();

  await Promise.allSettled([...crossrefCalls, openalexCall, epmcCall]);

  return list.map((entry) => {
    const doi = entry && entry.doi ? entry.doi : null;
    const line = entry && entry.line ? entry.line : "";
    if (!doi) {
      return { line, doi: null, resolves: false, meta: null, verdict: null, status: "unresolved", mismatch: [] };
    }
    const cx = crossrefBy[doi] || { resolves: null, meta: null, notices: null };
    const verdict = combineRetractionSignals({
      crossref: cx.notices != null ? { notices: cx.notices } : null,
      europepmc: epmcBy[doi] || null,
      openalex: openalexBy[doi] || null,
    });
    let status;
    if (cx.resolves === false) status = "unresolved";
    else if (cx.resolves === true) status = refCheckStatus({ doi, resolves: true, verdict });
    else if (verdict.status === "retracted" || verdict.status === "reported" || verdict.status === "concern" || verdict.status === "corrected") status = verdict.status;
    else status = "unknown";
    return withLineMismatch({ doi, resolves: cx.resolves, meta: cx.meta, verdict, status }, line);
  });
}

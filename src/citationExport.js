/**
 * Citation export writers — BibTeX, RIS, CSV, and the Zotero item
 * builder — for Cerebrum paper records.
 *
 * Plain JS module — no React, no DOM — so it can be unit-tested in
 * plain node (tests/citation-export-data.mjs), following the same
 * monolith split as src/importCitations.js and src/exportExcel.js.
 * Moved out of CerebrumApp.jsx on 2026-11-06 with the site debug
 * exports fix; the writers' output shapes are unchanged except for
 * the data defects below.
 *
 * The 2026-11-06 defect (exports audit, catalog 1, 2, 4): the served
 * source record used to carry no doi field at all (the DOI lived only
 * inside the URL) and authors only as the display string ("Dong J et
 * al."), so every writer faithfully exported empty DOIs and a fake
 * author named "Dong J et al.". The server now serves doi and
 * authorsFull alongside the display fields (toSourceEntry in
 * functions/api/search.js), and every writer here resolves the real
 * values through citationDoiOf / citationAuthorNames:
 *   - the DOI comes from the record's doi field, with the doi.org URL
 *     mined as a backstop for records saved before the field existed;
 *   - the author list comes from authorsFull when the record carries
 *     it, and the display string is only a last resort, with a
 *     trailing "et al." treated as what it is (a marker, not a name).
 * A record that genuinely has no DOI exports an empty DOI field.
 */

/* The record's DOI as the bare identifier, or "". Same normalization
 * the app applies everywhere (normalizeSourceDoi in CerebrumApp.jsx,
 * doiOf in exportExcel.js): strip a doi.org prefix and trailing
 * punctuation, then require the 10.registrant shape. */
export function citationDoiOf(source) {
  const s = source || {};
  const fromField = String(s.doi || s.DOI || "")
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/\/+$/, "").trim().replace(/[.,;:!?)\]]+$/, "");
  if (/^10\.\d{4,9}\//.test(fromField)) return fromField;
  const m = String(s.url || "").match(/doi\.org\/(.+)$/i);
  if (m && m[1]) {
    const fromUrl = m[1].replace(/\/+$/, "").trim().replace(/[.,;:!?)\]]+$/, "");
    if (/^10\.\d{4,9}\//i.test(fromUrl)) return fromUrl;
  }
  return "";
}

/* Already stored shredded authors (2026-12-15): RIS imports used
   to store "Doe, Jane, Smith, John", one Last, First pair per
   author joined on commas, and splitting that on commas invented
   four authors. That shape is only repaired when it cannot be the
   canonical comma list this app stores now. Every pair must read
   as a surname with no initial in it, then a given name that is
   initials, one name word, or two name words after a one word
   surname. A canonical list fails that reading, because its
   people carry a space inside each comma segment: "Jane Doe, John
   Smith" and the display list "Dong J, Zhan X" both stay as they
   are. A list of one word stage names would still be paired up,
   which is the one reading this cannot tell apart, and it is far
   rarer in a library than a stored RIS import. */
const SURNAME_PARTICLES = new Set([
  "van", "von", "der", "den", "de", "del", "della", "di", "le", "la",
  "bin", "ibn", "al", "ter", "ten", "vanden", "vander",
]);
function isInitialToken(token) {
  return /^\p{L}\.?$/u.test(token);
}
function isNameToken(token, allowParticle) {
  if (!/^[\p{L}][\p{L}'’.-]*$/u.test(token)) return false;
  if (allowParticle && SURNAME_PARTICLES.has(token.toLowerCase())) return true;
  // A capital letter in a script that has case. Names in scripts
  // with no case and no spaces, a Chinese author list for one,
  // cannot be told apart from the shredded shape, so they are
  // left exactly as stored.
  return token[0] === token[0].toUpperCase() && token[0] !== token[0].toLowerCase();
}
function shreddedAuthorPairs(raw) {
  const segments = raw.split(",").map((a) => a.trim());
  if (segments.length < 2 || segments.length % 2 !== 0) return null;
  if (segments.some((a) => !a || /\bet\s+al\.?$/i.test(a))) return null;
  const names = [];
  for (let i = 0; i < segments.length; i += 2) {
    const surname = segments[i].split(/\s+/);
    const given = segments[i + 1].split(/\s+/);
    if (surname.length > 3) return null;
    if (!surname.every((t) => !isInitialToken(t) && isNameToken(t, true))) return null;
    const initialsOnly = given.every(isInitialToken);
    const givenWords = given.every((t) => !isInitialToken(t) && isNameToken(t, false));
    if (!initialsOnly && !givenWords) return null;
    if (!initialsOnly && given.length > 1 && surname.length > 1) return null;
    if (!initialsOnly && given.length > 2) return null;
    names.push(`${segments[i + 1]} ${segments[i]}`);
  }
  return names;
}

/* Split a stored author value into individual names. Stored shapes
   in the wild: an array (tolerated, as in exportExcel), a comma
   separated full name list ("John Doe, Jane Smith" — the shape the
   citation importer stores and authorsFull carries), a BibTeX " and "
   separated list, the shredded RIS shape repaired above, and the
   legacy display string ("Dong J et al."), whose "et al." is a
   truncation marker, never a person. */
function splitAuthorList(value) {
  if (Array.isArray(value)) {
    return value.map((a) => String(a == null ? "" : a).trim()).filter(Boolean);
  }
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return [];
  if (!/\s+and\s+/i.test(raw)) {
    const repaired = shreddedAuthorPairs(raw);
    if (repaired) return repaired;
  }
  const parts = /\s+and\s+/i.test(raw) ? raw.split(/\s+and\s+/i) : raw.split(",");
  return parts
    .map((a) => a.replace(/\s+et\s+al\.?$/i, "").trim())
    .filter((a) => a && !/^et\s+al\.?$/i.test(a));
}

/* The record's full author list as individual names: authorsFull
 * first, the display string only when nothing fuller exists. */
export function citationAuthorNames(source) {
  const s = source || {};
  const fuller = splitAuthorList(s.authorsFull != null ? s.authorsFull : s.allAuthors);
  if (fuller.length) return fuller;
  return splitAuthorList(s.authors);
}

/* The full author list as one comma separated string, for the
 * formats that carry authors in a single field (CSV). */
export function citationAuthorsText(source) {
  return citationAuthorNames(source).join(", ");
}

/* The record's summary as one clean line, or "" (2026-12-17): every
   writer here used to drop the abstract, so a Cerebrum export round
   trip lost summaries Cerebrum itself saved. Only a real string
   counts, so a crafted record cannot export an object as text. */
function citationAbstractText(source) {
  const v = source && source.abstract;
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
}

/* Stored type to export type (2026-12-15): a book used to leave as
   a journal article in both formats. Unknown and journal types keep
   the old JOUR and article shape, so ordinary papers export byte
   for byte as before. */
const RIS_TYPES = {
  "journal": "JOUR", "journal-article": "JOUR", "book": "BOOK",
  "monograph": "BOOK", "edited-book": "BOOK", "book-chapter": "CHAP",
  "proceedings-article": "CONF", "proceedings": "CONF",
  "dissertation": "THES", "report": "RPRT", "webpage": "ELEC",
  "dataset": "DATA", "patent": "PAT", "serial": "SER",
  "news-article": "NEWS", "blog-post": "BLOG", "software": "COMP",
  "artwork": "ART",
};
const BIB_TYPES = {
  "journal": "article", "journal-article": "article", "book": "book",
  "monograph": "book", "edited-book": "book", "book-chapter": "incollection",
  "proceedings-article": "inproceedings", "proceedings": "proceedings",
  "dissertation": "phdthesis", "report": "techreport", "webpage": "misc",
  "dataset": "misc", "patent": "misc", "news-article": "misc",
  "blog-post": "misc", "software": "misc",
};
/* The Zotero side of the same map (2026-12-16): zoteroItemOf used to
   hardcode journalArticle, so a book saved to Zotero was filed as a
   journal article with its publisher as the journal, even though
   the RIS and BibTeX writers above already carried the real type.
   Unknown and journal types keep journalArticle, so ordinary papers
   send byte for byte as before. The venue field follows the type
   in zoteroItemOf: publisher for a book, bookTitle for a chapter or
   a proceedings article (the container title, as the BibTeX writer
   puts it in booktitle), publicationTitle for the rest. */
const ZOTERO_TYPES = {
  "journal": "journalArticle", "journal-article": "journalArticle",
  "book": "book", "monograph": "book", "edited-book": "book",
  "book-chapter": "bookSection",
  "proceedings-article": "conferencePaper",
  "dissertation": "thesis", "report": "report", "webpage": "webpage",
  "dataset": "dataset", "patent": "patent",
};
function typeKeyOf(s) {
  return String((s && s.type) || "").trim().toLowerCase().replace(/[\s_]+/g, "-");
}
/* Null and non object entries are dropped, never dereferenced. */
function realSources(sources) {
  return (sources || []).filter((s) => s && typeof s === "object");
}

export function toRIS(sources) {
  // RIS is one tag per line; a stray line break inside a value would
  // split it into a phantom record, so every control character is
  // flattened before values go in, carriage returns included.
  const risClean = (v) => String(v == null ? "" : v)
    .replace(/\s*[\r\n\u0085\u2028\u2029]+\s*/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .trim();
  return realSources(sources).map((s) => {
    const authors = citationAuthorNames(s);
    const lines = [`TY  - ${RIS_TYPES[typeKeyOf(s)] || "JOUR"}`];
    authors.forEach((a) => lines.push(`AU  - ${risClean(a)}`));
    if (s.title) lines.push(`TI  - ${risClean(s.title)}`);
    if (s.journal) lines.push(`JO  - ${risClean(s.journal)}`);
    if (s.year) lines.push(`PY  - ${risClean(s.year)}`);
    const abstract = citationAbstractText(s);
    if (abstract) lines.push(`AB  - ${risClean(abstract)}`);
    const doi = citationDoiOf(s);
    if (doi) lines.push(`DO  - ${risClean(doi)}`);
    if (s.url) lines.push(`UR  - ${risClean(s.url)}`);
    lines.push("ER  - ");
    return lines.join("\n");
  }).join("\n");
}
// BibTeX field values sit inside braces, so a raw brace or backslash in
// a title ends the field early and corrupts the whole entry, and the
// LaTeX special characters print wrong. Escape in a single pass so the
// replacements are never rescanned. The url and doi fields are read
// almost verbatim by url aware styles, so only the structural
// characters are escaped there.
const BIB_ESCAPES = { "\\": "\\textbackslash{}", "&": "\\&", "%": "\\%", "$": "\\$", "#": "\\#", "_": "\\_", "{": "\\{", "}": "\\}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}" };
const BIB_REF_ESCAPES = { "\\": "\\textbackslash{}", "{": "\\{", "}": "\\}" };
function bibEsc(v) { return String(v == null ? "" : v).replace(/[\\&%$#_{}~^]/g, (c) => BIB_ESCAPES[c]); }
function bibRefEsc(v) { return String(v == null ? "" : v).replace(/[\\{}]/g, (c) => BIB_REF_ESCAPES[c]); }
export function toBibTeX(sources) {
  return realSources(sources).map((s, i) => {
    const bibType = BIB_TYPES[typeKeyOf(s)] || "article";
    const fields = [];
    /* BibTeX grammar: authors are separated by " and ", never by
       commas — a comma separated list written verbatim reads back as
       ONE author in Last, First form (the round trip collapse the
       exports audit proved: "John Doe, Jane Smith" reimported as
       "Jane Smith John Doe"). Emit each name on its own, joined by
       " and ", from the full author list. */
    const authors = citationAuthorNames(s);
    if (authors.length) fields.push(`  author = {${authors.map((a) => bibEsc(a)).join(" and ")}}`);
    if (s.title) fields.push(`  title = {${bibEsc(s.title)}}`);
    if (s.journal) {
      const venueField = bibType === "book" ? "publisher"
        : (bibType === "incollection" || bibType === "inproceedings") ? "booktitle" : "journal";
      fields.push(`  ${venueField} = {${bibEsc(s.journal)}}`);
    }
    if (s.year) fields.push(`  year = {${bibEsc(s.year)}}`);
    const abstract = citationAbstractText(s);
    if (abstract) fields.push(`  abstract = {${bibEsc(abstract)}}`);
    const doi = citationDoiOf(s);
    if (doi) fields.push(`  doi = {${bibRefEsc(doi)}}`);
    if (s.url) fields.push(`  url = {${bibRefEsc(s.url)}}`);
    /* The citation key takes letters and digits only, so a crafted
       year cannot close the entry and inject fields of its own. */
    const keyYear = String(s.year || "").replace(/[^A-Za-z0-9]/g, "");
    return `@${bibType}{cerebrum${keyYear}_${i + 1},\n${fields.join(",\n")}\n}`;
  }).join("\n\n");
}
export function toCSV(sources) {
  /* Formula injection guard (2026-12-15): spreadsheet apps evaluate
     a quoted cell that starts with one of these characters, even
     after leading spaces or tabs. A leading apostrophe keeps the
     cell text. Ordinary cells are untouched. */
  const esc = (v) => {
    let text = String(v == null ? "" : v);
    if (/^\s*[=+\-@|%]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  };
  const header = ["n", "authors", "title", "journal", "year", "type", "doi", "url", "abstract"];
  const rows = realSources(sources).map((s, i) => (
    [i + 1, citationAuthorsText(s), s.title, s.journal, s.year, s.type, citationDoiOf(s), s.url, citationAbstractText(s)].map(esc).join(",")
  ));
  return [header.join(","), ...rows].join("\n");
}

/* One Zotero API item for a source record: full author list as
 * creators, and the DOI under its Zotero key. The old inline builder
 * in CerebrumApp.jsx split the display string and carried no DOI key
 * at all, so even a paper that had a DOI lost it on the way to
 * Zotero (exports audit, catalog 1). The item type and the venue
 * field follow the stored type through ZOTERO_TYPES (2026-12-16);
 * every other field keeps its old key and value. */
export function zoteroItemOf(s) {
  const src = s || {};
  const itemType = ZOTERO_TYPES[typeKeyOf(src)] || "journalArticle";
  const venueField = itemType === "book" ? "publisher"
    : (itemType === "bookSection" || itemType === "conferencePaper") ? "bookTitle"
    : "publicationTitle";
  const item = {
    itemType,
    title: src.title || "",
    creators: citationAuthorNames(src).map((name) => ({ creatorType: "author", name })),
    [venueField]: src.journal || "",
    date: String(src.year || ""),
    url: src.url || "",
  };
  const doi = citationDoiOf(src);
  if (doi) item.DOI = doi;
  const abstract = citationAbstractText(src);
  if (abstract) item.abstractNote = abstract;
  return item;
}

/* The one DOI rule for the browser bundle (hunter lane, Dec 22
 * 2026). The checker and the server already read every written
 * form of a DOI as the same paper: bare, with a doi label, as a
 * doi.org link with or without a scheme or a www, wrapped in
 * citation parentheses, percent encoded, with a link query or
 * fragment, and with trailing citation punctuation. Five client
 * modules each carried a weaker copy of that rule, and each copy
 * dropped or mangled a different form: the Desk away news never
 * held a paper whose DOI was typed with a doi label, the
 * citation writers exported no DOI or a DOI with its closing
 * parenthesis cut off, and the library sync merge keyed one
 * paper two ways. This module is the single copy they all read
 * now. It mirrors normalizeDoi in functions/lib/statements.js,
 * which cannot ship in the bundle because it pulls in server
 * code. Keep the two in step.
 *
 * Returns the bare DOI in lower case, or null when the text is
 * not a DOI. Any whitespace left inside refuses, so a pasted
 * reference line can never become an anchor. A closing
 * parenthesis that balances an opening one stays, because it is
 * part of the DOI. An unbalanced one at the end is citation
 * punctuation and goes. */

export function normalizeDoiBare(raw) {
  let d = typeof raw === "string" ? raw.trim() : "";
  d = d.replace(/^doi:\s*/i, "");
  if (d.startsWith("(") && d.includes(")")) d = d.slice(1).trim();
  d = d.replace(/^doi:\s*/i, "");
  const link = /^(?:https?:\/\/)?(?:www\.)?(?:dx\.)?doi\.org\//i;
  if (link.test(d)) {
    d = d.replace(link, "");
    const cut = d.search(/[?#]/);
    if (cut >= 0) d = d.slice(0, cut);
  }
  try { d = decodeURIComponent(d); } catch { /* keep the raw text */ }
  if (/\s/.test(d)) return null;
  for (;;) {
    const last = d.charAt(d.length - 1);
    if (last && ".,;:!?/]".includes(last)) { d = d.slice(0, -1); continue; }
    if (last === ")") {
      const opens = (d.match(/\(/g) || []).length;
      const closes = (d.match(/\)/g) || []).length;
      if (closes > opens) { d = d.slice(0, -1); continue; }
    }
    break;
  }
  const m = /^10\.\d{4,9}\/(.+)$/.exec(d);
  return m && m[1] ? d.toLowerCase() : null;
}

/* The DOI a record carries: its doi field first, then a doi.org
   URL mined as the backstop for records saved before the field
   existed. The mined tail goes back through the same rule in
   link form, so a query string on the link cannot ride into
   the identifier. Returns the bare DOI, or "". */
export function recordDoiBare(source) {
  const s = source || {};
  const fromField = normalizeDoiBare(
    typeof s.doi === "string" ? s.doi : typeof s.DOI === "string" ? s.DOI : ""
  );
  if (fromField) return fromField;
  const m = String(typeof s.url === "string" ? s.url : "").match(/doi\.org\/(.+)$/i);
  if (m && m[1]) return normalizeDoiBare("https://doi.org/" + m[1]) || "";
  return "";
}

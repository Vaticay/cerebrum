/**
 * `?q=` deep-link search.
 *
 * index.html's SearchAction structured data advertises
 * https://askcerebrum.org/?q={search_term_string} as the search URL, so
 * arriving with ?q= must actually search — prefill the composer and run the
 * question once on load. Kept as a pure helper (no window access inside the
 * parser) so it can be unit-tested.
 *
 * Coexistence rules:
 * - `?magic=` no longer signs anyone in (the magic verify path was
 *   removed 2026-10-20, Lane C item 9: the auth server never
 *   implemented it and no server code issues such links). The session
 *   effect strips a stray `?magic=` on load; this parser still yields
 *   to it defensively when one is somehow present.
 * - `#pro=` (Stripe checkout return) is a fragment, handled by a separate
 *   effect; it never conflicts with a query param.
 *
 * @param {string} search window.location.search (with or without leading ?)
 * @returns {string|null} the trimmed query, or null when there is none
 */
/* The search endpoint reads at most this many characters of a
   question and quietly drops the rest (MAX_QUERY_LEN in
   functions/api/search.js). The client caps to the same length
   before asking, so the question on screen is the question that
   was searched, and the reader is told when a cap happened
   (Dec 15 2026). Keep the two numbers in step. */
export const MAX_QUESTION_CHARS = 2000;

export function capQuestion(raw) {
  const question = String(raw == null ? "" : raw).trim();
  if (question.length <= MAX_QUESTION_CHARS) return { question, shortened: false };
  /* The cap counts the same units the endpoint counts, so the
     question on screen stays the question searched. A character
     outside the basic plane takes two of those units, and a
     plain slice can land between them, leaving half a character
     at the end. Drop a trailing half rather than send it. */
  let capped = question.slice(0, MAX_QUESTION_CHARS);
  while (capped.length > 0) {
    const last = capped.charCodeAt(capped.length - 1);
    const prev = capped.length > 1 ? capped.charCodeAt(capped.length - 2) : 0;
    const loneHigh = last >= 0xd800 && last <= 0xdbff;
    const loneLow = last >= 0xdc00 && last <= 0xdfff && !(prev >= 0xd800 && prev <= 0xdbff);
    if (!loneHigh && !loneLow) break;
    capped = capped.slice(0, -1);
  }
  return { question: capped, shortened: true };
}

export function getDeepLinkQuery(search) {
  let params;
  try {
    params = new URLSearchParams(search || "");
  } catch {
    return null;
  }
  // Defensive yield to a stray magic param (see the header note,
  // 2026-10-20): the session effect normally strips it before this runs.
  if (params.get("magic")) return null;
  const q = (params.get("q") || "").trim();
  return q ? q : null;
}

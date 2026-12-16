/* Trending helpers, extracted from CerebrumApp.jsx so the test suite
   can execute them directly. Clustering ran unproven for two live
   editions while it lived unexported inside the app file: no suite
   could run it, and it grouped zero stories. These functions are
   pure; the app imports them from here. */
export function trendingDoiOf(item) {
  if (!item) return null;
  if (item.doi) return String(item.doi);
  const m = String(item.url || "").match(/doi\.org\/(.+)$/i);
  if (!m) return null;
  /* A malformed percent escape in one feed item must not throw
     through dedupe and clustering and take the edition down with
     it. The raw captured text still identifies the item for
     dedupe, which is all this key is for. */
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}
/* ════════════════════════════════════════════════════════════════════
   VERIFIED MEDIA CONTRACT (2026-09-17)
   /api/trending items and /api/document analysis responses carry
     media: { image: {...}|null, video: {...}|null, resolvedAt }
   Each slot is { url, credit, creditUrl, license, source, verified }.
   - image XOR video is ever set (image preferred); a video slot carries
     a poster and is a verified NASA/Commons clip, shown with controls,
     never autoplayed.
   - { image: null, video: null } = the resolver ran and found nothing
     honest. For document analyses that is the end of it: render
     nothing, never a broken frame.
   - Trending items additionally fall back to their own image_url:
     enrichment attaches an all null media object to every item, so
     an empty object proves nothing, and the old rule suppressed the
     Space section's own photographs in production (corrected
     2026-10-13). The fallback renders with the outlet the feed names
     for the item as its credit and an "Unverified image" caption
     line (MediaFigure prints the marking from this object's
     verified: false; a verified figure never shows it), and the
     figure still removes itself if the load fails.
   - image_url is kept for back-compat on trending payloads that predate
     the media object; precedence: media.image.url → image_url.
   - "Verified" is stamped by the server only after BOTH checks pass:
     the URL resolves to the media type it claims, and the asset's own
     metadata (NASA title, Commons file title, or equivalent) shares
     topical vocabulary with the story (functions/api/image.js,
     mediaMatchesSubject — including the identifier veto that keeps a
     CRS 17 photo off a CRS 35 story). A resolved URL about something
     else is not verified; the item ships with no media instead.
   These resolvers are pure so tests can pin the contract. Anything that
   fails verification (unverified flag, unsafe URL) is not media — it is
   nothing, and the caller renders nothing.
   ════════════════════════════════════════════════════════════════════ */
const MEDIA_URL_RE = /^https:\/\/[^"'\s<>]+$/i;
export function cleanMediaUrl(u) {
  const s = String(u || "").trim();
  return MEDIA_URL_RE.test(s) ? s : null;
}
export function cleanMediaText(t, max) {
  const s = String(t || "").trim();
  return s ? s.slice(0, max) : null;
}
/* The verified slot of a media object, normalized, or null. */
export function verifiedMediaOf(media) {
  if (!media || typeof media !== "object") return null;
  const pick = (slot, kind) => {
    if (!slot || typeof slot !== "object" || slot.verified !== true) return null;
    const url = cleanMediaUrl(slot.url);
    if (!url) return null;
    return {
      kind,
      url,
      poster: kind === "video" ? cleanMediaUrl(slot.poster) : null,
      credit: cleanMediaText(slot.credit, 160),
      creditUrl: cleanMediaUrl(slot.creditUrl),
      license: cleanMediaText(slot.license, 60),
      source: cleanMediaText(slot.source, 40),
      verified: true,
    };
  };
  return pick(media.image, "image") || pick(media.video, "video") || null;
}
/* A trending item → renderable media or null. */
export function trendingMediaOf(item) {
  if (!item || typeof item !== "object") return null;
  const v = verifiedMediaOf(item.media);
  if (v) return v;
  /* The media object rides on every item, including all null ones the
     resolver filled in when it found nothing, so its presence proves
     nothing. When no verified slot exists, the article record's own
     image is the honest fallback. What renders (MediaFigure): the
     image with a caption that carries the credit below AND the words
     "Unverified image" — the flag on this object is what prints the
     marking, and a verified object never shows it. The credit the
     fallback has is the outlet the feed itself names for the item
     (item.source — "NASA", "Spaceflight Now"): the picture came with
     the article record from that outlet, and naming it is both the
     attribution that exists and the honest limit of it. MediaFigure
     still removes the figure if the load fails. */
  const url = cleanMediaUrl(item.image_url);
  if (!url) return null;
  const outlet = cleanMediaText(item.source, 80);
  return { kind: "image", url, poster: null, credit: outlet, creditUrl: null, license: null, source: outlet, verified: false };
}

export function normalizeTrendingUrl(url) {
  return String(url || "").trim().toLowerCase()
    .replace(/^https?:\/\//, "").replace(/^www\./, "")
    .replace(/[?#].*$/, "").replace(/\/+$/, "");
}
export function normalizeTrendingTitle(title) {
  return String(title || "").trim().toLowerCase().replace(/\s+/g, " ");
}
export function dedupeTrendingItems(items) {
  const seenUrls = new Set();
  const seenDois = new Set();
  const titleOwner = new Map();
  const out = [];
  for (const item of items) {
    const urlKey = normalizeTrendingUrl(item.url);
    const doiKey = trendingDoiOf(item);
    const titleKey = normalizeTrendingTitle(item.title);
    if (urlKey && seenUrls.has(urlKey)) continue;
    if (doiKey && seenDois.has(doiKey)) continue;
    // Same title, different DOI: two different records that happen to
    // share a generic title. Only a title match with no DOI on either
    // side still counts as the same record here; story level grouping
    // below handles same event coverage.
    if (titleKey && titleOwner.has(titleKey)) {
      const ownerDoi = titleOwner.get(titleKey);
      if (!ownerDoi && !doiKey) continue;
      if (ownerDoi && !doiKey) continue;
    }
    if (urlKey) seenUrls.add(urlKey);
    if (doiKey) seenDois.add(doiKey);
    if (titleKey && !titleOwner.has(titleKey)) titleOwner.set(titleKey, doiKey);
    out.push(item);
  }
  return out;
}

/* Story clustering: several outlets reporting the same event are one
   story with several reports, not several stories. Two items join a
   cluster when they share a DOI, or when their stemmed title tokens
   (see trendClusterTokens) overlap enough. Two title paths exist.
   The strong path is the original rule: at least 4 shared stems and
   a jaccard of 0.6 or a containment of 0.78. The event path covers
   outlets wording the same event differently, the observed failure
   being a CRS-35 launch pair sharing 5 unstemmed tokens at jaccard
   0.417 and containment 0.625: it asks for at least 5 shared stems,
   a containment of 0.65, and at least one shared stem that is rare
   in this edition (document frequency at most max(3, n / 8)), so
   two stories that merely share the edition's common vocabulary
   cannot ride it in. Either path is vetoed when both titles carry
   digit bearing identifiers and share none (trendIdentifierSet):
   different numbered missions are different stories even in parallel
   wording. Scholarly items are deduped to unique works before this
   runs, so most of them have no second report and stay singletons;
   clustering can only group the press coverage among them. The
   primary is the report with verified media, then the fullest
   summary; the rest ride along as coverage. */
export const TREND_STOPWORDS = new Set(["the", "a", "an", "of", "for", "and", "in", "on", "to", "with", "from", "by", "at", "as", "is", "are", "new", "study", "shows", "show", "finds", "found", "using", "first", "reveals", "after", "over", "into", "than", "more"]);
export function trendTitleTokens(title) {
  return new Set(String(title || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter((w) => (w.length >= 3 || /\d/.test(w)) && !TREND_STOPWORDS.has(w)));
}

/* Light stemming for the clustering similarity only. Two outlets
   rarely inflect a shared word the same way ("launches" against
   "launch", "docking" against "docked"), and unstemmed tokens made
   those words count as different, which is part of why real same
   event pairs scored under the grouping thresholds. The rules are
   deliberately conservative: one suffix per word, stems keep at
   least three characters, doubled consonants left by -ing and -ed
   are undone except l, s, and z, and anything carrying a digit or a
   hyphen (crs-35, sars-cov-2) is never touched, so identifiers stay
   exact. Known limits, accepted because a missed merge is safer
   than a false one: no e restoration ("completing" stems to
   "complet", not "complete"), and -ly strips only after a consonant
   ("slowly" to "slow"; "safely" stays whole). The modal's up next
   scorer keeps using trendTitleTokens unstemmed; this stemmer
   exists only behind trendClusterTokens. */
function undoubleTrendStem(stem) {
  const n = stem.length;
  if (n >= 2 && stem[n - 1] === stem[n - 2] && !"aeioulsz".includes(stem[n - 1])) return stem.slice(0, n - 1);
  return stem;
}
export function stemTrendToken(word) {
  const w = String(word || "");
  if (w.length <= 3 || /\d/.test(w) || w.includes("-")) return w;
  if (w.endsWith("ing") && w.length - 3 >= 3) return undoubleTrendStem(w.slice(0, -3));
  if (w.endsWith("ed") && w.length - 2 >= 3) return undoubleTrendStem(w.slice(0, -2));
  if (w.endsWith("es") && w.length - 2 >= 3 && /(?:s|x|z|ch|sh)$/.test(w.slice(0, -2))) return w.slice(0, -2);
  if (w.endsWith("s") && !/(?:ss|us|is)$/.test(w) && w.length - 1 >= 3) return w.slice(0, -1);
  if (w.endsWith("ly") && w.length - 2 >= 4 && !"aeiou".includes(w[w.length - 3])) return w.slice(0, -2);
  return w;
}
export function trendClusterTokens(title) {
  const out = new Set();
  for (const w of trendTitleTokens(title)) out.add(stemTrendToken(w));
  return out;
}
/* Digit bearing tokens are identifiers: mission and flight numbers,
   model numbers, years. A title's identifier set holds each such
   token plus the digit bearing parts of its hyphenated forms, so
   "CRS-35" and "CRS 35" read as the same identifier. When two
   titles both carry identifiers and share none of them, they are
   about different numbered things (CRS-34 against CRS-35, Apollo
   11 against Apollo 12) and must not merge on title overlap, however
   parallel the wording is. */
export function trendIdentifierSet(tokens) {
  const ids = new Set();
  for (const w of tokens) {
    if (!/\d/.test(w)) continue;
    ids.add(w);
    for (const part of String(w).split("-")) if (/\d/.test(part)) ids.add(part);
  }
  return ids;
}
export function clusterTrendingItems(items) {
  const n = items.length;
  const parent = items.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (a, b) => { const ra = find(a); const rb = find(b); if (ra !== rb) parent[rb] = ra; };
  const tokenSets = items.map((x) => trendClusterTokens(x.title));
  const dois = items.map((x) => trendingDoiOf(x));
  const idSets = tokenSets.map((set) => trendIdentifierSet(set));
  const docFreq = new Map();
  for (const set of tokenSets) for (const w of set) docFreq.set(w, (docFreq.get(w) || 0) + 1);
  const rareLimit = Math.max(3, Math.ceil(n / 8));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (dois[i] && dois[j] && dois[i].toLowerCase() === dois[j].toLowerCase()) { join(i, j); continue; }
      const a = tokenSets[i];
      const b = tokenSets[j];
      if (a.size < 4 || b.size < 4) continue;
      let shared = 0;
      let sharedRare = false;
      for (const w of a) {
        if (!b.has(w)) continue;
        shared++;
        if ((docFreq.get(w) || 0) <= rareLimit) sharedRare = true;
      }
      if (shared < 4) continue;
      if (idSets[i].size && idSets[j].size) {
        let idShared = false;
        for (const id of idSets[i]) if (idSets[j].has(id)) { idShared = true; break; }
        if (!idShared) continue;
      }
      const jaccard = shared / (a.size + b.size - shared);
      const containment = shared / Math.min(a.size, b.size);
      if (jaccard >= 0.6 || containment >= 0.78) { join(i, j); continue; }
      if (shared >= 5 && containment >= 0.65 && sharedRare) join(i, j);
    }
  }
  const groups = new Map();
  items.forEach((x, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(x); });
  const ordered = [...groups.values()]
    .map((group) => ({ group, first: Math.min(...group.map((x) => items.indexOf(x))) }))
    .sort((a, b) => a.first - b.first);
  const out = [];
  for (const { group } of ordered) {
    if (group.length === 1) { out.push(group[0]); continue; }
    const primary = [...group].sort((a, b) =>
      ((trendingMediaOf(b) ? 1 : 0) - (trendingMediaOf(a) ? 1 : 0)) ||
      (String(b.summary || "").length - String(a.summary || "").length) ||
      (items.indexOf(a) - items.indexOf(b))
    )[0];
    out.push({ ...primary, coverage: group, coverageCount: group.length });
  }
  return out;
}
export function trendStoryKey(item) {
  return trendingDoiOf(item) || normalizeTrendingUrl(item && item.url) || normalizeTrendingTitle(item && item.title);
}

/* The persistence label a story earns once it has been in the
   edition more than one day running: "Day 3 in the edition". A story
   on its first day gets no label: while the archive is young every
   item reads 1, so the label would say nothing, and a missing or
   malformed trend field reads as day 1, never as a claim. */
export function trendPersistenceLabel(item) {
  const days = item && item.trend && Number.isFinite(item.trend.daysPresent) ? item.trend.daysPresent : 1;
  return days > 1 ? `Day ${days} in the edition` : null;
}

/* The edition's trend ordering, the client counterpart of the
   server's compareByTrend in functions/lib/trendingSource.js: most
   days present first, then most cited (a missing count ranks below
   any reported one, since null means unreported, not zero), then
   newest. While every item reads one day the ordering falls
   through to its tiebreakers, which is the honest behavior on a
   young archive: it ranks by what the edition actually knows. */
export function compareByTrend(a, b) {
  const da = a && a.trend && Number.isFinite(a.trend.daysPresent) ? a.trend.daysPresent : 0;
  const db = b && b.trend && Number.isFinite(b.trend.daysPresent) ? b.trend.daysPresent : 0;
  if (db !== da) return db - da;
  const ca = a && typeof a.citedByCount === "number" ? a.citedByCount : -1;
  const cb = b && typeof b.citedByCount === "number" ? b.citedByCount : -1;
  if (cb !== ca) return cb - ca;
  return new Date((b && b.publishedAt) || 0).getTime() - new Date((a && a.publishedAt) || 0).getTime();
}

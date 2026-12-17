/* Trending helpers, extracted from CerebrumApp.jsx so the test suite
   can execute them directly. Clustering ran unproven for two live
   editions while it lived unexported inside the app file: no suite
   could run it, and it grouped zero stories. These functions are
   pure; the app imports them from here. */
/* The bare arXiv base identifier an item carries, version stripped,
   or null. The server emits it as item.arxivId and item.doi only
   ever holds a real DOI starting 10., but cached editions from
   before that split stored the bare identifier, version and all,
   in the doi field, and the article URL carries it too. All three
   shapes read as the same base here, so a v1 to v2 bump is the
   same work everywhere downstream. */
const ARXIV_ID_RE = /^(?:\d{4}\.\d{4,5}|[a-z][a-z-]*(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?$/i;
function cleanArxivId(value) {
  const s = String(value || "").trim().replace(/^arxiv:\s*/i, "").replace(/\.pdf$/i, "");
  return ARXIV_ID_RE.test(s) ? s.replace(/v\d+$/i, "") : null;
}
export function trendingArxivIdOf(item) {
  if (!item || typeof item !== "object") return null;
  const direct = cleanArxivId(item.arxivId);
  if (direct) return direct;
  const doi = String(item.doi || "").trim();
  const doiArxiv = doi.match(/^10\.48550\/arxiv\.(.+)$/i);
  if (doiArxiv) {
    const fromDoi = cleanArxivId(doiArxiv[1]);
    if (fromDoi) return fromDoi;
  }
  const legacy = cleanArxivId(doi);
  if (legacy) return legacy;
  const url = String(item.url || "");
  const inUrl = url.match(/arxiv\.org\/(?:abs|pdf)\/([^\s?#]+)/i);
  if (inUrl) {
    const fromUrl = cleanArxivId(inUrl[1]);
    if (fromUrl) return fromUrl;
  }
  const doiUrl = url.match(/doi\.org\/10\.48550\/arxiv\.([^\s?#]+)/i);
  if (doiUrl) return cleanArxivId(doiUrl[1]);
  return null;
}
export function trendingDoiOf(item) {
  if (!item) return null;
  const doi = String(item.doi || "").trim();
  /* A real DOI wins. The arXiv DOI form is canonicalized to the
     base identifier so a version suffix cannot split one work
     into two identities. Anything else sitting in the doi field
     is not a DOI and never leaves here labelled as one: a bare
     arXiv identifier derives its real DOI below, and other junk
     reads as no DOI at all. */
  if (/^10\./.test(doi)) {
    const arxiv = trendingArxivIdOf(item);
    if (arxiv && /^10\.48550\/arxiv\./i.test(doi)) return "10.48550/arXiv." + arxiv;
    return doi;
  }
  const arxiv = trendingArxivIdOf(item);
  if (arxiv) return "10.48550/arXiv." + arxiv;
  const m = String(item.url || "").match(/doi\.org\/(.+)$/i);
  if (!m) return null;
  /* A malformed percent escape in one feed item must not throw
     through dedupe and clustering and take the edition down with
     it. The raw captured text still identifies the item for
     dedupe, which is all this key is for. */
  let decoded;
  try { decoded = decodeURIComponent(m[1]); } catch { decoded = m[1]; }
  return /^10\./.test(decoded.trim()) ? decoded.trim() : null;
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

/* Query parameters that only record where a click came from. Every
   other parameter stays in the key: some outlets put the article
   identity itself in the query (story?id=1 against story?id=2), and
   stripping the whole query collapsed those distinct articles into
   one record. Keeping an unknown parameter can at worst keep two
   copies of one story apart, which clustering then groups; dropping
   an identifying one loses a story outright. */
const TRENDING_TRACKING_PARAMS = new Set([
  "fbclid", "gclid", "dclid", "msclkid", "mc_cid", "mc_eid",
  "ref", "ref_src", "referrer", "source", "campaign", "medium",
  "share", "shared", "output", "amp", "_ga", "igshid", "spm",
]);
export function normalizeTrendingUrl(url) {
  const raw = String(url || "").trim().replace(/#.*$/, "");
  const qAt = raw.indexOf("?");
  let base = qAt === -1 ? raw : raw.slice(0, qAt);
  /* Only scheme and host fold case. A path can be case sensitive
     on the host that serves it, so lowercasing the whole URL
     collapsed Example.com/Story/ABC and example.com/story/abc,
     two different articles, into one dedupe key. The http and
     https forms of one article still fold together, as do the
     www and bare host forms. */
  let scheme = "";
  const schemeMatch = base.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (schemeMatch) {
    const name = schemeMatch[1].toLowerCase();
    scheme = name === "http" || name === "https" ? "" : name + "://";
    base = base.slice(schemeMatch[0].length);
  }
  const slashAt = base.indexOf("/");
  const authority = slashAt === -1 ? base : base.slice(0, slashAt);
  const path = slashAt === -1 ? "" : base.slice(slashAt);
  /* A first segment with no dot, port, or scheme behind it is a
     relative path segment, not a host, and keeps its case. */
  const hostLike = !!schemeMatch || authority.includes(".") || authority.includes(":") ||
    authority.toLowerCase() === "localhost";
  let host = authority;
  if (hostLike) {
    const at = authority.lastIndexOf("@");
    const userinfo = at === -1 ? "" : authority.slice(0, at + 1);
    host = userinfo + authority.slice(at + 1).toLowerCase().replace(/^www\./, "");
  }
  base = (scheme + host + path).replace(/\/+$/, "");
  if (qAt === -1) return base;
  const kept = raw.slice(qAt + 1).split("&").filter(Boolean).filter((pair) => {
    const key = pair.split("=")[0].toLowerCase();
    return !key.startsWith("utm_") && !TRENDING_TRACKING_PARAMS.has(key);
  }).sort();
  return kept.length ? base + "?" + kept.join("&") : base;
}
export function normalizeTrendingTitle(title) {
  return String(title || "").trim().toLowerCase().replace(/\s+/g, " ");
}
export function dedupeTrendingItems(items) {
  const list = Array.isArray(items) ? items.filter((x) => x && typeof x === "object") : [];
  const seenUrls = new Set();
  const seenDois = new Set();
  const seenTitles = new Set();
  const out = [];
  /* Titles that carry a DOI somewhere in the list, decided before
     the walk so the result cannot depend on order. The old walk
     kept both records when the DOI free copy came first and dropped
     it when the DOI copy came first, so the same edition deduped
     differently on feed order alone. DOIs compare lowercased, the
     way clustering already compared them: a DOI differing only by
     letter case is the same work. */
  const doisByTitle = new Map();
  for (const item of list) {
    const doi = trendingDoiOf(item);
    const t = normalizeTrendingTitle(item.title);
    if (doi && t) {
      if (!doisByTitle.has(t)) doisByTitle.set(t, new Set());
      doisByTitle.get(t).add(doi.trim().toLowerCase());
    }
  }
  /* Exact title copies that dedupe folds into one story are still
     reports of that story: syndicated copies of one headline from
     several outlets are the common case the coverage line exists
     to count, and dropping them here meant clustering could never
     count them. A folded copy rides on the keeper as coverage,
     in the same shape clustering produces. The one exception is a
     DOI free copy beside two different DOIs sharing its title:
     nobody can say which work it covers, so it is dropped rather
     than pinned on either. Copies that arrive before their keeper
     wait in pendingByTitle, so the result cannot depend on order. */
  const keeperByTitle = new Map();
  const pendingByTitle = new Map();
  const foldedUrlsByTitle = new Map();
  const reportsOf = (item) =>
    Array.isArray(item.coverage) && item.coverage.length ? item.coverage : [item];
  const attachCoverage = (index, copies) => {
    const coverage = [...reportsOf(out[index])];
    for (const copy of copies) coverage.push(...reportsOf(copy));
    out[index] = { ...out[index], coverage, coverageCount: coverage.length };
  };
  for (const item of list) {
    const urlKey = normalizeTrendingUrl(item.url);
    const rawDoi = trendingDoiOf(item);
    const doiKey = rawDoi ? rawDoi.trim().toLowerCase() : null;
    const titleKey = normalizeTrendingTitle(item.title);
    if (urlKey && seenUrls.has(urlKey)) continue;
    if (doiKey && seenDois.has(doiKey)) continue;
    // Same title, different DOI: two different records that happen to
    // share a generic title, so DOI bearing copies all stay. A copy
    // with no DOI beside a DOI bearing copy of the same title is the
    // same record with less identity, whichever order they arrive
    // in, and a second DOI free copy is a repeat. Both fold into
    // the keeper as coverage above, so the story still counts
    // every outlet that carried it.
    const titleDois = titleKey ? doisByTitle.get(titleKey) : null;
    if (titleKey && !doiKey && ((titleDois && titleDois.size) || seenTitles.has(titleKey))) {
      if (!titleDois || titleDois.size === 1) {
        if (!foldedUrlsByTitle.has(titleKey)) foldedUrlsByTitle.set(titleKey, new Set());
        if (urlKey && foldedUrlsByTitle.get(titleKey).has(urlKey)) continue;
        if (urlKey) foldedUrlsByTitle.get(titleKey).add(urlKey);
        if (keeperByTitle.has(titleKey)) attachCoverage(keeperByTitle.get(titleKey), [item]);
        else {
          if (!pendingByTitle.has(titleKey)) pendingByTitle.set(titleKey, []);
          pendingByTitle.get(titleKey).push(item);
        }
      }
      continue;
    }
    if (urlKey) seenUrls.add(urlKey);
    if (doiKey) seenDois.add(doiKey);
    if (titleKey) seenTitles.add(titleKey);
    out.push(item);
    if (titleKey && (!titleDois || titleDois.size === 1) && !keeperByTitle.has(titleKey)) {
      keeperByTitle.set(titleKey, out.length - 1);
      const pending = pendingByTitle.get(titleKey);
      if (pending && pending.length) {
        attachCoverage(out.length - 1, pending);
        pendingByTitle.delete(titleKey);
      }
    }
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
   wording. A title join is likewise vetoed when both items carry
   DOIs and they differ: two works sharing a generic title are two
   stories, however alike the wording. Both vetoes are rechecked
   across the whole groups before any union, so a bridge title that
   resembles two different missions, or two different works, cannot
   smuggle them into one story by transitivity. Scholarly items are
   deduped to unique works before this runs, so most of them have
   no second report and stay singletons; clustering can only group
   the press coverage among them. The primary is the report with
   verified media, then unverified media, then the fullest summary;
   the rest ride along as coverage, including any coverage dedupe
   already recorded on an item. */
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
  const members = items.map((_, i) => [i]);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const tokenSets = items.map((x) => trendClusterTokens(x.title));
  const dois = items.map((x) => {
    const doi = trendingDoiOf(x);
    return doi ? doi.trim().toLowerCase() : null;
  });
  const idSets = tokenSets.map((set) => trendIdentifierSet(set));
  /* A union is refused when any member of one group conflicts with
     any member of the other, not just the pair that proposed the
     join. Without the group recheck, a generic bridge title that
     resembles both CRS 34 and CRS 35 joined all three, because
     each pairwise step looked clean and the identifier veto only
     ever fired on the direct pair, which never proposed a join.
     The same shape smuggled two different DOIs into one story.
     A shared DOI join skips the identifier recheck, since the DOI
     itself settles identity, but never the DOI recheck: a group
     already holding a different DOI is a different work. */
  const groupsConflict = (ra, rb, byDoi) => {
    for (const i of members[ra]) {
      for (const j of members[rb]) {
        if (dois[i] && dois[j] && dois[i] !== dois[j]) return true;
        if (!byDoi && idSets[i].size && idSets[j].size) {
          let idShared = false;
          for (const id of idSets[i]) if (idSets[j].has(id)) { idShared = true; break; }
          if (!idShared) return true;
        }
      }
    }
    return false;
  };
  const join = (a, b, byDoi = false) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    if (groupsConflict(ra, rb, byDoi)) return;
    parent[rb] = ra;
    members[ra] = members[ra].concat(members[rb]);
    members[rb] = [];
  };
  const docFreq = new Map();
  for (const set of tokenSets) for (const w of set) docFreq.set(w, (docFreq.get(w) || 0) + 1);
  const rareLimit = Math.max(3, Math.ceil(n / 8));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (dois[i] && dois[j]) {
        if (dois[i] === dois[j]) join(i, j, true);
        continue;
      }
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
    /* Coverage dedupe recorded on an item counts here too, and its
       reports compete for primary on the same terms, so a verified
       syndicated copy can lead its own story. */
    const reports = [];
    for (const item of group) {
      if (Array.isArray(item.coverage) && item.coverage.length) reports.push(...item.coverage);
      else reports.push(item);
    }
    if (reports.length === 1) { out.push(group[0]); continue; }
    const mediaRank = (item) => {
      const media = trendingMediaOf(item);
      return media ? (media.verified ? 2 : 1) : 0;
    };
    const primary = reports
      .map((item, index) => ({ item, index, rank: mediaRank(item) }))
      .sort((a, b) =>
        (b.rank - a.rank) ||
        (String(b.item.summary || "").length - String(a.item.summary || "").length) ||
        (a.index - b.index)
      )[0].item;
    out.push({ ...primary, coverage: reports, coverageCount: reports.length });
  }
  return out;
}
export function trendStoryKey(item) {
  const doi = trendingDoiOf(item);
  return (doi ? doi.trim().toLowerCase() : "") || normalizeTrendingUrl(item && item.url) || normalizeTrendingTitle(item && item.title);
}

/* Every identity key a story carries, for matching it against
   prior editions. Matching on one key only, DOI first, then URL,
   then title, reset daysPresent exactly when a work changed
   identity form: a preprint gaining a DOI, or an arXiv v1 becoming
   v2, read as first seen today. The union of keys fixes that: a
   story matches a prior edition when any key it carries today was
   carried by a story in that edition. The arXiv base identifier
   keys separately from the derived DOI, so a legacy cached item
   whose doi field holds the bare versioned identifier still meets
   today's arxivId form. */
export function trendingHistoryKeys(item) {
  if (!item || typeof item !== "object") return [];
  const keys = [];
  const doi = trendingDoiOf(item);
  if (doi) keys.push("doi:" + doi.trim().toLowerCase());
  const arxiv = trendingArxivIdOf(item);
  if (arxiv) keys.push("arxiv:" + arxiv.toLowerCase());
  const url = normalizeTrendingUrl(item.url);
  if (url) keys.push("url:" + url);
  const title = normalizeTrendingTitle(item.title);
  if (title) keys.push("title:" + title);
  return keys;
}

/* The client counterpart of the server's attachTrendHistory in
   functions/lib/trendingSource.js, the way compareByTrend below
   mirrors its server twin: daysPresent counts the distinct prior
   edition days, this build included, in which the same work
   appears, matched on the union of identity keys above. The
   current edition never counts against itself, and a story with
   no prior match honestly reads day one. */
export function attachTrendHistory(items, priorEditions, currentEditionId) {
  const seenIn = new Map();
  for (const ed of priorEditions || []) {
    if (!ed || !ed.id || ed.id === currentEditionId) continue;
    for (const it of ed.items || []) {
      for (const k of trendingHistoryKeys(it)) {
        if (!seenIn.has(k)) seenIn.set(k, new Set());
        seenIn.get(k).add(ed.id);
      }
    }
  }
  return (items || []).map((item) => {
    const days = new Set();
    for (const k of trendingHistoryKeys(item)) {
      const editions = seenIn.get(k);
      if (editions) for (const id of editions) days.add(id);
    }
    const sorted = [...days].sort();
    return {
      ...item,
      trend: {
        daysPresent: sorted.length + 1,
        firstSeenEdition: sorted.length ? sorted[0] : currentEditionId,
      },
    };
  });
}

/* The persistence label a story earns once it has been in the
   edition more than one day running: "Day 3 in the edition". A story
   on its first day gets no label: while the archive is young every
   item reads 1, so the label would say nothing, and a missing or
   malformed trend field reads as day 1, never as a claim. */
/* A day count is a whole number of edition days. Anything else
   (a fraction, a negative, an exponent sized corrupt value) is
   malformed and reads as no claim, the same as a missing field.
   The cap is generous: the archive keeps fourteen editions, so a
   count past a year of days cannot have come from it. */
function cleanDaysPresent(item) {
  const days = item && item.trend ? item.trend.daysPresent : null;
  return Number.isInteger(days) && days >= 0 && days <= 366 ? days : null;
}
export function trendPersistenceLabel(item) {
  const days = cleanDaysPresent(item);
  return days !== null && days > 1 ? `Day ${days} in the edition` : null;
}

/* The edition's trend ordering, the client counterpart of the
   server's compareByTrend in functions/lib/trendingSource.js: most
   days present first, then most cited (a missing count ranks below
   any reported one, since null means unreported, not zero), then
   newest. While every item reads one day the ordering falls
   through to its tiebreakers, which is the honest behavior on a
   young archive: it ranks by what the edition actually knows. */
export function compareByTrend(a, b) {
  /* Corrupt counts and dates read as missing, never as NaN: a NaN
     comparator result leaves sort order undefined, so one bad item
     could shuffle the whole edition. A reported count is a finite
     nonnegative number; anything else is unreported and ranks below
     a reported zero, same as null. */
  const da = cleanDaysPresent(a) || 0;
  const db = cleanDaysPresent(b) || 0;
  if (db !== da) return db > da ? 1 : -1;
  const cleanCount = (x) => (x && Number.isFinite(x.citedByCount) && x.citedByCount >= 0 ? x.citedByCount : -1);
  const ca = cleanCount(a);
  const cb = cleanCount(b);
  if (cb !== ca) return cb > ca ? 1 : -1;
  const cleanTime = (x) => {
    const t = new Date((x && x.publishedAt) || 0).getTime();
    return Number.isFinite(t) ? t : 0;
  };
  const ta = cleanTime(a);
  const tb = cleanTime(b);
  return tb === ta ? 0 : tb > ta ? 1 : -1;
}

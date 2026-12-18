/* Library sync merge, Dec 17 2026 morning wave, Lane A.
 *
 * Whole array replace all sync used to let a stale tab delete newer
 * account work. The server now carries a revision per store and
 * refuses a push built on an old revision. The client then pulls the
 * fresh account list and merges three ways with this pure helper:
 * the base snapshot both sides started from, the local list, and the
 * fresh server list.
 *
 * Merge rules:
 *   server items survive unless the local side deleted them since base
 *   local additions since base are added
 *   a local edit since base wins over the server copy of the same item
 *   otherwise the server copy wins
 *   an item deleted on the server stays deleted when the local copy is
 *   untouched, and a local edit to it is kept, because an edit is work
 *
 * Identity keys must survive replace all row id churn, so they are
 * built from the content of the record, never from a server row id.
 * Saved papers key by mined DOI, else normalized title plus year plus
 * first author family, else url. Investigations key by first turn id,
 * which no edit changes and which survives the account blob and the
 * vault payload; title and ts are content, since a rename changes one
 * and a follow up bumps the other (afternoon Dec 18 2026, lane B, M1).
 * An investigation whose first turn carries no id, an old record from
 * before turn ids, falls back to title plus timestamp plus first turn
 * question. Diagrams key by their own id, which replace all preserves.
 */

/* The server refuses a stale push with this exact sentence. The
   client transport only carries the error message, so the wording is
   the signal both sides share. tests/morning-sync-dec17.mjs pins the
   server copy to this string word for word. */
export const SYNC_CONFLICT_MESSAGE = "Your library changed on another device. Nothing was overwritten.";

export function isSyncConflictError(err) {
  return !!err && err.message === SYNC_CONFLICT_MESSAGE;
}

function normalizeText(value) {
  return String(value == null ? "" : value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/* The record DOI as the bare identifier, lowercased, or "". Mirrors
   citationDoiOf in src/citationExport.js: the doi field first, with a
   doi.org url mined as the backstop for records saved before the
   field existed. */
function doiOf(item) {
  const s = item || {};
  const clean = (v) => String(v || "")
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .replace(/\/+$/, "")
    .trim()
    .replace(/[.,;:!?)\]]+$/, "")
    .toLowerCase();
  const fromField = clean(s.doi || s.DOI || "");
  if (/^10\.\d{4,9}\//.test(fromField)) return fromField;
  const m = String(s.url || "").match(/doi\.org\/(.+)$/i);
  if (m && m[1]) {
    const fromUrl = clean(m[1]);
    if (/^10\.\d{4,9}\//.test(fromUrl)) return fromUrl;
  }
  return "";
}

function yearOf(item) {
  const raw = item && (item.year != null ? item.year : item.publishedYear != null ? item.publishedYear : item.date);
  const m = String(raw == null ? "" : raw).match(/\d{4}/);
  return m ? m[0] : "";
}

/* First author family name, normalized. The exact reading matters
   less than reading every copy of the same record the same way, so
   the rules stay small: full names win over the display string, a
   comma form keeps what stands before the comma, trailing initials
   drop, and the last remaining word is the family name. */
function firstAuthorFamily(item) {
  const s = item || {};
  let name = "";
  const full = s.authorsFull;
  if (Array.isArray(full) && full.length) {
    const first = full[0];
    name = typeof first === "string" ? first : (first && (first.name || first.family)) || "";
  } else if (typeof full === "string" && full.trim()) {
    name = full.split(",")[0];
  } else if (Array.isArray(s.authors) && s.authors.length) {
    const first = s.authors[0];
    name = typeof first === "string" ? first : (first && (first.name || first.family)) || "";
  } else if (typeof s.authors === "string" && s.authors.trim()) {
    name = s.authors.split(",")[0];
  }
  name = String(name || "").replace(/\bet al\.?\b/gi, " ").trim();
  if (!name) return "";
  if (name.includes(",")) return normalizeText(name.split(",")[0]);
  const tokens = normalizeText(name).split(" ").filter(Boolean);
  while (tokens.length > 1 && tokens[tokens.length - 1].length === 1) tokens.pop();
  return tokens.length ? tokens[tokens.length - 1] : "";
}

export function libraryItemKey(store, item) {
  const s = item || {};
  if (store === "flowcharts") {
    if (s.id) return `chart:${s.id}`;
    return `chart:${normalizeText(s.title)}|${s.updatedAt || ""}`;
  }
  if (store === "history") {
    const firstTurn = Array.isArray(s.turns) && s.turns.length ? s.turns[0] : null;
    if (firstTurn && firstTurn.id != null && firstTurn.id !== "") {
      return `inv:turn:${firstTurn.id}`;
    }
    const question = firstTurn ? firstTurn.q || firstTurn.question || "" : "";
    const ts = s.ts != null ? s.ts : s.createdAt != null ? s.createdAt : "";
    return `inv:${normalizeText(s.title)}|${ts}|${normalizeText(question)}`;
  }
  const doi = doiOf(s);
  if (doi) return `doi:${doi}`;
  const title = normalizeText(s.title);
  if (title) return `title:${title}|${yearOf(s)}|${firstAuthorFamily(s)}`;
  const url = String(s.url || "").trim().toLowerCase().replace(/\/+$/, "");
  if (url) return `url:${url}`;
  /* A record with no DOI, title, or url has nothing stable to key on.
     Its own id at least keeps two blank records from collapsing into
     one during a merge. */
  return `id:${s.id || s.savedId || ""}`;
}

/* Content fingerprint for edit detection. Key order never fakes a
   change, and server row identity never counts as an edit: savedId
   churns on every replace all, and so does a history row id. */
function fingerprint(store, item) {
  const drop = store === "saved" ? new Set(["savedId"]) : store === "history" ? new Set(["id"]) : new Set();
  const norm = (v) => {
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === "object") {
      const out = {};
      for (const k of Object.keys(v).sort()) {
        if (drop.has(k)) continue;
        if (v[k] === undefined) continue;
        out[k] = norm(v[k]);
      }
      return out;
    }
    return v;
  };
  return JSON.stringify(norm(item || {}));
}

/* Index a list by identity key. Duplicate keys inside one list keep
   their order through an occurrence suffix, so deleting one of two
   copies reads as deleting the second copy, not both. */
function indexList(store, list) {
  const items = Array.isArray(list) ? list.filter((it) => it && typeof it === "object") : [];
  const seen = new Map();
  const byKey = new Map();
  const order = [];
  for (const item of items) {
    const raw = libraryItemKey(store, item);
    const n = seen.get(raw) || 0;
    seen.set(raw, n + 1);
    const key = n === 0 ? raw : `${raw}#${n}`;
    byKey.set(key, item);
    order.push(key);
  }
  return { byKey, order };
}

export function mergeLibraryLists(store, base, local, server) {
  const baseIdx = indexList(store, base);
  const localIdx = indexList(store, local);
  const serverIdx = indexList(store, server);
  const merged = [];
  const placed = new Set();

  /* Server order leads, with local edits substituted in place. An
     item the local side deleted since base stays deleted. */
  for (const key of serverIdx.order) {
    const serverItem = serverIdx.byKey.get(key);
    const inBase = baseIdx.byKey.has(key);
    const localItem = localIdx.byKey.get(key);
    if (inBase && !localItem) continue;
    if (inBase && localItem && fingerprint(store, localItem) !== fingerprint(store, baseIdx.byKey.get(key))) {
      merged.push(localItem);
    } else {
      merged.push(serverItem);
    }
    placed.add(key);
  }

  /* Local additions since base, plus local edits to items the server
     side deleted. Saved papers append in saved order, oldest first,
     so additions land at the newest end. Investigations and diagrams
     read most recent first, so their additions lead. */
  const additions = [];
  for (const key of localIdx.order) {
    if (placed.has(key)) continue;
    const localItem = localIdx.byKey.get(key);
    const inBase = baseIdx.byKey.has(key);
    if (!inBase) {
      additions.push(localItem);
    } else if (fingerprint(store, localItem) !== fingerprint(store, baseIdx.byKey.get(key))) {
      additions.push(localItem);
    }
  }
  const out = store === "saved" ? [...merged, ...additions] : [...additions, ...merged];
  if (store === "flowcharts") {
    out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }
  return out;
}

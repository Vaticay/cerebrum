/**
 * Route classification for the SPA shell (src/main.jsx Root).
 *
 * Pure module with no JSX so the dispatch logic is unit-testable under
 * node: given a raw pathname, decide whether it is the application, one of
 * the prerendered info pages, a public profile, or a dead end that must
 * render the 404 view. The app never reads the pathname for routing, so
 * anything that is neither the root nor a known info slug has no static
 * file and no function behind it — rendering the search UI there would
 * be wrong, and serving the 404 view is the safe half of the story (see
 * tests/seo-404.mjs).
 *
 * Normalization mirrors the shell: a trailing `.html` (e.g. someone typing
 * /about.html) and trailing slashes are folded away before classification.
 *
 * The marketing slugs (/features, /pricing, /document-mode, /diagram-studio,
 * /investigations) live here too: their content is defined in
 * src/marketingContent.js and prerendered by scripts/prerender.mjs, and the
 * SPA's InfoPage renders them from the same object (frontend wires the
 * lookup; see docs/video-cdn-frontend-map.md's sibling note in the report).
 *
 * Profile links (/people/<handle> and /profile/<handle>) carry the
 * handle exactly as it is stored: letters, digits, dots, underscores.
 * Anything outside that alphabet is not a handle and stays a 404, so a
 * made up path cannot be dressed up as a profile.
 */
export const INFO_SLUGS = [
  "about", "privacy", "terms", "disclosures", "contact",
  "features", "pricing", "document-mode", "diagram-studio", "investigations",
];

const HANDLE_PATTERN = /^[A-Za-z0-9._]{2,40}$/;

export function profileHandleFromPath(rawPath) {
  const path = (rawPath || "").replace(/\.html$/, "").replace(/\/+$/, "");
  const parts = path.replace(/^\//, "").split("/");
  if (parts.length !== 2) return null;
  if (parts[0] !== "people" && parts[0] !== "profile") return null;
  const handle = parts[1].replace(/^@+/, "");
  if (!HANDLE_PATTERN.test(handle)) return null;
  return handle;
}

export function profilePathForHandle(handle) {
  const clean = String(handle || "").trim().replace(/^@+/, "");
  return clean ? "/people/" + encodeURIComponent(clean) : null;
}

/* App subroutes (Broken Line wave one, 2026-11-29): the app boots
 * into a named view per path. The Desk is the home; asking lives at
 * /ask; the step checker working view lives at /derive. The set is
 * deliberately small: every other app surface stays a view reached
 * from the shell, and unknown paths still 404 below.
 * Exported so scripts/check.mjs can derive the explicit _redirects
 * rewrites these slugs need: a new slug here without a rewrite rule
 * fails the build instead of 404ing in production (2026-12-14). */
export const APP_VIEWS = {
  "": "desk",
  index: "desk",
  ask: "search",
  desk: "desk",
  derive: "derive",
};

/* Views without a path of their own carry their address in the
   hash (Dec 15 2026): the Library at #view=library, Science news
   at #view=news, and so on, using the plain names the sidebar
   shows. A path per view would need a server rewrite rule per
   slug in public/_redirects, and a slug without its rule 404s in
   production, so the hash is the honest address these views can
   keep on their own: reload and a copied link land back on the
   same screen. The three routed views above keep their paths and
   never take a hash view. Story links ride beside the news view
   as #view=news&story=KEY, and a bare #story=KEY from an older
   link still means the news view. */
export const HASH_VIEWS = {
  documents: "document",
  diagrams: "studio",
  answers: "investigations",
  library: "library",
  references: "refcheck",
  news: "trending",
  nova: "learn",
  people: "people",
  inbox: "inbox",
  plan: "usage",
  profile: "profile",
  settings: "settings",
};

export function hashSlugForView(view) {
  for (const slug of Object.keys(HASH_VIEWS)) {
    if (HASH_VIEWS[slug] === view) return slug;
  }
  return null;
}

export function viewFromHash(hash) {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw) return null;
  let params;
  try { params = new URLSearchParams(raw); } catch { return null; }
  const slug = params.get("view");
  if (slug && Object.prototype.hasOwnProperty.call(HASH_VIEWS, slug)) return HASH_VIEWS[slug];
  if (params.get("story")) return "trending";
  return null;
}

export function storyKeyFromHash(hash) {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw) return null;
  try {
    const key = new URLSearchParams(raw).get("story");
    return key ? key : null;
  } catch { return null; }
}

export function classifyRoute(rawPath) {
  const path = (rawPath || "").replace(/\.html$/, "").replace(/\/+$/, "");
  const slug = path.replace(/^\//, "");
  if (INFO_SLUGS.includes(slug)) return { kind: "info", slug };
  const handle = profileHandleFromPath(rawPath);
  if (handle) return { kind: "profile", handle };
  if (Object.prototype.hasOwnProperty.call(APP_VIEWS, slug)) return { kind: "app", view: APP_VIEWS[slug] };
  return { kind: "notfound" };
}

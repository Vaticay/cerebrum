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
 * Normalization mirrors the shell: each segment is percent decoded once,
 * so an encoded link to a real page still lands on that page, and
 * trailing slashes fold away. A trailing `.html` folds only for a single
 * info slug and for the index document. The app slugs have no `.html`
 * document behind them and live serves those paths as a 404, so they
 * classify as notfound here too. Malformed escapes, decoded slashes or
 * backslashes, control characters, and dot segments never classify as a
 * real route: decoding must not invent path structure the raw path did
 * not have.
 *
 * The marketing slugs (/features, /pricing, /document-mode, /diagram-studio,
 * /investigations) live here too: their content is defined in
 * src/marketingContent.js and prerendered by scripts/prerender.mjs, and the
 * SPA's InfoPage renders them from the same object (frontend wires the
 * lookup; see docs/video-cdn-frontend-map.md's sibling note in the report).
 *
 * Profile links (/people/<handle> and /profile/<handle>) carry the
 * handle exactly as it is stored: 2 to 40 characters of letters, digits,
 * dots, and underscores, starting and ending with a letter or digit,
 * with no consecutive dots and no `.html` suffix. Anything outside that
 * shape is not a handle and stays a 404, so a made up path cannot be
 * dressed up as a profile or ride the profile rewrite into the home
 * shell. The rewrite still answers those paths with a 200 status; only
 * a server side check can change the status itself.
 */
export const INFO_SLUGS = [
  "about", "privacy", "terms", "disclosures", "contact",
  "features", "pricing", "document-mode", "diagram-studio", "investigations",
];

const HANDLE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._]{0,38}[A-Za-z0-9]$/;

function isValidHandle(handle) {
  return HANDLE_PATTERN.test(handle) && !handle.includes("..") && !/\.html$/i.test(handle);
}

/* Split a raw pathname into decoded segments, or return null when the
   path cannot be trusted as structure. Each raw segment is decoded
   exactly once. A segment that decodes to a slash, a backslash, a
   control character, or a dot segment is rejected whole instead of
   being allowed to redraw the path, and a malformed escape rejects
   the path rather than throwing into the shell. */
function decodedSegments(rawPath) {
  if (rawPath == null) return [];
  if (typeof rawPath !== "string") return null;
  const hadTrailingSlash = rawPath.length > 1 && rawPath.endsWith("/");
  const path = rawPath.replace(/\/+$/, "");
  if (path === "") return [];
  const segments = [];
  for (const raw of path.replace(/^\//, "").split("/")) {
    if (raw === "") return null;
    let segment;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      return null;
    }
    if (segment === "." || segment === "..") return null;
    if (/[/\\\u0000-\u001f\u007f]/.test(segment)) return null;
    segments.push(segment);
  }
  /* A `.html` document name followed by a slash is not the document.
     Trailing slashes fold for real routes only, as they did before. */
  if (hadTrailingSlash && /\.html$/i.test(segments[segments.length - 1])) return null;
  return segments;
}

export function profileHandleFromPath(rawPath) {
  const parts = decodedSegments(rawPath);
  if (!parts || parts.length !== 2) return null;
  if (parts[0] !== "people" && parts[0] !== "profile") return null;
  const handle = parts[1].replace(/^@+/, "");
  if (!isValidHandle(handle)) return null;
  return handle;
}

export function profilePathForHandle(handle) {
  const clean = String(handle || "").trim().replace(/^@+/, "");
  return isValidHandle(clean) ? "/people/" + encodeURIComponent(clean) : null;
}

/* App subroutes (Broken Line wave one, 2026-11-29): the app boots
 * into a named view per path. The Desk is the home; asking lives at
 * /ask; the step checker working view lives at /derive.
 * Dec 30 2026, lane C: every other surface answers at its plain
 * name too. /nova, /library and /settings direct loads answered
 * 404 while /desk, /ask and /derive answered 200, so a typed or
 * guessed link to a real surface was a dead end. The slugs are the
 * same plain names the hash address uses (HASH_VIEWS below), and
 * the hash form keeps booting the same view, so older copied links
 * keep working. Unknown paths still 404 below. The single segment
 * people and profile slugs are the signed in surfaces; a second
 * segment is still a profile handle, classified below.
 * Exported so scripts/check.mjs can derive the explicit _redirects
 * rewrites these slugs need: a new slug here without a rewrite rule
 * fails the build instead of 404ing in production (2026-12-14). */
export const APP_VIEWS = {
  "": "desk",
  index: "desk",
  ask: "search",
  desk: "desk",
  derive: "derive",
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

/* The hash address (Dec 15 2026): the Library at #view=library,
   Science news at #view=news, and so on, using the plain names
   the sidebar shows. The in app address writer still writes this
   form, and a copied hash link boots the same view it always did.
   Since Dec 30 2026 each slug also answers as a plain path above,
   with its rewrite rule in public/_redirects, so a direct load
   lands on the surface instead of the 404 view. Story links ride
   beside the news view as #view=news&story=KEY, and a bare
   #story=KEY from an older link still means the news view. */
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
  const segments = decodedSegments(rawPath);
  if (!segments) return { kind: "notfound" };
  if (segments.length === 0) return { kind: "app", view: APP_VIEWS[""] };
  if (segments.length === 1) {
    const slug = segments[0];
    if (slug.endsWith(".html")) {
      const base = slug.slice(0, -".html".length);
      /* The index document folds case like the other app slugs
         (afternoon Dec 19, L4). Info slugs and the app slugs with
         no document behind them keep their exact shape here, so a
         capitalized info path and an ask or desk document path
         stay notfound. */
      if (base.toLowerCase() === "index") return { kind: "app", view: APP_VIEWS.index };
      if (INFO_SLUGS.includes(base)) return { kind: "info", slug: base };
      return { kind: "notfound" };
    }
    if (INFO_SLUGS.includes(slug)) return { kind: "info", slug };
    /* App slugs fold case: a capitalized desk or ask path is the
       same door a phone keyboard or a copied link meant. The fold
       runs after decoding, so malformed escapes and dot segments
       were already rejected above and stay rejected. */
    const folded = slug.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(APP_VIEWS, folded)) return { kind: "app", view: APP_VIEWS[folded] };
    return { kind: "notfound" };
  }
  const handle = profileHandleFromPath(rawPath);
  if (handle) return { kind: "profile", handle };
  return { kind: "notfound" };
}

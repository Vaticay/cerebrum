/**
 * Build-consistency checks.
 *
 * These exist because the repository has repeatedly shipped two different
 * answers to the same factual question: the scholarly-database count was 14 in
 * index.html and 16 in the README; the sitemap listed five URLs that all
 * canonicalised to "/"; `_headers` sat at the repo root where the build never
 * copied it, so every security header was written and never served.
 *
 * Each of those is a class of bug that no test would catch and no reviewer
 * would notice, because the two halves live in different files. So they are
 * checked mechanically, and the build fails rather than quietly disagreeing
 * with itself.
 *
 * Run via `npm run check` and as part of `npm run build`.
 */

import { readFile, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

const failures = [];
const notes = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

// ── 1. Security headers are actually in the build output ──────────────────
if (!(await exists(dist))) {
  console.error("dist/ does not exist yet. Run `npm run build` first (vite build creates it), then `npm run check`.");
  process.exit(1);
}
check(await exists(join(dist, "_headers")),
  "_headers is missing from dist/. It must live in public/, not the repo root — Vite only copies public/. Every security header is unserved without it.");

if (await exists(join(dist, "_headers"))) {
  const raw = await readFile(join(dist, "_headers"), "utf8");
  // Strip comment lines before matching. The file explains WHY it does not
  // use 'unsafe-eval', and a naive search finds that sentence and reports the
  // documentation as the vulnerability.
  const headers = raw.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  check(/Content-Security-Policy:/.test(headers), "dist/_headers has no Content-Security-Policy.");
  check(/Strict-Transport-Security:/.test(headers), "dist/_headers has no Strict-Transport-Security.");
  check(!/'unsafe-eval'/.test(headers), "CSP contains 'unsafe-eval'.");
  check(!/script-src[^;]*'unsafe-inline'/.test(headers), "CSP allows inline scripts.");
  check(/worker-src/.test(headers), "CSP has no worker-src; the pdf.js worker will be blocked by default-src.");
}

// ── 2. Every legal route is a real document ───────────────────────────────
const { PAGES, LEGAL_VERSION } = await import(join(root, "src/legalContent.js"));
/* Marketing pages share the prerender pipeline; check them identically. */
const { MARKETING_PAGES } = await import(join(root, "src/marketingContent.js"));
const slugs = [...Object.keys(PAGES), ...Object.keys(MARKETING_PAGES)];

for (const slug of slugs) {
  const file = join(dist, `${slug}.html`);
  if (!(await exists(file))) {
    failures.push(`dist/${slug}.html is missing — /${slug} would fall through to the SPA shell.`);
    continue;
  }
  const html = await readFile(file, "utf8");
  check(html.includes(`href="https://askcerebrum.org/${slug}"`),
    `dist/${slug}.html has the wrong canonical URL.`);
  check(html.includes("cb-prerender"),
    `dist/${slug}.html contains no prerendered content.`);
  check(!/<title>Cerebrum — Free Scientific Literature Search<\/title>/.test(html),
    `dist/${slug}.html still carries the homepage title.`);
}

// ── 3. The sitemap and the content agree ──────────────────────────────────
const sitemap = await readFile(join(root, "public/sitemap.xml"), "utf8");
const sitemapPaths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((m) => new URL(m[1]).pathname.replace(/^\/|\/$/g, ""))
  .filter(Boolean);

for (const slug of slugs) {
  check(sitemapPaths.includes(slug), `/${slug} exists but is not in sitemap.xml.`);
}
for (const p of sitemapPaths) {
  check(slugs.includes(p), `sitemap.xml lists /${p}, which has no content and will 404 or fall through.`);
}
// The versioned legal documents (privacy/terms/disclosures) carry their
// version date in the page itself; the sitemap's lastmod must say the same
// date, or crawlers are told the policy is older than it is. (/, /about and
// /contact are deliberately excluded — their lastmods track content edits,
// which have no single version constant to check against.)
const sitemapLastmod = {};
for (const m of sitemap.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)) {
  sitemapLastmod[new URL(m[1]).pathname.replace(/^\/|\/$/g, "")] = m[2];
}
for (const slug of ["privacy", "terms", "disclosures"]) {
  check(sitemapLastmod[slug] === LEGAL_VERSION,
    `sitemap.xml lastmod for /${slug} is ${sitemapLastmod[slug] || "(missing)"} but the legal content is version ${LEGAL_VERSION}.`);
}

// ── 4. One answer to the database count ───────────────────────────────────
const { SOURCE_COUNT } = await import(join(root, "functions/lib/product.js"));
const indexHtml = await readFile(join(root, "index.html"), "utf8");
const readme = await readFile(join(root, "README.md"), "utf8");

const claimed = new Set();
for (const text of [indexHtml, readme]) {
  for (const m of text.matchAll(/(\d+)\s+open scholarly databases/g)) claimed.add(Number(m[1]));
  for (const m of text.matchAll(/(\d+)\s+(?:public )?research databases/g)) claimed.add(Number(m[1]));
}
for (const n of claimed) {
  check(n === SOURCE_COUNT,
    `Copy claims ${n} scholarly databases but SCHOLARLY_SOURCES defines ${SOURCE_COUNT}. Derive the number, do not type it.`);
}
if (claimed.size === 0) notes.push("No database-count claim found in copy (nothing to verify).");

// ── 5. No third-party assets we said we self-host ─────────────────────────
if (await exists(join(dist, "index.html"))) {
  const shell = await readFile(join(dist, "index.html"), "utf8");
  const body = shell.replace(/<!--[\s\S]*?-->/g, ""); // ignore comments
  check(!/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(body),
    "dist/index.html still references Google Fonts. Fonts are meant to be self-hosted in /fonts.");
  check(!/cdn\.jsdelivr\.net/.test(body),
    "dist/index.html still references jsDelivr.");
  check(!/\son[a-z]+\s*=\s*["']/.test(body),
    "dist/index.html contains an inline event handler, which the CSP forbids.");
}

// ── 6. Every component used in JSX actually exists ───────────────────────
/* This exists because of a real incident. Deleting two superseded WebGL
 * renderers took an unrelated component out with them, the production build
 * succeeded, and the failure only appeared at runtime as "Intro is not
 * defined" on a blank page. Vite does not resolve JSX identifiers, so a
 * missing component is invisible to the build.
 *
 * The parse is deliberately crude — regex over the source, not an AST — but
 * it catches the case that matters: a capitalised tag with no function,
 * const, class or import behind it anywhere in the file. */
for (const file of ["src/CerebrumApp.jsx", "src/main.jsx"]) {
  if (!(await exists(join(root, file)))) continue;
  const src = await readFile(join(root, file), "utf8");
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");

  const defined = new Set([
    // React's own, plus anything the runtime provides.
    "React", "Fragment", "StrictMode", "Suspense",
  ]);
  for (const m of code.matchAll(/(?:function|class)\s+([A-Z]\w*)/g)) defined.add(m[1]);
  for (const m of code.matchAll(/(?:const|let|var)\s+([A-Z]\w*)\s*=/g)) defined.add(m[1]);
  for (const m of code.matchAll(/import\s+\{([^}]+)\}/g)) {
    for (const part of m[1].split(",")) {
      const name = part.split(/\s+as\s+/).pop().trim();
      if (name) defined.add(name);
    }
  }
  for (const m of code.matchAll(/import\s+([A-Za-z_$][\w$]*)\s+from/g)) defined.add(m[1]);

  const used = new Set();
  for (const m of code.matchAll(/<([A-Z][\w.]*)/g)) used.add(m[1].split(".")[0]);

  const missing = [...used].filter((n) => !defined.has(n));
  for (const n of missing) {
    failures.push(`${file}: <${n}> is used in JSX but never defined or imported. The build will succeed and the page will fail at runtime.`);
  }
}

// ── 7. Real 404s: explicit rewrites, no catch-all, no slug rules ────────
/* 2026-12-14, soft 404 fix. This guard used to require the /* catch-all
 * that answered every made up address with the home shell and a 200.
 * It is inverted now. Cloudflare Pages serves dist/404.html with a real
 * 404 status for any path with no file and no rule, so the client
 * routes that have no file need explicit 200 rewrites to / and nothing
 * else may be rewritten. The required app rewrites are derived from
 * APP_VIEWS in src/routeClassify.js, the classifier's own slug list, so
 * a new client route without a rewrite rule fails the build here
 * instead of 404ing in production. The empty slug is the root document
 * itself and "index" is that same document under its file name, so
 * neither takes a rule.
 *
 * The slug ban stands and now covers all ten info slugs. 2026-09-18,
 * verified live: adding explicit `/about /about.html 200` rules
 * 308-loops every info page in production. The 200-rewrite turns
 * /about into /about.html, then Pages' pretty-URL canonicalization
 * 308s /about.html back to /about, which rewrites again, forever. The
 * prerendered documents need NO _redirects rule: their files are
 * served as they are, and section 2 above fails the build if any
 * dist/<slug>.html is missing.
 *
 * Rewrite rules are always followed even when a file matches, so a
 * dist/desk.html type file would be shadowed by its rewrite and never
 * served. That absence is asserted too. */
{
  const { APP_VIEWS, INFO_SLUGS } = await import(join(root, "src/routeClassify.js"));
  const appSlugs = Object.keys(APP_VIEWS).filter((s) => s && s !== "index");
  const requiredSources = [
    ...appSlugs.flatMap((s) => [`/${s}`, `/${s}/`]),
    "/people/:handle", "/people/:handle/",
    "/profile/:handle", "/profile/:handle/",
  ];

  const redirects = await readFile(join(root, "public/_redirects"), "utf8");
  const rules = redirects.split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split(/\s+/));

  check(!rules.some(([source]) => source === "/*" || source.startsWith("/*")),
    "public/_redirects has a /* catch-all rule. Unknown paths must fall through to dist/404.html and its real 404 status.");
  for (const source of requiredSources) {
    check(rules.some(([s, dest, status]) => s === source && dest === "/" && status === "200"),
      `public/_redirects has no explicit "${source} / 200" rewrite. With no catch-all, that client route would 404 in production.`);
  }
  for (const slug of INFO_SLUGS) {
    const hit = rules.find(([source]) => source === `/${slug}` || source.startsWith(`/${slug}/`) || source.startsWith(`/${slug}.`));
    check(!hit,
      `public/_redirects has a rule for /${slug} — slug-specific rules 308-loop against Pages' pretty URLs (2026-09-18). Prerendered pages are served from their files; see section 2.`);
  }
  for (const slug of appSlugs) {
    check(!(await exists(join(dist, `${slug}.html`))),
      `dist/${slug}.html exists but the /${slug} rewrite would shadow it. App routes are rewrites to the shell, not documents.`);
  }

  if (!(await exists(join(dist, "404.html")))) {
    failures.push("dist/404.html is missing — unknown paths would fall back to the home shell with a 200. scripts/prerender.mjs writes it.");
  } else {
    const notFound = await readFile(join(dist, "404.html"), "utf8");
    check(notFound.includes("<title>Page not found · Cerebrum</title>"),
      "dist/404.html does not carry the NotFound title from src/main.jsx.");
    check(!/<link rel="canonical"[^>]*href="https:\/\/askcerebrum\.org\/"/.test(notFound),
      "dist/404.html carries a canonical tag pointing at /. A dead address must not declare itself the home page.");
    check(/<meta name="robots" content="noindex/.test(notFound),
      "dist/404.html has no noindex robots meta.");
    check(!notFound.includes("cb-boot"),
      "dist/404.html carries the boot watchdog marker. Its static copy stands on its own, like the slug documents.");
  }
}

// ── 8. Film guard: only frame-checked clips may ever ship ────────────────
/* 2026-10-12. The burning book incident: Mixkit 52298 was labelled "storm
 * clouds" in a comment while the file it serves is a book on fire, and it
 * survived a dozen removal orders because every cleanup audited one list
 * and the clip lived in another. So the rule is now mechanical, and this
 * section is the compensation: no video reference ships unless it is on
 * the frame-checked allowlist below. To add a clip, pull a frame, look
 * at it, and add it here in the same commit. A comment is not
 * verification. Comments are stripped before scanning, because the
 * warning text above legitimately names the banned ids. */
{
  const { readdir } = await import("node:fs/promises");
  const BANNED_MIXKIT = ["52298", "5774"];
  const ALLOWED_MIXKIT = new Set(["30563", "20231", "15711", "10011", "3147", "35007"]);
  const ALLOWED_FILES = new Set([
    ...Array.from({ length: 7 }, (_, i) => `ambient-0${i + 1}.mp4`),
    ...Array.from({ length: 7 }, (_, i) => `posters/ambient-0${i + 1}.jpg`),
  ]);
  const srcFiles = [];
  const walk = async (dir) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else if (/\.(jsx?|mjs)$/.test(e.name)) srcFiles.push(p);
    }
  };
  await walk(join(root, "src"));
  srcFiles.push(join(root, "index.html"));
  for (const file of srcFiles) {
    const raw = await readFile(file, "utf8");
    const code = raw
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:])\/\/[^\n]*/g, "$1");
    const rel = file.replace(root + "/", "");
    for (const m of code.matchAll(/assets\.mixkit\.co\/videos\/(\d+)\//g)) {
      check(!BANNED_MIXKIT.includes(m[1]),
        `${rel}: Mixkit ${m[1]} is BANNED (burning book / bright literal footage, 2026-10-12). It may never ship again.`);
      check(ALLOWED_MIXKIT.has(m[1]),
        `${rel}: Mixkit ${m[1]} is not on the frame-checked allowlist in scripts/check.mjs section 8. Pull a frame and look at it before adding it.`);
    }
    for (const m of code.matchAll(/\/assets\/cinematic\/([A-Za-z0-9._/-]+)/g)) {
      const name = m[1];
      if (name === "posters/") continue; // dynamic poster path built by posterFor()
      check(ALLOWED_FILES.has(name),
        `${rel}: /assets/cinematic/${name} is not on the frame-checked allowlist in scripts/check.mjs section 8. Pull a frame and look at it before adding it.`);
    }
  }
}

// ── Report ────────────────────────────────────────────────────────────────
for (const n of notes) console.log(`note: ${n}`);
if (failures.length) {
  console.error(`\ncheck: ${failures.length} problem${failures.length === 1 ? "" : "s"}\n`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(`check: passed (${slugs.length} routes, ${SOURCE_COUNT} sources, headers present)`);

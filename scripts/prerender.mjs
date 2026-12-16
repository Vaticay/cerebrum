/**
 * Build-time prerender for the informational and legal routes.
 *
 * THE PROBLEM THIS SOLVES
 * /privacy, /terms, /about, /contact and /disclosures were listed in
 * sitemap.xml and served by a single catch-all SPA rewrite. Fetching any of
 * them returned the homepage shell: the homepage's <title>, the homepage's
 * description, and a canonical tag pointing at "/". So the sitemap asked
 * search engines to index five URLs that each declared themselves to be a
 * copy of the root, and the actual policy text existed only after React had
 * run. security.txt pointed its Policy: field at /terms, which a researcher
 * fetching with curl would find empty.
 *
 * Each route now gets a real HTML document with its own title, description
 * and canonical URL, containing the full text. The document also boots the
 * SPA, so a visitor with JavaScript gets the normal application and a visitor
 * without one still gets the policy. Same source object either way, so the
 * two cannot disagree.
 *
 * Run automatically after `vite build` — see package.json.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const dist = join(root, "dist");

const { PAGES } = await import(join(root, "src/legalContent.js"));
/* Marketing pages (/features, /pricing, /document-mode, /diagram-studio,
   /investigations) share the same data shape as PAGES, so the same render
   pipeline produces their documents. */
const { MARKETING_PAGES, DEMO_QUESTIONS, demoForPage } = await import(join(root, "src/marketingContent.js"));
const ALL_PAGES = { ...PAGES, ...MARKETING_PAGES };
const { demoteNoscriptH1 } = await import("./prerender-lib.mjs");

const ORIGIN = "https://askcerebrum.org";

/** Minimal HTML escaping for text placed into an element or attribute. */
function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Render one content block to semantic HTML. */
function renderBlock(b) {
  const out = [];
  if (b.h) out.push(`<h2>${esc(b.h)}</h2>`);
  if (b.p) out.push(`<p>${esc(b.p)}</p>`);
  if (b.email) out.push(`<p><a href="mailto:${esc(b.email)}">${esc(b.email)}</a></p>`);
  if (Array.isArray(b.list) && b.list.length) {
    out.push("<ul>" + b.list.map((li) => `<li>${esc(li)}</li>`).join("") + "</ul>");
  }
  return out.join("\n");
}

/**
 * A self-contained document. The styling is deliberately plain and inline:
 * this file is what a crawler and a JS-less reader see, it must be legible on
 * its own, and it must not depend on the application's stylesheet loading.
 */
function renderPage(slug, data, shell) {
  const title = `${data.title} · Cerebrum`;
  const description = String(data.lede || "").slice(0, 300);
  const canonical = `${ORIGIN}/${slug}`;
  const body = (data.blocks || []).map(renderBlock).join("\n");

  /* FAQ section. data.faq is the same array the in-app InfoPage renders,
   * so the static document and the app cannot drift. Questions become h3s
   * under one h2, and the whole set is also emitted as FAQPage structured
   * data, the format search engines and AI answer products lift most. */
  const faqHtml = Array.isArray(data.faq) && data.faq.length
    ? `<hr style="border:0;border-top:1px solid rgba(243,243,241,0.14);margin:2.5rem 0 1.5rem" />\n` +
      `<div id="frequently-asked-questions">\n<h2>Frequently asked questions</h2>\n` +
      data.faq.map((item) =>
        `<h3 style="font-size:1.05rem;margin:1.4rem 0 .4rem">${esc(item.q)}</h3>\n<p>${esc(item.a)}</p>`
      ).join("\n") + `\n</div>`
    : "";
  const faqJsonLd = Array.isArray(data.faq) && data.faq.length
    ? `\n    <script type="application/ld+json">\n    ${JSON.stringify({
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": data.faq.map((item) => ({
          "@type": "Question",
          "name": item.q,
          "acceptedAnswer": { "@type": "Answer", "text": item.a },
        })),
      })}\n    </script>`
    : "";

  /* SoftwareApplication structured data. Marketing pages carry
   * softwareApp: true (see src/marketingContent.js); the pricing page also
   * carries its real offers so search engines see the actual $20/mo and
   * $144/yr plans instead of a generic "free app". */
  const softwareJsonLd = data.softwareApp
    ? `\n    <script type="application/ld+json">\n    ${JSON.stringify({
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        "name": "Cerebrum",
        "applicationCategory": data.applicationCategory || "EducationalApplication",
        "operatingSystem": data.operatingSystem || "Web",
        "url": `${ORIGIN}/`,
        "description": String(data.lede || "").slice(0, 300),
        "offers": Array.isArray(data.offers) && data.offers.length
          ? data.offers.map((o) => ({ "@type": "Offer", ...o }))
          : { "@type": "Offer", "price": "0", "priceCurrency": "USD" },
      })}\n    </script>`
    : "";

  /* One-question live demo, static edition. /about and /features get
   * their own cached sample answers (demoForPage, 2026-10-26: the two
   * pages no longer repeat the same answers verbatim), as plain
   * HTML with real citation links, so crawlers and readers without
   * JavaScript see the product proof too. */
  const demoHtml = (slug === "about" || slug === "features") && Array.isArray(DEMO_QUESTIONS) && DEMO_QUESTIONS.length
    ? `<hr style="border:0;border-top:1px solid rgba(243,243,241,0.14);margin:2.5rem 0 1.5rem" />\n` +
      `<div>\n<h2>See what an answer looks like</h2>\n` +
      demoForPage(slug).map((d) =>
        `<h3 style="font-size:1.05rem;margin:1.4rem 0 .4rem">${esc(d.q)}</h3>\n` +
        d.paragraphs.map((para) =>
          `<p>${esc(para.text)}${(para.cites || []).map((n) => ` [${n}]`).join("")}</p>`
        ).join("\n") + `\n` +
        `<ol style="font-size:.9rem;color:rgba(243,243,241,0.72)">` +
        d.sources.map((s) =>
          `<li><a href="${esc(s.url)}" style="color:rgba(243,243,241,0.72)">${esc(s.title)}</a> ${esc(s.venue)}, ${esc(s.year)}</li>`
        ).join("") + `</ol>`
      ).join("\n") + `\n<p style="font-size:.9rem;color:rgba(243,243,241,0.55)">A cached sample, not a live search. Every citation above is a real paper you can open.</p>\n</div>`
    : "";

  const head = `
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="canonical" href="${esc(canonical)}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="Cerebrum" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${esc(canonical)}" />
    <meta property="og:image" content="${ORIGIN}/og-image.png?v=20261015b" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="Cerebrum · scientific literature search, with Nova the axolotl mascot" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${ORIGIN}/og-image.png?v=20261015b" />
    <meta name="robots" content="index, follow" />
    <style>html,body{background:#060606}</style>${faqJsonLd}${softwareJsonLd}`;

  /* The prerendered content sits inside the SPA's mount point. React replaces
   * it on hydration, so a normal visitor sees the application and never this
   * markup; a crawler or a reader without JavaScript sees the document. */
  const noscriptDoc = `
    <main class="cb-prerender" style="max-width:44rem;margin:0 auto;padding:3rem 1.25rem;font:16px/1.7 Georgia,'Times New Roman',serif;color:#f3f3f1;background:radial-gradient(ellipse 80% 58% at 50% 40%, rgba(198,204,212,0.13), rgba(198,204,212,0) 66%),radial-gradient(ellipse 120% 90% at 50% 112%, rgba(64,68,74,0.16), rgba(64,68,74,0) 62%),#060606">
      <nav style="margin-bottom:2.5rem;font:600 14px/1.5 system-ui,sans-serif">
        <a href="/" style="color:#f3f3f1;text-decoration:none">&#8592; Cerebrum</a>
      </nav>
      <p style="font:600 12px/1.4 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#c89a3a;margin:0 0 .5rem">${esc(data.eyebrow || "")}</p>
      <h1 style="font-size:2rem;line-height:1.2;margin:0 0 1rem">${esc(data.title)}</h1>
      <p style="font-size:1.05rem;color:rgba(243,243,241,0.72)">${esc(data.lede || "")}</p>
      ${data.updated ? `<p style="font:500 13px/1.5 system-ui,sans-serif;color:rgba(243,243,241,0.55)">${esc(data.updated)}</p>` : ""}
      <hr style="border:0;border-top:1px solid rgba(243,243,241,0.14);margin:2rem 0" />
      ${body}
      ${demoHtml}
      ${faqHtml}
      <hr style="border:0;border-top:1px solid rgba(243,243,241,0.14);margin:2.5rem 0 1.5rem" />
      <p style="font:400 13px/1.6 system-ui,sans-serif;color:rgba(243,243,241,0.55)">
        <a href="/about" style="color:rgba(243,243,241,0.55)">About</a> &middot;
        <a href="/features" style="color:rgba(243,243,241,0.55)">Features</a> &middot;
        <a href="/pricing" style="color:rgba(243,243,241,0.55)">Pricing</a> &middot;
        <a href="/document-mode" style="color:rgba(243,243,241,0.55)">Document Mode</a> &middot;
        <a href="/diagram-studio" style="color:rgba(243,243,241,0.55)">Diagram Studio</a> &middot;
        <a href="/investigations" style="color:rgba(243,243,241,0.55)">Investigations</a> &middot;
        <a href="/privacy" style="color:rgba(243,243,241,0.55)">Privacy</a> &middot;
        <a href="/terms" style="color:rgba(243,243,241,0.55)">Terms</a> &middot;
        <a href="/disclosures" style="color:rgba(243,243,241,0.55)">Disclosures</a> &middot;
        <a href="/contact" style="color:rgba(243,243,241,0.55)">Contact</a>
      </p>
    </main>`;

  let html = shell;

  // Swap the homepage's head metadata for this page's. Every
  // meta the head above writes must be stripped from the shell
  // first, or the page ships both: og:type read website and
  // article at once, and robots carried two different orders.
  html = html.replace(/<title>[\s\S]*?<\/title>/, "");
  html = html.replace(/<meta name="description"[^>]*>/g, "");
  html = html.replace(/<link rel="canonical"[^>]*>/g, "");
  html = html.replace(/<meta property="og:type"[^>]*>/g, "");
  html = html.replace(/<meta property="og:site_name"[^>]*>/g, "");
  html = html.replace(/<meta name="robots"[^>]*>/g, "");
  html = html.replace(/<meta property="og:title"[^>]*>/g, "");
  html = html.replace(/<meta property="og:description"[^>]*>/g, "");
  html = html.replace(/<meta property="og:url"[^>]*>/g, "");
  html = html.replace(/<meta property="og:image[^>]*>/g, "");
  html = html.replace(/<meta name="twitter:[^>]*>/g, "");
  html = html.replace("</head>", `${head}\n  </head>`);

  // Put the document inside the React root.
  html = html.replace(/<div id="root">[\s\S]*?<\/style><\/div>/, `<div id="root">${noscriptDoc}</div>`);
  if (!html.includes("cb-prerender")) {
    html = html.replace('<div id="root"></div>', `<div id="root">${noscriptDoc}</div>`);
  }
  // 2026-10-26 (AI feel purge): the shell's <noscript> fallback used to
  // ride along at the foot of every prerendered page, the same five
  // paragraph boilerplate repeated next to each page's own document.
  // The <main> above serves crawlers and no-JS readers on its own, so
  // the shell fallback is stripped from slug pages. demoteNoscriptH1
  // only existed to keep that fallback from adding a second <h1>; with
  // the fallback gone there is nothing left to demote.
  html = html.replace(/<noscript>[\s\S]*?<\/noscript>/, "");
  /* Matching pass (2026-11-02): the slug documents stand on the
   * register now, so their light scheme browser chrome matches
   * the door's rewrite below instead of flashing pale around a
   * dark page. */
  html = html.replace(
    'content="#fafaf9" media="(prefers-color-scheme: light)"',
    'content="#060606" media="(prefers-color-scheme: light)"'
  );

  return html;
}

/**
 * The not found document (2026-12-14, soft 404 fix). Cloudflare Pages
 * serves a top level dist/404.html with a real 404 status for any path
 * with no file and no explicit rewrite in public/_redirects, and its
 * presence turns off the SPA fallback that used to answer every made
 * up address with the home shell and a 200. It is generated here from
 * the same shell the slug pages use, so the hashed bundle references
 * are always current; a hand written copy in public/ would go stale.
 * The title is the NotFound view title from src/main.jsx, the canonical
 * tag pointing at / is dropped, and a noindex robots meta replaces the
 * shell one. Plain static copy with links home, about, and contact
 * sits inside the root element, so a reader without JavaScript still
 * gets an honest page; with JavaScript React boots and classifyRoute
 * paints the existing NotFound view. No boot watchdog marker rides on
 * this document, the same choice the slug pages make, since the static
 * copy stands on its own. The visible words carry no dash characters.
 */
function renderNotFound(shell) {
  const title = "Page not found · Cerebrum";
  const description = "That address does not match anything here.";
  const copy = `
    <main class="cb-prerender" style="max-width:44rem;margin:0 auto;padding:3rem 1.25rem;font:16px/1.7 Georgia,'Times New Roman',serif;color:#f3f3f1;background:#060606;text-align:center">
      <p style="font:600 13px/1.4 system-ui,sans-serif;letter-spacing:.14em;color:rgba(243,243,241,0.55);margin:0 0 1rem">404</p>
      <h1 style="font-size:2rem;line-height:1.2;margin:0 0 1rem">Page not found</h1>
      <p style="font-size:1.05rem;color:rgba(243,243,241,0.72);margin:0 0 2rem">That address does not match anything here.</p>
      <p style="font:500 14px/1.6 system-ui,sans-serif;margin:0">
        <a href="/" style="color:#f3f3f1">Home</a> &middot;
        <a href="/about" style="color:#f3f3f1">About</a> &middot;
        <a href="/contact" style="color:#f3f3f1">Contact</a>
      </p>
    </main>`;

  let html = shell;
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`);
  html = html.replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(description)}" />`);
  html = html.replace(/<link rel="canonical"[^>]*>/, "");
  html = html.replace(/<meta name="robots"[^>]*>/, `<meta name="robots" content="noindex, nofollow" />`);
  html = html.replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${esc(title)}" />`);
  html = html.replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${esc(description)}" />`);
  html = html.replace(/<meta property="og:url"[^>]*>/, "");
  html = html.replace(/<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${esc(title)}" />`);
  html = html.replace(/<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${esc(description)}" />`);

  html = html.replace(/<div id="root">[\s\S]*?<\/style><\/div>/, `<div id="root">${copy}</div>`);
  if (!html.includes("cb-prerender")) {
    html = html.replace('<div id="root"></div>', `<div id="root">${copy}</div>`);
  }
  html = html.replace(/<noscript>[\s\S]*?<\/noscript>/, "");
  /* The shell comment naming the boot marker goes too, so nothing on
   * this document can arm the watchdog or read as the splash. */
  html = html.replace(/<!-- Boot watchdog[\s\S]*?-->/, "");
  html = html.replace(
    'content="#fafaf9" media="(prefers-color-scheme: light)"',
    'content="#060606" media="(prefers-color-scheme: light)"'
  );

  if (!html.includes("cb-prerender") || !html.includes(`<title>${title}</title>`)) {
    throw new Error("prerender: failed to build the not found document");
  }
  if (/<link rel="canonical"/.test(html) || html.includes("cb-boot")) {
    throw new Error("prerender: not found document still carries a canonical tag or the boot marker");
  }
  return html;
}

const shell = await readFile(join(dist, "index.html"), "utf8");
const slugs = Object.keys(ALL_PAGES);
let written = 0;

for (const slug of slugs) {
  const data = ALL_PAGES[slug];
  if (!data) {
    console.error(`prerender: no content for /${slug} — skipping`);
    continue;
  }
  const html = renderPage(slug, data, shell);
  if (!html.includes("cb-prerender")) {
    // Fail loudly rather than shipping a page that silently fell back to the
    // homepage shell — that is the exact bug this script exists to fix.
    throw new Error(`prerender: failed to inject content for /${slug}`);
  }
  /* Written as /slug.html, not /slug/index.html. Both are served by
   * Cloudflare Pages at /slug, but the directory form answers with a 308 to
   * /slug/ first — an extra hop for every crawler and every link. The flat
   * file answers 200 directly at the canonical URL. */
  await writeFile(join(dist, `${slug}.html`), html, "utf8");
  written++;
}

await writeFile(join(dist, "404.html"), renderNotFound(shell), "utf8");

/* 2026-10-26 (AI feel purge): the root door route. It used to serve the
 * bare app shell, about 14 KB with none of the door copy in the
 * document, so anything reading the served page without running the app
 * found an empty room. The door's real content now ships in the
 * document, copied verbatim from src/intro.jsx. React replaces the
 * root's contents on mount, so the rendered door is unchanged. The
 * shell's <noscript> fallback is stripped here too, for the same
 * reason as on the slug pages: the door document now stands on its own
 * and the boilerplate would only duplicate it.
 * 2026-10-28: the contents were cut twice more the same day, first to
 * the reimagined door's set (wordmark, headline, the way in, Nova's
 * line, one specimen with its proof), then, on the owner's concept
 * pick that night, to the title card's set; see the doorMain note
 * below. The specimen this layer carried through the middle version
 * (the Van Dongen claim, its citation shortened to author, journal,
 * year) leaves with the specimen block itself. */
/* 2026-10-28 (the title card, the owner's concept pick: "Title card,
 * Cerebrum as the film title"): this static layer is also what a
 * visitor stares at when the app stalls or fails before mount, so it
 * matches the app door element for element, and the door is now
 * three elements: the title, the one small line under it, and the
 * quiet way in as a plain text link (a stalled visitor's press
 * reloads the page, which is the recovery this layer has always
 * offered). Nothing else: no headline sentence, no specimen, no
 * proof line, no Nova line, no nav. Painted with the shipped card's
 * own values from src/intro.jsx: neutral ground #060606, ink
 * #f3f3f1, the line at 0.72 alpha, the way in at 0.55, the title in
 * the reading serif at 500. React still replaces this on mount, so
 * the rendered door is unchanged.
 * 2026-10-29 (the owner's order: the legal links added back onto
 * the intro): the app door carries a legal row at its foot now
 * (the app footer's page links and its copyright notice, in the
 * card's faint ink), so this layer carries the same row in the
 * same values, at the foot of its frame. Element for element
 * parity is this layer's whole contract; a row that existed only
 * after mount would be a second, lesser door for exactly the
 * stalled visitor this document serves.
 * 2026-11-06 (cold demo fix): the door main carries id "cb-boot",
 * the boot watchdog's marker (public/boot-watchdog.js, loaded by
 * the shell this document is built from). If the bundle never
 * mounts, the watchdog replaces this card with plain failure words
 * and a Reload button after 15 seconds; the card's one link reloads
 * into the same stall, which is not a failure exit. The id changes
 * no rendering, so the parity contract above is untouched. The
 * slug documents deliberately carry no marker: they are complete
 * without the bundle and the watchdog never arms on them. */
const doorMain = `
    <main id="cb-boot" class="cb-prerender" style="min-height:100dvh;background:#060606;color:#f3f3f1;font:16px/1.7 'Inter Tight','Inter',system-ui,-apple-system,'Segoe UI',sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
      <div style="padding:3rem 1.25rem;margin:auto">
      <h1 style="font-family:'Source Serif 4',Charter,Georgia,'Times New Roman',serif;font-weight:500;font-size:3.25rem;line-height:1.04;letter-spacing:0.008em;margin:0">Cerebrum</h1>
      <p style="font-size:1.05rem;color:rgba(243,243,241,0.72);margin:1.35rem 0 0">Answers from published research.</p>
      <p style="margin:2.1rem 0 0"><a href="/" style="color:rgba(243,243,241,0.55);font-size:.85rem;font-weight:500;letter-spacing:0.01em;text-decoration:none">Tap to begin</a></p>
      </div>
      <footer style="padding:0 1.25rem 1.15rem;font-size:.75rem;color:rgba(243,243,241,0.55)">
        <a href="/about" style="color:inherit;text-decoration:none;margin:0 .55rem">About</a><a href="/privacy" style="color:inherit;text-decoration:none;margin:0 .55rem">Privacy</a><a href="/terms" style="color:inherit;text-decoration:none;margin:0 .55rem">Terms</a><a href="/disclosures" style="color:inherit;text-decoration:none;margin:0 .55rem">Disclosures</a><a href="/contact" style="color:inherit;text-decoration:none;margin:0 .55rem">Contact</a> <span style="opacity:.75;white-space:nowrap">© ${new Date().getFullYear()} Cerebrum™</span>
      </footer>
    </main>`;

let doorHtml = shell;
doorHtml = doorHtml.replace(/<div id="root">[\s\S]*?<\/style><\/div>/, `<div id="root">${doorMain}</div>`);
if (!doorHtml.includes("cb-prerender")) {
  doorHtml = doorHtml.replace('<div id="root"></div>', `<div id="root">${doorMain}</div>`);
}
if (!doorHtml.includes("cb-prerender")) {
  throw new Error("prerender: failed to inject door content for /");
}
doorHtml = doorHtml.replace(/<noscript>[\s\S]*?<\/noscript>/, "");
/* 2026-10-28 (round 4): the door route presents dark browser chrome
 * in both OS schemes. The shell's light scheme theme color is
 * #fafaf9, which flashed pale around the dark door on a phone in
 * light OS mode; the door document rewrites it, to the door
 * ground. Since the 2026-11-02 matching pass the slug documents
 * stand on the register too, and renderPage rewrites theirs the
 * same way. */
doorHtml = doorHtml.replace(
  'content="#fafaf9" media="(prefers-color-scheme: light)"',
  'content="#060606" media="(prefers-color-scheme: light)"'
);
await writeFile(join(dist, "index.html"), doorHtml, "utf8");

console.log(`prerender: wrote ${written} static document${written === 1 ? "" : "s"} plus the door and not found documents`);

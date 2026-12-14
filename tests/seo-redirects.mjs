/**
 * _redirects safety tests.
 *
 * Since the soft 404 fix (2026-12-14) there is no catch all rule.
 * Cloudflare Pages serves dist/404.html with a real 404 status for any
 * path with no file and no rule, so the only rules allowed are the
 * explicit 200 rewrites to / for the client routes that have no file
 * behind them: the app slugs and both profile patterns, each with and
 * without a trailing slash. The destination is / and never
 * /index.html, which Pages canonicalizes back to / and would lose
 * the view.
 *
 * The prerendered info pages are served from their files, NOT via
 * rewrite rules. 2026-09-18 proved the alternative broken:
 * `/about /about.html 200` 308 loops every info page in production
 * (the rewrite turns /about into /about.html, Pages pretty URL
 * canonicalization 308s it back to /about, forever).
 * scripts/check.mjs enforces all of this at build time, deriving the
 * required app rewrites from src/routeClassify.js; these tests pin
 * the exact live rule set independently of the build.
 *
 * Run with: node tests/seo-redirects.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { APP_VIEWS, INFO_SLUGS } from "../src/routeClassify.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const raw = readFileSync(join(root, "public/_redirects"), "utf8");
const rules = raw.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
const parsed = rules.map((l) => l.split(/\s+/));

let passed = 0;
let failed = 0;
const t = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}: ${e.message}`); }
};

const EXPECTED = [
  ["/desk", "/", "200"],
  ["/desk/", "/", "200"],
  ["/ask", "/", "200"],
  ["/ask/", "/", "200"],
  ["/derive", "/", "200"],
  ["/derive/", "/", "200"],
  ["/people/:handle", "/", "200"],
  ["/people/:handle/", "/", "200"],
  ["/profile/:handle", "/", "200"],
  ["/profile/:handle/", "/", "200"],
];

t("rule set is exactly the ten explicit rewrites, in order", () => {
  assert.deepEqual(parsed, EXPECTED);
});

t("no catch all rule", () => {
  assert.ok(!parsed.some(([source]) => source === "/*" || source.startsWith("/*")),
    "a /* rule would answer unknown paths with the shell and a 200");
});

t("no rule targets /index.html", () => {
  assert.ok(!parsed.some(([, dest]) => dest === "/index.html"),
    "Pages canonicalizes /index.html to /, so the rewrite would lose the view");
});

t("every app slug in the classifier has both rewrite forms", () => {
  const appSlugs = Object.keys(APP_VIEWS).filter((s) => s && s !== "index");
  assert.deepEqual(appSlugs.sort(), ["ask", "derive", "desk"]);
  for (const slug of appSlugs) {
    for (const source of [`/${slug}`, `/${slug}/`]) {
      assert.ok(parsed.some(([s, dest, status]) => s === source && dest === "/" && status === "200"),
        `missing rewrite ${source} / 200`);
    }
  }
});

t("both profile patterns have both rewrite forms", () => {
  for (const source of ["/people/:handle", "/people/:handle/", "/profile/:handle", "/profile/:handle/"]) {
    assert.ok(parsed.some(([s, dest, status]) => s === source && dest === "/" && status === "200"),
      `missing rewrite ${source} / 200`);
  }
});

for (const slug of INFO_SLUGS) {
  t(`no slug specific rule for /${slug} (would 308 loop on Pages)`, () => {
    const hit = parsed.find(([source]) =>
      source === `/${slug}` || source.startsWith(`/${slug}/`) || source.startsWith(`/${slug}.`));
    assert.equal(hit, undefined, `rule would loop: ${hit && hit.join(" ")}`);
  });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

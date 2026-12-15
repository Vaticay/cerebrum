/**
 * Morning wave Dec 15 2026, lane B pins.
 *
 * Residual 3: a long question is capped client side at the same
 * 2000 characters the search endpoint reads, with a plain notice,
 * so the screen and the server agree.
 * Residual 4: a ?q= link boots search on any route and waits
 * behind the door until entry instead of running unseen.
 * Residual 6: story links reopen cold, unrouted views keep an
 * honest hash address, palette actions land where they act, and
 * guest taps carry their destination through sign in.
 *
 * Run with: node tests/morning-nav-dec15.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { capQuestion, MAX_QUESTION_CHARS, getDeepLinkQuery } = await import(join(root, "src/deepLink.js"));
const { HASH_VIEWS, hashSlugForView, viewFromHash, storyKeyFromHash } = await import(join(root, "src/routeClassify.js"));
const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");

let passed = 0;
let failed = 0;
const t = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}: ${e.message}`); }
};

/* Residual 3 */
t("cap is the server limit, 2000", () => {
  assert.equal(MAX_QUESTION_CHARS, 2000);
  const server = readFileSync(join(root, "functions/api/search.js"), "utf8");
  assert.match(server, /MAX_QUERY_LEN = 2000/);
});
t("a question at the cap passes whole", () => {
  const q = "x".repeat(2000);
  assert.deepEqual(capQuestion(q), { question: q, shortened: false });
});
t("a long question caps at 2000 and says so", () => {
  const out = capQuestion("x".repeat(2500) + " tail");
  assert.equal(out.question.length, 2000);
  assert.equal(out.shortened, true);
});
t("cap trims first and survives empty input", () => {
  assert.deepEqual(capQuestion("  soil  "), { question: "soil", shortened: false });
  assert.deepEqual(capQuestion(null), { question: "", shortened: false });
  assert.deepEqual(capQuestion(undefined), { question: "", shortened: false });
});
t("ask caps once and tells the reader plainly", () => {
  assert.match(app, /const capped = capQuestion\(q \?\? input\);/);
  assert.ok(app.includes("Your question was shortened to the first 2000 characters before searching. The rest was not sent."));
});
t("composer warns before sending when over the cap", () => {
  assert.ok(app.includes("Only the first 2000 characters will be searched. The rest will not be sent."));
  assert.match(app, /trim\(\)\.length > MAX_QUESTION_CHARS/);
});

/* Residual 4 */
t("boot view reads the arrived address before the route", () => {
  const boot = app.slice(app.indexOf("const [view, setView]"), app.indexOf("const [view, setView]") + 420);
  assert.ok(boot.indexOf("getDeepLinkQuery") < boot.indexOf("initialView ||"), boot);
  assert.ok(boot.includes("viewFromHash(window.location.hash)"));
  assert.ok(!boot.includes('initialView !== "desk"'));
});
t("deep link waits for entry before consuming q", () => {
  const fx = app.slice(app.indexOf("const deepLinkQRef"), app.indexOf("Public Beta 2 announcement sequencing"));
  assert.ok(fx.indexOf("if (!entered) return;") < fx.indexOf("getDeepLinkQuery(window.location.search)"), fx.slice(0, 400));
  assert.ok(fx.includes("}, [legalOk, entered]);"));
});
t("deep link lands on search before asking", () => {
  const fx = app.slice(app.indexOf("const deepLinkQRef"), app.indexOf("Public Beta 2 announcement sequencing"));
  assert.ok((fx.match(/setView\("search"\)/g) || []).length >= 2);
  assert.ok(fx.indexOf('setView("search")') < fx.indexOf("askRef.current"));
});
t("magic still yields in the parser", () => {
  assert.equal(getDeepLinkQuery("?magic=abc&q=soil"), null);
  assert.equal(getDeepLinkQuery("?q=soil"), "soil");
});

/* Residual 6, addresses */
t("every unrouted view round trips through its hash slug", () => {
  for (const [slug, view] of Object.entries(HASH_VIEWS)) {
    assert.equal(hashSlugForView(view), slug, view);
    assert.equal(viewFromHash("#view=" + slug), view, slug);
  }
});
t("routed views take no hash slug", () => {
  assert.equal(hashSlugForView("desk"), null);
  assert.equal(hashSlugForView("search"), null);
  assert.equal(hashSlugForView("derive"), null);
});
t("a story link means Science news, old and new shapes", () => {
  assert.equal(viewFromHash("#story=abc"), "trending");
  assert.equal(viewFromHash("#view=news&story=abc"), "trending");
  assert.equal(storyKeyFromHash("#view=news&story=a%20b"), "a b");
  assert.equal(storyKeyFromHash("#view=library"), null);
  assert.equal(viewFromHash("#view=nope"), null);
  assert.equal(viewFromHash(""), null);
  assert.equal(viewFromHash(null), null);
});
t("routing effect writes hash views and frees a closed profile", () => {
  assert.ok(app.includes("if (profileHandle && !profileLinkClosed) return;"));
  assert.ok(app.includes("hashSlugForView(view)"));
  assert.ok(app.includes("}, [view, profileHandle, profileLinkClosed]);"));
});
t("story open writes view and story, close steps back only when pushed", () => {
  assert.ok(app.includes("`#view=news&story=${encodeURIComponent(trendStoryKey(expanded))}`"));
  assert.ok(app.includes("storyPushedRef"));
  assert.ok(app.includes("window.history.back();"));
});

/* Residual 6, palette and guest destination */
t("palette New search, Cmd J and suggestions switch to search", () => {
  assert.ok(app.includes('{ label: "New search", hint: kbdLabel("J"), run: () => { newSession(); setView("search"); } }'));
  assert.ok(app.includes('e.key === "j") { e.preventDefault(); newSession(); setView("search"); }'));
  assert.ok(app.includes('run: () => { setCmdOpen(false); setView("search"); ask(s); }'));
});
t("guest taps carry the destination through sign in", () => {
  for (const key of ["usage", "people", "inbox", "profile"]) {
    assert.ok(app.includes(`case "${key}": if (user) setView("${key}"); else openAuthForView("${key}"); break;`), key);
  }
  assert.ok(app.includes("needs a free account. Sign in and we will take you there."));
  assert.ok(app.includes("GATED_VIEW_NAMES[authReturnTo]"));
});
t("signed out push tap keeps its thread through sign in", () => {
  assert.ok(app.includes("if (threadId) setPendingThreadId(threadId);"));
  assert.ok(app.includes('openAuthForView("inbox");'));
});
t("gated hash address opened cold routes a guest through sign in", () => {
  assert.ok(app.includes("if (!entered || !sessionKnown || user) return;"));
  assert.ok(app.includes("if (!GATED_VIEW_NAMES[view]) return;"));
});
t("new copy carries no dash characters", () => {
  const lines = [
    "Your question was shortened to the first 2000 characters before searching. The rest was not sent.",
    "Only the first 2000 characters will be searched. The rest will not be sent.",
    "needs a free account. Sign in and we will take you there.",
  ];
  for (const line of lines) {
    assert.ok(app.includes(line), line);
    assert.ok(!/[-‐-―]/.test(line), line);
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

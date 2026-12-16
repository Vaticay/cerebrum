/**
 * Evening wave Dec 15 2026, lane D pins (low family sweep).
 *
 * Afternoon hunter item 27 bullets in this lane files:
 * prerender duplicate head metas, question cap splitting a
 * character, away lines with invalid dates and impossible
 * counts and duplicate events, history depth accepting
 * negative fractional huge values, legal rendered dash copy,
 * fieldNotes substring mark matching with no word boundary.
 *
 * Run with: node tests/evening-lowfamily-dec15.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { capQuestion, MAX_QUESTION_CHARS } = await import(join(root, "src/deepLink.js"));
const away = await import(join(root, "src/desk/awayChanges.js"));
const { cbNavDepthOf, createHistoryNav } = await import(join(root, "src/historyNav.js"));
const legal = await import(join(root, "src/legalContent.js"));
const fn = await import(join(root, "src/fieldNotes.js"));

let passed = 0;
let failed = 0;
const t = (name, fnc) => {
  try { fnc(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.log(`  ✗ ${name}: ${e.message}`); }
};

/* Question cap must not split a character at 2000. */
t("cap drops a character that would split at the limit", () => {
  const out = capQuestion("a".repeat(1999) + "\u{1F600}" + "tail");
  assert.equal(out.shortened, true);
  assert.equal(out.question, "a".repeat(1999));
  assert.ok(!/[\uD800-\uDFFF]/.test(out.question), "lone surrogate survived the cap");
});
t("cap keeps a whole character that fits inside the limit", () => {
  const out = capQuestion("a".repeat(1998) + "\u{1F600}" + "tail");
  assert.equal(out.question.length, MAX_QUESTION_CHARS);
  assert.ok(out.question.endsWith("\u{1F600}"));
});
t("cap still passes short and exact questions whole", () => {
  assert.deepEqual(capQuestion("  soil  "), { question: "soil", shortened: false });
  const exact = "x".repeat(MAX_QUESTION_CHARS);
  assert.deepEqual(capQuestion(exact), { question: exact, shortened: false });
});

/* Away lines: honest dates, possible counts, one line per event. */
const savedPaper = [{ doi: "10.1234/abc", title: "Held paper" }];
const claimEvent = (over) => ({
  id: 1, doi: "10.1234/abc", kind: "claim_state", afterState: "broken",
  changedAt: Date.UTC(2026, 11, 1, 12),
  detail: { afterCounts: { supporting: 1, contradicting: 2, mentioning: 0 } },
  ...over,
});
t("away line with a real date and counts is unchanged", () => {
  const lines = away.buildAwayLines([claimEvent({})], { saved: savedPaper }, []);
  assert.equal(lines.length, 1);
  assert.ok(lines[0].material.includes("2 contradicting, 1 supporting"), lines[0].material);
  assert.ok(lines[0].material.includes("Changed December 1, 2026."), lines[0].material);
});
t("away line never prints an invalid date", () => {
  for (const bad of ["not a date", NaN, 0, -5, 1e20, null, undefined]) {
    const lines = away.buildAwayLines([claimEvent({ changedAt: bad })], { saved: savedPaper }, []);
    assert.equal(lines.length, 1);
    assert.ok(!lines[0].material.includes("Invalid Date"), String(bad) + ": " + lines[0].material);
    assert.ok(lines[0].material.includes("Changed recently."), String(bad) + ": " + lines[0].material);
  }
});
t("away counts clamp to nonnegative whole numbers", () => {
  const lines = away.buildAwayLines(
    [claimEvent({ detail: { afterCounts: { supporting: -2, contradicting: 1.5, mentioning: 0 } } })],
    { saved: savedPaper }, []);
  assert.ok(lines[0].material.includes("1 contradicting, 0 supporting"), lines[0].material);
  const inf = away.buildAwayLines(
    [claimEvent({ detail: { afterCounts: { supporting: Infinity, contradicting: "x", mentioning: 0 } } })],
    { saved: savedPaper }, []);
  assert.ok(inf[0].material.includes("0 contradicting, 0 supporting"), inf[0].material);
});
t("duplicate events in one batch print once, distinct events still print", () => {
  const ev = claimEvent({});
  assert.equal(away.buildAwayLines([ev, { ...ev }], { saved: savedPaper }, []).length, 1);
  assert.equal(
    away.buildAwayLines([ev, claimEvent({ id: 2 })], { saved: savedPaper }, []).length, 2);
  assert.equal(away.buildAwayLines([ev], { saved: savedPaper }, [1]).length, 0);
});

/* History depth: nonnegative integers only, pop clamped to layers. */
t("cbNavDepthOf accepts only nonnegative integer depths", () => {
  assert.equal(cbNavDepthOf({ cbNav: { depth: 0 } }), 0);
  assert.equal(cbNavDepthOf({ cbNav: { depth: 3 } }), 3);
  for (const bad of [-1, 1.5, NaN, Infinity, "2", null, undefined]) {
    assert.equal(cbNavDepthOf({ cbNav: { depth: bad } }), null, String(bad));
  }
  assert.equal(cbNavDepthOf(null), null);
  assert.equal(cbNavDepthOf({}), null);
});
function fakeWin() {
  let state = null;
  let backs = 0;
  return {
    history: {
      get state() { return state; },
      pushState(s) { state = s; },
      replaceState(s) { state = s; },
      back() { backs++; },
    },
    addEventListener() {},
    removeEventListener() {},
    setTimeout: () => 0,
    clearTimeout() {},
    _set(s) { state = s; },
    _backs: () => backs,
  };
}
t("a pop to a negative or fractional depth closes nothing", () => {
  for (const bad of [-1, 1.5]) {
    const w = fakeWin();
    const nav = createHistoryNav(w);
    const closed = [];
    nav.pushLayer("view", "a", () => closed.push("a"));
    nav.pushLayer("view", "b", () => closed.push("b"));
    w._set({ cbNav: { depth: bad } });
    nav.onPopState();
    assert.deepEqual(closed, [], String(bad));
    assert.equal(nav.depth(), 2);
    assert.equal(nav.currentDepth(), 2);
    nav.dispose();
  }
});
t("a pop past the layer count clamps instead of stranding back", () => {
  const w = fakeWin();
  const nav = createHistoryNav(w);
  nav.pushLayer("view", "a", () => {});
  nav.pushLayer("view", "b", () => {});
  w._set({ cbNav: { depth: 999 } });
  nav.onPopState();
  assert.equal(nav.depth(), 2);
  assert.equal(nav.currentDepth(), 2);
  assert.equal(nav.requestBack("view", "b"), true);
  assert.equal(w._backs(), 1);
  nav.dispose();
});
t("ordinary back and forward still close and restore", () => {
  const w = fakeWin();
  const nav = createHistoryNav(w);
  const events = [];
  nav.pushLayer("view", "a", () => events.push("close a"), () => events.push("restore a"));
  w._set({ cbNav: { depth: 0 } });
  nav.onPopState();
  assert.deepEqual(events, ["close a"]);
  assert.equal(nav.depth(), 0);
  w._set({ cbNav: { depth: 1 } });
  nav.onPopState();
  assert.deepEqual(events, ["close a", "restore a"]);
  assert.equal(nav.currentDepth(), 1);
  nav.dispose();
});

/* Legal copy: version in words, hash name without a dash,
   acceptance constant untouched. */
t("legal version constant stays for acceptance checks", () => {
  assert.equal(legal.LEGAL_VERSION, "2026-10-18");
});
t("rendered legal version reads in words with no dash", () => {
  assert.equal(typeof legal.LEGAL_VERSION_LABEL, "string");
  assert.ok(!/[-–—]/.test(legal.LEGAL_VERSION_LABEL), legal.LEGAL_VERSION_LABEL);
  for (const slug of ["privacy", "terms", "disclosures"]) {
    const updated = legal.PAGES[slug].updated;
    assert.ok(updated.includes(legal.LEGAL_VERSION_LABEL), slug + ": " + updated);
    assert.ok(!updated.includes(legal.LEGAL_VERSION), slug + ": " + updated);
    assert.ok(!/[-–—]/.test(updated), slug + ": " + updated);
  }
});
t("hash name renders without a dash and proper names stay", () => {
  const all = JSON.stringify(legal.PAGES);
  assert.ok(all.includes("PBKDF2 with SHA256"), "PBKDF2 with SHA256 missing");
  assert.ok(!all.includes("PBKDF2-SHA256"), "dashed hash name still rendered");
  assert.ok(all.includes("E-utilities"), "proper name was rewritten");
});

/* Field notes marks match whole words and plain inflections. */
t("paperHasNote does not match a mark inside another word", () => {
  assert.equal(fn.paperHasNote({ title: "What has been shown" }), null);
  assert.equal(fn.paperHasNote({ title: "Beef cattle and beetle larvae" }), null);
  assert.equal(fn.paperHasNote({ title: "Sunday napkin folding and gutter repair" }), null);
  assert.equal(fn.notebookLineFor("what has been shown"), null);
});
t("paperHasNote still matches whole words and inflections", () => {
  assert.equal(fn.paperHasNote({ title: "How bees navigate" })?.id, "bees_no_map");
  assert.equal(fn.paperHasNote({ title: "Sleep and memory consolidation" })?.id, "sleep_files_the_day");
  assert.equal(fn.paperHasNote({ title: "Machine learning methods" })?.id, "sleep_files_the_day");
  assert.ok(fn.paperHasNote({ title: "Sleeping and dreaming" }));
  assert.ok(fn.paperHasNote({ title: "Memories and studies of napping" }));
  assert.ok(fn.paperHasNote({ title: "Emotional responses" }));
  assert.ok(fn.notebookLineFor("why do bees navigate by the sun"));
});

/* Prerender: the shell metas the page head replaces are all
   stripped, so no info page ships duplicates. The strip
   regexes are lifted from prerender.mjs itself and run
   against the real shell, index.html. */
t("prerender strips every shell meta its head replaces", () => {
  const src = readFileSync(join(root, "scripts/prerender.mjs"), "utf8");
  const start = src.indexOf("Swap the homepage");
  const end = src.indexOf('html.replace("</head>"', start);
  assert.ok(start > 0 && end > start, "strip pass not found in renderPage");
  const block = src.slice(start, end);
  let shell = readFileSync(join(root, "index.html"), "utf8");
  let strips = 0;
  for (const line of block.split("\n")) {
    const m = line.match(/html = html\.replace\((\/.*\/[a-z]*), ""\);/);
    if (!m) continue;
    const lit = m[1];
    const lastSlash = lit.lastIndexOf("/");
    const re = new RegExp(lit.slice(1, lastSlash), lit.slice(lastSlash + 1));
    shell = shell.replace(re, "");
    strips++;
  }
  assert.ok(strips >= 8, "only " + strips + " strip rules lifted");
  for (const pat of [
    /<title>/, /name="description"/, /rel="canonical"/,
    /property="og:type"/, /property="og:site_name"/, /property="og:title"/,
    /property="og:description"/, /property="og:url"/, /property="og:image/,
    /name="twitter:/, /name="robots"/,
  ]) {
    assert.ok(!pat.test(shell), "shell meta survived the strip: " + pat);
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

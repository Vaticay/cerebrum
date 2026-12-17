/**
 * Evening wave Dec 16, lane E pins. Items 10, 15, and the Reference
 * Check UI wording for items 9 and 13, all in src/CerebrumApp.jsx.
 * JSX cannot import in node, so the pure helpers are extracted from
 * the real source and run, and the wiring is pinned by source shape.
 *
 * Run with: node tests/evening-app-dec16.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");

let passed = 0;
let failed = 0;
const t = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name}: ${e.message}`); }
};

/* Slice one top level declaration out of the source, from its start
   marker up to the next top level function or const after it. */
function sliceDecl(marker) {
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, `missing in source: ${marker}`);
  const rest = src.slice(start + marker.length);
  const next = rest.search(/\n(function |const [A-Z_a-z]+ = |\/\*)/);
  return next === -1 ? src.slice(start) : src.slice(start, start + marker.length + next);
}
function load(marker, names, prelude = "") {
  const code = prelude + "\n" + sliceDecl(marker) + `\nreturn { ${names.join(", ")} };`;
  return new Function(code)();
}

/* ---------- Item 10: chunked POST DOI requests ---------- */

await t("chunkDois splits 25 DOIs into 20 and 5, keeps commas inside a DOI", () => {
  const { chunkDois } = load("function chunkDois", ["chunkDois"]);
  const dois = Array.from({ length: 24 }, (_, i) => `10.1234/paper${i}`);
  dois.push("10.1234/a,b");
  const chunks = chunkDois(dois, 20);
  assert.deepEqual(chunks.map((c) => c.length), [20, 5]);
  assert.equal(chunks.flat().includes("10.1234/a,b"), true);
  assert.deepEqual(chunkDois([], 20), []);
});

await t("fetchDoiChunks posts each chunk in the body and merges every part", async () => {
  const { chunkDois } = load("function chunkDois", ["chunkDois"]);
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    const body = JSON.parse(init.body);
    const map = {};
    for (const d of body.dois) map[d] = { status: "ready" };
    return { ok: true, json: async () => ({ statements: map }) };
  };
  const { fetchDoiChunks } = load("function fetchDoiChunks", ["fetchDoiChunks"],
    `const chunkDois = ${chunkDois.toString()};`);
  const dois = Array.from({ length: 25 }, (_, i) => `10.1234/paper${i}`);
  dois[24] = "10.1234/a,b";
  const merged = await fetchDoiChunks("/api/statements", dois, "statements");
  assert.equal(calls.length, 2);
  assert.equal(calls[0].init.method, "POST");
  assert.equal(JSON.parse(calls[0].init.body).dois.length, 20);
  assert.equal(JSON.parse(calls[1].init.body).dois.length, 5);
  assert.equal(Object.keys(merged).length, 25);
  assert.deepEqual(merged["10.1234/a,b"], { status: "ready" });
  assert.equal(calls.some((c) => c.url.includes("?dois=")), false);
});

await t("fetchDoiChunks returns null when every chunk fails, merges the rest otherwise", async () => {
  const { chunkDois } = load("function chunkDois", ["chunkDois"]);
  const { fetchDoiChunks } = load("function fetchDoiChunks", ["fetchDoiChunks"],
    `const chunkDois = ${chunkDois.toString()};`);
  const dois = Array.from({ length: 25 }, (_, i) => `10.1234/paper${i}`);
  globalThis.fetch = async () => ({ ok: false, json: async () => null });
  assert.equal(await fetchDoiChunks("/api/tallies", dois, "tallies"), null);
  let n = 0;
  globalThis.fetch = async (url, init) => {
    n += 1;
    if (n === 1) throw new Error("down");
    const map = {};
    for (const d of JSON.parse(init.body).dois) map[d] = { total: 1 };
    return { ok: true, json: async () => ({ tallies: map }) };
  };
  const merged = await fetchDoiChunks("/api/tallies", dois, "tallies");
  assert.equal(Object.keys(merged).length, 5);
});

await t("useTallies and useStatements send chunked POST bodies, never a dois query string", () => {
  const tallies = sliceDecl("function useTallies(dois)");
  const statements = sliceDecl("function useStatements(dois)");
  for (const [name, body, path, field] of [
    ["useTallies", tallies, "/api/tallies", "tallies"],
    ["useStatements", statements, "/api/statements", "statements"],
  ]) {
    assert.match(body, new RegExp(`fetchDoiChunks\\("${path}"`), name);
    assert.match(body, new RegExp(`"${field}"`), name);
    assert.equal(body.includes("?dois="), false, `${name} still builds a GET query`);
    assert.equal(body.includes('.join(",")'), false, `${name} still comma joins DOIs`);
  }
});

await t("useStatements keeps its collecting poll after the merge", () => {
  const body = sliceDecl("function useStatements(dois)");
  assert.match(body, /status === "collecting"/);
  assert.match(body, /tries < 2/);
  assert.match(body, /setTimeout\(load, 25000\)/);
});

/* ---------- Item 15: share link and turn record carry the ask mode ---------- */

function loadModes() {
  const askModes = src.slice(src.indexOf("const ASK_MODES = ["));
  const askModesCode = askModes.slice(0, askModes.indexOf("\n];") + 3);
  const signals = src.slice(src.indexOf("const MODE_SIGNALS = ["),
    src.indexOf("function resolveAskMode"));
  const resolve = sliceDecl("function resolveAskMode");
  const valid = sliceDecl("function validAskMode");
  const share = sliceDecl("function shareAskUrl");
  const code = [askModesCode, signals, resolve, valid, share,
    "return { ASK_MODES, resolveAskMode, validAskMode, shareAskUrl };"].join("\n");
  return new Function(code)();
}

await t("shareAskUrl carries the turn mode beside the question", () => {
  const { shareAskUrl } = loadModes();
  const url = shareAskUrl("https://askcerebrum.org",
    { q: "Does coffee raise heart disease risk", askMode: "verify" });
  assert.equal(url,
    "https://askcerebrum.org/?q=Does%20coffee%20raise%20heart%20disease%20risk&mode=verify");
});

await t("shareAskUrl leaves old turns and unknown modes exactly as today", () => {
  const { shareAskUrl } = loadModes();
  assert.equal(shareAskUrl("https://askcerebrum.org", { q: "soil fungi" }),
    "https://askcerebrum.org/?q=soil%20fungi");
  assert.equal(shareAskUrl("https://askcerebrum.org", { q: "soil fungi", askMode: "bogus" }),
    "https://askcerebrum.org/?q=soil%20fungi");
});

await t("resolveAskMode honours a carried mode over prediction and current mode", () => {
  const { resolveAskMode } = loadModes();
  const q = "Does coffee raise heart disease risk";
  assert.equal(resolveAskMode(q, "explain", { askMode: "verify" }, true), "verify");
  assert.equal(resolveAskMode(q, "verify", { askMode: "explain" }, true), "explain");
});

await t("resolveAskMode without a carried mode behaves as today", () => {
  const { resolveAskMode } = loadModes();
  const q = "Does coffee raise heart disease risk";
  assert.equal(resolveAskMode(q, "verify", {}, true), "explain");
  assert.equal(resolveAskMode("Is it true that coffee stunts growth", "explain", {}, true), "verify");
  assert.equal(resolveAskMode(q, "verify", { askMode: "bogus" }, true), "explain");
  assert.equal(resolveAskMode(q, "verify", { fromComposer: true }, false), "verify");
});

await t("the turn record stores the mode the ask ran in", () => {
  assert.match(src, /askMode: effectiveAskMode/);
});

await t("the share dialog builds its rerun link through shareAskUrl", () => {
  assert.match(src, /shareAskUrl\(window\.location\.origin, t\)/);
});

await t("the deep link resolver reads, strips, and passes the mode", () => {
  assert.match(src, /URLSearchParams\(window\.location\.search\)\.get\("mode"\)/);
  assert.match(src, /searchParams\.delete\("mode"\)/);
  assert.match(src, /askRef\.current\?\.\(q, \{ askMode:/);
});

await t("rerunning from the search record carries the turn mode", () => {
  assert.match(src, /cb:rerun-record", \{ detail: \{ question: record\.question, askMode:/);
  assert.match(src, /askRef\.current\?\.\(q, \{ askMode:/);
});

/* ---------- Items 9 and 13: Reference Check mismatch wording ---------- */

function loadRefCheck() {
  const joinNames = sliceDecl("function refCheckJoinNames");
  const fields = sliceDecl("function refCheckMismatchFields");
  const text = sliceDecl("function refCheckMismatchText");
  const word = sliceDecl("function refCheckStatusWord");
  const csv = sliceDecl("function refCheckReportCSV");
  const summary = sliceDecl("function refCheckSummary");
  const code = [joinNames, fields, text, word, csv, summary,
    "return { refCheckMismatchFields, refCheckMismatchText, refCheckStatusWord, refCheckReportCSV, refCheckSummary };"].join("\n");
  return new Function(code)();
}

await t("mismatch status word never reads clean", () => {
  const { refCheckStatusWord } = loadRefCheck();
  assert.equal(refCheckStatusWord({ status: "mismatch", doi: "10.1234/x", mismatch: ["title"] }),
    "Does not match the reference");
});

await t("mismatch text names which fields disagree in plain words", () => {
  const { refCheckMismatchText } = loadRefCheck();
  const all = refCheckMismatchText({ status: "mismatch", mismatch: ["title", "author", "year"] });
  assert.match(all, /title/);
  assert.match(all, /first author/);
  assert.match(all, /year/);
  const one = refCheckMismatchText({ status: "mismatch", mismatch: ["year"] });
  assert.match(one, /year/);
  assert.equal(/title|author/.test(one), false);
  const bare = refCheckMismatchText({ status: "mismatch" });
  assert.match(bare, /does not match the paper this DOI names/);
  for (const s of [all, one, bare]) assert.equal(/[-\u2010-\u2015]/.test(s), false, s);
});

await t("summary counts mismatch and names submitted and truncated", () => {
  const { refCheckSummary } = loadRefCheck();
  const s = refCheckSummary({ mismatch: 2, none: 58 }, 60, 80, 20);
  assert.match(s, /Checked 60 references\./);
  assert.match(s, /2 do not match the reference they sit under\./);
  assert.match(s, /You pasted 80 references\./);
  assert.match(s, /20 were not checked/);
  assert.equal(/[-\u2010-\u2015]/.test(s), false, s);
});

await t("summary stays as today when nothing was truncated and nothing mismatched", () => {
  const { refCheckSummary } = loadRefCheck();
  const s = refCheckSummary({ none: 3 }, 3, 3, 0);
  assert.equal(s, "Checked 3 references. 3 with no editorial notices found.");
  const one = refCheckSummary({ mismatch: 1 }, 1, 1, 0);
  assert.match(one, /1 does not match the reference it sits under\./);
});

await t("CSV export carries the mismatch fields", () => {
  const { refCheckReportCSV } = loadRefCheck();
  const csv = refCheckReportCSV([
    { status: "mismatch", doi: "10.1234/x", mismatch: ["title", "year"],
      meta: { title: "Soil fungi", authors: "Lee", journal: "Soil", year: 2021 }, verdict: {} },
    { status: "none", doi: "10.1234/y", meta: { title: "Fine", authors: "Kim", journal: "J", year: 2020 }, verdict: {} },
  ]);
  const lines = csv.split("\n");
  assert.match(lines[0], /mismatch/);
  assert.match(lines[1], /Does not match the reference/);
  assert.match(lines[1], /title; year/);
  assert.equal(lines[2].endsWith('""'), true);
});

await t("the view stores submitted and truncated and hands them to the summary", () => {
  assert.match(src, /setSubmitted\(/);
  assert.match(src, /setTruncated\(/);
  assert.match(src, /refCheckSummary\(counts, results\.length, submitted, truncated\)/);
});

await t("the status line renders the mismatch wording", () => {
  const body = sliceDecl("function RefCheckStatusLine");
  assert.match(body, /status === "mismatch"/);
  assert.match(body, /refCheckMismatchText\(row\)/);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

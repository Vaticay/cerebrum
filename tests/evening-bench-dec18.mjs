/**
 * Evening wave Dec 18 2026, lane C pins: Bench cross tab merge,
 * Bench sitting as a Nova learning day, examined count agreement.
 * Run with: node tests/evening-bench-dec18.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fn = await import(join(root, "src/fieldNotes.js"));
const bench = await import(join(root, "src/bench.js"));
const viewSrc = readFileSync(join(root, "src/FieldNotesView.jsx"), "utf8");
const entries = fn.fieldNoteEntries();
const NOW = new Date(2026, 11, 18, 15, 0, 0).getTime();
const DAY = 86400000;

let passed = 0;
const failures = [];
async function test(name, f) {
  try { await f(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}
function group(name) { console.log(`\n${name}`); }

group("M2: two tabs merge by entry, a clear is not resurrected");
await test("session merge keeps the other tab entry and adds only its own", () => {
  const stored = bench.mergeSessionRecord({}, "e1", { answeredAt: NOW, correct: true }, NOW);
  const merged = bench.mergeSessionRecord(stored, "e2", { answeredAt: NOW, correct: false }, NOW);
  assert.equal(merged.e1.correct, true);
  assert.equal(merged.e2.correct, false);
});
await test("session merge onto a cleared store writes only the new answer", () => {
  const cleared = {};
  const merged = bench.mergeSessionRecord(cleared, "e2", { answeredAt: NOW, correct: true }, NOW);
  assert.deepEqual(Object.keys(merged), ["e2"]);
});
await test("first answer of the day stands against a stale tab retry", () => {
  const stored = { e1: { answeredAt: NOW - 3600000, correct: false, openedAt: NOW - 7200000 } };
  const merged = bench.mergeSessionRecord(stored, "e1", { answeredAt: NOW, correct: true }, NOW);
  assert.equal(merged.e1.correct, false);
  assert.equal(merged.e1.answeredAt, NOW - 3600000);
  const nextDay = bench.mergeSessionRecord(stored, "e1", { answeredAt: NOW + DAY, correct: true }, NOW + DAY);
  assert.equal(nextDay.e1.correct, true);
});
await test("opened stamp keeps the earliest held stamp", () => {
  const stored = { e1: { openedAt: NOW - DAY } };
  const merged = bench.mergeSessionRecord(stored, "e1", { openedAt: NOW }, NOW);
  assert.equal(merged.e1.openedAt, NOW - DAY);
});
await test("read marks and days merge by value onto the fresh store", () => {
  assert.deepEqual(fn.mergeStringStore(["e1"], ["e2"]), ["e1", "e2"]);
  assert.deepEqual(fn.mergeStringStore(["2026-12-18"], ["2026-12-18"]), ["2026-12-18"]);
  assert.deepEqual(fn.mergeStringStore([], ["e2"]), ["e2"], "cleared store gains only the new mark");
  assert.deepEqual(fn.mergeStringStore("junk", ["e2", 7, ""]), ["e2"]);
  assert.deepEqual(fn.mergeStringStore(["e1", "e1", 3], []), ["e1"]);
});
await test("review write merges onto fresh state and counts from fresh state", () => {
  const stored = fn.scheduleEntryReview({}, "e1", true, NOW - DAY);
  const first = fn.applyEntryReview(stored, "e2", false, NOW);
  assert.equal(first.counts, true);
  assert.ok(first.state.e1, "other tab review entry lost");
  assert.ok(first.state.e2);
  const retry = fn.applyEntryReview(first.state, "e2", true, NOW + 1000);
  assert.equal(retry.counts, false, "same window retry counted");
  assert.equal(retry.state, first.state, "uncounted retry rewrote the store");
  const afterClear = fn.applyEntryReview({}, "e2", true, NOW);
  assert.deepEqual(Object.keys(afterClear.state), ["e2"]);
});
await test("the view rereads each store inside its write and listens for storage", () => {
  assert.match(viewSrc, /addEventListener\("storage"/);
  assert.match(viewSrc, /removeEventListener\("storage"/);
  assert.match(viewSrc, /mergeSessionRecord\(loadObject\(BENCH_SESSIONS_KEY\)/);
  assert.match(viewSrc, /mergeStringStore\(loadArray\(FN_READ_KEY, true\)/);
  assert.match(viewSrc, /mergeStringStore\(loadArray\(FN_DAYS_KEY, true\)/);
  assert.match(viewSrc, /applyEntryReview\(loadObject\(FN_REVIEW_KEY\)/);
  assert.doesNotMatch(viewSrc, /makeSessionRecord\(prev/);
});

group("M4: a finished Bench sitting counts as a Nova learning day");
await test("the view imports and calls recordNovaLearningDay in answer", () => {
  assert.match(viewSrc, /recordNovaLearningDay[^}]*\} from "\.\/LearnView\.jsx"/);
  const answerBody = viewSrc.slice(viewSrc.indexOf("const answer ="), viewSrc.indexOf("const serif ="));
  assert.match(answerBody, /recordNovaLearningDay\(\)/);
});

group("L2: examined counts and card status agree, titles stay speakable");
await test("examined is session answers union read marks, in one derivation", () => {
  const sessions = { e1: { answeredAt: NOW, correct: true }, e2: { openedAt: NOW }, junk: "x" };
  const examined = fn.examinedEntryIds(["e3", "e3", 4], sessions);
  assert.deepEqual([...examined].sort(), ["e1", "e3"]);
  assert.equal(fn.entryExamined("e1", [], sessions), true);
  assert.equal(fn.entryExamined("e2", [], sessions), false, "opened alone counted as examined");
  assert.equal(fn.entryExamined("e3", ["e3"], {}), true);
});
await test("thread progress counts a session answer with no read mark", () => {
  const thread = fn.FIELD_NOTE_THREADS[0];
  const ids = thread.entries.map((e) => e.id);
  const sessions = Object.fromEntries(ids.map((id) => [id, { answeredAt: NOW, correct: true }]));
  const prog = fn.threadProgress(thread, [], sessions);
  assert.equal(prog.done, ids.length);
  assert.equal(prog.complete, true, "shelf never lands for a session only record");
  const mixed = fn.threadProgress(thread, [ids[0]], { [ids[1]]: { answeredAt: NOW } });
  assert.equal(mixed.done, 2);
});
await test("benchFacts read count drops ghost ids and counts session answers", () => {
  const facts = bench.benchFacts({
    saved: [], history: [], readIds: ["ghost_one", "ghost_two"],
    reviewState: {}, sessions: {}, entries, lastVisitMs: 0, nowMs: NOW,
  });
  assert.equal(facts.readCount, 0, "ghost read ids counted");
  const real = bench.benchFacts({
    saved: [], history: [], readIds: [entries[0].id, "ghost"],
    reviewState: {}, sessions: { [entries[1].id]: { answeredAt: NOW, correct: true } },
    entries, lastVisitMs: 0, nowMs: NOW,
  });
  assert.equal(real.readCount, 2);
});
await test("the bench note card and shelf read the same derivation", () => {
  assert.match(viewSrc, /threadProgress\(t, readIds, sessions\)/);
  assert.match(viewSrc, /entryExamined\(entry\.id, readIds, sessions\)/);
  assert.doesNotMatch(viewSrc, /Read · one question answered/);
});
await test("a huge saved title cannot produce a huge opening line", () => {
  const huge = "word ".repeat(1000).trim();
  const facts = bench.benchFacts({
    saved: [{ title: huge, savedAt: NOW }], history: [], readIds: [],
    reviewState: {}, sessions: {}, entries, lastVisitMs: NOW - DAY, nowMs: NOW,
  });
  assert.ok(facts.newestSavedTitle.length <= 161, "title kept at " + facts.newestSavedTitle.length);
  for (const line of bench.benchOpeningLines(facts)) assert.ok(line.length <= 220, "opening line " + line.length);
  const direct = bench.benchOpeningLines({ ...facts, newestSavedTitle: huge, newSavedCount: 1 });
  for (const line of direct) assert.ok(line.length <= 220, "opening line from raw facts " + line.length);
});
await test("a normal saved title stays whole in her opening", () => {
  const title = "How deep sleep files the day and why the ledger matters for memory";
  const facts = bench.benchFacts({
    saved: [{ title, savedAt: NOW }], history: [], readIds: [],
    reviewState: {}, sessions: {}, entries, lastVisitMs: NOW - DAY, nowMs: NOW,
  });
  assert.equal(facts.newestSavedTitle, title);
  assert.ok(bench.benchOpeningLines(facts).some((l) => l.includes(title)));
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

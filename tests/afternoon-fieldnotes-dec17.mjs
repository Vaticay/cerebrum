/**
 * Afternoon wave Dec 17 2026, lane C pins: Field Notes and Bench.
 * Lane F items 5 marks half, 6, 9, 12, and the three 15 items
 * that live in fieldNotes, FieldNotesView, and bench.
 * Run with: node tests/afternoon-fieldnotes-dec17.mjs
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
const NOW = Date.UTC(2026, 11, 17, 15, 0, 0);
const DAY = 86400000;

let passed = 0;
const failures = [];
async function test(name, f) {
  try { await f(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}
function group(name) { console.log(`\n${name}`); }

group("Item 5: generic marks never fire, true matches still do");
await test("generic topic words earn no notebook line", () => {
  for (const text of [
    "What does this study question show?",
    "Food prices rose in the city this year",
    "How do I learn science from evidence",
    "A research paper with data and results",
    "This method and analysis of the findings",
  ]) assert.equal(fn.notebookLineFor(text), null, text);
});
await test("a paper whose abstract only says study gets no note", () => {
  assert.equal(fn.paperHasNote({ title: "Quantum dots", abstract: "This study measured efficiency" }), null);
  assert.equal(fn.paperHasNote({ title: "Food prices and city budgets" }), null);
});
await test("the less suffix form does not match the mark it reverses", () => {
  assert.equal(fn.notebookLineFor("A gutless decision by the committee"), null);
  assert.equal(fn.notebookLineFor("A sleepless night before the exam"), null);
  assert.equal(fn.notebookLineFor("Dreamless rest after the long shift"), null);
});
await test("a generic mark listed on an entry is ignored by the matcher", () => {
  const fake = { id: "fake", marks: ["study", "science"] };
  assert.equal(fn.textMatchesEntry("a study of science", fake), false);
});
await test("true topic matches still earn their line and paper mark", () => {
  assert.ok(fn.notebookLineFor("why do bees navigate by the sun").entryId.startsWith("bees"));
  assert.equal(fn.notebookLineFor("how does deep sleep file memory").entryId, "sleep_files_the_day");
  assert.equal(fn.notebookLineFor("the gut immune border and fibre").entryId.startsWith("gut"), true);
  assert.equal(fn.notebookLineFor("why replication matters").entryId, "science_one_result_rumor");
  assert.equal(fn.notebookLineFor("what makes a claim testable").entryId, "science_answerable_question");
  assert.equal(fn.paperHasNote({ title: "Sleep and memory consolidation in adolescents" }).threadTitle, "Sleep and Memory");
  assert.equal(fn.paperHasNote({ title: "Replication of a plant growth result" }).id, "science_one_result_rumor");
});
await test("no shipped entry carries a generic mark", () => {
  for (const e of entries) for (const m of e.marks) assert.ok(!fn.GENERIC_MARKS.has(m), e.id + " mark " + m);
});
await test("the view accepts initialEntryId, consumed once, unknown id home", () => {
  assert.ok(viewSrc.includes("initialEntryId"), "prop missing");
  assert.ok(/entries\.some\(\(e\) => e\.id === initialEntryId\)/.test(viewSrc), "unknown id is not checked against entries");
  assert.ok(viewSrc.includes("initialConsumed"), "prop is not consumed once");
  assert.ok(viewSrc.includes('{ name: "home" }'), "home fallback missing");
});

group("Item 6: the review ladder cannot be farmed in one sitting");
await test("only the first answer in a due window counts", () => {
  assert.equal(fn.shouldScheduleEntryReview({}, "e1", NOW), true, "no record counts");
  const s1 = fn.scheduleEntryReview({}, "e1", true, NOW);
  assert.equal(fn.shouldScheduleEntryReview(s1, "e1", NOW), false, "same sitting retry must not count");
  assert.equal(fn.shouldScheduleEntryReview(s1, "e1", NOW + 2 * DAY), false, "not yet due must not count");
  assert.equal(fn.shouldScheduleEntryReview(s1, "e1", NOW + 3 * DAY), true, "due again counts");
  const wrong = fn.scheduleEntryReview({}, "e1", false, NOW);
  assert.equal(fn.shouldScheduleEntryReview(wrong, "e1", NOW), false, "a wrong answer cannot be undone at once");
});
await test("six immediate answers through the gate move the ladder once", () => {
  let state = {};
  for (let i = 0; i < 6; i++) {
    if (fn.shouldScheduleEntryReview(state, "e1", NOW)) state = fn.scheduleEntryReview(state, "e1", true, NOW);
  }
  assert.equal(state.e1.attempts, 1);
  assert.equal(state.e1.dueAt, NOW + 3 * DAY);
});
await test("the view gates scheduling and keeps the first outcome of the day", () => {
  // Evening wave Dec 18 (M2): the gate and the first outcome rule
  // now run against the fresh store inside applyEntryReview and
  // mergeSessionRecord, so a stale tab cannot overwrite the other
  // tab. Behavior is pinned in evening-bench-dec18.
  assert.ok(viewSrc.includes("applyEntryReview(loadObject(FN_REVIEW_KEY), entry.id, correct, now)"), "answer does not gate scheduling against the fresh store");
  assert.ok(viewSrc.includes("mergeSessionRecord(loadObject(BENCH_SESSIONS_KEY), id, patch, Date.now())"), "first outcome of the day is not kept against the fresh store");
  assert.ok(viewSrc.includes("The ladder already has today covered."), "uncounted answer still claims the ladder recorded it");
});
await test("sameCalendarDay reads calendar days and refuses garbage", () => {
  assert.equal(fn.sameCalendarDay(NOW, NOW + 3600000), true);
  assert.equal(fn.sameCalendarDay(NOW, NOW + DAY), false);
  assert.equal(fn.sameCalendarDay("junk", NOW), false);
  assert.equal(fn.sameCalendarDay(null, NOW), false);
});

group("Item 9: corrupt Bench state degrades instead of crashing or losing reviews");
await test("scheduleEntryReview clamps step and attempts to sane integers", () => {
  const neg = fn.scheduleEntryReview({ x: { step: -5, attempts: 2 } }, "x", true, NOW);
  assert.ok(neg.x.step >= 0 && Number.isFinite(neg.x.dueAt), JSON.stringify(neg));
  const missing = fn.scheduleEntryReview({ x: { step: 1 } }, "x", true, NOW);
  assert.equal(missing.x.attempts, 1);
  const strings = fn.scheduleEntryReview({ x: { step: "2", attempts: "3" } }, "x", true, NOW);
  assert.equal(strings.x.step, 3);
  assert.equal(strings.x.attempts, 4);
  const huge = fn.scheduleEntryReview({ x: { step: 99, attempts: 1e12 } }, "x", true, NOW);
  assert.ok(huge.x.step <= fn.ENTRY_REVIEW_STEPS_DAYS.length - 1);
  assert.ok(huge.x.attempts <= 1000001);
  const frac = fn.scheduleEntryReview({ x: { step: 1.9, attempts: 2.9 } }, "x", false, NOW);
  assert.equal(frac.x.step, 0);
  assert.equal(frac.x.attempts, 3);
});
await test("scheduleEntryReview survives corrupt state and clock shapes", () => {
  for (const state of [null, 42, "junk", [], { x: null }, { x: "junk" }, { x: [1] }]) {
    const out = fn.scheduleEntryReview(state, "x", true, NOW);
    assert.ok(Number.isFinite(out.x.dueAt), JSON.stringify(state));
  }
  assert.ok(Number.isFinite(fn.scheduleEntryReview({}, "x", true, NaN).x.dueAt));
});
await test("a NaN dueAt review surfaces instead of being lost", () => {
  const due = fn.dueEntryReviews({ [entries[0].id]: { step: 0, attempts: 1, dueAt: NaN } }, entries, NOW);
  assert.equal(due.length, 1);
  assert.equal(due[0].entry.id, entries[0].id);
  const missing = fn.dueEntryReviews({ [entries[0].id]: { step: "junk", attempts: "junk" } }, entries, NOW);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].record.step, 0);
  assert.equal(missing[0].record.attempts, 0);
});
await test("dueEntryReviews survives corrupt containers and sorts most overdue first", () => {
  assert.deepEqual(fn.dueEntryReviews(null, entries, NOW), []);
  assert.deepEqual(fn.dueEntryReviews([], entries, NOW), []);
  assert.deepEqual(fn.dueEntryReviews({ [entries[0].id]: "junk" }, entries, NOW), []);
  assert.deepEqual(fn.dueEntryReviews({}, null, NOW), []);
  const state = {
    [entries[0].id]: { step: 0, attempts: 1, dueAt: NOW - DAY },
    [entries[1].id]: { step: 0, attempts: 1, dueAt: NOW - 5 * DAY },
    [entries[2].id]: { step: 0, attempts: 1, dueAt: NOW + DAY },
  };
  const due = fn.dueEntryReviews(state, entries, NOW);
  assert.deepEqual(due.map((d) => d.entry.id), [entries[1].id, entries[0].id]);
});
await test("the view shape checks every loaded store and the unused streak is gone", () => {
  assert.ok(viewSrc.includes("loadArray(FN_READ_KEY, true)"), "read ids not shape checked");
  assert.ok(viewSrc.includes("loadArray(FN_DAYS_KEY, true)"), "days not shape checked");
  assert.ok(viewSrc.includes("loadObject(FN_REVIEW_KEY)"), "reviews not shape checked");
  assert.ok(viewSrc.includes("loadObject(BENCH_SESSIONS_KEY)"), "sessions not shape checked");
  assert.ok(!viewSrc.includes("const streak"), "unused streak memo is back");
});
await test("makeSessionRecord survives corrupt stored sessions", () => {
  assert.equal(bench.makeSessionRecord(null, "e1", { openedAt: 5 }, 5).e1.openedAt, 5);
  assert.equal(bench.makeSessionRecord({ e1: "junk" }, "e1", { openedAt: 5 }, 5).e1.openedAt, 5);
  assert.equal(bench.makeSessionRecord([], "e1", { openedAt: 5 }, 5).e1.openedAt, 5);
});

group("Item 12: offline is worded as offline, reviews only when due");
await test("fleet down with nothing due promises no reviews", () => {
  const nb = fn.notebookForFleet({ fleetUp: false, entries, reviewState: {}, now: NOW });
  assert.equal(nb.paused, true);
  assert.ok(!/reviews are ready/i.test(nb.notice), nb.notice);
});
await test("fleet down with a due review keeps the fleet line", () => {
  const s = fn.scheduleEntryReview({}, entries[0].id, false, NOW - 2 * DAY);
  const nb = fn.notebookForFleet({ fleetUp: false, entries, reviewState: s, now: NOW });
  assert.equal(nb.notice, fn.FLEET_DOWN_LINE);
  assert.equal(nb.reviews.length, 1);
});
await test("offline is never reported as the fleet sulking", () => {
  const none = fn.notebookForFleet({ offline: true, entries, reviewState: {}, now: NOW });
  assert.match(none.notice, /offline/i);
  assert.ok(!/fleet/i.test(none.notice), none.notice);
  assert.ok(!/reviews are ready/i.test(none.notice), none.notice);
  const s = fn.scheduleEntryReview({}, entries[0].id, false, NOW - 2 * DAY);
  const some = fn.notebookForFleet({ offline: true, entries, reviewState: s, now: NOW });
  assert.match(some.notice, /offline/i);
  assert.match(some.notice, /reviews are ready/i);
});
await test("the caller passes offline, not fleet state", () => {
  assert.ok(viewSrc.includes("offline: !online"), "caller still conflates offline with fleet");
  assert.ok(!viewSrc.includes("fleetUp: online"), "caller still conflates offline with fleet");
});
await test("notice copy carries no dash characters", () => {
  for (const line of [fn.FLEET_DOWN_LINE, fn.FLEET_DOWN_NO_REVIEWS_LINE, fn.OFFLINE_LINE, fn.OFFLINE_REVIEWS_LINE]) {
    assert.ok(!/[-–—]/.test(line), line);
  }
});

group("Item 15: bench specimen, opened credit, entry validator");
await test("the most overdue due review is the bench specimen", () => {
  const newer = entries[0];
  const older = entries[5];
  const facts = bench.benchFacts({
    saved: [], history: [], readIds: [], entries, lastVisitMs: 0, nowMs: NOW,
    reviewState: {
      [newer.id]: { step: 0, attempts: 1, dueAt: NOW - 1000 },
      [older.id]: { step: 0, attempts: 1, dueAt: NOW - 9 * DAY },
    },
  });
  assert.equal(facts.onBench.id, older.id);
  assert.equal(facts.onBenchWhy, "review");
  assert.equal(facts.dueCount, 2);
});
await test("a corrupt due stamp still puts its specimen on the bench", () => {
  const facts = bench.benchFacts({
    saved: [], history: [], readIds: [], entries, lastVisitMs: 0, nowMs: NOW,
    reviewState: { [entries[3].id]: { step: 0, attempts: 1, dueAt: NaN } },
  });
  assert.equal(facts.onBench.id, entries[3].id);
  assert.equal(facts.dueCount, 1);
});
await test("opened but unanswered is credited in the label and the unread pick", () => {
  assert.ok(/rec && rec\.openedAt \? "Opened/.test(viewSrc), "label ignores openedAt");
  const facts = bench.benchFacts({
    saved: [], history: [], readIds: [], reviewState: {}, entries, lastVisitMs: 0, nowMs: NOW,
    sessions: { [entries[0].id]: { openedAt: NOW - 1000 } },
  });
  assert.notEqual(facts.onBench.id, entries[0].id, "opened entry offered again as unread");
  assert.equal(facts.onBenchWhy, "unread");
  const corrupt = bench.benchFacts({
    saved: [], history: [], readIds: [], reviewState: "junk", sessions: "junk", entries: "junk", lastVisitMs: 0, nowMs: NOW,
  });
  assert.equal(corrupt.onBench, null);
});
await test("the validator refuses a fractional correct, feedback dash, missing id, marks, prompt", () => {
  const good = entries[0];
  const clone = (patch) => ({ ...good, ...patch, question: { ...good.question, ...(patch.question || {}) } });
  assert.ok(fn.entryProblem(clone({ question: { correct: 0.5 } })).length > 0, "correct 0.5 accepted");
  assert.ok(fn.entryProblem(clone({ question: { feedback: good.question.feedback + " A well-known extra sentence to teach with." } })).some((p) => /dash/.test(p)), "feedback dash accepted");
  assert.ok(fn.entryProblem(clone({ id: undefined })).some((p) => /id/.test(p)), "missing id accepted");
  assert.ok(fn.entryProblem(clone({ id: "  " })).some((p) => /id/.test(p)), "blank id accepted");
  assert.ok(fn.entryProblem(clone({ marks: undefined })).some((p) => /marks/.test(p)), "missing marks accepted");
  assert.ok(fn.entryProblem(clone({ marks: [] })).some((p) => /marks/.test(p)), "empty marks accepted");
  assert.ok(fn.entryProblem(clone({ marks: ["study", "science"] })).some((p) => /generic/.test(p)), "all generic marks accepted");
  assert.ok(fn.entryProblem(clone({ question: { prompt: "" } })).some((p) => /prompt/.test(p)), "empty prompt accepted");
  assert.ok(fn.entryProblem(clone({ question: { prompt: undefined } })).some((p) => /prompt/.test(p)), "missing prompt accepted");
});
await test("the shipped ten entries still validate clean", () => {
  const v = fn.validateFieldNotes();
  assert.equal(v.ok, true, JSON.stringify(v.problems));
  assert.equal(v.entryCount, 10);
  assert.equal(v.threadCount, 4);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

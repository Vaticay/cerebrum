import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");
const flow = readFileSync(join(root, "src/flowcharts.jsx"), "utf8");
const deskHome = readFileSync(join(root, "src/desk/DeskHome.jsx"), "utf8");
const away = await import(join(root, "src/desk/awayChanges.js"));
const fc = await import(join(root, "src/fcLabel.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failures.push(name); console.log(`  FAIL ${name}: ${e.message}`); }
}

/* Item 3, High. A related chip, suggestion, SelectionAsk, or
   Trending ask tapped while a search runs used to hit the busy
   guard in ask and vanish in silence. The guard itself must
   queue questions in order and name them (Lane C, Dec 29: a
   second rapid follow up queues behind the first),
   so every caller inherits the honest path. */
await test("ask queues while busy instead of dropping the tap", () => {
  assert.ok(!app.includes("    if (busy) return;\n    /* A question handed in whole"),
    "bare busy return still drops the question");
  assert.ok(app.includes("pendingDeskAskRef.current.push({ q: question, opts })"),
    "busy ask does not queue the question with its options");
  assert.ok(app.includes("pendingDeskAskRef.current.shift()"),
    "queued questions do not run oldest first");
  assert.ok(app.includes("Your next question is waiting."),
    "queued note does not name the waiting question in plain words");
});

await test("leaving the thread clears the queued question", () => {
  const clear = "pendingDeskAskRef.current = []; setQueuedDeskQuestion(\"\");";
  assert.ok(app.split(clear).length >= 3,
    "newSession and openHistoryItem must both clear the queue");
});

/* Item 4. The Desk away stamp advanced on mount before account
   saved papers merged, so a paper arriving seconds later was
   never checked and its news was skipped for good. Checking is
   per DOI now: a DOI first seen on this device fetches from
   when the work was held. */
await test("away check is per DOI and a late account paper keeps its news", () => {
  assert.equal(typeof away.planAwayCheck, "function", "planAwayCheck missing");
  assert.equal(typeof away.applyAwayCheck, "function", "applyAwayCheck missing");
  const now = 10000000;
  const local = [{ doi: "10.1000/local", title: "Local", savedAt: 1000 }];
  const account = { doi: "10.1000/account", title: "Account", savedAt: 2000 };
  /* Legacy store, Desk mounts with only the local paper. */
  let store = { lastVisitMs: 5000000, seenIds: [] };
  let plan = away.planAwayCheck(store, null, local, now);
  assert.equal(plan.sinceByDoi["10.1000/local"], 5000000,
    "legacy DOI keeps the old visit boundary, no flood of old news");
  store = away.applyAwayCheck(store, plan, [], now);
  assert.equal(store.checkedDois["10.1000/local"], now);
  /* Account paper merges in after the stamp advanced. */
  plan = away.planAwayCheck(store, null, [...local, account], now + 5000);
  assert.equal(plan.sinceByDoi["10.1000/account"], 2000,
    "first seen DOI fetches from when it was saved, not the advanced stamp");
  const events = [
    { id: 1, doi: "10.1000/account", changedAt: 3000000 },
    { id: 2, doi: "10.1000/account", changedAt: 1500 },
    { id: 3, doi: "10.1000/local", changedAt: 6000000 },
  ];
  const kept = away.filterAwayEvents(events, plan.sinceByDoi).map((e) => e.id);
  assert.deepEqual(kept, [1], "events before the paper was held stay out, checked DOI stays checked");
});

await test("away first visit stamps silently and seeds present DOIs", () => {
  const now = 9000000;
  const saved = [{ doi: "10.1000/a", title: "A", savedAt: 1000 }];
  const plan = away.planAwayCheck({ lastVisitMs: 0, seenIds: [] }, null, saved, now);
  assert.deepEqual(plan.dois, [], "first visit fetches nothing");
  const store = away.applyAwayCheck({ lastVisitMs: 0, seenIds: [] }, plan, [], now);
  assert.equal(store.lastVisitMs, now);
  assert.equal(store.checkedDois["10.1000/a"], now);
  assert.ok(deskHome.includes("heldSignature") || deskHome.includes("signature"),
    "DeskHome does not recheck when the held set changes after mount");
});

/* Item 6. The sentence picker offered the sentence the one
   drafted step already came from. */
await test("sentence picker seeds used from drafted steps", () => {
  assert.equal(typeof fc.fcUsedSentenceIndexes, "function", "fcUsedSentenceIndexes missing");
  const sentences = [
    { text: "Water enters the root hairs", cites: [] },
    { text: "Water rises through the stem", cites: [] },
  ];
  const steps = [{ label: "Water enters root hairs", detail: "Water enters the root hairs" }];
  assert.deepEqual(fc.fcUsedSentenceIndexes(sentences, steps), [0]);
  assert.deepEqual(fc.fcUsedSentenceIndexes(sentences, [{ label: "Water rises through the stem", detail: "" }]), [1]);
  assert.ok(flow.includes("fcUsedSentenceIndexes"), "studio does not seed the picker");
});

/* Items 6 and 7. Undo lost the picker and read saved work as
   unsaved after a load, because snapshots carried neither the
   extract note nor the saved baseline. */
await test("history snapshots carry the picker and the baseline", () => {
  const snapNow = flow.slice(flow.indexOf("const snapNow"), flow.indexOf("const pushHistory"));
  assert.ok(snapNow.includes("extractNote"),
    "snapNow does not carry the extract note");
  assert.ok(snapNow.includes("baseline: baselineRef.current"),
    "snapNow does not carry the saved baseline");
  assert.ok(flow.includes("setExtractNote(snap.extractNote || null)"),
    "restoreSnap still clears the picker");
  assert.ok(flow.includes("baselineRef.current = snap.baseline"),
    "restoreSnap does not restore the baseline");
});

/* Item 5. Empty Diagram studio at phone width showed title,
   arrange, export, save, quota, and four start choices, with no
   canvas and no step input in the first screen. */
await test("empty studio leads with steps and hides finish and quota", () => {
  assert.ok(flow.includes("const studioEmpty = steps.length === 0;"), "no empty studio state");
  assert.ok(flow.includes("{!studioEmpty && (") && flow.includes("quotaLine"),
    "quota still shows before a step exists");
  assert.ok(flow.includes("order: studioEmpty ? 2 : 1"),
    "main area does not lead while the studio is empty");
  assert.ok(flow.includes("order: studioEmpty ? 3 : 2"),
    "start choices do not wait below the steps while empty");
});

/* Item 8. A hash view link pasted into an open tab did nothing. */
await test("hash view links work in an open tab", () => {
  assert.ok(app.includes("window.addEventListener(\"hashchange\", onHashView)"),
    "no hashchange listener routes the view");
  assert.ok(app.includes("viewFromHash(window.location.hash)"),
    "listener does not read the hash view");
});

/* Item 9. Consent version line hid below the fold and the
   unchecked box read as already checked. */
await test("consent version line sits with the buttons", () => {
  const versionAt = app.indexOf("You must be 13 or older");
  const agreeAt = app.indexOf("Agree and continue");
  assert.ok(versionAt > 0 && agreeAt > 0 && versionAt < agreeAt,
    "version line still sits below the agree row");
  assert.ok(app.includes("colorScheme: P.dark ? \"dark\" : \"light\""),
    "checkbox does not follow the theme");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

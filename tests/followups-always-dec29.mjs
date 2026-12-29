/**
 * Follow ups always work (2026-12-29, Lane C).
 *
 * Dusty: answers and follow ups always work, stop no AI could
 * respond. Plain mismatched phrasings, several per case, against
 * the deterministic thread resolver plus source pins for the
 * client payload, the queue, and the server rewrite path. A
 * dependent turn must search a rewritten form carrying the
 * thread topic and the new angle, never its bare fragment. A
 * new substance that changes topic must search its own subject
 * with no thread topic dragged in.
 *
 * Run with: node tests/followups-always-dec29.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { resolveThreadContext, threadPromptBlock } = await import(
  join(root, "functions/lib/threadContext.js")
);
const searchSrc = readFileSync(join(root, "functions/api/search.js"), "utf8");
const appSrc = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failures.push(name); console.log(`  FAIL ${name}: ${e.message}`); }
}

const MEL = [
  { role: "user", content: "does melatonin actually help you fall asleep faster or is it just a placebo thing" },
  { role: "assistant",
    content: "Melatonin can shorten the time to fall asleep a little in some trials [1]. The effect varies with timing [2].",
    sources: [
      { title: "Melatonin for sleep onset in adults randomized trial", doi: "10.1000/a" },
      { title: "Melatonin timing and circadian sleep disorders review", doi: "10.1000/b" },
    ] },
];
const MIRROR = [
  { role: "user", content: "why does my bathroom mirror fog up when i shower" },
  { role: "assistant",
    content: "Warm moist air condenses on the cooler glass [1]. The film scatters light [2].",
    sources: [
      { title: "Condensation on bathroom mirrors", doi: "10.1000/c" },
      { title: "Dew point and surface condensation", doi: "10.1000/d" },
    ] },
];

function dependentOn(history, q, topicWord, angleWord) {
  const t = resolveThreadContext(q, history);
  assert.equal(t.dependent, true, `"${q}" read as ${t.reason}, searched bare as "${t.searchQuery}"`);
  assert.ok(t.searchQuery.toLowerCase().includes(topicWord),
    `"${q}" search form "${t.searchQuery}" lost the thread topic ${topicWord}`);
  if (angleWord) assert.ok(t.searchQuery.toLowerCase().includes(angleWord),
    `"${q}" search form "${t.searchQuery}" lost the new angle ${angleWord}`);
  assert.ok(t.standaloneQuestion.includes(q), "standalone form lost the follow up as asked");
  return t;
}
function staysNew(history, q, bannedWord) {
  const t = resolveThreadContext(q, history);
  assert.equal(t.dependent, false, `"${q}" was dragged onto the thread (${t.reason}), search "${t.searchQuery}"`);
  assert.ok(!t.searchQuery.toLowerCase().includes(bannedWord),
    `"${q}" search form "${t.searchQuery}" carries the old topic ${bannedWord}`);
  return t;
}

/* Case 1: melatonin, then what about in kids, several plain ways. */
for (const [q, angle] of [
  ["what about in kids", "kids"],
  ["does it work the same for my daughter who is eight", "daughter"],
  ["is it ok for children too", "children"],
  ["and for a teenager", "teenager"],
  ["my son is six, same thing or no", "son"],
]) {
  await test(`kids follow up carries melatonin: ${q}`, () => dependentOn(MEL, q, "melatonin", angle));
}

/* Case 2: pronoun follow ups. */
for (const [q, angle] of [
  ["does it wear off if you use it every night", "wear"],
  ["will it still help after a few months of taking it nightly", "months"],
  ["what happens when you stop taking it", "stop"],
  ["when should i take it then", null],
  ["is it better than magnesium", "magnesium"],
]) {
  await test(`pronoun follow up carries melatonin: ${q}`, () => dependentOn(MEL, q, "melatonin", angle));
}

/* Case 3: no pronoun follow ups, bare angle fragments. */
for (const [q, angle] of [
  ["every night for months, still good?", "months"],
  ["nightly for a whole winter, any downside", "nightly"],
  ["safe long term?", "safe"],
  ["any downside to nightly use", "nightly"],
  ["while pregnant", "pregnant"],
  ["twice a night ok", "twice"],
  ["with food or on an empty stomach", "food"],
]) {
  await test(`no pronoun fragment carries melatonin: ${q}`, () => dependentOn(MEL, q, "melatonin", angle));
}

/* Case 4: dosage style follow ups. Dependent, topic carried, and
 * the serving prompt must keep the answer to what the papers
 * studied, cited, with no personal directive. */
for (const [q, angle] of [
  ["how much should i take", null],
  ["how many milligrams is too many for a grown adult", "milligrams"],
  ["what amount do people usually take before bed", "amount"],
  ["how many mg should i take", "mg"],
  ["is 10 mg too much", "mg"],
  ["should i take 5 mg or 10 mg", "mg"],
  ["how much should i give my kid", "kid"],
]) {
  await test(`dosage follow up carries melatonin: ${q}`, () => {
    const t = dependentOn(MEL, q, "melatonin", angle);
    const block = threadPromptBlock(t, q);
    assert.match(block, /doses the papers/i, "prompt block has no dose safety line");
    assert.match(block, /do not tell/i, "prompt block does not bar a personal directive");
    assert.match(block, /cit/i, "prompt block does not demand citations for dose claims");
  });
}

/* Case 5: a new substance that changes topic stays new, and a
 * plain new question whose pronoun points inside its own
 * sentence is not dragged onto the thread. */
for (const q of [
  "what about magnesium glycinate for sleep",
  "what about valerian root, does that knock you out",
  "does chamomile tea help you sleep",
  "why do onions make your eyes water when you chop them",
  "why does chopping onions make them release that gas",
  "does exercise help you sleep better",
  "can dogs eat grapes",
]) {
  await test(`new topic stays new: ${q}`, () => staysNew(MEL, q, "melatonin"));
}
await test("switch wording keeps the thread for comparison", () => {
  dependentOn(MEL, "what about magnesium instead", "melatonin", "magnesium");
});

/* Case 6: follow up after an assembled or empty first answer.
 * The topic lives in the previous question and the cited shelf,
 * so dependence must not require a written first answer. */
const assembledFirst = [
  { role: "user", content: "why does my bathroom mirror fog up when i shower" },
  { role: "assistant",
    content: "This summary was assembled from the sources below. Warm moist air condenses on cooler glass [1].",
    sources: [{ title: "Condensation on bathroom mirrors", doi: "10.1000/c" }] },
];
const emptyFirst = [
  { role: "user", content: "does melatonin actually help you fall asleep faster" },
  { role: "assistant", content: "", sources: [] },
];
const noAnswerText = [
  { role: "user", content: "does melatonin actually help you fall asleep faster" },
  { role: "assistant", content: "No answer was assembled from the retrieved papers.", sources: [] },
];
await test("follow up after assembled first answer", () =>
  dependentOn(assembledFirst, "why does it clear from the middle first", "mirror", "clear"));
await test("follow up after empty first answer", () =>
  dependentOn(emptyFirst, "what about in kids", "melatonin", "kids"));
await test("dosage follow up after empty first answer", () =>
  dependentOn(emptyFirst, "how much should i take", "melatonin", null));
await test("follow up after no answer text first turn", () =>
  dependentOn(noAnswerText, "safe long term?", "melatonin", "safe"));
await test("mirror pronoun follow up still carries the mirror", () =>
  dependentOn(MIRROR, "does wiping it with a dry towel clear it faster", "mirror", "wiping"));

/* Case 7: rapid follow ups while searching queue in order, none
 * refused for arriving second, and the waiting note names them.
 * Source pins: the queue is a list, pushed to and shifted from. */
await test("queue holds more than one waiting question in order", () => {
  assert.ok(appSrc.includes("pendingDeskAskRef.current.push({ q: question, opts })"),
    "busy ask does not push onto a queue list");
  assert.ok(appSrc.includes("pendingDeskAskRef.current.shift()"),
    "queued dispatch does not take the oldest waiting question first");
  assert.ok(!appSrc.includes("One question is already waiting for this search to finish. Yours was not sent"),
    "second rapid follow up is still refused and lost");
  assert.ok(appSrc.includes("Your next question is waiting."),
    "waiting note copy missing");
});
await test("leaving the thread clears every queued question", () => {
  const clear = "pendingDeskAskRef.current = []; setQueuedDeskQuestion(\"\");";
  assert.ok(appSrc.split(clear).length >= 3,
    "newSession and openHistoryItem must both clear the whole queue");
});

/* Client payload and server rewrite pins: prior turns ride with
 * question, answer substance, and cited sources; the server
 * resolves the thread before any model leg, a dependent verdict
 * stands against a resolver new search reading, and the thread
 * block reaches the serving prompt. */
await test("client payload carries prior turns with sources", () => {
  assert.ok(appSrc.includes('prior.push({ role: "user", content: t.q })'),
    "prior user turns missing from the payload");
  assert.ok(appSrc.includes("sources: (t.sources || []).slice(0, 12)"),
    "cited shelf missing from the payload");
  assert.ok(appSrc.includes("history: prior"), "history missing from the search body");
});
await test("server resolves thread and the verdict stands", () => {
  assert.ok(searchSrc.includes("resolveThreadContext(query, body.history"),
    "server does not resolve the thread");
  assert.ok(searchSrc.includes("threadPromptBlock(threadContext, query)"),
    "thread block never reaches the serving prompt");
  assert.ok(searchSrc.includes('"new_search", "conversational", "meta_question"'),
    "resolver can still erase a dependent follow up");
});
await test("no dash characters in the new visible copy", () => {
  const note = appSrc.match(/Your next question is waiting[^<]*/);
  assert.ok(note, "waiting note not found");
  assert.ok(!/[-\u2010-\u2015]/.test(note[0].replace(/waiting\./, "waiting")),
    "dash in waiting note copy");
});

console.log(`\nfollowups always dec29: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

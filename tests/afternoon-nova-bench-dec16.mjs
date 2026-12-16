/**
 * Afternoon lane B, Dec 16 2026. Lane G items 3 and 5.
 *
 * Item 3: a queued Nova line that survives dismissal or a
 * context change was stranded, because speechAdvance returned
 * early with no current line and the hook clock only ran
 * while a line was current. The survivor must promote through
 * speechAdvance with the same staleness checks, and the hook
 * clock must run while the queue is non empty.
 *
 * Item 5: benchFacts matched entry marks by substring, so a
 * saved title about gutter cleaning put the bees specimen on
 * the bench (bee inside been, gut inside gutter). The bench
 * must reuse the whole word matching fieldNotes already uses,
 * while true matches (bee, bees, learning) keep working.
 *
 * NovaSpeech arbitration is extracted by AST and run in a
 * bare VM, the pattern tests/nova-speech.mjs uses. Bench and
 * fieldNotes are imported for real. No DOM, no network.
 * Run with: node tests/afternoon-nova-bench-dec16.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const bench = await import(join(root, "src/bench.js"));
const fn = await import(join(root, "src/fieldNotes.js"));

let passed = 0;
const failures = [];
async function test(name, f) {
  try { await f(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}
function group(name) { console.log(`\n${name}`); }

/* Extract the pure speech layer from src/NovaSpeech.jsx. */
const speechSrc = readFileSync(join(root, "src/NovaSpeech.jsx"), "utf8");
const speechAst = parse(speechSrc, { sourceType: "module", plugins: ["jsx"] });
const WANTED = [
  "SPEECH_PRIORITY", "SPEECH_CAUSED_SOURCES", "SPEECH_MIN_GAP_MS", "SPEECH_QUEUE_MAX",
  "SPEECH_DISPLAY_BASE_MS", "SPEECH_READ_MS_PER_CHAR", "SPEECH_DISPLAY_MIN_MS", "SPEECH_DISPLAY_MAX_MS",
  "SPEECH_SPEAK_MS_PER_CHAR", "SPEECH_BURST_MIN_MS", "SPEECH_BURST_MAX_MS",
  "SPEECH_PAUSE_CLAUSE_MS", "SPEECH_PAUSE_SENTENCE_MS", "SPEECH_PAUSE_BREATH_MS", "SPEECH_TAIL_MS",
  "SPEECH_CADENCE_MIN", "SPEECH_CADENCE_MAX", "SPEECH_PAUSE_PUNCH_MS", "SPEECH_PUNCH_MAX_CHARS",
  "SPEECH_EXCITED_MIN_CHARS", "SPEECH_EXCITED_FACTOR", "speechCadenceFor",
  "speechSourceForCategory", "speechDurationFor", "speechPlanFor", "speechTalkingAt", "pickSpeechLine",
  "createSpeechState", "speechIsCaused", "speechShow", "speechOffer", "speechAdvance", "speechDismiss",
  "SPEECH_QUEUED_TTL_MS", "speechSanitizeText", "speechSetContext",
  "SPEECH_TRIGGERS", "speechCauseOf", "speechCauseLive",
];
function declFor(ast, name) {
  for (const node of ast.program.body) {
    const decl = node.type === "ExportNamedDeclaration" ? node.declaration : node;
    if (!decl) continue;
    if (decl.type === "FunctionDeclaration" && decl.id && decl.id.name === name) return decl;
    if (decl.type === "VariableDeclaration") {
      const d = decl.declarations.find((x) => x.id && x.id.name === name);
      if (d) return decl;
    }
  }
  return null;
}
const chunks = [];
for (const name of WANTED) {
  const decl = declFor(speechAst, name);
  assert.ok(decl, `${name} must be declared in src/NovaSpeech.jsx`);
  chunks.push(speechSrc.slice(decl.start, decl.end));
}
const js = transformSync(chunks.join("\n") + `\n;globalThis.__x = { ${WANTED.join(", ")} };`, { loader: "jsx" }).code;
const context = vm.createContext({});
vm.runInContext(js, context);
const {
  createSpeechState, speechOffer, speechAdvance, speechDismiss, speechSetContext,
  SPEECH_QUEUED_TTL_MS,
} = context.__x;

const T0 = 1000000;
const env = (now, extra = {}) => ({ now, typing: false, ...extra });
const CAUSE = {
  lesson: { trigger: "lesson-verdict", surface: "lesson", subject: "L1:0" },
  lessonOther: { trigger: "lesson-verdict", surface: "lesson", subject: "L1:1" },
  poke: { trigger: "poke", surface: "nova-home", subject: "poke-ladder" },
};
const searchCause = (stamp) => ({ trigger: "search-landed", surface: "search", subject: "search@" + stamp });

group("Item 3: a queued survivor promotes when the stage is already free");

await test("dismissal survivor promotes through advance with no current line", () => {
  let st = speechOffer(createSpeechState(), { source: "lesson", text: "Feedback.", contextKey: "L1:0", cause: CAUSE.lesson }, env(T0)).state;
  st = speechOffer(st, { source: "poke", text: "A poke.", cause: CAUSE.poke }, env(T0 + 2)).state;
  const dismissed = speechDismiss(st, env(T0 + 3));
  assert.equal(dismissed.current, null);
  assert.deepEqual([...dismissed.queue.map((q) => q.text)], ["A poke."]);
  const adv = speechAdvance(dismissed, env(T0 + 4));
  assert.equal(adv.ended, null, "nothing was current, so nothing ended");
  assert.ok(adv.promoted, "the surviving queued line was stranded");
  assert.equal(adv.promoted.text, "A poke.");
  assert.equal(adv.state.current.text, "A poke.");
  assert.equal(adv.state.queue.length, 0);
});

await test("context change survivor promotes through advance with no current line", () => {
  let st = speechOffer(createSpeechState(), { source: "lesson", text: "Opener.", contextKey: "L1:0", cause: CAUSE.lesson }, env(T0)).state;
  st = speechOffer(st, { source: "poke", text: "A poke.", cause: CAUSE.poke }, env(T0 + 20)).state;
  const moved = speechSetContext(st, "L1:1");
  assert.equal(moved.current, null);
  assert.deepEqual([...moved.queue.map((q) => q.text)], ["A poke."]);
  const adv = speechAdvance(moved, env(T0 + 30));
  assert.ok(adv.promoted, "the untagged survivor was stranded after the context change");
  assert.equal(adv.promoted.text, "A poke.");
  assert.equal(adv.state.current.text, "A poke.");
});

await test("a queued line for the new context promotes after the old current ends by context", () => {
  let st = speechOffer(createSpeechState(), { source: "lesson", text: "Opener.", contextKey: "L1:0", cause: CAUSE.lesson }, env(T0)).state;
  st = speechOffer(st, { source: "lesson", text: "Next card teach.", contextKey: "L1:1", cause: CAUSE.lessonOther }, env(T0 + 10)).state;
  const moved = speechSetContext(st, "L1:1");
  assert.equal(moved.current, null);
  assert.equal(moved.queue.length, 1);
  const adv = speechAdvance(moved, env(T0 + 20));
  assert.ok(adv.promoted, "the new card line was stranded");
  assert.equal(adv.promoted.text, "Next card teach.");
});

await test("staleness still binds with no current line: poke past its TTL drops", () => {
  let st = speechOffer(createSpeechState(), { source: "lesson", text: "Feedback.", contextKey: "L1:0", cause: CAUSE.lesson }, env(T0)).state;
  st = speechOffer(st, { source: "poke", text: "A poke.", cause: CAUSE.poke }, env(T0 + 2)).state;
  const dismissed = speechDismiss(st, env(T0 + 3));
  const adv = speechAdvance(dismissed, env(T0 + 2 + SPEECH_QUEUED_TTL_MS + 1));
  assert.equal(adv.promoted, null, "a stale poke line was spoken late");
  assert.equal(adv.state.current, null);
  assert.equal(adv.state.queue.length, 0, "the stale line should drain, not wait forever");
});

await test("staleness still binds with no current line: search judged against the latest search", () => {
  let st = speechOffer(createSpeechState(), { source: "lesson", text: "Opener.", contextKey: "L1:0", cause: CAUSE.lesson }, env(T0)).state;
  st = speechOffer(st, { source: "search", text: "Landed.", cause: searchCause(1) }, env(T0 + 10)).state;
  const cleared = speechSetContext(st, null);
  assert.equal(cleared.current, null);
  assert.equal(cleared.queue.length, 1);
  const stale = speechAdvance(cleared, env(T0 + 20, { latestSearch: "search@2", onSearchSurface: true }));
  assert.equal(stale.promoted, null, "a search line for an older search promoted");
  assert.equal(stale.state.queue.length, 0);
  const offSurface = speechAdvance(cleared, env(T0 + 20, { latestSearch: "search@1", onSearchSurface: false }));
  assert.equal(offSurface.promoted, null, "a search line promoted off the search surface");
  const fresh = speechAdvance(cleared, env(T0 + 20, { latestSearch: "search@1", onSearchSurface: true }));
  assert.ok(fresh.promoted, "a live search line was stranded");
  assert.equal(fresh.promoted.text, "Landed.");
});

await test("staleness still binds with no current line: a line from a left context drops", () => {
  const hand = {
    ...createSpeechState(),
    contextKey: "L1:1",
    queue: [{ id: 0, text: "Old card teach.", source: "lesson", category: null, owner: null, contextKey: "L1:0", cause: CAUSE.lesson, queuedAt: T0, ttlMs: null, shownAt: 0, durationMs: 2400, plan: null }],
    seq: 1,
  };
  const adv = speechAdvance(hand, env(T0 + 10));
  assert.equal(adv.promoted, null, "a line from a context the stage left promoted");
  assert.equal(adv.state.queue.length, 0);
});

await test("typing still binds with no current line, and a lesson survivor still lands", () => {
  let st = speechOffer(createSpeechState(), { source: "lesson", text: "Feedback.", contextKey: "L1:0", cause: CAUSE.lesson }, env(T0)).state;
  st = speechOffer(st, { source: "poke", text: "A poke.", cause: CAUSE.poke }, env(T0 + 2)).state;
  const dismissed = speechDismiss(st, env(T0 + 3));
  const typing = speechAdvance(dismissed, env(T0 + 4, { typing: true }));
  assert.equal(typing.promoted, null, "a poke reaction landed on typing hands");
  assert.equal(typing.state.queue.length, 0);

  let lt = speechSetContext(createSpeechState(), "L1:0");
  lt = speechOffer(lt, { source: "poke", text: "A poke.", cause: CAUSE.poke }, env(T0)).state;
  lt = speechOffer(lt, { source: "lesson", text: "Teach.", contextKey: "L1:0", cause: CAUSE.lesson }, env(T0 + 2)).state;
  const ltDismissed = speechDismiss(lt, env(T0 + 3));
  assert.equal(ltDismissed.current, null);
  assert.deepEqual([...ltDismissed.queue.map((q) => q.text)], ["Teach."]);
  const landed = speechAdvance(ltDismissed, env(T0 + 4, { typing: true }));
  assert.ok(landed.promoted, "lesson feedback is learner caused and lands while typing");
  assert.equal(landed.promoted.text, "Teach.");
});

await test("advance with no current and no queue is a no op, and a live current is not cut short", () => {
  const empty = createSpeechState();
  const adv = speechAdvance(empty, env(T0));
  assert.equal(adv.ended, null);
  assert.equal(adv.promoted, null);
  assert.equal(adv.state, empty, "a no op advance should hand the same state back");

  let st = speechOffer(createSpeechState(), { source: "lesson", text: "Feedback.", cause: CAUSE.lesson }, env(T0)).state;
  st = speechOffer(st, { source: "lesson", text: "Teach.", cause: CAUSE.lessonOther }, env(T0 + 2)).state;
  const early = speechAdvance(st, env(T0 + 200));
  assert.equal(early.ended, null);
  assert.equal(early.promoted, null);
  assert.equal(early.state.current.text, "Feedback.");
  assert.equal(early.state.queue.length, 1);
});

await test("the hook clock runs while the queue is non empty and commits a drained queue", () => {
  assert.ok(
    /anyQueued/.test(speechSrc) && /if \(!anyCurrent && !anyQueued\) return undefined;/.test(speechSrc),
    "the hook interval still only runs while a line is current, so a stranded queue never gets a tick",
  );
  assert.ok(
    /\[anyCurrent, anyQueued\]/.test(speechSrc),
    "the hook clock effect does not restart when a queue appears behind no current line",
  );
  assert.ok(
    /adv\.state !== speechStore/.test(speechSrc),
    "the hook does not commit when advance only drains stale queued lines, so the queue would never clear",
  );
});

group("Item 5: bench specimen match is whole word");

const entries = fn.fieldNoteEntries();
const NOW = Date.UTC(2026, 11, 16, 15, 0, 0);
const allRead = entries.map((e) => e.id);
function factsFor(saved, history = []) {
  return bench.benchFacts({ saved, history, readIds: allRead, reviewState: {}, entries, lastVisitMs: 0, nowMs: NOW });
}

await test("been and gutter do not put the bees or gut specimen on the bench", () => {
  const f = factsFor([{ title: "What has been shown about gutter cleaning", savedAt: NOW }]);
  assert.notEqual(f.onBenchWhy, "match", "substring marks matched inside been and gutter");
  assert.equal(f.onBenchWhy, "latest");
  const h = factsFor([], [{ title: "What has been shown about gutter cleaning", ts: NOW }]);
  assert.notEqual(h.onBenchWhy, "match", "history titles still match by substring");
});

await test("true bee and bees titles still match the bees specimen", () => {
  const plural = factsFor([{ title: "How bees find their way home", savedAt: NOW }]);
  assert.equal(plural.onBenchWhy, "match");
  assert.equal(plural.onBench.id, "bees_no_map");
  const singular = factsFor([{ title: "A bee reads the sun", savedAt: NOW }]);
  assert.equal(singular.onBenchWhy, "match");
  assert.equal(singular.onBench.id, "bees_no_map");
});

await test("plain inflections still match, and a true gut title still matches", () => {
  const inflected = factsFor([{ title: "Learning while sleeping", savedAt: NOW }]);
  assert.equal(inflected.onBenchWhy, "match");
  assert.equal(inflected.onBench.threadTitle, "Sleep and Memory");
  const gut = factsFor([{ title: "The gut and its immune guards", savedAt: NOW }]);
  assert.equal(gut.onBenchWhy, "match");
  assert.equal(gut.onBench.threadTitle, "The Gut and the Guards");
});

await test("fieldNotes exports the shared whole word matcher bench reuses", () => {
  assert.equal(typeof fn.textMatchesEntry, "function", "textMatchesEntry is not exported for bench to reuse");
  const bees = entries.find((e) => e.id === "bees_no_map");
  assert.equal(fn.textMatchesEntry("What has been shown", bees), false);
  assert.equal(fn.textMatchesEntry("Why do bees navigate", bees), true);
  assert.equal(fn.textMatchesEntry("A bee at the hive", bees), true);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

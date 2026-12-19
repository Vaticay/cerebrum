/**
 * Evening wave Dec 18 2026, lane A pins: claim cards held to the
 * course card shape rules, her memory streak computed from the
 * days list, Nova import size and count caps, whole sane counts,
 * the cross tab storage guard, and recordNovaLearningDay.
 * Lane D items H1, M2 (Nova half), M3, M6, L3, plus the M4
 * interface ruling.
 *
 * Run with: node tests/evening-nova-dec18.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const learnSrc = readFileSync(join(root, "src/LearnView.jsx"), "utf8");
const ast = parse(learnSrc, { sourceType: "module", plugins: ["jsx"] });

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const WANTED = [
  "COURSES_KEY", "CLAIMS_KEY", "PROFILE_KEY", "SOUND_KEY", "BUILTIN_PROGRESS_KEY",
  "loadJSON", "saveJSON", "decodeHtmlEntities", "decodeStringsDeep",
  "hasAttributionShape", "cardIsPaperBacked", "courseIsPaperBacked",
  "retirePaperBackedLearning", "loadLearnCourses", "loadClaims", "saveClaims",
  "loadProfile", "saveProfile", "todayKey", "dayKeyOffset", "touchStreak", "streakOnRead",
  "cortexIsPlainObject", "cortexIsFiniteNumber", "cortexIsStringArray",
  "cortexEmptyProfile", "cortexEmptyBuiltinProgress", "cortexImportFailure",
  "CORTEX_EXPORT_FORMAT", "CORTEX_EXPORT_VERSION",
  "cortexCourseProblem", "cortexClaimProblem", "cortexProgressRecordProblem", "cortexLoopProblem",
  "buildCortexExport", "parseCortexImport",
  "normKey", "QUIZ_SIMILARITY_MAX", "SIMILARITY_STOPWORDS", "similarityTokenList",
  "similarityBigramSet", "cardTextSimilarity", "textContainsPassage", "passagesRepeat",
  "cardInternalRepeat", "lessonRepeatProblem",
  "QUANTIFIER_OPTION_WORDS", "QUANTIFIER_SINGLE_WORDS", "quantifierOnlyOption", "cardOptionQualityProblem",
  "DAY_MS", "retrievability", "dueClaims",
  "loadBuiltinProgress", "saveBuiltinProgress",
  "computeNovaMemory", "memoryLineFor", "memoryLineFactFor", "loadNovaMemoryFacts",
  "lessonXpScale",
];
/* Names this lane adds. Optional at extraction so the red run
   reports each missing piece as its own failure instead of
   dying before any test runs. */
const OPTIONAL = ["recordNovaLearningDay", "CORTEX_IMPORT_MAX_BYTES"];
function declFor(name) {
  for (const node of ast.program.body) {
    const decl = node.type === "ExportNamedDeclaration" ? node.declaration : node;
    if (!decl) continue;
    if (decl.type === "FunctionDeclaration" && decl.id && decl.id.name === name) return decl;
    if (decl.type === "VariableDeclaration" && decl.declarations.some((d) => d.id && d.id.name === name)) return decl;
  }
  return null;
}
const chunks = [];
for (const name of WANTED) {
  const decl = declFor(name);
  assert.ok(decl, `${name} must be declared in src/LearnView.jsx`);
  chunks.push(learnSrc.slice(decl.start, decl.end));
}
const presentOptional = [];
for (const name of OPTIONAL) {
  const decl = declFor(name);
  if (decl) { chunks.push(learnSrc.slice(decl.start, decl.end)); presentOptional.push(name); }
}
const mem = new Map();
const context = vm.createContext({
  localStorage: {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
  },
  LEARNING_PATHS: [], TOPIC_COURSES: [],
  pathProgress: () => ({ done: 0, complete: false, pct: 0 }),
  flattenPathLessons: () => [],
});
const exported = [...WANTED, ...presentOptional];
vm.runInContext(transformSync(chunks.join("\n") + `\n;globalThis.__x = { ${exported.join(", ")} };`, { loader: "jsx" }).code, context);
const X = context.__x;
const asJSON = (v) => JSON.parse(JSON.stringify(v));

const goodQuiz = { kind: "quiz", question: "Which statement holds?", options: ["Sleep helps store memories.", "Sleep erases every memory."], correct: 0, why: "Sleep replays the day so it can be stored." };
const goodCourse = () => ({
  id: "course-good", title: "How memory works", doneLessons: ["l1"], xpEarned: 10,
  lessons: [{ id: "l1", title: "Basics", cards: [{ kind: "note", kicker: "Teach", title: "Sleep", text: "Sleep stores the day." }, { ...goodQuiz }] }],
  vocab: [{ term: "memory", text: "What stays." }],
});
const goodProfile = () => ({ xp: 10, days: ["2026-12-14"], bridged: [], freezes: 2, freezeMilestone: 0, sparks: 0, loopDay: "", loop: null, reminderHour: null, leaguesOptIn: false });
const importDoc = (mutate) => {
  const doc = {
    format: X.CORTEX_EXPORT_FORMAT, version: X.CORTEX_EXPORT_VERSION, exportedAt: "2026-12-18T00:00:00.000Z",
    courses: [goodCourse()], claims: {}, profile: goodProfile(),
    builtinProgress: { lessons: { l1: { done: true, best: 80, completions: 1 } }, lastPathId: "", lastLessonId: "" },
    sound: false,
  };
  mutate(doc);
  return X.parseCortexImport(JSON.stringify(doc));
};
const claimWith = (card) => ({ c1: { id: "c1", courseId: "course-good", reps: 2, due: 1, last: 1, stability: 1, card } });
const importClaim = (card) => importDoc((doc) => { doc.claims = claimWith(card); });

console.log("\nH1 claim cards held to the course card shape rules");
const badClaimCards = [
  ["match with no pairs", { kind: "match", prompt: "Match them." }],
  ["match with one pair", { kind: "match", prompt: "Match them.", pairs: [{ left: "a", right: "b" }] }],
  ["match with seven pairs", { kind: "match", prompt: "Match them.", pairs: Array.from({ length: 7 }, (_, i) => ({ left: "l" + i, right: "r" + i })) }],
  ["match with a repeated left side", { kind: "match", prompt: "Match them.", pairs: [{ left: "a", right: "1" }, { left: "a", right: "2" }, { left: "b", right: "3" }] }],
  ["match with a repeated right side", { kind: "match", prompt: "Match them.", pairs: [{ left: "a", right: "1" }, { left: "b", right: "1" }, { left: "c", right: "3" }] }],
  ["match with an empty side", { kind: "match", prompt: "Match them.", pairs: [{ left: "a", right: "" }, { left: "b", right: "2" }, { left: "c", right: "3" }] }],
  ["order with no items", { kind: "order", prompt: "Put them in order." }],
  ["order with two items", { kind: "order", prompt: "Put them in order.", items: ["first", "second"] }],
  ["order with repeated items", { kind: "order", prompt: "Put them in order.", items: ["first", "second", "first"] }],
  ["order with an empty item", { kind: "order", prompt: "Put them in order.", items: ["first", "", "third"] }],
  ["build with no items", { kind: "build", prompt: "Build it." }],
  ["build with repeated items", { kind: "build", prompt: "Build it.", items: ["base", "wall", "base"] }],
  ["spot the error with no parts", { kind: "spoterror", prompt: "Spot it.", wrong: 0 }],
  ["spot the error with no wrong index", { kind: "spoterror", prompt: "Spot it.", parts: ["a", "b", "c"] }],
  ["spot the error with wrong index past its parts", { kind: "spoterror", prompt: "Spot it.", parts: ["a", "b", "c"], wrong: 9 }],
  ["spot the error with a fractional wrong index", { kind: "spoterror", prompt: "Spot it.", parts: ["a", "b", "c"], wrong: 1.5 }],
  ["quiz with no options and no correct index", { kind: "quiz", question: "Q?" }],
  ["quiz with one option", { kind: "quiz", question: "Q?", options: ["only"], correct: 0 }],
  ["quiz with correct index past its options", { kind: "quiz", question: "Q?", options: ["a", "b"], correct: 5 }],
  ["cloze with no options", { kind: "cloze", question: "Q?" }],
  ["visual question with no options", { kind: "visualq", question: "Q?" }],
  ["predict with no options", { kind: "predict", question: "Q?" }],
  ["true or false with no answer", { kind: "truefalse", statement: "Sleep stores the day." }],
  ["true or false whose correct index fights its answer", { kind: "truefalse", statement: "Sleep stores the day.", answer: true, options: ["True", "False"], correct: 1 }],
  ["a note card as a claim", { kind: "note", title: "Sleep", text: "Sleep stores the day." }],
  ["a deepen card as a claim", { kind: "deepen", text: "Sleep stores the day, and then some." }],
  ["a summary card as a claim", { kind: "summary", title: "Wrap", text: "Sleep stores the day." }],
  ["a claim card with no kind", { question: "Q?", options: ["a", "b"], correct: 0 }],
];
for (const [label, card] of badClaimCards) {
  await test(`import refuses a claim holding ${label}`, () => {
    const parsed = importClaim(card);
    assert.equal(parsed.ok, false, `${label} imported clean`);
    assert.ok(!/[-‐-―]/.test(parsed.error), `refusal carries a dash: ${parsed.error}`);
  });
}
const goodClaimCards = [
  ["match", { kind: "match", prompt: "Match them.", pairs: [{ left: "a", right: "1" }, { left: "b", right: "2" }, { left: "c", right: "3" }] }],
  ["order", { kind: "order", prompt: "Put them in order.", items: ["first", "second", "third"] }],
  ["build", { kind: "build", prompt: "Build it.", items: ["base", "wall", "roof"] }],
  ["spot the error", { kind: "spoterror", prompt: "Spot it.", parts: ["a", "b", "c"], wrong: 1 }],
  ["quiz", { ...goodQuiz }],
  ["true or false", { kind: "truefalse", statement: "Sleep stores the day.", answer: true, options: ["True", "False"], correct: 0 }],
];
for (const [label, card] of goodClaimCards) {
  await test(`import keeps a sound ${label} claim`, () => {
    const parsed = importClaim(card);
    assert.equal(parsed.ok, true, parsed.error || "sound claim refused");
    assert.deepEqual(Object.keys(parsed.state.claims), ["c1"]);
  });
}
await test("a paper claim in a file retires instead of refusing the file", () => {
  const parsed = importClaim({ kind: "paper", question: "What did the study report?" });
  assert.equal(parsed.ok, true, parsed.error || "paper claim refused the whole file");
  assert.deepEqual(Object.keys(parsed.state.claims), []);
  assert.equal(parsed.retired.claims, 1);
});
await test("stored corrupt claims retire at load and never reach the due list", () => {
  mem.set(X.COURSES_KEY, JSON.stringify([goodCourse()]));
  mem.set(X.CLAIMS_KEY, JSON.stringify({
    badMatch: { id: "badMatch", courseId: "course-good", reps: 2, due: 1, last: 1, stability: 1, card: { kind: "match", prompt: "Match them." } },
    badOrder: { id: "badOrder", courseId: "course-good", reps: 2, due: 1, last: 1, stability: 1, card: { kind: "order", prompt: "Order them.", items: ["a", "b", "a"] } },
    badSpot: { id: "badSpot", courseId: "course-good", reps: 2, due: 1, last: 1, stability: 1, card: { kind: "spoterror", prompt: "Spot it.", parts: ["a", "b", "c"], wrong: 9 } },
    badNote: { id: "badNote", courseId: "course-good", reps: 2, due: 1, last: 1, stability: 1, card: { kind: "note", title: "Sleep", text: "Sleep stores the day." } },
    badQuiz: { id: "badQuiz", courseId: "course-good", reps: 2, due: 1, last: 1, stability: 1, card: { kind: "quiz", question: "Q?" } },
    good: { id: "good", courseId: "course-good", reps: 2, due: 1, last: 1, stability: 1, card: { ...goodQuiz } },
  }));
  const claims = X.loadClaims();
  assert.deepEqual(Object.keys(claims), ["good"]);
  assert.deepEqual(asJSON(X.dueClaims(claims).map((c) => c.id)), ["good"]);
});

console.log("\nM3 her memory streak comes from the days list");
await test("a dead streak reads zero however large the stored number is", () => {
  const days = [X.dayKeyOffset(-20), X.dayKeyOffset(-11), X.dayKeyOffset(-10), X.dayKeyOffset(-9)];
  const facts = X.computeNovaMemory({ ...goodProfile(), days, streak: 12 }, { lessons: {} });
  assert.equal(facts.streak, 0, `dead streak spoke as ${facts.streak}`);
  const line = X.memoryLineFor(facts);
  assert.ok(!line || !/Streak 12|12 days in a row/.test(line), `memory line spoke the dead streak: ${line}`);
});
await test("loadNovaMemoryFacts over a raw stored profile reads the dead streak as zero", () => {
  const days = [X.dayKeyOffset(-20), X.dayKeyOffset(-9)];
  mem.set(X.PROFILE_KEY, JSON.stringify({ ...goodProfile(), days, streak: 12 }));
  mem.set(X.BUILTIN_PROGRESS_KEY, JSON.stringify({ lessons: {}, lastPathId: "", lastLessonId: "" }));
  const facts = X.loadNovaMemoryFacts();
  assert.equal(facts.streak, 0);
});
await test("a live run ending today counts from the days, not the stored number", () => {
  const days = [X.dayKeyOffset(-2), X.dayKeyOffset(-1), X.dayKeyOffset(0)];
  const facts = X.computeNovaMemory({ ...goodProfile(), days, streak: 99 }, { lessons: {} });
  assert.equal(facts.streak, 3);
});
await test("a run ending yesterday still counts while today is open", () => {
  const days = [X.dayKeyOffset(-3), X.dayKeyOffset(-2), X.dayKeyOffset(-1)];
  const facts = X.computeNovaMemory({ ...goodProfile(), days, streak: 0 }, { lessons: {} });
  assert.equal(facts.streak, 3);
});
await test("a missed yesterday with a freeze held keeps the run, without one it ends", () => {
  const days = [X.dayKeyOffset(-4), X.dayKeyOffset(-3), X.dayKeyOffset(-2)];
  assert.equal(X.computeNovaMemory({ ...goodProfile(), days, freezes: 1, streak: 0 }, { lessons: {} }).streak, 3);
  assert.equal(X.computeNovaMemory({ ...goodProfile(), days, freezes: 0, streak: 3 }, { lessons: {} }).streak, 0);
});
await test("a fractional stored streak never reaches her line", () => {
  const days = [X.dayKeyOffset(-1), X.dayKeyOffset(0)];
  const facts = X.computeNovaMemory({ ...goodProfile(), days, streak: 2.5 }, { lessons: {} });
  assert.equal(facts.streak, 2);
  assert.ok(Number.isInteger(facts.streak));
});

console.log("\nM6 Nova import size and count caps");
await test("the import size cap is exported and matches the workspace cap", () => {
  assert.equal(typeof X.CORTEX_IMPORT_MAX_BYTES, "number", "no exported import size cap");
  assert.equal(X.CORTEX_IMPORT_MAX_BYTES, 50 * 1024 * 1024);
});
await test("the file handler refuses an oversize file before reading it", () => {
  const start = learnSrc.indexOf("const importProgressFile");
  assert.ok(start >= 0, "import handler not found");
  const handler = learnSrc.slice(start, start + 600);
  const sizeAt = handler.indexOf("file.size > CORTEX_IMPORT_MAX_BYTES");
  const readerAt = handler.indexOf("new FileReader");
  assert.ok(sizeAt >= 0, "handler has no pre read size refusal");
  assert.ok(readerAt > sizeAt, "size refusal does not run before the read");
  assert.ok(handler.includes("That file is too large to import here. Nothing was imported."),
    "refusal words do not mirror the workspace import");
});
await test("parseCortexImport refuses text past the size cap before parsing", () => {
  const cap = typeof X.CORTEX_IMPORT_MAX_BYTES === "number" ? X.CORTEX_IMPORT_MAX_BYTES : 50 * 1024 * 1024;
  const parsed = X.parseCortexImport("x".repeat(cap + 1));
  assert.equal(parsed.ok, false);
  assert.equal(parsed.error, "That file is too large to import here. Nothing was imported.");
});
await test("a file holding thousands of courses is refused on count, in plain words", () => {
  const parsed = importDoc((doc) => { doc.courses = Array.from({ length: 5000 }, () => ({})); });
  assert.equal(parsed.ok, false);
  assert.ok(/more Nova progress than/.test(parsed.error), `refusal does not name the count cap: ${parsed.error}`);
  assert.ok(!/[-‐-―]/.test(parsed.error), `refusal carries a dash: ${parsed.error}`);
});
await test("a file holding a flood of review questions is refused on count", () => {
  const parsed = importDoc((doc) => {
    doc.claims = {};
    for (let i = 0; i < 20000; i++) doc.claims["c" + i] = {};
  });
  assert.equal(parsed.ok, false);
  assert.ok(/more Nova progress than/.test(parsed.error), `refusal does not name the count cap: ${parsed.error}`);
});
await test("a profile holding a flood of day strings is refused on count", () => {
  const parsed = importDoc((doc) => { doc.profile.days = Array.from({ length: 100000 }, () => "2026-01-01"); });
  assert.equal(parsed.ok, false);
  assert.ok(/more Nova progress than/.test(parsed.error), `refusal does not name the count cap: ${parsed.error}`);
});
await test("a real sized record still imports clean", () => {
  const parsed = importDoc((doc) => {
    doc.claims = claimWith({ ...goodQuiz });
    doc.profile.days = Array.from({ length: 365 }, (_, i) => X.dayKeyOffset(-i));
  });
  assert.equal(parsed.ok, true, parsed.error || "real sized record refused");
});

console.log("\nL3 imported counts held to whole sane values");
await test("import refuses a course with a negative completion count", () => {
  const parsed = importDoc((doc) => { doc.courses[0].xpCompletions = { l1: -3 }; });
  assert.equal(parsed.ok, false, "negative completion count imported clean");
});
await test("import refuses a course with an object completion count", () => {
  const parsed = importDoc((doc) => { doc.courses[0].xpCompletions = { l1: { many: true } }; });
  assert.equal(parsed.ok, false, "object completion count imported clean");
});
await test("import refuses completion counts that are not a record", () => {
  const parsed = importDoc((doc) => { doc.courses[0].xpCompletions = [1, 2]; });
  assert.equal(parsed.ok, false, "list completion counts imported clean");
});
await test("a fractional completion count floors on import", () => {
  const parsed = importDoc((doc) => { doc.courses[0].xpCompletions = { l1: 1.9 }; });
  assert.equal(parsed.ok, true, parsed.error || "fractional count refused outright");
  assert.equal(parsed.state.courses[0].xpCompletions.l1, 1);
});
await test("stored completion counts heal at load so replay pay cannot stay full", () => {
  const course = goodCourse();
  course.xpCompletions = { l1: -3 };
  mem.set(X.COURSES_KEY, JSON.stringify([course]));
  const loaded = X.loadLearnCourses();
  assert.equal(loaded.length, 1, "course dropped instead of healed");
  assert.equal(loaded[0].xpCompletions.l1, 0);
  /* The Player seeds a finished lesson with no count as one
     completion, so the healed zero replays at half price. */
  const seeded = loaded[0].xpCompletions.l1 || (loaded[0].doneLessons.includes("l1") ? 1 : 0);
  assert.equal(X.lessonXpScale(seeded), 0.5);
  const corrupt = goodCourse();
  corrupt.xpCompletions = { l1: { many: true }, ghost: 2.7 };
  mem.set(X.COURSES_KEY, JSON.stringify([corrupt]));
  const healed = X.loadLearnCourses();
  assert.equal(healed.length, 1);
  assert.equal(healed[0].xpCompletions.l1, undefined, "object count survived load");
  assert.equal(healed[0].xpCompletions.ghost, 2, "fractional stored count did not floor");
});
await test("fractional freezes, Sparks, and streak floor where the parser clamps", () => {
  const parsed = importDoc((doc) => {
    doc.profile.freezes = 1.9;
    doc.profile.sparks = 3.7;
    doc.profile.streak = 4.6;
    doc.profile.freezeMilestone = 7.2;
  });
  assert.equal(parsed.ok, true, parsed.error || "fractional profile refused");
  assert.equal(parsed.state.profile.freezes, 1);
  assert.equal(parsed.state.profile.sparks, 3);
  assert.equal(parsed.state.profile.streak, 4);
  assert.equal(parsed.state.profile.freezeMilestone, 7);
});
await test("fractional best and completions floor where the parser clamps", () => {
  const parsed = importDoc((doc) => {
    doc.builtinProgress.lessons = { l1: { done: true, best: 80.9, completions: 2.9 } };
  });
  assert.equal(parsed.ok, true, parsed.error || "fractional progress refused");
  assert.equal(parsed.state.builtinProgress.lessons.l1.best, 80);
  assert.equal(parsed.state.builtinProgress.lessons.l1.completions, 2);
});

console.log("\nM2 cross tab guard in LearnView");
await test("a storage listener reloads Nova state when another tab writes or clears", () => {
  const at = learnSrc.indexOf('addEventListener("storage"');
  assert.ok(at >= 0, "no storage listener in LearnView");
  const block = learnSrc.slice(Math.max(0, at - 1600), at + 400);
  for (const key of ["COURSES_KEY", "CLAIMS_KEY", "PROFILE_KEY", "BUILTIN_PROGRESS_KEY"]) {
    assert.ok(block.includes(key), `storage guard does not watch ${key}`);
  }
  assert.ok(/key == null|key != null|key === null|!e\.key|!event\.key/.test(block),
    "storage guard does not handle a whole store clear");
  assert.ok(block.includes("setProfile(streakOnRead(loadProfile()))"), "guard does not reload the profile");
  assert.ok(/setCourses\(|refresh\(\)/.test(block), "guard does not reload courses");
  assert.ok(/setClaims\(|refresh\(\)/.test(block), "guard does not reload claims");
  assert.ok(block.includes("setBuiltinProgress(loadBuiltinProgress())"), "guard does not reload path progress");
  assert.ok(block.includes('removeEventListener("storage"'), "guard never unregisters");
});

console.log("\nM4 recordNovaLearningDay interface");
await test("recordNovaLearningDay is exported and takes no arguments", () => {
  assert.equal(typeof X.recordNovaLearningDay, "function", "recordNovaLearningDay is not exported");
  assert.equal(X.recordNovaLearningDay.length, 0, "recordNovaLearningDay takes arguments");
  assert.ok(/export function recordNovaLearningDay\(\)/.test(learnSrc), "export shape drifted");
});
await test("a missing profile records today as a learning day and saves it", () => {
  mem.delete(X.PROFILE_KEY);
  const p = X.recordNovaLearningDay();
  assert.ok(p.days.includes(X.todayKey()), "today was not recorded");
  assert.equal(p.streak, 1);
  const stored = JSON.parse(mem.get(X.PROFILE_KEY));
  assert.ok(stored.days.includes(X.todayKey()), "today was not saved");
});
await test("a corrupt profile does not throw and still records today", () => {
  mem.set(X.PROFILE_KEY, "{not json");
  const p = X.recordNovaLearningDay();
  assert.ok(p.days.includes(X.todayKey()));
  mem.set(X.PROFILE_KEY, JSON.stringify({ days: "junk", freezes: "x", streak: "lots" }));
  const q = X.recordNovaLearningDay();
  assert.ok(q.days.includes(X.todayKey()));
  assert.equal(q.streak, 1);
});
await test("a missed yesterday bridges with a freeze exactly like a finished sitting", () => {
  mem.set(X.PROFILE_KEY, JSON.stringify({
    ...goodProfile(), days: [X.dayKeyOffset(-3), X.dayKeyOffset(-2)], bridged: [], freezes: 1, streak: 2,
  }));
  const p = X.recordNovaLearningDay();
  assert.ok(p.days.includes(X.dayKeyOffset(-1)), "yesterday was not bridged");
  assert.ok(p.days.includes(X.todayKey()), "today was not recorded");
  assert.equal(p.freezes, 0, "the bridging freeze was not spent");
  assert.equal(p.streak, 4);
});
await test("recording twice in one day spends nothing twice", () => {
  mem.set(X.PROFILE_KEY, JSON.stringify({
    ...goodProfile(), days: [X.dayKeyOffset(-2)], bridged: [], freezes: 1, streak: 1,
  }));
  const first = X.recordNovaLearningDay();
  const second = X.recordNovaLearningDay();
  assert.equal(first.freezes, 0);
  assert.equal(second.freezes, 0);
  assert.equal(second.streak, first.streak);
  assert.equal(second.days.filter((d) => d === X.todayKey()).length, 1);
});
await test("it loads fresh from storage instead of trusting a stale copy", () => {
  mem.set(X.PROFILE_KEY, JSON.stringify({ ...goodProfile(), xp: 777, days: [X.dayKeyOffset(-1)], streak: 1 }));
  const p = X.recordNovaLearningDay();
  assert.equal(p.xp, 777, "fresh stored fields were lost");
  assert.equal(p.streak, 2);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

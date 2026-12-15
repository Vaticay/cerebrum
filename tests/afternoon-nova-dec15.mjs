/**
 * Afternoon wave Dec 15 2026, lane F pins: corrupt Nova storage must
 * not crash the Nova home, the import validator must refuse cards
 * that crash the Player or can never be answered, Review Bench copy
 * must name its session cap, and imported counts must display sane.
 * Hunter items 4, 7, 16, 19 in laneD.md.
 *
 * Run with: node tests/afternoon-nova-dec15.mjs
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
  "COURSES_KEY", "CLAIMS_KEY", "PROFILE_KEY", "SOUND_KEY", "BUILTIN_PROGRESS_KEY", "QUIRKS_KEY",
  "loadJSON", "saveJSON", "decodeHtmlEntities", "decodeStringsDeep",
  "hasAttributionShape", "cardIsPaperBacked", "courseIsPaperBacked",
  "retirePaperBackedLearning", "loadLearnCourses", "loadClaims", "saveClaims",
  "loadProfile", "saveProfile", "todayKey", "dayKeyOffset", "touchStreak",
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
  "emptyLoop", "loopForDay", "loadNovaQuirks",
  "seededShuffle", "isInteractiveCard", "fadingLessons", "flattenPathLessons",
  "isLessonFading", "lessonLastActivityMs", "isLessonMastered", "MASTERY_MIN_PCT",
  "FADING_AFTER_DAYS", "MASTERED_FADING_AFTER_DAYS", "buildReviewSessionCards",
];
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
const mem = new Map();
const context = vm.createContext({
  localStorage: {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
  },
  LEARNING_PATHS: [], TOPIC_COURSES: [],
});
vm.runInContext(transformSync(chunks.join("\n") + `\n;globalThis.__x = { ${WANTED.join(", ")} };`, { loader: "jsx" }).code, context);
const X = context.__x;
const asJSON = (v) => JSON.parse(JSON.stringify(v));

const goodQuiz = { kind: "quiz", question: "Which statement holds?", options: ["Sleep helps store memories.", "Sleep erases every memory."], correct: 0, why: "Sleep replays the day so it can be stored." };
const goodCourse = () => ({
  id: "course-good", title: "How memory works", doneLessons: ["l1", "l1", "ghost"], xpEarned: 10,
  lessons: [{ id: "l1", title: "Basics", cards: [{ kind: "note", kicker: "Teach", title: "Sleep", text: "Sleep stores the day." }, { ...goodQuiz }] }],
  vocab: [{ term: "memory", text: "What stays." }],
});
const goodProfile = () => ({ xp: 10, days: ["2026-12-14"], bridged: [], freezes: 2, freezeMilestone: 0, sparks: 0, loopDay: "", loop: null, reminderHour: null, leaguesOptIn: false });
const importDoc = (mutate) => {
  const doc = {
    format: X.CORTEX_EXPORT_FORMAT, version: X.CORTEX_EXPORT_VERSION, exportedAt: "2026-12-15T00:00:00.000Z",
    courses: [goodCourse()], claims: {}, profile: goodProfile(),
    builtinProgress: { lessons: { l1: { done: true, best: 80, completions: 1 } }, lastPathId: "", lastLessonId: "" },
    sound: false,
  };
  doc.courses[0].doneLessons = ["l1"];
  mutate(doc);
  return X.parseCortexImport(JSON.stringify(doc));
};

console.log("\nCorrupt Nova storage opens instead of crashing");
await test("null and shapeless courses drop, good course survives with counts sanitized", () => {
  mem.set(X.COURSES_KEY, JSON.stringify([null, 42, "x", { id: "c2", title: "No lessons" }, { id: "c3", title: "Empty", lessons: [] }, goodCourse()]));
  const courses = X.loadLearnCourses();
  assert.equal(courses.length, 1, `kept ${courses.length} courses`);
  assert.equal(courses[0].id, "course-good");
  assert.deepEqual(asJSON(courses[0].doneLessons), ["l1"], "duplicate and ghost doneLessons survived loading");
  // The home expression that used to throw on a null course.
  const next = courses.find((c) => (c.doneLessons || []).length < c.lessons.length) || courses[0];
  assert.ok(next);
});
await test("null and crash card claims drop, due list reads clean", () => {
  mem.set(X.COURSES_KEY, JSON.stringify([goodCourse()]));
  mem.set(X.CLAIMS_KEY, JSON.stringify({
    a: null, b: "x",
    c: { id: "c", courseId: "course-good", reps: 2, due: 1, last: 1, stability: 1, card: { kind: "quiz", question: { x: 1 }, options: ["a", "b"], correct: 0 } },
    d: { id: "d", courseId: "course-good", reps: 2, due: 1, last: 1, stability: 1, card: { kind: "quiz", question: "Q?", options: ["only"], correct: 99 } },
    e: { id: "e", courseId: "course-good", reps: 2, due: 1, last: 1, stability: 1, card: { ...goodQuiz } },
  }));
  const claims = X.loadClaims();
  assert.deepEqual(Object.keys(claims), ["e"]);
  assert.equal(X.dueClaims(claims).length, 1);
  assert.deepEqual(asJSON(X.dueClaims(null)), []);
});
await test("profile days wrong type and friends normalize, streak touch does not throw", () => {
  for (const bad of [{ days: 5 }, { xp: "lots", days: "2026-12-14", bridged: 3, freezes: -5, sparks: "x", loopDay: 9, loop: { events: { lessons: 123 } } }, "junk", 42, [1, 2]]) {
    mem.set(X.PROFILE_KEY, JSON.stringify(bad));
    const p = X.loadProfile();
    assert.ok(Array.isArray(p.days), `days not a list for ${JSON.stringify(bad)}`);
    assert.ok(p.freezes >= 0 && p.freezes <= 2, `freezes ${p.freezes} outside 0 to 2`);
    assert.ok(typeof p.xp === "number" && p.xp >= 0);
    const touched = X.touchStreak(p);
    assert.ok(Array.isArray(touched.days) && touched.days.includes(X.todayKey()));
  }
});
await test("loop events wrong type reads as an empty loop day", () => {
  const day = X.todayKey();
  const loop = X.loopForDay({ loopDay: day, loop: { events: { lessons: 123, perfect: "x" }, done: 7, paid: null, plan: "junk", dueAtStart: "soon" } }, day);
  assert.deepEqual(asJSON(loop.events.lessons), []);
  assert.deepEqual(asJSON(loop.events.perfect), []);
  assert.equal(loop.plan, null);
});
await test("builtin progress corrupt records drop or clamp", () => {
  mem.set(X.BUILTIN_PROGRESS_KEY, JSON.stringify({ lessons: { a: null, b: "done", c: { done: true, best: 999, completions: -3 }, d: { done: "yes", best: "high" } }, lastPathId: 5, lastLessonId: null }));
  const p = X.loadBuiltinProgress();
  assert.equal(p.lessons.a, undefined);
  assert.equal(p.lessons.b, undefined);
  assert.equal(p.lessons.c.best, 100);
  assert.ok(p.lessons.c.completions >= 0);
  assert.ok(!p.lessons.d || (p.lessons.d.best == null || p.lessons.d.best <= 100));
  assert.equal(typeof p.lastPathId, "string");
  mem.set(X.BUILTIN_PROGRESS_KEY, JSON.stringify("junk"));
  assert.deepEqual(asJSON(X.loadBuiltinProgress().lessons), {});
});
await test("quirks store wrong type reads as empty", () => {
  mem.set(X.QUIRKS_KEY, JSON.stringify("junk"));
  assert.deepEqual(asJSON(X.loadNovaQuirks()), {});
  mem.set(X.QUIRKS_KEY, JSON.stringify([1, 2]));
  assert.deepEqual(asJSON(X.loadNovaQuirks()), {});
});
await test("export from a legacy partial profile reimports clean", () => {
  const doc = X.buildCortexExport({ courses: [goodCourse()], claims: {}, profile: { xp: 5 }, builtinProgress: { lessons: {} }, sound: false }, new Date());
  const parsed = X.parseCortexImport(JSON.stringify(doc));
  assert.equal(parsed.ok, true, parsed.error || "own export refused");
  assert.equal(parsed.state.profile.xp, 5);
  assert.deepEqual(asJSON(parsed.state.courses[0].doneLessons), ["l1"]);
});

console.log("\nImport validator refuses crash cards and unanswerable cards");
const crashCards = [
  ["match pair objects", { kind: "match", prompt: "m", pairs: [{ left: { x: 1 }, right: "1" }, { left: "b", right: "2" }, { left: "c", right: "3" }] }],
  ["order item objects", { kind: "order", prompt: "o", items: [{ x: 1 }, "b", "c"], why: "w" }],
  ["spot parts objects", { kind: "spoterror", prompt: "s", parts: [{ x: 1 }, "b", "c"], wrong: 0, fix: "f", why: "w" }],
  ["truefalse option objects", { kind: "truefalse", statement: "s", answer: true, correct: 0, options: [{ x: 1 }, "False"], why: "w" }],
  ["note title object", { kind: "note", kicker: "k", title: { x: 1 }, text: "t" }],
  ["note text object", { kind: "note", kicker: "k", title: "t", text: { x: 1 } }],
  ["quiz question object", { kind: "quiz", question: { x: 1 }, options: ["a", "b"], correct: 0, why: "w" }],
  ["quiz option objects", { kind: "quiz", question: "q", options: [{ x: 1 }, "b"], correct: 0, why: "w" }],
  ["unknown kind", { kind: "mystery", question: "q" }],
  ["deepen text object", { kind: "deepen", text: { x: 1 } }],
  ["summary title object", { kind: "summary", title: { x: 1 }, text: "t" }],
];
for (const [name, card] of crashCards) {
  await test(`import refuses ${name}`, () => {
    const parsed = importDoc((doc) => { doc.courses[0].lessons[0].cards = [card]; });
    assert.equal(parsed.ok, false, `${name} imported clean`);
  });
}
await test("import refuses a course with empty lessons", () => {
  assert.equal(importDoc((doc) => { doc.courses[0].lessons = []; }).ok, false);
});
await test("import refuses claim correct index out of range", () => {
  const parsed = importDoc((doc) => {
    doc.claims = { c1: { id: "c1", reps: 1, due: 5, last: 4, stability: 1, card: { kind: "quiz", question: "Q?", options: ["only"], correct: 99 } } };
  });
  assert.equal(parsed.ok, false, "unanswerable claim imported clean");
});
await test("import refuses claim card object text and unknown kind", () => {
  assert.equal(importDoc((doc) => {
    doc.claims = { c1: { id: "c1", reps: 1, card: { kind: "quiz", question: { x: 1 }, options: ["a", "b"], correct: 0 } } };
  }).ok, false);
  assert.equal(importDoc((doc) => {
    doc.claims = { c1: { id: "c1", reps: 1, card: { kind: "mystery", question: "Q?" } } };
  }).ok, false);
});
await test("a legacy paper course still retires on import instead of refusing the file", () => {
  const parsed = importDoc((doc) => {
    doc.courses.push({ id: "old", title: "Old", lessons: [{ id: "l9", title: "Papers", cards: [{ kind: "paper", title: "A paper", text: "A passage." }] }] });
  });
  assert.equal(parsed.ok, true, parsed.error || "legacy file refused");
  assert.equal(parsed.state.courses.length, 1);
  assert.equal(parsed.retired.courses, 1);
});
await test("a legacy note card without a title still imports", () => {
  const parsed = importDoc((doc) => {
    doc.courses[0].lessons[0].cards = [{ kind: "note", text: "Deep sleep files the day away." }];
  });
  assert.equal(parsed.ok, true, parsed.error || "legacy note refused");
});
await test("a clean file still imports whole", () => {
  const parsed = importDoc(() => {});
  assert.equal(parsed.ok, true, parsed.error || "clean file refused");
});

console.log("\nImported counts display sane");
await test("duplicate and ghost doneLessons, absurd best, negative freezes sanitize on import", () => {
  const parsed = importDoc((doc) => {
    doc.courses[0].doneLessons = ["l1", "l1", "ghost"];
    doc.builtinProgress.lessons.l1.best = 999;
    doc.profile.freezes = -5;
  });
  assert.equal(parsed.ok, true, parsed.error || "count file refused instead of sanitized");
  assert.deepEqual(asJSON(parsed.state.courses[0].doneLessons), ["l1"]);
  assert.equal(parsed.state.builtinProgress.lessons.l1.best, 100);
  assert.equal(parsed.state.profile.freezes, 0);
});
await test("freezes above the cap clamp to two", () => {
  const parsed = importDoc((doc) => { doc.profile.freezes = 99; });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.state.profile.freezes, 2);
});

console.log("\nReview Bench copy matches the session cap");
await test("session still caps due cards at six of ten", () => {
  const dueCards = Array.from({ length: 7 }, (_, i) => ({ kind: "quiz", question: "Q" + i, options: ["a", "b"], correct: 0 }));
  const out = X.buildReviewSessionCards({ progress: { lessons: {} }, dueCards, seed: 4, paths: [] });
  assert.equal(out.length, 6);
});
await test("bench copy names the cap and drops the exact promise", () => {
  assert.ok(!learnSrc.includes("One tap plays exactly what is due"), "copy still promises exactly what is due");
  assert.ok(learnSrc.includes("up to ten cards"), "copy does not name the ten card session cap");
  assert.ok(learnSrc.includes("up to six scheduled questions"), "copy does not name the six scheduled question cap");
  const copyLine = learnSrc.split("\n").find((l) => l.includes("up to ten cards")) || "";
  assert.ok(!/[-–—]/.test(copyLine.replace(/reviewDueCount|due\.length|fadingAll\.length/g, "")), "new bench copy carries a dash");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Evening wave Dec 15 2026, lane B pins: opening Nova earns no
 * learning day and spends no freeze, desk rows never hand React
 * a nonstring title or name, and corrupt quirks counters or
 * future stamps cannot silence Nova or make her speak an
 * undefined line. Hunter items 15, 21, and the quirks bullet
 * of item 27 in the afternoon lane D report.
 *
 * Run with: node tests/evening-nova-dec15.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

/* Extract named declarations from a JSX module and run them
   against a stub store, the same pattern the afternoon Nova
   pins use, so the real module code is what runs. */
function extract(file, wanted, extra = {}) {
  const src = readFileSync(join(root, file), "utf8");
  const ast = parse(src, { sourceType: "module", plugins: ["jsx"] });
  const chunks = [];
  for (const name of wanted) {
    let found = null;
    for (const node of ast.program.body) {
      const decl = node.type === "ExportNamedDeclaration" ? node.declaration : node;
      if (!decl) continue;
      if (decl.type === "FunctionDeclaration" && decl.id && decl.id.name === name) found = decl;
      if (decl.type === "VariableDeclaration" && decl.declarations.some((d) => d.id && d.id.name === name)) found = decl;
    }
    assert.ok(found, `${name} must be declared in ${file}`);
    chunks.push(src.slice(found.start, found.end).replace(/^export\s+/, ""));
  }
  const context = vm.createContext({ ...extra });
  vm.runInContext(
    transformSync(chunks.join("\n") + `\n;globalThis.__x = { ${wanted.join(", ")} };`, { loader: "jsx" }).code,
    context,
  );
  return { x: context.__x, src };
}
const asJSON = (v) => JSON.parse(JSON.stringify(v));

const learnMem = new Map();
const learnStore = {
  getItem: (k) => (learnMem.has(k) ? learnMem.get(k) : null),
  setItem: (k, v) => { learnMem.set(k, String(v)); },
  removeItem: (k) => { learnMem.delete(k); },
};
const learn = extract("src/LearnView.jsx", [
  "PROFILE_KEY", "QUIRKS_KEY", "QUIRK_GAG_COOLDOWN_MS",
  "loadJSON", "saveJSON", "saveProfile", "todayKey", "dayKeyOffset",
  "touchStreak", "streakOnRead", "loadNovaQuirks", "recordNovaVisit", "gagDue",
], { localStorage: learnStore });
const L = learn.x;

const pop = extract("src/NovaSidebarPop.jsx", [
  "POP_FIRST_LINE", "POP_LINES", "POP_GAP_MS", "POP_LONG_GAP_MS",
  "POP_DISMISSAL_STRETCH", "POP_IGNORE_STOP", "POP_MIN_SESSION_MS",
  "popGapMs", "popBlocked", "popEligible", "popLineFor",
  "recordPop", "recordPopDismissal", "recordPopIgnore",
]).x;

const eggMem = new Map();
const egg = extract("src/NovaEgg.jsx", [
  "EGG_STORE_KEY", "EGG_BASE_COOLDOWN_MS", "EGG_LONG_COOLDOWN_MS",
  "EGG_CELEBRATE_COOLDOWN_MS", "WORDMARK_GAP_MS", "WORDMARK_CLICKS",
  "eggCooldownMs", "eggBlocked", "eggEligible", "eggCelebrateEligible",
  "countWordmarkClick", "recordEggAppearance", "recordEggDismissal",
  "loadEggStore", "saveEggStore",
], {
  localStorage: {
    getItem: (k) => (eggMem.has(k) ? eggMem.get(k) : null),
    setItem: (k, v) => { eggMem.set(k, String(v)); },
    removeItem: (k) => { eggMem.delete(k); },
  },
}).x;

const deskMem = new Map();
globalThis.localStorage = {
  getItem: (k) => (deskMem.has(k) ? deskMem.get(k) : null),
  setItem: (k, v) => { deskMem.set(k, String(v)); },
  removeItem: (k) => { deskMem.delete(k); },
};
const { buildDeskData } = await import("../src/desk/deskData.js");

console.log("\nOpening Nova earns no day and spends no freeze");
await test("streakOnRead shows the run ending today or yesterday and writes nothing", () => {
  const today = L.dayKeyOffset(0);
  const yesterday = L.dayKeyOffset(-1);
  const dayBefore = L.dayKeyOffset(-2);
  learnMem.set(L.PROFILE_KEY, "sentinel");
  const doneToday = { days: [dayBefore, yesterday, today], bridged: [], freezes: 1, streak: 99 };
  const readToday = L.streakOnRead(doneToday);
  assert.equal(readToday.streak, 3);
  assert.equal(doneToday.streak, 99, "the stored profile object was mutated");
  const openToday = { days: [dayBefore, yesterday], bridged: [], freezes: 1, streak: 99 };
  assert.equal(L.streakOnRead(openToday).streak, 2, "today still open keeps the run ending yesterday");
  assert.deepEqual(asJSON(openToday.days), [dayBefore, yesterday], "reading added a day");
  assert.equal(openToday.freezes, 1, "reading spent a freeze");
  assert.equal(learnMem.get(L.PROFILE_KEY), "sentinel", "reading saved the profile");
});
await test("a missed yesterday with a freeze held reads at risk, unspent and unbridged", () => {
  const dayBefore = L.dayKeyOffset(-2);
  const dayBeforeThat = L.dayKeyOffset(-3);
  const p = { days: [dayBeforeThat, dayBefore], bridged: [], freezes: 1, streak: 2 };
  const read = L.streakOnRead(p);
  assert.equal(read.streak, 2, "the salvageable run still shows");
  assert.equal(read.freezes, 1, "the freeze is not spent by opening Nova");
  assert.deepEqual(asJSON(read.days), [dayBeforeThat, dayBefore], "yesterday was bridged by a visit");
  assert.deepEqual(asJSON(read.bridged), []);
  const noFreeze = { ...p, freezes: 0 };
  assert.equal(L.streakOnRead(noFreeze).streak, 0, "a missed yesterday with no freeze ends the run");
  const twoMissed = { days: [L.dayKeyOffset(-3)], bridged: [], freezes: 2, streak: 1 };
  assert.equal(L.streakOnRead(twoMissed).streak, 0, "one freeze cannot bridge two missed days on read");
  assert.equal(L.streakOnRead(null).streak, 0);
  assert.equal(L.streakOnRead({ days: "junk", freezes: "x" }).streak, 0);
});
await test("touchStreak on completion bridges once and a second touch spends nothing", () => {
  const p = { days: [L.dayKeyOffset(-3), L.dayKeyOffset(-2)], bridged: [], freezes: 1, streak: 2 };
  const touched = L.touchStreak(p);
  assert.equal(touched.streak, 4, "two learned days, the bridged day, and today");
  assert.equal(touched.freezes, 0, "the freeze was spent by learning, once");
  assert.deepEqual(asJSON(touched.bridged), [L.dayKeyOffset(-1)]);
  assert.ok(touched.days.includes(L.todayKey()));
  const again = L.touchStreak(touched);
  assert.equal(again.streak, 4);
  assert.equal(again.freezes, 0, "a second completion the same day spends no second freeze");
  assert.deepEqual(asJSON(again.bridged), [L.dayKeyOffset(-1)], "the bridged day did not duplicate");
  const saved = JSON.parse(learnMem.get(L.PROFILE_KEY));
  assert.equal(saved.streak, 4, "the completion saved the streak");
});
await test("mount, import, and Player exit read only; completion handlers touch", () => {
  const src = learn.src;
  assert.ok(!src.includes("setProfile(touchStreak(loadProfile()))"),
    "a read path still touches the streak");
  // Evening wave Dec 18 (M2): the cross tab storage listener is a
  // fourth read only reload. It still never touches the streak.
  assert.equal((src.match(/setProfile\(streakOnRead\(loadProfile\(\)\)\)/g) || []).length, 4,
    "mount, import, Player exit, and the storage listener all read the streak");
  assert.ok(src.includes("if (Array.isArray(doneLessons) && doneLessons.length) p = touchStreak(p);"),
    "lesson completion through handleProgress does not touch");
  assert.ok(src.includes("p = touchStreak(p);\n      saveProfile(p);"),
    "builtin lesson completion does not touch");
  assert.ok(src.includes("setProfile((prev) => touchStreak({ ...(prev || loadProfile()) }));"),
    "review completion does not touch");
  assert.ok(src.includes("touchStreak(recordBenchSitting(prev || loadProfile(), todayKey()))"),
    "review bench completion does not touch");
});

console.log("\nDesk rows never hand React a nonstring title or name");
await test("corrupt saved, history, collection, and away rows drop or read as absent", () => {
  deskMem.clear();
  const data = buildDeskData({
    saved: [{ title: { x: 1 }, abstract: { y: 2 }, journal: { z: 3 }, year: { w: 4 }, savedAt: Date.now() }],
    history: [{ title: { x: 1 }, ts: 1 }, { title: { x: 1 }, ts: 2 }],
    collections: [{ id: { x: 1 }, name: { x: 1 } }, { id: "c2", title: ["T"] }, null, "junk"],
    away: [{ id: { x: 1 }, title: { x: 1 }, material: { x: 1 }, state: { x: 1 } }, null],
  });
  assert.deepEqual(data.queue, [], "a corrupt saved title or history title made a queue row");
  assert.deepEqual(data.projects, [], "a corrupt collection name made a project row");
  assert.deepEqual(data.away, [], "a corrupt away line survived");
  assert.ok(data.intake, "the empty desk shape still stands");
});
await test("readable rows keep their words; unreadable detail fields fall away", () => {
  deskMem.clear();
  const data = buildDeskData({
    saved: [{
      title: "  Axolotl hearts  ", abstract: { y: 2 }, summary: "They regrow. Slowly.",
      journal: { z: 3 }, year: { w: 4 }, savedAt: Date.now(), collectionId: "Hearts",
    }],
    history: [],
    collections: [{ id: { x: 1 }, name: { x: 1 }, title: "Hearts" }],
    away: [{ id: 7, title: "Held work", material: "Something moved.", state: "broken" }],
  });
  const reading = data.queue.find((q) => q.kind === "reading");
  assert.equal(reading.title, "Axolotl hearts");
  assert.equal(reading.material, "They regrow. Slowly.", "the readable summary stands in for the corrupt abstract");
  assert.deepEqual(data.projects, [{ id: "Hearts", name: "Hearts", unfinished: "1 paper" }]);
  assert.equal(data.away.length, 1);
  assert.equal(data.away[0].id, 7, "a numeric away id keeps its type");
  assert.equal(data.away[0].title, "Held work");
  assert.equal(data.away[0].state, "broken");
});
await test("journal and year meta still reads when both are real", () => {
  deskMem.clear();
  const data = buildDeskData({
    saved: [{ title: "A paper", journal: "Nature", year: 2024, savedAt: Date.now() }],
    history: [], collections: [],
  });
  const reading = data.queue.find((q) => q.kind === "reading");
  assert.equal(reading.material, "Nature, 2024");
});
await test("every emitted row field React renders is a string", () => {
  deskMem.set("cerebrum-derive-v1", JSON.stringify({
    doc: {
      id: "d1", title: { x: 1 }, starter: false, done: false, updatedAt: Date.now(),
      steps: [{ id: "a", statement: { x: 1 }, lastState: "broken", lastFault: { x: 1 } }],
      seedStatements: [], scars: [], disputes: [],
    },
    ladder: {},
  }));
  const data = buildDeskData({
    saved: [{ title: "A paper", abstract: ["x"], journal: 42, year: true, savedAt: Date.now() }],
    history: [{ title: "Same question", ts: 1 }, { title: "Same question", ts: 2 }],
    collections: [{ id: 9, name: "Shelf" }],
    away: [{ id: "a1", title: "Held work", material: "Moved.", state: { x: 1 }, kind: { x: 1 } }],
  });
  for (const row of [...data.queue, ...data.away]) {
    assert.equal(typeof row.title, "string", `${row.kind || "away"} title is not a string`);
    assert.equal(typeof row.material, "string", `${row.kind || "away"} material is not a string`);
    assert.equal(typeof row.state, "string", `${row.kind || "away"} state is not a string`);
  }
  for (const project of data.projects) {
    assert.equal(typeof project.id, "string");
    assert.equal(typeof project.name, "string");
    assert.equal(typeof project.unfinished, "string");
  }
  const derivation = data.queue.find((q) => q.kind === "derivation");
  assert.equal(derivation.title, "Untitled steps");
  assert.equal(derivation.material, "Broken at step 1.");
  deskMem.clear();
});

console.log("\nCorrupt counters and future stamps heal");
await test("loadNovaQuirks coerces counters, drops future stamps, keeps the rest", () => {
  const now = Date.now();
  const future = now + 365 * 86400000;
  learnMem.set(L.QUIRKS_KEY, JSON.stringify({
    popCount: "x", popDismissals: -1, popIgnores: 2.9, lastPopAt: future,
    gagAt: future, shelfAt: "soon", hasVisitedNova: "false",
    pokes: { count: "x", lastAt: future, lockUntil: future, turns: { 1: -2, 2: 3.7 } },
    brain: { patience: 0.5 }, unknownField: "kept",
  }));
  const q = L.loadNovaQuirks();
  assert.equal(q.popCount, 0);
  assert.equal(q.popDismissals, 0);
  assert.equal(q.popIgnores, 2);
  assert.equal(q.lastPopAt, 0, "a future pop stamp reads as no stamp");
  assert.equal(q.gagAt, 0);
  assert.equal(q.shelfAt, 0);
  assert.equal(q.hasVisitedNova, false, "a corrupt visited flag does not retire the pop");
  assert.equal(q.pokes.count, 0);
  assert.equal(q.pokes.lastAt, 0);
  assert.ok(q.pokes.lockUntil > now && q.pokes.lockUntil <= now + 3600 * 1000 + 5000,
    "the poke lock is held to its own hour");
  assert.deepEqual(asJSON(q.pokes.turns), { 1: 0, 2: 3 });
  assert.equal(q.unknownField, "kept");
  learnMem.set(L.QUIRKS_KEY, JSON.stringify({ gagAt: 4242 }));
  const sparse = L.loadNovaQuirks();
  assert.equal(sparse.gagAt, 4242, "a real past stamp round trips");
  assert.ok(!("popCount" in sparse), "absent counters stay absent");
  assert.equal(L.gagDue({ gagAt: future }, now), true, "a future gag stamp is no stamp");
  assert.equal(L.recordNovaVisit({ hasVisitedNova: "false" }).hasVisitedNova, true,
    "mounting Nova heals a corrupt visited flag to true");
});
await test("the pop line is never undefined and its records heal", () => {
  const now = Date.now();
  for (const bad of ["x", -1, NaN, Infinity, null, undefined, {}, []]) {
    assert.equal(pop.popLineFor(bad), pop.POP_FIRST_LINE, `popCount ${String(bad)} spoke no line`);
  }
  assert.equal(pop.popLineFor(1), pop.POP_LINES[0]);
  assert.equal(pop.popLineFor(2.9), pop.POP_LINES[1], "a fractional count floors");
  assert.equal(pop.recordPop({ popCount: "x" }, now).popCount, 1);
  assert.equal(pop.recordPop({ popCount: -5 }, now).popCount, 1);
  assert.equal(pop.recordPopDismissal({ popDismissals: "x" }).popDismissals, 1);
  assert.equal(pop.recordPopIgnore({ popIgnores: -5 }).popIgnores, 1);
  assert.equal(pop.popGapMs({ popDismissals: "x", popIgnores: -5 }), pop.POP_GAP_MS);
  assert.equal(pop.popGapMs({ popDismissals: 1, popIgnores: 1 }), pop.POP_LONG_GAP_MS);
});
await test("a future pop stamp does not silence the pop", () => {
  const now = Date.now();
  const sess = { startedAt: now - 60000, popped: false };
  assert.equal(pop.popEligible({ lastPopAt: now + 365 * 86400000 }, {}, sess, now), true);
  assert.equal(pop.popEligible({ lastPopAt: "soon" }, {}, sess, now), true);
  assert.equal(pop.popEligible({ lastPopAt: now - 3600000 }, {}, sess, now), false,
    "a real recent pop still starts the gap");
  assert.equal(pop.popEligible({ popIgnores: "x" }, {}, sess, now), true,
    "a corrupt ignore count does not retire her");
  assert.equal(pop.popEligible({ popIgnores: 4 }, {}, sess, now), false,
    "four real ignores still retire her");
  assert.equal(pop.popEligible({ hasVisitedNova: "false" }, {}, sess, now), true);
  assert.equal(pop.popEligible({ hasVisitedNova: true }, {}, sess, now), false);
});
await test("a future egg stamp does not silence the egg and its store heals", () => {
  const now = Date.now();
  const future = now + 365 * 86400000;
  assert.equal(egg.eggEligible({ lastAt: future }, {}, {}, now), true);
  assert.equal(egg.eggCelebrateEligible({ lastAt: future }, {}, now), true);
  assert.equal(egg.eggEligible({ lastAt: now - 3600000 }, {}, {}, now), false,
    "a real recent visit still starts the cooldown");
  assert.equal(egg.recordEggDismissal({ dismissals: "x" }, now).dismissals, 1);
  assert.equal(egg.recordEggDismissal({ dismissals: -5 }, now).dismissals, 1);
  assert.equal(egg.eggCooldownMs({ dismissals: "x" }), egg.EGG_BASE_COOLDOWN_MS);
  assert.equal(egg.eggCooldownMs({ dismissals: 2 }), egg.EGG_LONG_COOLDOWN_MS);
  eggMem.set(egg.EGG_STORE_KEY, JSON.stringify({ dismissals: "x", lastAt: future, sessionId: "s1" }));
  const store = egg.loadEggStore();
  assert.equal(store.dismissals, 0);
  assert.equal(store.lastAt, 0, "a future egg stamp reads as no stamp");
  assert.equal(store.sessionId, "s1", "the session bookkeeping rides along");
  eggMem.set(egg.EGG_STORE_KEY, JSON.stringify([1, 2]));
  assert.deepEqual(asJSON(egg.loadEggStore()), {});
  assert.equal(egg.countWordmarkClick({ count: "x", lastAt: future }, now).count, 1);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

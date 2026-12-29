/**
 * Lane B, Dec 29 2026. Dusty: answers always work, stop no ai
 * could respond. Root map Dec 27 specimens: ears pop had good
 * papers and synthesis still failed with no citations into an
 * assembled answer. Legs shake and eyes water gathered papers,
 * the gate left zero citable, and no plain language second rung
 * ran. Hiccups was written from the wrong shelf because literal
 * phrase constraints pulled it there.
 *
 * Pins: a pinned shelf synthesis retry on a small prompt with
 * the good papers named by their shelf numbers, a plain
 * language rescue query and rung for the zero citable gate,
 * literal constraints dropped on plain why questions while real
 * constraints stand, and no busy or try again later copy on the
 * answer paths in functions. Assembled stays labeled as
 * assembled, as the last honest resort only.
 *
 * Run with: node tests/synthesis-rescue-dec29-laneB.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");
const docSrc = readFileSync(join(root, "functions/api/document.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const earPapers = [
  { title: "Eustachian tube function during air travel", journal: "Aviat Space Environ Med", year: 2019, relevance: 97,
    abstract: "Cabin pressure falls as the plane climbs. The eustachian tube opens when a person swallows or yawns, and air moves between the middle ear and the throat until pressure on both sides of the eardrum matches. When the tube stays shut, the pressure difference stretches the eardrum and the ear feels full. ".repeat(6) },
  { title: "Middle ear pressure equalization in flight", journal: "J Laryngol Otol", year: 2021, relevance: 91,
    abstract: "Middle ear pressure tracks ambient pressure only when the eustachian tube opens. Swallowing and yawning open the tube. A sudden opening equalizes the pressure and the eardrum snaps back, which the person hears as a pop. ".repeat(6) },
  { title: "Barotrauma of the middle ear", journal: "Clin Otolaryngol", year: 2018, relevance: 84,
    abstract: "Descent raises cabin pressure. If the eustachian tube does not open, the middle ear sits below ambient pressure and the tympanic membrane is pulled inward. Equalization by swallowing relieves the difference. ".repeat(6) },
  { title: "A case report of ear fullness after a flight", journal: "Case Rep", year: 2022, relevance: 70,
    abstract: "One passenger reported ear fullness after landing. Examination showed a retracted eardrum. Symptoms settled over two days without treatment. ".repeat(6) },
  { title: "Sagittal plane kinematics of the jaw", journal: "J Biomech", year: 2020, relevance: 40,
    abstract: "Jaw motion in the sagittal plane was measured in twelve adults. ".repeat(6) },
];

await test("ears shape: pinned retry keeps shelf numbers and only the good papers", () => {
  assert.equal(typeof S.buildPinnedSynthesisRetryMessages, "function", "pinned builder missing");
  const msgs = S.buildPinnedSynthesisRetryMessages({
    query: "Why do my ears pop on a plane?",
    papers: earPapers,
  });
  const user = msgs[msgs.length - 1].content;
  assert.ok(user.includes("[1] Eustachian tube function"), "top paper not pinned at its shelf number");
  assert.ok(user.includes("[2] Middle ear pressure"), "second paper not pinned");
  assert.ok(user.includes("[3] Barotrauma"), "third paper not pinned");
  assert.ok(!user.includes("Sagittal plane"), "weak shelf tail rode into the pinned prompt");
  assert.match(user, /mechanism/i, "pinned prompt never asks for the mechanism first");
  assert.match(user, /at least (two|2)/i, "pinned prompt does not require multiple sources");
  const total = msgs.reduce((n, m) => n + String(m.content).length, 0);
  assert.ok(total < 9000, "pinned prompt is not smaller than the compact prompt that failed: " + total);
});

await test("pinned plan fires on good shelf papers and stands down honestly without them", () => {
  assert.equal(typeof S.planPinnedSynthesisRetry, "function", "pinned planner missing");
  const fire = S.planPinnedSynthesisRetry({ evidenceCount: 8, msLeftMs: 12000, factCheckOn: true });
  assert.equal(fire.fire, true, "good shelf with time left does not fire: " + JSON.stringify(fire));
  assert.ok(fire.closeMs >= 1500, "close window is not a real chance");
  const thin = S.planPinnedSynthesisRetry({ evidenceCount: 1, msLeftMs: 12000, factCheckOn: true });
  // Lane C, eyes specimen: a one paper shelf pins that paper
  // and ships scoped to it. The multiple source rule still
  // binds whenever the shelf holds a second paper.
  assert.equal(thin.fire, true, "one paper shelf cannot pin its only paper");
  const late = S.planPinnedSynthesisRetry({ evidenceCount: 8, msLeftMs: 2000, factCheckOn: true });
  assert.equal(late.fire, false, "no time left still fires and eats the assembly reserve");
});

await test("pinned acceptance needs two distinct pinned citations that bind", () => {
  assert.equal(typeof S.pinnedRetryAcceptable, "function", "pinned acceptance missing");
  const good = "## The short answer\n\nCabin pressure changes in flight, and the eustachian tube opens when you swallow or yawn so middle ear pressure can match it [1][2]. When the tube opens suddenly the eardrum snaps back and you hear a pop [2].";
  assert.equal(S.pinnedRetryAcceptable(good, earPapers, [1, 2, 3]), true, "bound two source draft refused");
  const oneSource = "## The short answer\n\nThe eustachian tube opens when you swallow [1].";
  assert.equal(S.pinnedRetryAcceptable(oneSource, earPapers, [1, 2, 3]), false, "single source draft accepted");
  const offShelf = good.replace("[1][2]", "[4][5]").replace("[2].", "[5].");
  assert.equal(S.pinnedRetryAcceptable(offShelf, earPapers, [1, 2, 3]), false, "citations outside the pinned set accepted");
  const uncited = "## The short answer\n\nYour ears pop because pressure changes in flight and swallowing helps it even out.";
  assert.equal(S.pinnedRetryAcceptable(uncited, earPapers, [1, 2, 3]), false, "uncited draft accepted");
});

await test("handler wiring: pinned retry runs after the citation retry and after the final sweep", () => {
  assert.ok(src.includes("runPinnedSynthesisRetry"), "pinned retry is not wired in the handler");
  assert.ok(src.includes('wave: "pinned"') || src.includes('"pinned"'),
    "pinned retry legs are not named in the attempt trail");
  const flip = src.indexOf("uncitedAnswerFallback = true");
  const pinned = src.indexOf("runPinnedSynthesisRetry", src.indexOf("CITATION QUALITY CHECK"));
  assert.ok(pinned > 0 && pinned < flip, "pinned retry does not run before the uncited flip to assembled");
});

await test("legs and eyes shape: plain language rescue query keeps everyday words, drops the asking frame", () => {
  assert.equal(typeof S.plainLanguageRescueQuery, "function", "plain rescue query builder missing");
  assert.equal(S.plainLanguageRescueQuery("Why do my legs shake after a hard workout?"),
    "legs shake hard workout");
  const eyes = S.plainLanguageRescueQuery("Why do my eyes water when the wind blows?");
  assert.ok(eyes.includes("eyes") && eyes.includes("water") && eyes.includes("wind"),
    "eyes rescue query lost its content words: " + eyes);
  assert.ok(!eyes.includes('"'), "rescue query quotes a literal phrase: " + eyes);
});

await test("handler wiring: zero citable gate runs the plain language rung and records it", () => {
  assert.ok(src.includes("plainLanguageRescue"), "plain language rung is not wired in the gather");
  assert.ok(src.includes("thinShelfRescuePlan({"), "rung is not gated on the thin shelf plan, zero citable included");
  assert.ok(src.includes("diag.plainLanguageRescue"), "rung outcome is not recorded on the diag");
});

await test("eyes phrasing reaches its bridge topic like the other plain shapes", () => {
  assert.equal(S.bridgeMechanismTopic("Why do my eyes water when the wind blows?"), "eyes water wind");
  assert.equal(S.bridgeMechanismTopic("Why do my legs shake after a hard workout?"), "legs shake workout");
});

await test("hiccups shape: literal phrase constraints drop on a plain why question", () => {
  const a = S.analyzeQuery("Why do I get hiccups after eating too fast?");
  assert.deepEqual(a.constraints, [], "glued everyday phrase still binds as a constraint: " + JSON.stringify(a.constraints));
  assert.ok(!/Every paper must mention/.test(a.plainEnglish),
    "plain English still promises a literal phrase match: " + a.plainEnglish);
  const legs = S.analyzeQuery("Why do my legs shake after a hard workout?");
  assert.deepEqual(legs.constraints, [], "legs shake hard still binds: " + JSON.stringify(legs.constraints));
});

await test("control: real constraints stand on research questions", () => {
  const waste = S.analyzeQuery("Studies involving black soldier fly larvae waste oil substrates");
  assert.ok(waste.constraints.some((c) => c.phrase === "waste oil" && c.level === "required"),
    "learned waste oil constraint dropped");
  const creatine = S.analyzeQuery("Does creatine cause hair loss in men over 40?");
  assert.ok(creatine.constraints.length > 0, "creatine hair loss constraint dropped");
  const method = S.analyzeQuery("How is manganese peroxidase activity measured?");
  assert.ok(method.constraints.length > 0, "method question constraint dropped");
});

await test("no busy or try again later copy on the answer paths in functions", () => {
  assert.ok(!/AI providers were temporarily unavailable/.test(src),
    "search still tells the reader the providers were unavailable");
  assert.ok(!/try again later/i.test(docSrc),
    "document analysis still says try again later");
  assert.ok(src.includes("acquireSearchSlotWithWait"),
    "queue denial still returns busy at once with no in request wait");
});

await test("queue wait reacquires inside the request before any busy answer", async () => {
  const Q = await import(join(root, "functions/lib/searchPriority.js"));
  assert.equal(typeof Q.acquireSearchSlotWithWait, "function", "queue wait helper missing");
  let calls = 0;
  const slot = await Q.acquireSearchSlotWithWait({}, false, null, {
    acquire: async () => (++calls < 3
      ? { allowed: false, priority: "standard", active: 17 }
      : { allowed: true, priority: "standard", active: 16 }),
    sleep: async () => {},
  });
  assert.equal(slot.allowed, true, "slot that freed during the wait was not taken");
  assert.equal(calls, 3, "wait did not reacquire: " + calls);
  let denied = 0;
  const still = await Q.acquireSearchSlotWithWait({}, false, null, {
    acquire: async () => { denied++; return { allowed: false, priority: "standard", active: 17 }; },
    sleep: async () => {},
  });
  assert.equal(still.allowed, false, "a full queue was reported allowed");
  assert.ok(denied >= 2 && denied <= 4, "wait is unbounded or absent: " + denied + " acquires");
});

await test("assembled copy stays labeled assembled, never dressed as written", () => {
  assert.ok(src.includes("assembled from the papers without AI synthesis")
    || src.includes("assembled directly from the papers"),
    "assembled closing line lost its honest label");
});

console.log(`\nsynthesis-rescue-dec29-laneB: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";

/* Lane C, afternoon Dec 18: client history behavior.
   H1 retention, M2 kept and lastOpened mapping, M3 no resurrection,
   M4 paused sync refusal, M6 local search over answer and paper text.
   Pure helpers are extracted from the real source and run. Wiring that
   lives inside the component is pinned by source checks on the exact
   mutation sites. */

const app = fs.readFileSync("src/CerebrumApp.jsx", "utf8");
const settings = fs.readFileSync("src/settings.jsx", "utf8");
const ast = parse(app, { sourceType: "module", plugins: ["jsx"] });
const wanted = ["saveInvestigation", "trimHistoryList", "historySearchText"];
const nodes = ast.program.body.filter(
  (n) => n.type === "FunctionDeclaration" && wanted.includes(n.id.name)
);
for (const name of wanted) {
  assert.ok(nodes.some((n) => n.id.name === name), `${name} must be a top level function`);
}
const js = transformSync(nodes.map((n) => app.slice(n.start, n.end)).join("\n"), { loader: "js" }).code;
const ctx = vm.createContext({});
vm.runInContext(js, ctx);
const { saveInvestigation, trimHistoryList, historySearchText } = ctx;

let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`ok ${name}`); };
const entry = (i, extra = {}) => ({
  id: `h${i}`, title: `Title ${i}`, ts: i,
  turns: [{ id: i, q: `Question ${i}`, answer: `Answer ${i}` }],
  allSources: [], ...extra,
});

// H1: an account sized list must not shrink to 40 on one new ask.
check("H1 save keeps an 80 entry list whole", () => {
  const list = Array.from({ length: 80 }, (_, i) => entry(1000 - i));
  const next = saveInvestigation(list, [{ id: 9999, q: "New ask", answer: "A" }], [], 5000);
  assert.equal(next.length, 81);
});
check("H1 save caps at the account size of 500, dropping oldest first", () => {
  const list = Array.from({ length: 500 }, (_, i) => entry(2000 - i));
  const next = saveInvestigation(list, [{ id: 9999, q: "New ask", answer: "A" }], [], 5000);
  assert.equal(next.length, 500);
  assert.equal(next[0].turns[0].id, 9999);
  assert.ok(!next.some((e) => e.turns[0].id === 1501), "oldest entry drops");
});
check("H1 persistence trim keeps 250 and caps at 500", () => {
  assert.equal(trimHistoryList(Array.from({ length: 250 }, (_, i) => entry(i))).length, 250);
  assert.equal(trimHistoryList(Array.from({ length: 600 }, (_, i) => entry(i))).length, 500);
});
check("H1 history push surfaces the skipped count", () => {
  assert.match(app, /libraryPush\("history", history\)\.then/);
  assert.match(app, /investigation\$\{skipped === 1 \? " was" : "s were"\} not saved to your account/);
  assert.ok(!/history\.slice\(0, Math\.max\(40/.test(app), "no 40 entry persistence slice remains");
});

// M2: kept entries exempt from trimming, kept and lastOpened mapped.
check("M2 pinned entry survives 40 and more new asks", () => {
  let list = [entry(1, { kept: true })];
  for (let i = 0; i < 60; i++) list = saveInvestigation(list, [{ id: 100 + i, q: `Q${i}` }], [], i);
  assert.ok(list.some((e) => e.turns[0].id === 1 && e.kept), "pinned entry still there");
});
check("M2 kept entries survive past the 500 cap", () => {
  const list = [entry(1, { kept: true }), ...Array.from({ length: 500 }, (_, i) => entry(3000 - i))];
  const next = saveInvestigation(list, [{ id: 9999, q: "New" }], [], 9);
  assert.ok(next.some((e) => e.turns[0].id === 1), "kept entry kept");
  assert.equal(next.length, 500);
  assert.equal(trimHistoryList(list).length, 500);
  const manyKept = Array.from({ length: 510 }, (_, i) => entry(i, { kept: true }));
  assert.equal(trimHistoryList(manyKept).length, 510);
});
check("M2 mapServerHistory carries kept and lastOpened", () => {
  const line = app.split("\n").find((l) => l.includes("const mapServerHistory"));
  assert.ok(line && line.includes("kept"), "kept mapped");
  assert.ok(line && line.includes("lastOpened"), "lastOpened mapped");
});
check("M2 vault payload and apply carry kept and lastOpened", () => {
  const line = app.split("\n").find((l) => l.includes("const zkInvPayload"));
  assert.ok(line.includes("kept") && line.includes("lastOpened"), "payload carries both");
  assert.ok(line.includes("id: h.id"), "payload carries id from lane B merge");
  const apply = app.slice(app.indexOf("const applyVaultItems"), app.indexOf("const zkVaultExists"));
  assert.ok(apply.includes("kept") && apply.includes("lastOpened"), "apply maps both");
});

// M3: delete or clear of the open thread cannot resurrect on follow up.
check("M3 deleted first turn ids are remembered and save refuses them", () => {
  assert.match(app, /deletedThreadIdsRef/);
  assert.match(app, /deletedThreadIdsRef\.current\.has\(nextTurns\[0\]/);
});
check("M3 ledger delete and library remove clear the open thread", () => {
  const clears = app.match(/forgetHistoryEntry\(h\)/g) || [];
  assert.ok(clears.length >= 2, `both delete sites wired, saw ${clears.length}`);
});
check("M3 settings clear routes through the thread clearing callback", () => {
  assert.match(settings, /onClearHistory/);
  assert.match(app, /onClearHistory: clearHistoryAndThread/);
});

// M4: history mutations refuse while readable sync is paused.
check("M4 every history mutation site runs the refusal guard", () => {
  assert.match(app, /const refuseHistoryChange = \(\) => refuseSavedChange\(\)/);
  const guards = app.match(/refuseHistoryChange\(\)/g) || [];
  assert.ok(guards.length >= 6, `rename, delete, remove, pin, undo and clear sites guarded, saw ${guards.length}`);
  assert.match(settings, /vaultCtl\.refuseChange\(\)[^\n]*onClearHistory|onClearHistory[^\n]*vaultCtl\.refuseChange/);
});

// M6: local search matches answer and paper text.
check("M6 search text covers answer body and paper titles", () => {
  const h = {
    title: "Coffee", allSources: [{ title: "Caffeine and sleep architecture", authors: "Roe" }],
    turns: [{ id: 1, q: "Does coffee help", answer: "It blocks adenosine receptors.", sources: [{ title: "Adenosine review" }] }],
  };
  const text = historySearchText(h).toLowerCase();
  assert.ok(text.includes("adenosine receptors"), "answer text searchable");
  assert.ok(text.includes("sleep architecture"), "paper title searchable");
  assert.ok(text.includes("adenosine review"), "turn paper title searchable");
});
check("M6 both history filters use the full search text", () => {
  const uses = app.match(/historySearchText\(h\)/g) || [];
  assert.ok(uses.length >= 2, `Answers and Library filters, saw ${uses.length}`);
});
check("M6 malformed turns and sources do not crash search text", () => {
  assert.equal(typeof historySearchText({ title: "x", turns: "nope", allSources: {} }), "string");
  assert.equal(typeof historySearchText(null), "string");
});

console.log(`\n${passed} passed, 0 failed`);

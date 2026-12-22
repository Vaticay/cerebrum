/* Evidence event log and the Desk's away news, propagation slice
 * one, 2026-11-29.
 *
 * Pins, against the real modules and a real SQL store (node:sqlite
 * behind a D1 shaped adapter, no network; the Semantic Scholar
 * fetch is stubbed through ingestAnchor's own fetchImpl seam):
 *   A settle that moves a claim's state records exactly one event
 *   with the counts it rests on. The same settle replayed records
 *   no second event. A flip to contradicting only records broken;
 *   a settle turning split records cannot check; an empty first
 *   settle records nothing.
 *   Retraction recording follows the settled rule: one channel
 *   records reported, a replay records nothing, a second channel
 *   records the move to retracted, and an unknown resolution
 *   records nothing at all.
 *   The Desk reader: lines built from recorded events name the
 *   working, the claim, the fault, and its counts, count the
 *   lines resting on the claim, and word a single channel report
 *   as cannot check, never as a break. An event older than the
 *   last visit stamp is never returned by the reader query, and
 *   an event already seen builds no line.
 *   Settings: the away store joins the workspace machinery,
 *   read, planned, applied, and cleared, lifted the way the
 *   export honesty suite lifts its helpers.
 */

import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import vm from "node:vm";

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log("ok   " + name); }
  else { fail++; console.log("FAIL " + name); }
}

/* A D1 shaped adapter over a real in memory SQLite store, so the
 * writers' SQL runs exactly as written. */
function makeDb() {
  const raw = new DatabaseSync(":memory:");
  const wrap = (sql) => {
    let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async first() {
        const r = raw.prepare(sql).get(...args);
        return r === undefined ? null : r;
      },
      async all() { return { results: raw.prepare(sql).all(...args) }; },
      async run() {
        const info = raw.prepare(sql).run(...args);
        return { meta: { changes: Number(info.changes) } };
      },
    };
    return stmt;
  };
  return {
    prepare: (sql) => wrap(sql),
    async exec(sql) { raw.exec(sql); },
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

const env = { DB: makeDb() };
const DOI = "10.1001/jama.1995.03530180054036";

const { ingestAnchor } = await import("../functions/lib/statements.js");
const events = await import("../functions/lib/events.js");
const { combineRetractionSignals } = await import("../functions/lib/retraction.js");

function s2Fetch(payload) {
  return async (url) => {
    if (String(url).includes("/citations?")) {
      return { status: 200, ok: true, json: async () => payload };
    }
    return { status: 200, ok: true, json: async () => ({ citationCount: 4 }) };
  };
}
function citing(paperId, text) {
  return {
    contexts: [text],
    intents: ["result"],
    isInfluential: false,
    citingPaper: { paperId, title: "Citing paper " + paperId, year: 2024, externalIds: { DOI: "10.5555/" + paperId } },
  };
}
const SUPPORTING = { data: [
  citing("p1", "Our results confirm the earlier findings on sugar and activity in children."),
  citing("p2", "Our findings corroborate the original report and replicate its results."),
]};
const CONTRADICTING = { data: [
  citing("p3", "In contrast to the earlier claim, our data found no effect of sugar on activity."),
  citing("p4", "These results contradict the original findings and are inconsistent with them."),
]};
const SPLIT = { data: [
  citing("p1", "Our results confirm the earlier findings on sugar and activity in children."),
  citing("p3", "In contrast to the earlier claim, our data found no effect of sugar on activity."),
]};

/* 1. First settle: nothing held to supported records one event. */
await ingestAnchor(env, DOI, { fetchImpl: s2Fetch(SUPPORTING) });
let log = await events.readEvents(env, [DOI], 0);
check("first settle to supported records exactly one event", log.length === 1);
check("the event is a claim state change from cannot check to supported",
  log.length === 1 && log[0].kind === "claim_state" && log[0].beforeState === "cannot check" && log[0].afterState === "supported");
check("the event carries the counts it rests on",
  log.length === 1 && log[0].detail.afterCounts.supporting === 2 && log[0].detail.afterCounts.contradicting === 0);

/* 2. The same settle replayed records no second event. */
await ingestAnchor(env, DOI, { fetchImpl: s2Fetch(SUPPORTING) });
log = await events.readEvents(env, [DOI], 0);
check("a replayed settle records no second event", log.length === 1);

/* 3. A flip to contradicting only records supported to broken. */
await ingestAnchor(env, DOI, { fetchImpl: s2Fetch(CONTRADICTING), force: true });
log = await events.readEvents(env, [DOI], 0);
check("a flip to contradicting only records a second event", log.length === 2);
check("the flip reads supported to broken with contradicting counts",
  log.length === 2 && log[0].beforeState === "supported" && log[0].afterState === "broken" &&
  log[0].detail.afterCounts.contradicting === 2 && log[0].detail.afterCounts.supporting === 0);

/* 4. A settle turning split records broken to cannot check. */
await ingestAnchor(env, DOI, { fetchImpl: s2Fetch(SPLIT), force: true });
log = await events.readEvents(env, [DOI], 0);
check("a split settle records a third event reading broken to cannot check",
  log.length === 3 && log[0].beforeState === "broken" && log[0].afterState === "cannot check");

/* 5. An empty first settle on a fresh DOI records nothing. */
const DOI_EMPTY = "10.1000/empty.1";
await ingestAnchor(env, DOI_EMPTY, { fetchImpl: s2Fetch({ data: [] }) });
check("an empty first settle records no event", (await events.readEvents(env, [DOI_EMPTY], 0)).length === 0);

/* 6. The since filter: an event at or before the stamp is not news. */
const newest = log[0];
check("readEvents since the newest event returns nothing",
  (await events.readEvents(env, [DOI], newest.changedAt)).length === 0);
check("readEvents since just before the newest event returns it",
  (await events.readEvents(env, [DOI], newest.changedAt - 1)).length >= 1);

/* 7. Retraction recording: one channel, replay, second channel. */
const oneChannel = combineRetractionSignals({
  crossref: { notices: [{ kind: "retraction", date: "2026-11-20", via: "Retraction Watch" }] },
  europepmc: null,
  openalex: null,
});
check("one channel combines to reported, not retracted", oneChannel.status === "reported");
const rec1 = await events.recordRetractionChange(env, { doi: DOI, beforeStatus: null, verdict: oneChannel, changedAt: 1000 });
check("a first single channel verdict records a reported event", !!rec1 && rec1.afterState === "reported");
const rec2 = await events.recordRetractionChange(env, { doi: DOI, beforeStatus: "reported", verdict: oneChannel, changedAt: 2000 });
check("the same verdict replayed records nothing", rec2 === null);
const twoChannels = combineRetractionSignals({
  crossref: { notices: [{ kind: "retraction", date: "2026-11-20", via: "Retraction Watch" }] },
  europepmc: null,
  openalex: { retracted: true },
});
check("two channels combine to retracted", twoChannels.status === "retracted");
const rec3 = await events.recordRetractionChange(env, { doi: DOI, beforeStatus: "reported", verdict: twoChannels, changedAt: 3000 });
check("a second channel settling it records reported to retracted", !!rec3 && rec3.beforeState === "reported" && rec3.afterState === "retracted");
const unknown = combineRetractionSignals({});
const rec4 = await events.recordRetractionChange(env, { doi: DOI, beforeStatus: "retracted", verdict: unknown, changedAt: 4000 });
check("an unknown resolution never moves the record", rec4 === null && unknown.status === "unknown");
const quietFirst = await events.recordRetractionChange(env, {
  doi: DOI_EMPTY, beforeStatus: null,
  verdict: combineRetractionSignals({ crossref: { notices: [] } }),
  changedAt: 5000,
});
check("a first resolution of none primes silently", quietFirst === null);

/* 8. The Desk reader, against the recorded events. */
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};
const deriveStore = await import("../src/derive/deriveStore.js");
const away = await import("../src/desk/awayChanges.js");
const { buildDeskData } = await import("../src/desk/deskData.js");

const doc = deriveStore.chainSeedDerivation(1000000);
check("the chain working rests on the event DOI", away.heldDois(doc, []).includes(DOI));
check("two lines rest on the chain claim", away.dependentsCount(doc, "chainclaim") === 2);

const allEvents = await events.readEvents(env, [DOI], 0);
const lines = away.buildAwayLines(allEvents, { doc, saved: [] }, []);
check("the reader builds one line per recorded event", lines.length === allEvents.length && lines.length === 5);
const brokenLine = lines.find((l) => l.state === "broken" && String(l.material).includes("contradicted"));
check("the broken line names the working, the claim, the fault, and its counts",
  !!brokenLine && brokenLine.title === doc.title &&
  brokenLine.material.includes("Sugar raises activity levels in children") &&
  brokenLine.material.includes("2 contradicting") &&
  brokenLine.material.includes("2 lines in this working rest on it"));
const reportedLine = lines.find((l) => l.material && l.material.includes("One source"));
check("a single channel report reads cannot check, never a break",
  !!reportedLine && reportedLine.state === "cannot check" &&
  reportedLine.material.includes("now reads cannot check, not broken") &&
  reportedLine.material.includes("Retraction Watch"));
const retractedLine = lines.find((l) => l.material && l.material.includes("was retracted"));
check("a settled retraction names the break and the paper",
  !!retractedLine && retractedLine.state === "broken" &&
  retractedLine.material.includes("The effect of sugar on behavior or cognition in children"));
check("an event already seen builds no line",
  away.buildAwayLines(allEvents, { doc, saved: [] }, allEvents.map((e) => e.id)).length === 0);
check("an event for unheld work builds no line",
  away.buildAwayLines([{ id: 99, doi: "10.9999/unheld.1", kind: "claim_state", beforeState: "supported", afterState: "broken", detail: { afterCounts: { supporting: 0, contradicting: 3, mentioning: 0 } }, changedAt: 5000 }], { doc, saved: [] }, []).length === 0);

mem.set("cerebrum-derive-v1", JSON.stringify({ doc, ladder: {} }));
const deskData = buildDeskData({ saved: [], history: [], collections: [], away: lines });
check("the desk data carries the away lines", Array.isArray(deskData.away) && deskData.away.length === lines.length);
const deskDataBare = buildDeskData({ saved: [], history: [], collections: [] });
check("a desk with no away lines is unchanged in shape", Array.isArray(deskDataBare.away) && deskDataBare.away.length === 0);

/* 9. The surface renders the section, and the app mounts the
 * wrapper that feeds it. Source pins in the repo's style. */
const tutorSrc = readFileSync(new URL("../src/desk/TutorDesk.jsx", import.meta.url), "utf8");
check("TutorDesk renders the While you were away section",
  tutorSrc.includes("While you were away") && tutorSrc.includes("AwaySection"));
const appSrc = readFileSync(new URL("../src/CerebrumApp.jsx", import.meta.url), "utf8");
check("the app mounts DeskHome for the desk view",
  appSrc.includes("DeskHome") && appSrc.includes("<DeskHome"));

/* 10. Settings: the away store round trip, lifted like the
 * export honesty suite lifts its helpers. */
function liftSettings() {
  const src = readFileSync(new URL("../src/settings.jsx", import.meta.url), "utf8");
  const names = ["workspaceCheckedDois", "readWorkspaceAwayState", "planWorkspaceAwayState", "applyWorkspaceAwayState", "clearWorkspaceAwayState"];
  let code = "const WORKSPACE_AWAY_KEY = \"cerebrum-away-v1\";\n";
  code += "function workspaceIsPlainObject(v) { return !!v && typeof v === \"object\" && !Array.isArray(v); }\n";
  code += "let __storage = null;\nfunction workspaceReadJSON(key, fallback) { try { const raw = __storage.getItem(key); if (raw == null) return fallback; const v = JSON.parse(raw); return v == null ? fallback : v; } catch { return fallback; } }\n";
  for (const name of names) {
    const start = src.indexOf("export function " + name);
    if (start < 0) return null;
    const end = src.indexOf("\n}\n", start);
    if (end < 0) return null;
    code += src.slice(start, end + 3).replace("export function", "function") + "\n";
  }
  code += "module.exports = { readWorkspaceAwayState, planWorkspaceAwayState, applyWorkspaceAwayState, clearWorkspaceAwayState, setStorage(s) { __storage = s; } };\n";
  const sandbox = { module: { exports: {} } };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.module.exports;
}
const settings = liftSettings();
check("the settings away helpers lift cleanly", !!settings);
if (settings) {
  const store2 = {
    m: new Map(),
    getItem(k) { return this.m.has(k) ? this.m.get(k) : null; },
    setItem(k, v) { this.m.set(k, String(v)); },
    removeItem(k) { this.m.delete(k); },
  };
  settings.setStorage(store2);
  globalThis.localStorage = store2;
  store2.setItem("cerebrum-away-v1", JSON.stringify({ lastVisitMs: 12345, seenIds: [1, 2, 3] }));
  const readBack = settings.readWorkspaceAwayState();
  check("the away reader returns the stored position in its shape",
    !!readBack && readBack.lastVisitMs === 12345 && readBack.seenIds.join(",") === "1,2,3");
  const plan = settings.planWorkspaceAwayState({ lastVisitMs: 999, seenIds: [7, "x", 8] });
  check("the away plan validates and cleans the section",
    !!plan && plan.lastVisitMs === 999 && plan.seenIds.join(",") === "7,8");
  check("the away plan refuses a malformed stamp",
    settings.planWorkspaceAwayState({ lastVisitMs: "soon", seenIds: [] }) === null);
  const applied = settings.applyWorkspaceAwayState(plan, store2);
  check("the away section applies and reads back",
    applied.ok === true && JSON.parse(store2.getItem("cerebrum-away-v1")).lastVisitMs === 999);
  settings.clearWorkspaceAwayState(store2);
  check("the away clear removes the store", store2.getItem("cerebrum-away-v1") === null);
}

console.log("\nevent-log-nov29: " + pass + " passed, " + fail + " failed");
if (fail) process.exit(1);

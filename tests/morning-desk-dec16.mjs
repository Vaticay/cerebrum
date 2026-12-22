/* Lane H, Dec 16 morning: desk away news past 20 held DOIs.
 *
 * The events endpoint keeps at most 20 DOIs per request and at
 * most 50 events per response (functions/api/events.js MAX_DOIS,
 * functions/lib/events.js EVIDENCE_EVENTS_RESPONSE_CAP). The old
 * client sent every held DOI in one GET query string, so DOIs
 * past 20 were dropped server side, a DOI holding a comma was
 * split into fragments by the comma join, and DeskHome then
 * advanced the visit stamp past news that was never delivered.
 *
 * Pins, against the real module with a stubbed fetch that
 * behaves the way the endpoint does (20 DOI cap, 50 event cap,
 * comma split on the GET form):
 *   Every held DOI is asked for, in POST batches of at most 20,
 *   comma DOIs intact in the body, results merged newest first.
 *   A batch that fails, throws, or answers junk returns null,
 *   which is the signal DeskHome already uses to hold the stamp.
 *   A response sitting exactly on the 50 event cap is split
 *   into smaller DOI batches until completeness is provable; a
 *   single DOI still on the cap returns null rather than
 *   advancing past possibly truncated news.
 *
 * Run with: node tests/morning-desk-dec16.mjs
 */

import { readFileSync } from "node:fs";
import { fetchAwayEvents } from "../src/desk/awayChanges.js";

let passed = 0;
let failed = 0;
function check(name, ok) {
  if (ok) { passed += 1; console.log("ok   " + name); }
  else { failed += 1; console.log("FAIL " + name); }
}

/* A stub of the real endpoint. eventsFor maps a DOI to how many
 * events it holds. GET parses the way functions/api/events.js
 * does: URLSearchParams decodes first, then the value splits on
 * commas, then the list is cut at 20. POST reads the body list
 * and cuts at 20. Either way the answer is cut at 50 events,
 * newest first. */
function endpointStub(eventsFor, calls) {
  return async (url, opts = {}) => {
    let dois;
    if (opts.method === "POST") {
      dois = JSON.parse(opts.body).dois;
    } else {
      const q = new URLSearchParams(String(url).split("?")[1] || "").get("dois") || "";
      dois = q.split(",").map((s) => s.trim()).filter(Boolean);
    }
    calls.push({ url: String(url), method: opts.method || "GET", dois: [...dois], opts });
    const kept = dois.slice(0, 20);
    const events = [];
    for (const doi of kept) {
      const n = eventsFor(doi);
      for (let i = 0; i < n; i += 1) {
        events.push({ id: doi + "#" + i, doi, changedAt: 1000 + events.length });
      }
    }
    events.sort((a, b) => b.changedAt - a.changedAt);
    return { ok: true, status: 200, json: async () => ({ events: events.slice(0, 50) }) };
  };
}

const dois45 = Array.from({ length: 45 }, (_, i) => "10.1234/p" + i);
dois45[30] = "10.1234/a,b";

/* 1. Every held DOI past 20 is delivered, comma DOI intact. */
{
  const calls = [];
  const events = await fetchAwayEvents(dois45, 500, endpointStub(() => 1, calls));
  check("45 held DOIs deliver 45 events, none dropped past 20",
    Array.isArray(events) && events.length === 45);
  check("the comma DOI arrives whole and its event is delivered",
    !!events && events.some((e) => e.doi === "10.1234/a,b"));
  check("requests are POST batches of at most 20 DOIs",
    calls.length === 3 && calls.every((c) => c.method === "POST" && c.dois.length <= 20));
  check("every batch carries the since stamp in the body",
    calls.every((c) => { try { return JSON.parse(c.opts.body).since === 500; } catch { return false; } }));
  check("merged events stay newest first across batches",
    !!events && events.every((e, i) => i === 0 || events[i - 1].changedAt >= e.changedAt));
}

/* 2. A failed batch is no delivery at all, so the stamp holds. */
{
  const calls = [];
  const good = endpointStub(() => 1, calls);
  let n = 0;
  const flaky = async (url, opts) => {
    n += 1;
    if (n === 2) return { ok: false, status: 429, json: async () => ({}) };
    return good(url, opts);
  };
  const events = await fetchAwayEvents(dois45, 500, flaky);
  check("a failed batch returns null, never a partial delivery", events === null);
}
{
  let n = 0;
  const throwing = async () => { n += 1; throw new Error("offline"); };
  const events = await fetchAwayEvents(dois45.slice(0, 25), 500, throwing);
  check("a throwing fetch returns null", events === null && n >= 1);
}
{
  const junk = async () => ({ ok: true, status: 200, json: async () => ({ nope: true }) });
  const events = await fetchAwayEvents(["10.1234/p0"], 500, junk);
  check("a junk body returns null, not empty news", events === null);
}

/* 3. The 50 event cap: split until completeness is provable. */
{
  const calls = [];
  const dois20 = dois45.slice(0, 20);
  const events = await fetchAwayEvents(dois20, 500, endpointStub(() => 3, calls));
  check("60 events over 20 DOIs all land despite the 50 cap",
    Array.isArray(events) && events.length === 60);
  check("no event is delivered twice after splitting",
    !!events && new Set(events.map((e) => e.id)).size === events.length);
}
{
  const calls = [];
  const events = await fetchAwayEvents(["10.1234/hot"], 500, endpointStub(() => 60, calls));
  check("one DOI alone on the cap returns null, stamp can hold", events === null);
}
{
  const calls = [];
  const events = await fetchAwayEvents(["10.1234/warm"], 500, endpointStub(() => 49, calls));
  check("49 events under the cap deliver whole in one call",
    Array.isArray(events) && events.length === 49 && calls.length === 1);
}

/* 4. Small and empty lists keep their old shape. */
{
  const calls = [];
  const events = await fetchAwayEvents([], 500, endpointStub(() => 1, calls));
  check("no held DOIs is empty news with no request",
    Array.isArray(events) && events.length === 0 && calls.length === 0);
}
{
  const calls = [];
  const events = await fetchAwayEvents(["10.1234/p0", "10.1234/p1"], 7, endpointStub(() => 1, calls));
  check("a short list is one POST batch",
    Array.isArray(events) && events.length === 2 && calls.length === 1 &&
    calls[0].method === "POST" && calls[0].url === "/api/events");
}

/* 5. DeskHome holds the stamp on the null signal: the null
 * return sits before any save that advances lastVisitMs past
 * the fetch, and the advancing save only runs after lines are
 * built from delivered events. Source pin, JSX has no harness. */
{
  const src = readFileSync(new URL("../src/desk/DeskHome.jsx", import.meta.url), "utf8");
  const fetchAt = src.indexOf("fetchAwayEvents(plan.dois");
  const nullGuardAt = src.indexOf("fetched !== null", fetchAt);
  const advanceAt = src.indexOf("saveAwayStore(applyAwayCheck(store, plan, lines, now))", fetchAt);
  check("DeskHome records the check only after a whole fetch lands",
    fetchAt >= 0 && nullGuardAt > fetchAt && advanceAt > nullGuardAt);
}

console.log("\nmorning-desk-dec16: " + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);

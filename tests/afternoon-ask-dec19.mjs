/**
 * Afternoon wave Dec 19 2026, Lane B pins: Ask client defects from
 * the morning Lane D hunt (H2 M2 M3 M4 M5 L6 L7 L8 decline half).
 * Source shape pins for the JSX surface, real logic for the pure
 * helpers extracted from the file and evaluated here.
 *
 * Run with: node tests/afternoon-ask-dec19.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}
function has(hay, needle, msg) {
  assert.ok(hay.includes(needle), msg || `missing: ${needle}`);
}
function lacks(hay, needle, msg) {
  assert.ok(!hay.includes(needle), msg || `still present: ${needle}`);
}
function sliceFrom(startNeedle, endNeedle) {
  const i = app.indexOf(startNeedle);
  assert.ok(i >= 0, `slice start not found: ${startNeedle}`);
  const j = endNeedle ? app.indexOf(endNeedle, i + startNeedle.length) : app.length;
  assert.ok(j > i, `slice end not found: ${endNeedle}`);
  return app.slice(i, j);
}
// Pull one pure helper out of the JSX file and run it for real.
function extractFn(name) {
  const i = app.indexOf(`function ${name}(`);
  assert.ok(i >= 0, `helper ${name} not found`);
  let depth = 0;
  let j = app.indexOf(") {", i) + 2;
  for (; j < app.length; j++) {
    if (app[j] === "{") depth++;
    else if (app[j] === "}") { depth--; if (depth === 0) break; }
  }
  const src = app.slice(i, j + 1);
  return eval(`(${src.replace(`function ${name}`, "function")})`);
}
const noDash = (s) => !/[-–—]/.test(String(s));

// H2: phone photo downscale, terminal permanent faults.
test("H2 image data URL cap leaves real headroom under the 4 MiB body cap", () => {
  const m = app.match(/IMAGE_DATA_URL_MAX_CHARS\s*=\s*([\d_]+)/);
  assert.ok(m, "IMAGE_DATA_URL_MAX_CHARS constant missing");
  const cap = Number(m[1].replace(/_/g, ""));
  assert.ok(cap > 1_000_000 && cap < 4 * 1024 * 1024 - 500_000, `cap ${cap} does not safely fit the body cap`);
});
test("H2 scaledImageSize shrinks the long side and keeps small images alone", () => {
  const fn = extractFn("scaledImageSize");
  assert.deepEqual(fn(4000, 3000, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(fn(800, 600, 1600), { width: 800, height: 600 });
  assert.deepEqual(fn(3000, 4000, 1600), { width: 1200, height: 1600 });
});
test("H2 onImagePicked downscales large images and keeps small ones untouched", () => {
  const body = sliceFrom("function onImagePicked", "const [turns, setTurns]");
  has(body, "downscaleImageFile", "no downscale path in onImagePicked");
  has(body, "imagePickRef", "a slow first pick can still overwrite a second pick");
  has(body, "IMAGE_DATA_URL_MAX_CHARS", "attach path does not check the data URL cap");
  lacks(body, "8_000_000", "the old 8 MB accept cap still stands");
  has(app, "createImageBitmap", "downscale does not decode the picked file");
  has(app, "toDataURL", "downscale does not re encode through a canvas");
});
test("H2 permanent 4xx classification, with 408 and 429 staying transient", () => {
  const fn = extractFn("isPermanentSearchStatus");
  for (const s of [400, 401, 403, 404, 413, 422]) assert.equal(fn(s), true, `${s} should be permanent`);
  for (const s of [0, 200, 408, 425, 429, 500, 503]) assert.equal(fn(s), false, `${s} should not be permanent`);
});
test("H2 permanent fault panel names the fault and promises no work in progress", () => {
  const info = extractFn("searchErrorInfo");
  const big = info("permanent", { status: 413 });
  assert.ok(!/still working/i.test(big.headline + big.body), `panel still promises work: ${big.headline} ${big.body}`);
  assert.ok(/too large|smaller/i.test(big.headline + big.body), "413 panel does not name the size fault");
  assert.ok(noDash(big.headline + big.body), "dash in permanent panel copy");
  const other = info("permanent", { status: 400, message: "That request could not be read." });
  assert.ok(!/still working/i.test(other.headline + other.body), "generic permanent panel promises work");
});
test("H2 terminal fault stops the retry timers in the ask funnel", () => {
  const ask = sliceFrom("const failSearch =", "if (!onlineRef.current)");
  has(ask, "isPermanentSearchStatus", "failSearch does not classify permanent faults");
  const termAt = ask.indexOf("terminal");
  assert.ok(termAt >= 0, "no terminal branch in failSearch");
  has(ask.slice(termAt), "clearAutoRetry()", "terminal branch does not stand the timers down");
  has(ask, "setInput(question)", "question is not handed back");
  has(ask, "setAttachedImage(imageToSend)", "image is not handed back");
});
test("H2 error panel kicker and light stand down for a terminal fault", () => {
  const panel = sliceFrom("function SearchErrorPanel", "/* Moved to src/appUtils.js: useIsMobile */");
  has(panel, 'errorKind === "permanent"', "panel does not know the terminal kind");
  has(panel, "Needs a change", "terminal kicker missing");
});

// M2: stream 429 surfaces, Retry After honoured, other stream faults fall back.
test("M2 parseRetryAfterMs reads seconds and HTTP dates", () => {
  const fn = extractFn("parseRetryAfterMs");
  assert.equal(fn("30"), 30000);
  assert.equal(fn("0"), 0);
  assert.equal(fn(""), 0);
  assert.equal(fn(null), 0);
  assert.equal(fn("junk"), 0);
  const now = Date.parse("2026-12-19T12:00:00Z");
  assert.equal(fn("Sat, 19 Dec 2026 12:00:45 GMT", now), 45000);
});
test("M2 retry delay never fires inside the Retry After window", () => {
  const fn = extractFn("searchRetryDelayMs");
  assert.equal(fn(1, 0), 5000);
  assert.equal(fn(1, 30000), 30000);
  assert.equal(fn(2, 30000), 30000);
  assert.equal(fn(4, 0), 60000);
  assert.equal(fn(9, 90000), 90000);
});
test("M2 stream 429 throws a named fault instead of the silent fallback", () => {
  const stream = sliceFrom("async function runStreamedSearch", "function safeJsonParse");
  has(stream, "StreamRequestFault", "no named stream request fault");
  has(stream, "res.status === 429", "stream path does not single out 429");
  has(stream, "Retry-After", "stream path does not read the Retry After header");
  has(stream, 'throw new StreamFallback("bad-response")', "genuine stream failures lost their fallback");
});
test("M2 ask funnel surfaces the stream fault without a second POST", () => {
  const ask = sliceFrom("const streamed = await runStreamedSearch", "if (requestVersion !== investigationRequest.current) return;\n      setStreamActive(false); setStreamStage(null);\n      /* Zero-result");
  const faultAt = ask.indexOf("StreamRequestFault");
  const fallbackAt = ask.indexOf("Silent fallback");
  assert.ok(faultAt >= 0 && fallbackAt > faultAt, "stream fault is not handled before the silent fallback");
  has(ask.slice(faultAt, fallbackAt), "failSearch(", "stream fault does not land in the named failure funnel");
  has(ask.slice(faultAt, fallbackAt), "retryAfterMs", "stream fault drops the Retry After value");
});
test("M2 single fetch failure also carries Retry After into the retry clock", () => {
  const ask = sliceFrom("const res = await fetch(\"/api/search\"", "const parsed = safeJsonParse(buf);");
  has(ask, "Retry-After", "single fetch path does not read the Retry After header");
  has(ask, "retryAfterMs", "single fetch failure drops the Retry After value");
  has(ask, '"permanent"', "single fetch permanent faults are not named terminal");
});
test("M2 rate limit panel can name the wait the server asked for", () => {
  const info = extractFn("searchErrorInfo");
  const out = info("http429", { status: 429, retryAfterMs: 30000 });
  assert.ok(out.body.includes("30 seconds"), `429 body does not name the wait: ${out.body}`);
  assert.ok(noDash(out.headline + out.body), "dash in 429 copy");
});

// M3: Desk ask while busy queues, host signals acceptance.
test("M3 handleDeskAsk checks busy before switching views and queues", () => {
  const host = sliceFrom("const handleDeskAsk", "const handleDeskIntakeAction");
  const busyAt = host.indexOf("busy");
  const viewAt = host.indexOf('setView("search")');
  assert.ok(busyAt >= 0 && viewAt > busyAt, "busy is not checked before the view switch");
  has(host, "pendingDeskAskRef", "no queue slot for a busy Desk ask");
  has(host, "accepted: true", "host does not signal acceptance");
  has(host, "return false", "host refusal is not exactly false, which the Desk panel reads as acceptance");
  has(host, "queued: true", "host does not say the ask was queued");
});
test("M3 queued Desk question runs when the search finishes and says so on screen", () => {
  has(app, "queuedDeskQuestion", "no visible queued question state");
  has(app, "Your next question is waiting", "queued note copy missing");
  const effect = sliceFrom("pendingDeskAskRef.current = null", "const handleDeskOpenItem");
  has(effect, "askRef.current", "queued question never runs");
});

// M4: plain sentence under the Ask greeting, sources dialog rewired.
test("M4 Ask stage renders one plain sentence about published papers under the greeting", () => {
  const stage = sliceFrom('className="cb-homeb-greeting"', "<SignalComposer");
  has(stage, "published papers", "no plain published papers sentence under the greeting");
  const m = stage.match(/>([^<>]*published papers[^<>]*)</);
  assert.ok(m, "published papers line is not rendered text");
  assert.ok(noDash(m[1]), `dash in the plain sentence: ${m[1]}`);
});
test("M4 dead sources dialog wiring is removed, Dec 12 cleanup holds", () => {
  lacks(app, "setProvenanceOpen", "dead sources dialog setter is back");
  lacks(app, "provenanceOpen", "dead sources dialog state is back");
});

// M5: guest gated sentence shape, unread allowance named.
test("M5 guest cap sentence carries count, period, and what keeps working", () => {
  const fn = extractFn("guestQuotaReason");
  const out = fn({ used: 50, cap: 50 }, "Your allowance refills Monday, December 21 at 7:00 PM.");
  assert.ok(out.includes("50 of 50"), out);
  assert.ok(out.includes("every 5 days"), out);
  assert.ok(out.includes("Searching and reading papers keep working"), out);
  assert.ok(noDash(out), `dash in guest copy: ${out}`);
});
test("M5 zero used guest is told the allowance could not be read, not that it was spent", () => {
  const fn = extractFn("guestQuotaReason");
  const out = fn({ used: 0, cap: 50 }, "Your allowance refills Monday, December 21 at 7:00 PM.");
  assert.ok(out.includes("could not be read on this connection"), out);
  assert.ok(!/used up/i.test(out), `unread allowance still reads as spent: ${out}`);
  assert.ok(out.includes("Searching and reading papers keep working"), out);
  assert.ok(noDash(out), `dash in guest copy: ${out}`);
});
test("M5 guest branch renders the sentence beside the sign in button", () => {
  const branch = sliceFrom('t.aiQuota.gated === "signin-required"', "SearchRecordPanel");
  has(branch, "{guestReason}", "guest branch does not render the honest sentence");
  has(app, "const guestReason = guestQuotaReason(t.aiQuota, quotaRefillSentence())", "guest sentence is not built from the quota");
  has(branch, "Sign in for AI answers", "sign in button is gone");
});

// L6: image pick errors toast, never the search panel.
test("L6 image pick errors go to a toast, not the search error state", () => {
  const body = sliceFrom("function onImagePicked", "const [turns, setTurns]");
  lacks(body, "setError(", "pick error still sets the search error state");
  has(body, "toast(", "pick error does not toast");
  assert.ok((body.match(/toast\(/g) || []).length >= 3, "not every pick error path toasts");
});

// L7: empty submit speaks, hint only spent on a real ask.
test("L7 empty submit gives one plain line and returns focus", () => {
  const composer = sliceFrom("const doAsk = () => {", "const pickRecent");
  has(composer, "Type a question first", "empty submit has no plain line");
  has(composer, "inputRef.current?.focus()", "empty submit does not return focus");
  has(app, "emptyAskNote", "empty note state missing");
  const funnel = sliceFrom("const imageToSend = attachedImage;", "const effectiveAskMode");
  has(funnel, "Type a question first, then press Ask.", "follow up box empty submit is still silent");
});
test("L7 hint is marked seen only after the empty guard passes", () => {
  const composer = sliceFrom("const doAsk = () => {", "const pickRecent");
  const guardAt = composer.indexOf("Type a question first");
  const markAt = composer.indexOf("markHintSeen()");
  assert.ok(guardAt >= 0 && markAt > guardAt, "hint is still spent before the empty guard");
});

// L8 decline half plus deep link note handling in the host.
test("L8 decline copy names the agreement instead of claiming nothing was stored", () => {
  lacks(app, "Nothing has been stored", "decline copy still claims nothing was stored");
  has(app, "agreement has not been stored", "decline copy does not name the agreement");
});
test("L8 deep link question is capped in the host with the shortened note held for the ask", () => {
  const effect = sliceFrom("const deepLinkQRef = useRef(null);", "Public Beta 2 announcement sequencing");
  has(effect, "capQuestion(deepQ)", "deep link question is set whole into the composer");
  has(effect, "shortened", "deep link shortened flag is not held");
  has(effect, "Your question was shortened to the first 2000 characters", "deep link shortened note missing");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

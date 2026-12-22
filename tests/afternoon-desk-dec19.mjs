/* Lane C pins, afternoon Dec 19 2026. Desk and routes.
   Real imports for routeClassify, deepLink, and the desk fixture.
   Source shape pins for the JSX, which node cannot render here.
   Run: node tests/afternoon-desk-dec19.mjs */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyRoute } from "../src/routeClassify.js";
import * as deepLink from "../src/deepLink.js";
import { deskToday, deskEmpty } from "../src/desk/deskFixture.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const tutor = read("src/desk/TutorDesk.jsx");
const fixtureSrc = read("src/desk/deskFixture.js");
const deskDataSrc = read("src/desk/deskData.js");
const mainSrc = read("src/main.jsx");

let pass = 0;
let fail = 0;
function check(name, ok) {
  if (ok) { pass += 1; console.log("ok   " + name); }
  else { fail += 1; console.log("FAIL " + name); }
}
const DASH = /[-\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/;
function sliceBetween(src, start, end) {
  const a = src.indexOf(start);
  if (a < 0) return "";
  const b = end ? src.indexOf(end, a + start.length) : src.length;
  return src.slice(a, b < 0 ? src.length : b);
}
const askPanel = sliceBetween(tutor, "function AskPanel", "function NewWork");
const brokenExample = sliceBetween(tutor, "function BrokenExample", "function AskPanel");
const deskRender = sliceBetween(tutor, "export default function TutorDesk", null);

/* M3 Desk half: clear and received only after the host accepts.
   Contract: onAsk returning false means not accepted. Anything
   else, including undefined from hosts that return nothing, means
   accepted. */
check("M3 AskPanel calls onAsk before clearing text or showing received", (() => {
  const call = askPanel.indexOf("onAsk(value)");
  const clear = askPanel.indexOf('setText("")');
  const received = askPanel.indexOf("setReceived(value)");
  return call >= 0 && clear > call && received > call;
})());
check("M3 a false return from onAsk keeps the text and shows the busy note", (() => {
  const branch = sliceBetween(askPanel, "=== false", "setReceived(value)");
  return branch.includes("A search is already running. Your question is still here.") &&
    branch.includes("return") && !branch.includes('setText("")');
})());
check("M3 the busy note has no dash characters",
  !DASH.test("A search is already running. Your question is still here.") &&
  askPanel.includes("A search is already running. Your question is still here."));

/* M4 Desk half: the purpose line renders under the heading. */
const purpose = "Ask a question and get an answer built from published papers.";
check("M4 filled fixture purpose is one plain sentence naming published papers",
  deskToday.purpose === purpose && !DASH.test(deskToday.purpose));
check("M4 empty fixture purpose agrees with the filled purpose",
  deskEmpty.intake.purpose === purpose);
check("M4 deskData purpose agrees with the fixture purpose",
  deskDataSrc.includes('purpose: "' + purpose + '"'));
check("M4 TutorDesk reads purpose from both desk shapes",
  deskRender.includes("intake.purpose") && deskRender.includes("data.purpose"));
check("M4 purpose renders under the heading and before the ask panel", (() => {
  const head = deskRender.indexOf("<h1");
  const line = deskRender.indexOf("{purpose}");
  const panel = deskRender.indexOf("<AskPanel");
  return head >= 0 && line > head && panel > line && deskRender.includes('className="lrSub"');
})());

/* L2: IME composing Enter does not submit, same guard as the Ask
   composer in CerebrumApp.jsx. */
check("L2 Desk input guards composing Enter before submitting", (() => {
  const guard = askPanel.indexOf(
    "if (e.isComposing || (e.nativeEvent && e.nativeEvent.isComposing) || e.keyCode === 229) return;");
  const enter = askPanel.indexOf('e.key === "Enter"');
  return guard >= 0 && enter > guard;
})());

/* L3: the label promises a question, nothing about a stuck step. */
check("L3 filled fixture label is honest plain words",
  deskToday.ask.inputLabel === "Ask a question" && !DASH.test(deskToday.ask.inputLabel));
check("L3 empty fixture label agrees",
  deskEmpty.intake.inputLabel === "Ask a question");
check("L3 deskData label agrees",
  deskDataSrc.includes('inputLabel: "Ask a question"'));
check("L3 no stuck step promise remains in the desk files",
  !/stuck/i.test(fixtureSrc) && !/stuck/i.test(deskDataSrc) && !/stuck/i.test(tutor));

/* L4: capitalized app slugs classify to the real routes. */
for (const [path, view] of [
  ["/Desk", "desk"], ["/DESK", "desk"], ["/Ask", "search"],
  ["/ASK", "search"], ["/Derive", "derive"], ["/Index", "desk"],
  ["/Desk/", "desk"], ["/Index.html", "desk"],
]) {
  const r = classifyRoute(path);
  check("L4 " + path + " classifies as the " + view + " app view",
    r.kind === "app" && r.view === view);
}
for (const path of ["/%zz", "/./desk", "/desk/..", "/%2e%2e/desk", "/About", "/ABOUT", "/Ask.html", "/Desk.html", "/nope"]) {
  check("L4 guard holds, " + path + " stays notfound",
    classifyRoute(path).kind === "notfound");
}
check("L4 the 404 suggestion set includes the app slugs", (() => {
  const fn = sliceBetween(mainSrc, "function bestRouteMatch", "function readCookie");
  return mainSrc.includes("APP_VIEWS") && fn.includes("APP_VIEWS") && fn.includes("INFO_SLUGS");
})());

/* L5: the example hint and dispute controls render and work. */
check("L5 hint control renders the fixture label and toggles hint state",
  brokenExample.includes("example.hintLabel") &&
  brokenExample.includes("setHintOpen") &&
  brokenExample.includes("aria-expanded"));
check("L5 the hint text renders when the hint is open",
  brokenExample.includes("hintOpen") && brokenExample.includes("{example.hint}"));
check("L5 dispute control renders the fixture label and writes the stored key",
  brokenExample.includes("example.disputeLabel") &&
  brokenExample.includes("writeExampleDisputed") &&
  brokenExample.includes("aria-pressed"));
check("L5 the disputed note renders when disputed",
  brokenExample.includes("disputed") && brokenExample.includes("{example.disputedNote}"));
check("L5 example control copy has no dash characters",
  [deskEmpty.intake.example.hintLabel, deskEmpty.intake.example.hint,
   deskEmpty.intake.example.disputeLabel, deskEmpty.intake.example.disputedNote]
    .every((s) => !DASH.test(s)));

/* L7 Desk half: empty submit speaks and returns focus. */
check("L7 empty submit shows one plain line",
  askPanel.includes("Type a question first.") && !DASH.test("Type a question first."));
check("L7 empty submit returns focus to the input",
  /inputRef\.current/.test(askPanel) && askPanel.includes(".focus()") &&
  askPanel.includes("ref={inputRef}"));
check("L7 the note renders as a status line",
  askPanel.includes('role="status"') && askPanel.includes("{note}"));

/* L8 deep link half: capped at parse, shortened surfaced, and the
   old string or null return kept for existing callers.
   Contract: getDeepLinkQuery(search) still returns string or null,
   now capped at 2000. getDeepLinkQueryInfo(search) returns null or
   { question, shortened } with the same capped question. */
const info = typeof deepLink.getDeepLinkQueryInfo === "function"
  ? deepLink.getDeepLinkQueryInfo : null;
check("L8 getDeepLinkQuery caps a huge question at 2000 characters", (() => {
  const q = deepLink.getDeepLinkQuery("?q=" + "x".repeat(50000));
  return typeof q === "string" && q.length === 2000;
})());
check("L8 the info shape surfaces shortened true for a huge question", (() => {
  if (!info) return false;
  const out = info("?q=" + "x".repeat(50000));
  return !!out && out.question.length === 2000 && out.shortened === true;
})());
check("L8 the info shape surfaces shortened false for a short question", (() => {
  if (!info) return false;
  const out = info("?q=soil");
  return !!out && out.question === "soil" && out.shortened === false;
})());
check("L8 a question at exactly 2000 characters is not shortened", (() => {
  if (!info) return false;
  const out = info("?q=" + "x".repeat(2000));
  return !!out && out.question.length === 2000 && out.shortened === false;
})());
check("L8 the cap never leaves half a character at the end", (() => {
  if (!info) return false;
  const out = info("?q=" + encodeURIComponent("a".repeat(1999) + "\u{1F600}" + "tail"));
  return !!out && out.question === "a".repeat(1999) && out.shortened === true;
})());
check("L8 no question and a stray magic param still return null in both shapes",
  deepLink.getDeepLinkQuery("") === null &&
  deepLink.getDeepLinkQuery("?q=%20%20") === null &&
  deepLink.getDeepLinkQuery("?magic=abc&q=soil") === null &&
  !!info && info("") === null && info("?magic=abc&q=soil") === null);
check("L8 short questions still come back whole as a plain string",
  deepLink.getDeepLinkQuery("?q=crispr+gene+editing") === "crispr gene editing");

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);

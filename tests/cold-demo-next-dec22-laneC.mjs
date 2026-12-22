import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Lane C next Dec 22 2026. Night lane C lows plus a fresh cold
   demo hunter at phone 390 and 320, local renders, mocked
   payloads. One primary thing per screen, words cut hard. */

/* At 320 by 700 the agreement checkbox sat at y 745 and Agree at
   y 957, both below the fold with no hint the sheet scrolls. A
   stranger can stall on the first screen. The points scroll in
   their own area and the checkbox and buttons stay in view. */
await test("agreement keeps checkbox and Agree in view at 320", () => {
  const src = read("src/CerebrumApp.jsx");
  const gate = src.slice(src.indexOf("function ConsentGate"), src.indexOf("function VersionBanner"));
  assert.ok(/flexDirection: "column"/.test(gate) && /overflow: "hidden"/.test(gate), "consent panel still scrolls as one block");
  assert.ok(/<ul style=\{\{[^}]*overflowY: "auto"/.test(gate), "consent points do not scroll in their own area");
  assert.ok(/cb-consent-foot/.test(gate), "consent footer is not pinned below the points");
});

/* Diagram Studio from an answer: canvas svg top sat at y 1951 at
   390 and y 2235 at 320, so the first phone screen held no
   picture. Step label and detail were single line inputs whose
   text clipped, scrollWidth 301 and 651 against clientWidth 209
   and 238 at 390. The picture leads on a phone, the fields wrap,
   and the quota, origin note, and steps explainer stop spending
   the first screen. */
await test("diagram phone screen leads with the picture and wrapping steps", () => {
  const src = read("src/flowcharts.jsx");
  assert.ok(/order: isMobile \? 1 : 1/.test(src) || /order: 1, flex: "1 1 auto"/.test(src), "canvas still orders behind the step list on a phone");
  assert.ok(!/order: isMobile \? 1 : 2, width: isMobile/.test(src), "step list still orders first on a phone");
  const label = src.slice(src.indexOf("Step ${i + 1} label") - 400, src.indexOf("Step ${i + 1} label"));
  assert.ok(/<textarea/.test(label), "step label still a clipping single line input");
  const detail = src.slice(src.indexOf("Step ${i + 1} detail") - 400, src.indexOf("Step ${i + 1} detail"));
  assert.ok(/<textarea/.test(detail), "step detail still a clipping single line input");
  assert.ok(/!studioEmpty && !isMobile && \(\s*<div style=\{\{ fontSize: FONT_SIZES\.caption, color: P\.faint/.test(src), "quota line still spends the first phone screen");
});

/* The floating Sources button sat on answer words at the top of
   the answer and again on the follow up, where the toolbar
   already offers Sources in words. It only earns its place deep
   in a long answer, scrolling back up. */
await test("sources button stays off the answer head", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(!/const showFab = top < 140/.test(src), "sources button still shows near the top");
  assert.ok(/const showFab = top > 600 && top <= lastScrollY\.current/.test(src), "sources button does not wait for a deep scroll back up");
  assert.ok(/const \[fabVisible, setFabVisible\] = useState\(false\)/.test(src), "sources button starts visible over the answer head");
});

/* Claim checker fields carried no visible labels, only hairlines
   and a bare DOI wrapping mid number, and opening claim mode
   fired a check on the untouched example, which then read
   Cannot check at a stranger who typed nothing. Labels stand
   over each field. The example waits until the reader touches
   the form or loads an example on purpose. */
await test("claim fields are labelled and the untouched example does not check itself", () => {
  const src = read("src/derive/DerivationSurface.jsx");
  for (const label of ["Claim", "Paper DOI", "Why you believe it"]) {
    assert.ok(src.includes(`className="dv-fieldlabel">${label}<`), `no visible label ${label}`);
  }
  assert.ok(/claimTouched/.test(src), "no touched gate on the claim check");
  assert.ok(/if \(mode !== "claim" \|\| suspended \|\| \(claimReadsAsExample && !claimTouched\)\)/.test(src), "untouched example still fires a check");
  assert.ok(/setClaimTouched\(true\)/.test(src), "typing or loading an example does not arm the check");
});

/* Desk placeholder clipped at 320, losing the s and the question
   mark. Every copy of it fits the narrow box. */
await test("desk placeholder fits at 320", () => {
  for (const f of ["src/desk/deskData.js", "src/desk/deskFixture.js"]) {
    const src = read(f);
    const hits = [...src.matchAll(/inputPlaceholder: "([^"]+)"/g)].map((m) => m[1]);
    assert.ok(hits.length > 0, `${f} lost its placeholder`);
    for (const h of hits) assert.ok(h.length <= 31, `${f} placeholder clips at 320: ${h}`);
  }
});

/* The answer head repeated the question in the shell bar and
   again as the headline, the byline count repeated under it
   when further reading existed, and a floating citation mark
   sat alone at the right above the first paragraph, duplicating
   the inline mark below. One question, one count, no float. */
await test("answer head says the question and the count once", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(!/recent\.title\) headerTitle = recent\.title/.test(src), "shell bar still repeats the question over the headline");
  const kf = src.slice(src.indexOf("function KeyFigures"), src.indexOf("/* ── VerdictReadout: DEPRECATED"));
  assert.ok(/if \(noMeasuredStance\) return singleSourceLine/.test(kf), "head still repeats the byline count with no measured stance");
  assert.ok(/cb-claim-refs-nostamp/.test(src), "unstamped refs still float above phone paragraphs");
  assert.ok(/\.cb-claim-refs-nostamp \{ display: none; \}/.test(src), "unstamped refs not hidden in the phone band");
});

console.log(`\ncold-demo-next-dec22-laneC: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

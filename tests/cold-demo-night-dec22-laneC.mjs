import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
let passed = 0; const failures = [];
async function test(name, fn) { try { await fn(); passed++; console.log(`  ok ${name}`); } catch (e) { failures.push(name); console.log(`  FAIL ${name} ${e.message}`); } }

/* Cold demo night Dec 22, lane C. Local renders at 390 and 320
   with mocked payloads, stranger path door to back. */

/* A brand new stranger accepted the agreement, asked one
   question, then tapped Step checker and got a Public Beta 2
   changelog wall about Beta 1, which they never saw. The wall is
   for people who were here before. A first acceptance marks it
   seen, so the stranger first ten minutes stay on the product. */
await test("beta announcement never walls a brand new stranger", () => {
  const src = read("src/CerebrumApp.jsx");
  const gate = src.slice(src.indexOf("<ConsentGate"), src.indexOf("<ConsentGate") + 700);
  assert.ok(/hasAcceptedBefore/.test(gate), "gate mount lost the prior acceptance read");
  assert.ok(/cb_seen_beta2_v2/.test(gate), "first acceptance does not mark the beta wall seen");
  assert.ok(/setLegalOk\(true\)/.test(gate), "acceptance no longer enters the app");
});

/* Diagram Studio from an answer opened scrolled past its title,
   its arrange row, and the picture itself, landing on the step
   editor. The phone selection effect ran on mount with the first
   step already selected and scrolled its row into view. Selecting
   a step still brings its row up. Opening does not. */
await test("diagram studio opens at its top on a phone", () => {
  const src = read("src/flowcharts.jsx");
  const fx = src.slice(src.indexOf("selecting a\n     node brings"), src.indexOf("const built = dsBuild"));
  assert.ok(/useRef/.test(fx) || /firstSelection|mountSelection|selectionSeen/.test(fx), "mount selection still scrolls the studio open mid page");
  assert.ok(/scrollIntoView/.test(fx), "selecting a step no longer brings its row into view");
});

/* The answer head printed 3 no clear signal over a written
   answer citing 3 papers, while the fact check fold below said
   the check did not run. No stance was measured, so the head
   must not wear a stance verdict. It prints the cited count.
   The share line reads the same counts and follows the same
   rule. */
await test("answer head wears no stance verdict when none was measured", () => {
  const src = read("src/CerebrumApp.jsx");
  const line = src.slice(src.indexOf("function keyFiguresLine"), src.indexOf("function shareTopSources"));
  assert.ok(/support \+ sc\.qualify \+ sc\.contest === 0/.test(line), "share line still prints no clear signal with no measured stance");
  const kf = src.slice(src.indexOf("function KeyFigures"), src.indexOf("/* ── VerdictReadout: DEPRECATED"));
  assert.ok(/sc\.support \+ sc\.qualify \+ sc\.contest === 0/.test(kf), "answer head still prints no clear signal with no measured stance");
  assert.ok(/if \(noMeasuredStance\) return singleSourceLine/.test(kf), "answer head repeats the byline cited count");
});

/* A plain question underlined nearly every word of the first
   answer sentence, because the answer body highlighted every
   query word at every occurrence. The marks belong on source
   titles in the bibliography, where they help scanning. The
   answer itself reads clean. */
await test("answer body carries no query word underlines", () => {
  const src = read("src/CerebrumApp.jsx");
  assert.ok(!src.includes("evidenceMap, extractQueryTerms(t.q"), "answer body still highlights query words");
  assert.ok(src.includes("extractQueryTerms(query)"), "bibliography title marks are gone");
});

console.log(`${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

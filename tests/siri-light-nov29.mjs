/**
 * The Siri light working state (2026-11-29).
 *
 * The owner photographed the live search in progress and ordered the
 * vertical progress line with its step ticks gone, replaced by a
 * fluid flowing light like the new Siri animation. This suite pins
 * what shipped in its place: the line and its furniture are gone from
 * the ask screen working state, the light is built from layered
 * conic beams turning inside two masked edge rings plus a breathing
 * wash, all of it in the Door Register gold and warm neutral light,
 * the stage words remain as plain status text with their honest
 * detail, the light settles and fades as the answer lands, the
 * rework panel carries the same light as a travelling strip, and
 * reduced motion holds the light still as a soft static edge.
 *
 * Source pins against the shipped tree, in the style of the other
 * dated suites. The rendered behaviour is proven by the capture set
 * in the lane report, not by these pins.
 *
 * Run with: node tests/siri-light-nov29.mjs
 */

import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSrc = readFileSync(join(root, "src/CerebrumApp.jsx"), "utf8");

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const diveCssStart = appSrc.indexOf(".cb-dive {");
const diveCssEnd = appSrc.indexOf(".cb-dive-kicker {");
const diveCss = appSrc.slice(diveCssStart, diveCssEnd);

await test("the line and its furniture are gone", () => {
  for (const gone of ["DIVE_DEPTHS", "cb-dive-rail", "cb-dive-traveler", "cb-dive-depth", "cb-dive-node", "cb-dive-well"]) {
    assert.ok(!appSrc.includes(gone), `${gone} survived the light order`);
  }
});

await test("the light is two masked rings, turning beams, and a breathing wash", () => {
  assert.match(appSrc, /cb-dive-light/, "light layer missing");
  assert.match(appSrc, /cb-dive-ring cb-dive-ring-halo/, "halo ring missing");
  assert.match(appSrc, /cb-dive-ring cb-dive-ring-core/, "core ring missing");
  assert.equal((appSrc.match(/cb-dive-beam/g) || []).length >= 2, true, "each ring needs its own beam");
  assert.match(diveCss, /mask-composite: exclude/, "rings are not masked to their edge band");
  assert.match(diveCss, /@keyframes cbSiriFlow/, "circulation keyframes missing");
  assert.match(diveCss, /@keyframes cbSiriBreathe/, "breathing keyframes missing");
  assert.match(diveCss, /cb-dive-wash/, "wash layer missing");
});

await test("the light burns in register colours only", () => {
  assert.ok(diveCssStart > 0 && diveCssEnd > diveCssStart, "dive CSS slice not found");
  const hexes = diveCss.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  for (const h of hexes) assert.equal(h.toLowerCase(), "#c89a3a", `off register colour in the working state: ${h}`);
  assert.match(diveCss, /--cb-acc: #c89a3a/, "the register gold is not the light's fuel");
  assert.ok(!/violet|fuchsia|#a855f7|#38bdf8|#22d3ee/.test(diveCss), "the rainbow Siri palette leaked in");
});

await test("motion is transform and opacity only", () => {
  const flow = diveCss.match(/@keyframes cbSiriFlow \{[^}]*\}/s)[0];
  assert.match(flow, /transform: rotate/, "the circulation is not a rotation");
  const panel = diveCss.match(/@keyframes cbPanelFlow \{[^}]*\}/s)[0];
  assert.match(panel, /transform: translateX/, "the panel strip does not travel by transform");
  const settle = diveCss.match(/@keyframes cbDiveSettle \{[^}]*\}/s)[0];
  assert.match(settle, /opacity/, "the settle is not an opacity fade");
  for (const kf of [flow, panel, settle]) {
    assert.ok(!/width|height|top:|left:/.test(kf), "a working state keyframe animates layout");
  }
});

await test("the stages stay as plain status text with their honest detail", () => {
  assert.match(appSrc, /const stages = SEARCH_STREAM_STAGES;/, "stages no longer map the real stream stages");
  assert.match(appSrc, /cb-dive-strata/, "the plain stage list is missing");
  assert.match(appSrc, /cb-dive-check/, "the done check beside a finished stage is missing");
  assert.match(appSrc, /databases answered/, "the honest database count is gone");
});

await test("the light settles as the answer lands", () => {
  assert.match(appSrc, /function Dive\(\{ P, accent, q,/, "Dive component missing");
  assert.match(appSrc, /settling = false/, "Dive does not take the settling prop");
  assert.match(appSrc, /const \[diveSettle, setDiveSettle\] = useState\(null\)/, "the parent holds no settle snapshot");
  assert.match(appSrc, /diveSettle && !busy/, "the settle render is not gated on the search ending");
  assert.match(diveCss, /@keyframes cbDiveSettle/, "settle keyframes missing");
  assert.match(diveCss, /\.cb-dive-settle \.cb-dive-beam \{ animation-play-state: paused; \}/, "the beams do not still while settling");
});

await test("the rework panel carries the same light as a travelling strip", () => {
  assert.match(appSrc, /className="cb-panel-light"/, "the rework panel has no light strip");
  assert.match(appSrc, /className="cb-panel-light-beam"/, "the rework strip has no travelling beam");
  assert.match(diveCss, /@keyframes cbPanelFlow/, "strip keyframes missing");
});

await test("reduced motion holds the light still as a soft static edge", () => {
  assert.match(appSrc, /cb-dive-light is-still/, "the Dive does not render the still edge under reduced motion");
  assert.match(appSrc, /\.cb-dive-beam, \.cb-dive-ring-halo, \.cb-dive-wash, \.cb-panel-light-beam \{ animation: none; \}/, "the reduced motion stylesheet does not silence the light");
  assert.match(diveCss, /\.cb-dive-light\.is-still/, "the still edge has no styles");
});

console.log(`\n    ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

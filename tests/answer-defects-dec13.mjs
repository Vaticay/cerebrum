/**
 * Answer screen defects, Dec 13 2026.
 *
 * A live guest draw after the count fix found display defects:
 * fact check claims printed raw markdown, the bibliography fold
 * showed 1, 2, 4 with 3 nowhere, filter counts did not add up,
 * a guest header said Saved, wording drifted from sources
 * answered, the Beta popup covered the fresh answer, and the
 * checker repeated its start buttons.
 *
 * Run with: node tests/answer-defects-dec13.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const app = read("src/CerebrumApp.jsx");
const deriveHome = read("src/derive/DeriveHome.jsx");
const search = read("functions/api/search.js");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

await test("fact check claims render through the inline renderer", () => {
  assert.ok(app.includes("{renderInlineMdLite(c.claim, P)}"), "claim text is raw");
  assert.ok(app.includes("{renderInlineMdLite(c.note, P)}"), "note text is raw");
  assert.ok(!app.includes('overflowWrap: "anywhere" }}>{c.claim}</div>'), "raw claim div remains");
});

await test("bibliography kinds are exclusive and Other exists", () => {
  assert.ok(app.includes("other: !review && !primary && !pre"), "other kind missing");
  assert.ok(app.includes('{ key: "other", label: "Other", count: bibCounts.other }'), "Other filter missing");
});

await test("cited rows are grouped before further reading, further rows labeled", () => {
  assert.ok(!app.includes("cb-cited-pill"), "cited pill is back on every row");
  assert.ok(app.includes("Further reading, not cited by the answer"), "rail further label missing");
  assert.ok(app.includes("filteredRows.filter((i) => !(sources[i] && sources[i].uncited))"), "grouping missing");
});

await test("guest header does not say Saved", () => {
  assert.ok(app.includes("{user && saveState && ("), "save state not gated on user");
});

await test("count wording says sources answered, not searched or indexes", () => {
  assert.ok(app.includes('source{dbOutcomes.length === 1 ? "" : "s"} answered</span>'), "answered wording missing");
  assert.ok(!app.includes("sources searched</span>"), "searched wording remains");
  assert.ok(!app.includes("of ${attempted} indexes"), "indexes wording remains");
  assert.ok(!search.includes('" databases didn\'t respond'), "server databases wording remains");
  assert.ok(!search.includes('" databases " + label'), "server coverage databases wording remains");
});

await test("beta announcement waits until the reader leaves the answer", () => {
  assert.ok(app.includes('if (view === "search") return;'), "beta hold missing");
});

await test("checker start buttons appear once on the starter", () => {
  assert.ok(deriveHome.includes("{!doc.starter && (<>"), "foot start buttons not gated");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

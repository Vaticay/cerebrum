/**
 * Evening wave Dec 17 2026, Lane D: afternoon Lane F items F2, F8, F11.
 *
 * F2. Inbox drafts and failed sends survive sign out and account
 *     deletion, so the next account on a shared browser can read and
 *     resend them. Both exits clear cb_inbox_drafts_v1 and
 *     cb_inbox_outbox_v1, matching the library rule. There is no
 *     other sign out path: one logout call and two setUser(null)
 *     sites, both inside the two functions pinned here.
 * F8. The Plan page Or start with Lite button passed the click event
 *     to onOpenPro, which defaults any non string plan to annual, so
 *     a Lite tap opened Pro annual. It passes lite monthly, exactly
 *     as the compare table Get Lite cell does.
 * F11. The compare table read the raw tier while the header and
 *     gauges read isPro and isLite with their backstop flags, so a
 *     lagging status payload called Free the current plan for a Pro
 *     or Lite reader. One effective tier from isPro and isLite now
 *     drives tierAction, the desktop highlight, and the mobile cards.
 *
 * JSX behaviour is pinned by source shape plus extracted logic run
 * for real: the key lists from both exits against a fake storage,
 * the plan argument both Lite buttons pass, and the isPro, isLite,
 * effectiveTier lines across the lagging payload shapes.
 *
 * Run with: node tests/evening-app-dec17.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSrc = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");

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

function sliceBetween(src, startNeedle, endNeedle) {
  const start = src.indexOf(startNeedle);
  assert.notEqual(start, -1, `missing start: ${startNeedle}`);
  const end = src.indexOf(endNeedle, start);
  assert.notEqual(end, -1, `missing end after ${startNeedle}: ${endNeedle}`);
  return src.slice(start, end);
}

const signOutBody = sliceBetween(appSrc, "async function signOut() {", "// Deletion is real");
const deletedBody = sliceBetween(appSrc, "function onAccountDeleted() {", "// The composer draft survives");
const planBody = sliceBetween(appSrc, 'const tier = proStatus?.tier || "free";', "function TrendingView");

// ── F2: inbox stores leave with the account ─────────────────────────

function clearedKeys(body) {
  const m = body.match(/for \(const key of (\[[^\]]*\])\) localStorage\.removeItem\(key\);/);
  assert.ok(m, "key removal loop missing");
  return new Function(`return ${m[1]};`)();
}

for (const [label, body] of [["signOut", signOutBody], ["onAccountDeleted", deletedBody]]) {
  await test(`F2: ${label} clears both inbox keys beside the library keys`, () => {
    const keys = clearedKeys(body);
    for (const key of ["cb_saved", "cb_history", "cb_flowcharts", "cb_collections", "cb_inbox_drafts_v1", "cb_inbox_outbox_v1"]) {
      assert.ok(keys.includes(key), `${label} leaves ${key} behind`);
    }
  });

  await test(`F2 extracted: ${label} key list empties a seeded shared browser`, () => {
    const store = new Map([
      ["cb_saved", "[]"], ["cb_history", "[]"], ["cb_flowcharts", "[]"], ["cb_collections", "[]"],
      ["cb_inbox_drafts_v1", JSON.stringify({ group1: "first account draft" })],
      ["cb_inbox_outbox_v1", JSON.stringify({ group1: [{ text: "failed send", attachment: "data" }] })],
      ["cb_theme", "dark"],
    ]);
    const localStorage = { removeItem: (k) => store.delete(k) };
    for (const key of clearedKeys(body)) localStorage.removeItem(key);
    assert.equal(store.has("cb_inbox_drafts_v1"), false, "drafts survive for the next account");
    assert.equal(store.has("cb_inbox_outbox_v1"), false, "failed sends survive for the next account");
    assert.equal(store.get("cb_theme"), "dark", "unrelated browser state was cleared");
  });
}

await test("F2: no other sign out path bypasses the two pinned exits", () => {
  assert.equal(appSrc.split('apiAuth("logout"').length - 1, 1, "a second logout call exists outside signOut");
  assert.equal(appSrc.split("setUser(null)").length - 1, 2, "a third setUser(null) site exists");
  assert.ok(signOutBody.includes("setUser(null)"), "signOut is not one of the setUser(null) sites");
  assert.ok(deletedBody.includes("setUser(null)"), "onAccountDeleted is not one of the setUser(null) sites");
});

// ── F8: the Lite upsell button opens Lite, not Pro annual ───────────

await test("F8: Or start with Lite passes lite monthly exactly as the table cell does", () => {
  const at = appSrc.indexOf("Or start with Lite:");
  assert.notEqual(at, -1, "Lite upsell button missing");
  const button = appSrc.slice(appSrc.lastIndexOf("<UIButton", at), at);
  assert.ok(
    button.includes('onClick={() => onOpenPro("lite-monthly")}'),
    "Lite upsell does not pass the lite monthly plan",
  );
  assert.ok(!button.includes("onClick={onOpenPro}"), "Lite upsell still hands the click event to onOpenPro");
  const tableCell = appSrc.match(/onClick=\{\(\) => onOpenPro\(id === "lite" \? "([^"]+)"/);
  assert.ok(tableCell, "table Get Lite cell missing");
  assert.equal(tableCell[1], "lite-monthly", "table cell plan changed, upsell must match it");
});

await test("F8 extracted: the passed plan survives the openPro default, the click event did not", () => {
  const m = appSrc.match(/const openPro = \(plan, reason\) => \{\s*setProModalPlan\(([^;]+)\);/);
  assert.ok(m, "openPro default missing");
  const pick = new Function("plan", `return ${m[1]};`);
  assert.equal(pick("lite-monthly"), "lite-monthly");
  assert.equal(pick({ type: "click" }), "annual", "the old wiring really did land on Pro annual");
});

// ── F11: one effective tier for current plan and highlight ──────────

await test("F11: effective tier derives from isPro and isLite beside them", () => {
  assert.ok(
    planBody.includes('const effectiveTier = isPro ? "pro" : isLite ? "lite" : "free";'),
    "effectiveTier is not derived from isPro and isLite",
  );
  const at = planBody.indexOf("const effectiveTier");
  assert.ok(at > planBody.indexOf("const isLite"), "effectiveTier is derived before isLite exists");
  assert.ok(at < planBody.indexOf("const tierAction"), "effectiveTier is derived after tierAction reads it");
});

await test("F11: tierAction and both table renders read effectiveTier, never raw tier", () => {
  const tierAction = sliceBetween(planBody, "const tierAction = (id) => {", "/* 2026-10-16 layout fix");
  assert.ok(tierAction.includes("if (id === effectiveTier)"), "tierAction does not mark the effective tier current");
  assert.ok(!planBody.includes("id === tier"), "a raw tier comparison survives in the Plan view");
  assert.ok(!planBody.includes("t.id === tier"), "a raw tier highlight survives in the Plan view");
  const desktop = sliceBetween(planBody, "cb-usage-table-desktop", "cb-usage-cards");
  assert.ok(
    (desktop.match(/t\.id === effectiveTier/g) || []).length >= 3,
    "desktop header, rows, and price cells do not all highlight the effective tier",
  );
  assert.ok(
    planBody.includes("const current = t.id === effectiveTier;"),
    "mobile cards do not mark the effective tier current",
  );
});

await test("F11 extracted: lagging payloads mark Pro and Lite current, plain shapes unchanged", () => {
  const lines = ["const isPro =", "const isLite =", "const effectiveTier ="].map((needle) => {
    const at = planBody.indexOf(needle);
    assert.notEqual(at, -1, `missing line: ${needle}`);
    return planBody.slice(at, planBody.indexOf("\n", at));
  });
  const run = (tier, user, proStatus) =>
    new Function("tier", "user", "proStatus", `${lines.join("\n")}\nreturn effectiveTier;`)(tier, user, proStatus);
  assert.equal(run("free", { isPro: true }, {}), "pro", "user Pro flag lag still calls Free current");
  assert.equal(run("free", {}, { isLite: true }), "lite", "isLite flag lag still calls Free current");
  assert.equal(run("lite", { isPro: true }, { isLite: true }), "pro", "Pro backstop must win over Lite");
  assert.equal(run("pro", {}, {}), "pro");
  assert.equal(run("lite", {}, {}), "lite");
  assert.equal(run("free", {}, {}), "free");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

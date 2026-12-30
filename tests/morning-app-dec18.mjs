/**
 * Morning wave Dec 18 2026, Lane C: evening Lane E item M4 remainder.
 *
 * M4. Sign out left account tied residue on a shared browser. The
 * inbox drafts and outbox part landed Dec 17 evening and is pinned
 * again here as verification. What remained: the Web Push
 * subscription stayed bound server side to the signed out account
 * so message and call pushes kept arriving on that device, and the
 * composer draft key cb_composer_draft_v1 plus the live input state
 * handed the unsent question to the next person. Account deletion
 * had the same composer residue.
 *
 * The push unsubscribe endpoint requires a session user
 * (functions/api/push/unsubscribe.js returns 401 without one), so
 * signOut unbinds push before the logout call, server side by
 * endpoint and locally through the service worker registration.
 * A failure there never blocks sign out and never passes silently:
 * signOut toasts that background notifications could not be turned
 * off on this device. There is no shared client helper to reuse;
 * the only other caller is the Settings toggle in src/settings.jsx,
 * which inlines the same endpoint call. The toggle state itself
 * (pushState) lives in settings.jsx and is rechecked from
 * getSubscription on mount, so nothing in CerebrumApp.jsx can lie
 * for the next account; that is pinned below as documentation.
 *
 * JSX behaviour is pinned by source shape plus extracted logic run
 * for real: unsubscribePushForSignOut is lifted out of
 * CerebrumApp.jsx and run against fake service worker and fetch
 * shapes, and the ordering inside signOut is asserted on the body.
 *
 * Run with: node tests/morning-app-dec18.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const appSrc = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");
const settingsSrc = await readFile(join(root, "src/settings.jsx"), "utf8");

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

function clearedKeys(body) {
  const m = body.match(/for \(const key of (\[[^\]]*\])\) \{\s*try \{ localStorage\.removeItem\(key\);/);
  assert.ok(m, "key removal loop missing");
  return new Function(`return ${m[1]};`)();
}

function loadPushHelper() {
  const src = sliceBetween(appSrc, "async function unsubscribePushForSignOut", "/* Export honesty");
  return new Function(`${src}\nreturn unsubscribePushForSignOut;`)();
}

// Verification: the inbox part of M4 already landed Dec 17 evening.

for (const [label, body] of [["signOut", signOutBody], ["onAccountDeleted", deletedBody]]) {
  await test(`M4 verify: ${label} already clears inbox drafts and outbox`, () => {
    const keys = clearedKeys(body);
    assert.ok(keys.includes("cb_inbox_drafts_v1"), `${label} leaves inbox drafts behind`);
    assert.ok(keys.includes("cb_inbox_outbox_v1"), `${label} leaves the inbox outbox behind`);
  });
}

// Push: unbind before logout, because unsubscribe needs the session.

await test("M4: signOut unbinds push before the logout call", () => {
  const pushAt = signOutBody.indexOf("unsubscribePushForSignOut(navigator, fetch)");
  const logoutAt = signOutBody.indexOf('apiAuth("logout"');
  assert.notEqual(pushAt, -1, "signOut never unbinds push");
  assert.notEqual(logoutAt, -1, "logout call missing");
  assert.ok(pushAt < logoutAt, "push unbind runs after logout, when the session is already gone");
});

await test("M4: helper posts this endpoint to the unsubscribe route and unsubscribes locally", () => {
  const src = sliceBetween(appSrc, "async function unsubscribePushForSignOut", "/* Export honesty");
  assert.ok(src.includes('"/api/push/unsubscribe"'), "server unsubscribe endpoint not called");
  assert.ok(src.includes("JSON.stringify({ endpoint })"), "unsubscribe is not scoped to this browser endpoint");
  assert.ok(src.includes("getRegistration()"), "local registration is not read without hanging on ready");
  assert.ok(src.includes("pushManager.getSubscription()"), "local subscription is not read");
  assert.ok(src.includes("sub.unsubscribe()"), "local subscription is not unsubscribed");
});

await test("M4 extracted: bound subscription unbinds server side then locally", async () => {
  const calls = [];
  const nav = { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({
    endpoint: "https://push.example/abc",
    unsubscribe: async () => { calls.push("local"); return true; },
  }) } }) } };
  const fetchFn = async (url, opts) => { calls.push(["server", url, JSON.parse(opts.body)]); return { ok: true }; };
  const ok = await loadPushHelper()(nav, fetchFn);
  assert.equal(ok, true);
  assert.deepEqual(calls, [["server", "/api/push/unsubscribe", { endpoint: "https://push.example/abc" }], "local"]);
});

await test("M4 extracted: server failure still unsubscribes locally and reports failure", async () => {
  let local = false;
  const nav = { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({
    endpoint: "https://push.example/abc",
    unsubscribe: async () => { local = true; return true; },
  }) } }) } };
  assert.equal(await loadPushHelper()(nav, async () => ({ ok: false })), false, "a 500 was reported as success");
  assert.equal(local, true, "local unsubscribe was skipped after the server failure");
  assert.equal(await loadPushHelper()(nav, async () => { throw new Error("offline"); }), false, "a thrown fetch was reported as success");
});

await test("M4 extracted: local failure reports failure even when the server row went", async () => {
  const nav = { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({
    endpoint: "https://push.example/abc",
    unsubscribe: async () => false,
  }) } }) } };
  assert.equal(await loadPushHelper()(nav, async () => ({ ok: true })), false);
});

await test("M4 extracted: nothing bound on this browser is a clean pass with no server call", async () => {
  let fetched = false;
  const fetchFn = async () => { fetched = true; return { ok: true }; };
  const helper = loadPushHelper();
  assert.equal(await helper({}, fetchFn), true, "no service worker support should pass");
  assert.equal(await helper({ serviceWorker: { getRegistration: async () => undefined } }, fetchFn), true, "no registration should pass");
  assert.equal(await helper({ serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => null } }) } }, fetchFn), true, "no subscription should pass");
  assert.equal(fetched, false, "server was called with nothing to unbind, which would clear other devices");
});

await test("M4: push failure never blocks sign out and never passes silently", () => {
  assert.ok(signOutBody.includes("const pushUnbound = await unsubscribePushForSignOut(navigator, fetch);"),
    "push result is not captured for honest reporting");
  const logoutLine = signOutBody.split("\n").find((l) => l.includes('apiAuth("logout"'));
  assert.ok(logoutLine && !logoutLine.includes("pushUnbound"), "logout is gated on the push result");
  assert.ok(signOutBody.includes("if (!pushUnbound) toast("), "push failure is silent");
  const toastAt = signOutBody.indexOf("if (!pushUnbound) toast(");
  const copy = signOutBody.slice(toastAt, signOutBody.indexOf("\n", toastAt));
  assert.ok(copy.includes('{ tone: "error" }'), "push failure toast is not an error tone");
  assert.ok(!/[-–—]/.test(copy.replace("pushUnbound", "")), "push failure copy carries a dash character");
});

// Composer: draft key and live input leave with the account.

await test("M4: signOut clears composer draft and input before the logout call", () => {
  const logoutAt = signOutBody.indexOf('apiAuth("logout"');
  const inputAt = signOutBody.indexOf('setInput("");');
  const keyAt = signOutBody.indexOf('localStorage.removeItem("cb_composer_draft_v1")');
  assert.notEqual(inputAt, -1, "signOut leaves the live composer input for the next person");
  assert.notEqual(keyAt, -1, "signOut leaves the composer draft key behind");
  assert.ok(inputAt < logoutAt, "input clear is not ordered before logout");
  assert.ok(keyAt < logoutAt, "draft key clear is not ordered before logout");
  assert.ok(clearedKeys(signOutBody).includes("cb_composer_draft_v1"), "draft key missing from the signOut key list");
});

await test("M4: onAccountDeleted clears composer draft and input", () => {
  assert.ok(deletedBody.includes('setInput("");'), "account deletion leaves the live composer input behind");
  assert.ok(clearedKeys(deletedBody).includes("cb_composer_draft_v1"), "account deletion leaves the composer draft key behind");
});

// Documentation pin: the Settings push toggle state is not here.

await test("M4: push toggle state lives in settings.jsx and rechecks the real subscription", () => {
  assert.ok(!appSrc.includes("const [pushState"), "push toggle state moved into CerebrumApp.jsx");
  assert.ok(settingsSrc.includes('const [pushState, setPushState] = useState("unknown")'), "settings push state missing");
  assert.ok(settingsSrc.includes("setPushState(sub ? \"on\" : \"off\")"), "settings does not recheck the subscription on mount");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

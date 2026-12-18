/**
 * Morning wave Dec 17 2026, Lane C: items 7, 9, 11 from the Dec 16
 * evening Library hunt (laneG).
 *
 * Item 7: vault locked and local only refusal on every saved paper
 * mutation, the same refusal collection edits already use.
 * Item 9: browser storage write failures for cb_saved, guest
 * cb_collections, and cb_flowcharts toast once per failure run.
 * Item 11: a collectionId matching no held collection counts as
 * uncategorized in counts, lists, and both pickers.
 *
 * JSX logic is tested by extracting the shipped helper and counting
 * lines verbatim and running them, plus source shape pins that each
 * handler calls the guard before it mutates.
 *
 * Run with: node tests/morning-guards-dec17.mjs
 */

import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = await readFile(join(root, "src/CerebrumApp.jsx"), "utf8");

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failures.push(name);
    console.log(`FAIL - ${name}: ${err.message}`);
  }
}

function sliceBetween(startNeedle, endNeedle) {
  const start = app.indexOf(startNeedle);
  assert.notEqual(start, -1, `missing start: ${startNeedle}`);
  const end = app.indexOf(endNeedle, start);
  assert.notEqual(end, -1, `missing end after ${startNeedle}: ${endNeedle}`);
  return app.slice(start, end);
}

/* Item 7, extracted guard predicate. */
function loadGuard({ localOnly = false, mode = "off", transition = false } = {}) {
  const m = app.match(/const refuseSavedChange = \(\) => \{[\s\S]*?\n  \};/);
  assert.ok(m, "refuseSavedChange helper exists");
  const toasts = [];
  const vaultLocalOnlyRef = { current: localOnly };
  const vaultModeRef = { current: mode };
  const vaultTransitionRef = { current: transition };
  const toast = (msg, opts) => toasts.push({ msg, opts });
  const fn = new Function(
    "vaultLocalOnlyRef", "vaultModeRef", "vaultTransitionRef", "toast",
    `${m[0]}\nreturn refuseSavedChange;`
  )(vaultLocalOnlyRef, vaultModeRef, vaultTransitionRef, toast);
  return { fn, toasts };
}

test("guard allows the change when the vault is off and syncing is on", () => {
  const { fn, toasts } = loadGuard();
  assert.equal(fn(), false);
  assert.equal(toasts.length, 0);
});

test("guard allows the change while the vault is unlocked", () => {
  const { fn, toasts } = loadGuard({ mode: "unlocked" });
  assert.equal(fn(), false);
  assert.equal(toasts.length, 0);
});

test("guard refuses while locked with the collection locked copy", () => {
  const { fn, toasts } = loadGuard({ mode: "locked" });
  assert.equal(fn(), true);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].msg, "Private Vault is locked on this device. Confirm your recovery phrase in Settings to resume syncing.");
  assert.equal(toasts[0].opts.tone, "error");
});

test("guard refuses during a vault transition with the locked copy", () => {
  const { fn, toasts } = loadGuard({ transition: true });
  assert.equal(fn(), true);
  assert.match(toasts[0].msg, /^Private Vault is locked/);
});

test("guard refuses while readable syncing is paused, same wording shape", () => {
  const { fn, toasts } = loadGuard({ localOnly: true });
  assert.equal(fn(), true);
  assert.equal(toasts.length, 1);
  assert.match(toasts[0].msg, /^Readable syncing is paused\. Resume it in Settings to change /);
  assert.ok(!/[-–—]/.test(toasts[0].msg), "no dash characters in the copy");
});

test("guard checks local only first, the collection guard order", () => {
  const { fn, toasts } = loadGuard({ localOnly: true, mode: "locked" });
  assert.equal(fn(), true);
  assert.match(toasts[0].msg, /^Readable syncing is paused/);
});

/* Item 7, every named handler calls the guard before mutating. */
test("toggleSave refuses before it touches saved and reports refusal", () => {
  const body = sliceBetween("function toggleSave(s)", "const isSaved");
  assert.ok(body.indexOf("refuseSavedChange()") !== -1, "guard called");
  assert.ok(body.indexOf("refuseSavedChange()") < body.indexOf("setSaved"), "guard before setSaved");
  assert.match(body, /if \(refuseSavedChange\(\)\) return false;/);
});

test("the save button only flies to the library when the save landed", () => {
  assert.ok(/if \(!wasSaved && toggleSave\(s\)\) flyToLibrary/.test(app), "fly gated on landed save");
});

test("moveSourceToCollection refuses before it touches saved", () => {
  const body = sliceBetween("function moveSourceToCollection", "function newSession");
  assert.ok(body.indexOf("refuseSavedChange()") !== -1, "guard called");
  assert.ok(body.indexOf("refuseSavedChange()") < body.indexOf("setSaved"), "guard before setSaved");
});

test("rateSavedPaper uses the same guard, local only included", () => {
  const body = sliceBetween("function rateSavedPaper", "Library bulk selection");
  assert.match(body, /if \(refuseSavedChange\(\)\) return;/);
  assert.ok(body.indexOf("refuseSavedChange()") < body.indexOf("setSaved"), "guard before setSaved");
});

test("undo restore of papers refuses and keeps the parked entry", () => {
  const body = sliceBetween("const undoLibDelete", "Star rating from the Library");
  assert.match(body, /refuseHistoryChange\(\)/);
  assert.ok(body.indexOf("refuseHistoryChange()") < body.indexOf("clearTimeout(libUndoTimer.current)"), "guard before the entry is consumed");
});

test("remove all papers refuses before clearing", () => {
  const body = sliceBetween("Yes, remove all papers", "Remove all papers</UIButton>");
  const handler = app.slice(app.lastIndexOf("onClick=", app.indexOf("Yes, remove all papers")), app.indexOf("Yes, remove all papers"));
  assert.ok(handler.includes("refuseSavedChange()"), "guard called");
  assert.ok(handler.indexOf("refuseSavedChange()") < handler.indexOf("setSaved([])"), "guard before setSaved");
  assert.ok(body.length > 0);
});

test("bulk move refuses before filing and keeps the selection", () => {
  const at = app.indexOf('ariaLabel="Put the papers you picked in a collection"');
  assert.notEqual(at, -1);
  const handler = app.slice(app.lastIndexOf("onChange=", at), at);
  assert.ok(handler.includes("refuseSavedChange()"), "guard called");
  assert.ok(handler.indexOf("refuseSavedChange()") < handler.indexOf("setSaved"), "guard before setSaved");
  assert.ok(handler.indexOf("refuseSavedChange()") < handler.indexOf("setSelectedSavedKeys"), "selection kept on refusal");
});

test("bulk remove refuses before removing and keeps the selection", () => {
  const at = app.indexOf("Remove the papers you picked");
  assert.notEqual(at, -1);
  const handler = app.slice(app.lastIndexOf("onClick=", at), at);
  assert.ok(handler.includes("refuseSavedChange()"), "guard called");
  assert.ok(handler.indexOf("refuseSavedChange()") < handler.indexOf("setSaved"), "guard before setSaved");
  assert.ok(handler.indexOf("refuseSavedChange()") < handler.indexOf("parkLibUndo"), "nothing parked on refusal");
});

test("both row remove controls refuse before removing", () => {
  const mobileAt = app.indexOf(">Remove</UIButton>");
  assert.notEqual(mobileAt, -1);
  const mobile = app.slice(app.lastIndexOf("onClick=", mobileAt), mobileAt);
  assert.ok(mobile.includes("refuseSavedChange()"), "mobile row guard called");
  assert.ok(mobile.indexOf("refuseSavedChange()") < mobile.indexOf("setSaved"), "mobile guard before setSaved");
  const deskAt = app.indexOf('title="Remove from library"');
  assert.notEqual(deskAt, -1);
  const desk = app.slice(app.lastIndexOf("onClick=", deskAt), deskAt);
  assert.ok(desk.includes("refuseSavedChange()"), "desktop row guard called");
  assert.ok(desk.indexOf("refuseSavedChange()") < desk.indexOf("setSaved"), "desktop guard before setSaved");
});

test("peek move refuses before filing", () => {
  const at = app.indexOf('ariaLabel="Put this paper in a collection"');
  assert.notEqual(at, -1);
  const handler = app.slice(app.lastIndexOf("onChange=", at), at);
  assert.ok(handler.includes("refuseSavedChange()"), "guard called");
  assert.ok(handler.indexOf("refuseSavedChange()") < handler.indexOf("setSaved"), "guard before setSaved");
});

test("peek remove refuses before closing or removing", () => {
  const at = app.indexOf("Remove from library</UIButton>");
  assert.notEqual(at, -1);
  const handler = app.slice(app.lastIndexOf("onClick=", at), at);
  assert.ok(handler.includes("refuseSavedChange()"), "guard called");
  assert.ok(handler.indexOf("refuseSavedChange()") < handler.indexOf("setPeekSavedKey(null)"), "peek stays open on refusal");
  assert.ok(handler.indexOf("refuseSavedChange()") < handler.indexOf("setSaved"), "guard before setSaved");
});

test("citation import confirm refuses before busy state or merging", () => {
  const at = app.indexOf("mergeCitationPapers(saved, selected)");
  assert.notEqual(at, -1);
  const handler = app.slice(app.lastIndexOf("onClick={async () => {", at), at);
  assert.ok(handler.includes("refuseSavedChange()"), "guard called");
  assert.ok(handler.indexOf("refuseSavedChange()") < handler.indexOf("setImportBusy(true)"), "guard before busy state");
});

test("guard call sites cover the named set", () => {
  const calls = (app.match(/refuseSavedChange\(\)/g) || []).length;
  assert.ok(calls >= 12, `expected at least 12 guard calls, found ${calls}`);
});

/* Item 9, extracted once per failure run flag. */
function loadStorageNote() {
  const m = app.match(/const noteStorageWrite = \(store, ok, message\) => \{[\s\S]*?\n  \};/);
  assert.ok(m, "noteStorageWrite helper exists");
  const toasts = [];
  const storageFailRef = { current: {} };
  const toast = (msg, opts) => toasts.push({ msg, opts });
  const fn = new Function("storageFailRef", "toast", `${m[0]}\nreturn noteStorageWrite;`)(storageFailRef, toast);
  return { fn, toasts, storageFailRef };
}

test("storage failure toasts once per run and success resets the flag", () => {
  const { fn, toasts } = loadStorageNote();
  fn("saved", false, "full");
  fn("saved", false, "full");
  fn("saved", false, "full");
  assert.equal(toasts.length, 1);
  fn("saved", true);
  fn("saved", false, "full");
  assert.equal(toasts.length, 2);
});

test("storage failure flags are per store", () => {
  const { fn, toasts } = loadStorageNote();
  fn("saved", false, "saved full");
  fn("collections", false, "collections full");
  fn("flowcharts", false, "diagrams full");
  fn("saved", false, "saved full");
  assert.deepEqual(toasts.map((t) => t.msg), ["saved full", "collections full", "diagrams full"]);
  assert.ok(toasts.every((t) => t.opts.tone === "error"));
});

test("cb_saved write failure toasts in plain words with no dashes", () => {
  const body = sliceBetween('localStorage.setItem("cb_saved"', "Guest collections persist");
  assert.match(body, /noteStorageWrite\("saved", true\)/);
  const m = body.match(/noteStorageWrite\("saved", false, "([^"]+)"\)/);
  assert.ok(m, "failure note present");
  assert.match(m[1], /^Browser storage is full or unavailable\./);
  assert.ok(!/[-–—]/.test(m[1]), "no dash characters in the copy");
});

test("guest cb_collections write failure toasts instead of an empty catch", () => {
  const body = sliceBetween('localStorage.setItem("cb_collections"', "Pushes the current saved-articles list");
  assert.match(body, /noteStorageWrite\("collections", true\)/);
  const m = body.match(/noteStorageWrite\("collections", false, "([^"]+)"\)/);
  assert.ok(m, "failure note present");
  assert.match(m[1], /^Browser storage is full or unavailable\./);
  assert.ok(!/[-–—]/.test(m[1]), "no dash characters in the copy");
  assert.ok(!body.includes("catch { /* storage full or unavailable"), "empty catch gone");
});

test("cb_flowcharts write failure toasts instead of an empty catch", () => {
  const body = sliceBetween('localStorage.setItem("cb_flowcharts"', "Diagram Studio reset signal");
  assert.match(body, /noteStorageWrite\("flowcharts", true\)/);
  const m = body.match(/noteStorageWrite\("flowcharts", false, "([^"]+)"\)/);
  assert.ok(m, "failure note present");
  assert.match(m[1], /^Browser storage is full or unavailable\./);
  assert.ok(!/[-–—]/.test(m[1]), "no dash characters in the copy");
  assert.ok(!body.includes("charts still work in-memory"), "empty catch gone");
});

/* Item 11, extracted stale collection counting. */
function loadCollectionsLogic({ saved, collections, activeId }) {
  const start = app.indexOf("const heldCollectionIds");
  assert.notEqual(start, -1, "heldCollectionIds exists in CollectionsModal");
  const end = app.indexOf("\n", app.indexOf("const visible =", start));
  const snippet = app.slice(start, end);
  return new Function("saved", "collections", "activeId",
    `${snippet}\nreturn { countFor, visible, shownId, isUncategorized };`
  )(saved, collections, activeId);
}

const staleSaved = [
  { title: "Filed", collectionId: "col1" },
  { title: "Unfiled", collectionId: null },
  { title: "Stale", collectionId: "gone" },
  { title: "No field" },
];
const heldCollections = [{ id: "col1", name: "Kept" }];

test("stale collectionId counts as uncategorized", () => {
  const { countFor } = loadCollectionsLogic({ saved: staleSaved, collections: heldCollections, activeId: "all" });
  assert.equal(countFor("all"), 4);
  assert.equal(countFor("uncategorized"), 3);
  assert.equal(countFor("col1"), 1);
});

test("Not in a collection list holds the stale paper", () => {
  const { visible } = loadCollectionsLogic({ saved: staleSaved, collections: heldCollections, activeId: "uncategorized" });
  assert.deepEqual(visible.map((s) => s.title), ["Unfiled", "Stale", "No field"]);
});

test("a held collection list holds only its own papers", () => {
  const { visible } = loadCollectionsLogic({ saved: staleSaved, collections: heldCollections, activeId: "col1" });
  assert.deepEqual(visible.map((s) => s.title), ["Filed"]);
});

test("a stale active collection falls back to uncategorized", () => {
  const { shownId, visible } = loadCollectionsLogic({ saved: staleSaved, collections: heldCollections, activeId: "gone" });
  assert.equal(shownId, "uncategorized");
  assert.deepEqual(visible.map((s) => s.title), ["Unfiled", "Stale", "No field"]);
});

test("collMeta counts uncategorized the same way", () => {
  const body = sliceBetween("const collMeta", "const activeMeta");
  assert.ok(body.includes("saved.filter(isUncategorized)"), "collMeta filters through isUncategorized");
  assert.ok(!body.includes("!s.collectionId"), "truthiness test gone from collMeta");
});

test("CollectionsModal picker renders the uncategorized value for a stale id", () => {
  assert.ok(/value=\{heldCollectionIds\.has\(s\.collectionId\) \? s\.collectionId : ""\}/.test(app), "modal picker value");
  assert.ok(!app.includes('value={s.collectionId || ""}'), "raw picker value gone");
});

test("peek picker renders the uncategorized value for a stale id", () => {
  assert.ok(/value=\{collections\.some\(\(c\) => c\.id === peekSaved\.collectionId\) \? peekSaved\.collectionId : ""\}/.test(app), "peek picker value");
  assert.ok(!app.includes('value={peekSaved.collectionId || ""}'), "raw peek picker value gone");
});

test("no uncategorized truthiness filter remains in CollectionsModal", () => {
  const body = sliceBetween("function CollectionsModal", "function ProfileView");
  assert.ok(!body.includes("saved.filter((s) => !s.collectionId)"), "stale blind filter gone");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Lane G pins, afternoon wave Dec 15.
 * Hunter items 3, 5, 14, 23: corrupt inbox storage, encoded routes,
 * invalid profile handles, and app .html routes.
 * Run with: node tests/afternoon-inbox-routes-dec15.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyRoute, profileHandleFromPath, profilePathForHandle } from "../src/routeClassify.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const inboxSrc = readFileSync(join(root, "src/inbox.jsx"), "utf8");

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}

/* The inbox cleaners are pure helpers in a JSX module. Pull their real
   source out and run it, the way other suites in this repo do. */
function inboxCleaners() {
  const start = inboxSrc.indexOf("function isPlainRecord");
  const end = inboxSrc.indexOf("function InboxView");
  assert.ok(start > -1 && end > start, "inbox storage cleaners are missing");
  const src = inboxSrc.slice(start, end);
  return new Function(`${src}; return { cleanInboxDrafts, cleanInboxOutbox };`)();
}

test("corrupt drafts drop bad entries and keep real drafts", () => {
  const { cleanInboxDrafts } = inboxCleaners();
  assert.deepEqual(cleanInboxDrafts(null), {});
  assert.deepEqual(cleanInboxDrafts("abc"), {});
  assert.deepEqual(cleanInboxDrafts(123), {});
  assert.deepEqual(cleanInboxDrafts([{ t1: "hi" }]), {});
  assert.deepEqual(
    cleanInboxDrafts({ t1: "keep me", t2: 123, t3: {}, t4: [], t5: null, t6: "", t7: true }),
    { t1: "keep me" }
  );
  const cleaned = cleanInboxDrafts(JSON.parse('{"__proto__":{"polluted":true},"constructor":"x","t1":"hi"}'));
  assert.deepEqual(cleaned, { t1: "hi" });
  assert.equal({}.polluted, undefined);
});

test("corrupt outbox drops bad entries and keeps a real failed send", () => {
  const { cleanInboxOutbox } = inboxCleaners();
  assert.deepEqual(cleanInboxOutbox(null), {});
  assert.deepEqual(cleanInboxOutbox("abc"), {});
  assert.deepEqual(cleanInboxOutbox(123), {});
  assert.deepEqual(cleanInboxOutbox([]), {});
  assert.deepEqual(cleanInboxOutbox({ t1: "abc", t2: {}, t3: 123, t4: null }), {});
  const good = {
    clientMsgId: "cmid-abc", text: "still mine", attachment: null,
    encrypted: false, otherId: "u2", createdAt: 1700000000000, state: "failed",
  };
  assert.deepEqual(cleanInboxOutbox({ t1: [good] }), { t1: [good] });
  assert.deepEqual(
    cleanInboxOutbox({ t1: [null, 42, "x", [], {}, { clientMsgId: 7, text: "x" }, { clientMsgId: "a" }, { clientMsgId: "b", text: { x: 1 } }, { clientMsgId: "c", text: "" }] }),
    {}
  );
});

test("outbox cleaning repairs fields that would crash a restored row", () => {
  const { cleanInboxOutbox } = inboxCleaners();
  const out = cleanInboxOutbox({
    t1: [
      { clientMsgId: "a", text: "hi", attachment: { kind: "image", title: { x: 1 }, data: "data:image/png;base64,AA", meta: { journal: { x: 1 }, year: "2024" } }, createdAt: "soon", state: "weird", extra: { x: 1 } },
      { clientMsgId: "a", text: "duplicate key" },
      { clientMsgId: "b", text: "", attachment: { kind: "paper", title: "A paper", url: "https://doi.org/10.1000/x", meta: { doi: "10.1000/x", year: null } }, state: "sending" },
      { clientMsgId: "c", text: "locked words", encrypted: true, state: "failed" },
    ],
    t2: [],
  });
  assert.deepEqual(out, {
    t1: [
      { clientMsgId: "a", text: "hi", attachment: { kind: "image", data: "data:image/png;base64,AA", meta: { year: "2024" } }, state: "failed" },
      { clientMsgId: "b", text: "", attachment: { kind: "paper", title: "A paper", url: "https://doi.org/10.1000/x", meta: { doi: "10.1000/x", year: null } }, state: "sending" },
    ],
  });
});

test("both inbox initializers clean stored state so poison is overwritten", () => {
  assert.ok(inboxSrc.includes('cleanInboxDrafts(JSON.parse(localStorage.getItem("cb_inbox_drafts_v1")'), "drafts load without cleaning");
  assert.ok(inboxSrc.includes('cleanInboxOutbox(JSON.parse(localStorage.getItem("cb_inbox_outbox_v1")'), "outbox loads without cleaning");
});

test("encoded valid routes classify as the real route", () => {
  assert.deepEqual(classifyRoute("/%61bout"), { kind: "info", slug: "about" });
  assert.deepEqual(classifyRoute("/%61sk"), { kind: "app", view: "search" });
  assert.deepEqual(classifyRoute("/document%2Dmode"), { kind: "info", slug: "document-mode" });
  assert.deepEqual(classifyRoute("/people/%61b"), { kind: "profile", handle: "ab" });
  assert.deepEqual(classifyRoute("/%70eople/%40asmith"), { kind: "profile", handle: "asmith" });
  assert.deepEqual(classifyRoute("/people/a%2Eb"), { kind: "profile", handle: "a.b" });
  assert.equal(profileHandleFromPath("/people/%61smith"), "asmith");
});

test("malformed encodings and encoded separators stay notfound", () => {
  for (const p of [
    "/%zz", "/%", "/about%", "/%E0%A4%A", "/%2561bout",
    "/people%2Fasmith", "/people/asmith%2Fextra", "/about%2F", "/%2Fabout",
    "/people/a%5Cb", "/about%00", "/about%20", "/people/a%20b",
    "/%2e%2e", "/people/%2e%2e", "/people/.%2e", "/people/%2e.", "/./about", "/../about", "/people/..", "/people/.",
  ]) {
    assert.equal(classifyRoute(p).kind, "notfound", p);
  }
  assert.equal(profileHandleFromPath("/people/%2e%2e"), null);
  assert.equal(profileHandleFromPath("/people%2Fasmith"), null);
});

test("invalid profile handles classify notfound, never the home shell", () => {
  for (const p of [
    "/people/a", "/people/a-b", "/people/..", "/people/.ab", "/people/ab.",
    "/people/a..b", "/people/_ab", "/people/ab_", "/people/%2eab", "/people/ab%2e",
    "/people/a%2e%2eb", `/people/${"a".repeat(41)}`,
    "/people/asmith.html", "/people/ab.html.html", "/people/asmith%2Ehtml",
  ]) {
    assert.equal(classifyRoute(p).kind, "notfound", p);
    assert.equal(profileHandleFromPath(p), null, p);
  }
  assert.deepEqual(classifyRoute("/people/valid.handle_1"), { kind: "profile", handle: "valid.handle_1" });
  assert.deepEqual(classifyRoute("/people/ab"), { kind: "profile", handle: "ab" });
});

test("profilePathForHandle refuses handles that cannot round trip", () => {
  assert.equal(profilePathForHandle("asmith"), "/people/asmith");
  assert.equal(profilePathForHandle("@asmith"), "/people/asmith");
  for (const h of ["..", ".", "a", "a-b", ".ab", "ab.", "a..b", "_ab", "ab_", "a/b", "asmith.html", "", null]) {
    assert.equal(profilePathForHandle(h), null, String(h));
  }
});

test("app .html routes align with live truth and stay notfound", () => {
  for (const p of ["/ask.html", "/desk.html", "/derive.html", "/%61sk.html", "/ask%2Ehtml", "/about/.html", "/.html", "/about.html.html"]) {
    assert.equal(classifyRoute(p).kind, "notfound", p);
  }
  assert.deepEqual(classifyRoute("/about.html"), { kind: "info", slug: "about" });
  assert.deepEqual(classifyRoute("/%61bout.html"), { kind: "info", slug: "about" });
  assert.equal(classifyRoute("/index.html").kind, "app");
  assert.deepEqual(classifyRoute("/ask"), { kind: "app", view: "search" });
  assert.deepEqual(classifyRoute("/desk/"), { kind: "app", view: "desk" });
});

console.log(`\nafternoon-inbox-routes-dec15: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

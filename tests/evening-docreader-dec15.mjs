/**
 * Evening wave Dec 15, Lane C pins: document reader defects from the
 * afternoon hunter report items 18, 24, 25, and the docReader bullet
 * of item 27.
 *
 * Run with: node tests/evening-docreader-dec15.mjs
 */

import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const m = await import(join(root, "src/docReader.js"));
const {
  extractHtmlText,
  streamDocumentApi,
  canAddHighlight,
  evictOldestDocs,
  rebaseQaHistoryOffsets,
  saveDocStore,
  loadDocStore,
  deleteDocFromStore,
  clearDocStore,
  DOCMODE_STORE_KEY,
} = m;

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok ${name}`);
  } catch (e) {
    failures.push({ name, error: e });
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}

function stubStorage() {
  const map = new Map();
  const state = { failSet: false };
  const fake = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (state.failSet) throw new Error("QuotaExceededError");
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
  };
  const real = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", { value: fake, configurable: true, writable: true });
  return {
    map,
    state,
    seed(docs, lastOpened = null) {
      map.set(DOCMODE_STORE_KEY, JSON.stringify({ docs, lastOpened }));
    },
    restore() {
      Object.defineProperty(globalThis, "localStorage", { value: real, configurable: true, writable: true });
    },
  };
}

const doc = (title, updatedAt) => ({ title, text: "body of " + title, updatedAt });

// Item 18: delete honesty and an explicit clear the merge respects.
await test("delete reports failure when the save fails and the document stays", () => {
  const s = stubStorage();
  try {
    s.seed({ fp1: doc("Secret draft", 1000) }, "fp1");
    s.state.failSet = true;
    assert.equal(deleteDocFromStore("fp1"), false, "a delete whose save failed must not report success");
    s.state.failSet = false;
    assert.ok(loadDocStore().docs.fp1, "the document is still stored, so the report must match");
  } finally { s.restore(); }
});

await test("delete of a future stamped document does not resurrect in the save merge", () => {
  const s = stubStorage();
  try {
    s.seed({ fpF: doc("Future", Date.now() + 1000000000) }, "fpF");
    assert.equal(deleteDocFromStore("fpF"), true);
    assert.equal(loadDocStore().docs.fpF, undefined, "the deleted document came back");
  } finally { s.restore(); }
});

await test("clearDocStore empties the shelf and a stale tab save cannot resurrect it", () => {
  const s = stubStorage();
  try {
    assert.equal(typeof clearDocStore, "function", "there is no explicit clear path");
    s.seed({ fp1: doc("One", 1000), fp2: doc("Two", 2000) }, "fp1");
    assert.equal(clearDocStore(), true);
    assert.deepEqual(Object.keys(loadDocStore().docs), [], "the shelf is not empty after clear");
    assert.equal(loadDocStore().lastOpened, null);
    // A stale tab still holding the pre clear snapshot saves it back.
    saveDocStore({ docs: { fp1: doc("One", 1000), fp2: doc("Two", 2000) }, lastOpened: "fp1" });
    assert.deepEqual(Object.keys(loadDocStore().docs), [], "cleared documents resurrected from a stale save");
    // A document genuinely written after the clear still lands.
    saveDocStore({ docs: { fp1: doc("One again", Date.now() + 1000) }, lastOpened: "fp1" });
    assert.ok(loadDocStore().docs.fp1, "a fresh write after clear was blocked");
  } finally { s.restore(); }
});

await test("clearDocStore reports failure when the write fails", () => {
  const s = stubStorage();
  try {
    s.seed({ fp1: doc("One", 1000) }, "fp1");
    s.state.failSet = true;
    assert.equal(clearDocStore(), false, "a clear whose write failed must not report success");
  } finally { s.restore(); }
});

// Item 24: stream client.
function stubFetch(impl) {
  const real = globalThis.fetch;
  globalThis.fetch = impl;
  return () => { globalThis.fetch = real; };
}

await test("a done event on a final line with no newline is not dropped", async () => {
  const restore = stubFetch(async () => ({
    ok: true,
    body: new Response('data: {"type":"token","text":"hi"}\n\ndata: {"type":"done","answer":"complete"}').body,
  }));
  try {
    const tokens = [];
    const done = await streamDocumentApi({ documentText: "d", stream: true }, { onToken: (t) => tokens.push(t) });
    assert.equal(done.answer, "complete");
    assert.deepEqual(tokens, ["hi"]);
  } finally { restore(); }
});

await test("a network failure is not labeled a cancel", async () => {
  const restore = stubFetch(async () => { throw new TypeError("Failed to fetch"); });
  try {
    await assert.rejects(
      streamDocumentApi({ documentText: "d", stream: true }),
      (e) => {
        assert.notEqual(e.code, "aborted", "network failure mislabeled as aborted");
        assert.equal(e.code, "network_error");
        assert.ok(!/cancel/i.test(e.message), "message says canceled: " + e.message);
        return true;
      }
    );
  } finally { restore(); }
});

await test("a mid stream network drop is labeled a network failure, not a raw TypeError", async () => {
  const restore = stubFetch(async () => ({
    ok: true,
    body: { getReader: () => ({ read: async () => { throw new TypeError("network error"); }, releaseLock() {} }) },
  }));
  try {
    await assert.rejects(
      streamDocumentApi({ documentText: "d", stream: true }),
      (e) => e.code === "network_error" && !/cancel/i.test(e.message)
    );
  } finally { restore(); }
});

await test("a user cancel still reads as aborted", async () => {
  const ctrl = new AbortController();
  const restore = stubFetch(async (url, init) => {
    ctrl.abort();
    throw init.signal.reason || new DOMException("aborted", "AbortError");
  });
  try {
    await assert.rejects(
      streamDocumentApi({ documentText: "d", stream: true }, { signal: ctrl.signal }),
      (e) => e.code === "aborted"
    );
  } finally { restore(); }
});

await test("a null body fails cleanly and the timer is always cleared", async () => {
  const armed = new Set();
  const realSet = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  globalThis.setTimeout = (fn, ms, ...rest) => {
    const id = realSet(fn, ms, ...rest);
    armed.add(id);
    return id;
  };
  globalThis.clearTimeout = (id) => { armed.delete(id); return realClear(id); };
  const restore = stubFetch(async () => ({ ok: true, body: null }));
  try {
    await assert.rejects(
      streamDocumentApi({ documentText: "d", stream: true }, { timeoutMs: 60000 }),
      (e) => {
        assert.equal(e.code, "incomplete_stream", "null body should be a clean incomplete stream, got " + e.constructor.name + " " + e.message);
        return true;
      }
    );
    assert.equal(armed.size, 0, "a timer was left armed after the failure");
  } finally {
    restore();
    globalThis.setTimeout = realSet;
    globalThis.clearTimeout = realClear;
    for (const id of armed) realClear(id);
  }
});

// Item 25: HTML extraction.
await test("entities decode in a single pass, never twice", () => {
  assert.equal(extractHtmlText("<p>&amp;#60;script&amp;#62;alert</p>"), "&#60;script&#62;alert");
  assert.equal(extractHtmlText("<p>&amp;lt;tag&amp;gt;</p>"), "&lt;tag&gt;");
  assert.equal(extractHtmlText("<p>&#38;#60;tag</p>"), "&#60;tag");
  assert.equal(extractHtmlText("<p>&amp;amp;</p>"), "&amp;");
});

await test("ordinary entities still decode once", () => {
  assert.equal(
    extractHtmlText("<p>fish &amp; chips &lt;tag&gt; &#65; &#x42; &quot;q&quot; it&#39;s&nbsp;here</p>"),
    "fish & chips <tag> A B \"q\" it's here"
  );
});

await test("a greater than sign inside a quoted attribute does not leak attribute text", () => {
  assert.equal(
    extractHtmlText('<p><a title="2 > 1 and secret">link text</a> tail</p>'),
    "link text tail"
  );
  assert.equal(
    extractHtmlText("<p><a title='2 > 1 secret'>link</a></p>"),
    "link"
  );
  assert.equal(
    extractHtmlText('<script data-x="a>b">evil()</script><p>keep</p>'),
    "keep"
  );
});

await test("HTML comments do not leak, even with a greater than sign inside", () => {
  assert.equal(
    extractHtmlText("<p>shown</p><!-- draft > hidden words --><p>also shown</p>"),
    "shown\n\nalso shown"
  );
  assert.equal(extractHtmlText("<p>shown</p><!-- unterminated hidden"), "shown");
});

// Item 27 docReader bullet.
await test("rebase never emits a start past the end or past the text", () => {
  const out = rebaseQaHistoryOffsets(
    [{ evidence: [
      { verified: true, start: 100, end: 60 },
      { verified: true, start: 30, end: 45 },
      { verified: true, start: 5, end: 500 },
    ] }],
    10,
    50
  );
  const ev = out[0].evidence;
  for (const e of ev) {
    assert.ok(e.start >= 0 && e.start <= e.end && e.end <= 50, `bad range ${e.start} to ${e.end}`);
  }
  assert.deepEqual([ev[1].start, ev[1].end], [20, 35], "a sound range was moved wrongly");
});

await test("canAddHighlight tolerates null and malformed entries", () => {
  assert.equal(canAddHighlight([null, undefined, {}, { start: "x", end: 9 }], 0, 5), true);
  assert.equal(canAddHighlight([null, { start: 0, end: 10 }], 5, 15), false, "a real overlap was missed");
  assert.equal(canAddHighlight(null, 0, 5), true);
});

await test("evictOldestDocs tolerates null entries", () => {
  const store = {
    docs: { a: null, b: doc("B", 2000), c: doc("C", 3000) },
    lastOpened: null,
  };
  const evicted = evictOldestDocs(store, 2);
  assert.equal(evicted.length, 1);
  assert.equal(evicted[0].fp, "a", "the null entry is the oldest and goes first");
  assert.deepEqual(Object.keys(store.docs).sort(), ["b", "c"]);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

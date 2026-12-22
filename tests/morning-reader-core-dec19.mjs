/**
 * Morning wave Dec 19 2026, Lane A pins: Reader core defects M4, M5,
 * M8 core, M9, L1 core, L2 from the evening Dec 18 Reader hunt.
 *
 * Run with: node tests/morning-reader-core-dec19.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const m = await import(join(root, "src/docReader.js"));
const {
  extractHtmlText, streamDocumentApi, docTitleOf, detectDocHeadings,
  pdfItemsToText, loadDocStore, saveDocStore, mergeDocStores,
  evictOldestDocs, deleteDocFromStore, DOCMODE_STORE_KEY, DOCMODE_MAX_DOCS,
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
  const fake = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
  const real = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", { value: fake, configurable: true, writable: true });
  return {
    map,
    seedRaw(value) { map.set(DOCMODE_STORE_KEY, typeof value === "string" ? value : JSON.stringify(value)); },
    raw() { return JSON.parse(map.get(DOCMODE_STORE_KEY)); },
    restore() {
      Object.defineProperty(globalThis, "localStorage", { value: real, configurable: true, writable: true });
    },
  };
}
const doc = (title, updatedAt, extra = {}) => ({ title, text: title + " body text here", updatedAt, ...extra });
function stubFetch(impl) {
  const real = globalThis.fetch;
  globalThis.fetch = impl;
  return () => { globalThis.fetch = real; };
}
const sse = (line) => ({
  ok: true,
  body: new Response(line).body,
});

// M4: a corrupt or hostile shelf store must not crash the Reader.
await test("M4 loadDocStore drops non string text and sanitizes bad fields", () => {
  const s = stubStorage();
  try {
    s.seedRaw({
      docs: {
        a: null,
        b: { title: "B", text: 42 },
        c: {
          title: 7,
          text: "A real paper title line\n\nBody words here.",
          summary: { executiveSummary: 9, keyFindings: "Findings text", missingSections: ["Methods", 3, null] },
          qaHistory: [null, { query: "q", answer: "a" }, { query: 1, answer: null }, "junk"],
          rightTab: "bogus",
          highlights: [{ id: "h", start: 0, end: 2 }, null, { start: "x", end: 3 }, { start: 5, end: 5, quote: "x" }],
          docB: 7,
          compareResult: 12,
          scrollY: "far",
          updatedAt: "then",
          storedShortened: "yes",
        },
      },
      lastOpened: "missing",
      deleted: { gone: "soon", old: 1000, future: Date.now() + 10 * 365 * 24 * 3600 * 1000 },
    });
    const store = loadDocStore();
    assert.equal(store.docs.a, undefined, "null entry kept");
    assert.equal(store.docs.b, undefined, "numeric text entry kept");
    const c = store.docs.c;
    assert.ok(c, "the one sound document was dropped");
    assert.equal(typeof c.title, "string");
    assert.ok(c.title.length > 0);
    assert.equal(c.docB, "", "numeric docB not coerced to empty string");
    assert.equal(c.rightTab, "summary", "unknown rightTab not reset");
    assert.equal(c.compareResult, null);
    assert.equal(c.scrollY, 0);
    assert.equal(c.updatedAt, 0);
    assert.equal(c.storedShortened, false);
    assert.equal(c.summary.keyFindings, "Findings text");
    assert.ok(!c.summary.executiveSummary || typeof c.summary.executiveSummary === "string",
      "numeric summary field kept as a number");
    assert.deepEqual(c.summary.missingSections, ["Methods"]);
    assert.equal(c.qaHistory.length, 2, "malformed qa entries not filtered");
    for (const h of c.qaHistory) {
      assert.equal(typeof h.query, "string");
      assert.equal(typeof h.answer, "string");
      assert.ok(h.answer || h.errorMsg, "empty qa entry would render as working forever");
    }
    assert.equal(c.highlights.length, 1, "malformed highlights not filtered");
    assert.equal(typeof c.highlights[0].quote, "string", "mark without quote kept quoteless");
    assert.equal(typeof c.highlights[0].note, "string");
    assert.equal(store.lastOpened, null, "lastOpened names a missing document");
    assert.equal(store.deleted.gone, undefined, "bad tombstone kept");
    assert.ok(store.deleted.future <= Date.now() + 60000, "future tombstone not capped near now");
  } finally { s.restore(); }
});

await test("M4 loadDocStore preserves a well formed entry", () => {
  const s = stubStorage();
  try {
    const entry = doc("Kept paper", 5000, {
      summary: { executiveSummary: "Summary words", model: "extractive" },
      qaHistory: [{ query: "q", answer: "a", evidence: [{ verified: true, start: 0, end: 4 }] }],
      rightTab: "qa",
      highlights: [{ id: "h1", start: 0, end: 4, quote: "Kept", note: "note", createdAt: 4000 }],
      docB: "Second document text",
      compareResult: { text: "Comparison words", model: "extractive" },
      scrollY: 120,
      storedShortened: true,
    });
    s.seedRaw({ docs: { fp: entry }, lastOpened: "fp" });
    const got = loadDocStore().docs.fp;
    assert.equal(got.title, "Kept paper");
    assert.equal(got.summary.executiveSummary, "Summary words");
    assert.equal(got.qaHistory[0].answer, "a");
    assert.equal(got.rightTab, "qa");
    assert.equal(got.highlights[0].quote, "Kept");
    assert.equal(got.docB, "Second document text");
    assert.equal(got.compareResult.text, "Comparison words");
    assert.equal(got.scrollY, 120);
    assert.equal(got.storedShortened, true);
    assert.equal(loadDocStore().lastOpened, "fp");
  } finally { s.restore(); }
});

await test("M4 loadDocStore rejects array shapes and prototype keys", () => {
  const s = stubStorage();
  try {
    s.seedRaw({ docs: [{ text: "array docs" }], lastOpened: null });
    assert.deepEqual(loadDocStore(), { docs: {}, lastOpened: null });
    s.seedRaw('{"docs":{"__proto__":{"title":"x","text":"pollution attempt body"}},"lastOpened":"__proto__"}');
    const store = loadDocStore();
    assert.equal(Object.keys(store.docs).length, 0, "prototype key became a shelf entry");
    assert.equal({}.title, undefined, "prototype polluted");
  } finally { s.restore(); }
});

// M5: merge cap, tombstone edges, pruning.
await test("M5 saveDocStore enforces the shelf cap after merging two full shelves", () => {
  const s = stubStorage();
  try {
    const a = { docs: {}, lastOpened: "a7" };
    const b = { docs: {}, lastOpened: "b7" };
    for (let i = 0; i < 8; i++) {
      a.docs["a" + i] = doc("A" + i, 1000 + i);
      b.docs["b" + i] = doc("B" + i, 2000 + i);
    }
    assert.equal(saveDocStore(a), true);
    assert.equal(saveDocStore(b), true);
    const store = loadDocStore();
    assert.equal(Object.keys(store.docs).length, DOCMODE_MAX_DOCS, "merged shelf exceeds the cap");
    assert.ok(store.docs.b7 && store.docs.b0, "newest documents were evicted instead of oldest");
    assert.ok(!store.docs.a0, "oldest document survived the cap");
    assert.equal(store.lastOpened, "b7");
  } finally { s.restore(); }
});

await test("M5 evicting an entry with no stamp tombstones it so it cannot return", () => {
  const s = stubStorage();
  try {
    const docs = { old: { title: "No stamp", text: "legacy body text" } };
    for (let i = 0; i < 8; i++) docs["d" + i] = doc("D" + i, 1000 + i);
    // Seed directly: saveDocStore now caps on save, which is the point,
    // so the legacy over cap shape is planted as storage would hold it.
    s.seedRaw({ docs, lastOpened: "d7" });
    const store = loadDocStore();
    const evicted = evictOldestDocs(store);
    assert.ok(evicted.some((e) => e.fp === "old"), "no stamp entry was not evicted first");
    assert.ok(store.deleted && store.deleted.old > 0, "eviction wrote no tombstone");
    assert.equal(saveDocStore(store), true);
    const after = loadDocStore();
    assert.equal(after.docs.old, undefined, "evicted no stamp document returned through the save merge");
    assert.ok(Object.keys(after.docs).length <= DOCMODE_MAX_DOCS);
  } finally { s.restore(); }
});

await test("M5 deleting a future stamped document holds, and re adding it works at once", () => {
  const s = stubStorage();
  try {
    const future = Date.now() + 10 * 365 * 24 * 3600 * 1000;
    s.seedRaw({ docs: { fp: doc("Paper", future) }, lastOpened: "fp" });
    assert.equal(deleteDocFromStore("fp"), true);
    assert.equal(loadDocStore().docs.fp, undefined, "future stamped document resurrected on delete");
    const ok = saveDocStore({ docs: { fp: doc("Paper again", Date.now()) }, lastOpened: "fp" });
    assert.equal(ok, true);
    assert.ok(loadDocStore().docs.fp, "future tombstone blocks re adding the same document");
    assert.equal(loadDocStore().docs.fp.title, "Paper again");
  } finally { s.restore(); }
});

await test("M5 a same millisecond re add wins the tie, a stale stored copy loses it", () => {
  const readd = mergeDocStores(
    { docs: {}, lastOpened: null, deleted: { fp: 5000 } },
    { docs: { fp: doc("Paper", 5000) }, lastOpened: "fp" }
  );
  assert.ok(readd.docs.fp, "same millisecond re add lost to the tombstone");
  const stale = mergeDocStores(
    { docs: { fp: doc("Paper", 5000) }, lastOpened: "fp" },
    { docs: {}, lastOpened: null, deleted: { fp: 5000 } }
  );
  assert.equal(stale.docs.fp, undefined, "delete at the entry stamp lost to the stored copy");
});

await test("M5 old tombstones are pruned on save and recent ones are kept", () => {
  const s = stubStorage();
  try {
    const now = Date.now();
    const old = now - 40 * 24 * 3600 * 1000;
    s.seedRaw({
      docs: { fp: doc("Paper", now - 1000) },
      lastOpened: "fp",
      deleted: { ancient: old, recent: now - 500 },
    });
    assert.equal(saveDocStore(loadDocStore()), true);
    const raw = s.raw();
    assert.equal(raw.deleted && raw.deleted.ancient, undefined, "old tombstone was not pruned");
    assert.ok(raw.deleted && raw.deleted.recent > 0, "recent tombstone was pruned");
  } finally { s.restore(); }
});

await test("M5 eviction never takes the open document while others can go", () => {
  const store = { docs: {}, lastOpened: "open" };
  store.docs.open = doc("Open paper", 1000);
  for (let i = 0; i < 8; i++) store.docs["d" + i] = doc("D" + i, 2000 + i);
  const evicted = evictOldestDocs(store);
  assert.equal(Object.keys(store.docs).length, DOCMODE_MAX_DOCS);
  assert.ok(store.docs.open, "the open document was evicted");
  assert.ok(!evicted.some((e) => e.fp === "open"));
});

// Byte budget helper for the shelf size work in the sibling lane.
await test("byte budget helper sizes the store and evicts oldest over budget", () => {
  assert.equal(typeof m.docStoreByteSize, "function", "no docStoreByteSize export");
  assert.equal(typeof m.evictDocsOverByteBudget, "function", "no evictDocsOverByteBudget export");
  const store = { docs: {}, lastOpened: "new" };
  store.docs.old = doc("Old", 1000, { text: "x".repeat(4000) });
  store.docs.new = doc("New", 2000, { text: "y".repeat(4000) });
  const size = m.docStoreByteSize(store);
  assert.ok(size > 8000, `byte size understates the store: ${size}`);
  const evicted = m.evictDocsOverByteBudget(store, Math.floor(size / 2));
  assert.deepEqual(evicted.map((e) => e.fp), ["old"]);
  assert.ok(store.docs.new, "open document evicted by byte budget");
  assert.ok(store.deleted && store.deleted.old > 0, "byte eviction wrote no tombstone");
  assert.ok(m.docStoreByteSize(store) <= Math.floor(size / 2) + 500, "store still far over budget");
});

// M8 core: stalled error body and empty done answer.
await test("M8 a stalled error body still respects the caller abort", async () => {
  const ctrl = new AbortController();
  const restore = stubFetch(async () => ({ ok: false, json: () => new Promise(() => {}) }));
  try {
    const pending = streamDocumentApi(
      { documentText: "x", query: "q", stream: true },
      { signal: ctrl.signal, timeoutMs: 60000 }
    );
    pending.catch(() => {});
    setTimeout(() => ctrl.abort(), 20);
    const outcome = await Promise.race([
      pending.then(() => "resolved", (e) => "rejected " + (e.code || e.message)),
      new Promise((r) => setTimeout(() => r("still pending"), 400)),
    ]);
    assert.equal(outcome, "rejected aborted", `caller abort did not end the stalled error read: ${outcome}`);
  } finally { restore(); }
});

await test("M8 a stalled error body still respects the timeout", async () => {
  const restore = stubFetch(async () => ({ ok: false, json: () => new Promise(() => {}) }));
  try {
    const pending = streamDocumentApi(
      { documentText: "x", query: "q", stream: true },
      { timeoutMs: 50 }
    );
    pending.catch(() => {});
    const outcome = await Promise.race([
      pending.then(() => "resolved", (e) => "rejected " + (e.code || e.message)),
      new Promise((r) => setTimeout(() => r("still pending"), 500)),
    ]);
    assert.equal(outcome, "rejected timeout", `timeout did not end the stalled error read: ${outcome}`);
  } finally { restore(); }
});

await test("M8 an empty done answer is an error, a summary done still resolves", async () => {
  let restore = stubFetch(async () => sse('data: {"type":"done","answer":""}\n\n'));
  try {
    await assert.rejects(
      streamDocumentApi({ documentText: "x", query: "q", stream: true }, { timeoutMs: 1000 }),
      (e) => e.code === "empty_answer" && !/[-‐-―]/.test(e.message),
      "empty answer resolved as success or carried a dash"
    );
  } finally { restore(); }
  restore = stubFetch(async () => sse('data: {"type":"done","answer":"   "}\n\n'));
  try {
    await assert.rejects(
      streamDocumentApi({ documentText: "x", query: "q", stream: true }, { timeoutMs: 1000 }),
      (e) => e.code === "empty_answer",
      "whitespace answer resolved as success"
    );
  } finally { restore(); }
  restore = stubFetch(async () => sse('data: {"type":"done","mode":"summary","raw":"full summary"}\n\n'));
  try {
    const done = await streamDocumentApi({ documentText: "x", stream: true }, { timeoutMs: 1000 });
    assert.equal(done.raw, "full summary", "summary done payload was rejected");
  } finally { restore(); }
});

// M9: HTML extraction entities and chrome shapes.
await test("M9 common named entities decode once and unknown ones stay", () => {
  const text = extractHtmlText(
    "<p>Smith &copy; 2024 &mdash; results &hellip; &rsquo;quoted&rsquo; &reg; &trade; &deg;C &plusmn;2 &times; &divide; &micro;m &alpha; &beta; &le; &ge; &ne; &infin; &rarr; &euro;5 &pound;3 &eacute;tude &unknownentity;</p>"
  );
  for (const leaked of ["&copy;", "&mdash;", "&hellip;", "&rsquo;", "&reg;", "&trade;", "&deg;", "&alpha;", "&le;", "&euro;", "&eacute;"]) {
    assert.ok(!text.includes(leaked), `entity leaked verbatim: ${leaked} in ${text}`);
  }
  assert.ok(text.includes("©"), "copy sign missing");
  assert.ok(text.includes("…"), "ellipsis missing");
  assert.ok(text.includes("α"), "alpha missing");
  assert.ok(text.includes("&unknownentity;"), "unknown entity was mangled");
  assert.equal(extractHtmlText("<p>&amp;copy;</p>"), "&copy;", "double encoded entity decoded twice");
});

await test("M9 unclosed script style and chrome drop to the end of the file", () => {
  const script = extractHtmlText("<p>Real body text for the reader here.</p><script>var secret = trackEverything();");
  assert.ok(script.includes("Real body"), "body before unclosed script lost");
  assert.ok(!script.includes("trackEverything"), "unclosed script leaked as reading text");
  const style = extractHtmlText("<p>Real body text for the reader here.</p><style>.x{color:red}");
  assert.ok(!style.includes("color"), "unclosed style leaked as reading text");
  const nav = extractHtmlText("<p>Real body text for the reader here.</p><nav>menu links only");
  assert.ok(!nav.includes("menu links"), "unclosed nav leaked as reading text");
});

await test("M9 a self closing chrome tag does not swallow the body", () => {
  const text = extractHtmlText(
    "<p>Intro paragraph with enough text.</p><nav/><p>Real body that matters.</p><nav>menu links</nav><p>After text.</p>"
  );
  assert.ok(text.includes("Real body that matters."), `body swallowed: ${text}`);
  assert.ok(text.includes("After text."), "trailing body lost");
  assert.ok(!text.includes("menu links"), "paired nav chrome kept");
  const header = extractHtmlText('<header class="top"/><p>Body survives the header tag.</p>');
  assert.ok(header.includes("Body survives"), `self closing header swallowed body: ${header}`);
});

// L1 core: titles and numbered headings.
await test("L1 a joined title is capped and a wrapped title still joins", () => {
  const longPara = "lowercase continuation " + "word ".repeat(120);
  const t = docTitleOf("Results of the trial:\n" + longPara + "\n\nMore body.");
  assert.ok(t.length <= 121, `joined title uncapped at ${t.length} chars`);
  const wrapped = docTitleOf(
    "Brief exposure to urban green space restores directed attention:\na randomized crossover trial (excerpt)\n\nAbstract\n\nBody text follows here."
  );
  assert.equal(
    wrapped,
    "Brief exposure to urban green space restores directed attention: a randomized crossover trial (excerpt)",
    "a real wrapped title no longer joins"
  );
});

await test("L1 Abstract and bare DOI first lines are not titles", () => {
  assert.equal(
    docTitleOf("Abstract\n\nThe study found a clear effect in adults over time."),
    "The study found a clear effect in adults over time."
  );
  const doi = docTitleOf("10.1234/journal.2024.001\n\nA real title that is long enough\n\nBody text here.");
  assert.equal(doi, "A real title that is long enough", `bare DOI became the title: ${doi}`);
});

await test("L1 numbered headings with a dot are detected", () => {
  const heads = detectDocHeadings(
    "Intro text here.\n\n1. Methods and materials\n\nBody words.\n\n2.1. Results overview\n\nMore body."
  );
  assert.ok(heads.some((h) => h.title.includes("Methods and materials")),
    `numbered dot heading missed: ${JSON.stringify(heads)}`);
  assert.ok(heads.some((h) => h.title.includes("Results overview")),
    `subsection dot heading missed: ${JSON.stringify(heads)}`);
});

// L2: PDF gutter assignment and hyphen joins.
const pdfItem = (str, x, y, width) => ({ str, width, height: 10, transform: [1, 0, 0, 10, x, y] });

await test("L2 a gutter centered item is printed exactly once", () => {
  const items = [];
  for (let i = 0; i < 4; i++) {
    items.push(pdfItem("left line " + i, 0, 700 - i * 20, 285));
    items.push(pdfItem("right line " + i, 315, 700 - i * 20, 285));
  }
  items.push(pdfItem("CENTERWORD", 299.5, 690, 1));
  const text = pdfItemsToText(items);
  assert.equal((text.match(/CENTERWORD/g) || []).length, 1,
    `gutter item duplicated or lost: ${text.replace(/\n/g, " | ")}`);
});

await test("L2 hyphen joins keep compound words readable and still mend syllables", () => {
  const compound = pdfItemsToText([
    pdfItem("a well-", 0, 700, 200),
    pdfItem("known result follows here", 0, 686, 200),
  ]);
  assert.ok(compound.includes("well-known"), `compound joined into a nonword: ${compound}`);
  assert.ok(!compound.includes("wellknown"), "nonword still present");
  const syllable = pdfItemsToText([
    pdfItem("the atten-", 0, 700, 200),
    pdfItem("tion span was measured", 0, 686, 200),
  ]);
  assert.ok(syllable.includes("attention"), `syllable break no longer mends: ${syllable}`);
  const follow = pdfItemsToText([
    pdfItem("at follow-", 0, 700, 200),
    pdfItem("up visits were recorded", 0, 686, 200),
  ]);
  assert.ok(follow.includes("follow-up"), `follow up compound mangled: ${follow}`);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/**
 * Afternoon wave Dec 16 2026, lane E pins: desk reading order
 * parses ISO and epoch saved stamps through one parser with
 * garbage stamps reading as no stamp (hunter item 7, deskData
 * half), and inbox DOI linkify splits trailing sentence
 * punctuation off the resolver link while a balanced closing
 * bracket stays (hunter item 8).
 *
 * Run with: node tests/afternoon-desk-inbox-dec16.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const deskMem = new Map();
globalThis.localStorage = {
  getItem: (k) => (deskMem.has(k) ? deskMem.get(k) : null),
  setItem: (k, v) => { deskMem.set(k, String(v)); },
  removeItem: (k) => { deskMem.delete(k); },
};
const { buildDeskData } = await import("../src/desk/deskData.js");

const NOW = Date.now();
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();
function readingRow(saved) {
  deskMem.clear();
  const data = buildDeskData({ saved, history: [], collections: [] });
  return data.queue.find((q) => q.kind === "reading") || null;
}
function topTitle(saved) {
  const row = readingRow(saved);
  return row ? row.title : null;
}

console.log("\nDesk reading order parses ISO and epoch stamps together");
await test("a fresh ISO stamp outranks an older epoch stamp, and the reverse holds", () => {
  assert.equal(topTitle([
    { title: "Old ISO", savedAt: iso(NOW - 10 * DAY) },
    { title: "Fresh ISO", savedAt: iso(NOW - 1 * DAY) },
    { title: "Mid epoch", savedAt: NOW - 5 * DAY },
  ]), "Fresh ISO");
  assert.equal(topTitle([
    { title: "Old ISO", savedAt: iso(NOW - 10 * DAY) },
    { title: "Mid epoch", savedAt: NOW - 5 * DAY },
  ]), "Mid epoch", "the older ISO stamp does not jump the queue");
});
await test("ISO date only, numeric string epoch, and createdAt fallback all parse", () => {
  assert.equal(topTitle([
    { title: "Older epoch", savedAt: NOW - 5 * DAY },
    { title: "Date only", savedAt: iso(NOW - 1 * DAY).slice(0, 10) },
  ]), "Date only");
  assert.equal(topTitle([
    { title: "Older epoch", savedAt: NOW - 5 * DAY },
    { title: "Numeric string", savedAt: String(NOW - 1 * DAY) },
  ]), "Numeric string");
  assert.equal(topTitle([
    { title: "Older epoch", savedAt: NOW - 5 * DAY },
    { title: "Created ISO", createdAt: iso(NOW - 1 * DAY) },
  ]), "Created ISO");
});
await test("the reading row carried flag reads the parsed stamp", () => {
  const old = readingRow([{ title: "Old ISO", savedAt: iso(NOW - 2 * DAY) }]);
  assert.equal(old.carried, true, "an ISO stamp from before today reads as carried");
  const fresh = readingRow([{ title: "Fresh ISO", savedAt: iso(NOW) }]);
  assert.equal(fresh.carried, false, "an ISO stamp from today is not carried");
  const garbage = readingRow([{ title: "No stamp", savedAt: "garbage" }]);
  assert.equal(garbage.carried, false, "a garbage stamp claims no carried state");
});
await test("garbage stamps sort last and never poison the order", () => {
  const garbage = [
    { x: 1 }, [NOW + DAY], true, NaN, Infinity, -5, 0,
    "0", "-5", "garbage", "garbage 2026", "", null, undefined,
  ];
  for (const stamp of garbage) {
    assert.equal(topTitle([
      { title: "Garbage stamp", savedAt: stamp },
      { title: "Real epoch", savedAt: NOW - 30 * DAY },
    ]), "Real epoch", `stamp ${JSON.stringify(stamp)} outranked a real one`);
  }
});
await test("a garbage savedAt does not block a readable createdAt", () => {
  assert.equal(topTitle([
    { title: "Mid epoch", savedAt: NOW - 5 * DAY },
    { title: "Fresh created", savedAt: "garbage", createdAt: NOW - 1 * DAY },
  ]), "Fresh created");
  assert.equal(topTitle([
    { title: "Mid epoch", savedAt: NOW - 5 * DAY },
    { title: "Fresh created ISO", savedAt: { x: 1 }, createdAt: iso(NOW - 1 * DAY) },
  ]), "Fresh created ISO");
});
await test("a readable savedAt still wins over a newer createdAt", () => {
  assert.equal(topTitle([
    { title: "Saved old, created fresh", savedAt: NOW - 10 * DAY, createdAt: NOW },
    { title: "Mid epoch", savedAt: NOW - 5 * DAY },
  ]), "Mid epoch");
});
await test("the derivation row carried flag parses its stamp the same way", () => {
  const seed = (updatedAt) => {
    deskMem.clear();
    deskMem.set("cerebrum-derive-v1", JSON.stringify({
      doc: {
        id: "d1", title: "Steps", starter: false, done: false, updatedAt,
        steps: [], seedStatements: [], scars: [], disputes: [],
      },
      ladder: {},
    }));
    const data = buildDeskData({ saved: [], history: [], collections: [] });
    return data.queue.find((q) => q.kind === "derivation");
  };
  assert.equal(seed(iso(NOW - 2 * DAY)).carried, true, "an old ISO updatedAt reads as carried");
  assert.equal(seed(NOW - 2 * DAY).carried, true, "an old epoch updatedAt still reads as carried");
  assert.equal(seed("garbage").carried, false, "a garbage updatedAt claims no carried state");
  assert.equal(seed(0).carried, false, "a zero updatedAt claims no carried state");
});

/* Extract the real linkify declarations from inbox.jsx and run
   them against a stub React, the same pattern the other JSX
   pins use, so the shipped code is what runs. */
function extractInbox() {
  const src = readFileSync(join(root, "src/inbox.jsx"), "utf8");
  const ast = parse(src, { sourceType: "module", plugins: ["jsx"] });
  const wanted = ["MSG_LINK_RE", "splitLinkTrail", "renderLinkedText"];
  const chunks = [];
  for (const name of wanted) {
    let found = null;
    for (const node of ast.program.body) {
      const decl = node.type === "ExportNamedDeclaration" ? node.declaration : node;
      if (!decl) continue;
      if (decl.type === "FunctionDeclaration" && decl.id && decl.id.name === name) found = decl;
      if (decl.type === "VariableDeclaration" && decl.declarations.some((d) => d.id && d.id.name === name)) found = decl;
    }
    assert.ok(found, `${name} must be declared in src/inbox.jsx`);
    chunks.push(src.slice(found.start, found.end));
  }
  const React = {
    Fragment: "Fragment",
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  };
  const context = vm.createContext({ React, safeHref: (h) => h });
  vm.runInContext(
    transformSync(chunks.join("\n") + "\n;globalThis.__x = { renderLinkedText };", { loader: "jsx" }).code,
    context,
  );
  return context.__x.renderLinkedText;
}
const renderLinkedText = extractInbox();
function render(text) {
  const links = [];
  let rebuilt = "";
  const walk = (node) => {
    if (node == null) return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node === "string") { rebuilt += node; return; }
    if (node.type === "a") links.push({ href: node.props.href, label: node.children.join("") });
    (node.children || []).forEach(walk);
  };
  walk(renderLinkedText(text));
  assert.equal(rebuilt, text, "linkify lost or moved message text");
  return links;
}
const doiHref = (doi) => "https://doi.org/" + doi;

console.log("\nInbox DOI linkify splits trailing sentence punctuation");
await test("a bare DOI at the end of a sentence keeps the full stop out of the link", () => {
  assert.deepEqual(render("See 10.1234/abc. Next"),
    [{ href: doiHref("10.1234/abc"), label: "10.1234/abc" }]);
  for (const mark of [",", ";", ":", "?", "!"]) {
    assert.deepEqual(render(`See 10.1234/abc${mark} and more`),
      [{ href: doiHref("10.1234/abc"), label: "10.1234/abc" }],
      `trailing ${mark} stayed in the link`);
  }
});
await test("the doi prefix branch splits the same way, spaced or not", () => {
  assert.deepEqual(render("doi: 10.1234/abc, and more"),
    [{ href: doiHref("10.1234/abc"), label: "doi: 10.1234/abc" }]);
  assert.deepEqual(render("doi:10.1234/abc."),
    [{ href: doiHref("10.1234/abc"), label: "doi:10.1234/abc" }]);
  assert.deepEqual(render("(doi: 10.1234/abc)."),
    [{ href: doiHref("10.1234/abc"), label: "doi: 10.1234/abc" }]);
});
await test("brackets the sentence wrapped around a DOI move to the suffix", () => {
  assert.deepEqual(render("(10.1234/abc)."),
    [{ href: doiHref("10.1234/abc"), label: "10.1234/abc" }]);
  assert.deepEqual(render("[10.1234/abc], and more"),
    [{ href: doiHref("10.1234/abc"), label: "10.1234/abc" }]);
  assert.deepEqual(render("Read 10.1234/abc] today"),
    [{ href: doiHref("10.1234/abc"), label: "10.1234/abc" }]);
});
await test("a balanced closing bracket that belongs to the DOI stays in the link", () => {
  assert.deepEqual(render("Read 10.1234/abc(def) today"),
    [{ href: doiHref("10.1234/abc(def)"), label: "10.1234/abc(def)" }]);
  assert.deepEqual(render("Read 10.1234/abc(def). Next"),
    [{ href: doiHref("10.1234/abc(def)"), label: "10.1234/abc(def)" }]);
  assert.deepEqual(render("Read (10.1234/abc(def)) today"),
    [{ href: doiHref("10.1234/abc(def)"), label: "10.1234/abc(def)" }],
    "only the sentence bracket comes off a bracketed DOI");
  assert.deepEqual(render("Read 10.1234/abc[1]. Next"),
    [{ href: doiHref("10.1234/abc[1]"), label: "10.1234/abc[1]" }]);
  assert.deepEqual(render("Read 10.1234/abc{x} today"),
    [{ href: doiHref("10.1234/abc{x}"), label: "10.1234/abc{x}" }]);
});
await test("mixed tails split whole and a clean DOI is untouched", () => {
  assert.deepEqual(render("See 10.1234/abc)., and more"),
    [{ href: doiHref("10.1234/abc"), label: "10.1234/abc" }]);
  assert.deepEqual(render("The paper 10.1234/abc-def_2 is good"),
    [{ href: doiHref("10.1234/abc-def_2"), label: "10.1234/abc-def_2" }]);
  assert.deepEqual(render("no links here at all"), []);
});
await test("URL linkify keeps its old behavior and gains the balanced bracket care", () => {
  assert.deepEqual(render("See https://example.com/a. Next"),
    [{ href: "https://example.com/a", label: "https://example.com/a" }]);
  assert.deepEqual(render("See www.example.com/a, and more"),
    [{ href: "https://www.example.com/a", label: "www.example.com/a" }]);
  assert.deepEqual(render("(https://example.com/a)."),
    [{ href: "https://example.com/a", label: "https://example.com/a" }]);
  assert.deepEqual(render("See https://example.com/a(b). Next"),
    [{ href: "https://example.com/a(b)", label: "https://example.com/a(b)" }]);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

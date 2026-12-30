/**
 * Functionality wave Dec 30 2026, lane C surfaces.
 * Proven defects pinned here:
 * 1. Natural surface paths (/nova, /library, /settings and the rest of
 *    the hash views) answered 404 on direct load while /desk, /ask and
 *    /derive answered 200. The hash address still boots the same view.
 * 2. The Reader shelf byte budget helper existed but nothing called it,
 *    so eight full documents failed the whole localStorage write
 *    instead of evicting the oldest and naming it.
 * 3. Reader identifier intake stripped a balanced closing parenthesis
 *    from DOIs and treated arXiv and PubMed links as unreadable URLs.
 * 4. Diagram SVG export kept XML invalid control characters from a
 *    hostile label, producing a file no parser can open.
 * 5. Bench buttons sat under the 44px tap target and answering her
 *    question disabled the focused button, dropping keyboard focus.
 * Run with: node tests/function-surfaces-dec30-laneC.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failures.push(name); console.log(`  FAIL ${name}\n      ${e.message}`); }
}

const rc = await import(join(root, "src/routeClassify.js"));
const dr = await import(join(root, "src/docReader.js"));

await test("every hash view also answers at its plain path", () => {
  for (const [slug, view] of Object.entries(rc.HASH_VIEWS)) {
    assert.deepEqual(rc.classifyRoute("/" + slug), { kind: "app", view }, slug);
    assert.deepEqual(rc.classifyRoute("/" + slug + "/"), { kind: "app", view }, slug + "/");
    assert.equal(rc.viewFromHash("#view=" + slug), view, "hash still boots " + slug);
  }
  assert.deepEqual(rc.classifyRoute("/Nova"), { kind: "app", view: "learn" });
  assert.deepEqual(rc.classifyRoute("/LIBRARY"), { kind: "app", view: "library" });
  assert.deepEqual(rc.classifyRoute("/Settings"), { kind: "app", view: "settings" });
});

await test("profile handles and unknown paths keep their answers", () => {
  assert.deepEqual(rc.classifyRoute("/people/asmith"), { kind: "profile", handle: "asmith" });
  assert.deepEqual(rc.classifyRoute("/profile/asmith"), { kind: "profile", handle: "asmith" });
  assert.equal(rc.classifyRoute("/people/a b").kind, "notfound");
  assert.equal(rc.classifyRoute("/nope").kind, "notfound");
  assert.equal(rc.classifyRoute("/nova/extra").kind, "notfound");
});

await test("redirects carry a rewrite for every app slug", () => {
  const rules = readFileSync(join(root, "public/_redirects"), "utf8")
    .split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split(/\s+/));
  for (const slug of Object.keys(rc.APP_VIEWS).filter((s) => s && s !== "index")) {
    for (const source of ["/" + slug, "/" + slug + "/"]) {
      assert.ok(rules.some(([s, d, st]) => s === source && d === "/" && st === "200"),
        "missing rewrite " + source);
    }
  }
});

await test("a full shelf evicts by size, names it, and the save lands", () => {
  const limit = 2100000;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      if (String(v).length > limit) throw new Error("quota");
      store.set(k, String(v));
    },
    removeItem: (k) => store.delete(k),
  };
  const docs = {};
  for (let i = 0; i < 8; i++) {
    docs["fp" + i] = {
      title: "Doc " + i,
      text: "x".repeat(200000),
      docB: "y".repeat(200000),
      updatedAt: 1000 + i,
    };
  }
  let named = [];
  const ok = dr.saveDocStore({ docs, lastOpened: "fp7" }, (evicted) => { named = evicted; });
  assert.equal(ok, true, "save must land instead of failing whole");
  const saved = dr.loadDocStore();
  assert.ok(saved.docs.fp7, "the open document survives");
  assert.ok(!saved.docs.fp0, "the oldest document was evicted");
  assert.ok(named.length > 0, "evictions are reported to the caller");
  assert.equal(named[0].title, "Doc 0", "the eviction names the oldest first");
  assert.ok(dr.docEvictionNote(named).includes("Doc 0"));
  delete globalThis.localStorage;
});

await test("identifier intake keeps balanced DOI parentheses", () => {
  assert.equal(typeof dr.detectDocIdentifier, "function");
  assert.deepEqual(dr.detectDocIdentifier("10.1002/(SICI)1097-0134(1999)37:3"),
    { kind: "DOI", value: "10.1002/(SICI)1097-0134(1999)37:3" });
  assert.deepEqual(dr.detectDocIdentifier("https://doi.org/10.1016/S0140-6736(20)30183-5"),
    { kind: "DOI", value: "10.1016/S0140-6736(20)30183-5" });
  assert.deepEqual(dr.detectDocIdentifier("(see 10.1234/abc.2020)"),
    { kind: "DOI", value: "10.1234/abc.2020" });
});

await test("arXiv and PubMed links resolve as identifiers, plain links stay links", () => {
  assert.deepEqual(dr.detectDocIdentifier("https://arxiv.org/abs/2301.12345"),
    { kind: "arXiv ID", value: "2301.12345" });
  assert.deepEqual(dr.detectDocIdentifier("https://arxiv.org/pdf/2301.12345v2"),
    { kind: "arXiv ID", value: "2301.12345v2" });
  assert.deepEqual(dr.detectDocIdentifier("https://pubmed.ncbi.nlm.nih.gov/12345678/"),
    { kind: "PMID", value: "12345678" });
  assert.equal(dr.detectDocIdentifier("https://example.com/some/paper").kind, "URL");
});

await test("diagram SVG escape drops XML invalid characters", () => {
  const src = readFileSync(join(root, "src/flowcharts.jsx"), "utf8");
  const start = src.indexOf("function fcEsc");
  const end = src.indexOf("\n}", start);
  assert.ok(start >= 0 && end > start, "fcEsc found");
  const fcEsc = new Function(src.slice(start, end + 2) + "\nreturn fcEsc;")();
  const out = fcEsc("a\u0000b\u0008c\u000bd\u001fe<f>&\"g\"\ud800h");
  assert.ok(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(out), JSON.stringify(out));
  assert.ok(!out.includes("\ud800"), "lone surrogate dropped");
  assert.ok(out.includes("&lt;f&gt;") && out.includes("&amp;") && out.includes("&quot;g&quot;"));
});

await test("bench tap targets and focus survive answering", () => {
  const src = readFileSync(join(root, "src/FieldNotesView.jsx"), "utf8");
  assert.match(src, /const goldBtn = \{[^}]*minHeight: 44/);
  assert.match(src, /const quietBtn = \{[^}]*minHeight: 44/);
  assert.ok(!src.includes(" disabled={revealed}"), "answering must not disable the focused option");
  assert.ok(src.includes("aria-disabled={revealed}"));
});

await test("messages remove chip hit area and settings color input are reachable", () => {
  const inbox = readFileSync(join(root, "src/inbox.jsx"), "utf8");
  assert.ok(inbox.includes("inset: -10"),
    "group member remove chip keeps its full size invisible hit area");
  const settings = readFileSync(join(root, "src/settings.jsx"), "utf8");
  assert.ok(settings.includes('aria-label="Custom accent color"'));
});

await test("public quota copy matches the entitlement caps", async () => {
  const ent = await import(join(root, "functions/lib/proEntitlement.js"));
  assert.equal(ent.FREE_AI_ANSWERS_PER_QUOTA_PERIOD, 50);
  assert.equal(ent.FREE_DOC_READS_PER_QUOTA_PERIOD, 3);
  assert.equal(ent.FREE_FLOWCHARTS_PER_QUOTA_PERIOD, 1);
  assert.equal(ent.FREE_QUOTA_PERIOD_DAYS, 5);
  for (const file of ["src/marketingContent.js", "src/legalContent.js"]) {
    const copy = readFileSync(join(root, file), "utf8");
    assert.ok(copy.includes("50 AI answers every 5 days") || copy.includes("50 AI synthesized answers"), file);
    assert.ok(!/50 (AI )?(synthesized )?answers (per|a|every) month/.test(copy), file + " contradicts the period");
    assert.ok(!/correctness[^.]{0,60}(Pro only|paid)/i.test(copy), file + " paywalls correctness");
  }
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

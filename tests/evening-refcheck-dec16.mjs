/**
 * Evening Dec 16 lane C pins: items 7, 9, 12, 13.
 * Cache life by status, pasted line mismatch against Crossref meta,
 * legacy DOI extraction, submitted and truncated counts.
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok ${name}`); }
  catch (e) { failures.push(name); console.log(`  FAIL ${name}\n      ${e.message}`); }
}

const {
  extractDoiFromLine,
  parseReferenceLines,
  crossrefMeta,
  orderRefCheckResults,
  resolveReferenceChecks,
  CONCERN_TIERS,
} = await import(join(root, "functions/lib/refcheck.js"));

const SOIL_DOI = "10.1234/soil.fungi.2021";
const CLEAN_DOI = "10.7326/m18-2172";
const SOIL_META = {
  title: ["A study of soil fungi"],
  author: [{ family: "Lee", given: "Kim" }],
  issued: { "date-parts": [[2021]] },
  "container-title": ["Soil Biology"],
};
const CLEAN_META = {
  title: ["Measles, Mumps, Rubella Vaccination and Autism: A Nationwide Cohort Study"],
  author: [{ family: "Hviid", given: "Anders" }],
  issued: { "date-parts": [[2019, 3, 5]] },
  "container-title": ["Annals of Internal Medicine"],
};

function libFetch(works) {
  return async (url) => {
    if (url.includes("api.crossref.org/works/")) {
      const doi = decodeURIComponent(url.split("/works/")[1]).toLowerCase();
      if (works[doi]) return { status: 200, json: { message: works[doi] } };
      return { status: 404, json: null };
    }
    if (url.includes("api.openalex.org")) return { status: 200, json: { results: [] } };
    if (url.includes("europepmc")) return { status: 200, json: { resultList: { result: [] } } };
    return null;
  };
}

// Item 12: legacy extraction.
await test("item12 legacy SICI DOI keeps angle brackets between DOI characters", () => {
  assert.equal(
    extractDoiFromLine("Smith J. A legacy paper. 1999. doi:10.1002/(SICI)1097-0258(19991230)18:24<3275::AID-SIM393>3.0.CO;2-#"),
    "10.1002/(sici)1097-0258(19991230)18:24<3275::aid-sim393>3.0.co;2-#"
  );
  assert.equal(extractDoiFromLine("doi:10.1234/a<b>c."), "10.1234/a<b>c");
});

await test("item12 balanced trailing closing parenthesis kept, unbalanced trimmed", () => {
  assert.equal(extractDoiFromLine("A paper. doi:10.1234/foo(bar)."), "10.1234/foo(bar)");
  assert.equal(extractDoiFromLine("(see doi:10.1234/foo)"), "10.1234/foo");
  assert.equal(extractDoiFromLine("<https://doi.org/10.1234/foo>"), "10.1234/foo");
  assert.equal(extractDoiFromLine("Wakefield. doi:10.1016/S0140-6736(97)11096-0."), "10.1016/s0140-6736(97)11096-0");
});

// Item 9: mismatch contract.
await test("item9 plain title author and year disagreement is mismatch, never clean", async () => {
  const entries = parseReferenceLines(`Smith J. Vaccines cause autism in children. Lancet. 1998. doi:${SOIL_DOI}`);
  const [r] = await resolveReferenceChecks(entries, libFetch({ [SOIL_DOI]: SOIL_META }));
  assert.equal(r.resolves, true);
  assert.equal(r.status, "mismatch");
  assert.deepEqual(r.mismatch, ["title", "author", "year"]);
});

await test("item9 a line that names the paper it should stays clean with empty mismatch", async () => {
  const entries = parseReferenceLines(`Hviid A, et al. Measles, Mumps, Rubella Vaccination and Autism. Ann Intern Med. 2019. doi:${CLEAN_DOI}`);
  const [r] = await resolveReferenceChecks(entries, libFetch({ [CLEAN_DOI]: CLEAN_META }));
  assert.equal(r.status, "none");
  assert.deepEqual(r.mismatch, []);
});

await test("item9 a line with too little to compare stays as today", async () => {
  const entries = parseReferenceLines([CLEAN_DOI, `Hviid A. Ann Intern Med. doi:${CLEAN_DOI}`].join("\n"));
  // Duplicate DOI collapses in parsing, so resolve the short line directly too.
  const [bare] = await resolveReferenceChecks(entries, libFetch({ [CLEAN_DOI]: CLEAN_META }));
  assert.equal(bare.status, "none");
  assert.deepEqual(bare.mismatch, []);
  const [short] = await resolveReferenceChecks(
    [{ line: `Hviid A. Ann Intern Med. doi:${CLEAN_DOI}`, doi: CLEAN_DOI }],
    libFetch({ [CLEAN_DOI]: CLEAN_META })
  );
  assert.equal(short.status, "none");
  assert.deepEqual(short.mismatch, []);
});

await test("item9 conservative edges do not flag: year off by one, short title, extra year", async () => {
  const lines = [
    `Hviid A. Measles vaccination and autism. Ann Intern Med. 2018. doi:${CLEAN_DOI}`,
    `Hviid A. Measles vaccination and autism in a 2010 cohort. Ann Intern Med. 2019. doi:${CLEAN_DOI}`,
    `Lee, K. (2021). Soil fungi. Soil Biology. doi:${SOIL_DOI}`,
  ];
  for (const line of lines) {
    const doi = extractDoiFromLine(line);
    const [r] = await resolveReferenceChecks([{ line, doi }], libFetch({ [CLEAN_DOI]: CLEAN_META, [SOIL_DOI]: SOIL_META }));
    assert.equal(r.status, "none", line);
    assert.deepEqual(r.mismatch, [], line);
  }
  const particleMeta = { ...SOIL_META, author: [{ family: "van der Berg", given: "Jan" }] };
  const [particle] = await resolveReferenceChecks(
    [{ line: `van der Berg J. A study of soil fungi. Soil Biology. 2021. doi:${SOIL_DOI}`, doi: SOIL_DOI }],
    libFetch({ [SOIL_DOI]: particleMeta })
  );
  assert.equal(particle.status, "none");
  assert.deepEqual(particle.mismatch, []);
});

await test("item9 mismatch orders with unresolved, ahead of reported and clean", () => {
  assert.equal(CONCERN_TIERS.mismatch, CONCERN_TIERS.unresolved);
  const ordered = orderRefCheckResults([
    { status: "none", line: "clean" },
    { status: "reported", line: "reported" },
    { status: "mismatch", line: "mismatch" },
    { status: "retracted", line: "retracted" },
    { status: "unknown", line: "unknown" },
  ]);
  assert.deepEqual(ordered.map((r) => r.line), ["retracted", "mismatch", "reported", "clean", "unknown"]);
});

await test("item9 no issued date means no year, the record created date is not shown as one", () => {
  const meta = crossrefMeta({
    title: ["Undated work"],
    author: [{ family: "Lee", given: "Kim" }],
    created: { "date-parts": [[2024, 1, 2]] },
  });
  assert.equal(meta.year, null);
  assert.equal(crossrefMeta(CLEAN_META).year, 2019);
});

// Items 7 and 13: the real endpoint with a stubbed global fetch.
const { onRequest } = await import(join(root, "functions/api/refcheck.js"));
let crossrefCalls = 0;
let crossrefMode = "clean"; // clean | down | missing
const endpointWorks = {
  "10.1234/cache.unknown.1": CLEAN_META,
  "10.1234/cache.missing.1": CLEAN_META,
  "10.1234/cache.clean.1": CLEAN_META,
  "10.1234/cache.mismatch.1": SOIL_META,
};
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes("api.crossref.org/works/")) {
    crossrefCalls++;
    if (crossrefMode === "down") return new Response("down", { status: 503 });
    const doi = decodeURIComponent(u.split("/works/")[1]).toLowerCase();
    if (crossrefMode === "missing" || !endpointWorks[doi]) return new Response("no", { status: 404 });
    return new Response(JSON.stringify({ message: endpointWorks[doi] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (u.includes("api.openalex.org")) return new Response(JSON.stringify({ results: [] }), { status: 200 });
  if (u.includes("europepmc")) return new Response(JSON.stringify({ resultList: { result: [] } }), { status: 200 });
  return new Response("no", { status: 404 });
};

let ipSeq = 0;
async function postRefcheck(text) {
  ipSeq++;
  const request = new Request("https://askcerebrum.org/api/refcheck", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": `203.0.113.${ipSeq}` },
    body: JSON.stringify({ text }),
  });
  const res = await onRequest({ request, env: {} });
  assert.equal(res.status, 200);
  return res.json();
}

await test("item7 unknown is never cached, the retry reaches Crossref again", async () => {
  crossrefMode = "down";
  const before = crossrefCalls;
  const first = await postRefcheck("10.1234/cache.unknown.1");
  assert.equal(first.results[0].status, "unknown");
  assert.deepEqual(first.results[0].mismatch, []);
  crossrefMode = "clean";
  const second = await postRefcheck("10.1234/cache.unknown.1");
  assert.equal(second.results[0].status, "none");
  assert.equal(crossrefCalls, before + 2);
});

await test("item7 unresolved gets a short cache life, then is checked again", async () => {
  crossrefMode = "missing";
  const before = crossrefCalls;
  const first = await postRefcheck("10.1234/cache.missing.1");
  assert.equal(first.results[0].status, "unresolved");
  const again = await postRefcheck("10.1234/cache.missing.1");
  assert.equal(again.results[0].status, "unresolved");
  assert.equal(crossrefCalls, before + 1, "second check inside the short life is served from cache");
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 6 * 60 * 1000;
    crossrefMode = "clean";
    const later = await postRefcheck("10.1234/cache.missing.1");
    assert.equal(later.results[0].status, "none");
    assert.equal(crossrefCalls, before + 2, "after the short life the DOI is checked again");
  } finally { Date.now = realNow; }
});

await test("item7 clean keeps the day, mismatch is judged per line and cached short", async () => {
  crossrefMode = "clean";
  const before = crossrefCalls;
  const clean = await postRefcheck("Hviid A. Measles vaccination and autism. 2019. doi:10.1234/cache.clean.1");
  assert.equal(clean.results[0].status, "none");
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + 2 * 60 * 60 * 1000;
    const cleanAgain = await postRefcheck("Hviid A. Measles vaccination and autism. 2019. doi:10.1234/cache.clean.1");
    assert.equal(cleanAgain.results[0].status, "none");
    assert.equal(crossrefCalls, before + 1, "clean result still cached after two hours");
  } finally { Date.now = realNow; }

  const bad = await postRefcheck("Smith J. Vaccines cause autism in children. Lancet. 1998. doi:10.1234/cache.mismatch.1");
  assert.equal(bad.results[0].status, "mismatch");
  assert.deepEqual(bad.results[0].mismatch, ["title", "author", "year"]);
  assert.equal(bad.counts.mismatch, 1);
  const callsAfterBad = crossrefCalls;
  const goodSameDoi = await postRefcheck("Lee K. A study of soil fungi. Soil Biology. 2021. doi:10.1234/cache.mismatch.1");
  assert.equal(goodSameDoi.results[0].status, "none", "a cached DOI verdict must not leak one line mismatch onto another line");
  assert.deepEqual(goodSameDoi.results[0].mismatch, []);
  assert.equal(crossrefCalls, callsAfterBad, "served from cache inside the short life");
  try {
    Date.now = () => realNow() + 6 * 60 * 1000;
    const badLater = await postRefcheck("Smith J. Vaccines cause autism in children. Lancet. 1998. doi:10.1234/cache.mismatch.1");
    assert.equal(badLater.results[0].status, "mismatch");
    assert.equal(crossrefCalls, callsAfterBad + 1, "mismatch cache life is short");
  } finally { Date.now = realNow; }
});

await test("item13 endpoint returns submitted and truncated beside checked", async () => {
  crossrefMode = "clean";
  const lines = Array.from({ length: 65 }, (_, i) => `Reference number ${i + 1} with no identifier`);
  const body = await postRefcheck(lines.join("\n"));
  assert.equal(body.submitted, 65);
  assert.equal(body.checked, 60);
  assert.equal(body.truncated, 5);
  const small = await postRefcheck(["10.1234/cache.clean.1", "10.1234/cache.clean.1", "", "A line with no identifier"].join("\n"));
  assert.equal(small.submitted, 2, "submitted counts parsed entries after blank lines and duplicate DOIs collapse");
  assert.equal(small.checked, 2);
  assert.equal(small.truncated, 0);
});

console.log(`\nevening-refcheck-dec16: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

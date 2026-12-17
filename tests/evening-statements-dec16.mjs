/* Evening wave Dec 16, lane A pins. Items 5 (store cap stance
 * balance), 8 (canonical DOI rule in the statements copy), and 11
 * (conditional ingestion claim, claim stamp settle guard, atomic
 * store swap) from the afternoon claim hunt.
 *
 * Real module throughout. Ingestion runs against a real SQL store
 * (node:sqlite behind a D1 shaped adapter whose batch is one
 * transaction, matching D1 batch semantics) with the Semantic
 * Scholar fetch stubbed through ingestAnchor's fetchImpl seam.
 * Run with: node tests/evening-statements-dec16.mjs
 */

import { strict as assert } from "node:assert";
import { DatabaseSync } from "node:sqlite";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { normalizeDoi, shapeStatementRows, ingestAnchor, readStatements, STATEMENTS_PER_ANCHOR_CAP } =
  await import(join(root, "functions/lib/statements.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("ok   " + name);
  } catch (e) {
    failures.push(name);
    console.log("FAIL " + name + "\n     " + String((e && e.message) || e));
  }
}

/* ── Item 8: canonical DOI rule ─────────────────────────────── */

await test("doi: plain, prefix, and link forms normalize to one anchor", () => {
  assert.equal(normalizeDoi("  10.1038/Nature12373  "), "10.1038/nature12373");
  assert.equal(normalizeDoi("doi:10.1038/Nature12373"), "10.1038/nature12373");
  assert.equal(normalizeDoi("DOI: 10.1038/Nature12373"), "10.1038/nature12373");
  assert.equal(normalizeDoi("https://doi.org/10.1038/Nature12373"), "10.1038/nature12373");
  assert.equal(normalizeDoi("http://www.dx.doi.org/10.1038/Nature12373"), "10.1038/nature12373");
  assert.equal(normalizeDoi("https://www.doi.org/10.1038/Nature12373"), "10.1038/nature12373");
});

await test("doi: link query and fragment are cut, bare suffix keeps them", () => {
  assert.equal(normalizeDoi("https://doi.org/10.1234/abc?utm_source=chat"), "10.1234/abc");
  assert.equal(normalizeDoi("https://doi.org/10.1234/abc#abstract"), "10.1234/abc");
  assert.equal(normalizeDoi("https://doi.org/10.1234/abc?x=1#abstract"), "10.1234/abc");
  assert.equal(normalizeDoi("10.1002/abc;2-#"), "10.1002/abc;2-#");
});

await test("doi: percent decoding happens once, bad escapes fall back to raw", () => {
  assert.equal(normalizeDoi("https://doi.org/10.1002%2Fanie.202001234"), "10.1002/anie.202001234");
  assert.equal(normalizeDoi("https://doi.org/10.1234/abc%252Fdef"), "10.1234/abc%2fdef");
  assert.equal(normalizeDoi("10.1234/abc%zz"), "10.1234/abc%zz");
});

await test("doi: whitespace anywhere after the prefix rejects", () => {
  assert.equal(normalizeDoi("10.1234/abc Smith 2020"), null);
  assert.equal(normalizeDoi("10.1234/abc\nSmith 2020"), null);
  assert.equal(normalizeDoi("10.1234/abc%20Smith"), null);
  assert.equal(normalizeDoi("https://doi.org/10.1234/abc Smith"), null);
});

await test("doi: empty suffix after punctuation trimming rejects", () => {
  assert.equal(normalizeDoi("10.1234/."), null);
  assert.equal(normalizeDoi("10.1234/.."), null);
  assert.equal(normalizeDoi("10.1234/"), null);
  assert.equal(normalizeDoi("10.1234"), null);
  assert.equal(normalizeDoi("https://doi.org/10.1234/?x=1"), null);
  assert.equal(normalizeDoi("10.abc/xyz"), null);
  assert.equal(normalizeDoi("not a doi"), null);
  assert.equal(normalizeDoi(""), null);
  assert.equal(normalizeDoi(null), null);
});

await test("doi: trailing citation punctuation trims, balanced paren is kept", () => {
  assert.equal(normalizeDoi("10.1000/xyz-1."), "10.1000/xyz-1");
  assert.equal(normalizeDoi("10.1000/xyz-1,"), "10.1000/xyz-1");
  assert.equal(normalizeDoi("10.1000/abc(def)"), "10.1000/abc(def)");
  assert.equal(normalizeDoi("10.1000/abc(def)."), "10.1000/abc(def)");
  assert.equal(normalizeDoi("10.1000/abc(def))"), "10.1000/abc(def)");
  assert.equal(normalizeDoi("10.1000/abc)"), "10.1000/abc");
  assert.equal(normalizeDoi("10.1000/abc)."), "10.1000/abc");
  assert.equal(normalizeDoi("10.1000/abc]"), "10.1000/abc");
});

/* ── Item 5: store cap keeps stance balance ─────────────────── */

function edge(paperId, contexts, extra = {}) {
  return {
    contexts,
    intents: extra.intents || [],
    isInfluential: Boolean(extra.influential),
    citingPaper: {
      paperId,
      title: "A citing paper " + paperId,
      year: extra.year || 2020,
      externalIds: { DOI: "10.1000/citing-" + paperId },
    },
  };
}
const mention = (i, extra) => edge("m" + i, ["Smith (2020) reported the effect in cohort " + i + "."], { intents: ["background"], ...extra });
const support = (i, extra) => edge("s" + i, ["Our results confirm the earlier findings in cohort " + i + "."], { intents: ["result"], ...extra });
const contra = (i, extra) => edge("c" + i, ["We failed to replicate the effect reported by Smith in cohort " + i + "."], { intents: ["result"], ...extra });
const stanceCounts = (rows) => {
  const c = { supporting: 0, contradicting: 0, mentioning: 0 };
  for (const r of rows) c[r.stance]++;
  return c;
};

await test("cap: hunter repro keeps the lone older contradicting sentence", () => {
  const list = [];
  for (let i = 0; i < 130; i++) list.push(mention(i, { influential: true, year: 2025 }));
  list.push(contra(0, { year: 2015 }));
  const rows = shapeStatementRows("10.1000/anchor", { rows: list });
  assert.equal(rows.length, STATEMENTS_PER_ANCHOR_CAP);
  assert.deepEqual(stanceCounts(rows), { supporting: 0, contradicting: 1, mentioning: 119 });
});

await test("cap: plentiful stances share the cap evenly", () => {
  const list = [];
  for (let i = 0; i < 90; i++) list.push(mention(i, { influential: true, year: 2025 }));
  for (let i = 0; i < 90; i++) list.push(support(i, { year: 2024 }));
  for (let i = 0; i < 90; i++) list.push(contra(i, { year: 2023 }));
  const rows = shapeStatementRows("10.1000/anchor", { rows: list });
  assert.equal(rows.length, STATEMENTS_PER_ANCHOR_CAP);
  assert.deepEqual(stanceCounts(rows), { supporting: 40, contradicting: 40, mentioning: 40 });
});

await test("cap: scarce supporting and contradicting rows all survive, mentioning fills", () => {
  const list = [];
  for (let i = 0; i < 200; i++) list.push(mention(i, { influential: true, year: 2025 }));
  for (let i = 0; i < 3; i++) list.push(support(i, { year: 2010 }));
  for (let i = 0; i < 2; i++) list.push(contra(i, { year: 2009 }));
  const rows = shapeStatementRows("10.1000/anchor", { rows: list });
  assert.equal(rows.length, STATEMENTS_PER_ANCHOR_CAP);
  assert.deepEqual(stanceCounts(rows), { supporting: 3, contradicting: 2, mentioning: 115 });
});

await test("cap: kept rows still order influential first, then newest", () => {
  const rows = shapeStatementRows("10.1000/anchor", {
    rows: [mention(1, { year: 2025 }), contra(1, { influential: true, year: 2010 }), support(1, { year: 2024 })],
  });
  assert.equal(rows[0].citing_id, "c1");
  assert.equal(rows[1].citing_id, "m1");
});

/* ── Item 11: claim, stamp, atomic swap ─────────────────────── */

function makeDb() {
  const raw = new DatabaseSync(":memory:");
  raw.exec(
    "CREATE TABLE citation_statements (" +
    "anchor_doi TEXT NOT NULL, citing_id TEXT NOT NULL, ctx_idx INTEGER NOT NULL, " +
    "citing_doi TEXT, citing_title TEXT, citing_year INTEGER, " +
    "context TEXT NOT NULL, intents TEXT, influential INTEGER NOT NULL DEFAULT 0, " +
    "stance TEXT NOT NULL, section TEXT, " +
    "PRIMARY KEY (anchor_doi, citing_id, ctx_idx));" +
    "CREATE TABLE statement_ingest (" +
    "anchor_doi TEXT PRIMARY KEY, status TEXT NOT NULL, fetched_at INTEGER NOT NULL DEFAULT 0, " +
    "next_try INTEGER NOT NULL DEFAULT 0, citations_seen INTEGER NOT NULL DEFAULT 0, " +
    "statements_kept INTEGER NOT NULL DEFAULT 0, error TEXT);"
  );
  const calls = { standalone: [], batches: [] };
  let failNextBatch = false;
  const wrap = (sql) => {
    let args = [];
    const stmt = {
      sql,
      bind(...a) { args = a; return stmt; },
      async first() {
        const r = raw.prepare(sql).get(...args);
        return r === undefined ? null : r;
      },
      async all() { return { results: raw.prepare(sql).all(...args) }; },
      async run() {
        calls.standalone.push(sql);
        const info = raw.prepare(sql).run(...args);
        return { meta: { changes: Number(info.changes) } };
      },
      runInBatch() {
        const info = raw.prepare(sql).run(...args);
        return { meta: { changes: Number(info.changes) } };
      },
    };
    return stmt;
  };
  return {
    raw,
    calls,
    failNextBatch() { failNextBatch = true; },
    prepare: (sql) => wrap(sql),
    async exec(sql) { raw.exec(sql); },
    async batch(stmts) {
      calls.batches.push(stmts.map((s) => s.sql));
      raw.exec("BEGIN");
      try {
        const out = [];
        for (const s of stmts) {
          out.push(s.runInBatch());
          if (failNextBatch && /INSERT/i.test(s.sql)) {
            failNextBatch = false;
            throw new Error("simulated insert failure inside batch");
          }
        }
        raw.exec("COMMIT");
        return out;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

function citing(paperId, text) {
  return {
    contexts: [text],
    intents: ["result"],
    isInfluential: false,
    citingPaper: { paperId, title: "Citing paper " + paperId, year: 2024, externalIds: { DOI: "10.5555/" + paperId } },
  };
}
const SUPPORTING = { data: [citing("p1", "Our results confirm the earlier findings on sugar and activity in children.")] };
const CONTRADICTING = { data: [citing("p3", "We failed to replicate the effect reported by Smith in this cohort.")] };

function s2Fetch(payload, counter) {
  return async (url) => {
    if (String(url).includes("/citations?")) {
      if (counter) counter.n++;
      return { status: 200, ok: true, json: async () => payload };
    }
    return { status: 200, ok: true, json: async () => ({ citationCount: 4 }) };
  };
}
/* A fetch whose citations leg waits for release(), then answers. */
function gatedFetch(payload, counter) {
  let release;
  const gate = new Promise((r) => { release = r; });
  const fetchImpl = async (url) => {
    if (String(url).includes("/citations?")) {
      if (counter) counter.n++;
      await gate;
      if (payload && payload.httpStatus) return { status: payload.httpStatus, ok: false, json: async () => ({}) };
      return { status: 200, ok: true, json: async () => payload };
    }
    return { status: 200, ok: true, json: async () => ({ citationCount: 4 }) };
  };
  return { fetchImpl, release: () => release() };
}
const tick = () => new Promise((r) => setTimeout(r, 10));
const heldStances = async (env, doi) => {
  const read = await readStatements(env, [doi]);
  return read[doi];
};

await test("ingest: a fresh ready row is not reclaimed or refetched", async () => {
  const env = { DB: makeDb() };
  const doi = "10.1000/fresh.ready";
  const first = await ingestAnchor(env, doi, { fetchImpl: s2Fetch(SUPPORTING) });
  assert.equal(first.status, "ready");
  const counter = { n: 0 };
  const second = await ingestAnchor(env, doi, { fetchImpl: s2Fetch(CONTRADICTING, counter) });
  assert.equal(counter.n, 0, "second run fetched despite a fresh ready row");
  assert.equal(second.status, "ready");
  const held = await heldStances(env, doi);
  assert.deepEqual(held.counts, { supporting: 1, contradicting: 0, mentioning: 0 });
});

await test("ingest: a stale ready row is reclaimed and refreshes", async () => {
  const env = { DB: makeDb() };
  const doi = "10.1000/stale.ready";
  await ingestAnchor(env, doi, { fetchImpl: s2Fetch(SUPPORTING) });
  env.DB.raw.prepare("UPDATE statement_ingest SET fetched_at = ? WHERE anchor_doi = ?")
    .run(Date.now() - 31 * 24 * 3600 * 1000, doi);
  const second = await ingestAnchor(env, doi, { fetchImpl: s2Fetch(CONTRADICTING) });
  assert.equal(second.status, "ready");
  const held = await heldStances(env, doi);
  assert.deepEqual(held.counts, { supporting: 0, contradicting: 1, mentioning: 0 });
});

await test("ingest: force refreshes a fresh row but never steals a live claim", async () => {
  const env = { DB: makeDb() };
  const doi = "10.1000/force.ready";
  await ingestAnchor(env, doi, { fetchImpl: s2Fetch(SUPPORTING) });
  const forced = await ingestAnchor(env, doi, { fetchImpl: s2Fetch(CONTRADICTING), force: true });
  assert.equal(forced.status, "ready");
  const held = await heldStances(env, doi);
  assert.deepEqual(held.counts, { supporting: 0, contradicting: 1, mentioning: 0 });
});

await test("ingest race: a live claim refuses the second run outright", async () => {
  const env = { DB: makeDb() };
  const doi = "10.1000/race.live";
  const slow = gatedFetch(SUPPORTING);
  const runA = ingestAnchor(env, doi, { fetchImpl: slow.fetchImpl });
  await tick();
  const counter = { n: 0 };
  const runB = await ingestAnchor(env, doi, { fetchImpl: s2Fetch(CONTRADICTING, counter) });
  assert.equal(counter.n, 0, "second run fetched while the first claim was live");
  assert.equal(runB.status, "collecting");
  slow.release();
  const settledA = await runA;
  assert.equal(settledA.status, "ready");
  const held = await heldStances(env, doi);
  assert.deepEqual(held.counts, { supporting: 1, contradicting: 0, mentioning: 0 });
});

await test("ingest race: a stale claim reclaimed and settled cannot be overwritten by the slow run", async () => {
  const env = { DB: makeDb() };
  const doi = "10.1000/race.stale";
  const slow = gatedFetch(SUPPORTING);
  const runA = ingestAnchor(env, doi, { fetchImpl: slow.fetchImpl });
  await tick();
  /* The slow run stalls past the claim lease; a later run reclaims. */
  env.DB.raw.prepare("UPDATE statement_ingest SET fetched_at = ? WHERE anchor_doi = ?")
    .run(Date.now() - 6 * 60 * 1000, doi);
  const runB = await ingestAnchor(env, doi, { fetchImpl: s2Fetch(CONTRADICTING) });
  assert.equal(runB.status, "ready");
  slow.release();
  const settledA = await runA;
  assert.equal(settledA.status, "superseded");
  const held = await heldStances(env, doi);
  assert.equal(held.status, "ready");
  assert.deepEqual(held.counts, { supporting: 0, contradicting: 1, mentioning: 0 });
});

await test("ingest race: a superseded run cannot settle an error over the newer ready row", async () => {
  const env = { DB: makeDb() };
  const doi = "10.1000/race.error";
  const slow = gatedFetch({ httpStatus: 500 });
  const runA = ingestAnchor(env, doi, { fetchImpl: slow.fetchImpl });
  await tick();
  env.DB.raw.prepare("UPDATE statement_ingest SET fetched_at = ? WHERE anchor_doi = ?")
    .run(Date.now() - 6 * 60 * 1000, doi);
  const runB = await ingestAnchor(env, doi, { fetchImpl: s2Fetch(CONTRADICTING) });
  assert.equal(runB.status, "ready");
  slow.release();
  const settledA = await runA;
  assert.equal(settledA.status, "superseded");
  const held = await heldStances(env, doi);
  assert.equal(held.status, "ready");
  assert.deepEqual(held.counts, { supporting: 0, contradicting: 1, mentioning: 0 });
});

await test("ingest: delete, inserts, and ready update land in one batch", async () => {
  const env = { DB: makeDb() };
  const doi = "10.1000/batch.shape";
  await ingestAnchor(env, doi, { fetchImpl: s2Fetch(SUPPORTING) });
  const swap = env.DB.calls.batches.find((b) => b.some((sql) => /DELETE FROM citation_statements/i.test(sql)));
  assert.ok(swap, "no batch carries the delete");
  assert.ok(swap.some((sql) => /INSERT/i.test(sql) && /citation_statements/i.test(sql)), "inserts outside the delete batch");
  assert.ok(swap.some((sql) => /UPDATE statement_ingest/i.test(sql)), "ready update outside the delete batch");
  assert.ok(
    !env.DB.calls.standalone.some((sql) => /DELETE FROM citation_statements/i.test(sql)),
    "delete ran standalone"
  );
});

await test("ingest: a failed insert inside the swap leaves held rows serving", async () => {
  const env = { DB: makeDb() };
  const doi = "10.1000/batch.fail";
  await ingestAnchor(env, doi, { fetchImpl: s2Fetch(SUPPORTING) });
  env.DB.raw.prepare("UPDATE statement_ingest SET fetched_at = ? WHERE anchor_doi = ?")
    .run(Date.now() - 31 * 24 * 3600 * 1000, doi);
  env.DB.failNextBatch();
  const refresh = await ingestAnchor(env, doi, { fetchImpl: s2Fetch(CONTRADICTING) });
  assert.equal(refresh.status, "error");
  const held = await heldStances(env, doi);
  assert.deepEqual(held.counts, { supporting: 1, contradicting: 0, mentioning: 0 });
  assert.equal(held.items.length, 1);
});

console.log("\nevening-statements-dec16: " + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

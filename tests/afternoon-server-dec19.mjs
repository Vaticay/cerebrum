/**
 * Afternoon Dec 19 2026, lane A server search pins.
 * Closes laneD H1, M1, M2 server half, and L1.
 * Run with: node tests/afternoon-server-dec19.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const searchSrc = readFileSync(join(root, "functions/api/search.js"), "utf8");
const searchMod = await import(join(root, "functions/api/search.js"));
const { onRequest, isVentingConversational } = searchMod;

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  FAIL ${name}\n      ${e.message}`);
  }
}

// H1 router proof. Use the exported shipped router when it exists.
// On the unedited tree it does not, so extract the shipped pattern
// list from source exactly as laneD did and run those patterns.
function shippedRouter() {
  if (typeof searchMod.isConversationalQuery === "function") {
    return searchMod.isConversationalQuery;
  }
  const blockStart = searchSrc.indexOf("const CONVERSATIONAL_PATTERNS = [");
  assert.ok(blockStart !== -1, "no exported router and no shipped pattern list found");
  const blockEnd = searchSrc.indexOf("];", blockStart);
  const block = searchSrc.slice(blockStart, blockEnd);
  const patterns = [];
  for (const line of block.split("\n")) {
    const m = line.trim().match(/^\/(.*)\/,$/);
    if (m) patterns.push(new RegExp(m[1]));
  }
  assert.ok(patterns.length > 30, "extracted only " + patterns.length + " patterns");
  return (q) => {
    const small = String(q || "").toLowerCase()
      .replace(/[^a-z0-9\s?!,.']/g, "").replace(/\s+/g, " ").trim();
    return patterns.some((p) => p.test(small)) || isVentingConversational(small);
  };
}
const isConversational = shippedRouter();

console.log("\nH1 plain science questions fall through to retrieval");
const SCIENCE = [
  "How does this work in a cell membrane?",
  "How do you work out the p value for this test?",
  "What can you do about antibiotic resistance?",
  "What is this protein doing in the pathway?",
  "Help me understand photosynthesis",
  "Tell me about yourself and mitochondria",
  "Who made this vaccine?",
  "What is cerebrum in the brain?",
  "Hi, what causes a fever?",
  "Can you help me understand photosynthesis?",
  "What are you doing in the cell?",
  "Do you think vaccines work?",
  "Thanks, what causes antibiotic resistance?",
];
for (const q of SCIENCE) {
  await test("science not conversational: " + q, () => {
    assert.equal(isConversational(q), false, "routed to small talk, no papers would be searched");
  });
}

console.log("\nH1 genuine small talk stays conversational");
const SMALL_TALK = [
  "who are you",
  "what can you do",
  "how do you work",
  "tell me about yourself",
  "help me",
  "hi",
  "how does this work",
  "what is this",
  "who made you and why",
  "thanks",
  "how are you",
  "tell me a joke",
  "tell me a joke about axolotls",
  "what are your features",
  "can you help me",
  "i feel sad today",
  "good morning",
  "bye",
  "are you sentient",
  "what model do you use",
  "cerebrum vs chatgpt",
  "do you like science",
  "whats your favorite animal",
  "recommend a book about evolution",
  "write a poem about mitochondria",
  "help",
  "how do i use this",
];
for (const q of SMALL_TALK) {
  await test("small talk conversational: " + q, () => {
    assert.equal(isConversational(q), true, "genuine small talk fell through to retrieval");
  });
}

console.log("\nM1 persona fact sheet matches the shipped product");
const personaStart = searchSrc.indexOf("const CEREBRUM_PERSONA");
const personaEnd = searchSrc.indexOf("async function answerConversationally", personaStart);
assert.ok(personaStart !== -1 && personaEnd > personaStart, "persona block not found");
const persona = searchSrc.slice(personaStart, personaEnd);
await test("persona drops the no account, no paywall, no subscription claim", () => {
  assert.ok(!/no account system/i.test(persona), "still claims no account system");
  assert.ok(!/no paywall/i.test(persona), "still claims no paywall");
  assert.ok(!/no subscription/i.test(persona), "still claims no subscription");
});
await test("persona drops the cannot access URLs claim", () => {
  assert.ok(!/cannot browse the web, access URLs/i.test(persona), "still claims it cannot access URLs");
});
await test("persona drops the builder age and town line", () => {
  assert.ok(!/Knoxville/i.test(persona), "town still in persona");
  assert.ok(!/21.year.old/i.test(persona), "age still in persona");
});
await test("persona states free use, optional account, and the 50 in 5 days allowance", () => {
  assert.match(persona, /searching needs no account/i);
  assert.match(persona, /account is optional/i);
  assert.match(persona, /50 AI answers every 5 days/);
});
await test("persona states Lite and Pro exist", () => {
  assert.match(persona, /\bLite\b/);
  assert.match(persona, /\bPro\b/);
});
await test("persona states pasted DOI and paper links resolve", () => {
  assert.match(persona, /pasted DOI/i);
  assert.match(persona, /paper link/i);
  assert.match(persona, /resolve/i);
});
await test("persona states searching and reading papers keep working", () => {
  assert.match(persona, /searching and reading papers keep working/i);
});
await test("persona copy carries no dash characters", () => {
  const dash = persona.match(/[-–—]/);
  assert.equal(dash, null, "dash character in persona copy");
});

// Fake D1 that counts the two writes these pins care about: rate
// limit bucket writes and AI answer metering writes. Everything
// else answers the smallest shape the handler paths read.
function fakeDb({ usage = 0 } = {}) {
  const state = { rateWrites: 0, meterWrites: 0, usage, rateCounts: new Map() };
  const stmt = (sql) => {
    const s = {
      sql,
      args: [],
      bind(...args) { s.args = args; return s; },
      first: async () => {
        if (/search_slots/.test(sql)) return { n: 1 };
        if (/SELECT ai_answers FROM pro_usage/.test(sql)) return { ai_answers: state.usage };
        if (/SELECT count FROM rate_limits/.test(sql)) {
          return { count: state.rateCounts.get(s.args[0]) || 0 };
        }
        return null;
      },
      all: async () => {
        if (/sqlite_master/.test(sql)) {
          return { results: [
            { name: "pro_usage", sql: "CREATE TABLE pro_usage (user_id TEXT, month TEXT, ai_answers INTEGER, doc_reads INTEGER, flowcharts INTEGER)" },
            { name: "stripe_events", sql: "CREATE TABLE stripe_events (event_id TEXT)" },
            { name: "student_verifications", sql: "CREATE TABLE student_verifications (id TEXT)" },
          ] };
        }
        return { results: [] };
      },
      run: async () => {
        if (/INSERT INTO rate_limits/.test(sql)) {
          state.rateWrites++;
          state.rateCounts.set(s.args[0], (state.rateCounts.get(s.args[0]) || 0) + 1);
        }
        if (/INSERT INTO pro_usage/.test(sql)) {
          state.meterWrites++;
          state.usage++;
        }
        return { success: true, meta: { changes: 1 } };
      },
    };
    return s;
  };
  const db = {
    prepare: (sql) => stmt(sql),
    batch: async (arr) => {
      const out = [];
      for (const s of arr || []) {
        if (/SELECT count FROM rate_limits/.test(s.sql)) {
          out.push({ success: true, results: [{ count: state.rateCounts.get(s.args[0]) || 0 }] });
        } else {
          out.push(await s.run());
        }
      }
      return out;
    },
    exec: async () => ({ results: [] }),
  };
  return { db, state };
}

let ipSeq = 0;
function searchRequest(body, { stream = false, raw = null } = {}) {
  ipSeq++;
  const url = "https://askcerebrum.org/api/search" + (stream ? "?stream=1" : "");
  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://askcerebrum.org",
      "CF-Connecting-IP": "203.0.113." + ipSeq,
    },
    body: raw !== null ? raw : JSON.stringify(body),
  });
}
const PREVIOUS = [
  { role: "user", content: "Explain photosynthesis." },
  { role: "assistant", content: "Plants turn light into sugar [1].",
    sources: [{ title: "A paper", url: "https://example.org/a" }] },
];
function aiEnv(db, reply = "A brief summary [1].") {
  let calls = 0;
  const env = { DB: db, AI: { run: async () => { calls++; return { response: reply }; } } };
  return { env, calls: () => calls };
}

const savedFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new Error("unexpected network in lane A pins"); };
try {
  console.log("\nM2 garbage requests do not spend the rate limit bucket");
  await test("malformed JSON returns 400 and writes no rate limit count", async () => {
    const { db, state } = fakeDb();
    const { env } = aiEnv(db);
    const res = await onRequest({ request: searchRequest(null, { raw: "{nope" }), env, waitUntil: () => {} });
    assert.equal(res.status, 400);
    assert.equal(state.rateWrites, 0, "malformed body spent " + state.rateWrites + " rate limit counts");
  });
  await test("empty body returns 400 and writes no rate limit count", async () => {
    const { db, state } = fakeDb();
    const { env } = aiEnv(db);
    const res = await onRequest({ request: searchRequest({}), env, waitUntil: () => {} });
    assert.equal(res.status, 400);
    const j = await res.json();
    assert.equal(j.error, "No query provided.");
    assert.equal(state.rateWrites, 0, "empty body spent " + state.rateWrites + " rate limit counts");
  });
  await test("blank query returns 400 and writes no rate limit count", async () => {
    const { db, state } = fakeDb();
    const { env } = aiEnv(db);
    const res = await onRequest({ request: searchRequest({ query: "   " }), env, waitUntil: () => {} });
    assert.equal(res.status, 400);
    assert.equal(state.rateWrites, 0, "blank query spent " + state.rateWrites + " rate limit counts");
  });
  await test("oversize body returns 413 and writes no rate limit count", async () => {
    const { db, state } = fakeDb();
    const { env } = aiEnv(db);
    const raw = JSON.stringify({ query: "x".repeat(4 * 1024 * 1024 + 100) });
    const res = await onRequest({ request: searchRequest(null, { raw }), env, waitUntil: () => {} });
    assert.equal(res.status, 413);
    assert.equal(state.rateWrites, 0, "oversize body spent " + state.rateWrites + " rate limit counts");
  });
  await test("stream malformed body returns 400 before the stream and writes no count", async () => {
    const { db, state } = fakeDb();
    const { env } = aiEnv(db);
    const res = await onRequest({ request: searchRequest(null, { raw: "{nope", stream: true }), env, waitUntil: () => {} });
    assert.equal(res.status, 400, "stream garbage did not get the plain 400");
    assert.equal(state.rateWrites, 0, "stream garbage spent " + state.rateWrites + " rate limit counts");
  });
  await test("valid stream request still streams and spends the bucket once", async () => {
    const { db, state } = fakeDb();
    const { env } = aiEnv(db);
    const res = await onRequest({
      request: searchRequest({ query: "summarize this", history: PREVIOUS }, { stream: true }),
      env, waitUntil: () => {},
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("Content-Type") || "", /text\/event-stream/);
    const text = await res.text();
    assert.match(text, /A brief summary/);
    assert.equal(state.rateWrites, 2, "valid stream spent " + state.rateWrites + " rate limit counts");
  });
  await test("valid requests still spend the bucket and burst still 429s with Retry After", async () => {
    const { db, state } = fakeDb();
    const { env } = aiEnv(db);
    ipSeq++;
    const ip = "198.51.100." + ipSeq;
    const mk = () => new Request("https://askcerebrum.org/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://askcerebrum.org", "CF-Connecting-IP": ip },
      body: JSON.stringify({ query: "summarize this", history: PREVIOUS }),
    });
    let last = null;
    for (let i = 0; i < 7; i++) {
      last = await onRequest({ request: mk(), env, waitUntil: () => {} });
      if (i < 6) assert.equal(last.status, 200, "valid request " + (i + 1) + " status " + last.status);
    }
    assert.ok(state.rateWrites >= 12, "valid requests did not spend both buckets, writes " + state.rateWrites);
    assert.equal(last.status, 429, "seventh burst request was not limited");
    assert.ok(last.headers.get("Retry-After"), "429 carries no Retry After header");
    const j = await last.json();
    assert.match(String(j.error || ""), /limit/i);
  });

  console.log("\nL1 first summarize this does not spend a free AI answer");
  await test("summarize this with no prior turn meters nothing", async () => {
    const { db, state } = fakeDb();
    const { env, calls } = aiEnv(db);
    const res = await onRequest({
      request: searchRequest({ query: "summarize this", history: [] }),
      env, waitUntil: () => {},
    });
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.match(String(j.answer || ""), /ask a question first/i);
    assert.equal(calls(), 0, "model ran with nothing to summarize");
    assert.equal(state.meterWrites, 0, "canned refusal spent a free AI answer");
  });
  await test("summarize this with no prior turn meters nothing even at the cap", async () => {
    const { db, state } = fakeDb({ usage: 50 });
    const { env } = aiEnv(db);
    const res = await onRequest({
      request: searchRequest({ query: "summarize this", history: [] }),
      env, waitUntil: () => {},
    });
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.match(String(j.answer || ""), /ask a question first/i,
      "capped caller got the cap message for a canned reply that burns nothing");
    assert.equal(state.meterWrites, 0, "canned refusal spent a free AI answer at the cap");
  });
  await test("summarize with a prior answer and real model text meters once", async () => {
    const { db, state } = fakeDb();
    const { env, calls } = aiEnv(db);
    const res = await onRequest({
      request: searchRequest({ query: "summarize this", history: PREVIOUS }),
      env, waitUntil: () => {},
    });
    assert.equal(res.status, 200);
    const j = await res.json();
    assert.equal(j.answer, "A brief summary [1].");
    assert.equal(calls(), 1);
    assert.equal(state.meterWrites, 1, "real summary did not meter exactly once");
    assert.equal(j.aiQuota && j.aiQuota.used, 1);
  });
  await test("summarize with a prior answer but no model text meters nothing", async () => {
    const { db, state } = fakeDb();
    const env = { DB: db };
    const res = await onRequest({
      request: searchRequest({ query: "summarize this", history: PREVIOUS }),
      env, waitUntil: () => {},
    });
    assert.equal(res.status, 503);
    assert.equal(state.meterWrites, 0, "failed summary spent a free AI answer");
  });
} finally {
  globalThis.fetch = savedFetch;
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.log("failed: " + failures.join(" | "));
  process.exit(1);
}

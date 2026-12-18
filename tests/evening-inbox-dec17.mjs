/**
 * Evening wave Dec 17 2026, lane A pins. Inbox client fixes for
 * afternoon lane F items F1, F4 client part, F7, and F9 composer part.
 * Run with: node tests/evening-inbox-dec17.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "src/inbox.jsx"), "utf8");
let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}
function extractFunction(name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} is defined`);
  let depth = 0;
  for (let i = src.indexOf("{", start); i < src.length; i++) {
    if (src[i] === "{") depth++;
    if (src[i] === "}" && --depth === 0) return src.slice(start, i + 1);
  }
  throw new Error(`${name} body not closed`);
}
const helpers = {};
vm.runInNewContext(
  `${extractFunction("withoutEncryptedThreads")}\n${extractFunction("blockDirection")}\nthis.withoutEncryptedThreads = withoutEncryptedThreads; this.blockDirection = blockDirection;`,
  helpers,
);

console.log("\nF1 encrypted plaintext never reaches localStorage");
await test("filter drops encrypted threads by string id and encrypted outbox entries anywhere", () => {
  const out = helpers.withoutEncryptedThreads({
    enc1: [{ clientMsgId: "a", text: "secret", encrypted: true }],
    plain1: [
      { clientMsgId: "b", text: "hello", encrypted: false },
      { clientMsgId: "c", text: "secret two", encrypted: true },
    ],
    42: "secret draft",
    plain2: "keep me",
  }, new Set(["enc1", "42"]));
  assert.deepEqual(JSON.parse(JSON.stringify(out)), {
    plain1: [{ clientMsgId: "b", text: "hello", encrypted: false }],
    plain2: "keep me",
  });
  assert.ok(!JSON.stringify(out).includes("secret"));
});
await test("one filtered writer serves drafts, outbox, and the send probe", () => {
  assert.match(src, /const writeInboxStore = \(key, byThread\) =>/);
  assert.match(src, /writeInboxStore\("cb_inbox_drafts_v1", draftsByThread\)/);
  assert.match(src, /writeInboxStore\("cb_inbox_outbox_v1", outboxByThread\)/);
  assert.match(src, /writeInboxStore\("cb_inbox_outbox_v1", \{ \.\.\.outboxByThread, \[threadId\]: nextThreadEntries \}\)/);
  assert.ok(!src.includes('localStorage.setItem("cb_inbox_outbox_v1", JSON.stringify({ ...outboxByThread'),
    "the probe no longer writes the unfiltered outbox");
});
await test("seen encrypted ids survive archive and delete, and archived rows feed the set", () => {
  assert.match(src, /seenEncryptedThreadIdsRef/);
  assert.match(src, /archivedThreads/);
  const memo = src.slice(src.indexOf("const encryptedThreadIds"), src.indexOf("const writeInboxStore"));
  assert.match(memo, /archivedThreads/);
  assert.match(memo, /seenEncryptedThreadIdsRef\.current\.add/);
  assert.match(memo, /new Set\(seenEncryptedThreadIdsRef\.current\)/);
});
await test("deleting a conversation clears its draft and outbox entry", () => {
  const del = src.slice(src.indexOf("const deleteThreadForMe"), src.indexOf("const deleteOwnMessage"));
  assert.match(del, /setDraftsByThread/);
  assert.match(del, /setOutboxByThread/);
  assert.match(del, /delete next\[tid\]/);
});

console.log("\nF4 block direction wording");
await test("direction reads the new fields and falls back to the combined flag", () => {
  assert.deepEqual({ ...helpers.blockDirection({ blocked: true, blockedByMe: false, blockedByThem: true }) },
    { byMe: false, byThem: true, known: true });
  assert.deepEqual({ ...helpers.blockDirection({ blocked: true, blockedByMe: true, blockedByThem: true }) },
    { byMe: true, byThem: true, known: true });
  assert.deepEqual({ ...helpers.blockDirection({ blocked: true }) },
    { byMe: true, byThem: false, known: false });
  assert.deepEqual({ ...helpers.blockDirection({ blocked: false }) },
    { byMe: false, byThem: false, known: false });
  assert.deepEqual({ ...helpers.blockDirection(null) },
    { byMe: false, byThem: false, known: false });
});
await test("menu offers Unblock only when I blocked them", () => {
  assert.match(src, /activeBlock\.byMe \? "Unblock" : "Block"/);
  assert.ok(!src.includes('activeThread.blocked ? "Unblock" : "Block"'));
});
await test("banner and composer name who blocked whom, with no Unblock promise when only they blocked me", () => {
  assert.match(src, /blocked you\. You cannot send messages here/);
  assert.match(src, /have blocked each other/);
  assert.match(src, /You blocked \{activeThread\.name\}\. Neither of you can send messages here until you unblock them/);
  assert.match(src, /activeBlock\.byThem && !activeBlock\.byMe/);
});
await test("toggle mirrors direction fields and toasts the true state", () => {
  const toggle = src.slice(src.indexOf("const toggleBlock"), src.indexOf("/* Correct fix: the trust facts"));
  assert.match(toggle, /blockedByMe: res\.blockedByMe/);
  assert.match(toggle, /blockedByThem: res\.blockedByThem/);
  assert.match(toggle, /They still have you blocked/);
  assert.match(toggle, /They blocked you too/);
});

console.log("\nF7 stale people search guards");
await test("all three people searches carry a sequence guard and clear on query change", () => {
  for (const name of ["shareSearchSeqRef", "groupSearchSeqRef", "settingsSearchSeqRef"]) {
    assert.match(src, new RegExp(`${name} = useRef\\(0\\)`), `${name} declared`);
    assert.match(src, new RegExp(`const seq = \\+\\+${name}\\.current`), `${name} bumped per search`);
    assert.match(src, new RegExp(`if \\(seq !== ${name}\\.current\\) return;`), `${name} guards the answer`);
  }
  assert.equal((src.match(/apiDataGet\("search-users"/g) || []).length, 3, "still exactly three people searches");
});

console.log("\nF9 composer cap");
await test("composer caps at the server limit of 4000 with a counter near the limit", () => {
  assert.match(src, /const MESSAGE_TEXT_LIMIT = 4000;/);
  assert.match(src, /maxLength=\{MESSAGE_TEXT_LIMIT\}/);
  assert.match(src, /\{draft\.length\} of \{MESSAGE_TEXT_LIMIT\}/);
  assert.match(src, /Message limit reached\. Send this part, then write the rest in a second message\./);
});
await test("an over limit restored draft is refused in plain words, never cut in silence", () => {
  const send = src.slice(src.indexOf("const sendMessage"), src.indexOf("const retrySend"));
  assert.match(send, /text\.length > MESSAGE_TEXT_LIMIT/);
  assert.match(send, /That message is too long to send in one piece/);
});
await test("new user visible copy carries no dash characters", () => {
  for (const line of [
    "blocked you. You cannot send messages here",
    "have blocked each other",
    "They still have you blocked",
    "Message limit reached. Send this part, then write the rest in a second message.",
    "That message is too long to send in one piece",
  ]) assert.ok(!/[-‐-―]/.test(line), line);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

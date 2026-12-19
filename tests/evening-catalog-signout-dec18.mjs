/**
 * Evening wave Dec 18 2026, lane B pins: afternoon lane D items
 * M1, M5, L1.
 *
 * M1: the public catalog list must not hand guests or other users
 *     full creator emails. Everyone sees the display name (the part
 *     before the at sign); only the creator themselves and the
 *     founder get the full address, so the LearnView owner filter
 *     (createdBy equals access email, or founder) keeps working
 *     with no client change.
 * M5: sign out and account deletion deliberately keep Nova and
 *     Bench progress in this browser (no sync exists to restore
 *     it), so the sign out row and the deletion dialog must say
 *     plainly that Nova progress stays on this browser.
 * L1: Clear everything must remove the Nova last visit stamp and
 *     the egg store, and a refused clear must name what Nova
 *     remembers about visits. The egg session key lives in
 *     sessionStorage and holds only a random per tab id, so it is
 *     not part of the localStorage clear.
 *
 * Real cortex handler against a stub database with real JWT
 * sessions, real exported clear functions extracted from
 * settings.jsx, source shape only for the copy.
 *
 * Run with: node tests/evening-catalog-signout-dec18.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { parse } from "@babel/parser";
import { transformSync } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const settingsSrc = readFileSync(join(root, "src/settings.jsx"), "utf8");
const cortex = await import(join(root, "functions/api/cortex.js"));
const { signJWT } = await import(join(root, "functions/lib/authHelpers.js"));

const failures = [];
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push(name); console.log("FAIL " + name + "\n     " + String((e && e.message) || e)); }
}
function group(name) { console.log("\n" + name); }
const noDashes = (s) => !/[-–—]/.test(s);

// ── M1 harness ──────────────────────────────────────────────────────
const FOUNDER = "founder@example.com";
const CREATOR_A = "ada.creator@example.com";
const CREATOR_B = "ben.creator@example.com";
const OTHER = "other.person@example.com";
const USERS = {
  u_founder: { id: "u_founder", email: FOUNDER },
  u_a: { id: "u_a", email: CREATOR_A },
  u_b: { id: "u_b", email: CREATOR_B },
  u_other: { id: "u_other", email: OTHER },
};
const ROWS = [
  { id: "cat_1", title: "Hearts", category: "Body", query: "hearts", blurb: "", created_by: CREATOR_A, created_at: 2 },
  { id: "cat_2", title: "Stars", category: "Space", query: "stars", blurb: "", created_by: CREATOR_B, created_at: 1 },
];

function makeEnv() {
  const DB = {
    exec: async () => ({}),
    prepare: (sql) => ({
      bind: (...args) => ({
        run: async () => ({ meta: { changes: 1 } }),
        first: async () => {
          if (sql.includes("FROM session_epochs")) return null;
          if (sql.includes("FROM users")) return USERS[args[0]] || null;
          return null;
        },
        all: async () => ({ results: sql.includes("cortex_catalog") ? ROWS : [] }),
      }),
      run: async () => ({ meta: { changes: 1 } }),
      first: async () => null,
      all: async () => ({ results: sql.includes("cortex_catalog") ? ROWS : [] }),
    }),
  };
  return { DB, JWT_SECRET: "test-secret", FOUNDER_EMAIL: FOUNDER };
}

async function catalogList(userId, method = "GET") {
  const env = makeEnv();
  const headers = { Origin: "https://askcerebrum.org", "Sec-Fetch-Site": "same-origin" };
  if (userId) {
    const token = await signJWT({ sub: userId, email: USERS[userId].email, epoch: 0 }, env);
    headers.Cookie = "cb_sess=" + token;
  }
  const init = { method, headers };
  if (method === "POST") {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify({ action: "catalog-list" });
  }
  const res = await cortex.onRequest({
    request: new Request("https://askcerebrum.org/api/cortex", init),
    env,
  });
  const text = await res.text();
  return { status: res.status, text, body: JSON.parse(text) };
}

const byId = (entries, id) => entries.find((e) => e.id === id);
// The LearnView owner filter, verbatim shape: founder or own email.
const ownerVisible = (entries, email, isFounder) =>
  entries.filter((e) => isFounder || e.createdBy === email);

group("M1 catalog list creator email privacy");

await test("guest GET sees display names only, no full creator email anywhere", async () => {
  const r = await catalogList(null);
  assert.equal(r.status, 200);
  assert.equal(r.body.entries.length, 2);
  assert.equal(byId(r.body.entries, "cat_1").createdBy, "ada.creator");
  assert.equal(byId(r.body.entries, "cat_2").createdBy, "ben.creator");
  assert.ok(!r.text.includes(CREATOR_A), "guest body carries creator A full email");
  assert.ok(!r.text.includes(CREATOR_B), "guest body carries creator B full email");
  assert.ok(!r.text.includes("@example.com"), "guest body carries an email domain");
});

await test("guest POST catalog-list sees display names only", async () => {
  const r = await catalogList(null, "POST");
  assert.equal(r.status, 200);
  assert.equal(byId(r.body.entries, "cat_1").createdBy, "ada.creator");
  assert.ok(!r.text.includes("@example.com"), "guest POST body carries an email domain");
});

await test("other signed in user sees display names only", async () => {
  const r = await catalogList("u_other");
  assert.equal(r.status, 200);
  assert.equal(byId(r.body.entries, "cat_1").createdBy, "ada.creator");
  assert.equal(byId(r.body.entries, "cat_2").createdBy, "ben.creator");
  assert.ok(!r.text.includes(CREATOR_A) && !r.text.includes(CREATOR_B),
    "other user body carries a full creator email");
  assert.equal(ownerVisible(r.body.entries, OTHER, false).length, 0);
});

await test("creator sees own full address and display name for everyone else", async () => {
  const r = await catalogList("u_a");
  assert.equal(r.status, 200);
  assert.equal(byId(r.body.entries, "cat_1").createdBy, CREATOR_A);
  assert.equal(byId(r.body.entries, "cat_2").createdBy, "ben.creator");
  assert.ok(!r.text.includes(CREATOR_B), "creator A body carries creator B full email");
  // The unmodified LearnView filter finds exactly her own entry.
  const mine = ownerVisible(r.body.entries, CREATOR_A, false);
  assert.equal(mine.length, 1);
  assert.equal(mine[0].id, "cat_1");
  // The display split the catalog card renders still reads right.
  assert.equal(String(byId(r.body.entries, "cat_1").createdBy).split("@")[0], "ada.creator");
  assert.equal(String(byId(r.body.entries, "cat_2").createdBy).split("@")[0], "ben.creator");
});

await test("founder sees full addresses and the owner filter shows all", async () => {
  const r = await catalogList("u_founder");
  assert.equal(r.status, 200);
  assert.equal(byId(r.body.entries, "cat_1").createdBy, CREATOR_A);
  assert.equal(byId(r.body.entries, "cat_2").createdBy, CREATOR_B);
  assert.equal(ownerVisible(r.body.entries, FOUNDER, true).length, 2);
});

// ── L1 harness: real exported clear functions ───────────────────────
function declChunks(src, names) {
  const ast = parse(src, { sourceType: "module", plugins: ["jsx"] });
  const chunks = [];
  for (const name of names) {
    let found = null;
    for (const node of ast.program.body) {
      const decl = node.type === "ExportNamedDeclaration" ? node.declaration : node;
      if (!decl) continue;
      if (decl.type === "FunctionDeclaration" && decl.id && decl.id.name === name) { found = decl; break; }
      if (decl.type === "VariableDeclaration" && decl.declarations.some((d) => d.id && d.id.name === name)) { found = decl; break; }
    }
    assert.ok(found, `${name} must be declared at top level`);
    chunks.push(src.slice(found.start, found.end));
  }
  return chunks.join("\n");
}
function runInVm(code, exportNames) {
  const js = transformSync(code + `\n;globalThis.__x = { ${exportNames.join(", ")} };`, { loader: "jsx" }).code;
  const context = vm.createContext({});
  vm.runInContext(js, context);
  return context.__x;
}
const NAMES = ["WORKSPACE_INBOX_DRAFTS_KEY", "WORKSPACE_INBOX_OUTBOX_KEY",
  "WORKSPACE_LEARN_KEYS", "WORKSPACE_BENCH_KEYS", "WORKSPACE_DERIVE_KEY",
  "WORKSPACE_AWAY_KEY", "clearWorkspaceLocalRecords", "clearEverythingFailureCopy"];
const ws = runInVm(declChunks(settingsSrc, NAMES),
  ["clearWorkspaceLocalRecords", "clearEverythingFailureCopy"]);
const plain = (v) => JSON.parse(JSON.stringify(v));
function makeStorage(seed, failRemoveKeys) {
  const map = new Map(Object.entries(seed || {}));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => {
      if (failRemoveKeys && failRemoveKeys.has(k)) throw new Error("storage refused");
      map.delete(k);
    },
  };
}

group("L1 Clear everything removes the Nova visit records");

await test("last visit stamp and egg store clear with the local records", () => {
  const store = makeStorage({
    "cerebrum-learn2-lastvisit": "123456",
    "cerebrum-novaegg": JSON.stringify({ dismissals: 2, lastAt: 123 }),
    "cerebrum-learn2-quirks": "{}",
  });
  const failed = plain(ws.clearWorkspaceLocalRecords(store));
  assert.deepEqual(failed, []);
  assert.equal(store.getItem("cerebrum-learn2-lastvisit"), null,
    "Nova last visit stamp survives Clear everything");
  assert.equal(store.getItem("cerebrum-novaegg"), null,
    "egg store survives Clear everything");
});

await test("a refused clear of either key is reported back by name", () => {
  for (const key of ["cerebrum-learn2-lastvisit", "cerebrum-novaegg"]) {
    const store = makeStorage({ [key]: "x" }, new Set([key]));
    const failed = plain(ws.clearWorkspaceLocalRecords(store));
    assert.ok(failed.includes(key), `refused ${key} not in failed keys: ${failed}`);
  }
});

await test("failure copy names what Nova remembers about visits for either key", () => {
  for (const key of ["cerebrum-learn2-lastvisit", "cerebrum-novaegg"]) {
    const copy = ws.clearEverythingFailureCopy([key]);
    assert.ok(copy && copy.includes("what Nova remembers about your visits"),
      `failure copy for ${key} does not name Nova visit memory: ${copy}`);
    assert.ok(noDashes(copy), `failure copy carries a dash: ${copy}`);
  }
});

// ── M5 copy, source shape ───────────────────────────────────────────
group("M5 sign out and deletion copy name Nova staying");

await test("sign out row says Nova progress stays on this browser, no dashes", () => {
  const m = settingsSrc.match(/<Row label="Sign out" desc="([^"]+)"/);
  assert.ok(m, "sign out row desc not found");
  assert.ok(/Nova/.test(m[1]) && /stays/.test(m[1]) && /this browser/.test(m[1]),
    `sign out desc does not say Nova progress stays: ${m[1]}`);
  assert.ok(noDashes(m[1]), `sign out desc carries a dash: ${m[1]}`);
});

await test("deletion dialog says Nova progress stays in this browser, no dashes", () => {
  const a = settingsSrc.indexOf('<Dialog label="Delete account"');
  assert.ok(a > -1, "deletion dialog not found");
  const region = settingsSrc.slice(a, settingsSrc.indexOf("</Dialog>", a));
  const sentences = region.replace(/\s+/g, " ").split(/(?<=[.])\s+/);
  const nova = sentences.filter((s) => /Nova/.test(s));
  assert.ok(nova.length > 0, "deletion dialog never mentions Nova");
  assert.ok(nova.some((s) => /stays/.test(s) && /this browser/.test(s)),
    `deletion dialog does not say Nova progress stays in this browser: ${nova.join(" | ")}`);
  for (const s of nova) assert.ok(noDashes(s), `deletion Nova copy carries a dash: ${s}`);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

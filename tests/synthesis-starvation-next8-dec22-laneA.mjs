/**
 * Lane A, next8 Dec 22 2026. Live probes on f6bda1d:
 *   why do my fingers wrinkle in the bath: extractive cited 3.
 *   why does spicy food make my nose run: extractive cited 2.
 * Both stage records read the same: retrieval about 2.4s,
 * validation 4.2 to 4.5s with no leg answered, synthesis legs 7
 * with 2 parked, and every failed leg sat in wave 5 or wave 7.
 * Waves 1 to 3 never fired. The synthesis deadline with the fact
 * check on closes 10.5s after request start and a wave needs a
 * 3s window, so wave 1 had to open by 7.5s. Validation, an
 * advisory stage whose verdicts cannot remove gate cleared
 * papers, held a flat 6s budget with no anchor to that line and
 * spent the window failing open. Only the rescue pair (groq
 * 429, Workers AI too short or timed out) and the final sweep
 * trio (gemini 429, mistral 429, pollinations 413 or 402) ever
 * raced. The wave 2 bench, gemini lite and mistral nemo among
 * them, never got a turn.
 *
 * Pins:
 *   1. The validation budget is anchored to the synthesis
 *      deadline: it ends early enough that post validation prep
 *      plus a full wave window still fit, capped at the old 6s.
 *   2. Workers AI gpt oss legs get reasoning headroom above the
 *      answer budget, not a cap the answer budget already sits
 *      under. Medium answers ask 1800 tokens; the old budget
 *      returned 1800, so reasoning ate the answer and the leg
 *      failed response too short.
 *   3. A payload too large refusal gets one slim retry shape:
 *      the question tail and the first papers survive, the
 *      middle of the evidence block goes.
 *   4. Handler drills for both exact questions: slow failing
 *      validation, every wave 1 and rescue and sweep leg rate
 *      limited, wave 2 legs answering. A written cited answer
 *      that teaches the mechanism must ship.
 * Run with: node tests/synthesis-starvation-next8-dec22-laneA.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");
const S = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push(name); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

// 1. Anchored validation budget.
await test("validation budget ends before prep plus the wave window", () => {
  assert.equal(typeof S.validationStageBudgetMs, "function", "validationStageBudgetMs is not exported");
  const t0 = 1000000;
  const deadline = t0 + 19000;
  // Validation starting 3s in, fact check on: synthesis closes
  // at t0+10500, wave 1 needs 3000, prep reserve 1500, so the
  // stage may spend 3000 and no more.
  assert.equal(S.validationStageBudgetMs(t0 + 3000, deadline, true), 3000);
  // Early validation keeps the old 6s ceiling, never more.
  assert.equal(S.validationStageBudgetMs(t0, deadline, true), 6000);
  // Late validation gets nothing rather than eating wave 1.
  assert.equal(S.validationStageBudgetMs(t0 + 6500, deadline, true), 0);
  assert.equal(S.validationStageBudgetMs(t0 + 9000, deadline, true), 0);
  // Fact check off moves the synthesis deadline out; the same
  // anchor arithmetic follows it.
  assert.equal(S.validationStageBudgetMs(t0 + 3000, deadline, false), 6000);
  const synth = S.synthesisDeadlineFor(t0, deadline, true);
  const budget = S.validationStageBudgetMs(t0 + 4200, deadline, true);
  assert.ok(t0 + 4200 + budget + S.POST_RETRIEVAL_PREP_MS + S.MIN_WAVE_WINDOW_MS <= synth,
    "validation plus prep plus wave window crosses the synthesis deadline");
});

await test("handler wires the anchored budget into validation", () => {
  assert.ok(src.includes("validationStageBudgetMs(Date.now(), requestDeadline"),
    "handler does not compute the anchored validation budget");
  assert.ok(!src.includes("{ timeoutMs: 6000, fallback: evidencePapers, health: stageHealth }"),
    "validation stage still runs on the flat 6s backstop");
});

// 2. Workers AI reasoning headroom.
await test("gpt oss legs get headroom above the answer budget", () => {
  assert.equal(S.cfCompletionBudget("@cf/openai/gpt-oss-20b", 1800), 3600,
    "medium answer budget leaves no room for reasoning");
  assert.equal(S.cfCompletionBudget("@cf/openai/gpt-oss-120b", 1200), 2400);
  assert.equal(S.cfCompletionBudget("@cf/openai/gpt-oss-20b", 6400), 4096,
    "the cap still binds detailed answers");
  assert.equal(S.cfCompletionBudget("@cf/meta/llama-4-scout-17b-16e-instruct", 1800), 1800,
    "non reasoning legs keep the answer budget");
  assert.equal(S.cfCompletionBudget("@cf/meta/llama-4-scout-17b-16e-instruct", 6000), 2048);
});

// 3. Slim retry shape for payload refusals.
await test("slim messages keep the question and the first papers", () => {
  assert.equal(typeof S.slimMessagesForPayloadRetry, "function", "slimMessagesForPayloadRetry is not exported");
  const evidence = Array.from({ length: 5 }, (_, i) =>
    `[${i + 1}] Paper ${i + 1} title\nAbstract: ${"mechanism detail ".repeat(160)}`).join("\n\n");
  const msgs = [
    { role: "system", content: "MECHANISM FIRST. " + "contract words ".repeat(400) },
    { role: "user", content: "Source material:\n" + evidence + "\n\nThe person's question:\nwhy does spicy food make my nose run\n\nAnswer directly first. Cite as [n]." },
  ];
  const slim = S.slimMessagesForPayloadRetry(msgs);
  const total = slim.reduce((n, m) => n + String(m.content).length, 0);
  assert.ok(total <= 6500, `slim total ${total} chars still risks the payload refusal`);
  const joined = slim.map((m) => m.content).join("\n");
  assert.ok(joined.includes("why does spicy food make my nose run"), "the question was cut");
  assert.ok(joined.includes("[1] Paper 1 title"), "the first paper was cut");
  assert.ok(joined.includes("Cite as [n]"), "the citation instruction was cut");
  assert.ok(src.includes("slimMessagesForPayloadRetry(msgs)"),
    "the compat call does not retry slim on a payload refusal");
});

// 3b. The speculative brief cannot eat wave 2. It extracts three
// papers through a retrying call, so a rate limited brief leg
// burned up to nine synthesis subrequests ahead of the wave it
// feeds and wave 2 planned against an empty ledger.
await test("brief starts only when wave 2 stays funded after it", () => {
  assert.equal(typeof S.briefAffordable, "function", "briefAffordable is not exported");
  assert.equal(S.briefAffordable(S.SUBREQUEST_TAIL_RESERVE + 3), false,
    "brief starts with only the tail reserve behind it");
  assert.equal(S.briefAffordable(S.SUBREQUEST_TAIL_RESERVE + 3 + 4), true);
  assert.ok(src.includes("maxAttempts: 1"),
    "brief extraction still retries a rate limited leg");
});

// 4. Handler drills.
function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
}
function chatRes(content) {
  return jsonRes({ choices: [{ message: { content } }] });
}
function drillDb() {
  const st = (sql) => {
    const s = {
      bind: () => s,
      first: async () => {
        if (/CASE WHEN search_slots\.expires_at/.test(sql || "")) return { n: 1 };
        return null;
      },
      all: async () => {
        if (/sqlite_master/.test(sql || "")) {
          return { results: [
            { name: "pro_usage", sql: "CREATE TABLE pro_usage (user_id TEXT NOT NULL, month TEXT NOT NULL, ai_answers INTEGER NOT NULL DEFAULT 0, doc_reads INTEGER NOT NULL DEFAULT 0, flowcharts INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, month))" },
            { name: "stripe_events", sql: "CREATE TABLE stripe_events (event_id TEXT PRIMARY KEY, received_at INTEGER NOT NULL)" },
            { name: "student_verifications", sql: "CREATE TABLE student_verifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL)" },
          ] };
        }
        return { results: [] };
      },
      run: async () => ({ success: true, meta: { changes: 1 } }),
    };
    return s;
  };
  return {
    prepare: (sql) => st(sql),
    batch: async (arr) => (arr || []).map(() => ({ success: true })),
    exec: async () => ({ results: [] }),
  };
}
const delay = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  if (signal) signal.addEventListener("abort", () => {
    clearTimeout(t);
    const e = new Error("aborted"); e.name = "AbortError"; reject(e);
  }, { once: true });
});

const DRILLS = [
  {
    query: "why does spicy food make my nose run",
    papers: [
      ["Gustatory rhinitis and spicy food induced rhinorrhea",
       "Spicy food makes the nose run through gustatory rhinitis. Capsaicin in spicy food activates trigeminal nerve endings in the mouth, the trigeminal signal drives a parasympathetic reflex to the nasal glands, and watery nasal secretion rises within minutes of eating. The nose runs after hot and spicy food without allergy, sneezing, or congestion."],
      ["Capsaicin trigeminal activation and nasal secretion",
       "Capsaicin binds TRPV1 receptors on trigeminal sensory nerves. Eating spicy food stimulates those nerve endings, glandular secretion in the nose increases through the parasympathetic reflex arc, and the result is the watery rhinorrhea people notice as a running nose while eating spicy food."],
      ["Pathophysiology and management of gustatory rhinitis",
       "Gustatory rhinitis causes annoying rhinorrhea immediately after consuming hot or spicy food. Ingestion of spicy food stimulates trigeminal sensory nerve endings in the upper aerodigestive tract, nasal glands secrete, and the nose runs. The reflex is parasympathetic and begins within a few minutes of the meal."],
      ["Trigeminal reflex control of nasal glands after capsaicin",
       "Capsaicin applied to trigeminal afferents raises nasal secretion through a brainstem reflex. Spicy food therefore makes the nose run by the same trigeminal and parasympathetic pathway, with secretion from nasal glands rather than an allergic response in the nose."],
    ],
    answer:
      "## The short answer\n\nSpicy food makes your nose run because **capsaicin** switches on **trigeminal nerve endings** in your mouth [1]. That signal trips a **parasympathetic reflex** to the **nasal glands**, the glands pour out watery secretion, and your nose runs within minutes of eating [1][2]. The pattern has a name, **gustatory rhinitis**, and it is a reflex rather than an allergy, which is why it arrives without sneezing or congestion [3].\n\n## What the evidence shows\n\nThe trigeminal pathway is the shared step in every account: capsaicin binds **TRPV1 receptors** on sensory nerves, the brainstem reflex raises glandular secretion, and the secretion is what you feel running [2][4]. Hot food and spicy food both trigger it because both stimulate the same nerve endings in the upper aerodigestive tract [3].",
    mechanism: /capsaicin/i,
  },
  {
    query: "why do my fingers wrinkle in the bath",
    papers: [
      ["Water immersion finger wrinkling and sympathetic vasoconstriction",
       "Fingers wrinkle in the bath because water immersion triggers sympathetic vasoconstriction in fingertip skin. Blood vessels below the skin surface tighten, fingertip pulp volume falls, and the skin folds into wrinkles. Finger wrinkling after water immersion depends on intact sympathetic nerves, so fingers with nerve damage wrinkle less in water."],
      ["Influence of sympathetic stimuli on water immersion finger wrinkling",
       "Water immersion finger wrinkling results from vasoconstriction driven by the sympathetic nervous system. When fingers sit in bath water, vessels in the fingertip constrict, the pulp shrinks under the skin, and wrinkling topography forms across the finger pads within minutes."],
      ["The wrinkle test and autonomic control of fingertip skin",
       "The finger wrinkle test measures wrinkling after water immersion as a readout of sympathetic function. Healthy fingers wrinkle in warm water as vasoconstriction reduces fingertip blood volume, while fingers with sympathetic nerve injury stay smooth in the bath."],
      ["Aquatic wrinkling and grip in wet conditions",
       "Aquatic wrinkling of fingers in water follows sympathetic vasoconstriction of fingertip vessels. The wrinkled finger pads channel water away and improve grip on wet objects, and the wrinkle pattern appears after several minutes of immersion in the bath."],
    ],
    answer:
      "## The short answer\n\nYour fingers wrinkle in the bath because the water triggers **sympathetic vasoconstriction** in your fingertip skin [1]. The **blood vessels** under the surface tighten, the **fingertip pulp** loses volume, and the skin above it folds into wrinkles [1][2]. It is a nerve driven reflex, not the skin soaking up water, which is why fingers with sympathetic nerve damage stay smooth in the bath [3].\n\n## What the evidence shows\n\nThe wrinkle test uses exactly this response as a readout of sympathetic function, since healthy fingers wrinkle after minutes of **water immersion** while injured fingers do not [3]. The folded pads also channel water away and improve **grip** on wet objects [4].",
    mechanism: /vasoconstriction/i,
  },
];

for (const drill of DRILLS) {
  await test(`drill: ${drill.query}`, async () => {
    S.resetLegHealth();
    const realFetch = globalThis.fetch;
    const realCaches = globalThis.caches;
    globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => false } };
    let epmcCalls = 0;
    const drillAi = {
      run: async (model, input) => {
        if (model === "@cf/baai/bge-small-en-v1.5") {
          const texts = (input && input.text) || [];
          return { data: texts.map((_, i) => [1, 0.01 * (i + 1), 0.5, 0.25]) };
        }
        const joined = ((input && input.messages) || []).map((m) => String(m.content || "")).join("\n");
        if (joined.includes("relevance validator")) {
          await delay(1200);
          throw new Error("workers ai validation unavailable (drill)");
        }
        if (joined.includes("ANSWER TO FACT-CHECK:") || joined.includes("CLAIM INVENTORY")) {
          return { response: "not json" };
        }
        throw new Error("workers ai leg unavailable (drill)");
      },
    };
    globalThis.fetch = async (url, opts = {}) => {
      const u = String(url);
      if (u.includes("text.pollinations.ai")) {
        return jsonRes({ error: { code: "FREE_LIMIT", message: "Free limit reached" } }, 402);
      }
      if (u.includes("api.groq.com") || u.includes("generativelanguage.googleapis.com") ||
          u.includes("api.mistral.ai") || u.includes("openrouter.ai")) {
        const body = typeof opts.body === "string" ? opts.body : "";
        let model = "";
        try { model = JSON.parse(body).model || ""; } catch { /* keep empty */ }
        if (body.includes("literature search specialist")) return chatRes("[]");
        if (body.includes("relevance validator")) {
          await delay(1200, opts.signal);
          return jsonRes({ error: { message: "Rate limit exceeded" } }, 429);
        }
        if (body.includes("ANSWER TO FACT-CHECK:") || body.includes("CLAIM INVENTORY") ||
            body.includes("fact-checker")) {
          return jsonRes({ error: { message: "Rate limit exceeded" } }, 429);
        }
        if (model === "open-mistral-nemo" || model === "gemini-3.5-flash-lite") {
          return chatRes(drill.answer);
        }
        return jsonRes({ error: { message: "Rate limit exceeded" } }, 429);
      }
      if (u.includes("ebi.ac.uk/europepmc")) {
        await delay(2400, opts.signal);
        epmcCalls++;
        if (u.includes("BODY")) return jsonRes({ resultList: { result: [] } });
        const results = drill.papers.map(([title, abstractText], i) => ({
          title,
          doi: "10.1000/drill" + epmcCalls + "x" + i,
          pubYear: "2023",
          citedByCount: 25,
          authorString: "Doe J, Roe K",
          journalTitle: "Journal of Drill Studies",
          abstractText,
        }));
        return jsonRes({ resultList: { result: results } });
      }
      if (u.includes("eutils.ncbi.nlm.nih.gov")) {
        if (u.includes("esearch")) return jsonRes({ esearchresult: { idlist: [] } });
        if (u.includes("esummary")) return jsonRes({ result: {} });
        return new Response("", { status: 200 });
      }
      if (u.includes("export.arxiv.org")) return new Response("", { status: 200 });
      return jsonRes({});
    };
    try {
      const env = {
        DB: drillDb(),
        AI: drillAi,
        GROQ_KEY: "drill-test-groq-key-123456",
        GEMINI_KEY: "drill-test-gemini-key-123456",
        MISTRAL_KEY: "drill-test-mistral-key-123456",
        OPENROUTER_KEY: "drill-test-openrouter-key-123456",
      };
      const request = new Request("https://askcerebrum.org/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: drill.query }),
      });
      const res = await S.onRequest({ request, env, waitUntil: () => {}, data: { ledger: S.createSubrequestLedger() } });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.synthesisMode, "ai",
        `shipped mode ${data.synthesisMode} instead of a written answer; stageHealth ` +
        JSON.stringify(data.stageHealth) + "; ledger " + JSON.stringify(data._ledger) + "; answer head: " + String(data.answer || "").slice(0, 200));
      const cited = new Set([...String(data.answer || "").matchAll(/\[(\d+)\]/g)].map((m) => m[1]));
      assert.ok(cited.size >= 2, `written answer cites ${cited.size} sources, need multiple`);
      assert.ok(drill.mechanism.test(String(data.answer || "")),
        "written answer does not teach the mechanism");
    } finally {
      globalThis.fetch = realFetch;
      globalThis.caches = realCaches;
    }
  });
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

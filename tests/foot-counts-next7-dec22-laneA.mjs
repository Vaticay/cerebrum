/**
 * Lane 1, next7 Dec 22 2026. Foot count consistency.
 * Live probe2 on 1558b68: ai, cited 0, sources empty,
 * furtherReading 1, answer opened with the single source
 * scope line, confidence said no cited evidence, verdict
 * counted 0 cited, gaps and follow up said single source,
 * fact check checked 1 claim. The draft cited one paper
 * at scope time. The claim check then removed the only
 * cited sentence as unsupported and nothing reconciled
 * the shipped counts after that removal.
 * Shelf: finalList 1. The posture peroneal papers that
 * teach the same mechanism carry no transient paresthesia
 * or nerve compression phrase, so the gate refused them,
 * and the focused bridge string trailed asleep, legged
 * and cross into the plain engines.
 *
 * Run with: node tests/foot-counts-next7-dec22-laneA.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const K = await import(join(root, "functions/lib/knowledge.js"));
const searchSrc = readFileSync(join(root, "functions/api/search.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const Q1 = "why does my foot fall asleep when I sit on it";
const Q2 = "why does my leg fall asleep when I sit cross legged";

const CUREUS = {
  title: "Complete Recovery From Acute Peroneal Nerve Palsy With Neurapraxia After Prolonged Cross-Legged Sitting: Successful Conservative Management of a Foot Drop and a Brief Review of the Literature.",
  abstract: "Peroneal nerve palsy is the most common entrapment neuropathy of the lower extremity, often presenting with foot drop and sensory deficits. Prolonged static postures, such as cross-legged sitting, can lead to neurapraxia, a mere myelin injury, and a reversible conduction block caused by nerve compression. A 26-year-old male developed acute foot drop and numbness in the right foot after sitting cross-legged on a hard surface for 2-3 hours without changing position. Conservative management achieved complete recovery.",
  year: 2025, citations: 2,
};
const POSTURE = {
  title: "Clinical Characteristics of Peroneal Nerve Palsy by Posture",
  abstract: "Posture induced common peroneal nerve palsy is usually produced during prolonged squatting or habitual leg crossing while seated and is manifested by the onset of foot drop. The inducing postures included sitting cross-legged in 6 patients. The most affected sensory area was the dorsum of the foot with tingling sensation in 14 patients and numbness in 8 patients. In most cases the nerve injury type is neuropraxia.",
  year: 2013, citations: 40,
};
const OGAWA = {
  title: "Left common peroneal nerve palsy caused by cross-legged sitting during epidural labor analgesia: a case report",
  abstract: "She sat cross-legged for approximately 4 hours. She had numbness in her left lower limb and difficulty in dorsiflexion of the ankle joint. We made a diagnosis of left common peroneal nerve palsy. Prolonged compression of the left peroneal head by the contralateral leg while sitting cross-legged caused the injury.",
  year: 2024, citations: 3,
};
const OCHOA = {
  title: "Paraesthesiae from ectopic impulse generation in human sensory nerves",
  abstract: "Paraesthesiae after ischaemia were studied by recording from human sensory nerves. Ectopic impulses in myelinated sensory fibres produced pins and needles as blood flow returned to the limb.",
  year: 1980, citations: 300,
};
const OFF = [
  { title: "Painful diabetic peripheral neuropathy patient and physician perceptions", abstract: "Patients with diabetic peripheral neuropathy reported leg pain, numbness, paresthesia and sleep problems while sitting.", year: 2026, citations: 2 },
  { title: "Multidisciplinary consensus guidance on neurologic sequelae in post acute sequelae of SARS CoV 2 infection", abstract: "Neurologic sequelae include numbness, paresthesia, leg pain, sleep disturbance and fall risk.", year: 2023, citations: 300 },
  { title: "Association Between Peripheral Neuropathy-Related Symptoms and Fall Risk in Middle-Aged and Older Adults", abstract: "Peripheral neuropathy symptoms were associated with fall risk and sleep problems in older adults who sit for long periods.", year: 2025, citations: 5 },
];

await test("scope wording reconciles to the final cited count", () => {
  assert.equal(typeof S.reconcileSingleSourceScope, "function",
    "reconcileSingleSourceScope is not exported");
  const scoped = S.scopeSingleSourceAnswer(
    "## The short answer\n\nSitting can compress a nerve and numb the foot.\n\n## What the research shows\n\nA case reports foot drop after sitting [1].");
  assert.ok(scoped.includes(S.SINGLE_SOURCE_SCOPE_LINE));
  const zero = S.reconcileSingleSourceScope(scoped, 0);
  assert.ok(!zero.includes(S.SINGLE_SOURCE_SCOPE_LINE),
    "scope line stands over zero cited: " + zero);
  assert.ok(!/one cited source/i.test(zero), "one cited wording stands over zero: " + zero);
  const two = S.reconcileSingleSourceScope(scoped, 2);
  assert.ok(!two.includes(S.SINGLE_SOURCE_SCOPE_LINE),
    "scope line stands over two cited: " + two);
  const unscoped = "## The short answer\n\nSitting can compress a nerve and numb the foot.\n\n## What the research shows\n\nA case reports foot drop after sitting [1].";
  const one = S.reconcileSingleSourceScope(unscoped, 1);
  assert.ok(one.includes(S.SINGLE_SOURCE_SCOPE_LINE),
    "drop to one cited gains no scope line: " + one);
});

await test("gaps name zero cited plainly and never single source", () => {
  const gaps = S.buildEvidenceGaps({
    papers: [CUREUS], citedPapers: [], sourcesQueried: null,
    relevanceGatedOut: 1, citedCount: 0,
  });
  assert.ok(gaps.some((g) => /cites no source/i.test(g)),
    "zero cited gap missing: " + JSON.stringify(gaps));
  assert.ok(!gaps.some((g) => /single source/i.test(g)),
    "single source gap over zero cited: " + JSON.stringify(gaps));
});

await test("follow up single source reads the cited set the caller passes", () => {
  const none = K.generateSmartFollowUps([], [], null, null);
  assert.ok(!none.some((f) => /single source/i.test(f.q + f.why)),
    "single source follow up over no cited papers");
  const one = K.generateSmartFollowUps([CUREUS], [], null, null);
  assert.ok(one.some((f) => /single source/i.test(f.q)),
    "single cited follow up missing");
  assert.ok(!one.some((f) => /cleared the relevance bar/i.test(f.why)),
    "follow up why still counts the pool, not the cited set: " + JSON.stringify(one));
  assert.ok(/generateSmartFollowUps\(citedForFollowUps/.test(searchSrc),
    "handler still passes the evidence pool to follow ups");
});

await test("cache schema moved so pre fix count text stops serving", () => {
  assert.ok(/const CACHE_SCHEMA_VERSION = "v64";/.test(searchSrc),
    "cache schema still on the pre fix version");
});

for (const q of [Q1, Q2]) {
  await test(`shelf citable at least two mechanism papers: ${q}`, () => {
    const papers = [CUREUS, POSTURE, OGAWA, OCHOA, ...OFF]
      .map((p) => ({ ...p, relevance: 43 }));
    const ctx = S.conceptGateContext(papers, q, null);
    const citable = papers.filter((p, i) => S.paperIsCitable(p, i + 1, ctx));
    const onTitles = [CUREUS.title, POSTURE.title, OGAWA.title, OCHOA.title];
    const on = citable.filter((p) => onTitles.includes(p.title));
    assert.ok(on.length >= 2,
      `citable mechanism below two: ${JSON.stringify(citable.map((p) => p.title))}`);
    for (const p of [CUREUS, POSTURE, OGAWA]) {
      assert.ok(S.bridgeMechanismFacets(p, q) >= 2,
        `mechanism facets below two: ${p.title} got ${S.bridgeMechanismFacets(p, q)}`);
      assert.ok(!S.bridgeMechanismOffClass(p, q), `on paper off class: ${p.title}`);
    }
    for (const p of OFF) {
      assert.ok(S.bridgeMechanismOffClass(p, q) ||
        !S.paperIsCitable({ ...p, relevance: 43 }, 1, ctx),
        `off paper citable and not off class: ${p.title}`);
    }
    const ordered = S.orderShelfForBridgeMechanism(
      [...OFF, CUREUS], [...OFF, CUREUS, POSTURE, OGAWA], q);
    assert.ok(ordered.filter((p) => onTitles.includes(p.title)).length >= 2,
      "ordered shelf below two mechanism: " + JSON.stringify(ordered.map((p) => p.title)));
  });

  await test(`retrieval strings carry field words, no collision tail: ${q}`, () => {
    const focused = S.focusedPhraseBridgeQuery(q, null);
    assert.equal(focused, "transient paresthesia nerve compression",
      `focused bridge polluted: ${focused}`);
    const structured = S.buildStructuredQuery(q, null);
    assert.ok(structured.includes('"peroneal nerve"'),
      `structured query carries no peroneal nerve: ${structured}`);
    assert.ok(structured.includes('"transient paresthesia"') &&
      structured.includes('"nerve compression"'),
      `structured query lost field words: ${structured}`);
  });
}

await test("controls: sleep and desk questions resolve no foot bridge", () => {
  for (const q of [
    "why can I not fall asleep before midnight",
    "how long should I sit at a desk each day",
    "what causes diabetic peripheral neuropathy pain at night",
    "why does my foot hurt when I run",
  ]) {
    assert.equal(S.bridgeMechanismTopic(q), null, `${q} resolved a topic`);
    const focused = S.focusedPhraseBridgeQuery(q, null) || "";
    assert.ok(!/transient paresthesia|peroneal/.test(focused),
      `${q} focused bridge carries foot field words: ${focused}`);
  }
});

/* Handler drills in the probe shape. */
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
      first: async () => (/CASE WHEN search_slots/.test(sql || "") ? { n: 1 } : null),
      all: async () => ({ results: [] }),
      run: async () => ({ success: true, meta: { changes: 1 } }),
    };
    return s;
  };
  return { prepare: (sql) => st(sql), batch: async () => [], exec: async () => ({ results: [] }) };
}

async function drill({ papers, draft, verdict }) {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const realRandom = Math.random;
  globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => false } };
  Math.random = () => 0.99;
  const ai = {
    run: async (model, input) => {
      if (model === "@cf/baai/bge-small-en-v1.5") {
        const texts = (input && input.text) || [];
        return { data: texts.map((_, i) => [1, 0.01 * (i + 1), 0.5, 0.25]) };
      }
      const joined = ((input && input.messages) || []).map((m) => String(m.content || "")).join("\n");
      if (joined.includes("ANSWER TO FACT-CHECK:")) return { response: JSON.stringify(verdict) };
      return { response: draft };
    },
  };
  const epmc = papers.map((p, i) => ({
    title: p.title, doi: `10.1000/next7a${i}`, pubYear: String(p.year),
    citedByCount: p.citations, authorString: "Doe J",
    journalTitle: "Journal of Examples", abstractText: p.abstract,
  }));
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    const body = typeof opts.body === "string" ? opts.body : "";
    if (/openrouter\.ai|api\.groq\.com|generativelanguage|api\.mistral\.ai|integrate\.api\.nvidia\.com/.test(u)) {
      if (body.includes("query-understanding module")) return chatRes("I cannot decide this one.");
      if (body.includes("Cerebrum Intelligence")) {
        return chatRes(JSON.stringify({
          sub_questions: [Q1], search_strategy: "search the mechanism",
          key_terms: ["foot", "fall", "asleep", "sit"], expected_fields: ["science"],
          complexity: "simple", needs_comparison: false, organisms: [],
          temporal_focus: "any", alternative_explanations: [],
          what_would_change_the_answer: "a contrary study",
          answer_approach: "answer directly, then the evidence",
        }));
      }
      if (body.includes("literature search specialist")) return chatRes(JSON.stringify([]));
      if (body.includes("relevance validator")) return chatRes(JSON.stringify([1, 2, 3, 4, 5, 6]));
      if (body.includes("ANSWER TO FACT-CHECK:")) return chatRes(JSON.stringify(verdict));
      return chatRes(draft);
    }
    if (u.includes("ebi.ac.uk/europepmc")) {
      if (u.includes("BODY")) return jsonRes({ resultList: { result: [] } });
      return jsonRes({ resultList: { result: epmc } });
    }
    if (u.includes("eutils.ncbi.nlm.nih.gov")) {
      if (u.includes("esearch")) return jsonRes({ esearchresult: { idlist: [] } });
      if (u.includes("esummary")) return jsonRes({ result: {} });
      return new Response("", { status: 200 });
    }
    if (u.includes("export.arxiv.org")) return new Response("", { status: 200 });
    if (u.includes("api.openalex.org")) {
      return jsonRes({ results: epmc.map((p) => ({
        title: p.title, doi: "https://doi.org/" + p.doi,
        publication_year: Number(p.pubYear), cited_by_count: p.citedByCount,
        authorships: [{ author: { display_name: "Doe J" } }],
        primary_location: { source: { display_name: p.journalTitle } },
        abstract_inverted_index: Object.fromEntries(
          p.abstractText.split(/\s+/).map((w, i) => [w, [i]])),
      })) });
    }
    return jsonRes({});
  };
  try {
    const env = {
      DB: drillDb(), AI: ai,
      GROQ_KEY: "drill-test-groq-key-123456",
      GEMINI_KEY: "drill-test-gemini-key-123456",
      MISTRAL_KEY: "drill-test-mistral-key-123456",
      NVIDIA_KEY: "drill-test-nvidia-key-123456",
      OPENROUTER_KEY: "drill-test-openrouter-key-123456",
    };
    const request = new Request("https://askcerebrum.org/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: Q1, settings: { factCheck: true } }),
    });
    const res = await S.onRequest({
      request, env, waitUntil: () => {},
      data: { ledger: S.createSubrequestLedger() },
    });
    assert.equal(res.status, 200);
    return await res.json();
  } finally {
    globalThis.fetch = realFetch;
    globalThis.caches = realCaches;
    Math.random = realRandom;
  }
}

function assertCountsAgree(j, label) {
  const cited = (j.sources || []).length;
  const markers = new Set([...String(j.answer || "").matchAll(/\[(\d+)\]/g)]
    .map((m) => Number(m[1])).filter((n) => n >= 1 && n <= cited + (j.furtherReading || []).length));
  assert.equal(markers.size, cited,
    `${label}: markers ${markers.size} beside sources ${cited}: ${j.answer}`);
  if (j._counts) assert.equal(j._counts.cited, cited,
    `${label}: _counts.cited ${j._counts.cited} beside sources ${cited}`);
  if (j._coverage) assert.equal(j._coverage.cited, cited,
    `${label}: coverage cited ${j._coverage.cited} beside sources ${cited}`);
  const scope = String(j.answer || "").includes(S.SINGLE_SOURCE_SCOPE_LINE);
  assert.equal(scope, cited === 1 && j.synthesisMode === "ai",
    `${label}: scope line ${scope} beside cited ${cited} mode ${j.synthesisMode}`);
  if (cited === 0) {
    assert.ok(!/single source/i.test(JSON.stringify(j.evidenceGaps || [])),
      `${label}: single source gap over zero cited`);
    assert.ok(!/single source/i.test(JSON.stringify(j.smartFollowUps || [])),
      `${label}: single source follow up over zero cited`);
  }
  if (cited > 0) {
    assert.ok(!/No cited evidence/i.test(String((j.confidence || {}).line || "")),
      `${label}: confidence denies cited evidence beside ${cited} cited`);
    assert.ok(!/only 0 cited/i.test(String((j.disagreementVerdict || {}).summary || "")),
      `${label}: verdict counts zero beside ${cited} cited`);
  }
  if (j.factCheck && typeof j.factCheck.inventoryTotal === "number") {
    const checked = j.factCheck.counts ? j.factCheck.counts.checked : null;
    if (checked != null) assert.ok(checked <= j.factCheck.inventoryTotal,
      `${label}: fact check checked ${checked} over inventory ${j.factCheck.inventoryTotal}`);
  }
  return cited;
}

await test("drill probe shape: check removes only cited claim, counts agree", async () => {
  const claim = "In the reported case, a 26-year-old male developed acute foot drop and numbness after sitting cross-legged for 2-3 hours, and his symptoms resolved completely once the compression was removed [1].";
  const draft = "## The short answer\n\nSitting on the foot can compress the peroneal nerve, producing a reversible conduction block that leads to foot numbness.\n\n## What the research shows\n\n" + claim + "\n\n## How solid is this?\n\nThe evidence is thin.";
  const verdict = { claims: [{
    claim, sentence_index: 1, source_index: 1,
    quote: "A 26-year-old male developed acute foot drop and numbness in the right foot after sitting cross-legged",
    status: "unsupported",
    justification: "The abstract does not state that symptoms resolved once compression was removed in those words.",
  }] };
  const j = await drill({ papers: [CUREUS], draft, verdict });
  const cited = assertCountsAgree(j, "probe shape");
  assert.ok(cited >= 1,
    `shipped with no cited source beside a citable paper: mode ${j.synthesisMode} answer ${String(j.answer).slice(0, 300)}`);
  assert.ok(!(j.synthesisMode === "ai" && cited === 0),
    "uncited ai answer shipped");
  // Wave six Lane B: prompt claims renumber from one and map
  // back to the inventory, so the unsupported verdict stamps
  // the cited sentence it names instead of the uncited
  // central claim. Removal empties the cited set and the
  // final floor pinned rescue then recovers a cited draft
  // under its own contract, panel reset, instead of the
  // degrade the wrong stamp used to force.
  assert.equal(j.synthesisMode, "ai",
    `probe shape did not recover through the final floor: ${j.synthesisMode}`);
  assert.ok(!j.factCheck || j.factCheck.mode !== "claims",
    "discarded draft check still ships: " + JSON.stringify(j.factCheck));
});

await test("drill drop two to one: scope, gaps and follow up follow cited down", async () => {
  const claim1 = "Prolonged cross-legged sitting can lead to neurapraxia and a reversible conduction block caused by nerve compression [1].";
  const claim2 = "Sitting cross-legged produced tingling on the dorsum of the foot in most patients in the posture series [2].";
  const draft = "## The short answer\n\nSitting on the foot can compress the peroneal nerve, producing a reversible conduction block that leads to foot numbness.\n\n## What the research shows\n\n" + claim1 + " " + claim2 + "\n\n## How solid is this?\n\nThe evidence is thin.";
  const verdict = { claims: [
    {
      claim: claim1, sentence_index: 1, source_index: 1,
      quote: "can lead to neurapraxia, a mere myelin injury, and a reversible conduction block caused by nerve compression",
      status: "supported",
      justification: "The abstract states the mechanism in those words.",
    },
    {
      claim: claim2, sentence_index: 2, source_index: 2,
      quote: "sitting cross-legged in 6 patients",
      status: "unsupported",
      justification: "The abstract does not state that sitting cross-legged produced tingling in most patients.",
    },
  ] };
  const j = await drill({ papers: [CUREUS, POSTURE], draft, verdict });
  const cited = assertCountsAgree(j, "two to one");
  assert.equal(cited, 1, `expected drop to one cited, got ${cited}: ${JSON.stringify((j.sources || []).map((s) => s.title))} mode ${j.synthesisMode}`);
  assert.equal(j.synthesisMode, "ai", `two to one did not stay ai: ${j.synthesisMode}`);
  assert.ok((j.evidenceGaps || []).some((g) => /single source/i.test(g)),
    "single source gap missing after drop to one: " + JSON.stringify(j.evidenceGaps));
  assert.ok((j.smartFollowUps || []).some((f) => /single source/i.test(f.q)),
    "single source follow up missing after drop to one: " + JSON.stringify(j.smartFollowUps));
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

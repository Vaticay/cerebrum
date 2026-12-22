/**
 * Lane B, next4 Dec 22 2026. Batch bridges live retest on
 * production 9eddb93, probesB q01 to q10: the five next3
 * bridge topics in their original phrasings plus one fresh
 * phrasing each. Cheese served written cited 4 and 3,
 * partial, mechanism not taught. Shower original served
 * none cited 0, foot original none cited 0, balloon
 * original extractive cited 0 with the triboelectric hair
 * paper in further reading at relevance 33, birds fresh
 * extractive cited 0. Extractive mode on birds, shower
 * fresh, and foot fresh was fleet weather from stageHealth,
 * all legs failed on rate limits, quota, and timeouts.
 *
 * One wall proven from the payloads and the executed
 * strings in the handler drill. The shower phrase is six
 * words, past the five word cap in shortPhraseMembers, so
 * cleanSurfaceQuery stripped in and the and the phrase
 * stopped existing before any bridge scan ran on the
 * surface form retrieval actually uses. Executed strings
 * carried voice, sound, and shower and no field words at
 * all, while the next3 pins tested the raw question and
 * passed. The other topics bridge on the surface form and
 * cite mechanism papers in the competing shelf drill, so
 * their live thin draws are recorded as residuals, not
 * fixed on speculation.
 *
 * Run with: node tests/batch-bridges-next4-dec22-laneB.mjs
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) {
    failures.push({ name, error: e });
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}

const TOPICS = [
  {
    name: "shower voice",
    field: ["bathroom acoustics", "room reverberation"],
    questions: [
      "why does your voice sound better in the shower",
      "why does singing sound better in the bathroom",
      "why do I sound better singing in the shower",
    ],
  },
  {
    name: "foot fall asleep",
    field: ["transient paresthesia", "nerve compression"],
    questions: [
      "why does your foot fall asleep when you sit on it",
      "why does my leg fall asleep when I cross it over the other one",
      "why does my leg fall asleep when I sit with it tucked under me",
    ],
  },
  {
    name: "balloon stick hair",
    field: ["triboelectric charging", "electrostatic attraction"],
    questions: [
      "why does a balloon stick to your hair after you rub it on your head",
      "why does a balloon stick to the wall after rubbing it on my head",
      "why does my hair stick to a balloon after rubbing it",
    ],
  },
  {
    name: "birds puff up",
    field: ["feather erection", "plumage insulation"],
    questions: [
      "why do birds puff up when it is cold outside",
      "why do birds fluff up on a freezing morning",
      "why does a bird puff up in winter",
    ],
  },
];

for (const t of TOPICS) {
  for (const q of t.questions) {
    await test(`${t.name} bridge survives the surface form: ${q}`, () => {
      const surface = S.canonicalQueryForms(q).surface;
      const bridge = S.phraseConceptBridgeTerms(surface, null, []);
      assert.ok(t.field.some((f) => bridge.includes(f)),
        `surface ${JSON.stringify(surface)} bridge ${JSON.stringify(bridge)}`);
      const focused = (S.focusedPhraseBridgeQuery(surface, null) || "").toLowerCase();
      assert.ok(t.field.some((f) => focused.includes(f)),
        `surface ${JSON.stringify(surface)} focused ${focused}`);
      const sq = S.buildStructuredQuery(surface, null).toLowerCase();
      assert.ok(t.field.some((f) => sq.includes(f)),
        `surface ${JSON.stringify(surface)} structured ${sq}`);
    });

  }
}

await test("controls: bare collision words resolve no bridge on the surface form", () => {
  const controls = [
    ["why does cheese taste sharper as it ages", "casein network"],
    ["how do I stop the shower water going cold", "bathroom acoustics"],
    ["why do birds migrate south in winter", "feather erection"],
    ["how long should I sit at a desk each day", "transient paresthesia"],
    ["how is a balloon catheter used in heart surgery", "triboelectric charging"],
    ["why can I not fall asleep before midnight", "transient paresthesia"],
    ["why do my eyes puff up when I cry", "feather erection"],
    ["why does thunder rumble after lightning", "bathroom acoustics"],
  ];
  for (const [q, field] of controls) {
    const surface = S.canonicalQueryForms(q).surface;
    const bridge = S.phraseConceptBridgeTerms(surface, null, []);
    assert.ok(!bridge.includes(field), `${q} surface ${surface} bridged to ${field}`);
    const focused = (S.focusedPhraseBridgeQuery(surface, null) || "").toLowerCase();
    assert.ok(!focused.includes(field), `${q} focused carries ${field}: ${focused}`);
  }
});

/* Handler drill, competing shelf. Engines return the
 * mechanism papers beside a larger collision shelf printing
 * the surface words, the live draw shape. The mechanism
 * papers must reach the cited set, at least two, and the
 * collision papers must not be cited. */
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

const DRILLS = [
  {
    name: "shower voice",
    q: "why does your voice sound better in the shower",
    draft: "Hard tiled walls reflect **sound** back to the singer, and **room reverberation** in the small enclosure reinforces the voice so it sounds fuller [1][2]. Bathroom acoustics add early reflections that flatter singing compared with a carpeted room [1][2]. The reverberation sustains each note briefly, which is why the voice sounds better there [1][2].",
    on: [
      { title: "Bathroom acoustics and room reverberation in small tiled enclosures", abstract: "Bathroom acoustics are shaped by hard tiled walls and a small room volume. Room reverberation and early reflections reinforce the voice while singing, so a singer hears a fuller sound in the shower than in a carpeted room. Reverberation time was measured across tiled enclosures of different sizes.", year: 2017, citations: 40 },
      { title: "Reverberation time and perceived vocal quality in small rooms", abstract: "Room reverberation changed perceived vocal quality in small reflective rooms. Longer reverberation time increased fullness ratings for singing, while absorptive surfaces reduced the effect. Early reflections from hard walls reinforced the voice.", year: 2019, citations: 25 },
      { title: "Early reflections and singing voice perception in enclosed spaces", abstract: "Early reflections in enclosed reflective spaces reinforced singing voice perception. Room acoustics with hard surfaces produced fuller perceived sound than absorptive rooms at the same vocal effort.", year: 2021, citations: 12 },
    ],
    off: [
      { title: "The smart shower that completes your smart home", abstract: "A smart shower system lets users control water flow and temperature by voice commands. The voice sound interface recognizes shower settings spoken aloud in the bathroom.", year: 2022, citations: 3 },
      { title: "Sound of my voice, a film review", abstract: "The film follows a cult leader whose voice sound design fills each shower scene with menace. The reviewer praised the sound of the voice in the shower sequence.", year: 2011, citations: 1 },
      { title: "Voice activated shower heads and water saving", abstract: "Voice sound commands start and stop the shower to save water. Users spoke to the shower head and the voice system adjusted temperature.", year: 2023, citations: 2 },
    ],
    offPattern: /smart shower|film review|shower heads/i,
  },
  {
    name: "foot fall asleep",
    q: "why does your foot fall asleep when you sit on it",
    draft: "Sitting on the limb causes **nerve compression**, which blocks signals and produces **transient paresthesia** as sensation returns [1][2]. The pins and needles feeling follows release of the compressed nerve [1][2]. Transient paresthesia fades once normal nerve conduction resumes [1][2].",
    on: [
      { title: "Transient paresthesia from nerve compression during prolonged sitting", abstract: "Sitting on a limb compresses a peripheral nerve. Nerve compression blocks signals and then releases them in a burst, producing transient paresthesia, the pins and needles feeling in the foot as sensation returns. Symptoms resolved within minutes of removing pressure.", year: 2019, citations: 45 },
      { title: "Peripheral nerve compression and transient sensory disturbance in crossed legs", abstract: "Crossing the legs compressed the common peroneal nerve and produced transient paresthesia in the leg and foot. Nerve compression duration predicted the intensity of pins and needles after release.", year: 2016, citations: 30 },
      { title: "Mechanisms of transient paresthesia after limb compression", abstract: "Transient paresthesia after limb compression reflects ectopic firing in sensory axons as nerve compression is released. The tingling in the foot and leg subsides as conduction normalizes.", year: 2020, citations: 18 },
    ],
    off: [
      { title: "Optimal procedure for the five times sit to stand test among older adults", abstract: "The five times sit to stand test measures lower limb strength. Chair height and foot placement changed completion times in older adults at risk of a fall when they sit and stand.", year: 2021, citations: 60 },
      { title: "Fall risk and foot placement when older adults sit down", abstract: "Older adults at risk of a fall placed the foot wider when they sit. Foot position predicted fall events during sitting and standing transfers.", year: 2020, citations: 44 },
      { title: "Gait training after foot fall in stroke rehabilitation", abstract: "Gait training improved foot clearance after foot fall in stroke patients who sit for long periods. Fall counts dropped as foot strength rose.", year: 2018, citations: 38 },
    ],
    offPattern: /sit to stand|fall risk|gait training/i,
  },
  {
    name: "balloon stick hair",
    q: "why does a balloon stick to your hair after you rub it on your head",
    draft: "Rubbing transfers charge by **triboelectric charging**, and the charged balloon then exerts **electrostatic attraction** on hair strands [1][2]. The balloon sticks until the static charge leaks away [1][2]. Electrostatic attraction between the charged surface and neutral hair holds it in place [1][2].",
    on: [
      { title: "Triboelectric charging and electrostatic attraction between rubbed insulators", abstract: "Rubbing a balloon on hair transfers charge by triboelectric charging. The charged balloon then exerts electrostatic attraction on hair strands and on a wall, so the balloon sticks until the charge leaks away. Static electricity measurements confirmed surface charge after rubbing.", year: 2018, citations: 70 },
      { title: "Relationship between triboelectric charging and surface modification of human hair", abstract: "Triboelectric charging of human hair was measured after contact with polymer surfaces. Electrostatic attraction between charged hair and nearby insulators increased with surface charge density, and hair strands were drawn toward the charged surface.", year: 1987, citations: 8 },
      { title: "Electrostatic attraction of hair to charged polymer surfaces", abstract: "Charged polymer surfaces attracted hair through electrostatic attraction following triboelectric charging by rubbing. Attraction force rose with transferred charge and fell as charge decayed in humid air.", year: 2015, citations: 22 },
    ],
    off: [
      { title: "Hair dye uptake and balloon expansion in cosmetic testing", abstract: "Hair dye color held when a balloon membrane model simulated scalp contact. Rubbing the dye into hair on the head changed uptake, and the balloon test predicted stick of the formulation to hair.", year: 2021, citations: 5 },
      { title: "Hair pin loop technique for balloon mitral valvotomy", abstract: "A hair pin loop stylet was used for balloon mitral valvotomy in a difficult case. The balloon catheter crossed the valve and the procedure succeeded.", year: 2014, citations: 8 },
      { title: "Balloon headgear and hair loss in helmet wearers", abstract: "Balloon headgear pressed on hair at the head and rubbing increased hair breakage. Stick of the liner to hair was measured after wear.", year: 2019, citations: 4 },
    ],
    offPattern: /hair dye|valvotomy|headgear/i,
  },
  {
    name: "birds puff up",
    q: "why do birds fluff up on a freezing morning",
    draft: "Birds raise their feathers by **feather erection**, thickening the **plumage insulation** layer and trapping air [1][2]. Trapped air slows heat loss on cold mornings [1][2]. Feather erection increases insulation most when ambient temperature falls [1][2].",
    on: [
      { title: "Feather erection and plumage insulation in birds at low temperature", abstract: "In cold air birds raise their feathers by feather erection, thickening the plumage insulation layer. Trapped air in the plumage slows heat loss, and feather erection increases insulation most when ambient temperature falls below freezing.", year: 2016, citations: 55 },
      { title: "Plumage insulation and feather fluffing in wintering songbirds", abstract: "Wintering songbirds fluff their feathers to increase plumage insulation on cold mornings. Feather erection trapped a thicker layer of still air and reduced metabolic heat production needed to maintain body temperature.", year: 2013, citations: 33 },
      { title: "Ptiloerection and thermal insulation in small passerines", abstract: "Ptiloerection raised contour feathers in small passerines exposed to cold. The erected plumage increased insulation and lowered thermal conductance compared with sleeked feathers.", year: 2011, citations: 20 },
    ],
    off: [
      { title: "Heat and cold stress suppresses cellular immune responses of chickens", abstract: "Chickens exposed to cold stress on a freezing morning showed suppressed cellular immune responses. Cold exposure reduced lymphocyte proliferation in birds kept outside.", year: 2015, citations: 30 },
      { title: "Birds at feeders on freezing mornings in suburban gardens", abstract: "Birds visited feeders more on a freezing morning. Fluff of snow on the ground changed which birds arrived first in the morning.", year: 2022, citations: 6 },
      { title: "Morning chorus timing of birds in freezing weather", abstract: "Birds sang later on a freezing morning. Morning temperature predicted chorus start across bird species in winter.", year: 2020, citations: 9 },
    ],
    offPattern: /immune responses|feeders|morning chorus/i,
  },
];

async function drill(c) {
  const realFetch = globalThis.fetch;
  const realCaches = globalThis.caches;
  const realRandom = Math.random;
  const urls = [];
  globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => false } };
  Math.random = () => 0.99;
  const ai = {
    run: async (model, input) => {
      if (model === "@cf/baai/bge-small-en-v1.5") {
        const texts = (input && input.text) || [];
        return { data: texts.map((_, i) => [1, 0.01 * (i + 1), 0.5, 0.25]) };
      }
      const joined = ((input && input.messages) || []).map((m) => String(m.content || "")).join("\n");
      if (joined.includes("ANSWER TO FACT-CHECK:")) return { response: "not json" };
      return { response: c.draft };
    },
  };
  const papers = [...c.on, ...c.off].map((p, i) => ({
    title: p.title, doi: `10.1000/next4b${i}`, pubYear: String(p.year),
    citedByCount: p.citations, authorString: "Doe J",
    journalTitle: "Journal of Examples", abstractText: p.abstract,
  }));
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url);
    urls.push(decodeURIComponent(u).toLowerCase());
    const body = typeof opts.body === "string" ? opts.body : "";
    if (/openrouter\.ai|api\.groq\.com|generativelanguage|api\.mistral\.ai|integrate\.api\.nvidia\.com/.test(u)) {
      if (body.includes("query-understanding module")) return chatRes("I cannot decide this one.");
      if (body.includes("Cerebrum Intelligence")) {
        return chatRes(JSON.stringify({
          sub_questions: [c.q], search_strategy: "search the mechanism",
          key_terms: c.q.split(" ").slice(2, 6), expected_fields: ["science"],
          complexity: "simple", needs_comparison: false, organisms: [],
          temporal_focus: "any", alternative_explanations: [],
          what_would_change_the_answer: "a contrary study",
          answer_approach: "answer directly, then the evidence",
        }));
      }
      if (body.includes("literature search specialist")) return chatRes(JSON.stringify([]));
      if (body.includes("relevance validator")) return chatRes(JSON.stringify([1, 2, 3, 4, 5, 6]));
      if (body.includes("ANSWER TO FACT-CHECK:")) return chatRes("not json");
      return chatRes(c.draft);
    }
    if (u.includes("ebi.ac.uk/europepmc")) {
      if (u.includes("BODY")) return jsonRes({ resultList: { result: [] } });
      return jsonRes({ resultList: { result: papers } });
    }
    if (u.includes("eutils.ncbi.nlm.nih.gov")) {
      if (u.includes("esearch")) return jsonRes({ esearchresult: { idlist: [] } });
      if (u.includes("esummary")) return jsonRes({ result: {} });
      return new Response("", { status: 200 });
    }
    if (u.includes("export.arxiv.org")) return new Response("", { status: 200 });
    if (u.includes("api.openalex.org")) {
      return jsonRes({ results: papers.map((p) => ({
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
      body: JSON.stringify({ query: c.q, settings: { factCheck: true } }),
    });
    const res = await S.onRequest({
      request, env, waitUntil: () => {},
      data: { ledger: S.createSubrequestLedger() },
    });
    assert.equal(res.status, 200);
    const j = await res.json();
    return { j, urls };
  } finally {
    globalThis.fetch = realFetch;
    globalThis.caches = realCaches;
    Math.random = realRandom;
  }
}

for (const c of DRILLS) {
  await test(`drill ${c.name}: mechanism cited at least two, collision shelf not cited`, async () => {
    const { j, urls } = await drill(c);
    const fieldHit = urls.some((u) =>
      /bathroom\+acoustics|room\+reverberation|transient\+paresthesia|nerve\+compression|triboelectric\+charging|electrostatic\+attraction|feather\+erection|plumage\+insulation/.test(u));
    assert.ok(fieldHit, `no executed query carried field words: ${urls.slice(0, 6).join(" | ")}`);
    assert.equal(j.synthesisMode, "ai",
      `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)}`);
    const titles = (j.sources || []).map((s) => s.title || "");
    const on = titles.filter((t) => c.on.some((p) => p.title === t));
    assert.ok(on.length >= 2,
      `mechanism cited below multiple: ${JSON.stringify(titles)}`);
    assert.ok(!titles.some((t) => c.offPattern.test(t)),
      `collision shelf cited: ${JSON.stringify(titles)}`);
  });
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

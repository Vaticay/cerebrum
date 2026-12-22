/**
 * Lane B, next5 Dec 22 2026. Batch bridges live retest on
 * production 983a3b4, probesB q01 to q10: written ai 7 of
 * 10, extractive 2, none 1, fully on question 0, partial
 * 6, off 4. Cheese cited 4 and 3 and still taught milk
 * blend and cooking comparisons, with the casein papers
 * in further reading at relevance 41 to 49 under the
 * comparison papers at 51 to 58. Foot fresh cited one
 * post covid guidance paper at relevance 66, balloon
 * fresh one catheter paper, birds fresh one oil
 * pollution paper, shower original cited speaker
 * localization beside reverberation. The bridges reach
 * the field words. The cited shelf then ranks by surface
 * and comparison engagement, so the papers that teach
 * the mechanism read after the papers that merely share
 * the topic words, and synthesis and the extractive head
 * cite the comparison shelf.
 *
 * The fix mirrors the mirror fog shelf ordering: on the
 * five bridge topics, mechanism facet papers lead the
 * cited slice, mechanism papers in the gated pool pull
 * in ahead of the off class tail, and off class papers
 * leave the slice when at least two mechanism papers
 * stand. Ordering only. The gate, the floors, and
 * retrieval are untouched, so a thin draw stays thin and
 * honest instead of padded.
 *
 * Run with: node tests/batch-bridges-next5-dec22-laneB.mjs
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

const DRILLS = [
  {
    name: "cheese stretchy",
    q: "why does cheese get stretchy when it melts",
    draft: "Heating loosens the **casein network** as fat melts and calcium crosslinks give way, so casein strands stretch into strings [1][2]. The protein network holds together while it extends, which is why melted cheese pulls in strands [1][2]. Casein strands align as the cheese is pulled, and the strands break only after long extension [1][2].",
    on: [
      { title: "Casein network structure and stretchability of mozzarella cheese on heating", abstract: "The casein network in mozzarella cheese is a protein network of casein strands joined by calcium crosslinks. On heating, fat melts, crosslinks loosen, and the casein network stretches into long strands. Stretchability falls when the network breaks or when calcium is too high.", year: 2002, citations: 126 },
      { title: "Microstructure of the casein network in melted cheese and its stretching behaviour", abstract: "Melted cheese stretches because its casein network deforms as aligned protein strands. Heating softens the network and melted fat lubricates the strands, giving stringy extension before fracture.", year: 2011, citations: 56 },
      { title: "Calcium crosslinking of casein strands controls cheese meltability and stretch", abstract: "Calcium mediated crosslinks between casein strands set how far melted cheese can stretch. Removing calcium loosens the casein network and increases meltability and strand length.", year: 2015, citations: 40 },
    ],
    off: [
      { title: "Quality evaluation of mozzarella cheese prepared from blends of cow and buffalo milk", abstract: "Mozzarella cheese from cow and buffalo milk blends was evaluated for stretchability, meltability, fat, protein and sensory scores. Buffalo milk cheese reached stretchability of 52 cm at 70 degrees and blending changed stretch and chewiness when the cheese melts.", year: 2025, citations: 0 },
      { title: "Descriptive sensory analysis of pizza cheese under microwave and conventional cooking", abstract: "Pizza cheese made from mozzarella and cheddar was scored for stretchability, tooth pull, meltability and oiliness after microwave and conventional cooking. Microwave cheese stretched more when it melts.", year: 2020, citations: 5 },
      { title: "Evaluation of mozzarella cheese quality made from different milk types and stored at different temperatures", abstract: "Mozzarella cheese quality, stretchability and melting were measured across milk types and storage temperatures. Stretchy melted cheese scores varied with storage.", year: 2025, citations: 0 },
    ],
    offPattern: /blends of cow|sensory analysis of pizza|different milk types/i,
  },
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
      { title: "Robust frame level speaker localization guided by multi channel speech enhancement", abstract: "Speaker localization in reverberation used phase difference losses to preserve inter channel relations. Sound localization accuracy improved for speech in simulated rooms.", year: 2025, citations: 3 },
      { title: "Optimizing secondary source placement for sound field reproduction", abstract: "Secondary source placement for sound field reproduction in reverberant rooms was optimized by stepwise iteration. The method avoided local optima in sound reproduction.", year: 2024, citations: 6 },
      { title: "Speech perception is similar for musicians and non musicians across conditions", abstract: "Musicians and non musicians understood speech in competing talkers and simulated room reverberation. Speech perception scores were similar across conditions.", year: 2023, citations: 9 },
    ],
    offPattern: /speaker localization|sound field reproduction|musicians and non musicians/i,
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
      { title: "Effects of oil pollution and cleaning on thermal balance of birds", abstract: "Oil pollution compromised plumage insulation in birds. Water penetrated feathers, displaced trapped air, and heat loss rose toward hypothermia. Cleaning restored thermal balance.", year: 1994, citations: 80 },
      { title: "Heat and cold stress suppresses cellular immune responses of chickens", abstract: "Chickens exposed to cold stress on a freezing morning showed suppressed cellular immune responses. Cold exposure reduced lymphocyte proliferation in birds kept outside.", year: 2015, citations: 30 },
      { title: "Birds at feeders on freezing mornings in suburban gardens", abstract: "Birds visited feeders more on a freezing morning. Fluff of snow on the ground changed which birds arrived first in the morning.", year: 2022, citations: 6 },
    ],
    offPattern: /oil pollution|immune responses|feeders/i,
  },
  {
    name: "foot fall asleep",
    q: "why does my leg fall asleep when I cross it over the other one",
    draft: "Crossing the leg causes **nerve compression**, which blocks signals and produces **transient paresthesia** as sensation returns [1][2]. The pins and needles feeling follows release of the compressed nerve [1][2]. Transient paresthesia fades once normal nerve conduction resumes [1][2].",
    on: [
      { title: "Transient paresthesia from nerve compression during prolonged sitting", abstract: "Sitting on a limb compresses a peripheral nerve. Nerve compression blocks signals and then releases them in a burst, producing transient paresthesia, the pins and needles feeling in the foot and leg as sensation returns. Symptoms resolved within minutes of removing pressure.", year: 2019, citations: 45 },
      { title: "Peripheral nerve compression and transient sensory disturbance in crossed legs", abstract: "Crossing the legs compressed the common peroneal nerve and produced transient paresthesia in the leg and foot. Nerve compression duration predicted the intensity of pins and needles after release.", year: 2016, citations: 30 },
      { title: "Mechanisms of transient paresthesia after limb compression", abstract: "Transient paresthesia after limb compression reflects ectopic firing in sensory axons as nerve compression is released. The tingling in the foot and leg subsides as conduction normalizes.", year: 2020, citations: 18 },
    ],
    off: [
      { title: "Multidisciplinary consensus guidance on neurologic sequelae in post acute sequelae of SARS CoV 2 infection", abstract: "Neurologic sequelae include numbness, paresthesia, leg pain, sleep disturbance, fall risk and brain fog. Guidance covers assessment and treatment of patients with persistent symptoms after infection.", year: 2023, citations: 300 },
      { title: "Painful diabetic peripheral neuropathy patient and physician perceptions", abstract: "Patients with diabetic peripheral neuropathy reported leg pain, numbness, paresthesia and sleep problems. Physicians underestimated symptom burden in this population.", year: 2026, citations: 2 },
      { title: "Predicting pain location from resting state brain fMRI", abstract: "Brain connectivity patterns predicted pain location in the leg and foot. Cross decomposition revealed mechanistic pain types and sleep related signals.", year: 2026, citations: 4 },
    ],
    offPattern: /post acute sequelae|diabetic peripheral neuropathy|pain location/i,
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
      { title: "Triboelectric charging of polytetrafluoroethylene antithrombotic catheters", abstract: "Triboelectric charging of catheter tubes produced negative surface potential. Rubbing the inner wall with a glass rod charged the catheter and discouraged blood coagulation on the surface.", year: 2019, citations: 15 },
      { title: "Hair dye uptake and balloon expansion in cosmetic testing", abstract: "Hair dye color held when a balloon membrane model simulated scalp contact. Rubbing the dye into hair on the head changed uptake, and the balloon test predicted stick of the formulation to hair.", year: 2021, citations: 5 },
      { title: "Hair pin loop technique for balloon mitral valvotomy", abstract: "A hair pin loop stylet was used for balloon mitral valvotomy in a difficult case. The balloon catheter crossed the valve and the procedure succeeded.", year: 2014, citations: 8 },
    ],
    offPattern: /catheters|hair dye|valvotomy/i,
  },
];

for (const c of DRILLS) {
  await test(`${c.name} shape resolves and mechanism papers carry facets`, () => {
    assert.equal(typeof S.bridgeMechanismTopic, "function",
      "bridgeMechanismTopic is not exported");
    assert.ok(S.bridgeMechanismTopic(c.q), `no topic for ${c.q}`);
    for (const p of c.on) {
      assert.ok(S.bridgeMechanismFacets(p, c.q) >= 2,
        `mechanism facets below two: ${p.title} got ${S.bridgeMechanismFacets(p, c.q)}`);
      assert.ok(!S.bridgeMechanismOffClass(p, c.q),
        `mechanism paper read as off class: ${p.title}`);
    }
    for (const p of c.off) {
      assert.ok(S.bridgeMechanismOffClass(p, c.q),
        `off paper not read as off class: ${p.title}`);
    }
  });
}

await test("controls: collision questions resolve no bridge mechanism topic", () => {
  const controls = [
    "why does cheese taste sharper as it ages",
    "how do I stop the shower water going cold",
    "why do birds migrate south in winter",
    "how long should I sit at a desk each day",
    "how is a balloon catheter used in heart surgery",
    "why can I not fall asleep before midnight",
    "why do my eyes puff up when I cry",
    "why does thunder rumble after lightning",
  ];
  for (const q of controls) {
    assert.equal(S.bridgeMechanismTopic(q), null, `${q} resolved a topic`);
  }
});

await test("ordering: mechanism papers lead and off class leaves the slice", () => {
  for (const c of DRILLS) {
    const shelf = [...c.off, c.on[0]];
    const pool = [...shelf, c.on[1], c.on[2]];
    const ordered = S.orderShelfForBridgeMechanism(shelf, pool, c.q);
    const titles = ordered.map((p) => p.title);
    assert.ok(c.on.some((p) => p.title === titles[0]),
      `${c.name} head is not mechanism: ${JSON.stringify(titles)}`);
    assert.ok(titles.filter((t) => c.on.some((p) => p.title === t)).length >= 2,
      `${c.name} mechanism below multiple: ${JSON.stringify(titles)}`);
    assert.ok(!titles.some((t) => c.offPattern.test(t)),
      `${c.name} off class kept: ${JSON.stringify(titles)}`);
  }
});

await test("ordering: thin draw with one mechanism paper trims nothing", () => {
  const c = DRILLS[0];
  const shelf = [c.off[0], c.on[0], c.off[1]];
  const ordered = S.orderShelfForBridgeMechanism(shelf, shelf, c.q);
  assert.equal(ordered.length, 3);
  assert.equal(ordered[0].title, c.on[0].title);
});

/* Handler drill, competing shelf in the live shape: the
 * comparison and collision papers print the surface words
 * and score first, the mechanism papers sit beside them.
 * The mechanism papers must reach the cited set, at
 * least two, and the off shelf must not be cited. */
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
    title: p.title, doi: `10.1000/next5b${i}`, pubYear: String(p.year),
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
  await test(`drill ${c.name}: mechanism cited at least two, off shelf not cited`, async () => {
    const { j } = await drill(c);
    assert.equal(j.synthesisMode, "ai",
      `served ${j.synthesisMode}: ${String(j.answer || "").slice(0, 240)}`);
    const titles = (j.sources || []).map((s) => s.title || "");
    const on = titles.filter((t) => c.on.some((p) => p.title === t));
    assert.ok(on.length >= 2,
      `mechanism cited below multiple: ${JSON.stringify(titles)}`);
    assert.ok(!titles.some((t) => c.offPattern.test(t)),
      `off shelf cited: ${JSON.stringify(titles)}`);
  });
}

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

/* Lane C search smart, Dec 30: query expansion and carrier
 * vocabulary breadth for plain method and mechanism questions.
 * Plain mismatched everyday language only, several phrasings per
 * topic, kin topics beside the two live specimens (lead in
 * drinking water empty, dough rising shelf gated to zero on
 * f3419e5). Retrieval only: carrier words reach the focused
 * bridge string, the zero citable rescue, the method leg, and
 * the gather lookup attachment. The citation gate is lane B.
 * Run: node tests/searchsmart-dec30-laneC.mjs
 */
import { strict as assert } from "node:assert";
import * as S from "../functions/api/search.js";

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; console.log("  ok " + name); }
  catch (e) { failures.push(name); console.log("  FAIL " + name + "\n      " + e.message); }
}

const LEAD = [
  "how do people tell if there is lead in their drinking water",
  "how can i check if my tap water has lead in it",
  "what test shows whether lead is in your water at home",
  "how do you find out if theres lead coming out of your faucet",
];
const PRESENCE_KIN = [
  "how do you test soil for arsenic",
  "how can you tell if theres mold growing in your walls",
  "how do people check if their well water has bacteria in it",
  "what test tells you whether paint has lead in it",
];
const DOUGH = [
  "why does dough get bigger when you leave it sitting out",
  "why does bread dough puff up after a while on the counter",
  "what makes pizza dough rise and get full of bubbles",
  "why does sourdough swell up overnight",
  "why does bread rise before you bake it",
  "what makes cake batter puff up in the oven",
];

test("presence method phrasings resolve measurement intent", () => {
  for (const q of [...LEAD, ...PRESENCE_KIN]) {
    assert.equal(S.detectMeasurementIntent(q), true, q);
  }
});

test("presence carrier names detection vocabulary, not enzyme assay words", () => {
  for (const q of [...LEAD, ...PRESENCE_KIN]) {
    const carrier = S.everydayCarrierFor(q);
    assert.ok(carrier, "no carrier: " + q);
    assert.equal(carrier.kind, "presence method", q);
    for (const w of ["detection", "determination", "analysis"]) {
      assert.ok(carrier.vocabulary.includes(w), q + " missing " + w);
    }
    assert.ok(!carrier.vocabulary.includes("activity"), q + " carries activity");
  }
});

test("lead focused bridge speaks field words beside the subject", () => {
  for (const q of LEAD) {
    const bridge = S.focusedPhraseBridgeQuery(q, null);
    assert.ok(bridge, "no bridge: " + q);
    assert.ok(/\blead\b/.test(bridge), bridge);
    assert.ok(/\b(detection|determination|analysis|monitoring)\b/.test(bridge), bridge);
    assert.ok(!/\b(sitting|leaves|activity|assay)\b/.test(bridge), bridge);
  }
});

test("lead method leg keeps short subject words and presence vocabulary", () => {
  for (const q of LEAD) {
    const dyn = new Map();
    S.attachMeasurementVocabulary(q, dyn);
    const leg = S.methodLegQuery(q, "LANE QUERY", dyn);
    assert.notEqual(leg, "LANE QUERY", q);
    assert.ok(/\blead\b/.test(leg), leg);
    assert.ok(/\b(detection|determination|analysis)\b/.test(leg), leg);
    assert.ok(!/\bactivity\b/.test(leg), leg);
  }
});

test("presence attachment hangs detection words on the intent term, lookup only", () => {
  const dyn = new Map();
  const term = S.attachMeasurementVocabulary(LEAD[0], dyn);
  assert.ok(term, "no intent term for tell if presence ask");
  const set = [...(dyn.get(term) || [])];
  assert.ok(set.includes("detection"), set.join(" "));
  assert.ok(set.includes("determination"), set.join(" "));
});

test("dough phrasings resolve the leavened expansion carrier", () => {
  for (const q of DOUGH) {
    const carrier = S.everydayCarrierFor(q);
    assert.ok(carrier, "no carrier: " + q);
    assert.equal(carrier.kind, "leavened expansion", q);
    const vocab = carrier.vocabulary.join(" ");
    assert.ok(/fermentation|leavening/.test(vocab), q + " vocab " + vocab);
    assert.ok(/carbon dioxide|gas production/.test(vocab), q + " vocab " + vocab);
  }
});

test("dough focused bridge and zero citable rescue speak field words", () => {
  for (const q of DOUGH) {
    const bridge = S.focusedPhraseBridgeQuery(q, null);
    assert.ok(bridge, "no bridge: " + q);
    assert.ok(/fermentation|leavening/.test(bridge), bridge);
    assert.ok(!/\b(sitting|leaves|counter|overnight)\b/.test(bridge), bridge);
    const rescue = S.zeroCitableRescueQuery(q, null);
    assert.ok(/fermentation|leavening/.test(rescue), rescue);
  }
});

test("dough why questions are plain why, glued scene constraints drop", () => {
  for (const q of DOUGH.filter((x) => x.startsWith("why"))) {
    assert.equal(S.isPlainWhyQuestion(q), true, q);
    const analysis = S.analyzeQuery(q);
    assert.ok(!analysis.constraints.some((c) => /sitting|counter|overnight/.test(c.phrase)),
      q + " constraints " + JSON.stringify(analysis.constraints));
  }
});

test("carrier boolean ANDs subject beside field words, scene words out", () => {
  for (const q of LEAD) {
    const dyn = new Map();
    S.attachMeasurementVocabulary(q, dyn);
    const boolean = S.buildStructuredQuery(q, dyn);
    assert.ok(/\blead\b/.test(boolean), boolean);
    assert.ok(/detection/.test(boolean) && /determination/.test(boolean), boolean);
    assert.ok(/ AND /.test(boolean), boolean);
  }
  for (const q of DOUGH) {
    const dyn = new Map();
    S.attachEverydayCarrierVocabulary(q, dyn);
    const boolean = S.buildStructuredQuery(q, dyn);
    // Merge note (2026-12-30): lane B dough bridge boolean
    // supersedes the carrier boolean for dough shapes, so
    // the field words read yeast fermentation and carbon
    // dioxide here. Leavening still rides the carrier
    // strings proven above.
    assert.ok(/fermentation/.test(boolean) && /carbon dioxide/.test(boolean), boolean);
    assert.ok(!/\b(sitting|leave|counter|overnight)\b/.test(boolean), boolean);
  }
});

test("carrier attachment puts field words in the gather lookup only", () => {
  const dyn = new Map();
  const carrier = S.attachEverydayCarrierVocabulary(DOUGH[0], dyn);
  assert.ok(carrier && carrier.kind === "leavened expansion");
  const all = [...dyn.values()].flatMap((s) => [...s]).join(" ");
  assert.ok(/fermentation|leavening/.test(all), all);
});

test("gas escape and generic expansion kin topics carry field words", () => {
  const fizz = S.everydayCarrierFor("why does kombucha fizz when you open the bottle");
  assert.ok(fizz && /carbon dioxide|effervescence|bubble/.test(fizz.vocabulary.join(" ")),
    JSON.stringify(fizz));
  const swell = S.everydayCarrierFor("why do beans swell up when you soak them overnight");
  assert.ok(swell && /swelling|water uptake|hydration|expansion/.test(swell.vocabulary.join(" ")),
    JSON.stringify(swell));
});

test("controls keep their shipped shape", () => {
  // Enzyme activity method ask keeps assay vocabulary, no presence carrier.
  const enzyme = "how do people tell how active an enzyme is";
  assert.equal(S.everydayCarrierFor(enzyme), null);
  const leg = S.methodLegQuery(enzyme, "LANE", new Map());
  assert.ok(/\bassay\b/.test(leg), leg);
  // Mechanism controls resolve no carrier and no method intent.
  for (const q of ["how do bees make honey", "why does ice float on water",
                   "how does a steam engine work"]) {
    assert.equal(S.everydayCarrierFor(q), null, q);
    assert.equal(S.detectMeasurementIntent(q), false, q);
  }
  // Curated soda bridge still wins over the gas carrier.
  const soda = S.focusedPhraseBridgeQuery("why does soda fizz when you open it", null);
  assert.ok(/carbon dioxide solubility/.test(soda), soda);
  // A stated quantity why question is not plain why.
  assert.equal(S.isPlainWhyQuestion("why does dough rise 2 inches in an hour"), false);
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

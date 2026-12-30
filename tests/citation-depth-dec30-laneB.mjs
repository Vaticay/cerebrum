/**
 * Lane B, answers wave five Dec 30 2026. Base live fd07bc9.
 * Specimens from answers4 probes-after: ears eyes hiccups toast
 * onion cited one source over shelves of 11 to 14 papers with
 * finalList 7 to 8, cited at least two only 5 of 10. Plain
 * mismatched questions only. Multiple sources is the bar: one
 * source defeats the purpose. Free fleet only.
 *
 * Run with: node tests/citation-depth-dec30-laneB.mjs
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = await import(join(root, "functions/api/search.js"));
const src = readFileSync(join(root, "functions/api/search.js"), "utf8");

let passed = 0;
const failures = [];
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failures.push({ name, error: e }); console.log(`  ✗ ${name}\n      ${e.message}`); }
}

const paper = (title, abstract) => ({ title, journal: "J", year: 2021, abstract });
const long = (seed, n) => (seed + " ").repeat(Math.ceil(n / (seed.length + 1))).slice(0, n);

// Eyes shape: a long digest leads the shelf and the mechanism
// papers sit behind it. The compact prompt budget used to break
// on the long paper, so synthesis saw one or two papers and
// could only ever cite one, whatever the shelf held.
await test("prompt paper count: a long lead paper cannot starve the shown set under three", () => {
  const shelf = [
    paper("Dry eye disease, a long digest of treatments",
      long("Dry eye symptoms, tear film break up, meibomian glands and treatment options are reviewed at length.", 3400)),
    paper("Corneal nerves and the blink reflex",
      long("Corneal nerve endings sense drying of the eye surface. The trigeminal reflex drives blinking and tear release, and the tear film spreads again with each blink.", 1500)),
    paper("Tear film evaporation between blinks",
      long("Between blinks the tear film thins as water evaporates. When the film breaks up, corneal nerves fire and the surface stings until the next blink rewets it.", 1400)),
    paper("Blink rate falls during screen work",
      long("Blink rate drops while people stare at screens, so the tear film stays exposed longer and evaporation outruns tear production.", 900)),
    paper("Meibomian lipid layer slows evaporation",
      long("The lipid layer from the meibomian glands slows tear evaporation and keeps the film stable between blinks.", 800)),
  ];
  const plan = S.compactShownPlan(shelf);
  assert.ok(plan.shownCount >= 3,
    "shown set starved under three by a long lead paper: " + JSON.stringify(plan));
  assert.ok(plan.indices.includes(2) && plan.indices.includes(3),
    "mechanism papers behind the digest never reach the prompt: " + JSON.stringify(plan.indices));
  const total = plan.indices.reduce((n, idx) =>
    n + Math.min(shelf[idx - 1].abstract.length, plan.abstractCap) + shelf[idx - 1].title.length + 120, 0);
  assert.ok(total <= 5200, "shown set busts the compact budget: " + total);
  assert.ok(src.includes("compactShownPlan(evidencePapers, {"),
    "the compact prompt does not use the shown plan");
});

await test("prompt ordering: shown papers keep shelf numbers so markers still bind", () => {
  const shelf = [
    paper("First", long("Alpha mechanism words fill this abstract with detail.", 2000)),
    paper("Second", long("Beta mechanism words fill this abstract with detail.", 2000)),
    paper("Third", long("Gamma mechanism words fill this abstract with detail.", 2000)),
    paper("Fourth", long("Delta mechanism words fill this abstract with detail.", 400)),
  ];
  const plan = S.compactShownPlan(shelf);
  assert.deepEqual(plan.indices, [...plan.indices].sort((a, b) => a - b),
    "shown indices out of shelf order");
  assert.ok(plan.shownCount >= 3, "three paper shelf shows under three");
  assert.ok(src.includes("restrictCitationsToShown(answer, compactShownCount)")
    || src.includes("compactShownIndices"),
    "citation eligibility no longer tracks the shown set");
});

// Race shape: a fast draft citing one paper scored at the
// ceiling on binding rate and closed the race on the short
// grace, ahead of a deeper draft seconds behind it.
await test("race scoring: a deeper cited draft outscores a one source draft", () => {
  const papers = [
    paper("Eustachian tube function during air travel",
      "Cabin pressure falls as the plane climbs. The eustachian tube opens when a person swallows or yawns, and air moves between the middle ear and the throat until pressure on both sides of the eardrum matches."),
    paper("Middle ear pressure equalization in flight",
      "Middle ear pressure tracks ambient pressure only when the eustachian tube opens. Swallowing and yawning open the tube. A sudden opening equalizes the pressure and the eardrum snaps back, which the person hears as a pop."),
    paper("Barotrauma when the tube stays shut",
      "When the eustachian tube does not open, pressure difference stretches the eardrum and pain follows. Repeated swallowing usually opens the tube and the pressure equalizes."),
  ];
  const one = "## The short answer\n\n**Cabin pressure** falls as the plane climbs, and the **eustachian tube** opens when a person swallows or yawns so air moves between the middle ear and the throat until pressure matches [1]. Air moves between the middle ear and the throat each time the tube opens during the climb [1]. Pressure on both sides of the eardrum matches once enough air has moved through the open tube [1].";
  const three = one + " A sudden opening equalizes the pressure and the eardrum snaps back, which the person hears as a pop [2]. When the tube does not open, the pressure difference stretches the eardrum and pain follows [3].";
  const sOne = S.scoreAnswerQuality(one, "why do my ears pop on a plane", { papers });
  const sThree = S.scoreAnswerQuality(three, "why do my ears pop on a plane", { papers });
  assert.ok(sThree > sOne,
    "one source draft scores at or above the three source draft: " + sOne + " vs " + sThree);
});

await test("race grace: a one source first finisher holds the race for a deeper draft", async () => {
  const papers = [
    paper("Diaphragm spasm and the hiccup reflex",
      "A hiccup is a sudden diaphragm spasm followed by the glottis snapping shut. The phrenic nerve carries the signal to the diaphragm, and the abrupt stop of incoming air makes the hic sound."),
    paper("Vagus and phrenic pathways in hiccups",
      "Irritation along the vagus nerve or the phrenic nerve can trigger the hiccup reflex arc. The diaphragm contracts, the glottis closes, and the cycle repeats until the reflex settles."),
  ];
  const fast = Promise.resolve({
    answer: "## The short answer\n\n**A hiccup** is a sudden **diaphragm** spasm followed by the glottis snapping shut, and the abrupt stop of incoming air makes the hic sound [1].",
    model: "fast-one-source",
  });
  const deeper = new Promise((res) => setTimeout(() => res({
    answer: "## The short answer\n\n**A hiccup** is a sudden **diaphragm** spasm followed by the glottis snapping shut, and the abrupt stop of incoming air makes the hic sound [1]. Irritation along the vagus nerve or the phrenic nerve can trigger the reflex arc, and the cycle repeats until it settles [2].",
    model: "deeper",
  }), 900));
  const winner = await S.raceBest([fast, deeper], "why do i get hiccups out of nowhere", 200, 3, { papers });
  assert.equal(winner.model, "deeper",
    "one source draft closed the race ahead of the deeper draft");
});

// Depth retry shape: the retry reraced the same compact prompt
// that showed fewer papers than the target, asking for three
// citations from a prompt holding one or two papers.
await test("depth retry prompt: shown under target switches to pinned papers", () => {
  const shelf = [
    paper("Bread crust browning chemistry",
      "Heat drives the Maillard reaction between amino acids and sugars in the crust. The reaction products are brown pigments and roasted flavors, and the surface must dry before it can get hot enough."),
    paper("Maillard reaction in baked foods",
      "The Maillard reaction needs amino acids, reducing sugars and high surface temperature. Water slows it, so browning starts once the crust dries in the heat."),
    paper("Crust color and baking temperature",
      "Crust color deepens with oven temperature and time. The brown pigments form faster as the surface dries and passes the boiling point of water."),
  ];
  const compact = [
    { role: "system", content: "compact system" },
    { role: "user", content: "[1] Bread crust browning chemistry only" },
  ];
  const msgs = S.buildDepthRetryMessages({
    compactMessages: compact, shownCount: 1, target: 3,
    query: "why does bread turn brown in the toaster",
    searchQuery: "why does bread turn brown in the toaster",
    papers: shelf,
  });
  const joined = msgs.map((m) => m.content).join("\n");
  assert.ok(joined.includes("[2]") && joined.includes("[3]"),
    "depth retry still asks for three citations from a one paper prompt");
  assert.match(joined, /at least two different papers/i,
    "depth retry prompt does not force a second paper");
  const same = S.buildDepthRetryMessages({
    compactMessages: compact, shownCount: 4, target: 3,
    query: "why does bread turn brown in the toaster",
    searchQuery: "why does bread turn brown in the toaster",
    papers: shelf,
  });
  assert.match(same.map((m) => m.content).join("\n"), /Cite at least 3 different sources/,
    "depth retry lost the compact prompt path when the shown set is deep enough");
  assert.ok(src.includes("buildDepthRetryMessages({"),
    "the depth retry site does not use the depth prompt builder");
});

// Pinned shape: the second paper never pinned when its abstract
// was missing or the first papers were off class, so the pinned
// rung itself could only cite one.
await test("second paper pinned: pinned set reaches two on a deep shelf", () => {
  const shelf = [
    paper("Onion lachrymatory factor synthesis",
      "Cutting an onion mixes enzymes with sulfur compounds and releases lachrymatory factor. The gas reaches the cornea and trigeminal nerve endings fire, driving reflex tearing."),
    { title: "Corneal trigeminal reflex and reflex tearing", journal: "J", year: 2020, abstract: "" },
    paper("Tear film response to corneal irritation",
      "Corneal irritation triggers reflex tearing through trigeminal afferents. Tears dilute and wash away the irritant from the eye surface."),
  ];
  const pinned = S.pinnedShelfIndices(shelf, "why do onions make my eyes water");
  assert.ok(pinned.length >= 2,
    "pinned set stuck at one on a deep shelf: " + JSON.stringify(pinned));
  assert.ok(pinned.includes(1), "lead mechanism paper not pinned");
});

// Post checker shape: pinned fired before the checker, the
// checker then cut the answer to one cited source, and the
// post checker rescue stood down because pinned had fired.
await test("post checker rescue: a checker cut to one cited source earns a second pinned race", () => {
  const plan = S.claimDepthRescuePlan({
    citedCount: 1, evidenceCount: 11, pinnedAttempted: true, checkerDropped: true,
  });
  assert.equal(plan.fire, true,
    "post checker rescue still blocked by the earlier pinned attempt");
  const spent = S.claimDepthRescuePlan({
    citedCount: 1, evidenceCount: 11, pinnedAttempted: true, checkerDropped: false,
  });
  assert.equal(spent.fire, false,
    "pinned refires with no checker cut to justify it");
  assert.ok(src.includes("checkerDropped"),
    "the post checker site does not report the checker cut");
});

// Admission framing shape: the mechanical scope line claimed no
// second retrieved source addresses the question while the shelf
// held eleven papers. That false line then framed the answer.
await test("admission line: deep shelf scope wording never claims no second source exists", () => {
  const answer = "## The short answer\n\nCutting an onion releases a gas that reaches the cornea, and trigeminal nerve endings fire and drive reflex tearing [1].";
  const deep = S.scopeSingleSourceAnswer(answer, { shelfCount: 11 });
  assert.ok(!/no second retrieved source addresses/i.test(deep),
    "deep shelf answer still claims no second source addresses the question");
  assert.match(deep, /only one of the retrieved studies is cited/i,
    "deep shelf scope line missing");
  const reconciled = S.reconcileSingleSourceScope(deep, 2, 11);
  assert.ok(!/only one of the retrieved studies is cited/i.test(reconciled),
    "deep shelf scope line survives a two source final count");
  const thin = S.scopeSingleSourceAnswer(answer, { shelfCount: 1 });
  assert.ok(thin.includes(S.SINGLE_SOURCE_SCOPE_LINE),
    "one paper shelf lost its honest scope line");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

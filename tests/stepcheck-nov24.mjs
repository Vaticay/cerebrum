/**
 * Step checker, first slice (2026-11-24, Tutor Desk redesign wave).
 *
 * Governing spec: ~/workspace/cerebrum-derive-teardown-nov24/
 * step-checker-spec-nov24.md. The bank follows the spec test rule:
 * problems are worded in plain everyday language, broken steps are
 * planted at known positions, and the checker must flag the planted
 * step itself, never just the final answer.
 *
 *   A. Ten worked algebra problems with one planted broken step
 *      each. Exactly one step may flag, at the planted position,
 *      with the planted error kind named.
 *   B. Ten clean worked problems. No step may flag.
 *   C. Ten claim against a paper cases in the shapes the statements
 *      pipeline produces: supported, contradicting, mentioning
 *      only, no evidence, and split reception.
 *   D. The honesty rails: tutor card order and dispute, cannot
 *      check for kinds and shapes outside the slice, the
 *      justification gate on a supported verdict, and no dash
 *      characters in any generated string.
 */
import { strict as assert } from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const {
  createStep,
  checkStep,
  checkSequence,
  disputeStep,
} = await import(join(root, "functions/lib/stepcheck.mjs"));

const failures = [];
let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log("ok   " + name); }
  catch (e) { failures.push({ name, error: e }); console.log("FAIL " + name + "\n     " + String(e && e.message || e)); }
}

const generatedStrings = [];
function collect(result) {
  if (!result) return;
  for (const key of ["reason", "rule"]) if (result[key]) generatedStrings.push(String(result[key]));
  if (result.tutorCard) {
    generatedStrings.push(result.tutorCard.question, result.tutorCard.why, result.tutorCard.nextMove, result.tutorCard.dispute.label);
  }
}

function alg(statement, justification) {
  return createStep({ kind: "algebra line", statement, justification });
}

/* ---------------- A. Planted broken steps ---------------- */

const BROKEN = [
  {
    name: "sign flip when a constant moves across",
    prompt: "A rectangle garden has a perimeter of 26 metres. One side is x metres and the other side is x plus 3 metres. Work out x.",
    planted: 3,
    kind: "sign flip",
    lines: [
      ["2(x + 3) + 2x = 26", "perimeter is both sides doubled and added"],
      ["4x + 6 = 26", "expand the brackets and collect the x terms"],
      ["4x = 26 + 6", "move the 6 across to the right side"],
      ["4x = 32", "add the numbers on the right"],
      ["x = 8", "divide both sides by 4"],
    ],
  },
  {
    name: "a term dropped while rearranging",
    prompt: "Five lots of a number take away 10 comes to three lots of the number plus 4. Find the number.",
    planted: 3,
    kind: "term dropped",
    lines: [
      ["5(x - 2) = 3x + 4", "five lots of the number minus 2"],
      ["5x - 10 = 3x + 4", "expand the brackets"],
      ["5x = 3x + 4", "move the 10 across"],
      ["2x = 4", "take 3x away from both sides"],
      ["x = 2", "divide both sides by 2"],
    ],
  },
  {
    name: "a change applied to one side only",
    prompt: "Four times a number is 20. Find the number, and watch the working closely.",
    planted: 2,
    kind: "one side only",
    lines: [
      ["4x = 20", "given in the problem"],
      ["4x + 3 = 20", "add 3 to make the left side bigger"],
      ["4x = 17", "take the 3 back off the left side"],
    ],
  },
  {
    name: "an arithmetic slip in the final division",
    prompt: "Six boxes weigh 42 kilos altogether and every box weighs the same. How heavy is one box?",
    planted: 2,
    kind: "arithmetic slip",
    lines: [
      ["6x = 42", "six boxes at x kilos each make 42 kilos"],
      ["x = 8", "divide both sides by 6"],
      ["6x = 48", "check the answer by multiplying back"],
    ],
  },
  {
    name: "a sign flip while expanding brackets",
    prompt: "Double a number plus 3, all of it, comes to 14. Find the number.",
    planted: 2,
    kind: "sign flip",
    lines: [
      ["2(x + 3) = 14", "double the number plus 3"],
      ["2x - 6 = 14", "expand the brackets"],
      ["2x = 20", "move the 6 across and flip its sign"],
      ["x = 10", "divide both sides by 2"],
    ],
  },
  {
    name: "a sign flip when an x term moves across",
    prompt: "Five times a number is three times the number plus 12. Find the number.",
    planted: 2,
    kind: "sign flip",
    lines: [
      ["5x = 3x + 12", "given in the problem"],
      ["5x + 3x = 12", "bring the 3x over to the left"],
      ["8x = 12", "collect the x terms"],
      ["x = 3/2", "divide both sides by 8"],
    ],
  },
  {
    name: "an x term dropped while rearranging",
    prompt: "Nine times a number is three times the number plus 24. Find the number.",
    planted: 2,
    kind: "term dropped",
    lines: [
      ["9x = 3x + 24", "given in the problem"],
      ["9x = 24", "take the 3x away"],
      ["x = 8/3", "divide both sides by 9"],
    ],
  },
  {
    name: "only one side multiplied through",
    prompt: "A number divided by 3 is 6. Find the number.",
    planted: 2,
    kind: "one side only",
    lines: [
      ["x/3 = 6", "given in the problem"],
      ["x = 6", "the 3 cancels so the number stays 6"],
    ],
  },
  {
    name: "an arithmetic slip after a clean step",
    prompt: "Eight times a number plus 4 is 36. Find the number.",
    planted: 3,
    kind: "arithmetic slip",
    lines: [
      ["8x + 4 = 36", "given in the problem"],
      ["8x = 32", "take 4 away from both sides"],
      ["x = 5", "divide both sides by 8"],
    ],
  },
  {
    name: "a sign flip when a negative constant moves",
    prompt: "Four times a number take away 6 is 22. Find the number.",
    planted: 2,
    kind: "sign flip",
    lines: [
      ["4x - 6 = 22", "given in the problem"],
      ["4x = 22 - 6", "move the 6 across to the right side"],
      ["4x = 16", "work out the right side"],
      ["x = 4", "divide both sides by 4"],
    ],
  },
];

for (const prob of BROKEN) {
  await test("broken: " + prob.name, async () => {
    const steps = prob.lines.map(([statement, justification], i) =>
      alg(statement, justification));
    const { results, firstBrokenPosition } = checkSequence(steps);
    results.forEach(collect);
    const brokenAt = [];
    results.forEach((r, i) => { if (r.state === "broken") brokenAt.push(i + 1); });
    assert.deepEqual(brokenAt, [prob.planted],
      "expected exactly one broken step at position " + prob.planted + ", got " + JSON.stringify(brokenAt));
    assert.equal(firstBrokenPosition, prob.planted);
    const planted = results[prob.planted - 1];
    assert.equal(planted.errorKind, prob.kind,
      "expected error kind " + prob.kind + ", got " + planted.errorKind);
    assert.ok(planted.tutorCard, "broken step carries no tutor card");
    results.forEach((r, i) => {
      if (i + 1 !== prob.planted) {
        assert.equal(r.state, "supported", "step " + (i + 1) + " should be supported, got " + r.state);
      }
    });
  });
}

/* ---------------- B. Clean problems ---------------- */

const CLEAN = [
  ["Three times a number plus 5 is 20.", [
    ["3x + 5 = 20", "given in the problem"],
    ["3x = 15", "take 5 away from both sides"],
    ["x = 5", "divide both sides by 3"],
  ]],
  ["Double a number plus 4, all of it, is 18.", [
    ["2(x + 4) = 18", "double the number plus 4"],
    ["2x + 8 = 18", "expand the brackets"],
    ["2x = 10", "take 8 away from both sides"],
    ["x = 5", "divide both sides by 2"],
  ]],
  ["Half a number plus 3 is 9.", [
    ["x/2 + 3 = 9", "given in the problem"],
    ["x/2 = 6", "take 3 away from both sides"],
    ["x = 12", "multiply both sides by 2"],
  ]],
  ["Five times a number is twice the number plus 21.", [
    ["5x = 2x + 21", "given in the problem"],
    ["3x = 21", "take 2x away from both sides"],
    ["x = 7", "divide both sides by 3"],
  ]],
  ["Two and a half times a number is 10.", [
    ["2.5x = 10", "given in the problem"],
    ["x = 4", "divide both sides by 2.5"],
  ]],
  ["Three lots of a number minus 4 is twice the number plus 5.", [
    ["3(x - 4) = 2x + 5", "three lots of the number minus 4"],
    ["3x - 12 = 2x + 5", "expand the brackets"],
    ["3x = 2x + 17", "move the 12 across and flip its sign"],
    ["x = 17", "take 2x away from both sides"],
  ]],
  ["Negative two times a number plus 8 is 2.", [
    ["-2x + 8 = 2", "given in the problem"],
    ["-2x = -6", "take 8 away from both sides"],
    ["x = 3", "divide both sides by negative 2"],
  ]],
  ["Half a number plus one and a half is 6.", [
    ["0.5x + 1.5 = 6", "given in the problem"],
    ["0.5x = 4.5", "take 1.5 away from both sides"],
    ["x = 9", "divide both sides by 0.5"],
  ]],
  ["Seven times a number minus 3 is four times the number plus 9.", [
    ["7x - 3 = 4x + 9", "given in the problem"],
    ["7x = 4x + 12", "move the 3 across and flip its sign"],
    ["3x = 12", "take 4x away from both sides"],
    ["x = 4", "divide both sides by 3"],
  ]],
  ["A third of a number plus another third of it is 10.", [
    ["x/3 + x/3 = 10", "given in the problem"],
    ["2x/3 = 10", "collect the thirds"],
    ["2x = 30", "multiply both sides by 3"],
    ["x = 15", "divide both sides by 2"],
  ]],
];

for (const [prompt, lines] of CLEAN) {
  await test("clean: " + prompt, async () => {
    const steps = lines.map(([statement, justification]) => alg(statement, justification));
    const { results, firstBrokenPosition } = checkSequence(steps);
    results.forEach(collect);
    assert.equal(firstBrokenPosition, null, "a clean problem flagged a step");
    results.forEach((r, i) => {
      assert.equal(r.state, "supported", "step " + (i + 1) + " should be supported, got " + r.state + " (" + r.reason + ")");
    });
  });
}

/* ---------------- C. Claims against a paper ---------------- */

function claimStep(statement, doi) {
  return createStep({
    kind: "claim against a paper",
    statement,
    justification: "the claim is checked against the citing sentences held for the paper",
    source: { doi },
  });
}

function item(sentence, stance, title, year, doi) {
  return { sentence, stance, intents: ["result"], influential: false, citing: { title, year, doi } };
}

const CLAIM_CASES = [
  {
    name: "supported by several citing sentences",
    statement: "Sugar does not raise activity levels in children in controlled challenge trials.",
    doi: "10.1001/jama.1995.03530180022024",
    evidence: {
      status: "ready",
      items: [
        item("In their meta analysis of controlled studies, Wolraich and colleagues found no effect of sugar on the behaviour or cognition of children.", "supporting", "Sugar and child behaviour, a review of the evidence", 2001, "10.1000/fixture101"),
        item("Our results agree with earlier challenge studies showing that sugar ingestion does not increase activity in children.", "supporting", "Diet and classroom behaviour in primary schools", 2010, "10.1000/fixture102"),
        item("Parents in the sugar condition rated their children as more active, although the children had received placebo.", "supporting", "Expectancy effects in parent ratings of hyperactivity", 1994, "10.1000/fixture103"),
        item("Wolraich et al. studied sugar and behaviour in a 1995 meta analysis.", "mentioning", "Sweeteners in the paediatric diet", 2018, "10.1000/fixture104"),
      ],
    },
    expect: "supported",
  },
  {
    name: "supported, evidence in raw stored row shape",
    statement: "Brief behavioural therapy improves sleep continuity in older adults.",
    doi: "10.1000/fixture200",
    evidence: [
      { context: "Consistent with the findings of the anchor trial, participants receiving brief behavioural therapy showed improved sleep continuity at follow up.", stance: "supporting", citing_title: "Behavioural sleep treatments in later life", citing_year: 2021, citing_doi: "10.1000/fixture201" },
      { context: "The anchor trial is among the most cited in behavioural sleep medicine.", stance: "mentioning", citing_title: "A field overview", citing_year: 2023, citing_doi: "10.1000/fixture202" },
    ],
    expect: "supported",
  },
  {
    name: "contradicted by citing sentences",
    statement: "Melatonin improves sleep quality in all adults who take it.",
    doi: "10.1000/fixture300",
    evidence: {
      status: "ready",
      items: [
        item("In contrast to the anchor report, we found no significant effect of melatonin on sleep quality in our sample.", "contradicting", "Melatonin in a community sample", 2019, "10.1000/fixture301"),
        item("Our trial failed to replicate the sleep quality benefit reported in the anchor study.", "contradicting", "A preregistered replication attempt", 2022, "10.1000/fixture302"),
      ],
    },
    expect: "broken",
  },
  {
    name: "contradicted once, mentioned elsewhere",
    statement: "The intervention raises reading scores in every age group.",
    doi: "10.1000/fixture400",
    evidence: {
      status: "ready",
      items: [
        item("The anchor study is frequently cited in reviews of early literacy.", "mentioning", "Reading interventions reviewed", 2020, "10.1000/fixture401"),
        item("Contrary to the anchor findings, reading scores in the oldest group did not improve.", "contradicting", "Age effects in literacy interventions", 2021, "10.1000/fixture402"),
        item("We used the same reading battery as the anchor study.", "mentioning", "Methods in literacy trials", 2022, "10.1000/fixture403"),
      ],
    },
    expect: "broken",
  },
  {
    name: "mentioned only, never tested",
    statement: "The compound is the strongest known inhibitor of the enzyme.",
    doi: "10.1000/fixture500",
    evidence: {
      status: "ready",
      items: [
        item("The anchor paper first described the compound in 2016.", "mentioning", "Enzyme inhibitors, a survey", 2019, "10.1000/fixture501"),
        item("Following the anchor protocol, we prepared the compound as described.", "mentioning", "Synthetic routes revisited", 2020, "10.1000/fixture502"),
        item("The anchor compound appears in most textbooks on the enzyme.", "mentioning", "Teaching enzymology", 2021, "10.1000/fixture503"),
        item("We cite the anchor work for the structure of the compound.", "mentioning", "Structural notes", 2022, "10.1000/fixture504"),
      ],
    },
    expect: "cannot check",
  },
  {
    name: "mentioned once only",
    statement: "The effect is largest in coastal populations.",
    doi: "10.1000/fixture600",
    evidence: {
      status: "ready",
      items: [
        item("The anchor survey covered three coastal regions.", "mentioning", "Regional surveys compared", 2020, "10.1000/fixture601"),
      ],
    },
    expect: "cannot check",
  },
  {
    name: "no evidence held, store empty",
    statement: "The treatment effect persists at five years.",
    doi: "10.1000/fixture700",
    evidence: { status: "empty", counts: { supporting: 0, contradicting: 0, mentioning: 0 }, items: [] },
    expect: "cannot check",
  },
  {
    name: "no evidence held, still collecting",
    statement: "The treatment effect persists at five years.",
    doi: "10.1000/fixture800",
    evidence: { status: "collecting", counts: null, items: [] },
    expect: "cannot check",
  },
  {
    name: "reception split both ways",
    statement: "The vaccine raises antibody levels for at least a year.",
    doi: "10.1000/fixture900",
    evidence: {
      status: "ready",
      items: [
        item("Our cohort confirms the anchor finding that antibody levels stayed high at twelve months.", "supporting", "Twelve month follow up data", 2023, "10.1000/fixture901"),
        item("A second cohort also found antibody levels consistent with the anchor report.", "supporting", "Booster responses in adults", 2023, "10.1000/fixture902"),
        item("In contrast to the anchor report, antibody levels in our cohort fell to baseline by month nine.", "contradicting", "Waning immunity observed", 2024, "10.1000/fixture903"),
      ],
    },
    expect: "cannot check",
  },
  {
    name: "supported from counts alone",
    statement: "Exercise training lowers resting heart rate in sedentary adults.",
    doi: "10.1000/fixture1000",
    evidence: { status: "ready", counts: { supporting: 5, contradicting: 0, mentioning: 2 } },
    expect: "supported",
  },
];

for (const c of CLAIM_CASES) {
  await test("claim: " + c.name, async () => {
    const step = claimStep(c.statement, c.doi);
    const result = checkStep(step, { statements: c.evidence });
    collect(result);
    assert.equal(result.state, c.expect,
      "expected " + c.expect + ", got " + result.state + " (" + result.reason + ")");
    if (c.expect === "supported") {
      assert.ok(result.counts.supporting > 0, "supported claim should carry its counts");
    }
    if (c.expect === "broken") {
      assert.ok(result.tutorCard, "broken claim carries no tutor card");
      assert.ok(result.citingContext && result.citingContext.sentence,
        "broken claim should attach the contradicting citing sentence");
    }
  });
}

/* The endpoint's call shape: checkSequence over a statements map
   keyed by DOI, the way functions/api/stepcheck.js hands the store
   to the checker. Each claim must resolve to its own paper's entry;
   before the resolution, the whole map read as one entry and every
   claim came back cannot check with no citing sentences held, even
   with settled contradicting evidence in the map (proven
   2026-11-29). */
await test("claim through a DOI keyed statements map resolves to its own paper", async () => {
  const broken = CLAIM_CASES.find((c) => c.expect === "broken");
  assert.ok(broken, "the claim bank carries a broken case to route");
  const step = claimStep(broken.statement, broken.doi);
  const map = { [broken.doi]: broken.evidence };
  const viaStep = checkStep(step, { statements: map });
  assert.equal(viaStep.state, "broken",
    "expected broken through the map, got " + viaStep.state + " (" + viaStep.reason + ")");
  const { results } = checkSequence([step], { statements: map });
  assert.equal(results[0].state, "broken",
    "expected broken through checkSequence, got " + results[0].state);
  const otherDoi = checkStep(step, { statements: { "10.1000/not-the-paper": broken.evidence } });
  assert.equal(otherDoi.state, "cannot check",
    "evidence held under another DOI must not check this claim");
});

/* ---------------- D. Honesty rails ---------------- */

await test("tutor card order is question, why, next move, dispute", async () => {
  const steps = [
    alg("4x + 6 = 26", "given in the problem"),
    alg("4x = 26 + 6", "move the 6 across"),
  ];
  const { results } = checkSequence(steps);
  const card = results[1].tutorCard;
  assert.ok(card);
  assert.deepEqual(Object.keys(card), ["question", "why", "nextMove", "dispute"]);
  assert.equal(card.dispute.available, true);
  assert.ok(card.question.toLowerCase().includes("sign"), "question should be generated from the error kind: " + card.question);
});

await test("dispute keeps the record and marks the step disputed", async () => {
  const steps = [
    alg("4x + 6 = 26", "given in the problem"),
    alg("4x = 26 + 6", "move the 6 across"),
  ];
  const { steps: checked } = checkSequence(steps);
  assert.equal(checked[1].state, "broken");
  const disputed = disputeStep(checked[1], "the 6 was already added on the right in my working");
  assert.equal(disputed.state, "disputed");
  const last = disputed.history[disputed.history.length - 1];
  assert.equal(last.action, "dispute");
  assert.equal(last.previousState, "broken");
});

await test("kinds outside the slice return cannot check plainly", async () => {
  for (const kind of ["proof inference", "code line", "chemistry mechanism", "unit conversion"]) {
    const step = createStep({ kind, statement: "some working", justification: "a reason" });
    const result = checkStep(step, {});
    assert.equal(result.state, "cannot check", kind + " should be cannot check");
    /* PIN UPDATED 2026-11-29 (checker words wave): the reason
       dropped the insider phrase "outside the first slice" for
       plain words a first time user understands. Intent intact:
       the reason says plainly that this kind cannot be checked
       yet and names what can. */
    assert.ok(result.reason.includes("cannot check a step of kind") && result.reason.includes("So far it checks"),
      kind + " reason should say so plainly");
  }
});

await test("shapes outside the slice return cannot check", async () => {
  const prev = alg("x + 1 = 3", "given in the problem");
  const power = checkStep(alg("x^2 = 9", "square both sides"), { previousStep: prev });
  assert.equal(power.state, "cannot check");
  const twoVars = checkStep(alg("x + y = 5", "add the two unknowns"), { previousStep: prev });
  assert.equal(twoVars.state, "cannot check");
  const noEquals = checkStep(alg("x + 5", "write an expression"), { previousStep: prev });
  assert.equal(noEquals.state, "cannot check");
});

await test("a supported verdict requires a recorded justification", async () => {
  const prev = alg("3x + 5 = 20", "given in the problem");
  const bare = createStep({ kind: "algebra line", statement: "3x = 15", justification: "" });
  const result = checkStep(bare, { previousStep: prev });
  assert.equal(result.state, "cannot check");
  /* PIN UPDATED 2026-11-29 (checker words wave): the reason
     dropped the insider word "justification" for the plain word
     the surface's own placeholder uses, the rule or reason for
     the move. Intent intact: the reason names the missing
     recorded reason as why the step cannot pass. */
  assert.ok(result.reason.includes("no reason written under it"));
});

await test("no dash characters in any generated string", async () => {
  assert.ok(generatedStrings.length > 40, "expected a real sample of generated strings, got " + generatedStrings.length);
  for (const s of generatedStrings) {
    assert.ok(!/[-‐-―−]/.test(s), "generated string contains a dash character: " + s);
  }
});

console.log("\n" + passed + " passed, " + failures.length + " failed");
if (failures.length) process.exit(1);

/* Fixture data for the derivation surface, The Broken Line wave.
 *
 * Plain data in the exact createStep input shape the step checker
 * consumes (functions/lib/stepcheck.mjs), so the surface, the test
 * bank, and any later endpoint all drive the same objects. Every
 * algebra step carries a justification, because the checker only
 * passes a step as supported when the move carries its rule.
 *
 * Four datasets:
 *   plantedProblem  an algebra problem with a sign flip planted at
 *                   step 3: the constant 6 crosses the equals sign
 *                   and keeps its sign.
 *   cleanProblem    an algebra problem where every line follows.
 *   mendedProblem   an algebra problem whose current break is a
 *                   dropped term at step 4. The surface seeds a
 *                   scar at step 2 when it shows this problem: that
 *                   transition was broken once, was mended, and the
 *                   line keeps the mark.
 *   claimCases      claims against one paper, in the statements
 *                   pipeline shape: one the citing sentences
 *                   contradict, one they only mention.
 */

export const plantedProblem = {
  title: "A garden perimeter",
  prompt:
    "A rectangular garden has a perimeter of 26 metres. One pair of sides is x plus 3 metres each, the other pair is x metres each. Work in steps to find x.",
  steps: [
    {
      kind: "algebra line",
      statement: "2(x + 3) + 2x = 26",
      justification: "Two of each side make the perimeter of 26.",
    },
    {
      kind: "algebra line",
      statement: "4x + 6 = 26",
      justification: "Multiply out the bracket and gather the x terms.",
    },
    {
      kind: "algebra line",
      statement: "4x = 26 + 6",
      justification: "Move the constant 6 across the equals sign.",
    },
    {
      kind: "algebra line",
      statement: "x = 8",
      justification: "Divide both sides by 4.",
    },
  ],
};

export const cleanProblem = {
  title: "Three bags of flour",
  prompt:
    "Three bags of flour plus 5 kilograms loose weigh 20 kilograms in total. Every bag weighs the same. Work in steps to find the weight of one bag, y.",
  steps: [
    {
      kind: "algebra line",
      statement: "3y + 5 = 20",
      justification: "Three bags plus the loose 5 kilograms make the total of 20.",
    },
    {
      kind: "algebra line",
      statement: "3y = 20 - 5",
      justification: "Take 5 from both sides to leave the bags alone.",
    },
    {
      kind: "algebra line",
      statement: "3y = 15",
      justification: "Work out 20 take away 5.",
    },
    {
      kind: "algebra line",
      statement: "y = 5",
      justification: "Divide both sides by 3.",
    },
  ],
};

export const mendedProblem = {
  title: "A delivery van",
  prompt:
    "A van carries 5 crates of x minus 2 kilograms each, plus 3 loose boxes of x kilograms each, 30 kilograms in total. Work in steps to find x.",
  steps: [
    {
      kind: "algebra line",
      statement: "5(x - 2) + 3x = 30",
      justification: "Five crates and three boxes make the total of 30.",
    },
    {
      kind: "algebra line",
      statement: "5x - 10 + 3x = 30",
      justification: "Multiply out the bracket.",
    },
    {
      kind: "algebra line",
      statement: "8x - 10 = 30",
      justification: "Gather the x terms.",
    },
    {
      kind: "algebra line",
      statement: "8x = 30",
      justification: "Move the constant 10 across the equals sign.",
    },
    {
      kind: "algebra line",
      statement: "x = 3.75",
      justification: "Divide both sides by 8.",
    },
  ],
};

export const claimCases = [
  {
    id: "sugar-raises",
    label: "Claim one",
    step: {
      kind: "claim against a paper",
      statement: "Sugar raises activity levels in children.",
      justification: "Written in my notes as the finding of the challenge trials.",
      source: { doi: "10.1001/jama.1995.03530180054036", title: "The effect of sugar on behavior or cognition in children" },
    },
    evidence: {
      status: "settled",
      counts: { supporting: 0, contradicting: 2, mentioning: 1 },
      items: [
        {
          sentence:
            "The meta analysis found no evidence that sugar affects the behavior or cognition of children, including activity levels.",
          stance: "contradicting",
          citing: { title: "A review of the sugar evidence", year: 2001, doi: "10.1000/fixture101" },
        },
        {
          sentence:
            "Across the double blind challenge studies, children given sugar were rated no more active than children given a placebo sweetener.",
          stance: "contradicting",
          citing: { title: "Diet and childhood activity reconsidered", year: 2008, doi: "10.1000/fixture102" },
        },
        {
          sentence: "Wolraich and colleagues reviewed sixteen placebo controlled studies of sugar and behavior.",
          stance: "mentioning",
          citing: { title: "Sucrose and behavior: a citation history", year: 2012, doi: "10.1000/fixture103" },
        },
      ],
    },
  },
  {
    id: "sugar-mention",
    label: "Claim two",
    step: {
      kind: "claim against a paper",
      statement: "Sugar changes how quickly children fall asleep.",
      justification: "Written in my notes beside the same paper, from a seminar aside.",
      source: { doi: "10.1001/jama.1995.03530180054036", title: "The effect of sugar on behavior or cognition in children" },
    },
    evidence: {
      status: "settled",
      counts: { supporting: 0, contradicting: 0, mentioning: 2 },
      items: [
        {
          sentence: "Wolraich and colleagues reviewed sixteen placebo controlled studies of sugar and behavior.",
          stance: "mentioning",
          citing: { title: "Sucrose and behavior: a citation history", year: 2012, doi: "10.1000/fixture103" },
        },
        {
          sentence: "The 1995 meta analysis of sugar and behavior remains widely cited in nutrition teaching.",
          stance: "mentioning",
          citing: { title: "Teaching evidence appraisal with classic trials", year: 2019, doi: "10.1000/fixture104" },
        },
      ],
    },
  },
];

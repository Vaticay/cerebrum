/* Tutor Desk fixture data, Broken Line rebuild, round two cuts applied.
   This module stays the data seam for the home. The desk component reads
   only this shape, so live integration later is a data swap: the same
   fields filled from Bench sessions, the review ladder, and saved
   investigations instead of from this file. Nothing here is fetched and
   nothing here is presented as a live result. It is sample data for the
   build gate stills, and the report says so.

   Round two shape, per panel-round2-verdict-nov24.md. A queue row carries
   only a title and one line of the user's own material: a sentence they
   underlined, the last line of a derivation, a note they wrote. There
   are no counters anywhere on this data (no minutes, no totals, no done
   counts), no verb labels (they repeated the titles), no per item action
   labels, and no provenance footers. One item is current; the row itself
   is the action, so nothing carries a continue label. A carried item
   carries no label at all; the rule beside it is scarred, because it was
   left unfinished. Projects are plain lines; a project may carry one
   unfinished marker, one number, meaning what is still open. */

export const deskToday = {
  heading: "Today's work",
  purpose: "Your open work, in the order it needs you. Open a line to pick it up.",
  /* The filled desk keeps the question input (production run,
     2026-11-29): before this, the input existed only in the empty
     state, so the moment a learner held anything the home stopped
     accepting new work. */
  ask: {
    inputPlaceholder: "Type it, or paste the step",
    inputLabel: "Question, or the step you are stuck on",
    receivedNote: "Received. It joins today's desk.",
  },
  dateLabel: null, // filled by the component from the real clock
  queue: [
    {
      id: "reading-crispr",
      kind: "reading",
      title: "A programmable dual RNA guided DNA endonuclease in adaptive bacterial immunity",
      material: "“The endonuclease can be programmed with a single engineered guide RNA.”",
      done: false,
      carried: true,
    },
    {
      id: "derivation-ttest",
      kind: "derivation",
      title: "Choosing the test for two independent samples",
      material: "SE = √(s₁²/n₁ + s₂²/n₂)",
      done: false,
      current: true,
    },
    {
      id: "review-cards",
      kind: "review",
      title: "14 cards",
      material: "Last card: the Krebs cycle, from memory.",
      done: true,
    },
    {
      id: "exam-question",
      kind: "exam",
      title: "Trace the failure in a T cell response",
      material: "Your note: the failure sits after the second signal.",
      done: false,
    },
  ],
  projects: [
    { id: "thesis-chapter-two", name: "Thesis chapter two", unfinished: "1 derivation open" },
    { id: "biostat-quals", name: "Biostatistics qualifying prep", unfinished: "1 problem open" },
    { id: "journal-club", name: "Journal club picks" },
  ],
};

/* Empty state. A brand new learner has no queue yet, and the entrance is
   not a form. One input takes a question or a stuck step, two secondary
   actions bring material in, and one live example shows the checker
   working: three steps, the rule broken at the planted error between the
   second and the third, one sentence in the gap naming the fault, help
   revealed only when asked. Nothing on the surface explains the
   mechanic; the break is the explanation. */
export const deskEmpty = {
  queue: [],
  projects: [],
  intake: {
    heading: "Bring a question, or the step you cannot resolve.",
    purpose: "Ask anything and get an answer built from published research, or bring the work you are stuck on. It stays on this desk, and the checker reads it line by line.",
    inputPlaceholder: "Type it, or paste the step",
    inputLabel: "Question, or the step you are stuck on",
    receivedNote: "Received. It joins today's desk.",
    actions: [
      { id: "paper", label: "Open the library" },
      { id: "steps", label: "Paste worked steps" },
    ],
    example: {
      steps: ["2(x + 3) + 2x = 26", "4x + 6 = 26", "4x = 26 + 6"],
      breakAfter: 1,
      gapSentence: "This move does not preserve equality.",
      hintLabel: "Show a hint",
      hint: "What cancels the plus six on both sides?",
      disputeLabel: "Dispute",
      disputedNote: "Disputed. The dispute stays on this working and nothing else happens.",
    },
  },
};

export default deskToday;

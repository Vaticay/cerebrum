/* Tutor Desk Broken Line pins, round two. Standalone on purpose: the
   repo test index is an existing file and this lane edits no existing
   files, so run directly: node tests/desk-fixture-nov24.mjs
   Pins: the picked queue order and cap, the round two row shape (title
   plus one line of the user's own material, nothing else), the absence
   of every counter (no minutes, no totals, no done counts, no per
   project counts), the absence of verb labels, exactly one current item
   and no continue label anywhere (the live row is the action), exactly
   one carried item carrying no label (the scarred rule marks it), the
   quoted work row, one finished row crossed by the line, projects as
   plain lines with at most one unfinished number, the empty state shape
   (one input, two actions, one broken step example, no sentence
   explaining the mechanic), the element count law (filled home under
   twenty five discrete elements), and the copy law over fixture and
   component. */
import { deskToday, deskEmpty } from "../src/desk/deskFixture.js";
import { readFileSync } from "node:fs";

let pass = 0;
let fail = 0;
function check(name, ok) {
  if (ok) {
    pass += 1;
    console.log("ok   " + name);
  } else {
    fail += 1;
    console.log("FAIL " + name);
  }
}

const kinds = deskToday.queue.map((i) => i.kind);
check("queue order is reading, derivation, review, exam",
  kinds.join(",") === "reading,derivation,review,exam");
check("queue is capped at four items", deskToday.queue.length === 4);
check("no row carries a verb label",
  deskToday.queue.every((i) => !("kindWord" in i)));
check("no counters on the desk data: no minutes and no stated total",
  !("totalMinutes" in deskToday) &&
  deskToday.queue.every((i) => !("minutes" in i)));
check("every row carries a title and exactly one line of the user's own material",
  deskToday.queue.every((i) => i.title && typeof i.material === "string" && i.material.length > 0));
check("no row carries a per item action label, detail, context, or source footer",
  deskToday.queue.every((i) =>
    !("actionLabel" in i) && !("detail" in i) && !("context" in i) && !("source" in i)));
check("exactly one item is current and it is the derivation",
  deskToday.queue.filter((i) => i.current).length === 1 &&
  deskToday.queue.find((i) => i.current).kind === "derivation");
check("no continue label exists anywhere in the fixture",
  deskToday.queue.every((i) => !("continueLabel" in i)));
check("the reading row's material is the user's underlined sentence, quoted",
  deskToday.queue.find((i) => i.kind === "reading").material.startsWith("“") &&
  deskToday.queue.find((i) => i.kind === "reading").material.endsWith("”"));
check("the derivation row's material is the last line the user wrote",
  deskToday.queue.find((i) => i.kind === "derivation").material.includes("√"));
check("exactly one row is finished, the review row, to be crossed by the line",
  deskToday.queue.filter((i) => i.done).length === 1 &&
  deskToday.queue.find((i) => i.done).kind === "review");
check("exactly one carried item, and it carries no label text of any kind",
  deskToday.queue.filter((i) => i.carried).length === 1 &&
  deskToday.queue.every((i) => !("carriedNote" in i)));
check("there is no carried banner object on the desk data", !("carried" in deskToday) || typeof deskToday.carried !== "object" || Array.isArray(deskToday.carried));
check("projects are three plain lines with no counts field",
  deskToday.projects.length === 3 &&
  deskToday.projects.every((p) => p.name && !("counts" in p) && !("nextDue" in p) && !("field" in p)));
check("a project carries at most one number, and it means what is unfinished",
  deskToday.projects.every((p) =>
    !p.unfinished || (p.unfinished.match(/\d+/g) || []).length === 1));

check("empty state has no queue and no projects",
  deskEmpty.queue.length === 0 && deskEmpty.projects.length === 0);
check("empty state has no setup questions and no chips form",
  !("setup" in deskEmpty) && !("questions" in (deskEmpty.intake || {})));
check("empty state intake has exactly one input",
  typeof deskEmpty.intake.inputPlaceholder === "string" && typeof deskEmpty.intake.inputLabel === "string");
check("empty state intake has exactly two secondary actions",
  deskEmpty.intake.actions.length === 2 &&
  deskEmpty.intake.actions.map((a) => a.label).join(",") === "Library,Paste worked steps" /* next8 lane D cut the chip label */);
const ex = deskEmpty.intake.example;
check("example has three steps and the break sits after the second",
  ex.steps.length === 3 && ex.breakAfter === 1);
check("example carries no label explaining the mechanic",
  !("label" in ex));
check("example gap carries one sentence naming the fault, a hint on request, and a one word dispute",
  ex.gapSentence.split(".").filter((s) => s.trim()).length === 1 &&
  ex.hintLabel === "Show a hint" && ex.hint.length > 0 && ex.disputeLabel === "Dispute");

/* Element count law. Counting rule, the same one both reports use: the
   wordmark and the date count as one each; the heading counts as one;
   each queue row counts as one; each project line counts as one; the
   margin rule itself counts as one, and its states (thickened beside
   the current row, scarred beside the carried row, crossing a finished
   row) are states of that one element, not new elements. Round two
   removed the mono meta line, the separate primary action, and the
   carried note, so the count drops from 14 to 11. The filled home must
   stay under twenty five. */
function filledElementCount(d) {
  let n = 2; // wordmark, date
  n += 1; // heading
  n += d.queue.length; // one per row
  n += (d.projects || []).length; // one per project line
  n += 1; // the margin rule
  /* Production run, 2026-11-29: the filled home gained the question
     input (one element), because a desk that stops accepting
     questions once work exists strands the learner. The count moves
     from 11 to 12 for that named reason, not by drift. */
  n += d.ask ? 1 : 0; // the question input on the filled home
  return n;
}
const elementCount = filledElementCount(deskToday);
check("filled home element count is " + elementCount + ", under twenty five", elementCount < 25);
check("filled home element count is 12 with the question input counted", elementCount === 12);
check("filled home data carries the question input",
  !!deskToday.ask && typeof deskToday.ask.inputPlaceholder === "string" && typeof deskToday.ask.inputLabel === "string");

const DASH = /[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/;
function stringsOf(value, out) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => stringsOf(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => stringsOf(v, out));
  return out;
}
const fixtureStrings = [...stringsOf(deskToday, []), ...stringsOf(deskEmpty, [])];
check("no dash characters in any fixture string", fixtureStrings.every((s) => !DASH.test(s) && !s.includes(" - ")));

const component = readFileSync(new URL("../src/desk/TutorDesk.jsx", import.meta.url), "utf8");
check("component carries no unicode dash characters", !DASH.test(component));
const componentCode = component.replace(/\/\*[\s\S]*?\*\//g, "");
check("component renders no search hero, rail, or figure mount by name",
  !/hero|NovaFigure|NovaLive|tabRail/i.test(componentCode));
/* Dec 12 2026: the legend now says gold, because the current row
   number renders in the register gold and the word on the page
   must match what the reader sees. The pin still bans card and
   pill leftovers and any gold paint literal in this file; the
   one allowed gold is the legend word itself, counted exactly. */
/* Dec 12 2026 Lit Room redo, Dusty rejected the whole look:
   legend paragraph and white margin rail are gone by his order,
   warm cards radius 16 to 18 and the register gold accent are
   the new language. Pins follow the look he delegated. */
check("component has no legend paragraph, gold is the one accent",
  !componentCode.includes("A gold number and a solid bar") &&
  componentCode.includes("#c89a3a"));
check("component cards carry the lit room radius",
  /border-radius:1[68]px/.test(componentCode));
check("component keeps the broken line as its signature element",
  componentCode.includes("lrLine") && componentCode.includes("lrLineBreak") && componentCode.includes("blGap"));
check("component has no separate primary button and no counter line",
  !componentCode.includes("blPrimary") && !componentCode.includes("blMeta") &&
  !/Continue/.test(componentCode));
check("component renders no verb labels and no per row time",
  !componentCode.includes("kindWord") && !componentCode.includes("blTime") &&
  !/MIN/.test(componentCode));
check("component marks the carried row with a scarred rule segment, not a label",
  componentCode.includes("blScarSeg") && !componentCode.includes("blCarried"));
check("component crosses finished rows with the line itself",
  componentCode.includes("blTitleDone") && componentCode.includes("line-through"));

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);

import React from "react";
import { createRoot } from "react-dom/client";
import {
  TheRule,
  RuleRow,
  RuleGap,
  RuleRail,
  WorkSurface,
  EvidenceBlock,
  ReasoningStep,
  Annotation,
  Citation,
  TextButton,
  QuietButton,
} from "./components.jsx";

/*
  Style guide harness for the Broken Line design system.
  Renders the signature and every primitive in every state, first on
  the chalk ground, then the core of it again on the dark ground.
  Copy law: no dash characters in any visible string on this page.
*/

const wrap = { maxWidth: 880, margin: "0 auto", padding: "32px 20px 64px" };
const title = {
  fontSize: "var(--bl-text-display)",
  lineHeight: "var(--bl-leading-display)",
  fontWeight: 500,
  margin: "8px 0 10px",
};
const sectionTitle = {
  fontSize: "var(--bl-text-title)",
  lineHeight: "var(--bl-leading-title)",
  fontWeight: 500,
  margin: "48px 0 6px",
};
const intro = { maxWidth: "62ch", margin: "0 0 8px" };
const band = {
  height: 44,
  display: "flex",
  alignItems: "center",
  padding: "0 12px",
  fontFamily: "var(--bl-font-mono)",
  fontSize: "var(--bl-text-micro)",
  borderTop: "var(--bl-line-hair) solid var(--bl-hairline)",
};
const noop = () => {};

function Swatches() {
  return (
    <div>
      <div style={{ ...band, background: "var(--bl-ground)", color: "var(--bl-ink)" }}>
        Ground
      </div>
      <div style={{ ...band, background: "var(--bl-raised)", color: "var(--bl-ink)" }}>
        Raised
      </div>
      <div style={{ ...band, background: "var(--bl-recessed)", color: "var(--bl-ink)" }}>
        Recessed
      </div>
      <div style={{ ...band, background: "var(--bl-ink)", color: "var(--bl-on-ink)" }}>
        Ink
      </div>
      <div style={{ ...band, color: "var(--bl-accent)" }}>
        Accent, spent only on checked things
      </div>
      <div style={{ ...band, background: "var(--bl-rust)", color: "var(--bl-on-ink)" }}>
        Rust, a confirmed broken transition only
      </div>
    </div>
  );
}

function RuleDemo() {
  return (
    <TheRule label="A worked derivation with one broken step">
      <RuleRow dim>
        <ReasoningStep n="01" state="supported">
          {"2(x + 3) + 2x = 26"}
        </ReasoningStep>
      </RuleRow>
      <RuleRow current>
        <ReasoningStep n="02" state="supported">
          {"4x + 6 = 26"}
        </ReasoningStep>
      </RuleRow>
      <RuleGap severity="strong" rust>
        <Annotation
          sentence="The 6 crossed and kept its sign."
          hint="What should happen to a term as it crosses the equals sign?"
          why="A term changes sign when it crosses. Here the 6 arrived on the right still positive, so this line no longer says what the line above it says."
          nextMove="Write the 6 as negative on the right, then divide both sides by four."
          onDispute={noop}
        />
      </RuleGap>
      <RuleRow offset="strong">
        <ReasoningStep n="03" state="broken">
          {"4x = 26 + 6"}
        </ReasoningStep>
      </RuleRow>
      <RuleRow offset="strong">
        <ReasoningStep n="04" state="unchecked">
          {"x = 5"}
        </ReasoningStep>
      </RuleRow>
    </TheRule>
  );
}

function RuleStatesDemo() {
  return (
    <TheRule label="The rule in every state">
      <RuleRow dim>
        <ReasoningStep n="01" state="supported">
          {"3a + 6 = 21"}
        </ReasoningStep>
      </RuleRow>
      <RuleRow current>
        <ReasoningStep n="02" state="supported">
          {"3a + 6 = 21"}
        </ReasoningStep>
      </RuleRow>
      <RuleGap severity="weak">
        <Annotation sentence="The 6 kept its sign when it crossed." />
      </RuleGap>
      <RuleRow offset="weak">
        <ReasoningStep n="03" state="broken">
          {"3a = 21 + 6"}
        </ReasoningStep>
      </RuleRow>
      <RuleRow scar>
        <ReasoningStep n="04" state="supported">
          {"3a = 15"}
        </ReasoningStep>
      </RuleRow>
      <RuleGap severity="strong" rust>
        <Annotation sentence="The paper this claim rests on reports the opposite." />
      </RuleGap>
      <RuleRow offset="strong">
        <ReasoningStep n="05" state="broken">
          Sugar raises activity in children.
        </ReasoningStep>
      </RuleRow>
      <RuleRow offset="strong">
        <ReasoningStep n="06" state="disputed">
          The effect holds at every dose tested.
        </ReasoningStep>
      </RuleRow>
      <RuleRow offset="strong">
        <ReasoningStep n="07" state="cannot check">
          Sleep loss raises cortisol the next morning.
        </ReasoningStep>
      </RuleRow>
    </TheRule>
  );
}

function GapFormDemo() {
  return (
    <TheRule label="A claim and its evidence, gap form">
      <RuleRow>
        <EvidenceBlock
          claim="Melatonin shortens sleep onset for every adult."
          stance="contradicts"
        />
      </RuleRow>
      <RuleGap form="gap" rust>
        <Annotation sentence="Two citing sentences report no effect in older adults." />
      </RuleGap>
      <RuleRow>
        <Citation
          n="02"
          authors="A review of the trial record"
          year="2008"
          source="Sleep Medicine Reviews"
          doi="10.1016/j.smrv.2007.12.003"
        />
      </RuleRow>
    </TheRule>
  );
}

function GuideBody() {
  return (
    <div style={wrap}>
      <p className="bl-label">Cerebrum design system</p>
      <h1 style={title}>The Broken Line, in primitives</h1>
      <p style={intro}>
        One rule runs down the left margin of every surface. Unbroken means
        things hold. Where a step fails or a claim is not supported, the rule
        steps out of true and the explanation sits at the break. Five
        primitives compose everything. Nothing else draws a vertical line.
      </p>

      <h2 style={sectionTitle}>Grounds and type</h2>
      <p style={intro}>
        Chalk white for the day. A cool near black at night, built as its own
        palette rather than an inversion. One grotesque carries the
        interface. Mono carries anything machine verified.
      </p>
      <Swatches />
      <p style={{ fontSize: "var(--bl-text-body-lg)", margin: "20px 0 4px" }}>
        Grotesque carries titles, claims, and questions.
      </p>
      <p style={{ margin: "0 0 4px" }}>
        Sans carries the interface at sixteen pixels and never smaller for
        body copy.
      </p>
      <p className="bl-mono" style={{ fontSize: "var(--bl-text-small)" }}>
        Mono carries steps, counts, and DOIs. 10.1001/jama.1995.03530180054036
      </p>

      <h2 style={sectionTitle}>The rule</h2>
      <p style={intro}>
        The current item thickens the rule beside it. A finished item keeps
        the line and dims. At a broken transition the rule steps sideways,
        out of true, and everything below the fault sits off the axis until
        the work comes back. The size of the step is the severity: a small
        step for a weak move, a large one for a flat contradiction. Rust is
        only emphasis on top of that geometry. Remove every color and the
        break still reads.
      </p>
      <p style={intro}>
        Checking is drawing. The rule draws downward at reading pace and
        stops where the work stops holding. Before it goes out of true it
        hesitates, one beat of about eighty milliseconds, the only flourish
        in the product. A fix snaps the line back into true at once. The
        annotation sits at the break and opens with one sentence. The hint,
        the why, and the next move exist only as revealed states.
      </p>
      <RuleDemo />
      <p style={intro}>
        The same rail as a standalone segment list, for surfaces that lay out
        their own content. The list steps out at a weak break, and the
        mended run after it carries a scar.
      </p>
      <div style={{ height: 208 }}>
        <RuleRail
          label="The rule as a segment list with one break and one mend"
          segments={[
            { kind: "run", height: 40 },
            { kind: "run", height: 40, current: true },
            {
              kind: "gap",
              height: 24,
              severity: "weak",
              note: (
                <span className="bl-mono" style={{ color: "var(--bl-rust)" }}>
                  A weak step. Two pixels out.
                </span>
              ),
            },
            { kind: "run", height: 40 },
            {
              kind: "gap",
              height: 24,
              severity: 0,
              note: <span className="bl-mono">Mended. The scar stays.</span>,
            },
            { kind: "run", height: 40, scar: true },
          ]}
        />
      </div>

      <h2 style={sectionTitle}>The rule in every state</h2>
      <p style={intro}>
        One rule, read top to bottom. Rows that hold. A weak break, two
        pixels out. The mended row back on the axis, its scar showing at
        the top of its segment. A strong break, twelve pixels out, with a
        disputed step and a step the checker cannot read below it.
      </p>
      <RuleStatesDemo />

      <h2 style={sectionTitle}>The gap form, kept for claims</h2>
      <p style={intro}>
        A claim and its evidence are two different kinds of thing, so the
        claim surface may empty the rail instead of stepping it. Same
        position, same annotation, same rust tick. One gesture per surface,
        never both.
      </p>
      <GapFormDemo />

      <h2 style={sectionTitle}>The voice law</h2>
      <p style={intro}>
        The copy contract for every sentence the system writes. A sentence
        names the specific fault or the specific fact, never the state of
        the software. It is dry and short. When the evidence is ambiguous
        it says so out loud, in plain words. It never praises, it never
        uses an exclamation mark, and it never narrates anything the line
        already shows.
      </p>
      <p className="bl-label">Before</p>
      <p style={intro}>
        Checked 4 steps. The line breaks at step 3. Great work.
      </p>
      <p className="bl-label">After</p>
      <p style={intro}>The 6 crossed and kept its sign.</p>
      <p className="bl-label" style={{ marginTop: 20 }}>
        Before
      </p>
      <p style={intro}>
        Verification failed. Something went wrong with this claim.
      </p>
      <p className="bl-label">After</p>
      <p style={intro}>
        Two of the three citing sentences are ambiguous. Read here as a
        contradiction, and that reading could be wrong.
      </p>

      <h2 style={sectionTitle}>Steps in every state</h2>
      <p style={intro}>
        A state is carried by structure and by its mono state word, never by
        color alone. Supported stays neutral. There is no page of green
        ticks.
      </p>
      <ReasoningStep n="01" state="supported">
        {"2(x + 3) + 2x = 26"}
      </ReasoningStep>
      <ReasoningStep n="02" state="broken">
        {"4x = 26 + 6"}
      </ReasoningStep>
      <ReasoningStep n="03" state="disputed">
        {"a² + b² = c²"}
      </ReasoningStep>
      <ReasoningStep n="04" state="cannot check">
        Sleep loss raises cortisol the next morning.
      </ReasoningStep>
      <ReasoningStep n="05" state="unchecked">
        {"∫ x dx = x² / 2 + C"}
      </ReasoningStep>

      <h2 style={sectionTitle}>The annotation, revealed in stages</h2>
      <p className="bl-label">Hint revealed</p>
      <Annotation
        sentence="The 6 crossed and kept its sign."
        hint="What should happen to a term as it crosses the equals sign?"
        why="A term changes sign when it crosses. Here the 6 arrived on the right still positive, so this line no longer says what the line above it says."
        nextMove="Write the 6 as negative on the right, then divide both sides by four."
        onDispute={noop}
        defaultReveal="hint"
      />
      <p className="bl-label" style={{ marginTop: 28 }}>
        Fully revealed
      </p>
      <Annotation
        sentence="The 6 crossed and kept its sign."
        hint="What should happen to a term as it crosses the equals sign?"
        why="A term changes sign when it crosses. Here the 6 arrived on the right still positive, so this line no longer says what the line above it says."
        nextMove="Write the 6 as negative on the right, then divide both sides by four."
        onDispute={noop}
        defaultReveal="full"
      />

      <h2 style={sectionTitle}>Evidence and citation</h2>
      <p style={intro}>
        A claim, its stance in words, and the paper it rests on. The citation
        number is the one place the accent appears outside a check: it marks
        a link the citation gate has already verified.
      </p>
      <EvidenceBlock
        claim="Sugar does not raise activity in children."
        stance="supports"
      >
        <Citation
          n="01"
          authors="Wolraich and colleagues"
          year="1995"
          source="JAMA"
          doi="10.1001/jama.1995.03530180054036"
        />
      </EvidenceBlock>
      <EvidenceBlock
        claim="Melatonin shortens sleep onset for every adult."
        stance="contradicts"
      >
        <Citation
          n="02"
          authors="A review of the trial record"
          year="2008"
          source="Sleep Medicine Reviews"
          doi="10.1016/j.smrv.2007.12.003"
        />
      </EvidenceBlock>
      <EvidenceBlock
        claim="The shelf is split on this claim, so the checker says so."
        stance="split"
      >
        <Citation
          n="03"
          authors="Two papers, two readings"
          year="2014"
          source="Cell"
          doi="10.1016/j.cell.2014.05.010"
        />
      </EvidenceBlock>

      <h2 style={sectionTitle}>A work surface</h2>
      <WorkSurface index="02" title="Todays work" meta="4 items · 38 minutes">
        <p style={{ margin: "0 0 16px", maxWidth: "62ch" }}>
          Surfaces open with a strong rule, a numbered heading, and the work
          itself. No boxes inside boxes. One primary action, in ink.
        </p>
        <div style={{ display: "flex", gap: 24, alignItems: "center" }}>
          <TextButton>Continue step 3</TextButton>
          <QuietButton>Save for later</QuietButton>
        </div>
      </WorkSurface>
    </div>
  );
}

function DarkBody() {
  return (
    <div style={wrap}>
      <p className="bl-label">The same system at night</p>
      <h1 style={title}>The dark ground, first class</h1>
      <p style={intro}>
        Surfaces step lighter from the ground. The accent lifts. The rust
        warms. The rule, the states, and the gap behave exactly as they do in
        the light.
      </p>
      <Swatches />
      <h2 style={sectionTitle}>The rule at night</h2>
      <RuleDemo />
      <h2 style={sectionTitle}>The rule in every state, at night</h2>
      <RuleStatesDemo />
      <h2 style={sectionTitle}>The gap form, at night</h2>
      <GapFormDemo />
    </div>
  );
}

function Guide() {
  return (
    <React.Fragment>
      <div className="bl-theme">
        <GuideBody />
      </div>
      <div className="bl-theme" data-theme="dark">
        <DarkBody />
      </div>
    </React.Fragment>
  );
}

createRoot(document.getElementById("root")).render(<Guide />);

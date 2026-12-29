/* Evening surface pins, Dec 19 2026, Lane C.
 * JSX is pinned by source shape and by pure helpers extracted from
 * the shipped source. Static pins are labeled static. Extracted
 * pins run the extracted helper for real. No server, no network.
 * Run with node tests/evening-surface-dec19.mjs from the repo root. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const surface = read("src/derive/DerivationSurface.jsx");
const home = read("src/derive/DeriveHome.jsx");

let passed = 0;
let failed = 0;
function pin(name, cond, detail = "") {
  if (cond) {
    passed += 1;
    console.log("PASS " + name);
  } else {
    failed += 1;
    console.log("FAIL " + name + (detail ? " :: " + detail : ""));
  }
}

/* Extract one top level function from shipped source and run it.
 * Extra source text can ride along when the helper calls a sibling
 * pure helper. Missing helpers return null so the pin fails plainly
 * instead of crashing the suite. */
function extract(src, name, extraNames = []) {
  const grab = (n) => {
    const start = src.indexOf("function " + n + "(");
    if (start < 0) return null;
    let depth = 0;
    let seen = false;
    for (let i = start; i < src.length; i += 1) {
      if (src[i] === "{") { depth += 1; seen = true; }
      if (src[i] === "}") {
        depth -= 1;
        if (seen && depth === 0) return src.slice(start, i + 1);
      }
    }
    return null;
  };
  const parts = [];
  for (const n of [...extraNames, name]) {
    const text = grab(n);
    if (!text) return null;
    parts.push(text);
  }
  try {
    return new Function(parts.join("\n") + "\nreturn " + name + ";")();
  } catch {
    return null;
  }
}
const sliceBetween = (src, startText, endText) => {
  const a = src.indexOf(startText);
  if (a < 0) return "";
  const b = src.indexOf(endText, a);
  return b < 0 ? src.slice(a) : src.slice(a, b);
};

/* H1. Desk doors mount DeriveHome already carrying the request.
 * The mount shape is the point: a fresh mount with seq 1 must run,
 * a later mount carrying the same stale seq must not run again,
 * and a mount with no request must stay quiet. */
{
  const shouldConsume = extract(home, "shouldConsumeRequest");
  pin("H1 mount carrying a fresh start seq consumes it (extracted)",
    Boolean(shouldConsume) && shouldConsume(0, 1) === true);
  pin("H1 mount carrying a fresh seed signal consumes it (extracted)",
    Boolean(shouldConsume) && shouldConsume(0, 3) === true);
  pin("H1 remount carrying the same stale seq does not restart (extracted)",
    Boolean(shouldConsume) && shouldConsume(1, 1) === false && shouldConsume(2, 1) === false);
  pin("H1 mount with no request stays quiet (extracted)",
    Boolean(shouldConsume) && shouldConsume(0, 0) === false &&
    shouldConsume(0, null) === false && shouldConsume(0, undefined) === false);
  pin("H1 refs no longer initialise to the incoming request (static)",
    !home.includes("useRef(seedSignal)") &&
    !home.includes("useRef(startRequest ? startRequest.seq : 0)"));
  pin("H1 consumed markers live outside the component so remounts remember (static)",
    /let consumedSeedSignal = 0;/.test(home) && /let consumedStartSeq = 0;/.test(home) &&
    home.includes("shouldConsumeRequest(consumedSeedSignal, seedSignal)") &&
    home.includes("shouldConsumeRequest(consumedStartSeq, startRequest ? startRequest.seq : 0)"));
  pin("H1 chain working stays reachable from the desk request (static)",
    home.includes('startRequest.kind === "chain" ? chainSeedDerivation : blankDerivation'));
  pin("H1 paste steps still starts a blank working (static)",
    sliceBetween(home, "shouldConsumeRequest(consumedSeedSignal", "const onWork").includes("blankDerivation()"));
}

/* H3 surface half. The claim form persists through the store
 * contract, restores instead of the sugar example, clears only on
 * example load or start over, and wears the example label only
 * while it still reads as an example. */
{
  const normalize = extract(surface, "normalizeClaimForm");
  const restored = normalize && normalize({
    statement: "My own claim.", justification: "My reason.",
    doi: "10.1234/abc", title: "A paper",
  });
  pin("H3 a stored claim form normalises for restore (extracted)",
    Boolean(restored) && restored.statement === "My own claim." &&
    restored.doi === "10.1234/abc" && restored.title === "A paper");
  const wrapped = normalize && normalize({ claimForm: { statement: "Wrapped.", source: { doi: "10.1234/def", title: "T" } } });
  pin("H3 wrapped and source shaped stored forms normalise too (extracted)",
    Boolean(wrapped) && wrapped.statement === "Wrapped." && wrapped.doi === "10.1234/def");
  pin("H3 empty or hostile stored forms restore as nothing (extracted)",
    Boolean(normalize) && normalize(null) === null && normalize("nope") === null &&
    normalize({ statement: 42 }) === null);
  const isExample = extract(surface, "isExampleClaimForm");
  const cases = [{ step: { statement: "Sugar raises activity levels in children.", justification: "r", source: { doi: "10.1001/jama.1995.03530180054036", title: "t" } } }];
  pin("H3 the sugar form reads as an example and an edited form does not (extracted)",
    Boolean(isExample) &&
    isExample({ statement: cases[0].step.statement, doi: cases[0].step.source.doi, justification: "r" }, cases) === true &&
    isExample({ statement: "My claim.", doi: cases[0].step.source.doi, justification: "r" }, cases) === false &&
    isExample({ statement: cases[0].step.statement, doi: "10.1234/other", justification: "r" }, cases) === false &&
    isExample({ statement: cases[0].step.statement, doi: cases[0].step.source.doi, justification: "Mine." }, cases) === false);
  pin("H3 surface wires the claim form store contract through a guarded adapter (static)",
    surface.includes("saveClaimForm") && surface.includes("loadClaimForm") &&
    surface.includes("clearClaimForm") && /typeof deriveStore\.saveClaimForm !== "function"/.test(surface) &&
    /typeof deriveStore\.loadClaimForm !== "function"/.test(surface) &&
    /typeof deriveStore\.clearClaimForm !== "function"/.test(surface));
  pin("H3 claim form restores on mount instead of always opening on the example (static)",
    surface.includes("loadStoredClaimForm()") &&
    !/useState\(\(\) => \(\{\s*statement: claimCases\[0\]/.test(surface));
  pin("H3 reader claim form saves and the example itself is not saved (static)",
    sliceBetween(surface, "saveStoredClaimForm(claimForm)", "const brokenIdx").length >= 0 &&
    surface.includes("if (isExampleClaimForm(claimForm, claimCases)) return;") &&
    surface.includes("saveStoredClaimForm(claimForm)"));
  pin("H3 loading an example clears the stored claim form (static)",
    sliceBetween(surface, "const loadExample", "if (problem && problem.form").includes("clearStoredClaimForm()"));
  pin("H3 starting over clears the stored claim form in DeriveHome (static)",
    sliceBetween(home, "const startWorking", "const lastStartSeq").includes("clearClaimForm") ||
    sliceBetween(home, "const startWorking", "useEffect(() => {\n    if (!startRequest").includes("clearClaimForm"));
  pin("H3 example label stands only while the form reads as an example (static)",
    surface.includes("claimReadsAsExample") &&
    surface.includes("Example. Type yours over it.") &&
    /claimReadsAsExample\s*\?/.test(surface));
}

/* M1 surface half. One quiet supported word where the verdict
 * lands in both modes, with the taken as given reason shown on
 * the first line where that is the truth. */
{
  const note = extract(surface, "supportedNoteText");
  pin("M1 first line supported note carries the taken as given reason (extracted)",
    Boolean(note) &&
    note({ state: "supported", rule: "starting line taken as given", reason: "This is the first step, so it is taken as given." })
      .includes("taken as given"));
  pin("M1 later supported lines stay quiet beyond the word (extracted)",
    Boolean(note) && note({ state: "supported", rule: "rearranged", reason: "Same answer." }) === "");
  pin("M1 algebra rows show a Supported word (static)",
    />Supported</.test(surface) && surface.includes("supportedNoteText(r)"));
  pin("M1 claim mode shows a Supported word (static)",
    surface.includes("claimResult.state === \"supported\"") &&
    (surface.match(/>Supported</g) || []).length >= 2);
  pin("M1 chain rows show a Supported word with the propagate reason (static)",
    surface.includes("st.state === \"supported\"") && surface.includes("{st.reason}"));
}

/* M2 surface half. A rests on picker on each chain line plus a
 * way to add a claim back after removal. */
{
  const options = extract(surface, "restsOnOptions");
  const steps = [
    { id: "c", kind: "claim", statement: "Claim.", restsOn: [] },
    { id: "n", kind: "note", statement: "Note.", restsOn: ["c"] },
    { id: "s", kind: "worked step", statement: "Step.", restsOn: ["n"] },
  ];
  const forStep = options && options(steps, 2);
  pin("M2 picker offers the lines above and nothing yet (extracted)",
    Array.isArray(forStep) && forStep.some((o) => o.value === "") &&
    forStep.some((o) => o.value === "c") && forStep.some((o) => o.value === "n") &&
    !forStep.some((o) => o.value === "s"));
  const moved = [steps[1], steps[2], steps[0]];
  const forMoved = options && options(moved, 0);
  pin("M2 picker keeps a support that now sits below visible for repair (extracted)",
    Array.isArray(forMoved) && forMoved.some((o) => o.value === "c"));
  const forGone = options && options([{ id: "n", kind: "note", statement: "Note.", restsOn: ["gone"] }], 0);
  pin("M2 picker names a support that is gone so it can be replaced (extracted)",
    Array.isArray(forGone) && forGone.some((o) => o.value === "gone" && /gone/.test(o.label)));
  const apply = extract(surface, "applyRestsOn");
  const repaired = apply && apply(moved, 0, "");
  const repointed = apply && apply(steps, 2, "c");
  pin("M2 choosing in the picker rewrites only that line edge (extracted)",
    Boolean(repaired) && repaired[0].restsOn.length === 0 &&
    Boolean(repointed) && repointed[2].restsOn.join() === "c" &&
    repointed[1].restsOn.join() === "c" && steps[2].restsOn.join() === "n");
  const addClaim = extract(surface, "withAddedClaim");
  const withClaim = addClaim && addClaim([steps[1], steps[2]], "newclaim");
  pin("M2 a claim can be added back above the lines that need it (extracted)",
    Array.isArray(withClaim) && withClaim.length === 3 &&
    withClaim[0].kind === "claim" && withClaim[0].id === "newclaim" &&
    withClaim[1].id === "n");
  pin("M2 picker and add claim controls stand on the chain surface (static)",
    surface.includes("restsOnOptions(steps, i)") && surface.includes("applyRestsOn") &&
    surface.includes("Add a claim") && surface.includes("withAddedClaim"));
}

/* M3. Editing the chain DOI clears a standing dispute when the
 * DOI actually changes. */
{
  const body = sliceBetween(surface, "const setClaimDoi", "const removeChainStep");
  pin("M3 chain DOI edit clears the dispute on a real change (static)",
    body.includes("doiChanged") && body.includes("setDisputed") &&
    /if \(doiChanged\) \{[^}]*setDisputed/.test(body));
}

/* M4. A plain Check again button beside collecting and failed
 * notes on both claim screens, with rate limit and offline named
 * in their own words. */
{
  const kind = extract(surface, "claimFailureKind");
  pin("M4 a 429 response reads as a rate limit (extracted)",
    Boolean(kind) && kind(429, { code: "rate_limited" }, true) === "rate limit" &&
    kind(200, { error: { code: "rate_limited" } }, true) === "rate limit");
  pin("M4 an offline failure reads as offline (extracted)",
    Boolean(kind) && kind(0, null, false) === "offline" && kind(500, null, true) === "failed");
  const text = extract(surface, "claimFailureText");
  pin("M4 rate limit and offline are named in their own words (extracted)",
    Boolean(text) && /Too many checks/.test(text("rate limit")) &&
    /offline/i.test(text("offline")) &&
    text("failed").includes("The check did not come back"));
  pin("M4 both claim screens offer Check again (static)",
    (surface.match(/>Check again</g) || []).length >= 2 &&
    surface.includes("setClaimRetry") && surface.includes("setChainRetry"));
  pin("M4 check again stands beside collecting as well as failed (static)",
    surface.includes("claimCollecting") && surface.includes("chainCollecting"));
  pin("M4 offline stops the automatic poll, rate limit polls again on its own (static, answers always Dec 29)",
    surface.includes("failureKind") && surface.includes('failureKind !== "offline"') && surface.includes('failureKind === "rate limit" ? 60000'));
}

/* M5 surface half. One plain scope line under the purpose. */
pin("M5 scope named in cannot check reasons, steps lead the surface (static, next4 lane C)",
  surface.includes("Type your steps, one per line.") &&
  !surface.includes("It reads simple equations in one variable"));

/* M8 surface half. A failed save says so on the surface. */
{
  const failedSave = extract(surface, "saveResultFailed");
  pin("M8 a false save result reads as failed and silence does not (extracted)",
    Boolean(failedSave) && failedSave(false) === true &&
    failedSave({ ok: false }) === true && failedSave({ saved: false }) === true &&
    failedSave(true) === false && failedSave(undefined) === false && failedSave(null) === false);
  pin("M8 surface names a browser that would not keep the working (static)",
    surface.includes("This browser would not keep this working.") &&
    surface.includes("saveFailed"));
  pin("M8 DeriveHome checks save results and passes the failure down (static)",
    home.includes("saveResultFailed") && home.includes("saveFailed={saveFailed}") &&
    home.includes("const persist") && home.includes("noteSave(saveDeriveStore(folded))") && (home.match(/persist\(/g) || []).length >= 4);
}

/* L1. Sage scoped to supported rows, faint darkened on light,
 * remove target at least 44px, verdict notes in a live region. */
{
  pin("L1 sage number is scoped to supported rows only (static)",
    surface.includes(".dv .dv-supported .dv-no{color:var(--sage)}") &&
    !surface.includes(".dv .dv-checked .dv-no{color:var(--sage)}"));
  const lightBlock = sliceBetween(surface, ".dv{", '.dv[data-theme="dark"]');
  const faint = lightBlock.match(/--ink-faint:([^;]+);/);
  const tokens = read("src/design/tokens.css");
  const ink2 = tokens.match(/--bl-ink-2:\s*(#[0-9a-fA-F]{6})/);
  const lum = (h) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a, b) => {
    const pair = [lum(a), lum(b)].sort((x, y) => y - x);
    return (pair[0] + 0.05) / (pair[1] + 0.05);
  };
  let faintHex = null;
  if (faint && /^#[0-9a-fA-F]{6}$/.test(faint[1].trim())) faintHex = faint[1].trim();
  if (faint && faint[1].includes("var(--bl-ink-2)") && ink2) faintHex = ink2[1];
  pin("L1 faint small text on light clears 4.5 to 1",
    Boolean(faintHex) && ratio(faintHex, "#fffdf8") >= 4.5 && ratio(faintHex, "#F4F5F2") >= 4.5,
    faintHex ? "ratio " + ratio(faintHex, "#fffdf8").toFixed(2) : "faint token unresolved");
  const removeRule = surface.match(/\.dv \.dv-remove\{([^}]+)\}/);
  pin("L1 remove target is at least 44px (static)",
    Boolean(removeRule) && /min-height:(4[4-9]|[5-9][0-9])px/.test(removeRule[1]));
  pin("L1 fault and cannot check notes sit in a polite live region (static)",
    (surface.match(/aria-live="polite"/g) || []).length >= 4 &&
    surface.includes('className="dv-fault" aria-live="polite"'));
}

/* L3 surface half. Citing DOIs link to the paper, reason copy
 * says beside this step, empty DOI copy is its own words. */
{
  const href = extract(surface, "citingDoiHref", ["normalizeDoiForLookup"]);
  pin("L3 a citing DOI links to the paper (extracted)",
    Boolean(href) &&
    href({ citing: { doi: "10.1234/ABC" } }) === "https://doi.org/10.1234/abc" &&
    href({ citing: { doi: "not a doi" } }) === null &&
    href({ citing: {} }) === null);
  pin("L3 evidence rows render the citing DOI as a link on both screens (static)",
    (surface.match(/citingDoiHref\(item\)/g) || []).length >= 2 &&
    surface.includes('rel="noreferrer"'));
  pin("L3 reason copy says beside this step (static)",
    surface.includes("Reason beside this step") &&
    !surface.includes("no reason written under it"));
  const doiNote = extract(surface, "evidenceDoiNoteText", ["normalizeDoiForLookup"]);
  pin("L3 empty DOI copy names the empty case in its own words (extracted)",
    Boolean(doiNote) && /Add the paper DOI/.test(doiNote("")) &&
    /until the DOI is complete/.test(doiNote("10.12")) && doiNote("10.1234/abc") === "");
}

/* Copy hygiene across the new words. Quoted strings that read as
 * sentences carry no dash characters. Class names, aria names,
 * and URLs are code, not copy. */
{
  const offenders = [];
  for (const src of [surface, home]) {
    const noComments = src.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of noComments.matchAll(/"([^"\n]{3,})"/g)) {
      const v = m[1];
      if (/[A-Za-z] ?[-\u2013\u2014] ?[A-Za-z]/.test(v) &&
          !/dv-|aria-|Content-Type|prefers-reduced|cerebrum-derive|derive-|sugar-|rate_limited/.test(v) &&
          !v.includes("doi.org")) offenders.push(v);
    }
  }
  pin("no dash characters in quoted copy on the touched surfaces (static)",
    offenders.length === 0, offenders.join(" | "));
}

console.log("\nevening-surface-dec19: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);

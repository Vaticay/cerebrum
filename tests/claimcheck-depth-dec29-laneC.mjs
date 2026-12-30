/**
 * Lane C wave three, Dec 29 2026. Live 577fb7f probes in
 * cerebrum-answers2-dec29/probes-after: written 7 of 10, cited
 * at least two on 4, claim checked on 4.
 * Eyes and toast: tiers failed. Gemini timed out at the 4500
 * race cap, mistral started 500 ms late under the hedge and
 * capped at 4001, openrouter started 1000 ms late and capped
 * at 3501. No landed verdict in any trace arrived inside the
 * hedge, so the hedge never saved a seat. It only stole cap
 * from the later seats.
 * Soda: mistral landed a verdict and the panel still read
 * checked 0. Its supported quote joined two verbatim abstract
 * fragments with an ellipsis, and the verbatim test read the
 * joined string as one substring and refused it.
 * Eyes popcorn spicy: minSupport stood down on budget at the
 * tail reserve. Dosage: minSupport stood down on no time
 * against the synthesis deadline, while the request still
 * held the checker window behind it. All four shipped one
 * cited source.
 * Run with: node tests/claimcheck-depth-dec29-laneC.mjs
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

const sodaPaper = {
  title: "Formulation of carbonated peach juice beverage",
  abstract: "A carbonated beverage was prepared utilizing peach juice concentrate with the addition of sugar syrup and chilled water containing carbon dioxide under pressure. The drink retained its fizz while sealed.",
};
const sodaAnswer = "## The short answer\n\nAdding carbon dioxide to a fruit based liquid creates a carbonated drink and the gas stays in while the container is closed [1].";

await test("soda shape: an ellipsis joined verbatim quote counts as checked", () => {
  const quote = "utilizing peach juice concentrate ... addition of sugar syrup and chilled water containing carbon dioxide";
  assert.equal(S.quoteIsVerbatimInAbstract(quote, sodaPaper), true,
    "two verbatim fragments joined by an ellipsis read as a fabricated quote");
  const attributed = S.attributeDeepFactCheckClaims([{
    claim: "Adding carbon dioxide to a fruit based liquid creates a carbonated drink [1].",
    status: "supported", quote, sourceIndex: 1,
    justification: "The abstract describes adding carbon dioxide to peach juice.",
  }], sodaAnswer, [sodaPaper]);
  assert.equal(attributed[0].unattributed, false,
    "the landed soda verdict still leaves every count as unattributed");
});

await test("control: a fabricated or reordered fragment still fails the quote test", () => {
  assert.equal(S.quoteIsVerbatimInAbstract(
    "utilizing peach juice concentrate ... the drink cured every disease studied",
    sodaPaper), false, "a fabricated second fragment passed");
  assert.equal(S.quoteIsVerbatimInAbstract(
    "addition of sugar syrup ... utilizing peach juice concentrate",
    sodaPaper), false, "reordered fragments passed");
  assert.equal(S.quoteIsVerbatimInAbstract("carbon dioxide", sodaPaper), true,
    "a plain verbatim quote stopped passing");
});

await test("eyes and toast shape: race seats start together, no hedge steals cap", async () => {
  const realFetch = globalThis.fetch;
  const starts = [];
  const t0 = Date.now();
  const verdict = JSON.stringify({ claims: [{
    sentence_index: 1, source_index: 1,
    quote: "utilizing peach juice concentrate",
    status: "supported", justification: "Stated in the abstract.",
  }] });
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    starts.push({ u, at: Date.now() - t0 });
    if (u.includes("mistral")) {
      await new Promise((r) => setTimeout(r, 600));
      return new Response(JSON.stringify({
        choices: [{ message: { content: verdict } }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    // Gemini and openrouter hang until the winner aborts them.
    return new Promise((_, reject) => {
      const signal = opts && opts.signal;
      if (signal) signal.addEventListener("abort", () => {
        const err = new Error("The operation was aborted");
        err.name = "AbortError";
        reject(err);
      });
    });
  };
  try {
    let remaining = 9;
    const ledger = {
      remaining: () => remaining,
      spend: () => { remaining--; },
      spendBinding: () => { remaining--; },
    };
    const trace = [];
    const claims = await S.deepFactCheck(sodaAnswer, [sodaPaper],
      { GEMINI_KEY: "k", MISTRAL_KEY: "k", OPENROUTER_KEY: "k" },
      ledger, trace, Date.now() + 6000,
      { synthesisModel: "groq:openai/gpt-oss-120b" });
    assert.ok(claims && claims.length === 1,
      "no verdict landed: " + JSON.stringify(trace));
    assert.equal(claims.checkTier, "mistral");
    const mistralStart = starts.find((s) => s.u.includes("mistral"));
    const orStart = starts.find((s) => s.u.includes("openrouter"));
    assert.ok(mistralStart && mistralStart.at < 250,
      "mistral seat started at " + (mistralStart && mistralStart.at) + " ms, the hedge still delays it");
    assert.ok(orStart && orStart.at < 250,
      "openrouter seat started at " + (orStart && orStart.at) + " ms, the hedge still delays it");
  } finally { globalThis.fetch = realFetch; }
});

const okHealth = [{ name: "retrieval", ok: true }, { name: "validation", ok: true }];
const depthPlan = (over = {}) => S.citationDepthRetryPlan({
  citedBefore: 1, evidenceCount: 11, stageHealth: okHealth,
  ledgerRemaining: 20, msLeft: 20000, factCheckOn: true, ...over,
});

await test("eyes popcorn spicy shape: depth fires at the tail reserve, legs capped, checker seats kept", () => {
  const atTail = depthPlan({ ledgerRemaining: S.SUBREQUEST_TAIL_RESERVE });
  assert.equal(atTail.fire, true,
    "depth still stands down on budget with the tail reserve standing: " + JSON.stringify(atTail));
  // Wave four Lane B: one final floor repair leg also stands
  // behind the checker, so the tail funds one depth leg.
  assert.equal(atTail.legCap, 1, "depth race is not capped above checker, metering and repair seats");
  const oneSeat = depthPlan({ ledgerRemaining: S.FACT_CHECK_SUBREQUEST_RESERVE + 3 });
  assert.equal(oneSeat.fire, true, "one depth leg above the reserved seats refused");
  assert.equal(oneSeat.legCap, 1);
  const noSeat = depthPlan({ ledgerRemaining: S.FACT_CHECK_SUBREQUEST_RESERVE + 2 });
  assert.equal(noSeat.fire, false, "depth would spend the checker seats themselves");
  assert.equal(noSeat.reason, "budget");
});

await test("dosage shape: depth close prices the request clock, not the synthesis deadline", () => {
  const p = depthPlan({ citedBefore: 2, msLeft: 11000 });
  assert.equal(p.fire, true,
    "depth stands down on no time while a reserve respecting close exists: " + JSON.stringify(p));
  assert.equal(p.closeMs, 4750, "close does not leave the checker window and assembly reserve standing");
  const late = depthPlan({ citedBefore: 2, msLeft: 7000 });
  assert.equal(late.fire, false, "depth fires with no real close window");
  assert.equal(late.reason, "no-time");
  assert.ok(src.includes("msLeft: msLeft(),"),
    "handler still prices depth against the synthesis deadline");
  assert.ok(src.includes("depthPlan.closeMs"),
    "handler does not ride the planned close window");
  assert.ok(src.includes("legCap: depthPlan.legCap"),
    "handler does not cap the depth race legs");
});

await test("seats reserved: the quality retry cannot spend the depth seat or the checker seats", () => {
  assert.equal(
    S.waveLegAllowance(10, 9, { keepTailReserve: true, factCheckOn: true, draftInHand: true }),
    7, "plain draft in hand allowance moved");
  // Wave six Lane A: the depth seat is two units, the depth
  // leg and the metering unit behind the checker. One unit
  // left the depth race a unit short on legs onion and sky.
  assert.equal(
    S.waveLegAllowance(10, 9, { keepTailReserve: true, factCheckOn: true, draftInHand: true, reserveDepthSeat: true }),
    5, "no depth seat held back from a post winner retry");
  assert.ok(src.includes("reserveDepthSeat: true"),
    "no retry site reserves the depth seat");
});

await test("thin cited pinned rescue fires above the checker reserve, capped at two legs", () => {
  const block = src.slice(src.indexOf("THIN CITED PINNED RESCUE"),
    src.indexOf("ADMISSION FLIP"));
  assert.ok(block.includes("ledger.remaining() > FACT_CHECK_SUBREQUEST_RESERVE + 1 + FINAL_FLOOR_REPAIR_RESERVE"),
    "thin cited rescue still gated on the whole tail reserve");
  assert.ok(block.includes("Math.min(2, ledger.remaining() - FACT_CHECK_SUBREQUEST_RESERVE - 1 - FINAL_FLOOR_REPAIR_RESERVE)"),
    "thin cited rescue race is not capped above checker, metering and repair units");
});

await test("markers survive strips: stemmed mechanism words bind the citation", () => {
  const papers = [
    { title: "Steam explosion processing of hull less barley",
      abstract: "Gelatinisation of starch followed hull rupture during heating. Expansion increased as steam pressure rose inside the kernel." },
    { title: "Carbon dioxide solubility in aqueous solutions",
      abstract: "Carbon dioxide solubility in water falls as temperature rises and grows with pressure in sealed vessels." },
  ];
  const draft = "## The short answer\n\nGelatinizing kernels ruptures hulls and expands starch [1]. Carbon dioxide stays dissolved in the sealed drink while pressure holds [2].";
  const stripped = S.stripUnsupportedCitations(draft, papers);
  assert.match(stripped.text, /\[1\]/,
    "the mechanism marker died on inflection alone: " + JSON.stringify(stripped.removed));
  assert.match(stripped.text, /\[2\]/, "the second marker died");
  assert.equal(S.pinnedRetryAcceptable(draft, papers, [1, 2]), true,
    "a two paper pinned draft citing both papers that bind was refused");
  const off = "## The short answer\n\nPhotosynthesis in deep ocean algae fixes carbon through light harvesting pigments [1].";
  const offStripped = S.stripUnsupportedCitations(off, papers);
  assert.doesNotMatch(offStripped.text, /\[1\]/,
    "an unrelated claim kept its marker under the stemmed binding");
});

await test("record ledger carries the same refusal count as the response ledger", () => {
  const record = S.buildSearchRecord({
    question: "why does soda fizz", answer: sodaAnswer, sources: [], funnel: { gathered: 4, cited: 1 },
    ledger: { used: 50, limit: 50, remaining: 0, byStage: {}, refused: 1, totalRefused: 1, constants: {} },
  });
  assert.equal(record.ledger.totalRefused, 1,
    "the record whitelist drops totalRefused and the two ledgers disagree");
});

await test("cache schema moved so warm single source unchecked panels stop serving", () => {
  assert.ok(src.includes('const CACHE_SCHEMA_VERSION = "v73"'),
    "cache schema did not move past v65");
});

console.log(`\nclaimcheck-depth-dec29-laneC: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);

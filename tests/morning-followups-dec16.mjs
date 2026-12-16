import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contextAction, answerFromContext } from "../functions/lib/conversation.js";

let passed = 0;
function t(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => { passed += 1; console.log("ok - " + name); });
}

/* Item 25: plain follow up phrasings reach the context route. */
await t("item25 summary phrasings route to summary", () => {
  for (const q of [
    "summarize this in one sentence",
    "summarize this in 3 bullet points",
    "summarize this in a paragraph",
    "summarize this in two sentences",
    "summarize that in 1 bullet point",
    "can you summarize that for me",
    "summarize this for me please",
    "give me the tldr",
    "give me a tldr of this",
    "tldr for me",
  ]) assert.equal(contextAction(q), "summary", q);
});
await t("item25 explain phrasings route to explain", () => {
  for (const q of [
    "eli5 this",
    "eli5",
    "explain like I am five",
    "explain like I'm five",
    "explain this like I am five",
    "in plain english",
    "plain english please",
    "explain in plain english",
    "shorter please",
    "shorter",
    "make it shorter for me",
  ]) assert.equal(contextAction(q), "explain", q);
});
await t("item25 bare sources phrasings route to sources", () => {
  for (const q of ["give me the sources", "sources?", "sources", "the sources", "references", "show me the sources for me"]) {
    assert.equal(contextAction(q), "sources", q);
  }
});
await t("item25 topic questions still miss the context route", () => {
  for (const q of [
    "Summarize photosynthesis",
    "summarize photosynthesis in one sentence",
    "eli5 photosynthesis",
    "explain like I am five how vaccines work",
    "sources on creatine",
    "What is TLDR-seq?",
    "Find more papers on this",
    "Explain lignocellulose degradation step by step",
    "in plain english what is entropy",
  ]) assert.equal(contextAction(q), null, q);
});

/* Item 18: context cascade tries every provider, strips think blocks
   before the citation check, and bracketed years or out of range
   numbers are not invented citations. */
const history = [
  { role: "user", content: "Does creatine help strength?" },
  { role: "assistant", content: "Creatine helps strength [1].", sources: [{ title: "Paper one", url: "https://example.org/a" }, { title: "Paper two", url: "https://example.org/b" }] },
];
const savedFetch = globalThis.fetch;
try {
  await t("item18 cascade tries providers past the first two jobs", async () => {
    const urls = [];
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      if (urls.length < 3) return { ok: false, text: async () => "no", json: async () => ({}) };
      return { ok: true, text: async () => "", json: async () => ({ choices: [{ message: { content: "A short summary [1]." } }] }) };
    };
    const env = {
      AI: { run: async () => { throw new Error("workers ai down"); } },
      GROQ_KEY: "x", CEREBRAS_KEY: "x", GEMINI_KEY: "x", MISTRAL_KEY: "x",
    };
    const r = await answerFromContext("summarize this", history, env, "summary");
    assert.equal(r && r.answer, "A short summary [1].");
    assert.equal(urls.length, 3, "fetch jobs tried: " + urls.join(", "));
  });
  await t("item18 bracketed year and out of range numbers are accepted", async () => {
    globalThis.fetch = async () => { throw new Error("no network"); };
    const env = { AI: { run: async () => ({ response: "In [2024] the effect held [1], across [100] trials." }) } };
    const r = await answerFromContext("summarize this", history, env, "summary");
    assert.equal(r && r.answer, "In [2024] the effect held [1], across [100] trials.");
  });
  await t("item18 invented citation inside the sane range is still rejected", async () => {
    const env = { AI: { run: async () => ({ response: "Invented reference [9]." }) } };
    assert.equal(await answerFromContext("summarize this", history, env, "summary"), null);
  });
  await t("item18 closed think block is stripped before the citation check", async () => {
    const env = { AI: { run: async () => ({ response: "<think>maybe cite [99] here</think>Clean summary [1]." }) } };
    const r = await answerFromContext("summarize this", history, env, "summary");
    assert.equal(r && r.answer, "Clean summary [1].");
  });
  await t("item18 unclosed think block never ships as the answer", async () => {
    const env = { AI: { run: async () => ({ response: "<think>still reasoning about [1] and never finished" }) } };
    assert.equal(await answerFromContext("summarize this", history, env, "summary"), null);
  });
  await t("item18 unclosed think tail is cut from a clean start", async () => {
    const env = { AI: { run: async () => ({ response: "Clean summary [1]. <think>leftover reasoning [99]" }) } };
    const r = await answerFromContext("summarize this", history, env, "summary");
    assert.equal(r && r.answer, "Clean summary [1].");
  });
} finally {
  globalThis.fetch = savedFetch;
}

/* Client side logic, extracted verbatim from CerebrumApp.jsx. */
const SRC = readFileSync(new URL("../src/CerebrumApp.jsx", import.meta.url), "utf8");
const blockStart = SRC.indexOf("const MODE_SIGNALS");
const blockEnd = SRC.indexOf("/* 2026-10-22 (simplify audit SH8)", blockStart);
assert.ok(blockStart > 0 && blockEnd > blockStart, "composer helper block not found");
const sandbox = {};
new Function(
  "exports", "contextAction",
  SRC.slice(blockStart, blockEnd) +
    "; exports.predictAskMode = predictAskMode;" +
    " exports.resolveAskMode = typeof resolveAskMode === 'function' ? resolveAskMode : null;" +
    " exports.cleanFollowUpQuestion = typeof cleanFollowUpQuestion === 'function' ? cleanFollowUpQuestion : null;" +
    " exports.smartFollowUpChips = typeof smartFollowUpChips === 'function' ? smartFollowUpChips : null;" +
    " exports.followUpTopicQ = typeof followUpTopicQ === 'function' ? followUpTopicQ : null;" +
    " exports.detectPaperIdent = detectPaperIdent;" +
    " exports.identChipReady = typeof identChipReady === 'function' ? identChipReady : null;"
)(sandbox, contextAction);

/* Item 16: typing an identifier must not chip mid entry. */
await t("item16 typed identifier fragments do not chip", () => {
  assert.equal(typeof sandbox.identChipReady, "function", "identChipReady missing");
  for (const v of ["10.1038/n", "10.1038/nature12373", "PMID: 3", "PMID: 1234567", "https://e", "https://example.com/some/paper", "arXiv:2401.1234"]) {
    const ident = sandbox.detectPaperIdent(v);
    assert.ok(ident, "detector should still see " + v);
    assert.equal(sandbox.identChipReady(v, ident, false), false, v);
  }
});
await t("item16 paste, delimiter, and complete fixed length ids chip", () => {
  for (const v of ["10.1038/n", "PMID: 3", "https://e"]) {
    assert.equal(sandbox.identChipReady(v, sandbox.detectPaperIdent(v), true), true, "paste " + v);
  }
  for (const v of ["10.1000/xyz123 ", "what about 10.1000/xyz123 today", "PMID: 123, thanks", "https://example.com/paper "]) {
    assert.equal(sandbox.identChipReady(v, sandbox.detectPaperIdent(v), false), true, "delimiter " + v);
  }
  for (const v of ["PMID: 12345678", "arXiv:2401.12345"]) {
    assert.equal(sandbox.identChipReady(v, sandbox.detectPaperIdent(v), false), true, "complete " + v);
  }
});
await t("item16 composer wires paste into the chip decision", () => {
  assert.match(SRC, /onPaste=/, "composer textarea has no paste hook");
  assert.match(SRC, /identChipReady\(/, "handleComposerChange never consults identChipReady");
});

/* Item 26: mode prediction for non composer asks, reset to explain. */
await t("item26 explicit asks predict or reset to explain", () => {
  assert.equal(typeof sandbox.resolveAskMode, "function", "resolveAskMode missing");
  const versus = "Creatine versus protein for strength gains";
  const plain = "What about in older adults";
  assert.equal(sandbox.resolveAskMode(versus, "explain", {}, true), "compare", "deep link versus");
  assert.equal(sandbox.resolveAskMode(plain, "compare", {}, true), "explain", "chip after compare");
  assert.equal(sandbox.resolveAskMode(versus, "explain", { predictMode: true }, false), "compare", "follow up versus");
  assert.equal(sandbox.resolveAskMode(plain, "compare", { predictMode: true }, false), "explain", "follow up plain");
});
await t("item26 composer and retry asks keep their mode", () => {
  const versus = "Creatine versus protein for strength gains";
  assert.equal(sandbox.resolveAskMode(versus, "explain", { fromComposer: true }, true), "explain", "composer override kept");
  assert.equal(sandbox.resolveAskMode(versus, "compare", { fromAutoRetry: true }, true), "compare", "retry keeps mode");
  assert.equal(sandbox.resolveAskMode(versus, "explain", {}, false), "explain", "typed composer ask already predicted while typing");
});
await t("item26 ask handler and voice and follow up run prediction", () => {
  assert.match(SRC, /resolveAskMode\(question, askMode, opts, q != null\)/, "ask handler does not resolve mode");
  assert.match(SRC, /mode: effectiveAskMode/, "request body does not send the resolved mode");
  assert.match(SRC, /onTranscript=\{\(t, done\) => handleComposerChange\(t/, "voice transcript bypasses composer change");
  assert.match(SRC, /ask\(input, \{ predictMode: true \}\)/, "follow up ask does not predict mode");
});
await t("item26 follow up placeholder follows the latest topic", () => {
  assert.equal(typeof sandbox.followUpTopicQ, "function", "followUpTopicQ missing");
  const turns = [
    { q: "Does creatine help strength in young men" },
    { q: "summarize this" },
    { q: "What about sleep quality in older adults" },
  ];
  assert.equal(sandbox.followUpTopicQ(turns), "What about sleep quality in older adults");
  assert.equal(sandbox.followUpTopicQ(turns.slice(0, 2)), "Does creatine help strength in young men");
  assert.match(SRC, /placeholder=\{followUpTopicQ\(turns\)/, "placeholder still pinned to the first turn");
});

/* Item 17: smart follow ups mapped onto the turn, dash cleaned. */
await t("item17 smart follow ups become dash free chips", () => {
  assert.equal(typeof sandbox.smartFollowUpChips, "function", "smartFollowUpChips missing");
  const chips = sandbox.smartFollowUpChips({
    smartFollowUps: [
      { q: "Is there a meta-analysis or systematic review on this topic?", why: "gap" },
      { q: "Has this been tested in humans \u2014 or is it still preclinical?", why: "gap" },
      { q: "  ", why: "blank" },
      { why: "no question" },
      null,
    ],
  });
  assert.equal(chips.length, 2);
  assert.equal(chips[0].label, "Is there a meta analysis or systematic review on this topic?");
  assert.equal(chips[0].query, chips[0].label);
  for (const c of chips) assert.ok(!/[-\u2010-\u2015\u2212]/.test(c.label), "dashed chip: " + c.label);
  assert.deepEqual(sandbox.smartFollowUpChips({}), []);
  assert.deepEqual(sandbox.smartFollowUpChips(null), []);
});
await t("item17 ask handler maps smartFollowUps onto the turn", () => {
  assert.ok(SRC.includes("smartFollowUps"), "client never reads smartFollowUps");
  assert.match(SRC, /smartFollowUpChips\(data\)/, "ask handler does not map smart follow ups");
});

/* Low family: IME composition Enter must not submit. */
await t("ime Enter does not submit composer or follow up", () => {
  const composerKey = SRC.slice(SRC.indexOf('id="cb-search"'), SRC.indexOf('placeholder={placeholder}'));
  assert.match(composerKey, /isComposing/, "composer keydown ignores composition");
  assert.ok(composerKey.indexOf("isComposing") < composerKey.indexOf("doAsk()"), "composition guard runs after submit");
  const followLine = SRC.split("\n").find((l) => l.includes('value={input} data-cb-followup="true"'));
  assert.ok(followLine, "follow up input not found");
  assert.match(followLine, /isComposing/, "follow up keydown ignores composition");
});

console.log("\nMorning follow ups Dec 16: " + passed + " passed");

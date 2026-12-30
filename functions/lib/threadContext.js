/* Thread context resolution (2026-12-22, follow up rewrite).
 *
 * A follow up is a question whose meaning lives in the thread:
 * "what about in kids", "does that change if I take it at night",
 * "does it still work if you take it every single night for
 * months". Before this module, carrying that context was
 * contingent three times over. The classifier needed a pronoun
 * inside eight words or a meta opener, the fragment floor needed
 * every content word to be a known angle word inside ten words,
 * and follow up mode itself required held sources, so a
 * dependent question with two new angle words, or one asked
 * after a source free answer, was searched as its own bare text
 * whenever the resolver LLM leg refused or answered out of
 * contract. That is the behaviour Dusty named: the follow up
 * acted like a new query.
 *
 * This module resolves the thread deterministically, with no
 * model call. It decides dependence from positive signals
 * (meta openers, pronoun and deictic back references, elliptical
 * fragments, corrections), extracts the topic from the previous
 * question and, when that question is itself vague, from the
 * previous answer substance and the cited paper titles, and
 * builds the search form and the standalone question the rest
 * of the pipeline runs on. A question that names its own
 * subject, introduces a new proper noun as its subject, or is
 * plain small talk stays new, so a topic change inside a thread
 * still works and plain science still reaches retrieval.
 */

const STOP = new Set([
  "what", "whats", "how", "does", "do", "did", "is", "are", "was", "were",
  "the", "a", "an", "of", "in", "on", "for", "to", "and", "or", "with",
  "by", "about", "tell", "me", "explain", "why", "when", "where", "which",
  "who", "can", "you", "please", "give", "show", "find", "search", "look",
  "up", "that", "this", "these", "those", "it", "its", "work", "works",
  "happen", "happens", "mean", "means", "between", "into", "from", "as",
  "at", "be", "been", "get", "got", "i", "my", "we", "our", "use", "used",
  "using", "there", "their", "they", "them", "he", "she", "his", "her",
  "him", "each", "every", "change", "changes", "through", "different",
  "part", "parts", "type", "types", "kind", "example", "within", "some",
  "other", "most", "many", "much", "very", "just", "also", "still",
  "really", "would", "could", "should", "might", "may", "will", "shall",
  "must", "need", "true", "false", "actually", "fact", "facts", "studies",
  "study", "papers", "paper", "research", "let", "lets", "make", "makes",
  "help", "helps", "helped", "keep", "keeps", "take", "takes", "took",
  "become", "come", "comes", "if", "then", "than", "too", "so", "but",
  "not", "no", "yes", "one", "ones", "same", "more", "less", "long",
  "understand", "know", "think", "say", "said", "thing", "things", "way", "your",
  "ways", "time", "times", "day", "days", "single", "first", "second",
]);

/* Angle words ask about an aspect of a subject rather than
 * naming one: who it is for, how much, when, how long, how
 * safe, compared with what, by what mechanism. */
const ANGLE = new Set([
  "dose", "doses", "dosage", "amount", "amounts", "quantity", "milligram",
  "milligrams", "gram", "grams", "daily", "week", "weeks", "month",
  "months", "year", "years", "per", "timing", "often", "frequently",
  "frequency", "duration", "morning", "evening", "night", "nightly",
  "bedtime", "before", "after", "instead", "safe", "safety", "risk",
  "risks", "risky", "dangerous", "harm", "harmful", "side", "someone",
  "anyone", "everyone", "people", "person", "adult", "adults", "child",
  "children", "kids", "kid", "teenager", "teenagers", "teens", "women",
  "woman", "men", "man", "pregnant", "pregnancy", "elderly", "older",
  "younger", "age", "ages", "best", "better", "worse", "worst", "worth",
  "effective", "effectiveness", "start", "starts", "stop", "stops",
  "normal", "typical", "usual", "recommended", "enough",
  "regular", "else", "general", "generally",
  "lasting", "last", "lasts", "tolerance", "mechanism", "compared",
  "versus", "alternative", "alternatives", "interaction", "interactions",
  "combined", "alone", "together", "food", "empty", "stomach",
  "high", "low", "higher",
  "lower", "increase", "increases", "decrease", "reduce", "reduces",
  "improve", "improves", "affect", "affects", "effect", "effects",
  "benefit", "benefits", "outcome", "outcomes", "evidence", "trial",
  "trials", "human", "humans", "animal", "animals", "mouse", "mice",
  "rat", "rats", "patients", "patient", "healthy", "sick", "diabetics",
  "term", "long", "downside", "downsides", "twice", "once", "bed",
  "daughter", "son", "toddler", "baby", "infant", "boy", "girl",
  "mother", "father", "mom", "dad", "husband", "wife", "rebound",
  "withdrawal", "dependence", "grogginess", "groggy",
  /* Plain family and age words (answers wave seven Lane D,
   * kids specimen): what about grandma and how about a seven
   * year old named no angle the dependence branches could
   * read, so the follow up searched as a new question with
   * no population at all. */
  "grandma", "grandpa", "grandmother", "grandfather", "grandparents",
  "granddaughter", "grandson", "niece", "nephew",
  "nursing", "breastfeeding", "old",
  /* Grown ups usually take (wave nine Lane D, dosage
   * specimen): grown, ups and usually read as new substance,
   * so and what do grown ups usually take searched as a new
   * question naming no substance at all. They are population
   * and framing angle words, like adults and usual beside
   * them. A named new substance still stays new. */
  "grown", "ups", "usually",
  "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen",
]);

const GENERIC = new Set([
  "cause", "causes", "caused", "work", "works", "working", "help",
  "helps", "change", "changes", "affect", "affects", "matter", "matters",
  "apply", "applies", "happen", "happens", "use", "using", "take",
  "taking", "give", "gives", "keep", "keeps", "still", "really",
]);

function tokens(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function contentWords(text) {
  return tokens(text).filter((w) => w.length > 2 && !STOP.has(w));
}

function stripMarkers(text) {
  return String(text || "")
    .replace(/\[(\d+)\]/g, "")
    .replace(/^#{1,6}\s+.*$/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/* The substance of the previous answer: its opening sentences
 * plus any sentence carrying a number, capped. This is what the
 * follow up builds on, and where the topic lives when the
 * previous question never named it. */
function answerSubstanceOf(answer) {
  const clean = stripMarkers(answer);
  if (!clean) return "";
  const sentences = clean.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 12);
  const picked = [];
  for (const s of sentences.slice(0, 2)) picked.push(s.trim());
  for (const s of sentences.slice(2)) {
    if (picked.join(" ").length >= 560) break;
    if (/\d/.test(s) && !picked.includes(s.trim())) picked.push(s.trim());
  }
  return picked.join(" ").slice(0, 700).trim();
}

function sourceKeyOf(s) {
  return String((s && (s.doi || s.title || s.url)) || "").toLowerCase().trim();
}

/* Cited papers held by the thread. The most recent source
 * bearing assistant turn is the shelf; an older turn joins only
 * when its titles share vocabulary with that shelf or with the
 * previous question, so papers from an abandoned topic do not
 * ride along, while a source free turn (a persona reply, a
 * summary) no longer drops the shelf on the floor. */
export function collectCitedSources(history, prevQuestion = "", cap = 12) {
  const turns = Array.isArray(history) ? history : [];
  const bearing = [];
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (t && t.role === "assistant" && Array.isArray(t.sources) && t.sources.length > 0) {
      bearing.push(t.sources);
    }
  }
  if (!bearing.length) return [];
  const primary = bearing[0];
  const anchor = new Set([
    ...contentWords(prevQuestion),
    ...primary.flatMap((s) => contentWords(s && s.title)),
  ]);
  const out = [];
  const seen = new Set();
  const addAll = (list) => {
    for (const s of list) {
      const key = sourceKeyOf(s);
      if (!key || seen.has(key) || out.length >= cap) continue;
      seen.add(key);
      out.push(s);
    }
  };
  addAll(primary);
  for (const older of bearing.slice(1, 3)) {
    const shares = older.some((s) =>
      contentWords(s && s.title).some((w) => anchor.has(w) && !ANGLE.has(w))
    );
    if (shares) addAll(older);
  }
  return out;
}

const SMALL_TALK = /^(hi|hello|hey|thanks|thank you|ok|okay|cool|great|nice|bye|goodbye|good morning|good night|how are you|appreciate it|that helps|that was helpful|got it)\b[.! ]*$/i;
const CORRECTION = /^(that|this|it)['’]?s\s+(wrong|incorrect|not right|false)|^(actually|no,?\s+it['’]?s|correction[:,])|you\s+(got|had|were)\s+(that|this|it)\s+wrong|^wrong\b|\bthat['’]?s\s+not\s+(right|correct|true)\b/i;
const META = /\b(what about|how about|tell me more|more about|expand on|elaborate|clarify|go deeper|dig deeper|you (said|mentioned|wrote|missed|forgot)|main point|main finding|focus on|and what|what else|anything else)\b/i;
const BACK_REF = /\b(it|its|that|this|they|them|their|those|these|he|she|his|her|him|the (effect|result|finding|dose|risk|benefit|timing|amount|duration|frequency|same|one|other)|same (thing|way|effect))\b/i;
/* Dose ask shape, one reading for dependence, the searched
 * form and the safety line. The plain take shape, what do
 * grown ups usually take, names no dose word and read as no
 * dose ask at every site (wave nine Lane D). */
const DOSE_ASK_RE = /\b(how much|how many|what dose|what amount|dose|dosage|milligrams?|mg|mcg)\b|\bwhat (?:do|does|should|can) (?:i|you|people|adults?|someone|anyone|kids?|children|grown ups|they|we)\b[^?]*\b(take|use|give)\b/i;
const DUMMY_IT = /^(is|was)\s+it\s+(true|false|possible|likely)\s+that\b|^what\s+is\s+it\s+like\b|^how\s+is\s+it\s+that\b/i;
const DUMMY_WEATHER = /\bit\s+(rains?|snows?|hails?|thunders?)\b/i;
/* Framing modifiers that name no substance of their own. They
 * stay in the standalone question the synthesis reads, and out
 * of the keyword search form and the new substance list, where
 * they would only compete for anchor slots. */
const FRAMING_NEW = new Set([
  "only", "few", "straight", "right", "back", "again", "much",
  "more", "less", "very", "just", "really", "actually", "usually",
  "grown", "whole", "good",
]);
/* Change predicates a subject pronoun can carry back to the
 * thread: the thing fogs, returns, wears off, clears. A plain
 * work or help predicate is not here, because that shape names
 * no thread event and a new subject can ride behind it. */
const CHANGE_PREDICATE = new Set([
  "fog", "fogs", "come", "comes", "return", "returns", "wear",
  "wears", "fade", "fades", "clear", "clears", "build", "builds",
  "drop", "drops", "rise", "rises", "fall", "falls", "stop",
  "stops", "start", "starts", "change", "changes", "happen",
  "happens",
]);

function isSmallTalk(q) {
  if (SMALL_TALK.test(q)) return true;
  const content = contentWords(q);
  if (/^(thanks|thank you)\b/i.test(q)) {
    return content.every((w) => ["thanks", "thank", "helpful", "great", "nice", "appreciated"].includes(w));
  }
  if (/^(hi|hello|hey)\b/i.test(q) && q.split(/\s+/).length <= 6) {
    return content.every((w) => ["there", "nova", "cerebrum"].includes(w));
  }
  return false;
}

/* Population constraint carriage (2026-12-29, answers wave
 * four Lane C, melatonin specimens). The thread read the kids
 * turn right, then the dose turn after it searched with no
 * population at all: kids is an angle word, angle words never
 * enter topicTerms, and the previous question alone was the
 * fragment. The shelf filled with child papers for a general
 * ask in one draw and adult papers could just as easily fill
 * a kids dose shelf in the next. Population is a constraint,
 * not an angle to drop. The current turn naming a population
 * wins. Otherwise the most recent user turn naming one
 * carries, because a dose fragment after a kids turn is still
 * about kids until the person says otherwise. Someone and
 * people name no population and reset nothing. */
const POPULATION_PATTERNS = [
  ["pregnant", /\b(pregnant|pregnancy|expecting a baby)\b/i, ["pregnancy", "pregnant"], "pregnant people"],
  /* Breastfeeding rides the perinatal shelf (wave seven
   * Lane D): safe while breastfeeding read no population,
   * so the shelf and the prompt treated it as a general
   * ask. Its own entry keeps the searched term honest. */
  ["pregnant", /\b(breastfeeding|while nursing)\b/i, ["breastfeeding", "lactation"], "breastfeeding people"],
  ["older", /\b(elderly|older (people|adults|person|men|women)|seniors?|old people|grandma|grandpa|grandmother|grandfather|grandparents?)\b/i, ["older adults", "elderly"], "older adults"],
  ["teen", /\b(teenagers?|teens?|adolescents?)\b/i, ["teenagers", "adolescents"], "teenagers"],
  /* Plain family words (wave seven Lane D, kids specimen):
   * is it safe for my daughter read population none, so
   * the shelf led adult papers and the prompt never named
   * children. A daughter or son named in a dose or safety
   * follow up is the child being asked about. */
  ["child", /\b(kids?|children|child|toddlers?|babies|baby|infants?|young children|little ones|daughters?|sons?|granddaughters?|grandsons?|nieces?|nephews?)\b/i, ["children", "kids"], "children"],
  ["adult", /\b(adults?|grown[ -]?ups?|grown adult)\b/i, ["adults"], "adults"],
];

/* A stated age is a population (wave seven Lane D): how
 * about a seven year old and what about my 8 year old read
 * no population and no dependence. The band follows the
 * number, spelled or digit, and an age past a human span
 * names no population here. */
const AGE_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20,
};
function populationFromAge(q) {
  const m = q.match(/\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)[ -]years?[ -]olds?\b/i);
  if (!m) return null;
  const age = /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : AGE_WORDS[m[1].toLowerCase()];
  if (!Number.isFinite(age) || age > 110) return null;
  if (age < 13) return { key: "child", terms: ["children", "kids"], label: "children" };
  if (age < 18) return { key: "teen", terms: ["teenagers", "adolescents"], label: "teenagers" };
  if (age < 65) return { key: "adult", terms: ["adults"], label: "adults" };
  return { key: "older", terms: ["older adults", "elderly"], label: "older adults" };
}

export function populationInText(text) {
  const q = String(text || "");
  const aged = populationFromAge(q);
  if (aged) return aged;
  for (const [key, re, terms, label] of POPULATION_PATTERNS) {
    if (re.test(q)) return { key, terms: terms.slice(), label };
  }
  return null;
}

/* An explicit return to the general case resets a carried
 * population (answers wave five Lane D): back to regular
 * people after a kids thread is a general ask again, and
 * shelving it as children would borrow the wrong dose in
 * the other direction. Someone alone still resets nothing,
 * because a dose fragment after a kids turn is about kids
 * until the person says otherwise. */
const POPULATION_RESET = /\b(regular people|normal people|everyone else|in general|generally|for people in general|back to (regular|normal|everyone))\b/i;

export function populationConstraintFor(query, history) {
  if (POPULATION_RESET.test(String(query || "")) && !populationInText(query)) {
    return { key: "none", terms: [], label: "no population named", source: "current" };
  }
  const own = populationInText(query);
  if (own) return { ...own, source: "current" };
  const turns = Array.isArray(history) ? history : [];
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (!t || t.role !== "user") continue;
    const carried = populationInText(t.content);
    if (carried) return { ...carried, source: "thread" };
  }
  return { key: "none", terms: [], label: "no population named", source: "none" };
}

function isSubstantiveUserTurn(content) {
  const q = String(content || "").trim();
  if (q.length < 4) return false;
  if (isSmallTalk(q)) return false;
  /* A vague question ("does it help") is still the question the
   * thread answered; its topic is recovered from the answer and
   * the cited titles below. */
  return true;
}

export function resolveThreadContext(query, history) {
  const q = String(query || "").trim();
  const turns = Array.isArray(history) ? history : [];
  const empty = {
    dependent: false, kind: "new", reason: "no thread",
    prevQuestion: "", prevAnswer: "", answerSubstance: "",
    citedSources: [], citedTitles: [], topicTerms: [], angleTerms: [],
    newTerms: [], searchQuery: q, standaloneQuestion: q,
    population: populationConstraintFor(q, turns),
  };
  if (!q || !turns.length) return empty;

  let prevQuestion = "";
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (t && t.role === "user" && isSubstantiveUserTurn(t.content)) {
      prevQuestion = String(t.content).trim();
      break;
    }
  }
  if (!prevQuestion) return empty;
  let prevAnswer = "";
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (t && t.role === "assistant" && String(t.content || "").trim()) {
      prevAnswer = String(t.content).trim();
      break;
    }
  }
  /* The topic question is the most recent user turn that names
   * a subject. When the previous question is itself a fragment
   * (what about in kids), its content is all angle and the
   * topic lives one turn back (does melatonin help people fall
   * asleep faster). Reading only the fragment starved the dose
   * turn of both topic and population. */
  let topicQuestion = prevQuestion;
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    if (!t || t.role !== "user" || !isSubstantiveUserTurn(t.content)) continue;
    const subjectWords = contentWords(t.content)
      .filter((w) => !ANGLE.has(w) && !GENERIC.has(w));
    if (subjectWords.length >= 2) { topicQuestion = String(t.content).trim(); break; }
  }
  const population = populationConstraintFor(q, turns);
  const answerSubstance = answerSubstanceOf(prevAnswer);
  const citedSources = collectCitedSources(turns, prevQuestion);
  const citedTitles = citedSources.map((s) => String((s && s.title) || "")).filter(Boolean);

  /* Topic terms: the previous question first. When it names
   * fewer than two, the cited titles and the answer substance
   * supply the subject the question left out. */
  const topicTerms = [];
  const addTopic = (words) => {
    for (const w of words) {
      if (topicTerms.length >= 6) return;
      if (!ANGLE.has(w) && !GENERIC.has(w) && !topicTerms.includes(w)) topicTerms.push(w);
    }
  };
  addTopic(contentWords(topicQuestion));
  if (topicTerms.length < 2) {
    const titleFreq = new Map();
    for (const title of citedTitles) {
      for (const w of new Set(contentWords(title))) {
        titleFreq.set(w, (titleFreq.get(w) || 0) + 1);
      }
    }
    addTopic([...titleFreq.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w));
  }
  if (topicTerms.length < 2) addTopic(contentWords(answerSubstance));

  const historyVocab = new Set(turns.flatMap((t) => tokens(t && t.content)));
  for (const title of citedTitles) for (const w of tokens(title)) historyVocab.add(w);

  const words = q.split(/\s+/).filter(Boolean);
  const content = contentWords(q);
  const angleTerms = content.filter((w) => ANGLE.has(w));
  const newWords = content.filter((w) => !historyVocab.has(w));
  const newNonAngle = newWords.filter((w) => !ANGLE.has(w) && !GENERIC.has(w));
  /* The new substance this turn brings, in the order it was
   * asked, framing modifiers out. This list is what retrieval
   * and synthesis must not lose: wiping, towel, and seconds on
   * the live mirror chain, food and slower on a melatonin
   * chain. It rides the result whether or not the turn turns
   * out dependent, so the handler can audit a resolver
   * proposal against it. */
  const newTerms = [];
  for (const w of newWords) {
    if (FRAMING_NEW.has(w) || newTerms.includes(w)) continue;
    newTerms.push(w);
  }

  /* A capitalized word the thread has never used, arriving as
   * the subject rather than after a locating preposition, is a
   * new topic arriving. */
  const rawWords = q.split(/\s+/);
  const newProperSubjects = [];
  for (let i = 1; i < rawWords.length; i++) {
    const w = rawWords[i].replace(/[^A-Za-z]/g, "");
    if (!/^[A-Z][a-z]{2,}$/.test(w) && !/^[A-Z]{3,}$/.test(w)) continue;
    if (historyVocab.has(w.toLowerCase())) continue;
    const before = (rawWords[i - 1] || "").toLowerCase().replace(/[^a-z]/g, "");
    if (["in", "for", "from", "at", "to", "near"].includes(before)) continue;
    newProperSubjects.push(w);
  }
  /* Every capitalized word the thread has never used, locating
   * preposition or not. The substantive and elliptical branches
   * below read this stricter list: a place name after in is a
   * new subject arriving, not context for the old one. */
  const capitalizedNew = [];
  for (let i = 1; i < rawWords.length; i++) {
    const w = rawWords[i].replace(/[^A-Za-z]/g, "");
    if (!/^[A-Z][a-z]{2,}$/.test(w) && !/^[A-Z]{3,}$/.test(w)) continue;
    if (historyVocab.has(w.toLowerCase())) continue;
    capitalizedNew.push(w);
  }
  /* Strong anaphora: the pronoun is doing work only the thread
   * can fill. An object pronoun after a verb (wiping it,
   * clearing it, mixing it, taking it) points at the thread
   * thing however many new words ride beside it. A subject
   * pronoun carrying a change predicate the thread already
   * named, or a change verb of its own (it fogs back up, it
   * wears off), does the same. Dummy it shapes are out: it
   * rains is weather, not a back reference. */
  /* A pronoun late in a question that names its own subject
   * points inside that sentence, not back at the thread: why do
   * onions make your eyes water when you chop them. Strong
   * anaphora needs a continuation opener, a pronoun arriving
   * before the question names two new things of its own, or a
   * content word the thread already used. */
  const continuationOpener = /^(and|but|so|also)\b/i.test(q);
  const historyOverlap = content.some((w) => historyVocab.has(w) && !ANGLE.has(w));
  const objectMatch = q.match(/\b(?!does\b|did\b|is\b|was\b|has\b|have\b|can\b|could\b|would\b|should\b|will\b|what\b|why\b|how\b|when\b|where\b|if\b|than\b|with\b|for\b|about\b|into\b|on\b|in\b|at\b|to\b|from\b|by\b|and\b|but\b|so\b|then\b|that\b|this\b)[a-z]+\s+(it|them)\b/i);
  const newBeforePronoun = objectMatch
    ? contentWords(q.slice(0, objectMatch.index + objectMatch[0].length))
        .filter((w) => !historyVocab.has(w) && !ANGLE.has(w) && !GENERIC.has(w)).length
    : 99;
  const objectAnaphora = !!objectMatch &&
    (continuationOpener || historyOverlap || newBeforePronoun <= 1);
  const subjectMatch = q.match(/\b(?:does|did|is|was|has|have|can|could|would|will)\s+(it|that|they)\s+([a-z]+)/i);
  const subjectAnaphora = !!subjectMatch && !DUMMY_WEATHER.test(q) &&
    (historyVocab.has(subjectMatch[2].toLowerCase()) ||
      CHANGE_PREDICATE.has(subjectMatch[2].toLowerCase()));
  const substantiveFollowup =
    BACK_REF.test(q) && !DUMMY_IT.test(q) && !DUMMY_WEATHER.test(q) &&
    capitalizedNew.length === 0 && words.length <= 26 &&
    newNonAngle.length >= 2 && topicTerms.length >= 1 &&
    (objectAnaphora || subjectAnaphora);

  let dependent = false;
  let kind = "new";
  let reason = "names its own subject";

  if (isSmallTalk(q)) {
    reason = "small talk";
  } else if (CORRECTION.test(q)) {
    dependent = true;
    kind = "correction";
    reason = "correction on the previous answer";
  } else if (META.test(q) && newProperSubjects.length < 2) {
    /* "what about Tesla" names a new subject and nothing else;
     * "what about in kids" and "what about long term use" ask an
     * angle on the thread subject. */
    const soleNewSubject =
      content.length === 1 && newWords.length === 1 && angleTerms.length === 0;
    /* What about magnesium glycinate for sleep names a new
     * substance and changes topic. It stays new unless the turn
     * itself ties back with strong anaphora or switch and
     * compare wording, which asks about the thread subject and
     * the new one together. Angle words alone, kids, timing,
     * long term use, bring no new substance and stay dependent. */
    const metaNewSubstance =
      newNonAngle.length >= 1 && !objectAnaphora && !subjectAnaphora &&
      !/\b(instead|versus|compared|compare|switch|switching|better|worse|same)\b/i.test(q);
    if (metaNewSubstance) {
      reason = "meta opener naming a new subject";
    } else if (!soleNewSubject) {
      dependent = true;
      kind = "followup";
      reason = "meta opener on the thread";
    } else {
      reason = "meta opener naming a new subject";
    }
  } else if (substantiveFollowup) {
    /* The live mirror chain shape: a follow up that brings its
     * own substance. The cap below refused dependence once a
     * turn carried more than three new non angle words, so
     * wiping, dry, towel, clear, and seconds read as a new
     * subject, while the classifier still routed the turn down
     * the deep follow up branch on its opener and pronoun. The
     * turn then got neither the thread prompt nor a standalone
     * form, and the prior answer topic swallowed the new ask.
     * Strong anaphora settles dependence instead, and the new
     * substance is carried by name from here on. */
    dependent = true;
    kind = "followup";
    reason = "substantive follow up on the thread";
  } else if (
    BACK_REF.test(q) && !DUMMY_IT.test(q) && !DUMMY_WEATHER.test(q) &&
    newProperSubjects.length === 0 &&
    words.length <= 22 &&
    newNonAngle.length <= 3 &&
    (angleTerms.length > 0 || content.some((w) => historyVocab.has(w)) || words.length <= 10)
  ) {
    dependent = true;
    kind = "followup";
    reason = "pronoun or deictic back reference";
  } else if (
    words.length <= 14 && capitalizedNew.length === 0 && !DUMMY_WEATHER.test(q) &&
    (/^(and|but|so|also)\b/i.test(q) || /^(in|for|with|without|during|after|before|at|on)\b/i.test(q)) &&
    newNonAngle.length <= 3
  ) {
    dependent = true;
    kind = "followup";
    reason = "elliptical fragment";
  } else if (
    /* Dosage and pure framing follow ups (2026-12-29, Lane C):
     * how much should i take carries no content word at all, and
     * how many milligrams is too many for a grown adult carries
     * only angle and framing words. Both name no subject, so
     * their subject is the thread subject. A dose question that
     * names a new substance, how much magnesium should i take,
     * keeps that substance and stays new. */
    words.length <= 14 && capitalizedNew.length === 0 &&
    newNonAngle.filter((w) => !FRAMING_NEW.has(w)).length === 0 &&
    (content.length === 0 ||
      DOSE_ASK_RE.test(q))
  ) {
    dependent = true;
    kind = "followup";
    reason = "dosage or framing fragment on the thread";
  } else if (
    /* No pronoun angle fragments: every night for months, still
     * good, safe long term, while pregnant, twice a night ok.
     * The turn opens on an angle or a linker, most of its
     * content is angle, generic, framing, or thread vocabulary,
     * and it names at most two new things, so it asks an angle
     * on the thread subject instead of naming a subject. */
    words.length <= 12 && capitalizedNew.length === 0 &&
    angleTerms.length >= 1 &&
    newNonAngle.filter((w) => !FRAMING_NEW.has(w)).length <= 2 &&
    /^(and|but|so|also|any|while|every|nightly|daily|safe|long|twice|once|for|with|without|in|during|after|before|at|on)\b/i.test(q) &&
    content.filter((w) => ANGLE.has(w) || GENERIC.has(w) || FRAMING_NEW.has(w) || historyVocab.has(w)).length * 2 >= content.length
  ) {
    dependent = true;
    kind = "followup";
    reason = "angle fragment on the thread";
  } else if (
    words.length <= 14 && content.length > 0 && capitalizedNew.length === 0 &&
    content.every((w) => ANGLE.has(w) || GENERIC.has(w) || historyVocab.has(w))
  ) {
    dependent = true;
    kind = "followup";
    reason = "angle only fragment";
  }

  if (!dependent) {
    return {
      ...empty, reason, prevQuestion, prevAnswer, answerSubstance,
      citedSources, citedTitles, topicTerms, angleTerms, newTerms, population,
    };
  }

  const current = new Set(tokens(q));
  const added = topicTerms.filter((w) => !current.has(w)).slice(0, 6);
  /* A substantive follow up searches as keywords, thread topic
   * first, new substance behind it. The raw sentence form put
   * the asking words first and trailed the topic behind them,
   * and retrieval judged that hybrid with dry as its subject
   * concept and seconds as a mandatory anchor, so the shelf
   * filled with dry skin and dry mount collisions while mirror
   * and fog held no concept at all. Topic first keeps the
   * thread concepts in the judged set, and the new substance
   * rides as keywords beside them. Angle and fragment follow
   * ups keep the sentence form they already prove out on. */
  let searchQuery = substantiveFollowup
    ? [...topicTerms, ...newTerms.filter((w) => !GENERIC.has(w) && !topicTerms.includes(w))]
        .slice(0, 12).join(" ")
    : (added.length ? `${q} ${added.join(" ")}` : q);
  /* Population and dose angle ride the search form by name.
   * The dose specimen searched how much should someone take
   * then melatonin fall asleep, constraints melatonin fall and
   * asleep, and no dose word ever reached retrieval or judging,
   * so the shelf was an efficacy shelf wearing a dose answer.
   * A carried population the form never names is a constraint
   * retrieval cannot honor. */
  {
    const formWords = new Set(tokens(searchQuery));
    const extra = [];
    if (population.key !== "none"
        && !population.terms.some((term) => formWords.has(term.split(" ")[0]))) {
      extra.push(population.terms[0]);
    }
    if (DOSE_ASK_RE.test(q)) {
      /* Dose retrieval speaks dose range and safety, not
       * dosage alone (answers wave five Lane D, dosage
       * specimen): dosage alone gathered a multiple
       * sclerosis trial with an explicit 3 mg and a children
       * prescribing audit, the two papers that printed a
       * number, and no general adult dose range paper at
       * all. A general dose ask retrieves as an adult dose
       * ask, because general adult is the population the
       * answer must lead with. A carried or named
       * population keeps its own term above. */
      if (!/\b(dose|dosage|milligrams?|mg|mcg)\b/i.test(searchQuery)) {
        extra.push("dosage");
      }
      if (population.key === "none" && !formWords.has("adults")) {
        extra.push("adults");
      }
      /* Milligram by name (answers wave six Lane C): adults
       * dose range safety retrieved an adult insomnia review
       * whose abstract carried no amount, and the follow up
       * cited it alone with no dose number. The unit word
       * pulls literature that prints studied amounts. A
       * carried population keeps its own term and gains the
       * unit word only. */
      if (!/milligram/i.test(searchQuery)) extra.push("milligram");
      if (!/dose range/i.test(searchQuery)) extra.push("dose range");
      if (!formWords.has("safety")) extra.push("safety");
    }
    if (extra.length) searchQuery = `${searchQuery} ${extra.join(" ")}`.trim();
  }
  const standaloneQuestion =
    `Previous question: ${prevQuestion} ` +
    (topicTerms.length ? `Topic: ${topicTerms.join(" ")}. ` : "") +
    `Follow up on that same topic: ${q}` +
    (population.key !== "none"
      ? ` Population: ${population.label}` +
        (population.source === "thread" ? ", carried from earlier in this thread." : ".")
      : "") +
    (newTerms.length
      ? ` New substance in this follow up: ${newTerms.join(" ")}. ` +
        "Answer that new substance in the thread context, not the previous question again."
      : "");

  return {
    dependent: true, kind, reason, prevQuestion, prevAnswer,
    answerSubstance, citedSources, citedTitles, topicTerms,
    angleTerms, newTerms, searchQuery, standaloneQuestion, population,
  };
}

/* The thread block the serving prompt carries on a follow up:
 * the previous question, what the previous answer actually
 * established, the papers already cited, and the precise angle
 * now being asked. Without it the compact prompt handed the
 * model a truncated history beside a bare fragment, and the
 * answer restarted from zero. */
export function threadPromptBlock(thread, query) {
  if (!thread || !thread.dependent) return "";
  const lines = [
    "FOLLOW UP ON THIS THREAD. The person is continuing the investigation below, not starting a new one. Answer the precise angle they just asked, build on what was already established, and do not restart the topic from zero or repeat background they already read. Where the papers in front of you do not cover this angle, say so plainly instead of filling the gap from memory. Citation numbers belong to this turn's paper list only.",
    `Previous question: ${thread.prevQuestion}`,
  ];
  if (thread.answerSubstance) {
    lines.push(`What the previous answer established: ${thread.answerSubstance}`);
  }
  if (thread.citedTitles && thread.citedTitles.length) {
    lines.push(`Papers already cited in this thread: ${thread.citedTitles.slice(0, 6).join("; ")}`);
  }
  if (thread.newTerms && thread.newTerms.length) {
    lines.push(
      `New substance in this follow up: ${thread.newTerms.join(" ")}. ` +
      "Answer that new substance first, in the thread context above. " +
      "Do not answer the previous question again instead of it."
    );
  }
  if (thread.population && thread.population.key !== "none") {
    lines.push(
      `Population constraint: this follow up is about ${thread.population.label}` +
      (thread.population.source === "thread"
        ? ", carried from earlier in this thread even though this turn does not repeat it. "
        : ". ") +
      "Lead with papers in that population. A paper in a different population does not answer " +
      "dose or safety for this one: where no paper in front of you covers this population, say " +
      "plainly that these papers do not cover it and the point cannot be checked from them, " +
      "instead of borrowing another population result."
    );
  }
  if (DOSE_ASK_RE.test(String(query || ""))) {
    lines.push(
      "Dose safety: report only the doses the papers in front of you studied, " +
      "each with its citation, and lead with the studied dose range in the " +
      "population asked about, or in general adults where no population was " +
      "named, with the safety or adverse effects the papers report. A dose " +
      "studied in one disease or condition, or in a prescribing audit, is not " +
      "the general answer. Every milligram amount you state must come from a " +
      "paper in front of you and carry that paper citation in the same " +
      "sentence. Never invent a dose and never state an amount from memory. " +
      "Say plainly where the papers do not cover this person or this age. Do " +
      "not tell this person, or their child, how much to take, and do not turn " +
      "a studied dose into a personal directive."
    );
  }
  /* No standalone line here (wave seven Lane D, kids
   * specimen): it repeated the previous question, the
   * topic, the population and the follow up beside the
   * same lines above, and the compact prompt carrying it
   * bust the clamp, which slices the user tail where the
   * question and the citation instruction stand. The
   * standalone form still rides the result for judging. */
  lines.push(`The follow up as asked: ${String(query || "").trim()}`);
  return lines.join("\n");
}

/* The last real answer a reader owns, for Diagram Studio.
   The session turns win while they hold one. A fresh page holds
   none, but the Library does, so the studio seeds from the
   newest stored investigation instead of telling a reader who
   just asked to ask a question first (next7 lane D, Dec 22 2026).
   Blank and pending turns never count as an answer. */

function answeredTurn(turns) {
  const list = Array.isArray(turns) ? turns : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const t = list[i];
    if (t && typeof t.answer === "string" && t.answer.trim()) return t;
  }
  return null;
}

export function latestSessionAnswer(turns) {
  const t = answeredTurn(turns);
  if (!t) return null;
  return {
    title: t.q || "Your last answer",
    answerText: t.answer,
    sources: Array.isArray(t.sources) ? t.sources : [],
  };
}

export function latestLibraryAnswer(history) {
  const entries = Array.isArray(history) ? history : [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const t = answeredTurn(entry.turns);
    if (!t) continue;
    const sources = Array.isArray(t.sources) && t.sources.length
      ? t.sources
      : (Array.isArray(entry.allSources) ? entry.allSources : []);
    return {
      title: t.q || entry.title || "Your last answer",
      answerText: t.answer,
      sources,
    };
  }
  return null;
}

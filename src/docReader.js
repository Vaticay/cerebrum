/* Cerebrum Document Mode — reader helpers.
 *
 * Pure, DOM-free functions shared by the Document Mode reader in
 * src/CerebrumApp.jsx and the unit tests in tests/docmode-reader.mjs.
 * Nothing here touches React or the DOM (localStorage access is guarded),
 * so the tests can import this module in node with no browser.
 *
 * What lives here:
 *  - docFingerprint: deterministic id for a document's text, used as the
 *    key for durable per-document state (highlights, notes, Q&A, scroll).
 *  - extractHtmlText: readable-text extraction for uploaded .html files.
 *    Uploaded HTML is rendered as this extracted text, never as raw HTML —
 *    rendering arbitrary markup would be an XSS hole.
 *  - parseDocSseLine / streamDocumentApi: the /api/document SSE client.
 *    The streamer resolves with the "done" payload and throws on backend
 *    error events, non-OK responses, aborts, and — critically — on streams
 *    that end without a "done" event. A partial answer is never returned
 *    as final; the caller clears it and says so.
 *    Event protocol (backend: functions/api/document.js):
 *      quota    — { quota } usage info, sent first.
 *      start    — { mode, chunks, phase } the work plan up front; when
 *                 chunks > 0 the client seeds its progress bar via
 *                 onProgress(0, chunks, "map") immediately instead of
 *                 discovering the total mid-stream.
 *      progress — { phase: "map"|"reduce", done, total }; forwarded as
 *                 onProgress(done, total, phase). "map" ticks per settled
 *                 chunk ("Reading section X of Y"); "reduce" brackets the
 *                 final synthesis.
 *      token    — { text } Q&A answer tokens (summaries arrive whole).
 *      done     — the final payload. The backend never fails an analysis:
 *                 a degraded result arrives as done with partial:true,
 *                 missingSections:[...], and per-chunk `sections` digests
 *                 the client can pass back as `priorSections` to resume
 *                 only the missing chunks.
 *      error    — last resort only; throws with the backend's message/code.
 *  - canAddHighlight: overlap guard for text highlights.
 *  - docTitleOf: a human title for a document (recent-documents list).
 *  - loadDocStore / saveDocStore / clearDocStore: localStorage
 *    persistence for per-document reading state. Loads degrade to an
 *    empty store instead of throwing; saves and clears report
 *    success or failure so the caller can tell the reader when a
 *    document did not persist. Clear is explicit because saving an
 *    empty store merges the stored documents back in.
 *  - evictOldestDocs / docEvictionNote: the shelf's size cap, and the
 *    plain words that name an eviction instead of letting a document
 *    vanish silently.
 */

export const DOCMODE_STORE_KEY = "cb_docmode_docs_v1";
export const DOCMODE_MAX_DOCS = 8;
export const DOCMODE_MAX_TEXT = 200000;
/* A working byte budget for the whole shelf, under the common
   localStorage quota. The count cap alone lets eight full documents
   plus eight full second documents pass while the write fails whole,
   so evictDocsOverByteBudget gives the surface a size based way back
   under quota. The estimate counts two bytes per stored character. */
export const DOCMODE_MAX_STORE_BYTES = 4000000;

/* Deterministic fingerprint for a document's text — FNV-1a, hex.
   The same text always maps to the same key, so highlights and notes
   reattach to exactly the document they were made on. */
export function docFingerprint(text) {
  let h = 2166136261;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/* Identifier first intake: DOI, PMID, arXiv ID, or a plain URL.
   Local pattern matching only. DOI, PMID and arXiv IDs resolve
   against their registries (functions/api/resolve-identifier.js);
   a URL never does, so the resolver cannot become an open fetch
   proxy. A link to a registry page carries its identifier in the
   address, so a pasted doi.org, arxiv.org or PubMed link reads as
   that identifier instead of an unreadable URL (Dec 30 2026,
   lane C). Trailing sentence punctuation drops, but a closing
   parenthesis that balances one inside the DOI stays: older Wiley
   and Lancet DOIs carry parentheses as part of the identifier,
   and stripping the last one resolved a different paper or none. */
function trimIdentifierTail(value) {
  let v = String(value || "");
  for (;;) {
    const before = v;
    v = v.replace(/[.,;:!?]+$/, "");
    if (v.endsWith(")") && (v.match(/\(/g) || []).length < (v.match(/\)/g) || []).length) {
      v = v.slice(0, -1);
    }
    if (v.endsWith("]") && (v.match(/\[/g) || []).length < (v.match(/\]/g) || []).length) {
      v = v.slice(0, -1);
    }
    if (v === before) return v;
  }
}

export function detectDocIdentifier(text) {
  const t = String(text || "").trim();
  if (!t) return null;
  let m = t.match(/\b(10\.\d{4,9}\/[-._;()/:A-Z0-9]+)/i);
  if (m) return { kind: "DOI", value: trimIdentifierTail(m[1]) };
  m = t.match(/arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5}(?:v\d+)?)/i)
    || t.match(/\barxiv:\s*(\d{4}\.\d{4,5}(?:v\d+)?)\b/i);
  if (m) return { kind: "arXiv ID", value: m[1] };
  m = t.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d{1,8})\b/i)
    || t.match(/\bPMID[:\s]*(\d{1,8})\b/i)
    || (/^\d{1,8}$/.test(t) ? [t, t] : null);
  if (m) return { kind: "PMID", value: m[1] };
  m = t.match(/\bhttps?:\/\/[^\s<>"']+/i);
  if (m) return { kind: "URL", value: trimIdentifierTail(m[0]) };
  return null;
}

/* Extract readable text from an uploaded HTML file. Scripts, styles and
   page chrome (nav/header/footer/aside) are dropped whole; block-level
   tags become paragraph breaks so words from adjacent elements never glue
   together; the common entities are decoded. The result is plain text for
   analysis and typeset reading — not rendered HTML. */
export function extractHtmlText(html) {
  if (!html || typeof html !== "string") return "";
  let s = html;
  // A tag pattern that respects quoted attribute values, so a greater
  // than sign inside title="2 > 1" does not end the tag early and
  // leak the rest of the attribute into the reading text.
  const ATTRS = String.raw`(?:[^>"']|"[^"]*"|'[^']*')*`;
  // Comments first, whole, including an unterminated one at the end
  // of a truncated file. A comment holding a greater than sign used
  // to leak everything after it as reading text.
  s = s.replace(/<!--[\s\S]*?(?:-->|$)/g, " ");
  for (const tag of ["script", "style", "noscript", "nav", "header", "footer", "aside"]) {
    /* A self closing chrome tag is empty. Without this pass the
       paired removal below read <nav/> as an opening tag and ate
       every word up to the next closing nav, body included. */
    s = s.replace(new RegExp(`<${tag}\\b${ATTRS}/>`, "gi"), " ");
    s = s.replace(new RegExp(`<${tag}\\b${ATTRS}>[\\s\\S]*?</${tag}\\s*>`, "gi"), " ");
    /* An unclosed chrome element in a truncated file owns the rest
       of the file, the way a browser would read it. Dropping only
       paired elements leaked script code into the reading text,
       where it was analyzed and quoted as document content. */
    s = s.replace(new RegExp(`<${tag}\\b${ATTRS}>[\\s\\S]*$`, "i"), " ");
  }
  s = s.replace(/<\/(p|div|section|article|h[1-6]|li|tr|blockquote|dd|dt)\s*>/gi, "\n\n");
  s = s.replace(new RegExp(`<br\\b${ATTRS}>`, "gi"), "\n");
  s = s.replace(new RegExp(`</?[a-zA-Z][a-zA-Z0-9:-]*${ATTRS}>`, "g"), " ");
  s = s.replace(/<![^>]*>/g, " ");
  s = s.replace(/<\?[\s\S]*?\?>/g, " ");
  // Entities decode in one pass. The old chain decoded &amp; before
  // the numeric passes, so a double encoded "&amp;#60;" became a
  // literal "<" in the extracted text. One replace never rescans
  // its own output, so double encoded text stays encoded once.
  // Hex entities (&#x2019; and kin) are what saved web pages carry.
  const NAMED = { nbsp: " ", lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
  /* The common named entities a saved page actually carries, as
     name and code point pairs. Only six decoded before, so copy
     signs, dashes, quotes, Greek letters, and units printed as
     literal entity text in the reading view. Unknown names stay
     as written rather than being mangled or dropped. */
  const NAMED_POINTS = {};
  for (const pair of (
    "copy:169 reg:174 trade:8482 hellip:8230 mdash:8212 ndash:8211 lsquo:8216 rsquo:8217 " +
    "ldquo:8220 rdquo:8221 laquo:171 raquo:187 deg:176 plusmn:177 times:215 divide:247 " +
    "frac12:189 frac14:188 frac34:190 micro:181 para:182 sect:167 middot:183 bull:8226 " +
    "dagger:8224 Dagger:8225 permil:8240 prime:8242 Prime:8243 oline:8254 frasl:8260 " +
    "euro:8364 pound:163 yen:165 cent:162 curren:164 brvbar:166 uml:168 ordf:170 ordm:186 " +
    "iexcl:161 iquest:191 szlig:223 agrave:224 aacute:225 acirc:226 atilde:227 auml:228 " +
    "aring:229 aelig:230 ccedil:231 egrave:232 eacute:233 ecirc:234 euml:235 igrave:236 " +
    "iacute:237 icirc:238 iuml:239 ntilde:241 ograve:242 oacute:243 ocirc:244 otilde:245 " +
    "ouml:246 oslash:248 ugrave:249 uacute:250 ucirc:251 uuml:252 yacute:253 yuml:255 " +
    "Agrave:192 Aacute:193 Acirc:194 Atilde:195 Auml:196 Aring:197 AElig:198 Ccedil:199 " +
    "Egrave:200 Eacute:201 Ecirc:202 Euml:203 Igrave:204 Iacute:205 Icirc:206 Iuml:207 " +
    "Ntilde:209 Ograve:210 Oacute:211 Ocirc:212 Otilde:213 Ouml:214 Oslash:216 Ugrave:217 " +
    "Uacute:218 Ucirc:219 Uuml:220 Yacute:221 alpha:945 beta:946 gamma:947 delta:948 " +
    "epsilon:949 zeta:950 eta:951 theta:952 iota:953 kappa:954 lambda:955 mu:956 nu:957 " +
    "xi:958 pi:960 rho:961 sigma:963 tau:964 upsilon:965 phi:966 chi:967 psi:968 omega:969 " +
    "Alpha:913 Beta:914 Gamma:915 Delta:916 Epsilon:917 Zeta:918 Eta:919 Theta:920 Iota:921 " +
    "Kappa:922 Lambda:923 Mu:924 Nu:925 Xi:926 Pi:928 Rho:929 Sigma:931 Tau:932 Upsilon:933 " +
    "Phi:934 Chi:935 Psi:936 Omega:937 minus:8722 infin:8734 ne:8800 le:8804 ge:8805 " +
    "approx:8776 equiv:8801 sum:8721 prod:8719 radic:8730 prop:8733 part:8706 int:8747 " +
    "sim:8764 cong:8773 perp:8869 sdot:8901 larr:8592 uarr:8593 rarr:8594 darr:8595 " +
    "harr:8596 spades:9824 clubs:9827 hearts:9829 diams:9830 check:10003 cross:10007 " +
    "star:9733 circ:710 tilde:732 ensp:8194 emsp:8195 thinsp:8201 zwnj:8204 zwj:8205 " +
    "lrm:8206 rlm:8207 shy:173 macr:175 acute:180 cedil:184 sup1:185 sup2:178 sup3:179"
  ).split(" ")) {
    const at = pair.lastIndexOf(":");
    NAMED_POINTS[pair.slice(0, at)] = Number(pair.slice(at + 1));
  }
  s = s.replace(/&([A-Za-z][A-Za-z0-9]+|#\d+|#[xX][0-9a-fA-F]+);/g, (whole, body) => {
    if (body.startsWith("#")) {
      const key = body.toLowerCase();
      const c = key.startsWith("#x") ? parseInt(key.slice(2), 16) : Number(key.slice(1));
      if (!(c > 0 && c < 0x110000) || (c >= 0xd800 && c <= 0xdfff)) return "";
      return String.fromCodePoint(c);
    }
    const lower = body.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(NAMED, lower)) return NAMED[lower];
    if (Object.prototype.hasOwnProperty.call(NAMED_POINTS, body)) {
      return String.fromCodePoint(NAMED_POINTS[body]);
    }
    if (Object.prototype.hasOwnProperty.call(NAMED_POINTS, lower)) {
      return String.fromCodePoint(NAMED_POINTS[lower]);
    }
    return whole;
  });
  s = s.replace(/[ \t\f\v\u00a0]+/g, " ");
  s = s.replace(/ ?\n ?/g, "\n");
  s = s.replace(/\n{3,}/g, "\n\n");
  return s.trim();
}

/* Parse one SSE "data:" line from /api/document into an event object.
   Returns null for anything that isn't a JSON event line — heartbeats,
   blank lines, and malformed payloads are skipped, never fatal. */
export function parseDocSseLine(line) {
  if (!line) return null;
  const t = String(line).trim();
  if (!t.startsWith("data:")) return null;
  const payload = t.slice(5).trim();
  if (!payload || payload === "[DONE]") return null;
  try {
    const ev = JSON.parse(payload);
    return ev && typeof ev === "object" ? ev : null;
  } catch {
    return null;
  }
}

/* Stream /api/document over SSE. `body` is the JSON request body, in the
 * backend's contract: { documentText, query?, history?, stream: true }.
 * The presence of `query` selects Q&A mode; its absence selects analysis.
 * `stream: true` selects the SSE transport parsed here (without it the
 * backend answers plain JSON). There is no `mode` field — one by that
 * name would be silently ignored, so callers must not send it.
 * Resolves with the "done" event payload. Throws when:
 *  - the response is not OK (err.code carries the backend's code, e.g.
 *    "auth_required" or "doc_quota_exhausted", so the UI can route the
 *    person to sign-in or Pro instead of showing a dead error),
 *  - the backend sends an "error" event mid-stream,
 *  - the request is aborted,
 *  - the stream ends without a "done" event (err.code =
 *    "incomplete_stream") — the caller must discard any partial text,
 *    because a half-written answer must never stand as the final one.
 */
export async function streamDocumentApi(body, opts = {}) {
  const { onToken, onQuota, onProgress, signal, timeoutMs = 60000 } = opts;
  // Abort wiring: the caller's signal (user pressed cancel) and an
  // internal timeout (hung connection — the old frontend used 60s) both
  // abort the fetch, with distinct codes so the UI can say "canceled"
  // instead of "took too long" and vice versa.
  const ctrl = new AbortController();
  let timer = null;
  const forwardAbort = () => { try { ctrl.abort(signal.reason); } catch (cbErr) { console.error("[Cerebrum] docReader.js forwardAbort: ctrl.abort(signal.reason); }:", cbErr); } };
  if (signal) {
    if (signal.aborted) forwardAbort();
    else signal.addEventListener("abort", forwardAbort, { once: true });
  }
  // Sliding idle timeout, not a deadline: the timer re arms on every
  // chunk that arrives, so a long answer that is streaming steadily is
  // never killed mid flow, while a genuinely hung connection still
  // dies timeoutMs after its last byte. The old code armed one fixed
  // timer at call start, so a healthy 120 second stream was cut at
  // exactly 120 seconds from the first byte.
  const armTimer = () => {
    if (!(timeoutMs > 0)) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      try { ctrl.abort(new DOMException("The request took too long.", "TimeoutError")); } catch (cbErr) { console.error("[Cerebrum] docReader.js armTimer: ctrl.abort TimeoutError:", cbErr); }
    }, timeoutMs);
  };
  armTimer();
  const settled = () => {
    if (timer) { clearTimeout(timer); timer = null; }
    if (signal) signal.removeEventListener("abort", forwardAbort);
  };
  const abortError = () => {
    const reason = ctrl.signal.reason;
    const e = new Error(
      reason && reason.name === "TimeoutError"
        ? "The request took too long."
        : "The request was canceled."
    );
    e.code = reason && reason.name === "TimeoutError" ? "timeout" : "aborted";
    return e;
  };
  // A connection that never lands, or drops mid stream, is not a
  // cancel. The old fetch catch converted every failure to aborted,
  // so a reader who lost their connection was told they canceled.
  const networkError = () => {
    const e = new Error("Could not reach the document service.");
    e.code = "network_error";
    return e;
  };
  const incompleteError = () => {
    const e = new Error(
      "The response stopped before it finished. Nothing is shown as final."
    );
    e.code = "incomplete_stream";
    return e;
  };
  let res;
  try {
    res = await fetch("/api/document", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    settled();
    if (ctrl.signal.aborted) throw abortError();
    throw networkError();
  }
  if (!res.ok) {
    /* The error body is read while the idle timer and the caller
       abort are still armed, and the read races the abort signal.
       Settling first disarmed both, so an error response that
       stalled its body hung the Reader past its timeout with a
       dead cancel button. */
    let data = {};
    try {
      data = await Promise.race([
        Promise.resolve().then(() => res.json()).catch(() => ({})),
        new Promise((resolve, reject) => {
          if (ctrl.signal.aborted) reject(abortError());
          else ctrl.signal.addEventListener("abort", () => reject(abortError()), { once: true });
        }),
      ]);
    } catch (e) {
      settled();
      if (ctrl.signal.aborted) throw abortError();
      throw e;
    }
    settled();
    const err = new Error(
      (data && data.error) || "The document service did not respond."
    );
    err.code = (data && data.code) || null;
    throw err;
  }
  if (!res.body || typeof res.body.getReader !== "function") {
    settled();
    throw incompleteError();
  }
  armTimer();
  let reader;
  try {
    reader = res.body.getReader();
  } catch (e) {
    settled();
    if (ctrl.signal.aborted) throw abortError();
    throw incompleteError();
  }
  const decoder = new TextDecoder();
  let buffer = "";
  let donePayload = null;
  const handleLine = (line) => {
    const ev = parseDocSseLine(line);
    if (!ev) return;
    if (ev.type === "token") {
      if (ev.text && onToken) onToken(ev.text);
    } else if (ev.type === "quota") {
      // The quota event carries usage info sent first by the backend;
      // forward it so callers can update their quota display.
      if (onQuota) onQuota(ev.quota ?? ev);
    } else if (ev.type === "start") {
      // The backend announces the work plan before any chunk lands:
      // seed the progress bar with the real total immediately, so the
      // "Reading section X of Y" UI never starts from an unknown.
      // phase is forwarded as a third onProgress arg (additive, the
      // existing (done, total) callers are unaffected).
      if (onProgress && Number.isFinite(ev.chunks) && ev.chunks > 0) onProgress(0, ev.chunks, ev.phase || "map");
    } else if (ev.type === "progress") {
      // Long document map and reduce: the backend digests the document
      // section by section before writing the summary. Forward the
      // counts so the UI can show real progress instead of a spinner.
      if (onProgress && Number.isFinite(ev.done) && Number.isFinite(ev.total)) onProgress(ev.done, ev.total, ev.phase);
    } else if (ev.type === "done") {
      donePayload = ev;
    } else if (ev.type === "error") {
      const e = new Error(
        ev.error || "The document service reported an error."
      );
      e.code = ev.code || null;
      throw e;
    }
  };
  try {
    for (;;) {
      let chunk;
      try {
        chunk = await reader.read();
      } catch (e) {
        // An abort mid stream (user cancel or the idle timeout)
        // surfaces here as the read rejects. Anything else is the
        // connection dropping, and it is named as one.
        if (ctrl.signal.aborted) throw abortError();
        throw networkError();
      }
      if (chunk.done) break;
      armTimer();
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) handleLine(line);
    }
    // Flush the decoder and parse whatever is left. A final event
    // line with no trailing newline used to sit in the buffer and
    // be discarded, turning a complete answer into an incomplete
    // stream error.
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split("\n")) handleLine(line);
    }
  } finally {
    try { reader.releaseLock(); } catch (cbErr) { console.error("[Cerebrum] docReader.js stream finally: reader.releaseLock(); }:", cbErr); }
    settled();
  }
  if (!donePayload) throw incompleteError();
  /* An empty done answer is an error, not a success. It used to
     resolve, the question entry kept an empty answer with no error
     words, and the surface rendered Working on the answer for it
     forever, including after reload. A summary done carries its
     content in the section fields instead of an answer, so only a
     question run, or a payload that claims an answer and sends
     none, fails here. */
  const answerText = typeof donePayload.answer === "string" ? donePayload.answer.trim() : "";
  const summaryText = ["executiveSummary", "methodology", "keyFindings", "limitations", "raw"]
    .some((field) => typeof donePayload[field] === "string" && donePayload[field].trim());
  const askedQuestion = !!(body && typeof body.query === "string" && body.query.trim());
  if (!answerText && (askedQuestion || ("answer" in donePayload && !summaryText))) {
    const e = new Error("The document service sent back an empty answer.");
    e.code = "empty_answer";
    throw e;
  }
  return donePayload;
}

/* ── Reading preferences, applied to the Read body CONTAINER ─────
   Correct fix (2026-11-02). Text size, dyslexic font, and line
   spacing are computed once here and applied to the container that
   owns the rendered document body, so every block inside inherits
   the reader's choices regardless of the element it renders as. */
export const READ_BODY_FONT_PX = { small: 14, medium: 16, large: 18, xlarge: 21 };
export const READ_BODY_LINE_HEIGHT = { normal: 1.55, relaxed: 2.0, loose: 2.4 };
export const READ_BODY_DYSLEXIC_FAMILY = "'OpenDyslexic', 'Comic Sans MS', sans-serif";

export function readBodyContainerProps(settings = {}) {
  const fontSizePx = Object.prototype.hasOwnProperty.call(READ_BODY_FONT_PX, settings.fontSize)
    ? READ_BODY_FONT_PX[settings.fontSize]
    : READ_BODY_FONT_PX.medium;
  const style = { fontSize: fontSizePx };
  if (Object.prototype.hasOwnProperty.call(READ_BODY_LINE_HEIGHT, settings.lineSpacing)) {
    style.lineHeight = READ_BODY_LINE_HEIGHT[settings.lineSpacing];
  }
  let className = "cb-doc-reader cb-doc-readview cb-read-body";
  if (settings.dyslexicFont) {
    style.fontFamily = READ_BODY_DYSLEXIC_FAMILY;
    style.letterSpacing = "0.05em";
    style.wordSpacing = "0.15em";
    className += " cb-read-dyslexic";
  }
  return { style, className, fontSizePx };
}

/* ── PDF text extraction on item positions ──────────────────────
   Correct fix (2026-11-02). Journal PDFs commonly use two text
   columns. A page is therefore read column by column: a real
   vertical gutter in the items' x projection separates the columns,
   full width lines are treated as bands between column regions,
   and positioned lines are rebuilt inside each region. Items with
   no usable transform are retained in source order after the
   positioned text instead of being silently dropped. */

function pdfItemWidth(item, size) {
  const width = Number(item && item.width);
  if (Number.isFinite(width) && width > 0) return width;
  const text = item && typeof item.str === "string" ? item.str : "";
  return Math.max(size, text.length * size * 0.48);
}

function normalizePdfItems(items) {
  const positioned = [];
  const unpositioned = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || typeof item.str !== "string" || !item.str.trim()) continue;
    const transform = Array.isArray(item.transform) ? item.transform : null;
    const x = transform ? Number(transform[4]) : NaN;
    const y = transform ? Number(transform[5]) : NaN;
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      unpositioned.push(item.str);
      continue;
    }
    const size = Math.abs(Number(transform[3])) || Number(item.height) || 10;
    positioned.push({
      str: item.str,
      x,
      y,
      size: Number.isFinite(size) && size > 0 ? size : 10,
      endX: x + pdfItemWidth(item, Number.isFinite(size) && size > 0 ? size : 10),
    });
  }
  return { positioned, unpositioned };
}

function groupPdfLines(items) {
  const sorted = (items || []).slice().sort((a, b) => (b.y - a.y) || (a.x - b.x));
  const lines = [];
  for (const item of sorted) {
    let line = lines[lines.length - 1];
    if (line) {
      const smaller = Math.min(item.size, line.size);
      const larger = Math.max(item.size, line.size);
      const tolerance = Math.max(3, larger * (smaller <= larger * 0.78 ? 0.62 : 0.5));
      if (Math.abs(item.y - line.y) > tolerance) line = null;
    }
    if (!line) {
      line = { y: item.y, size: item.size, items: [] };
      lines.push(line);
    }
    line.items.push(item);
    line.size = Math.max(line.size, item.size);
    line.y = Math.max(line.y, item.y);
  }
  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    let text = "";
    let previous = null;
    for (const item of line.items) {
      if (text && previous) {
        const gap = item.x - previous.endX;
        if (!/\s$/.test(text) && !/^\s/.test(item.str) && gap > Math.max(0.8, item.size * 0.16)) text += " ";
      }
      text += item.str;
      previous = item;
    }
    line.text = text.replace(/\s+/g, " ").trim();
    line.x = Math.min(...line.items.map((item) => item.x));
    line.endX = Math.max(...line.items.map((item) => item.endX));
  }
  return lines.filter((line) => line.text);
}

/* Compound halves that keep their hyphen across a line break. A
   typeset break inside a syllable ("atten-" / "tion") mends into
   one word, but a break at a compound joint ("well-" / "known")
   mended the same way prints a nonword and defeats Find for the
   real term. Both halves being known compound parts is the signal
   to keep the hyphen the author wrote. */
const PDF_COMPOUND_FIRST = new Set((
  "well follow cross long short high low full part self first second third " +
  "single double multi state peer open closed free hard soft large small " +
  "early late mid pre post non anti pro over under up down out in on off " +
  "two three four five six seven eight nine ten one"
).split(" "));
const PDF_COMPOUND_SECOND = new Set((
  "known up term time level quality based related specific dependent " +
  "independent resistant sensitive blind label source access reviewed " +
  "reported administered matched controlled sectional centered centred " +
  "standing going coming made built grown led driven run cut off on in " +
  "out over under back forth forward art class rate grade scale risk " +
  "income cost speed dose effect size wide spread"
).split(" "));

function pdfLinesToText(lines) {
  /* Dehyphenation (2026-11-06 fix): typeset text breaks words across
     lines with a trailing hyphen ("atten-" / "tion"), and the split
     token then defeats Find and reads as two fragments. Join such a
     pair back into one line, dropping the hyphen, when the next line
     starts with a lowercase letter. A hyphen anywhere else, and a
     break before a capital, is the author's own and stays as printed.
     A break at a compound joint keeps its hyphen, per the sets
     above, so well known stays readable and findable. */
  const joined = [];
  for (const line of lines || []) {
    if (!line.text) continue;
    const prev = joined[joined.length - 1];
    if (prev && /[-\u00AD]$/.test(prev.text) && /^\p{Ll}/u.test(line.text)) {
      const soft = prev.text.endsWith("\u00AD");
      const leftWord = (prev.text.slice(0, -1).match(/[\p{L}]+$/u) || [""])[0].toLowerCase();
      const rightWord = (line.text.match(/^[\p{L}]+/u) || [""])[0].toLowerCase();
      const compound = !soft
        && PDF_COMPOUND_FIRST.has(leftWord)
        && PDF_COMPOUND_SECOND.has(rightWord);
      prev.text = compound
        ? prev.text + line.text
        : prev.text.slice(0, -1) + line.text;
      continue;
    }
    joined.push({ ...line });
  }
  let out = "";
  let previous = null;
  for (const line of joined) {
    if (previous) {
      const gap = previous.y - line.y;
      out += gap > Math.max(previous.size, line.size) * 1.7 ? "\n\n" : "\n";
    }
    out += line.text;
    previous = line;
  }
  return out;
}

function detectPdfColumnSplit(detectionItems, pageLeft, pageWidth) {
  const intervals = detectionItems.map((item) => [item.x, item.endX]).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    if (last && interval[0] <= last[1] + 0.5) last[1] = Math.max(last[1], interval[1]);
    else merged.push(interval.slice());
  }
  let best = null;
  for (let i = 0; i + 1 < merged.length; i++) {
    const gapStart = merged[i][1];
    const gapEnd = merged[i + 1][0];
    const gap = gapEnd - gapStart;
    const split = (gapStart + gapEnd) / 2;
    if (gap < Math.max(7, pageWidth * 0.025)) continue;
    if (split < pageLeft + pageWidth * 0.22 || split > pageLeft + pageWidth * 0.78) continue;
    const leftCount = detectionItems.filter((item) => item.endX <= gapStart + 0.5).length;
    const rightCount = detectionItems.filter((item) => item.x >= gapEnd - 0.5).length;
    if (leftCount < 2 || rightCount < 2) continue;
    if (!best || gap > best.gap) best = { split, gap, gapStart, gapEnd };
  }
  return best;
}

function findPdfColumnSplit(items) {
  if (!items || items.length < 4) return null;
  const pageLeft = Math.min(...items.map((item) => item.x));
  const pageRight = Math.max(...items.map((item) => item.endX));
  const pageWidth = pageRight - pageLeft;
  if (!Number.isFinite(pageWidth) || pageWidth < 80) return null;
  const narrow = items.filter((item) => item.endX - item.x <= pageWidth * 0.58);
  const detectionItems = narrow.length >= 4 ? narrow : items;
  const split = detectPdfColumnSplit(detectionItems, pageLeft, pageWidth);
  if (split) return split;
  /* Spanning lines (2026-11-06 fix): a short centered line, an
     affiliation or a full width footnote, crosses the middle of the
     page and, in the interval merge above, joins the two columns
     into one interval, erasing the gutter entirely. With no split
     found the page falls back to single column grouping and the
     columns interleave line by line. A line that crosses the page
     middle carries no evidence about where the gutter is, and
     pdfItemsToText already treats such lines as bands once a split
     exists, so when the first pass finds nothing, retry without
     them. The retry only runs when the spanning lines are a small
     minority of the page: on a genuinely single column page most
     lines cross the middle, and there is no gutter to recover. */
  const center = pageLeft + pageWidth / 2;
  const crossesMiddle = (item) => item.x < center && item.endX > center;
  const spanningCount = items.filter(crossesMiddle).length;
  if (!spanningCount || spanningCount > items.length / 4) return null;
  const unspannedNarrow = items
    .filter((item) => !crossesMiddle(item))
    .filter((item) => item.endX - item.x <= pageWidth * 0.58);
  if (unspannedNarrow.length < 4) return null;
  return detectPdfColumnSplit(unspannedNarrow, pageLeft, pageWidth);
}

function pdfColumnRegionText(items) {
  return pdfLinesToText(groupPdfLines(items));
}

/* One page of pdf.js text items to structured plain text. */
export function pdfItemsToText(items) {
  const { positioned, unpositioned } = normalizePdfItems(items);
  if (!positioned.length) return unpositioned.join(" ").replace(/\s+/g, " ").trim();
  const splitInfo = findPdfColumnSplit(positioned);
  let mainText = "";
  if (!splitInfo) {
    mainText = pdfColumnRegionText(positioned);
  } else {
    const split = splitInfo.split;
    const spanning = positioned.filter((item) => item.x < split - 0.75 && item.endX > split + 0.75);
    /* Every other item belongs to exactly one column, decided by
       its center. The old edge tests let a narrow item centered on
       the gutter pass both sides, so it printed in each column. */
    const centerOf = (item) => (item.x + item.endX) / 2;
    const spanningSet = new Set(spanning);
    const left = positioned.filter((item) => !spanningSet.has(item) && centerOf(item) <= split);
    const right = positioned.filter((item) => !spanningSet.has(item) && centerOf(item) > split);
    const spanningLines = groupPdfLines(spanning).sort((a, b) => b.y - a.y);
    // Full width lines divide the columns into bands. Each column
    // item is assigned to exactly one band, so a title or footnote
    // cannot cause the column text around it to be emitted twice.
    const orderedSpans = spanningLines.slice().sort((a, b) => b.y - a.y);
    const parts = [];
    const assigned = new Set();
    for (let i = 0; i <= orderedSpans.length; i++) {
      const above = i === 0 ? Infinity : orderedSpans[i - 1].y;
      const below = i < orderedSpans.length ? orderedSpans[i].y : -Infinity;
      const inBand = (item) => item.y <= above + (i === 0 ? 0 : Math.max(2, orderedSpans[i - 1].size * 0.35)) && item.y > below + (i < orderedSpans.length ? Math.max(2, orderedSpans[i].size * 0.35) : -Infinity);
      const leftBand = left.filter((item) => inBand(item) && !assigned.has(item));
      const rightBand = right.filter((item) => inBand(item) && !assigned.has(item));
      leftBand.concat(rightBand).forEach((item) => assigned.add(item));
      const leftText = pdfColumnRegionText(leftBand);
      const rightText = pdfColumnRegionText(rightBand);
      if (leftText) parts.push(leftText);
      if (rightText) parts.push(rightText);
      if (i < orderedSpans.length) parts.push(orderedSpans[i].text);
    }
    mainText = parts.filter(Boolean).join("\n\n");
  }
  const fallback = unpositioned.join(" ").replace(/\s+/g, " ").trim();
  return [mainText, fallback].filter(Boolean).join("\n\n");
}

/* Every page of a PDF, in order, with page breaks preserved as
   paragraph structure between pages. */
export function pdfPagesToText(pagesItems) {
  return (Array.isArray(pagesItems) ? pagesItems : [])
    .map((items) => pdfItemsToText(items))
    .filter((t) => t)
    .join("\n\n");
}

/* Highlight overlap guard: a new highlight must not overlap an existing
   one (adjacent, touching at exactly one edge, is fine). Overlapping
   ranges would make the marked-text renderer ambiguous. */
export function canAddHighlight(highlights, start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return false;
  if (!Array.isArray(highlights)) return true;
  return !highlights.some(
    (h) => h && Number.isFinite(h.start) && Number.isFinite(h.end) && start < h.end && end > h.start
  );
}

/* Rebase a saved Q&A history onto the trimmed text basis.
   The durable store keeps the document text TRIMMED, while a live
   session's evidence offsets index the text exactly as pasted,
   leading whitespace included. Highlights are rebased by the trim
   delta at save time; the Q&A history's evidence entries need the
   same treatment, or a reopened document's trail prints offsets
   into a basis the reader no longer shows (every offset too large
   by the paste's leading whitespace). Only verified entries carry
   real offsets (unverified ones are -1, and stay -1); each offset
   shifts by leadTrim and clamps into the stored text, the same
   arithmetic the highlight rebase uses. Entries and evidence are
   copied, never mutated. */
export function rebaseQaHistoryOffsets(qaHistory, leadTrim, textLength) {
  const lead = Number.isFinite(leadTrim) && leadTrim > 0 ? leadTrim : 0;
  const len = Number.isFinite(textLength) && textLength >= 0 ? textLength : 0;
  if (!lead) return qaHistory;
  return (qaHistory || []).map((h) => {
    if (!h || !Array.isArray(h.evidence) || h.evidence.length === 0) return h;
    return {
      ...h,
      evidence: h.evidence.map((e) => {
        if (!e || !e.verified || !Number.isFinite(e.start) || !Number.isFinite(e.end) || e.start < 0 || e.end < 0) return e;
        // Both ends clamp into the stored text and the end never
        // lands before the start. The old arithmetic clamped only
        // the end, so an entry measured past the text came out as
        // start 90, end 50.
        const start = Math.min(Math.max(0, e.start - lead), len);
        const end = Math.min(Math.max(start, e.end - lead), len);
        return { ...e, start, end };
      }),
    };
  });
}

/* A human title for a document: the first substantial line, capped. */
/* Journal front matter lines (2026-10-17): a submission history
   line ("Received: 7 October 2025. Revised: 24 February 2026.
   Accepted: 12 March 2026"), a copyright or DOI line, or a keyword
   line is metadata about the paper, never its title. PDF extraction
   often places these ahead of the title, and the first long line
   won by default — the owner's 2026-10-16 photo shows the analysis
   masthead headlined by the submission dates. The screen mirrors
   the backend extractive fallback's (functions/api/document.js,
   isFrontMatterSentence), in the line shapes a title hunt meets. */
function isFrontMatterLine(l) {
  if (/^(copyright|©|all rights reserved|doi\s*:|https?:\/\/doi\.org\/|issn\b|keywords?\b)/i.test(l)) return true;
  /* A bare Abstract heading and a bare DOI are front matter, not
     titles. Documents starting with either used to shelve under
     the word Abstract or under the identifier itself. */
  if (/^abstract\.?$/i.test(l)) return true;
  if (/^(?:doi\.org\/)?10\.\d{4,9}\/\S+$/i.test(l)) return true;
  if (/^(received|revised|accepted|available online|published online|first published)\s*:/i.test(l)) return true;
  const labels = l.match(/\b(received|revised|accepted)\b/gi);
  if (labels && labels.length >= 2 && /\d{4}/.test(l)) return true;
  if (/\bwas published by\b/i.test(l) && /\bon behalf of\b/i.test(l)) return true;
  if (/^the (study|paper|article|work) was published\b/i.test(l)) return true;
  return false;
}

export function docTitleOf(text) {
  const lines = String(text || "")
    .split("\n")
    .map((l) => l.trim());
  /* Short titles (2026-11-06 fix): a real title can be shorter than
     the length floor in the scan below ("On Sleep", "Dream Work"),
     and the flat floor shelved such documents under their first body
     sentence, because the scan simply skipped the short line and
     landed on the body. So the first content line gets its chance
     first: it wins at any length when it stands the way a title
     stands, set off by a blank line, no sentence ending punctuation,
     and body text after it. The front matter screen runs first, so
     a short metadata line never takes the slot. */
  let idx = -1;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l || isFrontMatterLine(l)) continue;
    if (l.length >= 3 && l.length <= 12 && !/[.!?]$/.test(l) && lines[i + 1] === "" && lines.slice(i + 2).some((x) => x)) idx = i;
    break;
  }
  if (idx < 0) idx = lines.findIndex((l) => l.length > 12 && !isFrontMatterLine(l));
  if (idx < 0) return "Untitled document";
  let title = lines[idx];
  /* Wrapped titles (2026-10-19, M35): PDF text wraps a real title
     across lines, and taking the first surviving line only left
     titles cut mid phrase, the bundled sample's own two line title
     among them, ending at its colon. When the title line ends in a
     colon or a comma, or the next line plainly continues it by
     starting lowercase, join the lines before display. The front
     matter screen above still decides which line may headline at
     all, and a metadata line is never joined in. A joined title is
     capped wider than a single line, since capping it at the
     single line width would cut the very title the join recovered,
     but it is capped: a title line ending in a colon followed by
     a whole paragraph used to shelve under a 644 character title. */
  let joined = false;
  for (let i = idx + 1; i < lines.length && i <= idx + 2; i++) {
    const next = lines[i];
    if (!next || isFrontMatterLine(next)) break;
    const continues = /[:,]$/.test(title) || (/^[a-z]/.test(next) && !/[.!?]$/.test(title));
    if (!continues) break;
    title = `${title} ${next}`;
    joined = true;
  }
  if (joined) return title.length > 120 ? title.slice(0, 117) + "…" : title;
  return title.length > 80 ? title.slice(0, 77) + "…" : title;
}

/* Heading detection for plain document text, used to give the Read
   view an outline and typeset sections. Conservative on purpose: a
   line only counts when it is short, set off by a blank line or the
   start of the document, and shaped like a heading (a markdown
   marker, a numbered section, all caps, or mostly title case). A
   missed heading costs little; a sentence promoted to a heading
   costs trust. Returns [{ title, start, end }] with character
   offsets into the original text. */
export function detectDocHeadings(text) {
  const lines = String(text || "").split("\n");
  const out = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    const start = offset;
    offset += raw.length + 1;
    if (!line || line.length < 3 || line.length > 78) continue;
    const prevBlank = i === 0 || lines[i - 1].trim() === "";
    if (!prevBlank) continue;
    if (/[.!?]$/.test(line) && !/^#{1,4}\s/.test(line)) continue;
    let title = null;
    const md = line.match(/^#{1,4}\s+(.+)$/);
    if (md) title = md[1].trim();
    /* Numbered sections print as 1 Methods, 1. Methods, and 1.1.
       Methods alike. The dot shapes used to miss the outline. */
    else if (/^\d+(?:\.\d+){0,3}\.?\s+[A-Z]/.test(line) && line.split(/\s+/).length <= 10) title = line;
    else if (/^[A-Z0-9][A-Z0-9 ,&'’\-:()]{2,}$/.test(line) && /[A-Z]{3,}/.test(line)) title = line;
    else {
      const words = line.split(/\s+/).filter(Boolean);
      if (words.length === 1 && /^[A-Z][A-Za-z]{2,29}$/.test(words[0])) {
        // A lone capitalized word on its own blank separated line is
        // a section head in paper text: Abstract, Introduction,
        // References. Sentences do not sit alone like that.
        title = line;
      } else if (words.length >= 2 && words.length <= 9) {
        const capped = words.filter((w) => /^[A-Z0-9]/.test(w)).length;
        if (capped / words.length >= 0.7) title = line;
      }
    }
    if (title) out.push({ title, start, end: start + raw.length });
  }
  return out;
}

/* Split a document into segments at its headings. The segments
   partition the text exactly (heading lines are their own segments,
   every other character lands in a body segment), so character
   offsets measured across the rendered segments still match offsets
   in the original text, which is what highlights are stored against. */
export function buildDocSegments(text, headings) {
  const t = String(text || "");
  if (!headings || !headings.length) return [{ start: 0, text: t, heading: null }];
  const segs = [];
  let pos = 0;
  for (const h of headings) {
    if (h.start > pos) segs.push({ start: pos, text: t.slice(pos, h.start), heading: null });
    segs.push({ start: h.start, text: t.slice(h.start, h.end), heading: h.title });
    pos = h.end;
  }
  if (pos < t.length) segs.push({ start: pos, text: t.slice(pos), heading: null });
  return segs;
}

/* Durable per-document reading state. Shape:
 *   { docs: { [fingerprint]: { title, text, summary, qaHistory, rightTab,
 *     highlights, docB, compareResult, scrollY, updatedAt } },
 *     lastOpened: fingerprint|null,
 *     deleted: { [fingerprint]: deletedAt } }
 * `deleted` holds tombstones for documents that were removed (shelf
 * delete or shelf cap eviction); stores written before tombstones
 * existed simply have no `deleted` field, and every reader treats a
 * missing one as empty. Streaming (unfinished) payloads are never
 * persisted — callers strip them before saving, so a reload can never
 * resurrect a partial answer as if it were final. */
const DOC_RIGHT_TABS = new Set(["summary", "methodology", "findings", "qa", "compare"]);
const DOC_UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
/* How far ahead of now a document stamp may sit before it reads as
   clock skew or a hostile store rather than a fresh write. */
const DOC_STAMP_SKEW_MS = 60000;

function isPlainDocObject(value) {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function docStringOr(value, fallback) {
  return typeof value === "string" ? value : fallback;
}

function sanitizeDocSummary(summary) {
  if (!isPlainDocObject(summary)) return null;
  const out = { ...summary };
  for (const field of ["raw", "executiveSummary", "methodology", "keyFindings", "limitations", "model", "mode"]) {
    if (field in out && typeof out[field] !== "string") delete out[field];
  }
  if ("missingSections" in out) {
    out.missingSections = Array.isArray(out.missingSections)
      ? out.missingSections.filter((x) => typeof x === "string")
      : [];
  }
  if ("sections" in out) {
    out.sections = Array.isArray(out.sections) ? out.sections.filter(isPlainDocObject) : [];
  }
  if ("media" in out && !isPlainDocObject(out.media)) out.media = null;
  for (const field of ["streaming", "partial", "truncated", "budgetExhausted", "answerTruncated"]) {
    if (field in out) out[field] = out[field] === true;
  }
  return out;
}

function sanitizeDocQaHistory(qaHistory) {
  if (!Array.isArray(qaHistory)) return [];
  const out = [];
  for (const entry of qaHistory) {
    if (!isPlainDocObject(entry)) continue;
    const clean = { ...entry };
    clean.query = docStringOr(entry.query, "");
    clean.answer = docStringOr(entry.answer, "");
    clean.errorMsg = docStringOr(entry.errorMsg, "");
    clean.model = typeof entry.model === "string" ? entry.model : null;
    clean.streaming = entry.streaming === true;
    clean.evidence = Array.isArray(entry.evidence)
      ? entry.evidence.filter(isPlainDocObject).map((e) => ({
          ...e,
          quote: docStringOr(e.quote, ""),
          verified: e.verified === true,
          start: Number.isFinite(e.start) ? e.start : -1,
          end: Number.isFinite(e.end) ? e.end : -1,
        }))
      : [];
    if ("stageHealth" in clean) {
      clean.stageHealth = Array.isArray(entry.stageHealth)
        ? entry.stageHealth.filter(isPlainDocObject)
        : [];
    }
    if ("promptTruncation" in clean && !isPlainDocObject(entry.promptTruncation)) {
      clean.promptTruncation = null;
    }
    /* A finished question with no answer and no error words renders
       as Working on the answer forever. Name the empty result. */
    if (!clean.streaming && !clean.answer.trim() && !clean.errorMsg) {
      clean.errorMsg = "That answer came back empty. Ask again.";
    }
    out.push(clean);
  }
  return out;
}

function sanitizeDocHighlights(highlights, text) {
  if (!Array.isArray(highlights)) return [];
  const out = [];
  highlights.forEach((entry, index) => {
    if (!isPlainDocObject(entry)) return;
    if (!Number.isFinite(entry.start) || !Number.isFinite(entry.end)) return;
    const start = Math.max(0, Math.min(entry.start, text.length));
    const end = Math.max(0, Math.min(entry.end, text.length));
    if (end <= start) return;
    out.push({
      ...entry,
      id: typeof entry.id === "string" && entry.id ? entry.id : `mark-${index}`,
      start,
      end,
      quote: typeof entry.quote === "string" && entry.quote
        ? entry.quote
        : text.slice(start, end).slice(0, 160),
      note: docStringOr(entry.note, ""),
      createdAt: Number.isFinite(entry.createdAt) && entry.createdAt > 0 ? entry.createdAt : 0,
    });
  });
  return out;
}

function sanitizeDocCompareResult(result) {
  if (!isPlainDocObject(result)) return null;
  const out = { ...result };
  out.text = docStringOr(result.text, "");
  out.model = typeof result.model === "string" ? result.model : null;
  out.streaming = result.streaming === true;
  if ("stageHealth" in out) {
    out.stageHealth = Array.isArray(result.stageHealth)
      ? result.stageHealth.filter(isPlainDocObject)
      : [];
  }
  if ("promptTruncation" in out && !isPlainDocObject(result.promptTruncation)) {
    out.promptTruncation = null;
  }
  return out;
}

/* One shelf entry, made safe for every surface that reads it. Only
   an entry with string text survives; bad fields are coerced or
   dropped, question and mark arrays keep only well formed entries,
   and rightTab must name a known tab. Unknown fields ride along,
   so a newer writer adding a field does not lose it here. A null
   entry, a numeric text, or a mark without a quote used to crash
   the shelf listing, the word count, or the marks list, and one
   bad entry took the whole app down on opening Documents. */
function sanitizeDocEntry(entry, now) {
  if (!isPlainDocObject(entry)) return null;
  if (typeof entry.text !== "string" || !entry.text.trim()) return null;
  const text = entry.text;
  const stamp = Number.isFinite(entry.updatedAt) && entry.updatedAt > 0 ? entry.updatedAt : 0;
  return {
    ...entry,
    title: typeof entry.title === "string" && entry.title.trim() ? entry.title : docTitleOf(text),
    text,
    summary: sanitizeDocSummary(entry.summary),
    qaHistory: sanitizeDocQaHistory(entry.qaHistory),
    rightTab: DOC_RIGHT_TABS.has(entry.rightTab) ? entry.rightTab : "summary",
    highlights: sanitizeDocHighlights(entry.highlights, text),
    docB: docStringOr(entry.docB, ""),
    compareResult: sanitizeDocCompareResult(entry.compareResult),
    scrollY: Number.isFinite(entry.scrollY) && entry.scrollY > 0 ? entry.scrollY : 0,
    storedShortened: entry.storedShortened === true,
    updatedAt: Math.min(stamp, now + DOC_STAMP_SKEW_MS),
  };
}

function sanitizeDocStore(store, now = Date.now()) {
  const docs = {};
  if (isPlainDocObject(store) && isPlainDocObject(store.docs)) {
    for (const [fp, entry] of Object.entries(store.docs)) {
      if (!fp || DOC_UNSAFE_KEYS.has(fp)) continue;
      const clean = sanitizeDocEntry(entry, now);
      if (clean) docs[fp] = clean;
    }
  }
  const lastOpened = isPlainDocObject(store)
    && typeof store.lastOpened === "string"
    && docs[store.lastOpened]
    ? store.lastOpened
    : null;
  return { docs, lastOpened };
}

export function loadDocStore() {
  try {
    const raw = localStorage.getItem(DOCMODE_STORE_KEY);
    if (!raw) return { docs: {}, lastOpened: null };
    const parsed = JSON.parse(raw);
    if (!isPlainDocObject(parsed) || !isPlainDocObject(parsed.docs)) {
      return { docs: {}, lastOpened: null };
    }
    const now = Date.now();
    const store = sanitizeDocStore(parsed, now);
    const deleted = {};
    for (const [fp, at] of Object.entries(docTombstones(parsed))) {
      /* A tombstone stamped years ahead, from clock skew or a
         hostile store, must not refuse a genuine re add until that
         date. Stored tombstones cap at now on the way in. */
      deleted[fp] = Math.min(at, now);
    }
    if (Object.keys(deleted).length) store.deleted = deleted;
    return store;
  } catch {
    return { docs: {}, lastOpened: null };
  }
}

/* The deleted map of a store, tolerating stores written before
   tombstones existed and malformed values alike. */
function docTombstones(store) {
  const d = isPlainDocObject(store) ? store.deleted : null;
  if (!isPlainDocObject(d)) return {};
  const out = {};
  for (const [fp, at] of Object.entries(d)) {
    const n = Number(at);
    if (fp && !DOC_UNSAFE_KEYS.has(fp) && Number.isFinite(n) && n > 0) out[fp] = n;
  }
  return out;
}

/* Tombstones cannot grow for the life of the browser. One that is
   both older than the oldest surviving document and more than
   thirty days old has done its work against stale tabs, and the
   map keeps at most the newest 128. Pruning runs after a merge
   decision, never before one, so a deletion is never forgotten
   in the same save that needed it. */
function pruneDocTombstones(deleted, docs, now) {
  const stamps = Object.values(docs || {})
    .map((entry) => (entry && Number.isFinite(entry.updatedAt) ? entry.updatedAt : 0))
    .filter((stamp) => stamp > 0);
  const oldest = stamps.length ? Math.min(...stamps) : 0;
  const ageFloor = now - 30 * 24 * 3600 * 1000;
  let entries = Object.entries(deleted || {}).filter(([, at]) => {
    if (oldest && at < oldest && at < ageFloor) return false;
    if (!oldest && at < now - 180 * 24 * 3600 * 1000) return false;
    return true;
  });
  if (entries.length > 128) {
    entries = entries.sort((a, b) => b[1] - a[1]).slice(0, 128);
  }
  return Object.fromEntries(entries);
}

/* Pure merge of two store snapshots, document by document. Two tabs
   can each hold a snapshot of this one whole localStorage store, and
   whichever tab saves last used to overwrite the other tab's newest
   work without a word. The merge makes a save additive instead: for
   each document the version with the newer updatedAt wins, whichever
   snapshot it came from, so a stale tab cannot erase a document it
   never saw. A tombstone wins over any copy of the document stamped
   before the deletion, so a stale save cannot resurrect a deleted
   document either; a copy stamped after the deletion is a later
   write and wins, and its tombstone is dropped. At an exact stamp
   tie an incoming copy is the later user action and wins, while a
   stored only copy facing an incoming deletion loses. lastOpened
   follows the saving tab when that document survives the merge, and
   otherwise keeps whichever side names a surviving document. */
export function mergeDocStores(stored, incoming) {
  const now = Date.now();
  const s = sanitizeDocStore(stored, now);
  const i = sanitizeDocStore(incoming, now);
  /* Tombstone decisions read the raw stamps, so deleting a future
     stamped document beats its stored copy in this merge, while
     the tombstone that gets written caps at now, so re adding the
     document a moment later is not refused for years. */
  const rawDeleted = docTombstones(stored);
  for (const [fp, at] of Object.entries(docTombstones(incoming))) {
    if (!(fp in rawDeleted) || at > rawDeleted[fp]) rawDeleted[fp] = at;
  }
  const deleted = {};
  const docs = {};
  const fps = new Set([
    ...Object.keys(s.docs),
    ...Object.keys(i.docs),
    ...Object.keys(rawDeleted),
  ]);
  for (const fp of fps) {
    const a = s.docs[fp] || null;
    const b = i.docs[fp] || null;
    let winner = null;
    let winnerFromIncoming = false;
    if (a && b) {
      winnerFromIncoming = (b.updatedAt || 0) >= (a.updatedAt || 0);
      winner = winnerFromIncoming ? b : a;
    } else if (b) {
      winner = b;
      winnerFromIncoming = true;
    } else {
      winner = a;
    }
    const goneAt = rawDeleted[fp] || 0;
    if (!winner) {
      if (goneAt) deleted[fp] = Math.min(goneAt, now);
      continue;
    }
    const stamp = winner.updatedAt || 0;
    /* A tombstone strictly after the copy wins. At an exact tie
       the side matters: a copy arriving in the incoming snapshot
       is the later user action, a re add in the same millisecond
       as the delete, and it wins; a copy that only sits in storage
       while the incoming snapshot carries the deletion loses. */
    const tombstoneWins = goneAt > stamp
      || (goneAt > 0 && goneAt === stamp && !winnerFromIncoming);
    if (tombstoneWins) {
      deleted[fp] = Math.min(goneAt, now);
      continue;
    }
    docs[fp] = winner;
  }
  let lastOpened = null;
  if (i.lastOpened && docs[i.lastOpened]) lastOpened = i.lastOpened;
  else if (s.lastOpened && docs[s.lastOpened]) lastOpened = s.lastOpened;
  const out = { docs, lastOpened };
  const pruned = pruneDocTombstones(deleted, docs, now);
  if (Object.keys(pruned).length) out.deleted = pruned;
  return out;
}

/* Persist the store. The snapshot being saved is first merged against
   whatever is actually stored right now (see mergeDocStores), so a
   tab holding an older snapshot cannot silently overwrite a newer
   one from another tab. Returns true when the write landed and false
   when it did not (private mode, quota): a failed save must not look
   identical to a successful one, because the reader is owed the
   difference. Reading still works either way; it just won't persist. */
export function saveDocStore(store, onEvicted) {
  try {
    const merged = mergeDocStores(loadDocStore(), store);
    /* The caps hold after the merge, not only before it. Two tabs
       holding eight different documents each used to merge into
       sixteen, with the shelf showing eight and the rest
       unreachable and undeletable until a later save. Eviction
       here tombstones what it removes, so the next merge cannot
       pull it straight back.
       The byte budget holds here too (Dec 30 2026, lane C). The
       size based eviction existed but nothing called it, so eight
       full documents plus their second documents passed the count
       cap and then failed the whole write against the storage
       quota, losing the newest save with them. Oldest first by
       size now, the open document last, and the caller hears what
       went through onEvicted so the shelf can name it. */
    const evicted = [...evictOldestDocs(merged), ...evictDocsOverByteBudget(merged)];
    localStorage.setItem(DOCMODE_STORE_KEY, JSON.stringify(merged));
    if (evicted.length && typeof onEvicted === "function") {
      try { onEvicted(evicted); } catch { /* naming must not fail a landed save */ }
    }
    return true;
  } catch {
    return false;
  }
}

/* Clear the whole shelf on purpose. Saving an empty store cannot do
   this: the merge reads an empty snapshot as a stale tab and fills
   it back in from storage, so the documents resurrect. Clear is its
   own path instead. It tombstones every stored document and writes
   the empty store directly, so a stale tab saving its pre clear
   snapshot afterwards meets the tombstones in the merge and cannot
   bring anything back. A document written after the clear carries a
   newer stamp and still lands. Returns true only when the write
   landed. */
export function clearDocStore() {
  try {
    const store = loadDocStore();
    const deleted = docTombstones(store);
    const now = Date.now();
    for (const [fp, entry] of Object.entries(store.docs || {})) {
      const stamp = entry && Number.isFinite(entry.updatedAt) ? entry.updatedAt : 0;
      const goneAt = Math.max(now, stamp);
      if (goneAt > (deleted[fp] || 0)) deleted[fp] = goneAt;
    }
    const cleared = { docs: {}, lastOpened: null };
    const pruned = pruneDocTombstones(deleted, cleared.docs, now);
    if (Object.keys(pruned).length) cleared.deleted = pruned;
    localStorage.setItem(DOCMODE_STORE_KEY, JSON.stringify(cleared));
    return true;
  } catch {
    return false;
  }
}

/* Enforce the shelf cap on a store, oldest first by updatedAt, and
   report what was removed as [{ fp, title }] so the caller can name
   the eviction to the reader. A document must never disappear from
   the shelf without a word. Mutates the store it is given. */
function evictOneDoc(store, fp, evicted) {
  const entry = store.docs[fp];
  evicted.push({
    fp,
    title: entry && typeof entry.title === "string" && entry.title ? entry.title : "Untitled document",
  });
  delete store.docs[fp];
  if (store.lastOpened === fp) store.lastOpened = null;
  /* Tombstone every eviction at max(now, stamp), even when the
     entry carries no stamp at all. A legacy entry with no
     updatedAt used to evict with no tombstone, so the save merge
     pulled it straight back and the cap never held. A genuinely
     newer copy of the same document still wins over the
     tombstone, as with a deletion. */
  if (!isPlainDocObject(store.deleted)) store.deleted = {};
  const stamp = entry && Number.isFinite(entry.updatedAt) ? entry.updatedAt : 0;
  const goneAt = Math.max(Date.now(), stamp);
  if (goneAt > (Number(store.deleted[fp]) || 0)) store.deleted[fp] = goneAt;
}

function docEvictionOrder(store) {
  const stampOf = (fp) => {
    const entry = store.docs[fp];
    return entry && Number.isFinite(entry.updatedAt) ? entry.updatedAt : 0;
  };
  /* Oldest first, with the open document last. Evicting the
     document a person is reading while other shelf entries can
     go instead is the one eviction nobody would choose. */
  return Object.keys(store.docs).sort((a, b) => {
    const aOpen = a === store.lastOpened ? 1 : 0;
    const bOpen = b === store.lastOpened ? 1 : 0;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return stampOf(a) - stampOf(b);
  });
}

export function evictOldestDocs(store, maxDocs = DOCMODE_MAX_DOCS) {
  if (!isPlainDocObject(store) || !isPlainDocObject(store.docs)) return [];
  const cap = Number.isFinite(maxDocs) && maxDocs >= 0 ? Math.floor(maxDocs) : DOCMODE_MAX_DOCS;
  const fps = docEvictionOrder(store);
  const evicted = [];
  while (fps.length > cap) {
    evictOneDoc(store, fps.shift(), evicted);
  }
  return evicted;
}

/* Estimated stored size of a shelf snapshot, two bytes per
   character of its JSON form. The count cap cannot see that eight
   full documents plus eight full second documents pass it while
   the write fails whole against the localStorage quota. */
export function docStoreByteSize(store) {
  try {
    return JSON.stringify(store || {}).length * 2;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/* Evict oldest first until the snapshot fits a byte budget,
   tombstoning each eviction the way the count cap does, and
   report what went as [{ fp, title }] so the caller can name it.
   The open document is never evicted by size while others can
   go; if it alone busts the budget it stays, and the caller owns
   saying the save may still fail. Mutates the store it is given. */
export function evictDocsOverByteBudget(store, maxBytes = DOCMODE_MAX_STORE_BYTES) {
  if (!isPlainDocObject(store) || !isPlainDocObject(store.docs)) return [];
  const budget = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : DOCMODE_MAX_STORE_BYTES;
  const evicted = [];
  while (docStoreByteSize(store) > budget) {
    const candidates = docEvictionOrder(store).filter((fp) => fp !== store.lastOpened);
    if (!candidates.length) break;
    evictOneDoc(store, candidates[0], evicted);
  }
  return evicted;
}

/* Reader facing words for an eviction, in the shelf's own voice.
   Empty string when nothing was evicted, so render sites can show
   the result only when it says something. No dashes, house rule. */
export function docEvictionNote(evicted) {
  if (!Array.isArray(evicted) || evicted.length === 0) return "";
  if (evicted.length === 1) return `The oldest document was removed to make room: ${evicted[0].title}.`;
  return `The ${evicted.length} oldest documents were removed to make room: ${evicted.map((e) => e.title).join(", ")}.`;
}

/* Delete one document from the shelf. Returns true only when the
   removal actually landed in storage. The old code ignored the save
   result and reported success while a failed write left the document
   sitting in localStorage. There was previously no way to delete a
   document at all, so a pasted confidential draft sat in plaintext
   localStorage until LRU eviction displaced it. */
export function deleteDocFromStore(fp) {
  try {
    const store = loadDocStore();
    if (!store.docs || !store.docs[fp]) return false;
    const entry = store.docs[fp];
    delete store.docs[fp];
    if (store.lastOpened === fp) store.lastOpened = null;
    // Tombstone the deletion so a stale tab saving an older snapshot
    // cannot bring the document back. The stamp covers the entry's
    // own updatedAt too, or a future stamped copy wins the merge
    // inside the save below and resurrects on the spot.
    if (!store.deleted || typeof store.deleted !== "object") store.deleted = {};
    const stamp = entry && Number.isFinite(entry.updatedAt) ? entry.updatedAt : 0;
    const goneAt = Math.max(Date.now(), stamp);
    if (goneAt > (store.deleted[fp] || 0)) store.deleted[fp] = goneAt;
    return saveDocStore(store);
  } catch {
    return false;
  }
}

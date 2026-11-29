/* The public search record page's rerun behaviour
   (functions/record/[id].js links this file).
 *
 * Clicking "Rerun this search" first fetches this record as JSON and
 * stashes it in sessionStorage under the app's baseline key, so the
 * fresh answer's Search record panel can compare the two runs
 * (diffSearchRecords in src/CerebrumApp.jsx). Any failure falls through
 * to plain navigation: the link still lands on the app with the
 * question prefilled, and only the comparison is lost.
 *
 * This lived inline in the page until 2026-11-29. The site Content
 * Security Policy forbids inline script, and the record page only
 * escaped that policy because _headers is not applied to function
 * responses. As a static file it runs under script-src 'self' like
 * every other script the site ships. The baseline key below must stay
 * byte identical to the one the app reads; a test pin holds both. */
(function () {
  var link = document.getElementById("cb-rerun");
  if (!link) return;
  link.addEventListener("click", function (ev) {
    ev.preventDefault();
    var href = link.getAttribute("href") || "/";
    var go = function () { window.location.href = href; };
    try {
      fetch(window.location.pathname + "?format=json")
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (rec) {
          if (rec) { try { window.sessionStorage.setItem("cb_record_baseline_v1", JSON.stringify(rec)); } catch (e) {} }
          go();
        })
        .catch(go);
    } catch (e) { go(); }
  });
})();

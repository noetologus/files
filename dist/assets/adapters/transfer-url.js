/* UrlParamsTransfer: #h=<base64url(canonical envelope)>. The envelope is
   validated exactly like the localStorage channel; the hash is cleared after
   a successful consume so Back cannot re-import it. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function b64url(s) {
    var b = btoa(unescape(encodeURIComponent(s)));
    return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function unb64url(s) {
    var b = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
    while (b.length % 4) b += "=";
    return decodeURIComponent(escape(atob(b)));
  }
  function exportEnvelope(env, loc) {
    var raw;
    try { raw = b64url(JSON.stringify(env)); } catch (e) { return U.Handoff.fail("H-08"); }
    var url = (loc.origin || "") + (loc.pathname || "") + "#h=" + raw;
    if (url.length > (U.Handoff.MAX_BYTES || 32768)) return U.Handoff.fail("H-11");
    loc.hash = "#h=" + raw;
    return { ok: true, url: url };
  }
  function readHash(hash, now, opts) {
    var m = /(?:^#|&)h=([A-Za-z0-9_-]+)/.exec(String(hash || ""));
    if (!m) return U.Handoff.fail("H-01");
    var raw;
    try { raw = unb64url(m[1]); } catch (e) { return U.Handoff.fail("H-12"); }
    return U.Handoff.read(raw, now, opts || {});
  }
  function clearHash(history, loc) {
    try { history.replaceState(null, "", (loc.pathname || "") + (loc.search || "")); } catch (e) { loc.hash = ""; }
  }
  U.TransferUrl = { b64url: b64url, unb64url: unb64url, export: exportEnvelope, readHash: readHash, clearHash: clearHash };
})(typeof window !== "undefined" ? window : globalThis);

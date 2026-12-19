/* Handoff diagnostics panel. The journal is data, not a second contract:
   the panel reads the storage port and renders the last 20 events. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var $ = function (id) { return global.document ? global.document.getElementById(id) : null; };
  function esc(x) { return String(x == null ? "" : x).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function port() { return U._handoffStorage || (U._handoffStorage = U.LocalStoragePort.create()); }
  function render() {
    var host = $("ho-journal"); if (!host) return;
    var list = port().journal();
    host.innerHTML = list.length ? '<table class="mg-table"><thead><tr><th>Time</th><th>Envelope</th><th>Code</th><th>Channel</th></tr></thead><tbody>' +
      list.slice().reverse().map(function (e) {
        return "<tr><td>" + esc(e.ts ? new Date(e.ts * 1000).toISOString() : "—") + "</td><td><code>" + esc(e.envelopeId || e.key || "—") + "</code></td><td>" + esc(e.code || "—") + "</td><td>" + esc(e.channel || "—") + "</td></tr>";
      }).join("") + "</tbody></table>" : '<p class="synth-note">No handoff events yet.</p>';
  }
  function log(code, extra) {
    var e = Object.assign({ ts: Math.floor(Date.now() / 1000), code: code }, extra || {});
    port().log(e); render(); return e;
  }
  function sweep() {
    var keys = ["u3ve.handoff.bank", "u3ve.handoff.spec"];
    var out = U.Handoff.sweep(port(), keys, Math.floor(Date.now() / 1000), null);
    out.removed.forEach(function (k) { log("H-04", { key: k, channel: "localStorage" }); });
    render();
    return out;
  }
  function exportJournal() {
    var blob = new Blob([JSON.stringify(port().journal(), null, 2)], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "u3ve-handoff-journal.json";
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 300);
  }
  function init() {
    var c = $("ho-clear"), e = $("ho-export");
    if (c) c.addEventListener("click", function () {
      if (!global.confirm || global.confirm("Clear all handoff envelopes and the journal?")) {
        ["u3ve.handoff.bank", "u3ve.handoff.spec", "u3ve.handoff.journal"].forEach(function (k) { port().remove(k); });
        render();
      }
    });
    if (e) e.addEventListener("click", exportJournal);
    render();
  }
  U.HandoffPanel = { init: init, render: render, log: log, sweep: sweep, exportJournal: exportJournal };
  if (global.document) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof window !== "undefined" ? window : globalThis);

/* FileTransfer: the only channel available to standalone pages. It reads and
   writes one JSON envelope; it never references a sibling HTML file. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function filename(env, title) {
    var base = String(title || (env && env.kind) || "u3ve").replace(/[^\w.-]+/g, "-").slice(0, 60);
    return base + "-" + ((env && env.envelopeId) || "envelope") + ".u3ve.json";
  }
  function download(env, title, doc) {
    if (!U.Handoff || !U.Handoff.validate(env, Math.floor(Date.now() / 1000)).ok) return U.Handoff.fail("H-03");
    var d = doc || global.document;
    var text = JSON.stringify(env, null, 2);
    var blob = new Blob([text], { type: "application/json" });
    var a = d.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename(env, title);
    d.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 300);
    return { ok: true, filename: a.download };
  }
  function readFile(file, cb, now, opts) {
    var reader = new FileReader();
    reader.onerror = function () { cb(U.Handoff.fail("H-08")); };
    reader.onload = function () { cb(U.Handoff.read(String(reader.result || ""), now, opts || {})); };
    reader.readAsText(file);
  }
  U.TransferFile = { filename: filename, download: download, readFile: readFile };
})(typeof window !== "undefined" ? window : globalThis);

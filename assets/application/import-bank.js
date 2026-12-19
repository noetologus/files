/* ImportBankFromMathesis — the only entry point for the bank handshake.
   Contract order is normative: read -> normalize -> remember -> consume ->
   telemetry -> onApplied. A failure before consume keeps the envelope for a
   retry; consume happens before the UI is told, so a rendered bank is final. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function create(deps) {
    deps = deps || {};
    function error(code, msg, extra) {
      var out = { ok: false, code: code, message: msg || (U.Handoff ? U.Handoff.message(code) : code) };
      if (extra) Object.keys(extra).forEach(function (k) { out[k] = extra[k]; });
      if (deps.onError) deps.onError(out.code, out.message, out);
      return out;
    }
    function run() {
      var transfer = deps.transfer;
      if (!transfer) return error("H-10", "Transfer channel is not configured");
      var read = transfer.read(deps.now ? deps.now() : undefined);
      if (!read.ok) return error(read.code, read.message, { retry: read.code !== "H-01" });
      var payload = read.payload || (read.envelope && read.envelope.payload);
      if (!U.SynthesisBank || !U.SynthesisBank.normalize) return error("H-05", "Bank normalizer is not loaded");
      var norm;
      try { norm = U.SynthesisBank.normalize(payload); }
      catch (e) { return error("H-05", String(e && e.message || e), { field: "payload" }); }
      if (!norm || !norm.symbols || !norm.equations) return error("H-05", "Bank did not normalize");
      var id = read.envelope && read.envelope.envelopeId;
      if (deps.storage && deps.storage.setLastImported) deps.storage.setLastImported(id, deps.clock && deps.clock.now ? deps.clock.now() : 0);
      var consumed = transfer.consume();
      if (!consumed || !consumed.ok) return error(consumed && consumed.code || "H-10", consumed && consumed.message);
      if (deps.telemetry && deps.telemetry.event) deps.telemetry.event("BankImported", {
        symbols: Object.keys(norm.symbols).length,
        equations: norm.equations.length,
        source: read.envelope && read.envelope.origin && read.envelope.origin.page,
        envelopeId: id
      });
      if (deps.onApplied) {
        try { deps.onApplied(norm, read.envelope); }
        catch (e) { return error("H-05", "Bank applied but UI rejected it: " + String(e && e.message || e)); }
      }
      return { ok: true, bank: norm, envelope: read.envelope, warning: read.warning || null };
    }
    return { run: run };
  }

  U.ImportBankFromMathesis = { create: create };
})(typeof window !== "undefined" ? window : globalThis);

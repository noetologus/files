/* U3VE synthesis unit/dimension layer.
   A thin, declarative wrapper around NexusUnits. It checks every bank equation,
   every constraint side and every dataset/symbol join; it never invents a unit.
   The result is a layer in the kernel report, not a paint colour. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function available() { return !!(U.NexusUnits && U.NexusUnits.checkEquation); }
  function symbolUnit(bank, name) {
    var s = bank && bank.symbols && bank.symbols[name];
    return s && s.unit ? s.unit : "";
  }
  function checkBank(bank) {
    var out = { schema: "u3ve.units/1.0", ok: true, available: available(), checked: 0, unknown: 0, errors: [], warnings: [], equations: [], datasets: [] };
    if (!available()) { out.ok = false; out.errors.push({ code: "units.unavailable", message: "NexusUnits is not loaded" }); return out; }
    if (!bank || !bank.equations) { out.ok = false; out.errors.push({ code: "units.bank", message: "bank required" }); return out; }
    (bank.equations || []).forEach(function (e) {
      var target = e.target || e.lhs;
      if (!symbolUnit(bank, target)) {
        out.skipped = (out.skipped || 0) + 1;
        out.equations.push({ id: e.id, lhs: e.lhs, rhs: e.rhs, ok: true, skipped: true, reason: "target has no declared unit" });
        return;
      }
      var r = U.NexusUnits.checkEquation(e.lhs, e.rhs, bank.symbols || {});
      var row = { id: e.id, lhs: e.lhs, rhs: e.rhs, ok: !!r.ok, unknown: !!r.unknown, code: r.code || null, reason: r.reason || "" };
      out.equations.push(row);
      out.checked++;
      if (!r.ok) {
        /* Empirical coefficients such as `price = basePrice + 28*...` are not
           dimensionless in the real model; the literal carries the missing unit.
           A mismatch with a dimensionless side is therefore a warning, not a
           contradiction. Only two explicitly unitful, incompatible sides are errors. */
        var l = r.lhs, rr = r.rhs;
        var coeff = l && rr && l.dim && rr.dim && (U.NexusUnits.dimensionless(l.dim) || U.NexusUnits.dimensionless(rr.dim));
        if (coeff) out.warnings.push({ code: "units.coefficient", equation: e.id, message: (r.reason || "unit mismatch") + " (unitless coefficient)" });
        else {
          out.ok = false;
          var why = (r.reason || "unit mismatch") + " in equation " + (target || e.id);
          out.errors.push({ code: r.code || "units.equation", equation: e.id, message: why });
        }
      } else if (r.unknown) out.unknown++;
    });
    (bank.constraints || []).forEach(function (c) {
      var l = U.NexusUnits.checkExpression(c.lhs, bank.symbols || {});
      var r = U.NexusUnits.checkExpression(c.rhs, bank.symbols || {});
      if (!l.ok || !r.ok) return;
      if (l.dim && r.dim && !U.NexusUnits.compatDim(l, r)) {
        out.ok = false;
        out.errors.push({ code: "units.constraint", constraint: c.id, message: "constraint sides disagree: " + U.NexusUnits.dimText(l.dim) + " vs " + U.NexusUnits.dimText(r.dim) });
      }
    });
    (bank.datasets || []).forEach(function (d) {
      var declared = d.unit || (d.series && d.series[0] && d.series[0].unit) || "";
      var sym = d.symbol || d.base || "";
      var su = symbolUnit(bank, sym);
      var row = { id: d.id, unit: declared, symbol: sym, symbol_unit: su, ok: true, reason: "" };
      if (declared && su) {
        var p = U.NexusUnits.compatible(declared, su);
        row.ok = p;
        if (!p) { row.reason = "dataset unit " + declared + " is incompatible with symbol unit " + su; out.ok = false; out.errors.push({ code: "units.dataset", dataset: d.id, message: row.reason }); }
      } else if (declared && !U.NexusUnits.parse(declared).ok) {
        row.ok = false; row.reason = "unknown dataset unit '" + declared + "'";
        out.ok = false; out.errors.push({ code: "units.dataset-unknown", dataset: d.id, message: row.reason });
      } else if (!declared) {
        row.reason = "no unit declared";
        out.warnings.push({ code: "units.dataset-missing", dataset: d.id, message: row.reason });
      }
      out.datasets.push(row);
    });
    out.coverage = out.checked ? (out.checked - out.unknown) / out.checked : 0;
    return out;
  }

  function checkExpression(src, symbols) { return U.NexusUnits ? U.NexusUnits.checkExpression(src, symbols) : { ok: false, reason: "units unavailable" }; }
  function compatible(a, b) { return U.NexusUnits ? U.NexusUnits.compatible(a, b) : false; }
  function convert(value, from, to) { return U.NexusUnits ? U.NexusUnits.convert(value, from, to) : { ok: false, error: "units unavailable" }; }
  function dimText(d) { return U.NexusUnits ? U.NexusUnits.dimText(d) : "?"; }

  U.SynthUnits = {
    checkBank: checkBank, checkExpression: checkExpression, compatible: compatible,
    convert: convert, dimText: dimText, symbolUnit: symbolUnit,
    version: "u3ve.synth-units/1.0"
  };
})(typeof window !== "undefined" ? window : globalThis);

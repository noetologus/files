/* IRMI P0.1 — deterministic units and dimensions.
   No default values, no silent coercion: unknown units stay unknown. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var IRMI = U.IRMI = U.IRMI || {};

  var UNITS = {
    "1": { dim: {}, factor: 1, offset: 0, label: "dimensionless" },
    "W": { dim: { power: 1 }, factor: 1, offset: 0 },
    "kW": { dim: { power: 1 }, factor: 1e3, offset: 0 },
    "MW": { dim: { power: 1 }, factor: 1e6, offset: 0 },
    "GW": { dim: { power: 1 }, factor: 1e9, offset: 0 },
    "Wh": { dim: { energy: 1 }, factor: 3600, offset: 0 },
    "kWh": { dim: { energy: 1 }, factor: 3.6e6, offset: 0 },
    "MWh": { dim: { energy: 1 }, factor: 3.6e9, offset: 0 },
    "GWh": { dim: { energy: 1 }, factor: 3.6e12, offset: 0 },
    "s": { dim: { time: 1 }, factor: 1, offset: 0 },
    "min": { dim: { time: 1 }, factor: 60, offset: 0 },
    "h": { dim: { time: 1 }, factor: 3600, offset: 0 },
    "day": { dim: { time: 1 }, factor: 86400, offset: 0 },
    "m": { dim: { length: 1 }, factor: 1, offset: 0 },
    "km": { dim: { length: 1 }, factor: 1000, offset: 0 },
    "EUR": { dim: { currency: 1 }, factor: 1, offset: 0 },
    "USD": { dim: { currency: 1 }, factor: 0.92, offset: 0, note: "static P0.1 planning rate; not a market feed" },
    "degC": { dim: { temperature: 1 }, factor: 1, offset: 273.15, affine: true },
    "K": { dim: { temperature: 1 }, factor: 1, offset: 0, affine: true },
    "degF": { dim: { temperature: 1 }, factor: 5 / 9, offset: 255.3722222222222, affine: true },
    "EUR/MWh": { dim: { currency: 1, energy: -1 }, factor: 1 / 3.6e9, offset: 0 },
    "EUR/kWh": { dim: { currency: 1, energy: -1 }, factor: 1 / 3.6e6, offset: 0 },
    "EUR/MW": { dim: { currency: 1, power: -1 }, factor: 1e-6, offset: 0 }
  };

  function trim(s) { return String(s == null ? "" : s).replace(/\s+/g, ""); }
  function spec(unit) { return UNITS[trim(unit)] || null; }
  function known(unit) { return !!spec(unit); }
  function dimensions(unit) {
    var s = spec(unit);
    return s ? Object.keys(s.dim).sort().map(function (k) { return k + ":" + s.dim[k]; }).join("|") : "unknown";
  }
  function sameDimension(a, b) {
    var x = spec(a), y = spec(b);
    return !!x && !!y && dimensions(a) === dimensions(b);
  }
  function compatible(a, b) { return sameDimension(a, b); }
  function convert(value, from, to) {
    var a = spec(from), b = spec(to);
    if (!a || !b) throw new Error("unknown unit: " + (!a ? from : to));
    if (!sameDimension(from, to)) throw new Error("unit mismatch: " + from + " -> " + to);
    if (typeof value !== "number" || !isFinite(value)) throw new Error("unit value must be a finite number");
    if (a.affine || b.affine) {
      if (a.dim.temperature !== 1 || b.dim.temperature !== 1) throw new Error("affine conversion is only defined for temperature");
      var k = value * a.factor + a.offset;
      return (k - b.offset) / b.factor;
    }
    return value * a.factor / b.factor;
  }
  function maybeConvert(value, from, to) {
    try { return { ok: true, value: convert(value, from, to), error: null }; }
    catch (e) { return { ok: false, value: null, error: e.message }; }
  }
  function scale(unit) { var s = spec(unit); return s ? s.factor : null; }
  function describe(unit) {
    var s = spec(unit);
    if (!s) return { unit: trim(unit), known: false, dimension: "unknown", factor: null };
    return { unit: trim(unit), known: true, dimension: dimensions(unit), factor: s.factor, affine: !!s.affine, note: s.note || "" };
  }
  IRMI.units = { UNITS: UNITS, known: known, spec: spec, dimensions: dimensions, sameDimension: sameDimension,
    compatible: compatible, convert: convert, maybeConvert: maybeConvert, scale: scale, describe: describe, trim: trim };
})(typeof window !== "undefined" ? window : globalThis);

/* Strict unit evidence for Atlas formulas.
   The parser only recognises explicit units and exact symbol/quantity cues.
   It never guesses from transliteration, never invents a default and never
   changes the OPE engine: it fills the record before OPE.position() runs. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var A = {};
  A.SCHEMA = "u3ve.basis.units/1.0";

  var CANON = {
    "W": "W", "kW": "kW", "MW": "MW", "GW": "GW",
    "var": "var", "kvar": "kvar", "Mvar": "Mvar", "MVAr": "Mvar",
    "VA": "VA", "kVA": "kVA", "MVA": "MVA",
    "Wh": "Wh", "kWh": "kWh", "MWh": "MWh", "GWh": "GWh",
    "J": "J", "kJ": "kJ", "MJ": "MJ", "GJ": "GJ",
    "V": "V", "kV": "kV",
    "A": "A", "kA": "kA",
    "Hz": "Hz", "kHz": "kHz",
    "°C": "°C", "K": "K",
    "Ω": "Ω", "ohm": "Ω",
    "F": "F", "µF": "µF", "uF": "µF",
    "H": "H", "mH": "mH",
    "s": "s", "min": "min", "h": "h", "d": "d",
    "m": "m", "km": "km", "cm": "cm", "mm": "mm",
    "m2": "m2", "m²": "m²", "m3": "m3", "m³": "m³", "L": "L",
    "Pa": "Pa", "kPa": "kPa", "bar": "bar",
    "EUR": "EUR", "eur": "EUR", "€": "EUR",
    "USD": "USD", "$": "USD", "RUB": "RUB", "руб": "RUB",
    "%": "%", "p.u.": "p.u.", "pu": "p.u.",
    "EUR/MWh": "EUR/MWh", "€/MWh": "EUR/MWh", "eur/MWh": "EUR/MWh",
    "EUR/kWh": "EUR/kWh", "€/kWh": "EUR/kWh",
    "EUR/km": "EUR/km", "€/km": "EUR/km",
    "MWp": "MWp", "MWp/h": "MWp/h", "MWh/h": "MWh/h",
    "km/h": "km/h", "m/s": "m/s",
    "tCO2/MWh": "tCO2/MWh", "kg/MWh": "kg/MWh"
  };

  var DIM = {
    "W": "power", "kW": "power", "MW": "power", "GW": "power",
    "var": "reactive", "kvar": "reactive", "Mvar": "reactive",
    "VA": "apparent", "kVA": "apparent", "MVA": "apparent",
    "Wh": "energy", "kWh": "energy", "MWh": "energy", "GWh": "energy",
    "J": "energy", "kJ": "energy", "MJ": "energy", "GJ": "energy",
    "V": "voltage", "kV": "voltage",
    "A": "current", "kA": "current",
    "Hz": "frequency", "kHz": "frequency",
    "°C": "temperature", "K": "temperature",
    "Ω": "resistance", "F": "capacitance", "µF": "capacitance",
    "H": "inductance", "mH": "inductance",
    "s": "time", "min": "time", "h": "time", "d": "time",
    "m": "length", "km": "length", "cm": "length", "mm": "length",
    "m2": "area", "m²": "area", "m3": "volume", "m³": "volume", "L": "volume",
    "Pa": "pressure", "kPa": "pressure", "bar": "pressure",
    "EUR": "currency", "USD": "currency", "RUB": "currency",
    "%": "ratio", "p.u.": "ratio",
    "EUR/MWh": "currency/energy", "EUR/kWh": "currency/energy",
    "EUR/km": "currency/length", "MWp": "power", "MWp/h": "power/time",
    "MWh/h": "energy/time", "km/h": "length/time", "m/s": "length/time",
    "tCO2/MWh": "intensity", "kg/MWh": "intensity"
  };

  var SYMBOLS = {
    "P": { unit: "MW", cue: /мощност|power|нагруз|load|гибкост|flexib|capacity|пропуск|generation|выработ/i },
    "Q": { unit: "Mvar", cue: /реактив|reactive|мощност|power/i },
    "S": { unit: "MVA", cue: /полн|apparent|мощност|power/i },
    "E": { unit: "MWh", cue: /энерг|energy|выработ|generation|потреблен|consumption/i },
    "U": { unit: "kV", cue: /напряжен|voltage/i },
    "V": { unit: "kV", cue: /напряжен|voltage/i },
    "I": { unit: "A", cue: /ток|current/i },
    "f": { unit: "Hz", cue: /частот|frequency/i },
    "T": { unit: "°C", cue: /температур|temperature/i },
    "R": { unit: "Ω", cue: /сопротивлен|resistance/i },
    "C": { unit: "F", cue: /емкост|capacit/i },
    "L": { unit: "H", cue: /индуктив|induct/i },
    "η": { unit: "1", cue: null },
    "RRL": { unit: "%", cue: null },
    "HC": { unit: "MW", cue: null },
    "SoC": { unit: "%", cue: null },
    "SOC": { unit: "%", cue: null },
    "SAIDI": { unit: "h", cue: null },
    "SAIFI": { unit: "1", cue: null },
    "ENS": { unit: "MWh", cue: null },
    "EENS": { unit: "MWh", cue: null },
    "LOLE": { unit: "h", cue: null },
    "VoLL": { unit: "EUR/MWh", cue: null },
    "NPV": { unit: "EUR", cue: null },
    "IRR": { unit: "%", cue: null },
    "LCOE": { unit: "EUR/MWh", cue: null },
    "CAPEX": { unit: "EUR", cue: null },
    "OPEX": { unit: "EUR", cue: null },
    "lambda": { unit: "EUR/MWh", cue: /цен|price|тариф|tariff|рынок|market|баланс|imbalance/i },
    "p": { unit: "EUR/MWh", cue: /цен|price|тариф|tariff|рынок|market|баланс|imbalance/i },
    "cost": { unit: "EUR", cue: null },
    "price": { unit: "EUR/MWh", cue: null },
    "tariff": { unit: "EUR/MWh", cue: null }
  };

  var PHRASES = [
    { re: /мощност|power|нагруз|load|гибкост|flexib|hosting capacity|пропускн|generation|выработ/i, unit: "MW" },
    { re: /энерг|energy|потреблен|consumption/i, unit: "MWh" },
    { re: /напряжен|voltage/i, unit: "kV" },
    { re: /ток\b|current/i, unit: "A" },
    { re: /частот|frequency/i, unit: "Hz" },
    { re: /температур|temperature/i, unit: "°C" },
    { re: /стоимост|cost/i, unit: "EUR" },
    { re: /цен[аы]|price|тариф|tariff/i, unit: "EUR/MWh" },
    { re: /доля|share|ratio|коэффициент|КПД|efficiency|вероятност|probability/i, unit: "1" },
    { re: /процент|percent/i, unit: "%" }
  ];

  function str(x) { return x == null ? "" : String(x); }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  var TOKENS = Object.keys(CANON).sort(function (a, b) { return b.length - a.length; }).map(escRe).join("|");
  var TOKEN_RE = new RegExp("(^|[^A-Za-zА-Яа-яЁё0-9_])(" + TOKENS + ")(?=$|[^A-Za-zА-Яа-яЁё0-9_])", "g");

  A.parse = function (text) {
    var src = str(text), units = [], seen = Object.create(null), m;
    TOKEN_RE.lastIndex = 0;
    while ((m = TOKEN_RE.exec(src))) {
      var raw = m[2], unit = CANON[raw];
      if (!unit || seen[unit]) continue;
      seen[unit] = 1;
      units.push({ raw: raw, unit: unit, dimension: DIM[unit] || "unknown", index: m.index + m[1].length });
    }
    return { ok: true, schema: A.SCHEMA, text: src, units: units };
  };

  function baseSymbol(tex) {
    var lhs = str(tex).split(/<=|>=|\\le|\\ge|\\leq|\\geq|=|\\min|\\max/)[0] || "";
    lhs = lhs.replace(/\\[A-Za-z]+/g, "").replace(/[{}]/g, "").replace(/\s+/g, "");
    var m = lhs.match(/^[A-Za-zΑ-Ωα-ωη]+/);
    return m ? m[0] : "";
  }

  A.baseSymbol = baseSymbol;

  A.normalizeUnit = function (raw) {
    var s = str(raw).replace(/\s+/g, " ").trim();
    if (!s) return "";
    var parsed = A.parse(s);
    if (parsed.units.length === 1 && parsed.units[0].raw === s) return parsed.units[0].unit;
    return s;
  };

  A.isKnownUnit = function (raw) {
    var s = str(raw).replace(/\s+/g, " ").trim();
    if (!s) return false;
    if (s === "1") return true;
    var parsed = A.parse(s);
    if (!parsed.units.length) return false;
    var rest = s;
    parsed.units.forEach(function (u) { rest = rest.split(u.raw).join(" "); });
    rest = rest.replace(/[0-9\s*/·.\-^()+]/g, "");
    return rest === "";
  };

  A.missing = function (rec) {
    var out = [];
    ((rec && rec.states) || []).forEach(function (s) {
      if (!s || s.scale !== "numeric" || s.unit) return;
      out.push({ id: s.id, label: s.label || "", variable: s.variable || "", src: s.src || "", scale: s.scale });
    });
    return out;
  };

  A.coverage = function (rec) {
    var numeric = ((rec && rec.states) || []).filter(function (s) { return s && s.scale === "numeric"; });
    var missing = A.missing(rec);
    return { schema: A.SCHEMA, total: numeric.length, filled: numeric.length - missing.length, missing: missing, complete: numeric.length > 0 && missing.length === 0 };
  };

  A.unitForFormula = function (it) {
    it = it || {};
    var title = str(it.title);
    var explicit = A.parse(title);
    if (explicit.units.length === 1) {
      return { unit: explicit.units[0].unit, dimension: explicit.units[0].dimension, source: "explicit:title", confidence: "high" };
    }
    var sym = baseSymbol(it.tex);
    var spec = SYMBOLS[sym];
    if (spec && (!spec.cue || spec.cue.test(title + " " + str(it.tag) + " " + (it.m || []).join(" ")))) {
      return { unit: spec.unit, dimension: DIM[spec.unit] || "unknown", source: "symbol:" + sym, confidence: "medium" };
    }
    var phrase = PHRASES.filter(function (p) { return p.re.test(title); }).map(function (p) { return p.unit; });
    var uniq = phrase.filter(function (u, i) { return phrase.indexOf(u) === i; });
    if (uniq.length === 1 && (!sym || uniq[0] === "1" || uniq[0] === "%" || uniq[0] === "EUR" || uniq[0] === "EUR/MWh")) {
      return { unit: uniq[0], dimension: DIM[uniq[0]] || "unknown", source: "phrase:title", confidence: "medium" };
    }
    return null;
  };

  A.enrichRecord = function (rec, node) {
    if (!rec || !Array.isArray(rec.states)) return { ok: false, code: "E-UNITS-RECORD", message: "record states are missing" };
    var math = node && Array.isArray(node.math) ? node.math : [];
    var formulaStates = rec.states.filter(function (s) { return s && s.src === "atlas:math"; });
    var evidence = [], filled = 0;
    math.forEach(function (it, i) {
      var st = formulaStates[i];
      if (!st || st.unit) return;
      var hit = A.unitForFormula(it);
      if (!hit) return;
      st.unit = hit.unit;
      filled++;
      evidence.push({ stateId: st.id, formula: i, unit: hit.unit, dimension: hit.dimension, source: hit.source, confidence: hit.confidence });
    });
    (rec.norms || []).forEach(function (n) {
      if (!n || n.unit) return;
      var st = rec.states.filter(function (s) { return s.id === n.variable; })[0];
      if (st && st.unit) n.unit = st.unit;
    });
    var result = { ok: true, schema: A.SCHEMA, filled: filled, skipped: math.length - filled, evidence: evidence };
    rec.unitEvidence = result;
    var numeric = rec.states.filter(function (s) { return s && s.scale === "numeric"; });
    if (numeric.length && numeric.every(function (s) { return !!s.unit; })) {
      rec.unknowns = (rec.unknowns || []).filter(function (x) { return !/единиц|units/i.test(str(x && x.what)); });
    }
    return result;
  };

  U.BasisUnits = A;
  if (typeof module !== "undefined" && module.exports) module.exports = A;
})(typeof window !== "undefined" ? window : globalThis);

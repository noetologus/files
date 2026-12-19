/* U3VE data ontology.
   A small, dependency-free vocabulary that keeps datasets, series, units,
   observations and provenance comparable across uploads, APIs and streams.
   It borrows the shape of SOSA/SSN, schema.org/Dataset, DCAT, CSVW and
   QUDT/UCUM without pretending to be a full RDF reasoner. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var SCHEMA = "u3ve.dataset/1.0";
  var CONTEXT = "https://u3ve.dev/ontology/dataset/1.0";

  var UNITS = {
    "W": { dimension: "power", factor: 1, base: "W", label: "W" },
    "kW": { dimension: "power", factor: 1e3, base: "W", label: "kW" },
    "MW": { dimension: "power", factor: 1e6, base: "W", label: "MW" },
    "GW": { dimension: "power", factor: 1e9, base: "W", label: "GW" },
    "Wh": { dimension: "energy", factor: 1, base: "Wh", label: "Wh" },
    "kWh": { dimension: "energy", factor: 1e3, base: "Wh", label: "kWh" },
    "MWh": { dimension: "energy", factor: 1e6, base: "Wh", label: "MWh" },
    "GWh": { dimension: "energy", factor: 1e9, base: "Wh", label: "GWh" },
    "var": { dimension: "reactive-power", factor: 1, base: "var", label: "var" },
    "kvar": { dimension: "reactive-power", factor: 1e3, base: "var", label: "kvar" },
    "Mvar": { dimension: "reactive-power", factor: 1e6, base: "var", label: "Mvar" },
    "EUR/MWh": { dimension: "price", factor: 1, base: "EUR/MWh", label: "EUR/MWh" },
    "EUR/kWh": { dimension: "price", factor: 1000, base: "EUR/MWh", label: "EUR/kWh" },
    "ct/kWh": { dimension: "price", factor: 10, base: "EUR/MWh", label: "ct/kWh" },
    "USD/MWh": { dimension: "price-usd", factor: 1, base: "USD/MWh", label: "USD/MWh" },
    "EUR": { dimension: "currency", factor: 1, base: "EUR", label: "EUR" },
    "%": { dimension: "ratio", factor: 1, base: "%", label: "%" },
    "p.u.": { dimension: "ratio", factor: 100, base: "%", label: "p.u." },
    "ratio": { dimension: "ratio", factor: 1, base: "%", label: "ratio" },
    "°C": { dimension: "temperature", factor: 1, base: "°C", label: "°C", offset: 0 },
    "K": { dimension: "temperature", factor: 1, base: "°C", label: "K", offset: -273.15 },
    "s": { dimension: "time", factor: 1, base: "s", label: "s" },
    "min": { dimension: "time", factor: 60, base: "s", label: "min" },
    "h": { dimension: "time", factor: 3600, base: "s", label: "h" },
    "d": { dimension: "time", factor: 86400, base: "s", label: "d" },
    "m/s": { dimension: "speed", factor: 1, base: "m/s", label: "m/s" },
    "km/h": { dimension: "speed", factor: 1 / 3.6, base: "m/s", label: "km/h" },
    "kg": { dimension: "mass", factor: 1, base: "kg", label: "kg" },
    "t": { dimension: "mass", factor: 1000, base: "kg", label: "t" },
    "t/MWh": { dimension: "co2-intensity", factor: 1, base: "t/MWh", label: "t/MWh" },
    "kg/MWh": { dimension: "co2-intensity", factor: 0.001, base: "t/MWh", label: "kg/MWh" },
    "m³": { dimension: "volume", factor: 1, base: "m³", label: "m³" },
    "L": { dimension: "volume", factor: 0.001, base: "m³", label: "L" },
    "mL": { dimension: "volume", factor: 1e-6, base: "m³", label: "mL" },
    "m³/h": { dimension: "flow", factor: 1, base: "m³/h", label: "m³/h" },
    "m³/s": { dimension: "flow", factor: 3600, base: "m³/h", label: "m³/s" },
    "L/s": { dimension: "flow", factor: 3.6, base: "m³/h", label: "L/s" },
    "Hz": { dimension: "frequency", factor: 1, base: "Hz", label: "Hz" },
    "V": { dimension: "voltage", factor: 1, base: "V", label: "V" },
    "kV": { dimension: "voltage", factor: 1e3, base: "V", label: "kV" },
    "A": { dimension: "current", factor: 1, base: "A", label: "A" },
    "VA": { dimension: "apparent-power", factor: 1, base: "VA", label: "VA" },
    "kVA": { dimension: "apparent-power", factor: 1e3, base: "VA", label: "kVA" },
    "MVA": { dimension: "apparent-power", factor: 1e6, base: "VA", label: "MVA" },
    "mA": { dimension: "current", factor: 0.001, base: "A", label: "mA" },
    "mV": { dimension: "voltage", factor: 0.001, base: "V", label: "mV" },
    "Pa": { dimension: "pressure", factor: 1, base: "Pa", label: "Pa" },
    "kPa": { dimension: "pressure", factor: 1e3, base: "Pa", label: "kPa" },
    "MPa": { dimension: "pressure", factor: 1e6, base: "Pa", label: "MPa" },
    "bar": { dimension: "pressure", factor: 1e5, base: "Pa", label: "bar" },
    "mbar": { dimension: "pressure", factor: 100, base: "Pa", label: "mbar" },
    "kg/s": { dimension: "mass-flow", factor: 1, base: "kg/s", label: "kg/s" },
    "t/h": { dimension: "mass-flow", factor: 0.2777777778, base: "kg/s", label: "t/h" },
    "N": { dimension: "force", factor: 1, base: "N", label: "N" },
    "kN": { dimension: "force", factor: 1e3, base: "N", label: "kN" },
    "MJ": { dimension: "energy", factor: 1e6, base: "Wh", label: "MJ" },
    "kJ": { dimension: "energy", factor: 1000, base: "Wh", label: "kJ" },
    "GJ": { dimension: "energy", factor: 1e9, base: "Wh", label: "GJ" },
    "rpm": { dimension: "angular-speed", factor: 1, base: "rpm", label: "rpm" },
    "rad/s": { dimension: "angular-speed", factor: 9.549296586, base: "rpm", label: "rad/s" },
    "ppm": { dimension: "ratio", factor: 0.0001, base: "%", label: "ppm" },
    "ppb": { dimension: "ratio", factor: 1e-7, base: "%", label: "ppb" },
    "dB": { dimension: "level", factor: 1, base: "dB", label: "dB" },
    "mm": { dimension: "length", factor: 0.001, base: "m", label: "mm" },
    "cm": { dimension: "length", factor: 0.01, base: "m", label: "cm" },
    "m": { dimension: "length", factor: 1, base: "m", label: "m" },
    "km": { dimension: "length", factor: 1000, base: "m", label: "km" },
    "USD": { dimension: "currency-usd", factor: 1, base: "USD", label: "USD" },
    "GBP": { dimension: "currency-gbp", factor: 1, base: "GBP", label: "GBP" },
    "count": { dimension: "count", factor: 1, base: "count", label: "count" },
    "": { dimension: "unknown", factor: 1, base: "", label: "" }
  };

  var ALIASES = {
    "w": "W", "kw": "kW", "mw": "MW", "gw": "GW",
    "wh": "Wh", "kwh": "kWh", "mwh": "MWh", "gwh": "GWh",
    "eur/mwh": "EUR/MWh", "eur/mw/h": "EUR/MWh", "euro/mwh": "EUR/MWh",
    "eur/kwh": "EUR/kWh", "ct/kwh": "ct/kWh", "usd/mwh": "USD/MWh",
    "percent": "%", "pct": "%", "pu": "p.u.", "p.u": "p.u.",
    "c": "°C", "degc": "°C", "°c": "°C", "kelvin": "K",
    "sec": "s", "seconds": "s", "minute": "min", "minutes": "min",
    "hour": "h", "hours": "h", "day": "d", "days": "d",
    "m/s": "m/s", "km/h": "km/h", "kg": "kg", "ton": "t", "tonne": "t",
    "t/mwh": "t/MWh", "kg/mwh": "kg/MWh", "m3": "m³", "m3/h": "m³/h", "m3/s": "m³/s", "l/s": "L/s", "l": "L", "ml": "mL",
    "hz": "Hz", "v": "V", "kv": "kV", "mv": "mV", "a": "A", "ma": "mA", "va": "VA", "kva": "kVA", "mva": "MVA",
    "pa": "Pa", "kpa": "kPa", "mpa": "MPa", "bar": "bar", "mbar": "mbar", "kg/s": "kg/s", "t/h": "t/h",
    "n": "N", "kn": "kN", "mj": "MJ", "kj": "kJ", "gj": "GJ", "rpm": "rpm", "rad/s": "rad/s",
    "ppm": "ppm", "ppb": "ppb", "db": "dB", "mm": "mm", "cm": "cm", "m": "m", "km": "km", "usd": "USD", "gbp": "GBP",
    "count": "count", "n": "count", "index": "count"
  };

  function normalizeUnit(raw) {
    var u = String(raw == null ? "" : raw).trim();
    if (!u) return "";
    if (UNITS[u]) return u;
    var lower = u.toLowerCase().replace(/\s+/g, "").replace(/^\[|\]$/g, "").replace(/^\(|\)$/g, "");
    if (ALIASES[lower]) return ALIASES[lower];
    if (UNITS[lower]) return lower;
    return u;
  }

  function unitInfo(raw) {
    var id = normalizeUnit(raw);
    var def = UNITS[id] || UNITS[""];
    return { id: id, dimension: def.dimension, factor: def.factor, base: def.base, label: def.label, offset: def.offset || 0 };
  }

  function sameDimension(a, b) {
    var x = unitInfo(a), y = unitInfo(b);
    return !!x.dimension && x.dimension === y.dimension && x.dimension !== "unknown";
  }

  function convert(value, from, to) {
    var v = Number(value);
    if (!isFinite(v)) return NaN;
    var a = unitInfo(from), b = unitInfo(to);
    if (!sameDimension(a.id, b.id)) return NaN;
    if (a.dimension === "temperature") return (v + a.offset) * a.factor / b.factor - b.offset;
    return v * a.factor / b.factor;
  }

  function canonicalUnit(raw) {
    var info = unitInfo(raw);
    return info.id || "";
  }

  function quantityKind(raw) {
    return unitInfo(raw).dimension;
  }

  function unitFromHeader(header) {
    var s = String(header == null ? "" : header).trim();
    var m = /[\[(]([^\])]+)[\])]\s*$/.exec(s);
    if (m) return normalizeUnit(m[1]);
    var tail = s.split(/[_\s.-]/).filter(Boolean).slice(-2).join("/");
    var candidates = [
      /(?:^|[_\s.-])(eur[\s_-]?mwh|usd[\s_-]?mwh|ct[\s_-]?kwh|t[\s_-]?mwh|kg[\s_-]?mwh)$/i,
      /(?:^|[_\s.-])(m3[\s_-]?[hs]|m³[\s_-]?[hs]|l[\s_-]?s|kg[\s_-]?s|t[\s_-]?h|km[\s_-]?h|m[\s_-]?s)$/i,
      /(?:^|[_\s.-])([kM]?var|MVA|kVA|VA|kV|mV|V|mA|A|Hz)$/i,
      /(?:^|[_\s.-])([kMG]?W(?:h)?|MJ|kJ|GJ)$/i,
      /(?:^|[_\s.-])(Pa|kPa|MPa|mbar|bar|ppm|ppb|rpm|kN|N|dB|mm|cm|km|m|ha|m2|m²)$/i,
      /(?:^|[_\s.-])(%|pct|percent|pu|USD|GBP|EUR)$/i
    ];
    for (var i = 0; i < candidates.length; i++) {
      m = candidates[i].exec(s);
      if (m) return normalizeUnit(m[1].replace(/_/g, "/"));
    }
    return "";
  }

  function baseName(header) {
    return String(header == null ? "" : header)
      .replace(/[\[(][^\])]+[\])]\s*$/, "")
      .replace(/[_\s.-](?:eur[_\s-]?mwh|usd[_\s-]?mwh|ct[_\s-]?kwh|kg[_\s-]?mwh|t[_\s-]?mwh|mwh|mw|kwh|kw|gwh|gw|pct|percent|pu|degc|°c|m3\/h|m³\/h|km\/h|m\/s|kv|mva)$/i, "")
      .trim();
  }

  function isTimeName(name) {
    return /^(t|time|timestamp|datetime|date|utc|ts|period|interval|valid_from|validfrom|valid_to|validto|start|starts|end|ends|observed_at|observedat|resulttime|result_time)$/i.test(String(name || "").trim());
  }

  function parseTime(value, opts) {
    opts = opts || {};
    if (value == null || value === "") return NaN;
    if (typeof value === "number") {
      if (!isFinite(value)) return NaN;
      if (value > 1e12) return value;
      if (value > 1e9) return value * 1000;
      return NaN;
    }
    var s = String(value).trim();
    if (!s) return NaN;
    if (/^\d{10}(\.\d+)?$/.test(s)) return Number(s) * 1000;
    if (/^\d{13}(\.\d+)?$/.test(s)) return Number(s);
    var iso = s;
    if (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}([ T]\d{2}:\d{2}(:\d{2})?(\.\d+)?)?$/.test(s)) {
      var q = s.split(/[ T]/), d = q[0].split(/[-/.]/);
      iso = d[0] + "-" + ("0" + d[1]).slice(-2) + "-" + ("0" + d[2]).slice(-2) + "T" + (q[1] || "00:00") + "Z";
    } else if (/^\d{2}[./-]\d{2}[./-]\d{4}([ T]\d{2}:\d{2})?$/.test(s)) {
      var p = s.split(/[ T]/), d = p[0].split(/[./-]/);
      iso = d[2] + "-" + d[1] + "-" + d[0] + (p[1] ? "T" + p[1] : "T00:00") + "Z";
    }
    var t = Date.parse(iso);
    if (!isFinite(t) && opts.local) t = Date.parse(s);
    return isFinite(t) ? t : NaN;
  }

  function formatTime(ms, opts) {
    opts = opts || {};
    if (!isFinite(ms)) return "—";
    var d = new Date(ms);
    if (opts.dateOnly) return d.toISOString().slice(0, 10);
    if (opts.short) return d.toISOString().slice(5, 16).replace("T", " ");
    return d.toISOString().replace(".000Z", "Z");
  }

  function dataset(spec) {
    spec = spec || {};
    var out = {
      schema: spec.schema || SCHEMA,
      id: String(spec.id || ("dataset-" + Date.now().toString(36))),
      title: spec.title || spec.id || "Dataset",
      description: spec.description || "",
      source: spec.source || {},
      temporal: spec.temporal || null,
      fields: Array.isArray(spec.fields) ? spec.fields.slice() : [],
      series: Array.isArray(spec.series) ? spec.series.slice() : [],
      provenance: spec.provenance || null,
      quality: spec.quality || null,
      stream: spec.stream || null,
      annotations: spec.annotations || {},
      raw: spec.raw || null
    };
    out.provenance = out.provenance || {};
    if (out.source.provider && !out.provenance.provider) out.provenance.provider = out.source.provider;
    if (out.source.url && !out.provenance.url) out.provenance.url = out.source.url;
    if (out.source.license && !out.provenance.license) out.provenance.license = out.source.license;
    if (out.source.attribution && !out.provenance.attribution) out.provenance.attribution = out.source.attribution;
    if (out.source.mode && !out.provenance.mode) out.provenance.mode = out.source.mode;
    return out;
  }

  function series(spec) {
    spec = spec || {};
    var unit = normalizeUnit(spec.unit || "");
    return {
      id: String(spec.id || spec.label || ("series-" + Date.now().toString(36))),
      label: spec.label || spec.id || "series",
      unit: unit,
      quantityKind: spec.quantityKind || quantityKind(unit),
      points: Array.isArray(spec.points) ? spec.points : null,
      data: Array.isArray(spec.data) ? spec.data : null,
      color: spec.color || null,
      field: spec.field || null,
      description: spec.description || ""
    };
  }

  function observation(t, value, opts) {
    opts = opts || {};
    var out = { t: t, v: value };
    if (opts.series != null) out.series = opts.series;
    if (opts.quality != null) out.q = opts.quality;
    if (opts.unit) out.unit = normalizeUnit(opts.unit);
    if (opts.source) out.source = opts.source;
    return out;
  }

  U.Ontology = {
    VERSION: "13.0",
    SCHEMA: SCHEMA,
    CONTEXT: CONTEXT,
    UNITS: UNITS,
    normalizeUnit: normalizeUnit,
    unitInfo: unitInfo,
    canonicalUnit: canonicalUnit,
    quantityKind: quantityKind,
    sameDimension: sameDimension,
    convert: convert,
    unitFromHeader: unitFromHeader,
    baseName: baseName,
    isTimeName: isTimeName,
    parseTime: parseTime,
    formatTime: formatTime,
    dataset: dataset,
    series: series,
    observation: observation
  };
})(typeof window !== "undefined" ? window : globalThis);

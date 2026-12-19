/* U3VE Nexus text front-end.
   Deterministic extraction of candidate quantities, equations, components and
   assumptions from a problem statement. It never creates a model by itself:
   the UI shows candidates and the user applies them to the typed graph.
   An optional LLM adapter can be plugged into `U.NexusExtract.llm`; its output
   must still pass the same deterministic checks. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var COMPONENTS = [
    { type: "Wind", words: ["wind", "offshore", "ветер", "ветро", "windpark", "windmolen"] },
    { type: "Solar", words: ["solar", "pv", "солнеч", "zonne", "zonnepaneel"] },
    { type: "Gas", words: ["gas", "газ", "gasturbine", "gascentrale"] },
    { type: "Load", words: ["load", "demand", "потреб", "нагруз", "vraag", "belasting"] },
    { type: "Battery", words: ["battery", "storage", "батаре", "накопит", "accu", "opslag"] },
    { type: "HeatPump", words: ["heat pump", "heatpump", "тепловой насос", "warmtepomp"] },
    { type: "HeatLoad", words: ["heat demand", "heat load", "тепловая нагруз", "warmtevraag"] },
    { type: "Interconnector", words: ["interconnector", "import", "интерконнектор", "импорт", "koppelverbinding"] },
    { type: "Line", words: ["line", "transmission", "линия", "lijn", "netlijn"] },
    { type: "Bus", words: ["bus", "node", "узел", "шина", "knooppunt"] }
  ];
  var UNIT_RE = /(?:[A-Za-z%°€$µ][A-Za-z0-9%°€$µ\/^*().-]*)/;
  function num(s) { return Number(String(s).replace(",", ".")); }
  function lower(s) { return String(s == null ? "" : s).toLowerCase(); }
  function clean(s) { return String(s == null ? "" : s).replace(/[−–—]/g, "-").replace(/[·×]/g, "*").replace(/÷/g, "/").trim(); }

  function extract(text, opts) {
    opts = opts || {};
    var src = String(text == null ? "" : text).replace(/^\uFEFF/, "");
    var lines = src.split(/\r?\n/), numbers = [], equations = [], assumptions = [], components = [], warnings = [];
    lines.forEach(function (raw, i) {
      var line = raw.trim();
      if (!line) return;
      // Quantities: name = 123 unit
      var re = /([A-Za-z_][A-Za-z0-9_]*)\s*(?:=|:)\s*(-?\d+(?:[.,]\d+)?)\s*([A-Za-z%°€$µ][A-Za-z0-9%°€$µ\/^*().-]*)?/g, m;
      while ((m = re.exec(line))) {
        var unit = (m[3] || "").replace(/[.,;:]+$/, "");
        var ok = !unit || U.NexusUnits.parse(unit).ok;
        numbers.push({
          name: m[1], value: num(m[2]), unit: ok ? unit : "",
          line: i + 1, confidence: ok ? 0.85 : 0.5,
          provenance: U.NexusIR.prov("text", "quantity", "line " + (i + 1), { line: i + 1 })
        });
        if (unit && !ok) warnings.push({ severity: "warn", code: "extract.unit", message: "Unknown unit '" + unit + "' on line " + (i + 1) + "." });
      }
      // Equations: a = expression, but not a bare numeric assignment.
      var eq = /^([^=<>!]+?)\s*=\s*([^=].*)$/.exec(line);
      if (eq) {
        var lhs = clean(eq[1]), rhs = clean(eq[2]);
        if (/^[A-Za-z_]\w*$/.test(lhs) && !/^-?\d+(?:[.,]\d+)?$/.test(rhs)) {
          equations.push({
            lhs: lhs, rhs: rhs, kind: "constitutive", unit: "", line: i + 1,
            confidence: 0.55, provenance: U.NexusIR.prov("text", "equation", "line " + (i + 1), { line: i + 1 })
          });
        }
      }
      // Assumptions.
      if (/\b(assume|assumption|предполож|aanname|gegeven)\b/i.test(line)) {
        assumptions.push({ text: line, line: i + 1, provenance: U.NexusIR.prov("text", "assumption", "line " + (i + 1), { line: i + 1 }) });
      }
    });
    // Components by keyword. Count occurrences and keep the first match per type.
    var low = lower(src);
    COMPONENTS.forEach(function (c) {
      var hits = c.words.filter(function (w) { return low.indexOf(w) >= 0; });
      if (hits.length) components.push({ type: c.type, words: hits, confidence: Math.min(0.9, 0.5 + hits.length * 0.1), provenance: U.NexusIR.prov("text", "component", c.type) });
    });
    // Free-standing numbers with units (for capacity hints).
    var nre = /(\d+(?:[.,]\d+)?)\s*(MW|GW|MWh|GWh|kW|kV|EUR\/MWh|tCO2\/MWh|%)\b/gi, nm;
    while ((nm = nre.exec(src))) {
      numbers.push({ name: "value" + numbers.length, value: num(nm[1]), unit: nm[2], line: null, confidence: 0.4, provenance: U.NexusIR.prov("text", "quantity", "number") });
    }
    // Optional LLM adapter: it may only add candidates; deterministic checks run later.
    if (typeof U.NexusExtract.llm === "function") {
      try {
        var extra = U.NexusExtract.llm(src, { components: COMPONENTS });
        if (extra && Array.isArray(extra.equations)) extra.equations.forEach(function (e) { if (e && e.lhs && e.rhs) equations.push(Object.assign({ confidence: 0.4, provenance: U.NexusIR.prov("llm", "equation", "adapter") }, e)); });
        if (extra && Array.isArray(extra.components)) extra.components.forEach(function (c) { if (c && c.type) components.push(Object.assign({ confidence: 0.4, provenance: U.NexusIR.prov("llm", "component", c.type) }, c)); });
      } catch (e) { warnings.push({ severity: "warn", code: "extract.llm", message: "LLM adapter failed: " + e.message }); }
    }
    return {
      ok: true, text: src, numbers: numbers, equations: equations, components: components,
      assumptions: assumptions, warnings: warnings,
      counts: { numbers: numbers.length, equations: equations.length, components: components.length, assumptions: assumptions.length }
    };
  }
  function apply(model, extraction) {
    var applied = { fragments: 0, skipped: 0 };
    (extraction.equations || []).forEach(function (e) {
      var exists = (model.fragments || []).some(function (f) { return f.lhs === e.lhs && f.rhs === e.rhs; });
      if (exists) { applied.skipped++; return; }
      U.NexusIR.addFragment(model, e);
      applied.fragments++;
    });
    return applied;
  }
  U.NexusExtract = { extract: extract, apply: apply, components: COMPONENTS, llm: null };
})(window);

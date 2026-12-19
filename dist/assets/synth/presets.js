/* U3VE synthesis presets.
   Presets are ordinary banks. The Atlas preset reads node metrics and the
   expressions of the node's model; it does not invent a second physics. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function symbol(name, role, value, min, max, unit, label, source) {
    return { role: role, value: value, min: min, max: max, unit: unit || "", label: label || name, source: source || "preset" };
  }
  function metricName(label) {
    return String(label || "metric").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "metric";
  }
  function atlasNode(nodeId) {
    if (!U.AtlasData) return null;
    return U.AtlasData.byId[nodeId] || U.AtlasData.byId[U.AtlasData.defaultNode] || null;
  }
  function energyBank(nodeId) {
    var node = atlasNode(nodeId);
    var model = node && U.Catalog ? (U.Catalog.byId[node.defaultModelId] || U.Catalog.byId[(node.modelIds || [])[0]]) : null;
    if (!model) model = U.Catalog && U.Catalog.byId["sim-energy-day"];
    if (!model) return null;
    var symbols = {
      t: symbol("t", "independent", 12, 0, 24, "h", "Time", "atlas")
    };
    Object.keys(model.params || {}).forEach(function (k) {
      var p = model.params[k];
      symbols[k] = symbol(k, "parameter", p.value, p.min, p.max, p.unit, p.label, "atlas");
    });
    (node && node.metrics || []).forEach(function (m) {
      var k = metricName(m.label);
      if (symbols[k]) return;
      symbols[k] = symbol(k, "constant", m.value, m.value, m.value, m.unit, m.label, "atlas");
    });
    var equations = [];
    Object.keys(model.exprs || {}).forEach(function (k, i) {
      equations.push({ id: "eq-" + k, lhs: k, rhs: model.exprs[k], source: "model:" + model.id, line: i + 1 });
    });
    // Shares are dimensionless even when the source model mixes p.u. and GW.
    if (equations.some(function (e) { return e.lhs === "gas"; }) && equations.some(function (e) { return e.lhs === "demand"; })) {
      equations.push({ id: "eq-reserve-share", lhs: "reserve_share", rhs: "gas/max(demand,1e-9)", source: "derived", unit: "p.u." });
    }
    var outputs = equations.map(function (e) { return e.lhs; });
    var z = outputs.indexOf("gas") >= 0 ? "gas" : (outputs.indexOf("reserve_share") >= 0 ? "reserve_share" : outputs[0]);
    return U.SynthesisBank.normalize({
      id: "atlas-" + (node ? node.id : "energy"),
      title: "Synthesis · " + (node ? node.label : "Energy node"),
      description: "Node metrics + " + model.title + " equations, assembled as one bank and solved over time × a selected parameter.",
      symbols: symbols, equations: equations,
      axes: { x: "t", y: "solarCap" in symbols ? "solarCap" : (Object.keys(symbols).filter(function (k) { return symbols[k].role === "parameter"; })[0] || "t"), z: z },
      provenance: { source: "Atlas", node: node ? node.id : null, model: model.id, provider: "U3VE" },
      options: { resolution: 42 }
    });
  }
  function algebraBank() {
    return U.SynthesisBank.fromText([
      "a in [-2, 2]",
      "b in [-2, 2]",
      "x + y = a",
      "x - y = b",
      "z = x^2 + y^2"
    ].join("\n"), { title: "Coupled linear system", description: "Two equations are solved for x and y; z is a derived output." });
  }
  function nonlinearBank() {
    return U.SynthesisBank.fromText([
      "r in [0.6, 2.2]",
      "d in [-1, 1]",
      "x^2 + y^2 = r^2",
      "x - y = d",
      "z = x*y"
    ].join("\n"), { title: "Nonlinear circle intersection", description: "A circle and a line are solved together; invalid branches become holes." });
  }
  function fiveBank() {
    return U.SynthesisBank.fromText([
      "a in [-2, 2]",
      "b in [-2, 2]",
      "c in [-2, 2]",
      "d in [-2, 2]",
      "e in [-2, 2]",
      "u = a + b",
      "v = c*d",
      "z = u + v + e"
    ].join("\n"), { title: "Five-variable projection bank", description: "A small bank for exercising the projection matrix: five axes, three outputs." });
  }
  function fragmentsBank() {
    return U.SynthesisBank.fromText([
      "demand = 0.55 + 0.25*sin(t/3)",
      "solar = solarCap*max(0, sin(pi*(t-6)/12))",
      "gas = max(0, demand - solar)",
      "co2 = gas*0.42",
      "t in [0, 24]",
      "solarCap in [0, 1.2]"
    ].join("\n"), { title: "Pasted fragments", description: "A minimal user fragment set: definitions, one independent axis and one parameter." });
  }

  function datasetBank() {
    return U.SynthesisBank.normalize({
      id: "dataset-interp",
      title: "Dataset interpolation",
      description: "A measured demand table is interpolated with interp() and scaled; no network, no hidden model.",
      symbols: {
        t: symbol("t", "independent", 12, 0, 24, "h", "Time", "dataset"),
        scale: symbol("scale", "parameter", 1, 0.5, 1.5, "p.u.", "Demand scale", "dataset")
      },
      equations: [
        { id: "eq-load", lhs: "load", rhs: 'interp("demand", t) * scale', source: "dataset:demand" },
        { id: "eq-reserve", lhs: "reserve", rhs: "max(0, 1.2 - load)", source: "derived" }
      ],
      datasets: [{
        id: "demand", title: "Measured demand",
        x: [0, 4, 8, 12, 16, 20, 24],
        series: [{ label: "demand", data: [0.55, 0.62, 0.78, 0.90, 0.82, 0.70, 0.58] }],
        source: "preset"
      }],
      axes: { x: "t", y: "scale", z: "load" }
    });
  }

  var PRESETS = [
    { id: "atlas-energy", label: "Atlas energy node", description: "Node metrics + sim-energy-day expressions", build: energyBank },
    { id: "algebra", label: "Coupled linear system", description: "x+y=a, x−y=b, z=x²+y²", build: algebraBank },
    { id: "nonlinear", label: "Nonlinear intersection", description: "circle ∩ line, solved with Newton", build: nonlinearBank },
    { id: "five", label: "Five-variable projection bank", description: "Exercise every axis pair and output", build: fiveBank },
    { id: "fragments", label: "Pasted fragments", description: "Definitions from a loose text fragment set", build: fragmentsBank },
    { id: "dataset", label: "Dataset interpolation", description: "interp() over a measured table, then scale", build: datasetBank }
  ];

  function get(id, nodeId) {
    var p = PRESETS.filter(function (x) { return x.id === id; })[0] || PRESETS[0];
    try { return p.build(nodeId || (U.AtlasData && U.AtlasData.defaultNode)); }
    catch (e) { return null; }
  }

  function installDemo() {
    if (!U.Catalog || !U.Synthesis) return null;
    var id = "synth-energy-demo";
    if (U.Catalog.byId[id]) return U.Catalog.byId[id];
    var bank = energyBank(U.AtlasData ? U.AtlasData.defaultNode : null);
    if (!bank) return null;
    var model = U.Synthesis.toModel(bank, { id: id, title: "Synthesis · Rotterdam energy bank", node: "lab", resolution: 36 });
    model.description = "A solved equation bank: Atlas node metrics + energy scenario expressions. Change time and solar capacity, then read gas or reserve share.";
    model.sources = ["U3VE synthesis preset", "Atlas EH3", "sim-energy-day"];
    U.Catalog.register(model);
    return U.Catalog.byId[id];
  }

  U.SynthesisPresets = { presets: PRESETS, get: get, energyBank: energyBank, algebraBank: algebraBank, nonlinearBank: nonlinearBank, fiveBank: fiveBank, fragmentsBank: fragmentsBank, datasetBank: datasetBank, installDemo: installDemo };
  installDemo();
})(window);

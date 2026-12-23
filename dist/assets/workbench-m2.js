/* v30.2 Workbench M2 helpers: layer text, component templates, VPP objectives,
   Atlas forks and the Solver bank adapter. Pure functions; the shell owns DOM. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function arr(v) { return Array.isArray(v) ? v : []; }
  function sanitize(id) {
    var s = String(id == null ? "" : id).replace(/[^A-Za-z0-9_]/g, "_");
    if (!s || /^[0-9]/.test(s)) s = "c_" + s;
    return s;
  }
  function cleanTitle(s) { return String(s == null ? "" : s).trim().replace(/\s+/g, " "); }

  function parseFragments(text, layerId, start) {
    var fragments = [], errors = [];
    String(text == null ? "" : text).split(/\r?\n/).forEach(function (raw, i) {
      var line = raw.trim();
      if (!line || /^#|^\/\//.test(line)) return;
      var m = /^([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[([^\]]+)\])?\s*=\s*(.+)$/.exec(line);
      if (!m) {
        errors.push({ line: i + 1, text: line, code: "IMPORT-INVALID", why: "left side must be a simple symbol (optionally [unit]) and right side must be non-empty" });
        return;
      }
      var lhs = m[1], unit = String(m[2] || "").trim(), rhs = m[3].trim();
      if (!rhs || rhs.charAt(0) === "=") {
        errors.push({ line: i + 1, text: line, code: "IMPORT-INVALID", why: "left side must be a simple symbol (optionally [unit]) and right side must be non-empty" });
        return;
      }
      fragments.push({ id: "eq-" + layerId + "-" + ((start || 0) + fragments.length + 1), kind: "equation", lhs: lhs, rhs: rhs, unit: unit });
    });
    return { fragments: fragments, errors: errors };
  }

  function nextLayerId(project) {
    var max = 0;
    arr(project && project.layers).forEach(function (l) {
      var m = /^L(\d+)$/.exec(String(l.id || ""));
      if (m) max = Math.max(max, Number(m[1]));
    });
    return "L" + (max + 1);
  }

  function uniqueTitle(existing, base) {
    var titles = {};
    arr(existing).forEach(function (x) { titles[cleanTitle(x && x.title || x)] = 1; });
    var stem = cleanTitle(base) || "Firm node";
    if (!titles[stem]) return stem;
    var root = stem.replace(/\s+#\d+$/, "");
    for (var n = 2; n < 1000; n++) {
      var candidate = root + " #" + n;
      if (!titles[candidate]) return candidate;
    }
    return root + " #" + Date.now();
  }

  function atlasNodes() {
    var nodes = U.AtlasData && arr(U.AtlasData.nodes) ? U.AtlasData.nodes.slice() : [];
    return nodes.map(function (n) {
      var path = U.AtlasData && U.AtlasData.pathOf ? U.AtlasData.pathOf(n.id).map(function (x) { return x.label; }) : [];
      return { id: n.id, label: n.label, type: n.type, path: path, node: n };
    }).sort(function (a, b) { return (a.path.join("/") + a.label).localeCompare(b.path.join("/") + b.label); });
  }

  function atlasSnapshot(node) {
    var text = [node && node.defaultModelId].concat(arr(node && node.modelIds), arr(node && node.tags)).join(" ").toLowerCase();
    var presets = U.NexusPresets;
    if (!presets) return null;
    if (/heat|district/.test(text)) return presets.get("heat-node");
    if (/storage|battery|buffer/.test(text)) return presets.get("microgrid");
    if (/mobility|fleet|ev/.test(text)) return presets.get("microgrid");
    return presets.get("nl-2030");
  }

  function atlasTitle(node, at) {
    var day = String(at || new Date().toISOString()).slice(0, 10);
    return cleanTitle((node && node.label || "Firm node") + " " + day);
  }

  function findBus(ir, type) {
    var components = arr(ir && ir.components);
    var busType = type === "heat" ? "HeatBus" : type === "fuel" ? "FuelBus" : "Bus";
    var buses = components.filter(function (c) { return c && c.type === busType; });
    if (type === "electrical") return buses.filter(function (c) { return Number(c.params && c.params.slack) >= 0.5; })[0] || buses[0] || null;
    return buses[0] || null;
  }

  function componentTemplate(type, ir, componentId) {
    var ops = [], notes = [];
    var id = componentId || (type + "-1");
    var bus = findBus(ir, "electrical");
    var heatBus = findBus(ir, "heat");
    var port = { Battery: "p", Gas: "p", Solar: "p", Wind: "p", Load: "p", Interconnector: "p", HeatPump: "p", HeatLoad: "q" }[type];
    if (port && bus) {
      ops.push({ op: "add", kind: "connection", payload: { id: id + "-bus", from: { component: id, port: port }, to: { component: bus.id, port: "bus" } } });
    } else if (port && !bus) {
      notes.push("No electrical bus: add one or declare the missing input.");
    }
    if (type === "HeatPump" && heatBus) {
      ops.push({ op: "add", kind: "connection", payload: { id: id + "-heat", from: { component: id, port: "q" }, to: { component: heatBus.id, port: "bus" } } });
    }
    if (type === "HeatLoad" && !heatBus) notes.push("No heat bus: add one or declare the missing input.");
    if (type === "Line") {
      var buses = arr(ir && ir.components).filter(function (c) { return c && c.type === "Bus"; });
      if (buses[0] && buses[1]) {
        ops.push({ op: "add", kind: "connection", payload: { id: id + "-a", from: { component: id, port: "a" }, to: { component: buses[0].id, port: "bus" } } });
        ops.push({ op: "add", kind: "connection", payload: { id: id + "-b", from: { component: id, port: "b" }, to: { component: buses[1].id, port: "bus" } } });
      } else notes.push("A line needs two electrical buses.");
    }
    return { ops: ops, notes: notes };
  }

  function componentExpr(comp, local) { return sanitize(comp && comp.id) + "_" + local; }
  function sum(list) { return list.filter(Boolean).join(" + ") || "0"; }

  function aggregateObjective(ir, preset, custom) {
    var text = String(custom == null ? "" : custom).trim();
    if (preset === "custom") return { expression: text || "0", label: "custom" };
    var objectives = arr(ir && ir.fragments).filter(function (f) { return f.kind === "objective" && (f.rhs || f.lhs); });
    var components = arr(ir && ir.components);
    if (preset === "min_total_cost") {
      var costs = components.filter(function (c) { return c && c.params && isFinite(Number(c.params.cost)); }).map(function (c) {
        return "(" + componentExpr(c, "p") + " * " + componentExpr(c, "cost") + ")";
      });
      if (costs.length) return { expression: sum(costs), label: "total cost" };
      if (objectives.length) return { expression: sum(objectives.map(function (f) { return "(" + (f.rhs || f.lhs) + ")"; })), label: "child objectives" };
      return { expression: sum(components.filter(function (c) { return c && /Gas|Interconnector|Load/.test(c.type || ""); }).map(function (c) { return componentExpr(c, "p"); })), label: "dispatch proxy" };
    }
    if (preset === "min_total_co2") {
      var co2 = components.filter(function (c) { return c && c.params && isFinite(Number(c.params.co2_intensity)); }).map(function (c) {
        return "(" + componentExpr(c, "p") + " * " + componentExpr(c, "co2_intensity") + ")";
      });
      if (co2.length) return { expression: sum(co2), label: "total CO2" };
      if (objectives.length) return { expression: sum(objectives.map(function (f) { return "(" + (f.rhs || f.lhs) + ")"; })), label: "child objectives" };
      return { expression: "0", label: "total CO2" };
    }
    if (preset === "min_grid_import") {
      var links = components.filter(function (c) { return c && c.type === "Interconnector"; }).map(function (c) { return componentExpr(c, "p"); });
      return { expression: sum(links), label: "grid import" };
    }
    if (objectives.length) return { expression: sum(objectives.map(function (f) { return "(" + (f.rhs || f.lhs) + ")"; })), label: "child objectives" };
    return { expression: "0", label: preset || "objective" };
  }

  function layerBadge(id, layer) {
    var key = String(id || "");
    if (/^L\d+$/.test(key)) return key;
    var fidelity = String(layer && layer.fidelity || "");
    return /^L\d+$/.test(fidelity) ? fidelity : "L1";
  }

  function modeForGate(gate) {
    var system = gate && gate.system || {};
    var ir = gate && gate.materialized && gate.materialized.ir || {};
    var states = arr(system.states);
    var options = ir.options || {};
    var problem = gate && gate.route && gate.route.problem;
    if (problem && problem.objective) return "optimize";
    if (states.length && isFinite(Number(options.t0)) && isFinite(Number(options.t1)) && Number(options.t1) > Number(options.t0)) return "simulate";
    return "solve";
  }

  function datasetMeans(ir) {
    var means = {};
    arr(ir && ir.datasets).forEach(function (d) {
      var series = d && arr(d.series)[0];
      var values = arr(series && series.data).map(Number).filter(isFinite);
      if (d && d.id && values.length) means[d.id] = values.reduce(function (a, b) { return a + b; }, 0) / values.length;
    });
    return means;
  }

  function resolveInterp(rhs, lhs, system, ir, fallbacks) {
    var symbols = system && system.symbols || {};
    var sym = symbols[lhs] || {};
    var component = arr(ir && ir.components).filter(function (c) { return c && c.id === sym.component; })[0];
    var type = component && component.type;
    var means = datasetMeans(ir);
    return String(rhs == null ? "" : rhs).replace(/interp\s*\(\s*["']([^"']+)["']\s*,\s*[^)]+\)/g, function (match, dataset) {
      if ((type === "Wind" || type === "Solar") && sym.component) {
        var cf = sym.component + "_cf";
        if (symbols[cf]) {
          fallbacks.push({ dataset: dataset, equation: lhs, replacement: cf, reason: "capacity-factor fallback" });
          return cf;
        }
      }
      if (isFinite(Number(means[dataset]))) {
        var value = Number(Number(means[dataset]).toPrecision(12));
        fallbacks.push({ dataset: dataset, equation: lhs, replacement: String(value), reason: "dataset mean fallback" });
        return String(value);
      }
      fallbacks.push({ dataset: dataset, equation: lhs, replacement: "0", reason: "missing dataset" });
      return "0";
    });
  }

  function bankFromGate(gate, opts) {
    var system = gate && gate.system;
    if (!system) return null;
    opts = typeof opts === "string" ? { mode: opts } : (opts || {});
    var mode = opts.mode || modeForGate(gate);
    var ir = gate.materialized && gate.materialized.ir || {};
    var states = arr(system.states).map(function (s) { return Object.assign({}, s); });
    var byDerivative = {};
    states.forEach(function (s) { byDerivative[s.derivative] = s; });
    var symbols = {};
    Object.keys(system.symbols || {}).forEach(function (k) {
      var s = system.symbols[k] || {};
      symbols[k] = { role: s.role, unit: s.unit, value: s.value, min: s.min, max: s.max, kind: s.kind, label: s.label };
    });
    var fallbacks = [];
    var equations = arr(system.equations).map(function (e) {
      var row = { id: e.id, lhs: e.lhs, rhs: resolveInterp(e.rhs, e.lhs, system, ir, fallbacks) };
      var state = mode === "simulate" ? byDerivative[e.lhs] : null;
      if (state) row.lhs = "d" + state.id + "/dt";
      return row;
    });
    if (mode !== "simulate") {
      states.forEach(function (s) {
        var initial = s.initialSymbol && symbols[s.initialSymbol] ? s.initialSymbol : String(s.initial);
        equations.push({ id: "eq_closure_" + s.id, lhs: s.id, rhs: initial + " + " + s.derivative + " * dt" });
      });
    }
    var problem = gate.route && gate.route.problem || null;
    var options = ir.options || {};
    return {
      schema: "u3ve.bank/1.2",
      symbols: symbols,
      equations: equations,
      constraints: arr(system.constraints).map(function (c) { return { id: c.id, lhs: c.lhs, op: c.op, rhs: c.rhs }; }),
      objective: problem && problem.objective || null,
      objectiveSense: "min",
      interface: arr(gate.materialized && gate.materialized.interface),
      ode: mode === "simulate" ? { states: states } : null,
      meta: { source: "workbench", stateHash: gate.stateHash || null, mode: mode,
        time: { t0: Number(options.t0 || 0), t1: Number(options.t1 || 0), dt: Number(options.dt || 1) },
        interpFallbacks: fallbacks,
        ports: arr(gate.materialized && gate.materialized.interface).map(function (p) { return { id: p.id, unit: p.unit, role: p.role, mapsTo: p.mapsTo }; }) }
    };
  }

  U.WorkbenchM2 = {
    parseFragments: parseFragments, nextLayerId: nextLayerId, uniqueTitle: uniqueTitle,
    layerBadge: layerBadge, modeForGate: modeForGate, datasetMeans: datasetMeans,
    atlasNodes: atlasNodes, atlasSnapshot: atlasSnapshot, atlasTitle: atlasTitle,
    componentTemplate: componentTemplate, aggregateObjective: aggregateObjective, bankFromGate: bankFromGate
  };
})(typeof window !== "undefined" ? window : globalThis);

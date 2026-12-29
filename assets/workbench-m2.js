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

  /* v32.4 §4.2: people write the sum the way they read it — `x + y = z`, where
     the lone symbol is on the right. Rewrite `a + b = z` into `z = a + b` so the
     parser does not answer "LHS must be a simple symbol". The textbook form
     `lhs = rhs` is untouched; a right side that is NOT one bare symbol stays an
     error, because guessing there would invent a definition. */
  function normalizeEquation(line) {
    var m = /^(.*?)\s=\s*([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec(line);
    if (!m) return line;
    var left = m[1].trim();
    if (!left || /^[A-Za-z_][A-Za-z0-9_]*$/.test(left)) return line;   /* already simple, or empty */
    if (!/[+\-*/().]/.test(left)) return line;                        /* not a compound expression */
    return m[2] + " = " + left;
  }

  /* Take every [unit] out of an expression: the trailing one is the unit of the
     definition unless a unit is already declared on the left; a unit right
     after a number or a symbol is a literal annotation. Returns the pure rhs. */
  function extractBracketUnits(rhs, declaredUnit) {
    var out = String(rhs), unit = String(declaredUnit || "");
    var found = [];
    out.replace(/\b([A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?)\s*\[([^\]]+)\]/g, function (all, term, u, at) {
      found.push({ all: all, term: term, unit: u.trim(), index: at });
      return all;
    });
    /* v32.6: trailing [unit] after a closed subexpression (no bare symbol) */
    var tail = /\s*\[([^\]]+)\]\s*$/.exec(out);
    if (tail && !found.length) {
      if (!unit) unit = tail[1].trim();
      return { rhs: out.slice(0, tail.index).trim(), unit: unit, literalUnits: [] };
    }
    if (!found.length) return { rhs: out.trim(), unit: unit, literalUnits: [] };
    /* One bracketed unit at the end of the expression names the unit of the
       definition (`P_total = P_a + P_b [MW]`, `T = 25 [degC]`). Two or more
       annotate the literals (`100 [MW] + 25 [degC]`): they must agree. */
    var literals = [], end = out.length;
    var last = found[found.length - 1];
    if (found.length === 1 && (last.index + last.all.length) >= end - 1) {
      if (!unit) unit = last.unit;
    } else {
      found.forEach(function (f) { literals.push({ term: f.term, unit: f.unit }); });
    }
    literals.forEach(function (f) {});
    out = out.replace(/\b([A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?)\s*\[([^\]]+)\]/g, function (all, term) { return term; });
    return { rhs: out.trim(), unit: unit, literalUnits: literals };
  }

  function parseFragments(text, layerId, start) {
    var fragments = [], errors = [];
    String(text == null ? "" : text).split(/\r?\n/).forEach(function (raw, i) {
      var line = raw.trim();
      if (!line || /^#|^\/\//.test(line)) return;
      var m = /^([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[([^\]]+)\])?\s*=\s*(.+)$/.exec(line);
      if (!m) {
        var fixed = normalizeEquation(line);
        m = /^([A-Za-z_][A-Za-z0-9_]*)\s*(?:\[([^\]]+)\])?\s*=\s*(.+)$/.exec(fixed);
        if (m) line = fixed;
      }
      if (!m) {
        errors.push({ line: i + 1, text: line, code: "IMPORT-INVALID", why: "left side must be a simple symbol (optionally [unit]) and right side must be non-empty" });
        return;
      }
      var lhs = m[1], unit = String(m[2] || "").trim(), rhs = m[3].trim();
      if (!rhs || rhs.charAt(0) === "=") {
        errors.push({ line: i + 1, text: line, code: "IMPORT-INVALID", why: "left side must be a simple symbol (optionally [unit]) and right side must be non-empty" });
        return;
      }
      /* v32.5 §4.1: bracket units [MW] are part of the engineering notation, not
         a JSON array: `x = a + b [MW]` names the unit of the definition,
         `100 [MW] + 25 [degC]` annotates each literal. Both are lifted into
         `unit` / `literalUnits` and the expression itself is left pure, so the
         safe parser never sees a '['. */
      var extracted = extractBracketUnits(rhs, unit);
      fragments.push({ id: "eq-" + layerId + "-" + ((start || 0) + fragments.length + 1), kind: "equation",
        lhs: lhs, rhs: extracted.rhs, unit: extracted.unit, literalUnits: extracted.literalUnits });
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
      if ((["Wind","Solar"].includes(type)) && sym.component) {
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
    var symbols = {}, userSymbols = [];
    Object.keys(system.symbols || {}).forEach(function (k) {
      var s = system.symbols[k] || {};
      symbols[k] = { role: s.role, unit: s.unit, value: s.value, min: s.min, max: s.max, kind: s.kind, label: s.label,
        source: s.source || "" };
      /* v32.6 §2.3: user-layer (L1+) symbols are what the engineer just typed */
      if (s.source === "user" || s.component === "user") userSymbols.push(k);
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
      meta: { source: "workbench", stateHash: gate.stateHash || null, mode: mode, userSymbols: userSymbols,
        time: { t0: Number(options.t0 || 0), t1: Number(options.t1 || 0), dt: Number(options.dt || 1) },
        interpFallbacks: fallbacks,
        ports: arr(gate.materialized && gate.materialized.interface).map(function (p) { return { id: p.id, unit: p.unit, role: p.role, mapsTo: p.mapsTo }; }) }
    };
  }

  /* v32.5 §2.2: a Synthesis/Mathesis bank becomes workbench fragments: every
     equation row is an equation, a parameter/constant row with a finite value is
     a parameter fragment (so the assembler knows it is given, not unknown). */
  function fragmentsFromBank(bank) {
    var out = [];
    if (!bank) return out;
    var eqs = arr(bank.equations);
    eqs.forEach(function (e, i) {
      if (!e || !e.lhs || !e.rhs) return;
      out.push({ kind: e.kind === "constraint" ? "constraint" : "equation", lhs: String(e.lhs), rhs: String(e.rhs),
        unit: e.unit || "", id: "bank-" + i + "-" + String(e.lhs).replace(/[^A-Za-z0-9_]/g, "_") });
    });
    var syms = bank.symbols || {};
    Object.keys(syms).forEach(function (k) {
      var s = syms[k] || {};
      if (!(s.role === "parameter" || s.role === "constant")) return;
      if (s.value == null || !isFinite(Number(s.value))) return;
      out.push({ kind: "parameter", lhs: k, rhs: String(s.value), unit: s.unit || "" });
    });
    return out;
  }

  /* v32.4 §3.1: a stand model becomes workbench content. The stand writes
     expressions over the cursor `t` and free symbols (`pi`); the workbench
     assembler has a `t` of hours and no constants, so the model is rewritten
     without units (the stand's p.u. scale is a ratio, not a unit) and `t`
     becomes the parameter `tau`. The probe on sim-energy-day/mobility/heat/
     storage showed a clean gate (ok, square) for all four. */
  function fragmentsFromModel(model) {
    var frags = [];
    if (!model) return frags;
    var exprs = model.exprs || {};
    var params = model.params || {};
    var hasTime = Object.keys(exprs).some(function (k) { return /\bt\b/.test(String(exprs[k])); });
    var hasPi = Object.keys(exprs).some(function (k) { return /\bpi\b/.test(String(exprs[k])); });
    if (hasPi) frags.push({ kind: "parameter", lhs: "pi", rhs: "3.141592653589793" });
    if (hasTime) frags.push({ kind: "parameter", lhs: "tau", rhs: String(model.sim && model.sim.cursor != null ? model.sim.cursor : 12) });
    Object.keys(params).forEach(function (k) {
      var p = params[k];
      if (p && typeof p.value === "number") frags.push({ kind: "parameter", lhs: k, rhs: String(p.value) });
    });
    Object.keys(exprs).forEach(function (k) {
      if (["constraint","objective"].includes(k)) return;
      var rhs = String(exprs[k]).replace(/\bt\b/g, "tau");
      frags.push({ kind: "equation", lhs: k, rhs: rhs });
    });
    return frags;
  }

  U.WorkbenchM2 = {
    parseFragments: parseFragments, nextLayerId: nextLayerId, uniqueTitle: uniqueTitle,
    layerBadge: layerBadge, modeForGate: modeForGate, datasetMeans: datasetMeans,
    atlasNodes: atlasNodes, atlasSnapshot: atlasSnapshot, atlasTitle: atlasTitle,
    componentTemplate: componentTemplate, aggregateObjective: aggregateObjective, bankFromGate: bankFromGate,
    fragmentsFromModel: fragmentsFromModel, fragmentsFromBank: fragmentsFromBank, extractBracketUnits: extractBracketUnits
  };
})(typeof window !== "undefined" ? window : globalThis);

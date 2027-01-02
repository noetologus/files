/* IRMI P0.1 — deterministic runner.
   P0.1 deliberately has a small numeric core. U3VE remains the heavy executor;
   this runner is the reference contract and the demo runner, not a replacement
   for SolverCore. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var IRMI = U.IRMI = U.IRMI || {};
  var C = IRMI.contracts, Units = IRMI.units;

  function arr(v) { return Array.isArray(v) ? v : []; }
  function num(v) { return typeof v === "number" && isFinite(v); }
  function key(model, port) { return model + "." + port; }
  function getInput(inputs, model, port) {
    if (Object.prototype.hasOwnProperty.call(inputs, key(model, port))) return { found: true, value: inputs[key(model, port)] };
    if (Object.prototype.hasOwnProperty.call(inputs, port)) return { found: true, value: inputs[port] };
    return { found: false, value: null };
  }
  function implementation(id, registry) {
    var m = arr(registry).filter(function (x) { return x.id === id; })[0];
    return (m && m.meta && m.meta.implementation) || "";
  }
  function compute(impl, inputs) {
    if (impl === "network.flow") {
      var demand = inputs.demand, capacity = inputs.capacity;
      if (!num(demand) || !num(capacity)) throw new Error("network.flow needs numeric demand and capacity");
      var served = Math.min(demand, capacity);
      return { served: served, unserved: demand - served, constraint: capacity };
    }
    if (impl === "thermal.lumped") {
      var p = inputs.electrical_power, ambient = inputs.ambient_temp;
      if (!num(p) || !num(ambient)) throw new Error("thermal.lumped needs electrical_power and ambient_temp");
      return { hotspot_temp: ambient + 5 + 0.02 * p, heat_loss: 0.03 * p };
    }
    if (impl === "storage.power") {
      var duration = inputs.duration, power = inputs.power;
      if (!num(duration) || !num(power)) throw new Error("storage.power needs power and duration");
      return { power_out: power, energy: power * duration };
    }
    if (impl === "economics.cost") {
      var servedE = inputs.served, price = inputs.price;
      if (!num(servedE) || !num(price)) throw new Error("economics.cost needs served and price");
      var cost = servedE * price;
      return { cost: cost, objective: cost };
    }
    if (impl === "degradation.a") {
      var temp = inputs.hotspot_temp;
      if (!num(temp)) throw new Error("degradation.a needs hotspot_temp");
      return { health: Math.exp(-Math.max(0, temp - 25) / 40) };
    }
    if (impl === "degradation.b") {
      var cycles = inputs.cycles;
      if (!num(cycles)) throw new Error("degradation.b needs cycles");
      return { health: Math.exp(-cycles / 5000) };
    }
    if (impl === "optimization.reference") return { plan: 1 };
    throw new Error("no implementation for " + impl);
  }
  function convertEdge(edge, value, plan, specs) {
    if (edge.adapter) {
      var ids = String(edge.adapter).split(" -> ");
      var adapter = arr(IRMI.registry.ADAPTERS).filter(function (a) { return ids.indexOf(a.id + "@" + a.version) >= 0; })[0];
      if (!adapter) {
        var old = arr(adaptersFromPlan(plan)).filter(function (a) { return ids.indexOf(a.id + "@" + a.version) >= 0; })[0];
        if (!old) throw new Error("adapter not found: " + edge.adapter);
        adapter = old;
      }
      return C.applyMap(adapter.map, value, adapter.func_ref);
    }
    var from = specOf(edge.from.model, edge.from.port, specs), to = specOf(edge.to.model, edge.to.port, specs);
    if (from && to && from.unit !== to.unit) return Units.convert(value, from.unit, to.unit);
    return value;
  }
  function adaptersFromPlan(plan) { return arr(plan.adapters); }
  function specOf(modelId, portName, specs) {
    var m = arr(specs).filter(function (x) { return x.id === modelId; })[0];
    return m ? arr(m.ports).filter(function (p) { return p.name === portName; })[0] : null;
  }
  function execute(plan, inputs, opts) {
    opts = opts || {};
    inputs = inputs || {};
    var specs = opts.models || IRMI.registry.MODELS;
    var diagnostics = [], unresolved = C.clone(arr(plan.unresolved)), results = [], residuals = [];
    if (!plan || !plan.hash) return finish(plan, inputs, [], [], [{ code: "E-PLAN", message: "BuildPlan is absent" }], "FAILED", opts);
    if (plan.partial) {
      diagnostics.push({ code: "PLAN-PARTIAL", severity: "warn", message: "BuildPlan has blocking unresolved entries; no numeric execution was attempted" });
      return finish(plan, inputs, results, residuals, unresolved, "INCONCLUSIVE", opts, diagnostics);
    }
    var values = Object.create(null), order = arr(plan.models).map(function (m) { return m.id; });
    order.forEach(function (modelId) {
      var model = specs.filter(function (m) { return m.id === modelId; })[0];
      if (!model) { diagnostics.push({ code: "MODEL-MISSING", severity: "error", message: "No ModelSpec for " + modelId }); return; }
      var inVals = {};
      arr(model.ports).filter(function (p) { return p.direction === "IN"; }).forEach(function (p) {
        var direct = getInput(inputs, model.id, p.name);
        if (direct.found) { inVals[p.name] = direct.value; return; }
        var edge = arr(plan.edges).filter(function (e) { return e.to.model === model.id && e.to.port === p.name; })[0];
        if (edge) {
          var source = values[key(edge.from.model, edge.from.port)];
          if (source == null) { diagnostics.push({ code: "PATH-NOT-READY", severity: "error", message: "No value for " + key(edge.from.model, edge.from.port) }); return; }
          try { inVals[p.name] = convertEdge(edge, source.value, plan, specs); }
          catch (e) { diagnostics.push({ code: "UNIT-MISMATCH", severity: "error", message: e.message }); }
        }
      });
      var missing = arr(model.solver_req.required_inputs).filter(function (n) { return !(n in inVals); });
      if (missing.length) {
        unresolved.push({ type: "MISSING_PARAM", locus: model.id + "." + missing[0], next_action: "REQUEST_PARAMETER",
          description: "Required input " + missing.join(", ") + " is unavailable; no zero was substituted", blocking: true, source_refs: [model.id], status: "OPEN" });
        diagnostics.push({ code: "MISSING_PARAM", severity: "error", message: model.id + " missing " + missing.join(", ") });
        return;
      }
      var out;
      try { out = compute(implementation(model.id, specs), inVals); }
      catch (e) { diagnostics.push({ code: "RUN-FAILED", severity: "error", message: model.id + ": " + e.message }); return; }
      Object.keys(out).forEach(function (name) {
        var p = specOf(model.id, name, specs);
        values[key(model.id, name)] = { value: out[name], unit: p ? p.unit : "1" };
        results.push({ model: model.id, port: name, value: out[name], unit: p ? p.unit : "1" });
      });
    });
    var conflicts = detectConflicts(plan, specs, values);
    conflicts.forEach(function (c) { unresolved.push(c); });
    var verdict = diagnostics.some(function (d) { return d.severity === "error"; }) ? "FAILED" : conflicts.length ? "INCONCLUSIVE" : "COMPLETED";
    return finish(plan, inputs, results, residuals, unresolved, verdict, opts, diagnostics, conflicts);
  }
  function detectConflicts(plan, specs, values) {
    var groups = Object.create(null);
    arr(plan.models).forEach(function (m) {
      var spec = specs.filter(function (x) { return x.id === m.id; })[0];
      if (!spec) return;
      arr(spec.ports).filter(function (p) { return p.direction === "OUT" && p.sem_type !== "irmi:Plan"; }).forEach(function (p) {
        var v = values[key(m.id, p.name)];
        if (v) (groups[p.sem_type] = groups[p.sem_type] || []).push({ model: m.id, port: p.name, value: v.value });
      });
    });
    var out = [];
    Object.keys(groups).forEach(function (sem) {
      var g = groups[sem];
      if (g.length < 2) return;
      var vals = g.map(function (x) { return x.value; });
      var spread = Math.max.apply(null, vals) - Math.min.apply(null, vals);
      if (spread > 0.05) out.push({ type: "MODEL_UNIDENTIFIABLE", locus: "compare:" + sem, next_action: "RESOLVE_CONFLICT",
        description: "Conflicting " + sem + " predictions differ by " + spread.toFixed(6) + "; both retained, not averaged",
        blocking: true, source_refs: g.map(function (x) { return x.model; }), status: "OPEN", conflict: g });
    });
    return out;
  }
  function finish(plan, inputs, results, residuals, unresolved, verdict, opts, diagnostics, conflicts) {
    var record = { schema: "irmi.run-record/1.0", plan_hash: plan && plan.hash || "",
      stand_run_id: "irmi:run:" + (opts.runId || (plan && plan.hash ? plan.hash.slice(7, 19) : "none")),
      inputs_hash: C.digest(inputs), results: results, residuals: residuals,
      verdict: verdict, unresolved: arr(unresolved), conflicts: arr(conflicts),
      diagnostics: arr(diagnostics), solver: { engine: "irmi.deterministic", version: IRMI.VERSION, seed: opts.seed == null ? null : opts.seed },
      formal: plan && plan.formal ? plan.formal : null, at: opts.at || "" };
    var v = C.validateRunRecord(record);
    if (!v.ok) record.diagnostics.push({ code: "E-RUN", severity: "error", message: "RunRecord contract failed" });
    return record;
  }
  function replay(plan, record, opts) {
    var again = execute(plan, (opts && opts.inputs) || {}, opts);
    var sameHash = again.inputs_hash === record.inputs_hash;
    var samePlan = again.plan_hash === record.plan_hash;
    var sameResults = C.digest(again.results) === C.digest(record.results);
    return { ok: sameHash && samePlan && sameResults, sameHash: sameHash, samePlan: samePlan, sameResults: sameResults, run: again };
  }
  IRMI.runner = { execute: execute, replay: replay, compute: compute };
})(typeof window !== "undefined" ? window : globalThis);

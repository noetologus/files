/* IRMI P0.1 — typed Model Linker.
   Compatibility is computed for one concrete build; no pair matrix is stored.
   The linker never substitutes a missing value and never declares a blocked
   composition valid. Every refusal becomes an unresolved-ledger entry. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var IRMI = U.IRMI = U.IRMI || {};
  var C = IRMI.contracts, Units = IRMI.units;

  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function lane(modelId, port) { return modelId + "." + port; }
  function ledger(type, locus, action, description, blocking, refs) {
    return { type: type, locus: locus, next_action: action, description: description,
      blocking: blocking !== false, source_refs: arr(refs), status: "OPEN" };
  }
  function descriptor(port) { return port.sem_type + "@" + port.unit; }
  function parseDescriptor(s) {
    var text = str(s), at = text.lastIndexOf("@");
    return at < 1 ? null : { sem_type: text.slice(0, at), unit: text.slice(at + 1) };
  }
  function adapterUsable(a) {
    return a && (a.status === "TESTED" || a.status === "VALIDATED") && a.tests.length > 0;
  }
  function scopeIntersect(a, b) {
    var sa = a || {}, sb = b || {};
    if (sa.spatial && sb.spatial && sa.spatial !== sb.spatial) return { ok: false, type: "OUT_OF_SCOPE", reason: "spatial scopes differ" };
    if (sa.dt != null && sb.dt != null && Number(sa.dt) !== Number(sb.dt)) return { ok: false, type: "TEMPORAL_MISMATCH", reason: "time steps differ" };
    if (sa.horizon != null && sb.horizon != null) {
      var lo = Math.max(Number(sa.horizon), Number(sb.horizon));
      var hi = Math.min(Number(sa.horizon), Number(sb.horizon));
      if (lo > hi) return { ok: false, type: "OUT_OF_SCOPE", reason: "horizons do not intersect" };
    }
    var ar = arr(sa.assumptions_ref), br = arr(sb.assumptions_ref);
    var conflicting = ar.filter(function (x) { return br.indexOf(x) < 0 && /^conflict:/.test(x); });
    if (conflicting.length) return { ok: false, type: "BLOCKED_ASSUMPTION", reason: "conflicting assumptions: " + conflicting.join(", ") };
    return { ok: true, reason: "" };
  }
  function adapterMatches(adapter, outPort, inPort) {
    var src = parseDescriptor(adapter.src), dst = parseDescriptor(adapter.dst);
    if (!src || !dst) return false;
    return src.sem_type === outPort.sem_type && dst.sem_type === inPort.sem_type &&
      src.unit === outPort.unit && dst.unit === inPort.unit;
  }
  function findAdapterPath(outPort, inPort, adapters) {
    var start = descriptor(outPort), target = descriptor(inPort);
    if (start === target) return { path: [], error: null };
    var queue = [{ at: start, path: [] }], seen = Object.create(null);
    seen[start] = 1;
    while (queue.length) {
      var cur = queue.shift();
      for (var i = 0; i < adapters.length; i++) {
        var a = adapters[i];
        if (!adapterUsable(a)) continue;
        var src = parseDescriptor(a.src), dst = parseDescriptor(a.dst);
        if (!src || !dst || descriptor({ sem_type: src.sem_type, unit: src.unit }) !== cur.at) continue;
        if (testAdapter(a).ok === false) continue;
        var next = descriptor({ sem_type: dst.sem_type, unit: dst.unit });
        if (seen[next]) continue;
        var path = cur.path.concat([a]);
        if (next === target) return { path: path, error: null };
        seen[next] = 1;
        queue.push({ at: next, path: path });
      }
    }
    return { path: [], error: "no adapter path" };
  }
  function testAdapter(a) {
    var tested = 0, failures = [];
    arr(a.tests).forEach(function (t, i) {
      try {
        var got = C.applyMap(a.map, t.input, a.func_ref);
        if (Math.abs(got - t.expected) > (t.tol == null ? 1e-9 : t.tol)) failures.push("test " + i + ": " + got + " != " + t.expected);
        else tested++;
      } catch (e) { failures.push("test " + i + ": " + e.message); }
    });
    return { ok: failures.length === 0 && tested > 0 && adapterUsable(a), failures: failures };
  }
  function portKindKind(a, b) {
    if (a.kind === "OBJECTIVE" || a.kind === "CONSTRAINT" || b.kind === "OBJECTIVE" || b.kind === "CONSTRAINT") {
      return a.kind === b.kind;
    }
    return ["VALUE", "SERIES"].indexOf(a.kind) >= 0 && ["VALUE", "SERIES"].indexOf(b.kind) >= 0;
  }

  function intentCheck(problem, models, edges, unresolved) {
    var ports = [];
    models.forEach(function (m) { m.ports.forEach(function (p) { ports.push({ model: m.id, port: p }); }); });
    var hasObjective = ports.some(function (x) { return x.port.kind === "OBJECTIVE"; });
    var hasConstraint = ports.some(function (x) { return x.port.kind === "CONSTRAINT"; });
    if (problem.intent === "OPTIMIZE" && (!hasObjective || !hasConstraint)) {
      unresolved.push(ledger("MODEL_UNIDENTIFIABLE", "intent:OPTIMIZE", "ADD_OBJECTIVE_AND_CONSTRAINT",
        "OPTIMIZE needs at least one OBJECTIVE and one CONSTRAINT port", true, [problem.id]));
    }
    if (problem.intent === "COMPARE") {
      var outputs = Object.create(null);
      models.forEach(function (m) { m.ports.forEach(function (p) { if (p.direction === "OUT") outputs[p.sem_type] = (outputs[p.sem_type] || 0) + 1; }); });
      if (!Object.keys(outputs).some(function (k) { return outputs[k] >= 2; })) {
        unresolved.push(ledger("MISSING_EVIDENCE", "intent:COMPARE", "ADD_COMPARABLE_ALTERNATIVE",
          "COMPARE needs two alternatives with the same output semantic type", true, [problem.id]));
      }
    }
    if (problem.intent === "PREDICT") {
      var hasEdgeToInput = edges.length > 0;
      if (!hasEdgeToInput) unresolved.push(ledger("NO_PATH", "intent:PREDICT", "CREATE_ADAPTER_CANDIDATE",
        "PREDICT needs an input path to the target", true, [problem.id]));
    }
    if (problem.intent === "ASSESS" && !hasObjective && !ports.some(function (x) { return /Metric|Cost|Health/i.test(x.port.sem_type); })) {
      unresolved.push(ledger("MISSING_EVIDENCE", "intent:ASSESS", "ADD_METRIC",
        "ASSESS needs a metric or objective port", true, [problem.id]));
    }
    return unresolved;
  }

  function compile(problemRaw, modelRaw, adapterRaw, opts) {
    opts = opts || {};
    var p = C.validateProblem(problemRaw);
    if (!p.ok) throw new Error("Problem contract: " + p.diagnostics.map(function (d) { return d.field + " " + d.message; }).join("; "));
    var problem = p.value;
    var models = [], seen = Object.create(null), unresolved = [], adapters = [];
    arr(modelRaw).forEach(function (raw) {
      var v = C.validateModelSpec(raw);
      if (!v.ok) throw new Error("ModelSpec contract: " + v.diagnostics.map(function (d) { return d.field + " " + d.message; }).join("; "));
      if (seen[v.value.id]) {
        if (seen[v.value.id] !== v.value.version) throw new Error("model version ambiguity: " + v.value.id);
        return;
      }
      seen[v.value.id] = v.value.version;
      models.push(v.value);
    });
    arr(adapterRaw).forEach(function (raw) {
      var a = C.assessAdapter(raw);
      if (!a.ok) { unresolved.push(ledger("BLOCKED", "adapter:" + str(raw && raw.id), "FIX_ADAPTER_OR_ASSUMPTION",
        "adapter contract failed: " + a.diagnostics.map(function (d) { return d.message; }).join("; "), true, [str(raw && raw.id)])); return; }
      adapters.push(a.value);
    });
    var edges = [];
    var required = arr(opts.connections).length ? opts.connections : arr(problem.required_connections);
    function requiredPair(outModel, outPort, inModel, inPort) {
      if (!required.length) return true;
      var a = outModel.id + "." + outPort.name, b = inModel.id + "." + inPort.name;
      return required.some(function (x) { return x.from === a && x.to === b; });
    }
    models.forEach(function (outModel) {
      outModel.ports.filter(function (p0) { return p0.direction === "OUT"; }).forEach(function (outPort) {
        models.forEach(function (inModel) {
          if (inModel.id === outModel.id) return;
          inModel.ports.filter(function (p0) { return p0.direction === "IN"; }).forEach(function (inPort) {
            if (outPort.sem_type !== inPort.sem_type) return;
            if (!requiredPair(outModel, outPort, inModel, inPort)) return;
            var reverseAlready = edges.some(function (e) {
              return e.from.model === inModel.id && e.from.port === inPort.name &&
                e.to.model === outModel.id && e.to.port === outPort.name && e.kind === "FLOW";
            });
            if (reverseAlready) return;
            if (!portKindKind(outPort, inPort)) return;
            var locus = lane(outModel.id, outPort.name) + "->" + lane(inModel.id, inPort.name);
            var scope = scopeIntersect(outPort.scope, inPort.scope);
            if (!scope.ok) { unresolved.push(ledger(scope.type || "OUT_OF_SCOPE", locus, "NARROW_SCOPE_OR_FIND_ALTERNATIVE", scope.reason, true, [locus])); return; }
            var found = findAdapterPath(outPort, inPort, adapters);
            if (found.error) { unresolved.push(ledger("NO_PATH", locus, "CREATE_ADAPTER_CANDIDATE", "No tested adapter path between " + descriptor(outPort) + " and " + descriptor(inPort), true, [locus])); return; }
            if (found.path.length) {
              var bad = found.path.map(testAdapter).filter(function (x) { return !x.ok; });
              if (bad.length) { unresolved.push(ledger("BLOCKED", locus, "FIX_ADAPTER_OR_ASSUMPTION", bad[0].failures.join("; "), true, [locus])); return; }
            }
            edges.push({ from: { model: outModel.id, port: outPort.name }, to: { model: inModel.id, port: inPort.name },
              kind: inPort.kind === "OBJECTIVE" ? "OBJECTIVE" : inPort.kind === "CONSTRAINT" ? "CONSTRAINT" : "FLOW",
              adapter: found.path.length ? found.path.map(function (a) { return a.id + "@" + a.version; }).join(" -> ") : null,
              lossy: found.path.some(function (a) { return a.lossy; }) });
          });
        });
      });
    });
    required.forEach(function (r) {
      var has = edges.some(function (e) { return e.from.model + "." + e.from.port === r.from && e.to.model + "." + e.to.port === r.to; });
      if (!has) unresolved.push(ledger("NO_PATH", r.from + "->" + r.to, "CREATE_ADAPTER_CANDIDATE",
        "Required connection was not built", true, [r.from, r.to]));
    });
    intentCheck(problem, models, edges, unresolved);
    var inputKeys = opts.inputs || {};
    models.forEach(function (m) {
      arr(m.solver_req.required_inputs).forEach(function (name) {
        var key1 = m.id + "." + name, key2 = name;
        var supplied = Object.prototype.hasOwnProperty.call(inputKeys, key1) || Object.prototype.hasOwnProperty.call(inputKeys, key2);
        var connected = edges.some(function (e) { return e.to.model === m.id && e.to.port === name; });
        if (!supplied && !connected) unresolved.push(ledger("MISSING_PARAM", lane(m.id, name), "REQUEST_PARAMETER",
          "Required input is unavailable; do not substitute zero", true, [m.id, name]));
      });
    });
    var pinnedModels = models.map(function (m) { return { id: m.id, version: m.version }; });
    var used = Object.create(null);
    edges.forEach(function (e) { if (e.adapter) e.adapter.split(" -> ").forEach(function (x) { used[x.split("@")[0]] = 1; }); });
    var pinnedAdapters = adapters.filter(function (a) { return used[a.id]; }).map(function (a) { return { id: a.id, version: a.version }; });
    var blocking = unresolved.some(function (x) { return x.blocking; });
    var strategy = edges.length === 0 ? "COEXISTENCE"
      : edges.some(function (e) { return e.kind === "OBJECTIVE" || e.kind === "CONSTRAINT"; }) ? "OPTIMIZATION"
      : edges.some(function (e) { return e.kind === "COMPARE"; }) ? "ENSEMBLE" : "COMPOSITION";
    var plan = { schema: IRMI.VERSION, problem_ref: problem.id, models: pinnedModels, adapters: pinnedAdapters,
      edges: edges, unresolved: unresolved, partial: blocking, valid: !blocking, strategy: strategy,
      intent: problem.intent, inputs: C.clone(inputKeys) };
    if (opts.formal) plan.formal = { reality_hash: C.digest(opts.formal.record || null),
      signature_hash: C.digest(opts.formal.signature || null), alignment_hash: C.digest(opts.formal.alignment || null),
      questions_hash: C.digest(opts.formal.questions || null) };
    plan.hash = C.digest(plan);
    if (C.validateBuildPlan(plan).diagnostics.some(function (d) { return d.severity === "error"; })) throw new Error("BuildPlan contract failed");
    return plan;
  }

  IRMI.linker = { compile: compile, findAdapterPath: findAdapterPath, testAdapter: testAdapter,
    scopeIntersect: scopeIntersect, descriptor: descriptor, ledger: ledger };
})(typeof window !== "undefined" ? window : globalThis);

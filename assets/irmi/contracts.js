/* IRMI P0.1 — data contracts.
   Presentation-free: no DOM, clock, storage or network. The five objects are
   validated here once; every other IRMI module consumes the normalized shape. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var IRMI = U.IRMI = U.IRMI || {};

  var VERSION = "irmi.p0.1/1.0";
  var FAMILIES = ["RELATIONAL", "NETWORK", "STATE_TRANSITION", "FLOW_CONSERVATION",
    "CONTINUOUS_DYNAMICS", "CAUSAL", "INFERENCE", "UNCERTAINTY", "OPTIMIZATION_CONTROL",
    "QUEUE_SCHEDULING", "SPATIAL_FIELD", "MULTI_AGENT"];
  var STATUSES = ["REFERENCE", "IMPLEMENTED", "VALIDATED", "OPERATIONAL"];
  var INTENTS = ["EXPLAIN", "PREDICT", "ASSESS", "OPTIMIZE", "COMPARE"];
  var KINDS = ["VALUE", "SERIES", "CONSTRAINT", "OBJECTIVE"];
  var DIRECTIONS = ["IN", "OUT"];
  var UNCERTAINTY = ["NONE", "PROB", "FUZZY", "INTERVAL"];
  var EDGE_KINDS = ["FLOW", "CONSTRAINT", "OBJECTIVE", "COMPARE"];
  var VERDICTS = ["COMPLETED", "FAILED", "PARTIAL", "INCONCLUSIVE"];
  var ADAPTER_STATUS = ["DRAFT", "TESTED", "VALIDATED"];

  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function str(v) { return v == null ? "" : String(v); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function canonical(v) {
    if (U.CanonicalJSON) return U.CanonicalJSON.stringify(v);
    return JSON.stringify(v);
  }
  function digest(v) {
    var hex = U.FNV1a ? U.FNV1a.hex64(canonical(v)) : "0000000000000000";
    return "fnv64:" + hex;
  }
  function issue(list, code, field, message, severity) {
    list.push({ code: code, field: field || "", message: message, severity: severity || "error" });
  }

  function validateScope(scope, diagnostics, field) {
    scope = isObj(scope) ? scope : {};
    arr(scope.regime).forEach(function (r) { if (typeof r !== "string") issue(diagnostics, "E-SCOPE", field + ".regime", "regime entries must be strings"); });
    if (scope.dt != null && typeof scope.dt !== "number") issue(diagnostics, "E-SCOPE", field + ".dt", "dt must be a number or null");
    if (scope.horizon != null && typeof scope.horizon !== "number") issue(diagnostics, "E-SCOPE", field + ".horizon", "horizon must be a number or null");
    if (scope.spatial != null && typeof scope.spatial !== "string") issue(diagnostics, "E-SCOPE", field + ".spatial", "spatial must be a string or null");
    arr(scope.assumptions_ref).forEach(function (a) { if (typeof a !== "string") issue(diagnostics, "E-SCOPE", field + ".assumptions_ref", "assumption refs must be strings"); });
    return { regime: arr(scope.regime).slice(), dt: scope.dt == null ? null : Number(scope.dt),
      horizon: scope.horizon == null ? null : Number(scope.horizon),
      spatial: scope.spatial == null ? null : String(scope.spatial),
      assumptions_ref: arr(scope.assumptions_ref).slice() };
  }

  function validatePort(p, diagnostics, field) {
    diagnostics = diagnostics || [];
    if (!isObj(p)) { issue(diagnostics, "E-PORT", field, "port must be an object"); return null; }
    if (!str(p.name)) issue(diagnostics, "E-PORT", field + ".name", "port name is required");
    if (DIRECTIONS.indexOf(p.direction) < 0) issue(diagnostics, "E-PORT", field + ".direction", "direction must be IN or OUT");
    if (KINDS.indexOf(p.kind) < 0) issue(diagnostics, "E-PORT", field + ".kind", "unknown port kind: " + p.kind);
    if (!str(p.sem_type)) issue(diagnostics, "E-PORT", field + ".sem_type", "sem_type is required");
    if (!str(p.unit)) issue(diagnostics, "E-PORT", field + ".unit", "unit is required (use 1 for dimensionless)");
    var u = isObj(p.uncertainty) ? p.uncertainty : { type: "NONE", payload: null };
    if (UNCERTAINTY.indexOf(u.type) < 0) issue(diagnostics, "E-PORT", field + ".uncertainty.type", "unknown uncertainty type: " + u.type);
    return { name: str(p.name), direction: p.direction, sem_type: str(p.sem_type), unit: str(p.unit),
      kind: p.kind, scope: validateScope(p.scope, diagnostics, field + ".scope"),
      uncertainty: { type: u.type, payload: u.payload == null ? null : clone(u.payload) } };
  }

  function validateModelSpec(m) {
    var d = [], ports = [];
    if (!isObj(m)) { issue(d, "E-MODEL", "model", "ModelSpec must be an object"); return { ok: false, diagnostics: d, value: null }; }
    if (!str(m.id)) issue(d, "E-MODEL", "id", "model id is required");
    if (!str(m.version)) issue(d, "E-MODEL", "version", "model version is required (pin it)");
    if (FAMILIES.indexOf(m.family) < 0) issue(d, "E-MODEL", "family", "unknown family: " + m.family);
    if (STATUSES.indexOf(m.status) < 0) issue(d, "E-MODEL", "status", "unknown status: " + m.status);
    if (!Array.isArray(m.ports) || !m.ports.length) issue(d, "E-MODEL", "ports", "at least one port is required");
    arr(m.ports).forEach(function (p, i) { var v = validatePort(p, d, "ports[" + i + "]"); if (v) ports.push(v); });
    var assumptions = arr(m.assumptions).map(function (a) {
      if (typeof a === "string") return { id: a, text: a, ref: "" };
      if (!isObj(a)) { issue(d, "E-MODEL", "assumptions", "assumption must be a string or object"); return null; }
      return { id: str(a.id), text: str(a.text || a.id), ref: str(a.ref || a.evidence_ref) };
    }).filter(Boolean);
    return { ok: d.filter(function (x) { return x.severity === "error"; }).length === 0, diagnostics: d,
      value: { id: str(m.id), version: str(m.version), family: m.family, equations_ref: str(m.equations_ref || ""),
        assumptions: assumptions, solver_req: isObj(m.solver_req) ? clone(m.solver_req) : {},
        status: m.status, ports: ports, meta: isObj(m.meta) ? clone(m.meta) : {} } };
  }

  function validateProblem(p) {
    var d = [];
    if (!isObj(p)) { issue(d, "E-PROBLEM", "problem", "Problem must be an object"); return { ok: false, diagnostics: d, value: null }; }
    if (!str(p.id)) issue(d, "E-PROBLEM", "id", "problem id is required");
    if (INTENTS.indexOf(p.intent) < 0) issue(d, "E-PROBLEM", "intent", "intent must be one of " + INTENTS.join(", "));
    if (!str(p.question)) issue(d, "E-PROBLEM", "question", "question is required");
    if (!str(p.scope_ref)) issue(d, "E-PROBLEM", "scope_ref", "scope_ref is required");
    return { ok: d.filter(function (x) { return x.severity === "error"; }).length === 0, diagnostics: d,
      value: { id: str(p.id), intent: p.intent, question: str(p.question), scope_ref: str(p.scope_ref),
        norm_refs: arr(p.norm_refs).map(str), lens_ref: str(p.lens_ref || ""),
        required_connections: arr(p.required_connections).map(function (x) { return { from: str(x && x.from), to: str(x && x.to) }; }),
        kernel: isObj(p.kernel) ? clone(p.kernel) : null } };
  }

  function assessAdapter(a) {
    var d = [], tests = arr(a && a.tests), passed = 0;
    if (!isObj(a)) { issue(d, "E-ADAPTER", "adapter", "Adapter must be an object"); return { ok: false, diagnostics: d, value: null }; }
    if (!str(a.id)) issue(d, "E-ADAPTER", "id", "adapter id is required");
    if (!str(a.version)) issue(d, "E-ADAPTER", "version", "adapter version is required");
    if (!str(a.src)) issue(d, "E-ADAPTER", "src", "src port reference is required");
    if (!str(a.dst)) issue(d, "E-ADAPTER", "dst", "dst port reference is required");
    var map = isObj(a.map) ? a.map : {};
    if (["EXPR", "FUNC_REF"].indexOf(map.type) < 0) issue(d, "E-ADAPTER", "map.type", "map.type must be EXPR or FUNC_REF");
    if (map.type === "EXPR" && !str(map.value)) issue(d, "E-ADAPTER", "map.value", "EXPR map requires value");
    if (map.type === "FUNC_REF" && !str(map.value)) issue(d, "E-ADAPTER", "map.value", "FUNC_REF map requires value");
    tests.forEach(function (t, i) {
      if (!isObj(t) || typeof t.input !== "number" || typeof t.expected !== "number") {
        issue(d, "E-ADAPTER", "tests[" + i + "]", "test needs numeric input and expected"); return;
      }
      var tol = t.tol == null ? 1e-9 : Number(t.tol);
      if (!isFinite(tol) || tol < 0) { issue(d, "E-ADAPTER", "tests[" + i + "].tol", "tol must be finite and >= 0"); return; }
      var got;
      try { got = applyMap(map, t.input, a.func_ref); }
      catch (e) { issue(d, "E-ADAPTER", "tests[" + i + "]", "map failed: " + e.message); return; }
      if (Math.abs(got - t.expected) > tol) issue(d, "E-ADAPTER", "tests[" + i + "]", "expected " + t.expected + ", got " + got);
      else passed++;
    });
    var warrants = arr(a.warrants).map(function (w) {
      if (!isObj(w)) return null;
      return { kind: str(w.kind), evidence_ref: str(w.evidence_ref) };
    }).filter(Boolean);
    var status = "DRAFT";
    if (tests.length && passed === tests.length) status = "TESTED";
    if (status === "TESTED" && warrants.some(function (w) { return ["THEORY", "MEASUREMENT", "SOURCE", "TEST"].indexOf(w.kind) >= 0 && w.evidence_ref; })) status = "VALIDATED";
    if (a.status && ADAPTER_STATUS.indexOf(a.status) >= 0 && ADAPTER_STATUS.indexOf(a.status) > ADAPTER_STATUS.indexOf(status)) {
      issue(d, "E-ADAPTER", "status", "status " + a.status + " is not earned by tests/warrants", "warning");
    }
    return { ok: d.filter(function (x) { return x.severity === "error"; }).length === 0, diagnostics: d,
      value: { id: str(a.id), version: str(a.version), src: str(a.src), dst: str(a.dst),
        map: { type: map.type, value: str(map.value) }, func_ref: str(a.func_ref || ""),
        lossy: !!a.lossy, loss_note: a.loss_note == null ? null : str(a.loss_note),
        warrants: warrants, tests: tests.map(function (t) { return { input: t.input, expected: t.expected, tol: t.tol == null ? 1e-9 : Number(t.tol) }; }),
        _earnedStatus: status, status: status } };
  }

  function applyMap(map, x, funcRef) {
    if (!isObj(map)) throw new Error("map is not an object");
    if (map.type === "EXPR") {
      var expr = str(map.value).replace(/\s+/g, "");
      if (/^x[+\-*/]?\d*\.?\d*$/.test(expr)) {
        if (expr === "x") return x;
        var m = expr.match(/^x([+\-*/])(\d+\.?\d*)$/);
        if (!m) throw new Error("unsupported EXPR");
        var n = Number(m[2]);
        if (m[1] === "+") return x + n;
        if (m[1] === "-") return x - n;
        if (m[1] === "*") return x * n;
        if (m[1] === "/") { if (n === 0) throw new Error("division by zero"); return x / n; }
      }
      throw new Error("unsupported EXPR " + map.value + " (use x, x*N, x/N, x+N, x-N)");
    }
    if (map.type === "FUNC_REF") throw new Error("FUNC_REF is not executed in P0.1: " + funcRef);
    throw new Error("unknown map type");
  }

  function validateBuildPlan(plan) {
    var d = [];
    if (!isObj(plan)) { issue(d, "E-PLAN", "plan", "BuildPlan must be an object"); return { ok: false, diagnostics: d }; }
    if (!str(plan.problem_ref)) issue(d, "E-PLAN", "problem_ref", "problem_ref is required");
    if (!Array.isArray(plan.models)) issue(d, "E-PLAN", "models", "models must be an array");
    arr(plan.models).forEach(function (m, i) { if (!str(m.id) || !str(m.version)) issue(d, "E-PLAN", "models[" + i + "]", "models must be pinned {id,version}"); });
    arr(plan.adapters).forEach(function (a, i) { if (!str(a.id) || !str(a.version)) issue(d, "E-PLAN", "adapters[" + i + "]", "adapters must be pinned {id,version}"); });
    arr(plan.edges).forEach(function (e, i) {
      if (!e || !e.from || !e.to) { issue(d, "E-PLAN", "edges[" + i + "]", "edge needs from/to"); return; }
      if (EDGE_KINDS.indexOf(e.kind) < 0) issue(d, "E-PLAN", "edges[" + i + "].kind", "unknown edge kind: " + e.kind);
    });
    if (!str(plan.hash)) issue(d, "E-PLAN", "hash", "hash is required");
    return { ok: d.filter(function (x) { return x.severity === "error"; }).length === 0, diagnostics: d };
  }

  function validateRunRecord(r) {
    var d = [];
    if (!isObj(r)) { issue(d, "E-RUN", "run", "RunRecord must be an object"); return { ok: false, diagnostics: d }; }
    if (!str(r.plan_hash)) issue(d, "E-RUN", "plan_hash", "plan_hash is required");
    if (VERDICTS.indexOf(r.verdict) < 0) issue(d, "E-RUN", "verdict", "unknown verdict: " + r.verdict);
    if (!str(r.inputs_hash)) issue(d, "E-RUN", "inputs_hash", "inputs_hash is required");
    return { ok: d.filter(function (x) { return x.severity === "error"; }).length === 0, diagnostics: d };
  }

  IRMI.VERSION = VERSION;
  IRMI.FAMILIES = FAMILIES; IRMI.STATUSES = STATUSES; IRMI.INTENTS = INTENTS;
  IRMI.KINDS = KINDS; IRMI.DIRECTIONS = DIRECTIONS; IRMI.UNCERTAINTY = UNCERTAINTY;
  IRMI.EDGE_KINDS = EDGE_KINDS; IRMI.VERDICTS = VERDICTS; IRMI.ADAPTER_STATUS = ADAPTER_STATUS;
  IRMI.contracts = { validatePort: validatePort, validateModelSpec: validateModelSpec, validateProblem: validateProblem,
    assessAdapter: assessAdapter, validateBuildPlan: validateBuildPlan, validateRunRecord: validateRunRecord,
    applyMap: applyMap, digest: digest, canonical: canonical, clone: clone, isObj: isObj };
})(typeof window !== "undefined" ? window : globalThis);

/* HiGHS engine adapter.
   Converts a U3VE SolverProblem bank into a sparse LP/MIP/QP model and maps
   HiGHS results back into u3ve.solver.solution/1.1. It never executes text:
   expressions are compiled by U.Expr and sampled only to prove degree <= 2. */
var ENGINE = {
  id: "highs",
  version: "1.16.1",
  adapterVersion: "1.0.0",
  capabilities: ["lp", "mip", "qp", "duals", "reduced-costs", "ranging", "iis"]
};

var highs = null;
var meta = { wasmSha256: "", moduleSha256: "" };

function embedConfig() {
  var g = typeof globalThis !== "undefined" ? globalThis : self;
  return g.U3VE_ENGINE_EMBED || null;
}
function base64Bytes(value) {
  var binary = atob(value || "");
  var bytes = new Uint8Array(binary.length);
  for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
async function sha256Hex(bytes) {
  var digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.prototype.map.call(new Uint8Array(digest), function (b) {
    return b.toString(16).padStart(2, "0");
  }).join("");
}
async function loadEmbeddedHighs(embed, opts) {
  var moduleBytes = new TextEncoder().encode(embed.highsSource);
  var wasm = base64Bytes(embed.wasmBase64);
  var actualModule = await sha256Hex(moduleBytes);
  var actualWasm = await sha256Hex(wasm);
  if (opts && opts.moduleSha256 && actualModule !== opts.moduleSha256) {
    throw new Error("Embedded HiGHS module SHA-256 mismatch");
  }
  if (opts && opts.wasmSha256 && actualWasm !== opts.wasmSha256) {
    throw new Error("Embedded HiGHS WASM SHA-256 mismatch");
  }
  meta = { wasmSha256: actualWasm, moduleSha256: actualModule };
  var moduleUrl = URL.createObjectURL(new Blob([embed.highsSource], { type: "text/javascript" }));
  var mod;
  try { mod = await import(moduleUrl); }
  finally { URL.revokeObjectURL(moduleUrl); }
  return mod.default({
    instantiateWasm: function (imports, success) {
      WebAssembly.instantiate(wasm, imports).then(function (result) { success(result.instance); });
      return {};
    },
    print: function () {},
    printErr: function () {}
  });
}

function U() {
  var g = typeof globalThis !== "undefined" ? globalThis : self;
  return g.U3VE || {};
}
function finite(v) { return typeof v === "number" && isFinite(v); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function clean(s) {
  return String(s == null ? "" : s)
    .replace(/[−–—]/g, "-").replace(/[·×]/g, "*").replace(/÷/g, "/")
    .replace(/²/g, "^2").replace(/³/g, "^3").replace(/√/g, "sqrt")
    .replace(/π/g, "pi").replace(/∈/g, "in").trim();
}
function ExprEngine() {
  var g = typeof globalThis !== "undefined" ? globalThis : self;
  return g.Expr || U().Expr || null;
}
function compile(src) {
  var Expr = ExprEngine();
  if (!Expr) return { ok: false, error: "Expr is not loaded" };
  return Expr.tryCompile(clean(src));
}
function evaluate(compiled, scope) {
  try {
    var v = compiled.fn(scope || {});
    return finite(v) ? v : NaN;
  } catch (e) { return NaN; }
}
function baseScope(bank) {
  var scope = {}, symbols = bank.symbols || {};
  Object.keys(symbols).forEach(function (k) {
    var s = symbols[k] || {};
    if (finite(s.value)) scope[k] = s.value;
    else if (finite(s.min) && finite(s.max)) scope[k] = (s.min + s.max) / 2;
    else if (s.role === "parameter" || s.role === "constant") scope[k] = 0;
  });
  return scope;
}
function evalExplicit(analysis, scope) {
  var failed = [];
  (analysis.explicitOrder || []).forEach(function (e) {
    var c = (analysis.compiled || {})[e.id];
    if (!c || !c.rhs) return;
    try {
      var v = c.rhs(scope);
      if (finite(v)) scope[e.target] = v;
      else failed.push(e.target);
    } catch (err) { failed.push(e.target); }
  });
  return failed;
}
function symbolNames(bank) {
  var symbols = bank.symbols || {};
  var names = Object.keys(symbols).filter(function (k) {
    var s = symbols[k] || {};
    return (s.role === "independent" || s.role === "parameter") && s.role !== "constant";
  });
  if (!names.length) {
    names = Object.keys(symbols).filter(function (k) { return (symbols[k] || {}).role !== "output"; });
  }
  return names;
}
function addExpressionVars(names, bank, src) {
  var c = compile(src);
  if (!c.ok) return names;
  var Expr = ExprEngine();
  var known = Object.create(null);
  names.forEach(function (n) { known[n] = 1; });
  (Expr.varsOf(c.ast) || []).forEach(function (v) {
    if (known[v] || Expr.CONSTS[v] || Expr.isKnownFunction(v)) return;
    known[v] = 1;
    names.push(v);
  });
  return names;
}
function boundsFor(bank, names, opts) {
  var symbols = bank.symbols || {};
  var fallback = finite(opts && opts.defaultBound) ? Math.abs(opts.defaultBound) : 1e6;
  return names.map(function (k) {
    var s = symbols[k] || {};
    var lo = finite(s.min) ? s.min : -fallback;
    var hi = finite(s.max) ? s.max : fallback;
    if (s.kind === "binary" || s.binary === true) { lo = Math.max(lo, 0); hi = Math.min(hi, 1); }
    if (s.kind === "integer" || s.integer === true) {
      if (!finite(s.min)) lo = Math.ceil(-fallback);
      if (!finite(s.max)) hi = Math.floor(fallback);
    }
    if (!finite(lo)) lo = -fallback;
    if (!finite(hi)) hi = fallback;
    if (lo > hi) { var t = lo; lo = hi; hi = t; }
    return { lo: lo, hi: hi };
  });
}
function linearModel(fn, n, tol) {
  var zero = new Array(n); for (var i = 0; i < n; i++) zero[i] = 0;
  var f0 = fn(zero);
  if (!finite(f0)) return null;
  var c = new Array(n), basis = [];
  for (var j = 0; j < n; j++) {
    var xp = zero.slice(); xp[j] = 1;
    var f1 = fn(xp);
    if (!finite(f1)) return null;
    c[j] = f1 - f0;
    basis.push(f1);
  }
  var probes = [zero];
  var ones = new Array(n); for (var oi = 0; oi < n; oi++) ones[oi] = 1;
  probes.push(ones);
  var twos = new Array(n); for (var ti = 0; ti < n; ti++) twos[ti] = 2;
  probes.push(twos);
  for (var p = 0; p < n; p++) { var pp = zero.slice(); pp[p] = 2; probes.push(pp); }
  for (var r = 0; r < probes.length; r++) {
    var pred = f0;
    for (var t = 0; t < n; t++) pred += c[t] * probes[r][t];
    var actual = fn(probes[r]);
    if (!finite(actual) || Math.abs(actual - pred) > tol * (1 + Math.abs(actual) + Math.abs(pred))) return null;
  }
  return { c: c, constant: f0, degree: 1 };
}
function quadraticModel(fn, n, tol) {
  if (n > 160) return { ok: false, reason: "too many variables for quadratic degree proof" };
  var zero = new Array(n); for (var i = 0; i < n; i++) zero[i] = 0;
  var f0 = fn(zero);
  if (!finite(f0)) return { ok: false, reason: "objective is not finite at zero" };
  var f1 = new Array(n), c = new Array(n), Q = [];
  for (var a = 0; a < n; a++) {
    var row = new Array(n); for (var b = 0; b < n; b++) row[b] = 0;
    Q.push(row);
    var xa = zero.slice(); xa[a] = 1;
    f1[a] = fn(xa);
    if (!finite(f1[a])) return { ok: false, reason: "objective is not finite on a basis vector" };
    var x2 = zero.slice(); x2[a] = 2;
    var f2 = fn(x2);
    if (!finite(f2)) return { ok: false, reason: "objective is not finite at 2e" + a };
    Q[a][a] = f2 - 2 * f1[a] + f0;
    c[a] = f1[a] - f0 - 0.5 * Q[a][a];
  }
  for (var p = 0; p < n; p++) {
    for (var q = p + 1; q < n; q++) {
      var xp = zero.slice(); xp[p] = 1; xp[q] = 1;
      var fpq = fn(xp);
      if (!finite(fpq)) return { ok: false, reason: "objective is not finite on a pair vector" };
      var v = fpq - f1[p] - f1[q] + f0;
      Q[p][q] = v; Q[q][p] = v;
    }
  }
  var probes = [zero];
  for (var r = 0; r < n; r++) { var pr = zero.slice(); pr[r] = 3; probes.push(pr); }
  for (var s = 0; s < n; s++) {
    for (var u = s + 1; u < n; u++) { var pu = zero.slice(); pu[s] = 2; pu[u] = -1; probes.push(pu); }
  }
  for (var k = 0; k < probes.length; k++) {
    var x = probes[k], pred = f0;
    for (var i2 = 0; i2 < n; i2++) pred += c[i2] * x[i2];
    for (var i3 = 0; i3 < n; i3++) for (var j3 = 0; j3 < n; j3++) pred += 0.5 * Q[i3][j3] * x[i3] * x[j3];
    var actual = fn(x);
    if (!finite(actual) || Math.abs(actual - pred) > tol * (1 + Math.abs(actual) + Math.abs(pred))) {
      return { ok: false, reason: "objective is not a quadratic polynomial" };
    }
  }
  return { ok: true, c: c, Q: Q, constant: f0, degree: 2 };
}
function isPSD(Q, tol) {
  var n = Q.length, A = [];
  for (var i = 0; i < n; i++) A.push(Q[i].slice());
  for (var k = 0; k < n; k++) {
    var pivot = A[k][k];
    if (pivot < -tol) return false;
    if (Math.abs(pivot) <= tol) {
      for (var z = k + 1; z < n; z++) if (Math.abs(A[k][z]) > tol) return false;
      continue;
    }
    for (var i2 = k + 1; i2 < n; i2++) {
      var f = A[i2][k] / pivot;
      for (var j = k + 1; j < n; j++) A[i2][j] -= f * A[k][j];
    }
  }
  return true;
}
function constraintReport(bank, scope) {
  var out = [];
  (bank.constraints || []).forEach(function (c) {
    var l = compile(c.lhs), r = compile(c.rhs);
    if (!l.ok || !r.ok) {
      out.push({ id: c.id, lhs: NaN, rhs: NaN, op: c.op, ok: false, violation: NaN, status: "not-evaluable" });
      return;
    }
    var lv = evaluate(l, scope), rv = evaluate(r, scope);
    var ok = false, violation = NaN;
    if (finite(lv) && finite(rv)) {
      if (c.op === "<=" || c.op === "<") { ok = lv <= rv; violation = Math.max(0, lv - rv); }
      else if (c.op === ">=" || c.op === ">") { ok = lv >= rv; violation = Math.max(0, rv - lv); }
      else if (c.op === "==" || c.op === "=") { ok = Math.abs(lv - rv) <= 1e-9 * (1 + Math.abs(lv) + Math.abs(rv)); violation = Math.abs(lv - rv); }
    }
    out.push({ id: c.id, lhs: lv, rhs: rv, op: c.op, ok: ok, violation: violation, status: ok ? "satisfied" : "violated" });
  });
  return out;
}
function buildModel(problem, opts) {
  var bank = problem.bank || {};
  var symbols = bank.symbols || {};
  var names = symbolNames(bank);
  names = addExpressionVars(names, bank, problem.objective || "0");
  (bank.constraints || []).forEach(function (c) {
    names = addExpressionVars(names, bank, c.lhs || "0");
    names = addExpressionVars(names, bank, c.rhs || "0");
  });
  names = names.filter(function (n, i) { return names.indexOf(n) === i; });
  if (!names.length) return { ok: false, code: "engine.invalid-model", message: "No decision variables were found." };
  var bounds = boundsFor(bank, names, opts);
  var analysis = U().SynthesisBank && U().SynthesisBank.analyze ? U().SynthesisBank.analyze(bank) : null;
  var scope = baseScope(bank);
  function scopeAt(x) {
    var sc = Object.assign({}, scope);
    names.forEach(function (k, i) { sc[k] = x[i]; });
    if (analysis) evalExplicit(analysis, sc);
    return sc;
  }
  var obj = compile(problem.objective || "0");
  if (!obj.ok) return { ok: false, code: "engine.invalid-model", message: "Objective: " + obj.error };
  var objFn = function (x) { return evaluate(obj, scopeAt(x)); };
  var linear = linearModel(objFn, names.length, 1e-7);
  var quadratic = null, degree = 1;
  if (!linear) {
    quadratic = quadraticModel(objFn, names.length, 1e-7);
    if (!quadratic.ok) return { ok: false, code: "engine.unsupported", message: "HiGHS solves LP/MIP/QP only: " + quadratic.reason };
    degree = 2;
  }
  var integer = names.filter(function (k) {
    var s = symbols[k] || {};
    return s.kind === "integer" || s.kind === "binary" || s.integer === true || s.binary === true;
  });
  if (integer.length && degree === 2) return { ok: false, code: "engine.unsupported", message: "MIQP is not supported by HiGHS." };
  if (quadratic) {
    var Q = quadratic.Q, senseMax = problem.objectiveSense === "max";
    if (!isPSD(senseMax ? Q.map(function (r) { return r.map(function (v) { return -v; }); }) : Q, 1e-9)) {
      return { ok: false, code: "engine.unsupported", message: "Nonconvex QP: HiGHS requires a convex objective." };
    }
  }
  var rows = [], rowLower = [], rowUpper = [], rowIds = [];
  var cons = bank.constraints || [];
  for (var ci = 0; ci < cons.length; ci++) {
    var c = cons[ci];
    if (c.op === "!=") return { ok: false, code: "engine.unsupported", message: "Strict inequality constraints are not supported by HiGHS." };
    var l = compile(c.lhs), r = compile(c.rhs);
    if (!l.ok || !r.ok) return { ok: false, code: "engine.invalid-model", message: "Constraint " + (c.id || ci) + " does not compile." };
    var g = function (x) {
      var sc = scopeAt(x);
      var lv = evaluate(l, sc), rv = evaluate(r, sc);
      return lv - rv;
    };
    var lin = linearModel(g, names.length, 1e-7);
    if (!lin) return { ok: false, code: "engine.unsupported", message: "HiGHS accepts linear constraints only: " + (c.id || ("constraint " + (ci + 1))) };
    rows.push(lin.c);
    var rhs = -lin.constant;
    if (c.op === "<=" || c.op === "<") { rowLower.push(-Infinity); rowUpper.push(rhs); }
    else if (c.op === ">=" || c.op === ">") { rowLower.push(rhs); rowUpper.push(Infinity); }
    else { rowLower.push(rhs); rowUpper.push(rhs); }
    rowIds.push(c.id || ("c" + (ci + 1)));
  }
  var numRows = rows.length, numCols = names.length;
  var starts = new Int32Array(numRows + 1), indices = [], values = [];
  for (var ri = 0; ri < numRows; ri++) {
    starts[ri] = indices.length;
    for (var cj = 0; cj < numCols; cj++) {
      var v = rows[ri][cj];
      if (Math.abs(v) > 1e-15) { indices.push(cj); values.push(v); }
    }
  }
  starts[numRows] = indices.length;
  var colLower = new Float64Array(numCols), colUpper = new Float64Array(numCols);
  names.forEach(function (k, i) { colLower[i] = bounds[i].lo; colUpper[i] = bounds[i].hi; });
  var colCost = new Float64Array(numCols);
  var constant = 0;
  if (linear) { constant = linear.constant; linear.c.forEach(function (v, i) { colCost[i] = v; }); }
  else { constant = quadratic.constant; quadratic.c.forEach(function (v, i) { colCost[i] = v; }); }
  var data = {
    numCols: numCols, numRows: numRows,
    sense: problem.objectiveSense === "max" ? highs.constants.objectiveSense.maximize : highs.constants.objectiveSense.minimize,
    offset: constant,
    colCost: colCost, colLower: colLower, colUpper: colUpper,
    rowLower: new Float64Array(rowLower), rowUpper: new Float64Array(rowUpper),
    matrix: { format: "csr", numRows: numRows, numCols: numCols, starts: starts, indices: new Int32Array(indices), values: new Float64Array(values) }
  };
  if (integer.length) {
    var integ = new Int32Array(numCols);
    names.forEach(function (k, i) {
      var s = symbols[k] || {};
      integ[i] = (s.kind === "integer" || s.integer === true) ? 1 : 0;
      if (s.kind === "binary" || s.binary === true) { integ[i] = 1; colLower[i] = 0; colUpper[i] = 1; }
    });
    data.integrality = integ;
  }
  if (quadratic) {
    var hs = new Int32Array(numCols + 1), hi = [], hv = [];
    for (var hi2 = 0; hi2 < numCols; hi2++) {
      hs[hi2] = hi.length;
      for (var hj = hi2; hj < numCols; hj++) {
        var qv = quadratic.Q[hi2][hj];
        if (Math.abs(qv) > 1e-15) { hi.push(hj); hv.push(qv); }
      }
    }
    hs[numCols] = hi.length;
    data.hessian = { format: "triangular", dimension: numCols, starts: hs, indices: new Int32Array(hi), values: new Float64Array(hv) };
  }
  return { ok: true, data: data, names: names, bounds: bounds, scopeAt: scopeAt, integer: integer, degree: degree, analysis: analysis };
}

function mapStatus(code, isMip, gap) {
  if (code === 7) return (isMip && finite(gap) && gap > 1e-6) ? "feasible" : "optimal";
  if (code === 8) return "infeasible";
  if (code === 9) return "unbounded-or-infeasible";
  if (code === 10) return "unbounded";
  if (code === 13) return "timeout";
  if (code === 14) return "not-converged";
  if (code === 16) return "feasible";
  if (code === 17) return "cancelled";
  if (code === 18) return "memory";
  if (code === 6) return "invalid";
  return "not-converged";
}
function finiteArray(a) {
  if (!a) return null;
  var out = [];
  for (var i = 0; i < a.length; i++) out.push(finite(a[i]) ? a[i] : null);
  return out;
}
function ranging(model, names, rowIds) {
  var out = { rows: [], columns: [] };
  try {
    var r = model.getRanging();
    if (!r) return out;
    var pick = function (rec, i) { return rec && rec.value ? rec.value[i] : null; };
    names.forEach(function (n, i) {
      out.columns.push({
        id: n,
        lower: pick(r.colBoundDown, i), upper: pick(r.colBoundUp, i),
        costLower: pick(r.colCostDown, i), costUpper: pick(r.colCostUp, i)
      });
    });
    rowIds.forEach(function (id, i) {
      out.rows.push({ id: id, lower: pick(r.rowBoundDown, i), upper: pick(r.rowBoundUp, i) });
    });
    return out;
  } catch (e) { return out; }
}

async function init(opts) {
  opts = opts || {};
  meta = { wasmSha256: opts.wasmSha256 || "", moduleSha256: opts.moduleSha256 || "" };
  if (!highs) {
    var embed = embedConfig();
    if (embed && embed.highsSource && embed.wasmBase64) {
      highs = await loadEmbeddedHighs(embed, opts);
    } else {
      var mod = await import("./highs.mjs");
      var loadHighs = mod.default || mod;
      highs = await loadHighs({
        locateFile: function (path) { return new URL(path, import.meta.url).href; },
        print: function () {},
        printErr: function () {}
      });
    }
  }
  return probe();
}
async function probe() {
  if (!highs) throw new Error("HiGHS is not initialised");
  return {
    id: ENGINE.id, version: ENGINE.version, adapterVersion: ENGINE.adapterVersion,
    capabilities: ENGINE.capabilities.slice(),
    wasmSha256: meta.wasmSha256,
    moduleSha256: meta.moduleSha256,
    versionString: highs.version && highs.version.string || ENGINE.version
  };
}
async function solve(problem, opts) {
  opts = opts || {};
  if (!highs) await init(opts);
  var built = buildModel(problem, opts);
  if (!built.ok) {
    return {
      schema: "u3ve.solver.solution/1.1", mode: "optimize", ok: false,
      status: built.code === "engine.unsupported" ? "unsupported" : "invalid",
      engine: { id: ENGINE.id, version: ENGINE.version, adapterVersion: ENGINE.adapterVersion, wasmSha256: meta.wasmSha256, embedded: !!embedConfig() },
      diagnostics: [{ severity: "error", code: built.code, message: built.message }]
    };
  }
  var model = null, diagnostics = [];
  try {
    model = highs.createModel(built.data);
    var options = { output_flag: false, random_seed: finite(opts.seed) ? opts.seed : 0, presolve: "on" };
    options.mip_rel_gap = finite(opts.gapTolerance) ? opts.gapTolerance : 1e-6;
    if (finite(opts.nodeLimit) && opts.nodeLimit > 0) options.mip_max_nodes = Math.round(opts.nodeLimit);
    if (finite(opts.timeLimitMs) && opts.timeLimitMs > 0) options.time_limit = opts.timeLimitMs / 1000;
    try { model.options.set(options); } catch (e) {
      diagnostics.push({ severity: "warn", code: "engine.options", message: String(e && e.message || e) });
    }
    var run = model.run();
    var statusCode = model.getModelStatus();
    var isMip = built.integer.length > 0;
    var gap = null, nodes = null, bound = null;
    if (isMip) {
      try { gap = Number(model.info.get("mip_gap")); } catch (e) {}
      try { nodes = Number(model.info.get("mip_node_count")); } catch (e) {}
      try { bound = Number(model.info.get("mip_dual_bound")); } catch (e) {}
    }
    var status = mapStatus(statusCode, isMip, gap);
    var sol = null, values = {}, decisions = [], constraints = [], objective = null;
    if (status === "optimal" || status === "feasible") {
      /* getSolution() throws when HiGHS reports infeasible/unbounded. Reading it
         before mapping the status turned a clean infeasibility into engine-error. */
      sol = model.getSolution();
      values = built.scopeAt(Array.prototype.slice.call(sol.colValue));
      decisions = Array.prototype.slice.call(sol.colValue);
      constraints = constraintReport(problem.bank || {}, values);
      try { objective = model.getObjectiveValue(); } catch (e) {}
    }
    var duals = null, reducedCosts = null, sensitivity = null, basis = null;
    if (!isMip && status === "optimal") {
      try {
        duals = {};
        for (var di = 0; di < (built.data.rowLower.length); di++) {
          var rid = (problem.bank.constraints[di] && problem.bank.constraints[di].id) || ("c" + (di + 1));
          duals[rid] = finite(sol.rowDual[di]) ? sol.rowDual[di] : null;
        }
        reducedCosts = {};
        built.names.forEach(function (n, i) { reducedCosts[n] = finite(sol.colDual[i]) ? sol.colDual[i] : null; });
      } catch (e) { diagnostics.push({ severity: "warn", code: "engine.duals", message: String(e && e.message || e) }); }
      sensitivity = ranging(model, built.names, (problem.bank.constraints || []).map(function (c, i) { return c.id || ("c" + (i + 1)); }));
      try {
        var b = model.getBasis();
        basis = { colStatus: Array.prototype.slice.call(b.colStatus), rowStatus: Array.prototype.slice.call(b.rowStatus) };
      } catch (e) { basis = null; }
    }
    var integerViolations = 0;
    if (isMip) {
      decisions.forEach(function (v) { integerViolations += Math.abs(v - Math.round(v)) > 1e-6 ? 1 : 0; });
      if (integerViolations) diagnostics.push({ severity: "error", code: "engine.integer", message: integerViolations + " integer violation(s) in the returned point." });
      if (status === "optimal" && finite(gap) && gap > 1e-6) status = "feasible";
    }
    var result = {
      schema: "u3ve.solver.solution/1.1", mode: "optimize", ok: status === "optimal" || status === "feasible",
      status: status, method: isMip ? "highs-branch-and-cut" : (built.degree === 2 ? "highs-qp-active-set" : "highs-simplex"),
      objective: finite(objective) ? objective : null,
      sense: problem.objectiveSense || "min",
      values: values, decisions: decisions, names: built.names,
      constraints: constraints, iterations: 0, trace: [],
      engine: { id: ENGINE.id, version: ENGINE.version, adapterVersion: ENGINE.adapterVersion, wasmSha256: meta.wasmSha256, embedded: !!embedConfig() },
      capabilities: ENGINE.capabilities.slice(),
      duals: duals, reducedCosts: reducedCosts, sensitivity: sensitivity, basis: basis,
      integrality: isMip ? { declared: built.integer.slice(), violations: integerViolations } : null,
      mip: isMip ? { gap: finite(gap) ? gap : null, bound: finite(bound) ? bound : null, nodes: finite(nodes) ? nodes : null, integerViolations: integerViolations, declared: built.integer.slice() } : null,
      diagnostics: diagnostics.concat(status === "optimal" || status === "feasible" ? [] : [{ severity: "warn", code: "engine.status", message: "HiGHS returned " + status + " (model status " + statusCode + ")." }])
    };
    return result;
  } catch (e) {
    return {
      schema: "u3ve.solver.solution/1.1", mode: "optimize", ok: false, status: "engine-error",
      engine: { id: ENGINE.id, version: ENGINE.version, adapterVersion: ENGINE.adapterVersion, wasmSha256: meta.wasmSha256, embedded: !!embedConfig() },
      diagnostics: [{ severity: "error", code: "engine.numerical", message: String(e && e.message || e) }]
    };
  } finally {
    if (model) { try { model.dispose(); } catch (e) {} }
  }
}
function dispose() { /* HiGHS module lifetime is shared; keep it warm for the next solve. */ }

export default {
  id: ENGINE.id, version: ENGINE.version, adapterVersion: ENGINE.adapterVersion,
  capabilities: ENGINE.capabilities.slice(), init: init, probe: probe, solve: solve, dispose: dispose
};

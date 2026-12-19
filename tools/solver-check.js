#!/usr/bin/env node
/* Numerical gate for the Solver Workbench. Runs in Node with no browser. */
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm");
var root = path.resolve(__dirname, "..");
global.window = global;
["assets/expr.js", "assets/synth/linalg.js", "assets/synth/bank.js", "assets/synth/solver.js",
 "assets/synth/optimize.js", "assets/synth/ode.js", "assets/solver/solver-core.js"].forEach(function (rel) {
  vm.runInThisContext(fs.readFileSync(path.join(root, rel), "utf8"), { filename: rel });
});
var U = global.U3VE, C = U.SolverCore;
var checks = 0, failed = 0;
function ok(cond, label, detail) {
  checks++;
  if (!cond) { failed++; console.error("FAIL " + label + (detail == null ? "" : " · " + detail)); }
}
function near(a, b, tol) { return typeof a === "number" && Math.abs(a - b) <= (tol || 1e-6) * (1 + Math.abs(b)); }
function run(text, opts) { var p = C.parseProblem(text, opts || {}); return { p: p, r: C.run(p, opts || {}) }; }

var linear = run("x + y = 10\n2*x - y = 2");
ok(linear.r.ok, "linear solve ok", linear.r.status);
ok(near(linear.r.values.x, 4, 1e-7) && near(linear.r.values.y, 6, 1e-7), "linear solution", JSON.stringify(linear.r.values));
ok(linear.r.residual < 1e-9, "linear residual", linear.r.residual);

var circle = run("x^2 + y^2 = 25\nx - y = 1");
ok(circle.r.ok, "circle solve ok", circle.r.status);
ok((circle.r.roots || []).length >= 2, "circle has two roots", (circle.r.roots || []).length);
ok(circle.r.equationResiduals.every(function (e) { return Math.abs(e.residual) < 1e-6; }), "circle residuals", JSON.stringify(circle.r.equationResiduals));

var lp = run("maximize 3*x + 2*y\nconstraint x + y <= 10\nx in [0,10]\ny in [0,10]", { mode: "optimize" });
ok(lp.r.ok && lp.r.method === "simplex-lp", "LP path", lp.r.status + " " + lp.r.method);
ok(near(lp.r.objective, 30, 1e-7), "LP objective", lp.r.objective);
ok(near(lp.r.values.x, 10, 1e-7) && near(lp.r.values.y, 0, 1e-7), "LP corner", JSON.stringify(lp.r.values));

var infeasible = run("maximize x\nconstraint x <= 1\nconstraint x >= 2\nx in [0,10]", { mode: "optimize" });
ok(!infeasible.r.ok && infeasible.r.status === "infeasible", "built-in infeasible status", infeasible.r.status);

var unicode = run("maximize x\nconstraint x ≤ 7\nx in [0,10]", { mode: "optimize" });
ok(unicode.p.bank.constraints.length === 1 && unicode.p.bank.constraints[0].op === "<=" && near(unicode.r.objective, 7), "unicode inequality parsed", JSON.stringify({ c: unicode.p.bank.constraints, o: unicode.r.objective }));

var eqcon = run("minimize x + y\nconstraint x + y = 4\nx in [0,10]\ny in [0,10]", { mode: "optimize" });
ok(eqcon.p.bank.constraints.length === 1 && eqcon.p.bank.constraints[0].op === "==", "equality constraint parsed", JSON.stringify(eqcon.p.bank.constraints));
ok(eqcon.r.ok && near(eqcon.r.objective, 4, 1e-6) && eqcon.r.constraints.every(function (c) { return c.ok; }), "equality constraint solved", JSON.stringify({ status: eqcon.r.status, objective: eqcon.r.objective, values: eqcon.r.values }));

var nlp = run("maximize 3*x*y\nconstraint x + y <= 10\nx in [0,10]\ny in [0,10]", { mode: "optimize" });
ok(nlp.r.ok, "NLP ok", nlp.r.status);
ok(near(nlp.r.objective, 75, 1e-4), "NLP optimum", nlp.r.objective);
ok(nlp.r.constraints.every(function (c) { return c.ok || Math.abs(c.violation) < 1e-6; }), "NLP constraints", JSON.stringify(nlp.r.constraints));

var ode = run("dydt = -0.4*y\ny(0) = 10\nt in [0,20]\n@dt 0.1", { mode: "simulate" });
ok(ode.r.ok && ode.r.series.y.length > 20, "ODE integrated", ode.r.status + " " + (ode.r.series && ode.r.series.y.length));
var lastT = ode.r.times[ode.r.times.length - 1], lastY = ode.r.series.y[ode.r.series.y.length - 1];
ok(near(lastY, 10 * Math.exp(-0.4 * lastT), 1e-3), "ODE accuracy", lastY + " vs " + (10 * Math.exp(-0.4 * lastT)));

var fit = run("y = a*x + b\n@param a = 1\n@param b = 0\n@data x = 0,1,2,3,4\n@data y = 1.1,2.9,5.2,6.8,9.1", { mode: "estimate" });
ok(fit.r.ok && fit.r.names.length === 2, "fit ok", fit.r.status);
ok(near(fit.r.params[0], 2, 1e-2) && near(fit.r.params[1], 1.04, 1e-1), "fit parameters", JSON.stringify(fit.r.params));
ok(fit.r.r2 > 0.99, "fit R2", fit.r.r2);

var under = run("x + y + z = 6\nx - y = 2", { mode: "solve" });
ok(under.r.ok && under.r.status === "least-squares", "underdetermined least-squares", under.r.status);
ok(under.r.residual < 1e-6, "underdetermined residual", under.r.residual);

var analysis = run("x + y = 4\n2*x + 2*y = 8", { mode: "analyze" });
ok(analysis.r.ok, "analyze ok", analysis.r.status);
ok(analysis.r.metrics && analysis.r.metrics.rank === 1, "rank deficiency", JSON.stringify(analysis.r.metrics));
ok(analysis.r.metrics && analysis.r.metrics.identifiable === false, "not identifiable", JSON.stringify(analysis.r.metrics));

var explore = run("y = a*x\n@param a = 2\nx in [0,10]\n@output y", { mode: "explore" });
ok(explore.r.ok && explore.r.series.length >= 10, "explore ok", explore.r.status + " " + (explore.r.series && explore.r.series.length));
ok(explore.r.series.every(function (p) { return p.ok; }), "explore every point solved", explore.r.series.length);

var landscape = C.landscape(lp.p, { samples: 8 });
ok(landscape.ok && landscape.grid.length === 8 && landscape.grid[0].length === 8, "landscape grid", landscape.status);

var bad = C.parseProblem("y = a*x\n@data x = 1,2\n@data y = 3", { mode: "estimate" });
ok(bad.diagnostics.some(function (d) { return d.severity === "error"; }), "estimate data guard", JSON.stringify(bad.diagnostics));

var json = JSON.stringify({ result: linear.r }, function (k, v) { return typeof v === "number" && !isFinite(v) ? null : v; });
ok(typeof JSON.parse(json).result.values.x === "number", "result JSON round-trip", json.length);

/* v25 certificate and comparison layer. */
var cert = linear.r.certificate;
ok(cert && cert.schema === "u3ve.solver.certificate/1.0", "certificate schema", cert && cert.schema);
ok(cert && cert.verdict === "verified" && cert.checks.every(function (c) { return c.ok || c.severity === "warn"; }), "certificate verifies linear solve", cert && JSON.stringify(cert.checks));
ok(cert && /^[0-9a-f]{8}$/.test(cert.digest), "certificate digest is deterministic", cert && cert.digest);
var verify = C.verify(linear.p, linear.r);
ok(verify.ok && verify.certificate.verdict === "verified", "independent verify", verify.certificate.verdict);
var optCert = lp.r.certificate;
ok(optCert && optCert.verdict === "verified" && optCert.checks.some(function (c) { return c.id === "objective"; }), "optimize certificate", optCert && optCert.verdict);
var cmp = C.compare(linear.r, circle.r);
ok(cmp.schema === "u3ve.solver.compare/1.0" && cmp.rows.length >= 2 && cmp.rows.some(function (r) { return r.name === "x"; }), "compare two runs", JSON.stringify(cmp.rows));

console.log((failed ? "SOLVER CHECK FAILED" : "SOLVER CHECK PASSED") + " · " + checks + " checks, " + failed + " failed");
process.exit(failed ? 1 : 0);

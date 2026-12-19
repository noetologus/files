#!/usr/bin/env node
/* Contract test for the v7 intelligent ingestion pipeline.
   Covers notation conversion, family inference, normalization, analysis and
   runtime computation for every family the importer can produce. */
"use strict";
var fs = require("fs");
var path = require("path");
var vm = require("vm");

global.window = global;
var root = path.resolve(__dirname, "..");
[
  "assets/expr.js",
  "assets/engine/planner.js",
  "assets/engine/analysis.js",
  "assets/engine/runtime.js",
  "assets/engine/runtime2.js",
  "assets/engine/runtime-sim.js",
  "assets/engine/validation.js",
  "assets/models/catalog.js",
  "assets/ingest/ingest-syntax.js",
  "assets/ingest/ingest-xml.js",
  "assets/ingest/ingest-parse.js",
  "assets/ingest/ingest-infer.js",
  "assets/ingest/ingest-docx.js",
  "assets/ingest/ingest.js"
].forEach(function (file) {
  vm.runInThisContext(fs.readFileSync(path.join(root, file), "utf8"), { filename: file });
});

var U = global.U3VE;
var failures = [];
function assert(cond, msg) { if (!cond) { failures.push(msg); console.error("FAIL " + msg); } }
function check(text, name, family, extra) {
  var r = U.Ingest.analyze(text, { name: name });
  assert(r.ok, name + " should import; diagnostics: " + r.diagnostics.map(function (d) { return d.code + ":" + d.message; }).join(" | "));
  var c = r.candidates[0];
  assert(c && c.family === family, name + " should infer " + family + ", got " + (c && c.family));
  if (c) {
    assert(c.ingest && c.ingest.confidence > 0, name + " should expose confidence");
    var m = U.Ingest.toModel(c);
    var a = U.Analysis.analyze(m);
    var params = {};
    a.parameters.forEach(function (p) { params[p.id] = p.value; });
    var result = U.Runtime.compute(m, a, params, m.sim ? { cursor: m.sim.cursor || 0, active: {}, motion: {} } : null);
    assert(result && result.views && result.views.length, name + " should compute at least one view");
    if (extra) extra(m, a, result, r);
  }
  return r;
}

assert(U && U.Ingest, "U3VE.Ingest did not load");
assert(U.Ingest.formats.length >= 12, "format catalogue is too small");
assert(U.Ingest.listAdapters().length === 0, "no external adapters should be registered by default");

check("z = a*sin(x)*cos(y) + b*x\na = 1.5 [V]\nb = 0.4\nx in [0, 10]\ny in [-2, 2]", "surface.txt", "explicit", function (m, a) {
  assert(Math.abs(m.params.a.value - 1.5) < 1e-9, "a value should be preserved");
  assert(m.domain.x[0] === 0 && m.domain.x[1] === 10, "x domain should be preserved");
  assert(a.independents.length === 2, "explicit model should have two independents");
});

check("\\documentclass{article}\n\\begin{document}\nz = \\frac{a \\sin(x)}{1+y^2}, \\quad a=2, \\quad x\\in[-3,3],\\; y\\in[-2,2]\n\\end{document}", "surface.tex", "explicit", function (m) {
  assert(/sin/.test(m.exprs.z), "LaTeX sine should survive");
  assert(m.params.a.value === 2, "LaTeX parameter should survive");
  assert(m.domain.x[1] === 3 && m.domain.y[0] === -2, "LaTeX domains should survive");
});

check("dx/dt = y\ndy/dt = -omega^2*x\nomega = 1\nx(0) = 1\ny(0) = 0\nt in [0, 20]", "ode.txt", "ode", function (m, a) {
  assert(m.state.join(",") === "x,y", "ODE state should be x,y");
  assert(m.params.x0.value === 1 && m.params.y0.value === 0, "initial state should be preserved");
  assert(a.parameters.some(function (p) { return p.id === "omega"; }), "omega should be a parameter");
});

check("demand(t) = 0.6 + 0.3*sin(t/4)\nsolar(t) = cap*max(0,sin(pi*(t-6)/12))\ngas = max(0, demand-solar)\ncap = 0.5\nt in [0, 24]", "sim.txt", "sim", function (m, a, result) {
  assert(Object.keys(m.exprs).join(",") === "demand,solar,gas", "sim outputs should be demand,solar,gas");
  assert(Object.keys(m.params).join(",") === "cap", "sim should not treat outputs as parameters");
  assert(result.views.some(function (v) { return v.type === "line"; }), "sim should expose a line view");
});

check("x,demand,solar\n0,1,0.2\n4,2,0.4\n8,3,0.6", "table.csv", "data", function (m) {
  assert(m.data.x.length === 3 && m.data.series.length === 2, "CSV should keep x and both series");
});

var paramDoc = U.IngestParse.parseDocument("parameter;default;min;max;unit\nalpha;1,5;0;3;V", { format: "csv" });
assert(paramDoc.declarations.params.length === 1 && paramDoc.declarations.params[0].value === 1.5 && paramDoc.declarations.params[0].unit === "V", "CSV parameter aliases and decimal comma should survive");

check(JSON.stringify([{ t: 0, demand: 1 }, { t: 4, demand: 2 }]), "records.json", "data", function (m) {
  assert(m.data.x.length === 2 && m.data.series.length === 1, "JSON records should become a data series");
});

check(JSON.stringify({ data: { columns: ["t", "demand"], rows: [{ t: 0, demand: 1 }, { t: 4, demand: 2 }] } }), "nested.json", "data", function (m) {
  assert(m.data.x.length === 2 && m.data.series[0].label === "demand", "Nested JSON rows/columns should become a data series");
});

check('<math><mi>z</mi><mo>=</mo><mfrac><mrow><mi>a</mi><mo>&#x22C5;</mo><mi>sin</mi><mo>(</mo><mi>x</mi><mo>)</mo></mrow><mrow><mn>1</mn><mo>+</mo><msup><mi>y</mi><mn>2</mn></msup></mrow></mfrac></math>', "surface.mathml", "explicit", function (m) {
  assert(m.params.a, "MathML should infer a parameter");
});

check("model Decay\nparameter Real k=0.1;\nReal x(start=1);\nequation\nder(x) = -k*x;\nend Decay;", "decay.mo", "ode", function (m) {
  assert(m.params.k.value === 0.1 && m.params.x0.value === 1, "Modelica parameter and start value should survive");
});

check("z = a·sin(x)\nx ∈ [−2, 2]\na = 1..3", "unicode.txt", "explicit", function (m) {
  assert(m.domain.x[0] === -2 && m.domain.x[1] === 2 && m.params.a.min === 1 && m.params.a.max === 3, "Unicode range and a..b parameter range should survive");
});
check("z = a*sin(x)\na [V]", "units.txt", "explicit", function (m) {
  assert(m.params.a.unit === "V", "Standalone unit declarations should attach to parameters");
});
check("f[x_, y_] := a*Sin[x] + b*y\na = 2\nb = 1\nx = 0..3\ny = 0..3", "surface.wl", "explicit", function (m) {
  assert(m.params.a.value === 2 && m.params.b.value === 1, "Mathematica definitions and pattern underscores should survive");
});
check("z = a*sin(x)\nx = 0:0.1:6\na = 1:0.5:3", "surface.m", "explicit", function (m) {
  assert(m.domain.x[1] === 6 && m.params.a.step === 0.5, "MATLAB colon ranges should set domains and parameter steps");
});

check("def f(x,y):\n    return a*sin(x)+b*y\na=1\nb=0.5\nx in [0,3]\ny in [0,3]", "surface.py", "explicit", function (m) {
  assert(m.params.a.value === 1 && m.params.b.value === 0.5, "Python parameters should survive");
});

check("z = a.*sin(x) + b.*y;\na=1; b=0.5;", "surface.m", "explicit", function (m) {
  assert(m.params.a.value === 1 && m.params.b.value === 0.5, "MATLAB parameters should survive");
});

check("z = a Sin[x] + b y\na=1\nb=0.5", "surface.wl", "explicit", function (m) {
  assert(m.params.a.value === 1 && m.params.b.value === 0.5, "Mathematica parameters should survive");
});

check('<sbml><model id="m"><listOfParameters><parameter id="k" value="0.1"/></listOfParameters><listOfSpecies><species id="A" initialConcentration="1"/></listOfSpecies><listOfRules><rateRule variable="A"><math><apply><minus/><apply><times/><ci>k</ci><ci>A</ci></apply></apply></math></rateRule></listOfRules></model></sbml>', "decay.sbml", "ode", function (m) {
  assert(m.params.A0.value === 1, "SBML initial concentration should become A0");
});

check("A = [[1, 2], [3, 4]]", "matrix.txt", "matrix", function (m) {
  assert(m.params.a.value === 1 && m.params.d.value === 4, "matrix entries should become a,b,c,d");
});

check("A = [1 2; 3 4];", "matrix-plain.txt", "matrix", function (m) {
  assert(m.params.a.value === 1 && m.params.d.value === 4, "plain matrix entries should become a,b,c,d");
});

check("\\begin{aligned}\nz &= \\frac{a\\sin x}{1+y^2} \\\\\na &= 2 \\\\\nx &\\in [-3,3] \\\\\ny &\\in [-2,2]\n\\end{aligned}", "aligned.tex", "explicit", function (m) {
  assert(m.params.a.value === 2, "aligned LaTeX parameter should survive");
  assert(m.domain.x[0] === -3 && m.domain.y[1] === 2, "aligned LaTeX domains should survive");
});

check("z = a*x + b*y\na = 1,5\nb = 2\nx in [0,1]\ny = 2..5", "decimal-comma.txt", "explicit", function (m) {
  assert(Math.abs(m.params.a.value - 1.5) < 1e-9, "decimal comma parameter should survive");
  assert(m.domain.y[0] === 2 && m.domain.y[1] === 5, "range with .. should survive");
});

var docxXml = '<w:document xmlns:w="w" xmlns:m="m"><w:body><w:p><m:oMath><m:f><m:num><m:r><m:t>a</m:t></m:r><m:r><m:t>sin</m:t></m:r><m:d><m:e><m:r><m:t>x</m:t></m:r></m:e></m:d></m:num><m:den><m:r><m:t>1+</m:t></m:r><m:sSup><m:e><m:r><m:t>y</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:den></m:f></m:oMath></w:p></w:body></w:document>';
var docxText = U.IngestDocx.extractText(docxXml);
assert(/\(\(a sin\(x\)\)\/\(1\+\(y\)\^\(2\)\)\)/.test(docxText), "DOCX OMML fraction should flatten: " + docxText);

check(JSON.stringify({ nodes: [{ id: "a" }, { id: "b" }], edges: [{ source: "a", target: "b", weight: 2 }] }), "graph.json", "graph", function (m) {
  assert(m.data.nodes.length === 2 && m.data.edges.length === 1, "graph data should survive");
});

check("x^2 + y^2 - r^2 = 0\nr = 1.5\nx in [-3, 3]\ny in [-3, 3]", "circle.txt", "implicit2d", function (m) {
  assert(m.params.r.value === 1.5, "implicit radius should be a parameter");
});

check("x = cos(u)*sin(v)\ny = sin(u)*sin(v)\nz = cos(v)\nu in [0, 6.28]\nv in [0, 3.14]", "sphere.txt", "parametric", function (m) {
  assert(m.exprs.x && m.exprs.y && m.exprs.z, "parametric surface needs x,y,z");
});

check("min f = (x-1)^2 + (y+2)^2\nx in [-5, 5]\ny in [-5, 5]", "opt.txt", "optimization", function (m) {
  assert(m.exprs.f && m.params.iterations, "optimization needs f and iterations");
});

check("x_{n+1} = r*x_n*(1-x_n)\nr = 3.2\nx0 = 0.4", "map.txt", "map", function (m) {
  assert(m.exprs.map && m.params.r, "map needs map expression and r");
  assert(!/[\[\]]/.test(m.exprs.map), "map state index notation should be normalized");
});

check(JSON.stringify({ models: [{ id: "json-surface", family: "explicit", exprs: { z: "x^2+y^2" } }] }), "models.json", "explicit", function (m) {
  assert(m.id === "json-surface", "JSON ModelSpec id should survive");
});

(function () {
  var r = U.Ingest.analyze("%PDF-1.7 binary", { name: "paper.pdf" });
  assert(!r.ok && r.diagnostics.some(function (d) { return d.code === "format.pdf"; }), "PDF should fail with an actionable diagnostic");
})();

(function () {
  var r = U.Ingest.analyze("this is just prose without equations", { name: "prose.txt" });
  assert(!r.ok, "prose without equations should not invent a model");
})();

(function () {
  U.Ingest.registerAdapter({
    id: "test-adapter", label: "Test adapter",
    detect: function (ctx) { return ctx.name === "custom.bin"; },
    parse: function () { return { ok: true, format: "adapter", candidates: [{ id: "adapter-model", family: "explicit", exprs: { z: "x+y" } }], diagnostics: [], confidence: 1 }; }
  });
  assert(U.Ingest.listAdapters().length === 1, "custom adapter should be listed");
})();

console.log(failures.length ? ("INGEST CHECK FAILED · " + failures.length + " failure(s)") : "INGEST CHECK PASSED · " + U.Ingest.formats.length + " formats, all families compute");
process.exit(failures.length ? 1 : 0);

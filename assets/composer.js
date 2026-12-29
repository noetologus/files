/* U3VE composer + support matrix + architecture views. */
(function (global) {
  "use strict";
  var U = global.U3VE;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = U.App.esc;

  var FAMILIES = [
    { id: "ingest", label: "Import any model" },
    { id: "explicit", label: "z = f(x,y)" },
    { id: "parametric", label: "x(u,v), y(u,v), z(u,v)" },
    { id: "implicit2d", label: "F(x,y) = 0" },
    { id: "implicit3d", label: "F(x,y,z) = 0" },
    { id: "vector", label: "F(x,y)" },
    { id: "ode", label: "dx/dt = f(x,t)" },
    { id: "optimization", label: "min f(x,y)" },
    { id: "map", label: "xₙ₊₁ = f(xₙ)" },
    { id: "json", label: "Import JSON" },
    { id: "csv", label: "Import CSV" }
  ];

  var DEFAULTS = {
    ingest: {
      title: "Imported model",
      ingestText: "",
      ingestName: ""
    },
    explicit: { title: "Composed surface", z: "a*sin(x)*cos(y)+b*x", xmin: -5, xmax: 5, ymin: -5, ymax: 5 },
    parametric: { title: "Composed parametric surface", x: "(R+r*cos(v))*cos(u)", y: "(R+r*cos(v))*sin(u)", z: "r*sin(v)", umin: 0, umax: 6.283, vmin: 0, vmax: 6.283 },
    implicit2d: { title: "Composed implicit curve", F: "x^2+y^2-r^2", xmin: -3, xmax: 3, ymin: -3, ymax: 3 },
    implicit3d: { title: "Composed implicit surface", F: "x^2+y^2+z^2-r^2", xmin: -2, xmax: 2, ymin: -2, ymax: 2, zmin: -2, zmax: 2 },
    vector: { title: "Composed vector field", fx: "x", fy: "y", xmin: -3, xmax: 3, ymin: -3, ymax: 3 },
    ode: { title: "Composed dynamical system", dx: "y", dy: "-omega^2*x", dz: "", tmin: 0, tmax: 20, dt: 0.01, x0: 1, y0: 0, z0: 0 },
    optimization: { title: "Composed optimization problem", f: "x^2+y^2", constraint: "", xmin: -3, xmax: 3, ymin: -3, ymax: 3, x0: -2, y0: 2, lr: 0.1, iterations: 60 },
    map: { title: "Composed iterative map", map: "r*x*(1-x)", rmin: 2.4, rmax: 4, x0: 0.4, n: 80 },
    json: {
      title: "Imported model",
      json: JSON.stringify({
        id: "imported-energy-day", family: "sim", title: "Imported energy day",
        exprs: { demand: "0.6 + 0.3*sin(t/4)", solar: "solarCap*max(0, sin(pi*(t-6)/12))", gas: "max(0, demand-solar)" },
        domain: { t: [0, 24] },
        params: { solarCap: { label: "Solar capacity", min: 0, max: 1, step: 0.01, value: 0.5, unit: "p.u.", group: "Generation" } },
        sim: {
          duration: 24, steps: 97, cursor: 12,
          series: [
            { id: "demand", label: "Demand", unit: "GW", color: "#ffb15c" },
            { id: "solar", label: "Solar", unit: "GW", color: "#3ddc97" },
            { id: "gas", label: "Gas", unit: "GW", color: "#ff6b9d" }
          ],
          stacked: ["solar", "gas"], radar: ["demand", "solar", "gas"]
        },
        fixtures: [{ label: "gas >= 0", expr: "gas", vars: { t: 12 }, mode: "min", expected: 0 }]
      }, null, 2)
    },
    csv: {
      title: "Imported CSV",
      csv: "x,demand,solar\n0,0.42,0.00\n4,0.55,0.10\n8,0.82,0.38\n12,0.91,0.52\n16,0.88,0.31\n20,0.76,0.08\n24,0.48,0.00"
    }
  };

  var EXAMPLES = {
    ingest: [
      { label: "LaTeX surface", v: { ingestText: "\\documentclass{article}\n\\begin{document}\nz = \\frac{a \\sin(x)}{1+y^2}, \\quad a=2, \\quad x\\in[-3,3],\\; y\\in[-2,2]\n\\end{document}" } },
      { label: "ODE system", v: { ingestText: "dx/dt = y\ndy/dt = -omega^2*x\nomega = 1.0\nx(0) = 1\ny(0) = 0\nt in [0, 20]" } },
      { label: "Messy table", v: { ingestText: "time; demand; solar\n0; 0,42; 0,00\n4; 0,55; 0,10\n8; 0,82; 0,38\n12; 0,91; 0,52\n16; 0,88; 0,31\n20; 0,76; 0,08\n24; 0,48; 0,00" } },
      { label: "MathML", v: { ingestText: '<math xmlns="http://www.w3.org/1998/Math/MathML"><mrow><mi>z</mi><mo>=</mo><mfrac><mrow><mi>a</mi><mo>&#x22C5;</mo><mi>sin</mi><mo>(</mo><mi>x</mi><mo>)</mo></mrow><mrow><mn>1</mn><mo>+</mo><msup><mi>y</mi><mn>2</mn></msup></mrow></mfrac></mrow></math>' } }
    ],
    explicit: [
      { label: "Interference", v: { z: "a*sin(x)*cos(y)+b*x" } },
      { label: "Sinc", v: { z: "sin(sqrt(x^2+y^2)+1e-9)/(sqrt(x^2+y^2)+1e-9)", xmin: -10, xmax: 10, ymin: -10, ymax: 10 } },
      { label: "Gaussian", v: { z: "a*exp(-b*(x^2+y^2))", xmin: -3, xmax: 3, ymin: -3, ymax: 3 } },
      { label: "Ripple", v: { z: "a*sin(b*sqrt(x^2+y^2))", xmin: -6, xmax: 6, ymin: -6, ymax: 6 } }
    ],
    parametric: [
      { label: "Sphere", v: { x: "R*sin(u)*cos(v)", y: "R*sin(u)*sin(v)", z: "R*cos(u)", umin: 0, umax: 3.1416, vmin: 0, vmax: 6.283 } },
      { label: "Torus", v: { x: "(R+r*cos(v))*cos(u)", y: "(R+r*cos(v))*sin(u)", z: "r*sin(v)" } },
      { label: "Möbius", v: { x: "(1+v/2*cos(u/2))*cos(u)", y: "(1+v/2*cos(u/2))*sin(u)", z: "v/2*sin(u/2)", umin: 0, umax: 6.283, vmin: -1, vmax: 1 } }
    ],
    implicit2d: [
      { label: "Circle", v: { F: "x^2+y^2-r^2" } },
      { label: "Ellipse", v: { F: "x^2/a^2+y^2/b^2-1" } },
      { label: "Lemniscate", v: { F: "(x^2+y^2)^2-a^2*(x^2-y^2)", xmin: -2, xmax: 2, ymin: -2, ymax: 2 } },
      { label: "Heart", v: { F: "(x^2+y^2-1)^3-x^2*y^3", xmin: -1.6, xmax: 1.6, ymin: -1.6, ymax: 1.6 } }
    ],
    implicit3d: [
      { label: "Sphere", v: { F: "x^2+y^2+z^2-r^2" } },
      { label: "Torus", v: { F: "(x^2+y^2+z^2+R^2-r^2)^2-4*R^2*(x^2+y^2)", zmin: -1.5, zmax: 1.5 } },
      { label: "Gyroid", v: { F: "sin(a*x)*cos(a*y)+sin(a*y)*cos(a*z)+sin(a*z)*cos(a*x)", xmin: -3.14, xmax: 3.14, ymin: -3.14, ymax: 3.14, zmin: -3.14, zmax: 3.14 } }
    ],
    vector: [
      { label: "Radial", v: { fx: "x", fy: "y" } },
      { label: "Vortex", v: { fx: "-y", fy: "x" } },
      { label: "Saddle", v: { fx: "x", fy: "-y" } }
    ],
    ode: [
      { label: "Harmonic", v: { dx: "y", dy: "-omega^2*x", dz: "", tmax: 20, x0: 1, y0: 0 } },
      { label: "Damped", v: { dx: "y", dy: "-2*zeta*omega*y-omega^2*x", dz: "", tmax: 30, x0: 1, y0: 0 } },
      { label: "Lorenz", v: { dx: "sigma*(y-x)", dy: "x*(rho-z)-y", dz: "x*y-beta*z", tmax: 35, dt: 0.005, x0: 0.1, y0: 0, z0: 0 } }
    ],
    optimization: [
      { label: "Paraboloid", v: { f: "x^2+y^2", constraint: "", x0: -2.2, y0: 1.8, lr: 0.1, iterations: 60 } },
      { label: "Rosenbrock", v: { f: "(1-x)^2+100*(y-x^2)^2", constraint: "", xmin: -2, xmax: 2, ymin: -1, ymax: 3, x0: -1.2, y0: 1, lr: 0.0015, iterations: 220 } },
      { label: "Constrained", v: { f: "(x-1)^2+(y-1)^2", constraint: "x+y-1", x0: -1.8, y0: -1.8, lr: 0.08, iterations: 80 } }
    ],
    map: [
      { label: "Logistic", v: { map: "r*x*(1-x)", rmin: 2.4, rmax: 4, x0: 0.4, n: 80 } },
      { label: "Sine map", v: { map: "r*sin(pi*x)", rmin: 0.6, rmax: 1, x0: 0.4, n: 80 } }
    ],
    json: [{ label: "Simulation model", v: {} }, { label: "Reset example", v: {} }],
    csv: [{ label: "Two series", v: {} }]
  };

  function field(key, label, value, full, kind, hint) {
    return '<div class="field' + (full ? " full" : "") + '"><label>' + esc(label) + '</label><input data-field="' + key + '" data-kind="' + (kind || "text") + '" value="' + esc(value) + '"' + (hint ? ' placeholder="' + esc(hint) + '"' : "") + "/></div>";
  }
  function numField(key, label, value) { return field(key, label, value, false, "number"); }
  function area(key, label, value, hint) {
    return '<div class="field full"><label>' + esc(label) + '</label><textarea class="compose-area" data-field="' + key + '" data-kind="text" placeholder="' + esc(hint || "") + '">' + esc(value) + "</textarea></div>";
  }
  function fileField(key, label, accept) {
    return '<div class="field full"><label>' + esc(label) + '</label><input type="file" data-import-file="' + key + '" accept="' + esc(accept) + '"/></div>';
  }

  function fieldsHTML(f) {
    var v = U.App.state.composer.values;
    var h = field("title", "Model title", v.title, true);
    if (f === "ingest") {
      h += '<div class="field full"><label>Paste a model in any supported notation</label><textarea class="compose-area ingest-area" data-field="ingestText" data-kind="text" placeholder="z = a*sin(x)*cos(y) + b*x&#10;a = 1.5&#10;x in [0, 10]&#10;... or LaTeX, MathML, CSV, JSON, Modelica, SBML, Python, MATLAB, DOCX">' + esc(v.ingestText || "") + '</textarea></div>';
      h += '<div class="field full"><label>…or load a file</label><input type="file" data-ingest-file="1" accept=".txt,.md,.tex,.latex,.mathml,.mml,.xml,.json,.csv,.tsv,.py,.m,.mo,.sbml,.cellml,.ipynb,.docx,.nb,.wl,.wls"/></div>';
      h += '<input type="hidden" data-field="ingestName" data-kind="text" value="' + esc(v.ingestName || "") + '"/>';
      h += '<div class="ingest-hint">Detected format, inferred variables, parameters, domains, units and family are shown below. Nothing is executed; every expression is compiled by the same safe AST parser as the rest of the stand.</div>';
      h += '<div class="ingest-candidates" id="ingest-candidates"></div>';
    } else if (f === "explicit") {
      h += field("z", "z = f(x, y)", v.z, true, "text", "a*sin(x)*cos(y)+b*x");
      h += numField("xmin", "x min", v.xmin) + numField("xmax", "x max", v.xmax) + numField("ymin", "y min", v.ymin) + numField("ymax", "y max", v.ymax);
    } else if (f === "parametric") {
      h += field("x", "x(u, v)", v.x, true) + field("y", "y(u, v)", v.y, true) + field("z", "z(u, v)", v.z, true);
      h += numField("umin", "u min", v.umin) + numField("umax", "u max", v.umax) + numField("vmin", "v min", v.vmin) + numField("vmax", "v max", v.vmax);
    } else if (f === "implicit2d") {
      h += field("F", "F(x, y) = 0", v.F, true);
      h += numField("xmin", "x min", v.xmin) + numField("xmax", "x max", v.xmax) + numField("ymin", "y min", v.ymin) + numField("ymax", "y max", v.ymax);
    } else if (f === "implicit3d") {
      h += field("F", "F(x, y, z) = 0", v.F, true);
      h += numField("xmin", "x min", v.xmin) + numField("xmax", "x max", v.xmax) + numField("ymin", "y min", v.ymin) + numField("ymax", "y max", v.ymax) + numField("zmin", "z min", v.zmin) + numField("zmax", "z max", v.zmax);
    } else if (f === "vector") {
      h += field("fx", "Fx(x, y)", v.fx, true) + field("fy", "Fy(x, y)", v.fy, true);
      h += numField("xmin", "x min", v.xmin) + numField("xmax", "x max", v.xmax) + numField("ymin", "y min", v.ymin) + numField("ymax", "y max", v.ymax);
    } else if (f === "ode") {
      h += field("dx", "dx/dt", v.dx, true) + field("dy", "dy/dt", v.dy, true) + field("dz", "dz/dt (optional)", v.dz, true, "text", "leave empty for a 2D system");
      h += numField("tmin", "t min", v.tmin) + numField("tmax", "t max", v.tmax) + numField("dt", "dt", v.dt) + numField("x0", "x₀", v.x0) + numField("y0", "y₀", v.y0) + numField("z0", "z₀ (3D)", v.z0);
    } else if (f === "optimization") {
      h += field("f", "min f(x, y)", v.f, true) + field("constraint", "constraint g(x,y) ≤ 0 (optional)", v.constraint, true);
      h += numField("xmin", "x min", v.xmin) + numField("xmax", "x max", v.xmax) + numField("ymin", "y min", v.ymin) + numField("ymax", "y max", v.ymax);
      h += numField("x0", "start x", v.x0) + numField("y0", "start y", v.y0) + numField("lr", "learning rate", v.lr) + numField("iterations", "iterations", v.iterations);
    } else if (f === "map") {
      h += field("map", "xₙ₊₁ = f(xₙ, r)", v.map, true);
      h += numField("rmin", "r min", v.rmin) + numField("rmax", "r max", v.rmax) + numField("x0", "x₀", v.x0) + numField("n", "iterations", v.n);
    } else if (f === "json") {
      h += area("json", "ModelSpec JSON", v.json, '{"id":"...","family":"sim","exprs":{...},"domain":{...},"params":{...}}');
      h += fileField("json", "…or load a .json file", ".json,application/json");
    } else if (f === "csv") {
      h += area("csv", "CSV data (first row = headers, first column = x)", v.csv, "x,y1,y2\n0,1,2");
      h += fileField("csv", "…or load a .csv file", ".csv,text/csv");
    }
    return '<div class="compose-grid">' + h + "</div>";
  }

  function read() {
    var o = {};
    $$("[data-field]", $("#modal-body")).forEach(function (el) {
      var k = el.getAttribute("data-field"), v = el.value;
      if (el.getAttribute("data-kind") === "number") v = parseFloat(v);
      o[k] = v;
    });
    return o;
  }

  function detectFamily(m) {
    var e = m.exprs || {};
    if (m.family) return m.family;
    if (m.sim) return "sim";
    if (m.data) return "data";
    if (e.dx || e.dy || e.dz) return "ode";
    if (e.map) return "map";
    if (e.F) return m.dimension === 3 ? "implicit3d" : "implicit2d";
    if (e.x && e.y && e.z) return "parametric";
    if (e.fx && e.fy) return "vector";
    if (e.f) return "optimization";
    if (e.z) return "explicit";
    return "explicit";
  }
  function buildJSON(v) {
    var raw = v.json;
    if (!raw || !String(raw).trim()) return { error: "JSON is empty." };
    var m;
    /* v32.5 (COMP-JSON-01): a pasted ModelSpec arrives inside ```json fences,
       with trailing commas or cut at the token limit; clean it before saying
       the JSON does not parse. */
    try {
      m = U.sanitizeAndRepairJson ? U.sanitizeAndRepairJson(raw) : JSON.parse(raw);
    } catch (e) { return { error: "JSON parse: " + e.message }; }
    if (Array.isArray(m)) m = m[0];
    if (!m || typeof m !== "object") return { error: "JSON must be a ModelSpec object." };
    m.family = detectFamily(m);
    var known = FAMILIES.map(function (f) { return f.id; });
    if (known.indexOf(m.family) < 0 && ["sim", "data", "probability", "matrix", "graph", "regression"].indexOf(m.family) < 0) {
      return { error: "Unknown family '" + m.family + "'. Supported: " + known.join(", ") + ", sim, data." };
    }
    if (!m.exprs && m.expression) {
      var key = ["implicit2d","implicit3d"].includes(m.family) ? "F" : m.family === "ode" ? "dx" : m.family === "map" ? "map" : m.family === "optimization" ? "f" : "z";
      m.exprs = {}; m.exprs[key] = m.expression;
    }
    if (!m.exprs && !m.data) return { error: "ModelSpec needs 'exprs' (or 'expression') or 'data'." };
    Object.keys(m.exprs || {}).forEach(function (k) {
      if (!m.exprs[k] || !String(m.exprs[k]).trim()) return;
      var t = Expr.tryCompile(m.exprs[k]);
      if (!t.ok) throw new Error("Expression '" + k + "': " + t.error);
    });
    Object.keys(m.params || {}).forEach(function (k) {
      var p = m.params[k];
      if (!p || typeof p !== "object") throw new Error("Parameter '" + k + "' must be an object.");
      if (p.min != null && p.max != null && p.min > p.max) throw new Error("Parameter '" + k + "' has min > max.");
      if (p.value != null && p.min != null && p.value < p.min) throw new Error("Parameter '" + k + "' value is below min.");
      if (p.value != null && p.max != null && p.value > p.max) throw new Error("Parameter '" + k + "' value is above max.");
    });
    if (!m.id) m.id = "custom-" + Date.now().toString(36);
    if (!m.title) m.title = v.title || "Imported model";
    m.custom = true; m.version = m.version || "1.0"; m._compiled = null;
    m.sources = m.sources || ["Imported ModelSpec JSON"];
    return { model: m };
  }
  function parseCSV(text) {
    var lines = String(text || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length < 2) return null;
    var d = lines[0].indexOf(";") >= 0 && lines[0].indexOf(",") < 0 ? ";" : (lines[0].indexOf("\t") >= 0 ? "\t" : ",");
    var rows = lines.map(function (l) { return l.split(d).map(function (c) { return c.trim(); }); });
    return rows;
  }
  function buildCSV(v) {
    var rows = parseCSV(v.csv);
    if (!rows) return { error: "CSV needs a header and at least one data row." };
    var head = rows[0], data = rows.slice(1);
    var firstNumeric = data.every(function (r) { return isFinite(parseFloat(r[0])); });
    var xs = [], series = head.slice(1).map(function (h, i) { return { label: h || ("y" + (i + 1)), data: [] }; });
    data.forEach(function (r, i) {
      var x = firstNumeric ? parseFloat(r[0]) : i;
      if (!isFinite(x)) return;
      xs.push(x);
      series.forEach(function (s, j) { var n = parseFloat(r[j + 1]); s.data.push(isFinite(n) ? n : NaN); });
    });
    if (xs.length < 2) return { error: "CSV needs at least two numeric rows." };
    series = series.filter(function (s) { return s.data.some(function (n) { return isFinite(n); }); });
    if (!series.length) return { error: "CSV needs at least one numeric series." };
    var id = "custom-" + Date.now().toString(36);
    return {
      model: {
        id: id, custom: true, version: "1.0", family: "data",
        title: v.title || "Imported CSV", description: "Data-driven model imported from CSV.",
        formulaText: "CSV · " + series.length + " series · " + xs.length + " points",
        data: { x: xs, series: series, xLabel: head[0] || "x", yLabel: "value" },
        domain: { x: [Math.min.apply(null, xs), Math.max.apply(null, xs)] },
        params: {}, sources: ["CSV import"]
      }
    };
  }

  function build(v) {
    var f = U.App.state.composer.family, exprs = {}, domain = {}, params = {}, model;
    if (f === "ingest") return buildIngest(v);
    if (f === "json") { try { return buildJSON(v); } catch (e) { return { error: e.message }; } }
    if (f === "csv") return buildCSV(v);
    function check(k, src) { if (!src || !String(src).trim()) return "Expression '" + k + "' is empty."; var t = Expr.tryCompile(src); return t.ok ? null : "Expression '" + k + "': " + t.error; }
    var err = null;
    if (f === "explicit") { err = check("z", v.z); exprs.z = v.z; domain = { x: [v.xmin, v.xmax], y: [v.ymin, v.ymax] }; }
    else if (f === "parametric") { err = check("x", v.x) || check("y", v.y) || check("z", v.z); exprs = { x: v.x, y: v.y, z: v.z }; domain = { u: [v.umin, v.umax], v: [v.vmin, v.vmax] }; }
    else if (f === "implicit2d") { err = check("F", v.F); exprs.F = v.F; domain = { x: [v.xmin, v.xmax], y: [v.ymin, v.ymax] }; }
    else if (f === "implicit3d") { err = check("F", v.F); exprs.F = v.F; domain = { x: [v.xmin, v.xmax], y: [v.ymin, v.ymax], z: [v.zmin, v.zmax] }; }
    else if (f === "vector") { err = check("fx", v.fx) || check("fy", v.fy); exprs = { fx: v.fx, fy: v.fy }; domain = { x: [v.xmin, v.xmax], y: [v.ymin, v.ymax] }; }
    else if (f === "ode") {
      err = check("dx", v.dx) || check("dy", v.dy);
      if (v.dz && String(v.dz).trim()) { err = err || check("dz", v.dz); exprs.dz = v.dz; }
      exprs.dx = v.dx; exprs.dy = v.dy; domain = { t: [v.tmin, v.tmax] };
      params = { x0: { label: "Initial x", min: -5, max: 5, step: 0.01, value: v.x0, group: "Initial state" }, y0: { label: "Initial y", min: -5, max: 5, step: 0.01, value: v.y0, group: "Initial state" }, tmax: { label: "Time horizon", min: 1, max: 100, step: 1, value: v.tmax, unit: "s", group: "Integration" }, dt: { label: "Step dt", min: 0.001, max: 0.05, step: 0.001, value: v.dt, unit: "s", group: "Integration" } };
      if (exprs.dz) params.z0 = { label: "Initial z", min: -5, max: 5, step: 0.01, value: v.z0, group: "Initial state" };
    } else if (f === "optimization") {
      err = check("f", v.f); if (v.constraint && String(v.constraint).trim()) { err = err || check("constraint", v.constraint); exprs.constraint = v.constraint; }
      exprs.f = v.f; domain = { x: [v.xmin, v.xmax], y: [v.ymin, v.ymax] };
      params = { x0: { label: "Start x", min: -5, max: 5, step: 0.01, value: v.x0, group: "Start" }, y0: { label: "Start y", min: -5, max: 5, step: 0.01, value: v.y0, group: "Start" }, lr: { label: "Learning rate", min: 0.0001, max: 0.5, step: 0.0001, value: v.lr, group: "Algorithm" }, iterations: { label: "Iterations", min: 5, max: 600, step: 1, value: v.iterations, group: "Algorithm", dataType: "integer" } };
    } else if (f === "map") {
      err = check("map", v.map); exprs.map = v.map; domain = { x: [0, 1], n: [0, 200] };
      params = { r: { label: "Control r", min: v.rmin, max: v.rmax, step: 0.001, value: (v.rmin + v.rmax) / 2, group: "Map" }, x0: { label: "Initial x₀", min: 0.01, max: 0.99, step: 0.01, value: v.x0, group: "Initial state" }, n: { label: "Iterations", min: 10, max: 300, step: 1, value: v.n, group: "Map", dataType: "integer" } };
    }
    if (err) return { error: err };
    model = {
      id: "custom-" + Date.now().toString(36), custom: true, version: "1.0", family: f,
      title: v.title || "Composed " + f, description: "Composed in the U3VE model composer.",
      formulaText: f === "explicit" ? "z = " + v.z : f === "parametric" ? "parametric surface" : ["implicit2d","implicit3d"].includes(f) ? "F = 0" : f === "vector" ? "F(x,y)" : f === "ode" ? "ODE system" : f === "optimization" ? "min f" : "iterative map",
      exprs: exprs, domain: domain, params: params, sources: ["Composed in U3VE"]
    };
    if (f === "ode") model.state = exprs.dz ? ["x", "y", "z"] : ["x", "y"];
    if (f === "map") { model.state = ["x"]; model.mapType = "custom"; model.bifurcation = [v.rmin, v.rmax]; model.bifurcationSamples = 420; }
    return { model: model };
  }

  /* v32.5 §2.3: a multi-line system is reported as a structured list — the
     equations it was split into, the variables and the parameters. The preview
     used to give counts only, which hid a wrong split. */
  function ingestListsHTML(model) {
    if (!model) return "";
    var eqs = Object.keys(model.exprs || {}).map(function (k) { return k + " = " + model.exprs[k]; });
    var vars = Array.isArray(model.state) ? model.state : [];
    var params = Object.keys(model.params || {});
    function list(title, items) {
      if (!items.length) return "";
      return '<div class="ingest-list-block"><b>' + esc(title) + " (" + items.length + ")</b><ul>" +
        items.slice(0, 12).map(function (x) { return "<li>" + esc(String(x)) + "</li>"; }).join("") + "</ul></div>";
    }
    return list("Equations", eqs) + list("Variables", vars) + list("Parameters", params);
  }
  function ingestDiagnosticsHTML(r) {
    var list = (r.diagnostics || []).slice(0, 8);
    if (!list.length) return "";
    return '<div class="ingest-diags">' + list.map(function (d) {
      return '<div class="ingest-diag ' + esc(d.severity || "info") + '"><b>' + esc(d.code || "info") + '</b> ' + esc(d.message || "") + "</div>";
    }).join("") + "</div>";
  }
  function renderIngestCandidates(r) {
    var host = $("#ingest-candidates"); if (!host) return;
    if (!r) { host.innerHTML = ""; return; }
    var selected = U.App.state.composer.ingestSelected || 0;
    var head = '<div class="ingest-summary"><b>' + esc(r.format || "unknown") + '</b> · confidence ' + Math.round((r.confidence || 0) * 100) + '% · ' + (r.stats ? r.stats.equations + " equations · " + r.stats.params + " declared params" : "") + '</div>';
    var list = (r.candidates || []).map(function (c, i) {
      var ing = c.ingest || {}, an = ing.analysis || {};
      var warns = (ing.diagnostics || []).filter(function (d) { return ["warn","error"].includes(d.severity); }).length;
      return '<button class="ingest-candidate ' + (i === selected ? "active" : "") + '" data-ingest-candidate="' + i + '">' +
        '<span class="ic-title">' + esc(c.title || c.id) + '</span>' +
        '<span class="ic-meta">' + esc(an.familyLabel || c.family || "model") + ' · ' + Math.round((ing.confidence || 0) * 100) + '%' + (warns ? " · " + warns + " note(s)" : "") + '</span>' +
        '</button>';
    }).join("");
    host.innerHTML = String(head) + (list ? '<div class="ingest-list">' + String(list) + '</div>' : "") + ingestDiagnosticsHTML(r);
  }
  function currentIngest(v) {
    var c = U.App.state.composer;
    if (c.ingestResult && c.ingestResult.text === (v.ingestText || "") && c.ingestResult.sourceName === (v.ingestName || "")) return c.ingestResult;
    var stale = c.ingestResult && c.ingestResult.text !== (v.ingestText || "");
    return U.Ingest.analyze(v.ingestText || "", { name: stale ? "" : (v.ingestName || ""), title: v.title || "" });
  }
  function buildIngest(v) {
    if (!U.Ingest) return { error: "The ingestion module is not loaded." };
    var r = currentIngest(v);
    U.App.state.composer.ingestResult = r;
    var i = U.App.state.composer.ingestSelected || 0;
    if (!r.ok || !r.candidates[i]) {
      var first = (r.diagnostics || []).filter(function (d) { return d.severity === "error"; })[0];
      return { error: first ? first.message : "No supported model was detected." };
    }
    return { model: U.Ingest.toModel(r.candidates[i]) };
  }
  function previewIngest() {
    var box = $("#compose-preview"); if (!box) return null;
    if (!U.Ingest) { box.innerHTML = '<span class="bad">The ingestion module is not loaded.</span>'; return null; }
    var v = read();
    var r = currentIngest(v);
    U.App.state.composer.ingestResult = r;
    if (!r.candidates || !r.candidates.length) {
      U.App.state.composer.previewModel = null;
      renderIngestCandidates(r);
      var first = (r.diagnostics || []).filter(function (d) { return d.severity === "error"; })[0];
      box.innerHTML = '<span class="bad">' + esc(first ? first.message : "No supported model was detected.") + "</span>" + ingestDiagnosticsHTML(r);
      return null;
    }
    if (U.App.state.composer.ingestSelected >= r.candidates.length) U.App.state.composer.ingestSelected = 0;
    var m = U.Ingest.toModel(r.candidates[U.App.state.composer.ingestSelected]);
    var a;
    try { a = U.Analysis.analyze(m); } catch (e) { box.innerHTML = '<span class="bad">' + esc(e.message) + "</span>"; return null; }
    var ps = a.parameters.map(function (p) { return p.symbol + " ∈ [" + U.App.fmtNum(p.min, 2) + ", " + U.App.fmtNum(p.max, 2) + "]"; }).join(" · ") || "none";
    box.innerHTML = '<span class="ok">Detected ' + esc(a.familyLabel) + '</span> · ' + a.independents.length + " independent variable(s) · " + a.parameters.length + " parameter(s)<br>" +
      'Parameters: ' + esc(ps) + '<br>Plan: <b style="color:var(--ink)">' + esc(a.plan.primary.title) + "</b> (" + esc(a.plan.primary.type) + ") · confidence " + Math.round(a.confidence * 100) + "%" +
      ((a.warnings || []).length ? '<br><span style="color:var(--amber)">' + esc(a.warnings[0]) + "</span>" : "") +
      ingestListsHTML(m) + ingestDiagnosticsHTML(r);
    U.App.state.composer.previewModel = m;
    renderIngestCandidates(r);
    return m;
  }
  function preview() {
    var box = $("#compose-preview"); if (!box) return null;
    if (U.App.state.composer.family === "ingest") return previewIngest();
    var v = read(), r = build(v);
    if (r.error) { box.innerHTML = '<span class="bad">' + esc(r.error) + "</span>"; return null; }
    var a;
    try { a = U.Analysis.analyze(r.model); } catch (e) { box.innerHTML = '<span class="bad">' + esc(e.message) + "</span>"; return null; }
    var parse = (a.warnings || []).filter(function (w) { return /failed to parse/.test(w); });
    if (parse.length) { box.innerHTML = '<span class="bad">' + esc(parse.join(" ")) + "</span>"; return null; }
    var ps = a.parameters.map(function (p) { return p.symbol + " ∈ [" + U.App.fmtNum(p.min, 2) + ", " + U.App.fmtNum(p.max, 2) + "]"; }).join(" · ") || "none";
    box.innerHTML = '<span class="ok">Detected ' + esc(a.familyLabel) + "</span> · " + a.independents.length + " independent variable(s) · " + a.parameters.length + " parameter(s)<br>" +
      "Parameters: " + esc(ps) + "<br>Plan: <b style=\"color:var(--ink)\">" + esc(a.plan.primary.title) + "</b> (" + esc(a.plan.primary.type) + ") · confidence " + Math.round(a.confidence * 100) + "%" +
      ((a.warnings || []).length ? '<br><span style="color:var(--amber)">' + esc(a.warnings[0]) + "</span>" : "");
    U.App.state.composer.previewModel = r.model;
    return r.model;
  }

  function create() {
    var m = preview(); if (!m) { U.App.toast("Fix the expression first"); return; }
    U.App.addModel(m); U.App.selectModel(m.id); U.App.closeModal(); U.App.toast("Model composed and analysed");
  }
  /* v32.5 §2.3: create the stand model AND open it in the Workbench in one move —
     the fragments come from the composed model through WorkbenchM2. */
  function createToWorkbench() {
    var m = preview(); if (!m) { U.App.toast("Fix the expression first"); return; }
    U.App.addModel(m);
    var frags = (U.WorkbenchM2 && U.WorkbenchM2.fragmentsFromModel) ? U.WorkbenchM2.fragmentsFromModel(m) : [];
    try {
      localStorage.setItem("u3ve.workbench.seed", JSON.stringify({
        schema: "u3ve.workbench-seed/1.0", source: "composer", at: Date.now(),
        title: m.title || m.id, modelId: m.id, fragments: frags
      }));
    } catch (e) { U.App.toast("Could not store the seed: " + String(e && e.message || e)); return; }
    location.href = "workbench.html?from=composer&seed=1";
  }

  function render() {
    var c = U.App.state.composer;
    var tabs = FAMILIES.map(function (f) { return '<button data-family="' + f.id + '" class="' + (c.family === f.id ? "active" : "") + '">' + esc(f.label) + "</button>"; }).join("");
    var ex = (EXAMPLES[c.family] || []).map(function (e, i) { return '<button data-example="' + i + '">' + esc(e.label) + "</button>"; }).join("");
    var body = '<p>Paste a mathematical model. U3VE parses it, discovers variables and parameters, infers ranges, classifies the family, plans the views and builds a live laboratory. Ranges are marked as auto-suggested, not proven bounds.</p>' +
      '<div class="family-tabs">' + tabs + "</div>" + fieldsHTML(c.family) +
      '<h4>Examples</h4><div class="example-chips">' + ex + "</div>" +
      '<h4>Analysis preview</h4><div class="compose-preview" id="compose-preview">Press “Analyze” to inspect the model before adding it.</div>' +
      '<div class="compose-actions"><button class="btn ghost" data-act="compose-preview" data-action="compose-model">Analyze</button><button class="btn primary" data-act="compose-create">Create stand</button>'
      + '<button class="btn ghost" data-act="compose-to-workbench" data-action="open-workbench" data-testid="open-workbench">Create & open in Workbench</button></div>';
    U.App.openModal("Compose a model", "U3VE · MODEL INGESTION", body);
    setTimeout(preview, 60);
  }

  function open() {
    U.App.state.composer = { family: "explicit", values: Object.assign({}, DEFAULTS.explicit), ingestResult: null, ingestSelected: 0 };
    render();
    bind();
  }
  function bind() {
    var body = $("#modal-body");
    if (body.dataset.composerBound) return;
    body.dataset.composerBound = "1";
    body.addEventListener("click", function (e) {
      var fam = e.target.closest("[data-family]");
      if (fam) {
        var f = fam.getAttribute("data-family");
        U.App.state.composer.family = f;
        U.App.state.composer.values = Object.assign({}, DEFAULTS[f]);
        render(); return;
      }
      var ex = e.target.closest("[data-example]");
      if (ex) {
        var list = EXAMPLES[U.App.state.composer.family] || [], item = list[parseInt(ex.getAttribute("data-example"), 10)];
        if (item) { Object.assign(U.App.state.composer.values, item.v); render(); }
        return;
      }
      var cand = e.target.closest("[data-ingest-candidate]");
      if (cand) {
        U.App.state.composer.ingestSelected = parseInt(cand.getAttribute("data-ingest-candidate"), 10) || 0;
        previewIngest(); return;
      }
      var act = e.target.closest("[data-act]");
      if (!act) return;
      if (act.getAttribute("data-act") === "compose-preview") preview();
      if (act.getAttribute("data-act") === "compose-create") create();
      if (act.getAttribute("data-act") === "compose-to-workbench") createToWorkbench();
    });
    body.addEventListener("change", function (e) {
      var ing = e.target.closest("[data-ingest-file]");
      if (ing) {
        var file = ing.files && ing.files[0];
        if (!file) return;
        if (!U.Ingest) { U.App.toast("Ingestion module is not loaded"); return; }
        U.Ingest.fromFile(file).then(function (r) {
          U.App.state.composer.values.ingestText = r.text || "";
          U.App.state.composer.values.ingestName = file.name || "";
          U.App.state.composer.ingestResult = r;
          U.App.state.composer.ingestSelected = 0;
          render();
          previewIngest();
        }).catch(function (err) {
          U.App.toast("Import failed: " + err.message);
        });
        return;
      }
      var f = e.target.closest("[data-import-file]");
      if (!f) return;
      var file = f.files && f.files[0];
      if (!file) return;
      var key = f.getAttribute("data-import-file");
      var reader = new FileReader();
      reader.onload = function () {
        U.App.state.composer.values[key] = String(reader.result || "");
        render(); preview();
      };
      reader.readAsText(file);
    });
    body.addEventListener("input", function (e) {
      if (!e.target.closest("[data-field]")) return;
      U.App.state.composer.values = read();
      clearTimeout(body._pt);
      body._pt = setTimeout(preview, 380);
    });
  }

  var SUPPORT = [
    { f: "Explicit function z=f(x,y)", s: "implemented", v: "3D surface, contours, 1D slice", c: "sliders, integers", k: "CPU grid sampling", l: "fixed grid; no adaptive refinement", t: "fixtures + finite sampling" },
    { f: "Parametric surface / curve", s: "implemented", v: "mesh, space curve, projections", c: "sliders", k: "CPU parameter grid", l: "fixed parameter grid", t: "bbox + area estimate" },
    { f: "Implicit curve F(x,y)=0", s: "implemented", v: "contour, F height field", c: "sliders", k: "marching squares", l: "grid resolution limits thin features", t: "|F| at contour midpoints" },
    { f: "Implicit surface F(x,y,z)=0", s: "implemented", v: "isosurface, slice", c: "sliders", k: "tetrahedral marching", l: "sampled grid, not an exact CAD kernel", t: "|F| at triangle centroids" },
    { f: "Vector field", s: "implemented", v: "magnitude surface, arrows, streamlines, heatmap", c: "sliders", k: "CPU field sampling + RK4 streamlines", l: "planar fields only", t: "divergence/curl diagnostics" },
    { f: "Dynamical system (ODE)", s: "implemented", v: "3D trajectory, phase portrait, time series, field", c: "initial state, parameters, horizon", k: "fixed-step RK4", l: "no adaptive/stiff solver", t: "dt vs dt/2 comparison" },
    { f: "Iterative map", s: "implemented", v: "bifurcation, cobweb, sequence", c: "control parameter, x₀, n", k: "iteration + parameter sweep", l: "finite parameter sampling", t: "Lyapunov estimate" },
    { f: "Optimization", s: "implemented", v: "landscape, contours + path, convergence", c: "start, step scale, iterations", k: "damped Newton + backtracking", l: "local method; numeric Hessian", t: "gradient norm at final point" },
    { f: "Probability / statistics", s: "implemented", v: "density, histogram, sample cloud, joint surface", c: "distribution parameters", k: "closed-form densities + seeded sampling", l: "normal, mixture, bivariate; custom density partial", t: "numerical integral ≈ 1" },
    { f: "Linear algebra / matrix", s: "implemented", v: "plane transform, heatmap, eigenvalue spectrum", c: "matrix entries", k: "2×2 analytic eigen-decomposition", l: "2×2 only in this prototype", t: "det/eigen consistency" },
    { f: "Graph / network", s: "implemented", v: "force layout, adjacency heatmap, PageRank", c: "data-driven", k: "force-directed heuristic + PageRank", l: "layout is not a unique embedding", t: "PageRank sum = 1" },
    { f: "Regression", s: "implemented", v: "scatter + fit, residuals, SSE landscape", c: "data-driven", k: "linear least squares", l: "linear model only", t: "normal equation residual" },
    { f: "Simulation scenario outputs(t)", s: "implemented", v: "line, stacked, radar, bar, scatter", c: "sliders, drivers, time cursor, play/pause/speed", k: "expression evaluation over a time grid; dependency-ordered outputs", l: "precomputed scenario; not a state-space solver unless the model says so", t: "fixtures + finite sampling + unit groups" },
    { f: "ModelSpec JSON / CSV ingestion", s: "implemented", v: "whatever the imported family supports", c: "generated from params / none", k: "validated ModelSpec or numeric rows", l: "malformed ranges and expressions are rejected", t: "parse + range + numeric-row checks" },
    { f: "Generic data series", s: "fallback", v: "line chart", c: "none", k: "direct plotting", l: "no mathematical analysis", t: "—" },
    { f: "ML / tensors / volume / CFD", s: "out of scope", v: "—", c: "—", k: "—", l: "requires a different compute and rendering backend", t: "—" }
  ];
  function support() {
    var rows = SUPPORT.map(function (x) {
      var cls = x.s === "implemented" ? "green" : x.s === "out of scope" ? "pink" : "amber";
      return "<tr><td>" + esc(x.f) + '</td><td><span class="pill ' + cls + '">' + esc(x.s) + "</span></td><td>" + esc(x.v) + "</td><td>" + esc(x.c) + "</td><td>" + esc(x.k) + "</td><td>" + esc(x.l) + "</td><td>" + esc(x.t) + "</td></tr>";
    }).join("");
    U.App.openModal("Model support matrix", "U3VE · HONEST SUPPORT", '<p>A family is marked <b>implemented</b> only when analysis, planning, controls, runtime, renderer and a validation check all exist. A beautiful picture without a working runtime is not support.</p><table class="support-table"><thead><tr><th>family</th><th>status</th><th>visualizers</th><th>controls</th><th>compute</th><th>limitations</th><th>validation</th></tr></thead><tbody>' + rows + "</tbody></table>");
  }
  function architecture() {
    var pipe = ["INPUT MODEL", "NORMALIZE", "PARSE AST", "ANALYZE", "CLASSIFY", "PLAN", "SYNTHESISE CONTROLS", "SCENE SPEC", "COMPILE", "EXECUTE", "VALIDATE", "RENDER", "EXPERIMENT"];
    var chips = pipe.map(function (p, i) { return '<span>' + esc(p) + "</span>" + (i < pipe.length - 1 ? '<span class="arrow">→</span>' : ""); }).join("");
    var contracts = [
      ["ModelDescription", "family, expressions, variables, constraints, provenance"],
      ["Expression AST", "typed nodes, variables, functions, dependencies"],
      ["VisualizationPlan", "primary, secondary, controls, camera, confidence, explanation"],
      ["ControlDefinition", "type, range, scale, unit, priority, visibility"],
      ["SceneSpecification", "geometry, materials, panels, validation, provenance"],
      ["ComputeAdapter", "family → result: scene primitives, views, indicators, samples"],
      ["SimulationSpec", "duration, steps, cursor, series, drivers, stacked, radar"],
      ["NodeRegistry", "node → label, accent, models; model switching rebuilds the stand"]
    ].map(function (c) { return '<div class="contract"><b>' + esc(c[0]) + "</b><span>" + esc(c[1]) + "</span></div>"; }).join("");
    U.App.openModal("Architecture", "U3VE v2.0 · SYSTEM", '<h4>Pipeline</h4><div class="pipe">' + chips + "</div>" +
      "<h4>Mandatory contracts</h4><div class=\"contract-grid\">" + contracts + "</div>" +
      "<h4>Separation of concerns</h4><p>Mathematics is computed before geometry. The renderer consumes primitives and knows nothing about physics. The planner is rule-based and explainable; AI is not the source of mathematical truth. Expressions are parsed into an AST and evaluated by a closure — no <code>eval</code>, no <code>Function</code>.</p>" +
      "<h4>What this prototype proves</h4><p>One runtime serves 13 used families plus the import-only data family, and " + U.Catalog.models.length + " models across 4 nodes. Controls, indicators, charts, 3D scenes, radar/stacked slices, simulation and the scene specification are generated from the model description. The support matrix and validation panel state the limits instead of hiding them.</p>" +
      "<h4>Repository documents</h4><p><code>ARCHITECTURE.md</code> · <code>MODEL_SUPPORT_MATRIX.md</code> · <code>ADR_INDEX.md</code> · <code>TEST_STRATEGY.md</code> · <code>QUALITY_GATES.md</code> · <code>DEPENDENCY_GRAPH.md</code> · <code>VISUAL_DESIGN_SYSTEM.md</code> · <code>ADAPTER_DEVELOPMENT_GUIDE.md</code></p>");
  }

  U.Composer = { open: open, support: support, architecture: architecture };
})(window);

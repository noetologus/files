#!/usr/bin/env node
/* Contract tests for the atlas -> equation-bank layer (S1).
   Runs in node, no browser: modules are loaded into a vm sandbox exactly as the
   stand loads them. The IngestLatex stub below is intentionally independent of
   assets/atlas/atlas-synth.js so the shared contract (equations/audit) is proven
   from the outside, and every check is re-run with the stub absent to prove the
   module's own fallback path. */
"use strict";
var fs = require("fs");
var path = require("path");
var vm = require("vm");

var ROOT = path.resolve(__dirname, "..");
var FIXTURE = path.join(ROOT, "data", "fixtures", "fr-payload-subset.json");
var ok = 0, fail = 0;

function check(name, fn) {
  try { fn(); ok++; }
  catch (e) { fail++; console.error("FAIL " + name + ": " + (e && e.message)); }
}
function eq(a, b, msg) {
  var sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error((msg || "mismatch") + ": " + cut(sa) + " !== " + cut(sb));
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function cut(s) { s = String(s); return s.length > 160 ? s.slice(0, 160) + "…" : s; }

/* ---------------------------------------------------------------- *
 * Minimal U.IngestLatex stub (contract mirror, not a re-implementation
 * of the module's fallback: a deliberately smaller command table).
 * ---------------------------------------------------------------- */
var GREEK = { alpha: "a", beta: "b", gamma: "g", delta: "d", theta: "th", lambda: "l",
  mu: "mu", pi: "pi", rho: "rho", sigma: "s", tau: "t", phi: "phi", omega: "w",
  eta: "eta", epsilon: "ep", nu: "nu", kappa: "k", zeta: "z", chi: "chi", psi: "ps",
  Delta: "D", Omega: "W", Gamma: "G", Lambda: "L", Sigma: "S", Phi: "PH", Theta: "TH" };
var UNSUPPORTED = [
  [/\\(?:sum|prod|int|iint|oint)\b/, "tex.aggregate"],
  [/\\begin\s*\{/, "tex.environment"],
  [/\\partial\b|\\nabla\b/, "tex.differential"],
  [/\\approx\b|\\sim\b/, "tex.approximation"],
  [/\\mathcal\b|\\mathbb\b/, "tex.alphabet"],
  [/\\text\b|\\mathrm\b/, "tex.text"],
  [/\\left\b|\\right\b/, "tex.sizing"],
  [/\|/, "tex.norm"]
];
function stubSplit(tex) {
  var s = String(tex).replace(/\\qquad|\\quad|\\\\/g, "@@");
  var parts = [], buf = "", depth = 0, i, c;
  for (i = 0; i < s.length; i++) {
    c = s[i];
    if (c === "{" || c === "(") depth++;
    if (c === "}" || c === ")") depth--;
    if (c === "," && depth === 0 && buf.indexOf("=") >= 0) { parts.push(buf); buf = ""; continue; }
    if (c === "@" && s[i + 1] === "@" ) { parts.push(buf); buf = ""; i++; continue; }
    buf += c;
  }
  parts.push(buf);
  return parts.map(function (p) { return p.trim(); }).filter(Boolean);
}
function stubNormalize(frag) {
  var s = frag.replace(/\$+/g, "");
  s = s.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "(($1)/($2))");
  s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, "sqrt($1)");
  s = s.replace(/\\(?:cdot|times)/g, "*");
  s = s.replace(/\\(?:leq|le)(?![a-z])/g, "<=").replace(/\\(?:geq|ge)(?![a-z])/g, ">=");
  s = s.replace(/\\(?:neq)(?![a-z])/g, "!=");
  Object.keys(GREEK).forEach(function (g) {
    s = s.replace(new RegExp("\\\\" + g + "(?![a-zA-Z])", "g"), GREEK[g]);
  });
  s = s.replace(/\\(?:left|right|,|;|:|!|displaystyle)/g, "");
  s = s.replace(/\\(?:mathrm|text|mathcal|mathbb|operatorname)\s*\{([^{}]*)\}/g, "$1");
  s = s.replace(/\^\s*\{([^{}]*)\}/g, "^($1)").replace(/_\s*\{([^{}]*)\}/g, "_$1");
  s = s.replace(/\\[a-zA-Z]+/g, "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
  return s;
}
function stubEquations(tex, opts) {
  var out = [];
  if (!tex || !String(tex).trim()) return out;
  stubSplit(tex).forEach(function (frag) {
    var expr = stubNormalize(frag);
    if (!expr) return;
    var kind = "equation", lhs = "", rhs = "", op = "";
    var rel = /^(.+?)\s*(<=|>=|!=|<|>)\s*(.+)$/.exec(expr);
    var eql = /^([^=]+?)\s*=\s*(.+)$/.exec(expr);
    if (rel) { lhs = rel[1].trim(); op = rel[2]; rhs = rel[3].trim(); kind = "constraint"; }
    else if (eql) { lhs = eql[1].trim(); rhs = eql[2].trim(); }
    else { lhs = expr; rhs = ""; kind = "objective"; }
    var diagnostics = [];
    UNSUPPORTED.forEach(function (u) {
      if (u[0].test(frag)) diagnostics.push({ severity: "warn", code: u[1], message: "unsupported: " + u[1] });
    });
    out.push({ lhs: lhs, rhs: rhs, kind: kind, op: op, source: String(tex), diagnostics: diagnostics });
  });
  return out;
}
var stubExpr = null;
var LIVE_INGEST = null;
if (process.env.AEOS_INGEST) {
  var ing = fs.readFileSync(process.env.AEOS_INGEST, "utf8");
  var iche = { console: console, Math: Math, Date: Date, JSON: JSON, isFinite: isFinite,
    Number: Number, String: String, Object: Object, Array: Array, RegExp: RegExp, Error: Error };
  iche.window = iche; iche.globalThis = iche;
  var ictx = vm.createContext(iche);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "assets/expr.js"), "utf8"), ictx, { filename: "assets/expr.js" });
  vm.runInContext(ing, ictx, { filename: process.env.AEOS_INGEST });
  LIVE_INGEST = ictx.U3VE && ictx.U3VE.IngestLatex;
  if (!LIVE_INGEST) throw new Error("AEOS_INGEST set but U.IngestLatex did not install from " + process.env.AEOS_INGEST);
}
var STUB = {
  equations: function (tex, opts) { return stubEquations(tex, opts || {}); },
  audit: function (items) {
    var res = { total: 0, compiled: 0, degraded: 0, rejected: 0, reasons: {} };
    (items || []).forEach(function (it) {
      stubEquations(it && it.tex, {}).forEach(function (e) {
        res.total++;
        var l = stubExpr.tryCompile(e.lhs), r = stubExpr.tryCompile(e.rhs);
        var code = e.diagnostics.length ? e.diagnostics[0].code : (l.ok && r.ok ? "" : "parse");
        if (code) res.reasons[code] = (res.reasons[code] || 0) + 1;
        if (!code && l.ok && r.ok) res.compiled++;
        else if (l.ok || r.ok) res.degraded++;
        else res.rejected++;
      });
    });
    return res;
  }
};

/* ---------------------------------------------------------------- *
 * Sandbox boot: exactly the file set the stand needs for this layer.
 * ---------------------------------------------------------------- */
function boot(withStub) {
  var sandbox = { console: console, Math: Math, Date: Date, JSON: JSON, isFinite: isFinite,
    Number: Number, String: String, Object: Object, Array: Array, RegExp: RegExp, Error: Error };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  var ctx = vm.createContext(sandbox);
  ["assets/expr.js", "assets/atlas/atlas-synth.js"].forEach(function (rel) {
    var src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    vm.runInContext(src, ctx, { filename: rel });
  });
  if (!ctx.U3VE || !ctx.U3VE.AtlasSynth) throw new Error("U3VE.AtlasSynth did not install");
  if (withStub && !stubExpr) stubExpr = ctx.Expr;
  /* AEOS_INGEST=<path> swaps the stub for the real ingestor, so this file doubles
     as the acceptance check once v14 lands instead of only mirroring a stub. */
  if (withStub) ctx.U3VE.IngestLatex = LIVE_INGEST || STUB;
  if (LIVE_INGEST) ctx.__liveContract = true;
  return { U: ctx.U3VE, Expr: ctx.Expr, A: ctx.U3VE.AtlasSynth };
}

var PAYLOAD = null;
check("fixture loads and keeps the atlas payload canon", function () {
  assert(fs.existsSync(FIXTURE), "fixture missing: " + FIXTURE);
  var raw = fs.readFileSync(FIXTURE, "utf8");
  assert(raw.length < 300 * 1024, "fixture must stay under 300 KB, got " + raw.length);
  PAYLOAD = JSON.parse(raw);
  ["nodes", "links", "quiz", "roles", "series", "meta"].forEach(function (k) {
    assert(Object.prototype.hasOwnProperty.call(PAYLOAD, k), "payload key missing: " + k);
  });
  assert(PAYLOAD.nodes.length >= 60, "fixture should carry at least 60 nodes");
  /* Provenance guard. A v15-style replacement put 60 nodes named NBLK/DEEP with series
     s0…s5, meta.title "FR synthetic subset" and links: [] into this file. Every downstream
     gate still passed: the stand was verifying itself against numbers nobody measured.
     The fixture is the France/RTE corpus, so the corpus facts are the contract. */
  assert(!/synthetic/i.test(String(PAYLOAD.meta && PAYLOAD.meta.title || "")),
    "fixture meta.title must name the real Atlas payload, not a synthetic subset");
  assert(/france\/data\/payload/.test(String(PAYLOAD.meta && PAYLOAD.meta.source || "")),
    "fixture must declare its provenance: " + JSON.stringify(PAYLOAD.meta && PAYLOAD.meta.source));
  assert((PAYLOAD.links || []).length >= 60, "atlas links must be present, got " + (PAYLOAD.links || []).length);
  assert(PAYLOAD.series.every(function (r) { return /fr|nl|entsoe|rte|ecowatt|climate/i.test(String(r.id)); }),
    "every series must carry a real dataset id, not s0…sN placeholders");
  assert(PAYLOAD.series.some(function (r) { return (r.years || r.x || []).some(function (t) { return t > 1e12; }); }),
    "series timestamps must be real epoch values");
  assert(PAYLOAD.nodes.some(function (n) { return n.i === "N2G01"; }), "N2G01 must be in the fixture");
  assert(PAYLOAD.nodes.some(function (n) { return n.math && n.math.items && n.math.items.length; }), "fixture needs math nodes");
  assert(PAYLOAD.nodes.some(function (n) { return !n.math || !(n.math.items || []).length; }), "fixture needs math-free nodes");
  assert(PAYLOAD.nodes.some(function (n) { return (n.ds || []).length; }), "fixture needs nodes with ds");
  assert(PAYLOAD.series.length >= 20, "fixture needs series rows, got " + PAYLOAD.series.length);
  var withMath = PAYLOAD.nodes.filter(function (n) { return (n.math && n.math.items || []).length; }).length;
  eq(PAYLOAD.meta.with_math, withMath, "meta.with_math must match the node list");
});

var LIVE = boot(true), BARE = boot(false);
function itemsOf(n) { return (n.math && n.math.items) || []; }

check("module surface and schema", function () {
  ["fromPayload", "bankForNode", "bindDatasets", "coverage", "verdict"].forEach(function (k) {
    assert(typeof LIVE.A[k] === "function", "AtlasSynth." + k + " must be a function");
  });
  eq(LIVE.A.SCHEMA, "u3ve.bank/1.2");
  eq(BARE.A.SCHEMA, "u3ve.bank/1.2");
});

check("fromPayload builds a bank/1.1 for the whole atlas", function () {
  var bank = LIVE.A.fromPayload(PAYLOAD);
  eq(bank.schema, "u3ve.bank/1.2");
  var mathNodes = PAYLOAD.nodes.filter(function (n) { return itemsOf(n).length; }).length;
  eq(bank.meta.atlas.nodes, mathNodes, "every math node must be a bank source");
  assert(bank.equations.length, "bank has no equations");
  assert(Object.keys(bank.symbols).length, "bank has no symbols");
  eq(bank.meta.atlas.scope, "atlas");
  eq(bank.provenance.source, "atlas");
  assert(bank.provenance.nodes.length === mathNodes, "provenance.nodes must list the source nodes");
  ["symbols", "equations", "constraints", "datasets", "provenance"].forEach(function (k) {
    assert(bank[k] != null, "bank field missing: " + k);
  });
  assert(bank.meta && bank.meta.atlas && bank.meta.atlas.branch !== undefined, "meta.atlas.{node,path,branch} required");
});

check("every equation carries atlas provenance with the raw tex", function () {
  [true, false].forEach(function (useStub) {
    var S = useStub ? LIVE : BARE;
    var bank = S.A.fromPayload(PAYLOAD);
    var ids = Object.create(null);
    bank.equations.forEach(function (e) {
      var p = e.provenance;
      assert(p, "equation without provenance: " + e.id);
      eq(p.source, "atlas", e.id);
      assert(/^<.*>$|^[^#]+#\d+$/.test(p.ref), "provenance.ref must be <id>#<item>: " + p.ref);
      var owner = String(p.ref).split("#")[0];
      var node = PAYLOAD.nodes.filter(function (n) { return n.i === owner; })[0];
      assert(node, "provenance points at an unknown node: " + owner);
      var idx = Number(String(p.ref).split("#")[1]);
      var src = itemsOf(node)[idx];
      assert(src, "provenance item index out of range: " + p.ref);
      eq(p.tex, src.tex, "provenance.tex must be the untouched source for " + p.ref);
      assert(e.source === "atlas", "equation.source must be atlas");
      assert(!ids[e.id], "duplicate equation id: " + e.id);
      ids[e.id] = 1;
    });
    bank.constraints.forEach(function (c) {
      assert(c.provenance && c.provenance.tex, "constraint without tex provenance: " + c.id);
    });
  });
});

check("symbols: lhs target is output, other names are not", function () {
  var bank = LIVE.A.fromPayload(PAYLOAD);
  var seen = 0;
  bank.equations.forEach(function (e) {
    if (!e.target || !bank.symbols[e.target]) return;
    eq(bank.symbols[e.target].role, "output", "lhs target must be output: " + e.target);
    seen++;
  });
  assert(seen > 10, "expected many lhs targets, got " + seen);
  Object.keys(bank.symbols).forEach(function (k) {
    var s = bank.symbols[k];
    eq(s.id, k, "symbol key must equal symbol id");
    assert(["output", "parameter", "independent", "constant", "unknown"].indexOf(s.role) >= 0, "bad role " + s.role + " for " + k);
  });
});

check("units come only from the payload, never invented", function () {
  var bank = LIVE.A.fromPayload(PAYLOAD);
  var declared = Object.create(null);
  PAYLOAD.series.forEach(function (s) { if (s.unit) declared[String(s.id).toLowerCase()] = s.unit; });
  Object.keys(bank.symbols).forEach(function (k) {
    var u = bank.symbols[k].unit;
    if (!u) return;
    assert(declared[k.toLowerCase()] === u, "symbol " + k + " carries an undeclared unit: " + u);
  });
});

check("math-free nodes create no bank content", function () {
  var withMath = Object.create(null);
  PAYLOAD.nodes.forEach(function (n) { if (itemsOf(n).length) withMath[n.i] = 1; });
  var empty = PAYLOAD.nodes.filter(function (n) { return !withMath[n.i]; });
  assert(empty.length, "fixture must contain math-free nodes");
  empty.forEach(function (n) {
    var bank = LIVE.A.bankForNode(PAYLOAD, n.i);
    eq(bank.equations.length, 0, n.i + " has no math and must not produce equations");
    eq(bank.constraints.length, 0, n.i + " has no math and must not produce constraints");
    eq(bank.meta.atlas.items, 0, n.i + " item count");
  });
  var whole = LIVE.A.fromPayload(PAYLOAD);
  var refs = Object.create(null);
  whole.equations.forEach(function (e) { refs[e.provenance.node] = 1; });
  empty.forEach(function (n) { assert(!refs[n.i], "math-free node leaked into the atlas bank: " + n.i); });
});

check("bankForNode closes on ancestors and keeps their provenance", function () {
  var bank = LIVE.A.bankForNode(PAYLOAD, "N2G01");
  eq(bank.schema, "u3ve.bank/1.2");
  eq(bank.meta.atlas.node, "N2G01");
  eq(bank.meta.atlas.path, ["ROOT", "NBLK03", "N2G01"]);
  eq(bank.meta.atlas.branch, "NBLK03");
  eq(bank.meta.atlas.maxDepth, 3, "default maxDepth is 3");
  var self = bank.equations.filter(function (e) { return e.provenance.node === "N2G01"; });
  assert(self.length, "the node's own equations must be present");
  var anc = bank.meta.atlas.ancestors;
  eq(anc, ["NBLK03", "ROOT"], "ancestors are ordered nearest-first");
  anc.forEach(function (a) {
    var n = PAYLOAD.nodes.filter(function (x) { return x.i === a; })[0];
    var has = itemsOf(n).length > 0;
    var inBank = bank.equations.some(function (e) { return e.provenance.node === a; });
    eq(inBank, has, "ancestor " + a + " inclusion must follow its own math");
  });
});

check("maxDepth limits the closure", function () {
  var d1 = LIVE.A.bankForNode(PAYLOAD, "N2G01", { maxDepth: 1 });
  var d0 = LIVE.A.bankForNode(PAYLOAD, "N2G01", { maxDepth: 0 });
  var full = LIVE.A.bankForNode(PAYLOAD, "N2G01");
  eq(d1.meta.atlas.ancestors, ["NBLK03"]);
  eq(d0.meta.atlas.ancestors, [], "maxDepth 0 is the node alone");
  eq(d0.equations.filter(function (e) { return e.provenance.node !== "N2G01"; }).length, 0);
  d1.equations.forEach(function (e) {
    assert(["N2G01", "NBLK03"].indexOf(e.provenance.node) >= 0, "maxDepth 1 leaked " + e.provenance.node);
  });
  assert(full.equations.length >= d1.equations.length, "deeper closure must not lose equations");
  assert(d1.equations.length >= d0.equations.length, "maxDepth 1 must not lose equations vs 0");
});

check("deep nodes still resolve a 3-hop closure", function () {
  var deep = PAYLOAD.nodes.filter(function (n) { return n.d >= 4 && itemsOf(n).length; })[0];
  assert(deep, "fixture needs a depth-4 math node");
  var bank = LIVE.A.bankForNode(PAYLOAD, deep.i);
  eq(bank.meta.atlas.ancestors.length, 3, "three ancestors expected for a depth-4 node");
  var chain = bank.meta.atlas.path;
  eq(chain[chain.length - 1], deep.i, "path must end at the node");
  bank.equations.forEach(function (e) {
    assert(chain.indexOf(e.provenance.node) >= 0, "equation from outside the closure: " + e.provenance.node);
    var hop = chain.length - 1 - chain.indexOf(e.provenance.node);
    assert(hop <= 3, "equation " + hop + " hops above the node violates maxDepth");
  });
});

check("verdicts are deterministic and re-runs are byte-identical", function () {
  var a = JSON.stringify(LIVE.A.coverage(PAYLOAD));
  var b = JSON.stringify(LIVE.A.coverage(PAYLOAD));
  eq(JSON.parse(a), JSON.parse(b), "coverage must repeat");
  var bankA = JSON.stringify(LIVE.A.fromPayload(PAYLOAD, { id: "det", title: "t" }));
  var bankB = JSON.stringify(LIVE.A.fromPayload(PAYLOAD, { id: "det", title: "t" }));
  eq(bankA, bankB, "bank JSON must be byte-identical across runs");
  var nodeA = JSON.stringify(LIVE.A.bankForNode(PAYLOAD, "N2G01", { id: "n", title: "t" }));
  var nodeB = JSON.stringify(LIVE.A.bankForNode(PAYLOAD, "N2G01", { id: "n", title: "t" }));
  eq(nodeA, nodeB, "node bank must be byte-identical across runs");
  var items = [];
  PAYLOAD.nodes.forEach(function (n) { itemsOf(n).forEach(function (it) { if (items.length < 200) items.push(it); }); });
  items.forEach(function (it) {
    var v1 = JSON.stringify(LIVE.A.verdict(it)), v2 = JSON.stringify(LIVE.A.verdict(it));
    eq(v1, v2, "verdict must be stable for " + String(it.tex).slice(0, 40));
  });
});

check("verdict vocabulary and reason discipline", function () {
  var embedded = 0, specOnly = 0;
  PAYLOAD.nodes.forEach(function (n) {
    itemsOf(n).forEach(function (it) {
      var v = LIVE.A.verdict(it);
      assert(["embedded", "spec_only", "rejected"].indexOf(v.verdict) >= 0, "unknown verdict " + v.verdict);
      assert(Array.isArray(v.reasons), "reasons must be a list");
      if (v.verdict === "embedded") { embedded++; eq(v.reasons, [], "embedded must be reason-free"); }
      else { specOnly++; assert(v.reasons.length, v.verdict + " must state a reason"); }
    });
  });
  assert(embedded > 0, "fixture must contain embeddable formulas, got " + embedded);
});

check("classifyVerdict on hand-built items", function () {
  var E = LIVE.Expr;
  var good = LIVE.A.classifyVerdict({ lhs: "P", rhs: "U*I*cos(th)", kind: "equation", source: "P=U I \\cos\\theta", diagnostics: [] });
  eq(good.verdict, "embedded", "clean equation must embed");
  var partial = LIVE.A.classifyVerdict({ lhs: "P", rhs: "\\partial_t u", kind: "equation", source: "P=\\partial_t u", diagnostics: [{ severity: "warn", code: "tex.differential" }] });
  eq(partial.verdict, "spec_only", "unsupported construct must degrade");
  var broken = LIVE.A.classifyVerdict({ lhs: "P", rhs: "U *", kind: "equation", source: "P=U *", diagnostics: [] });
  eq(broken.verdict, "spec_only", "one compilable side degrades rather than rejects");
  var dead = LIVE.A.classifyVerdict({ lhs: ")))", rhs: "((( ", kind: "equation", source: ")))((( ", diagnostics: [{ severity: "warn", code: "tex.environment" }] });
  eq(dead.verdict, "rejected", "nothing compilable and no relation must reject");
  var empty = LIVE.A.classifyVerdict({ lhs: "", rhs: "", kind: "equation", source: "", diagnostics: [] });
  eq(empty.verdict, "rejected", "empty sides must reject");
  void E;
});

check("bindDatasets attaches series untouched for interp", function () {
  var bank = LIVE.A.bankForNode(PAYLOAD, "N2G01");
  var before = PAYLOAD.series.map(function (s) { return JSON.stringify([s.years, s.values]); });
  LIVE.A.bindDatasets(bank, PAYLOAD.series);
  eq(bank.datasets.length, PAYLOAD.series.length, "every series row must bind");
  eq(bank.meta.atlas.datasets, bank.datasets.length);
  var byId = Object.create(null);
  bank.datasets.forEach(function (d) { byId[d.id] = d; });
  PAYLOAD.series.forEach(function (s, i) {
    var d = byId[s.id];
    assert(d, "dataset not bound: " + s.id);
    eq(d.title, s.title, s.id + " title must not be rewritten");
    eq(d.unit, s.unit, s.id + " unit must not be invented");
    var n = 0;
    for (var k = 0; k < s.years.length && k < s.values.length; k++) {
      if (isFinite(Number(s.years[k])) && isFinite(Number(s.values[k]))) n++;
    }
    eq(d.x.length, n, s.id + " point count");
    eq(d.series[0].data.length, n, s.id + " value count");
    eq(JSON.stringify([d.x, d.series[0].data]), JSON.stringify(sortPair(s.years, s.values, n)), s.id + " values must stay byte-equal, only reordered");
    void i;
  });
  eq(PAYLOAD.series.map(function (s) { return JSON.stringify([s.years, s.values]); }).join(""), before.join(""), "fixture must not be mutated");
  var rebind = LIVE.A.bindDatasets(bank, PAYLOAD.series);
  eq(rebind.datasets.length, bank.datasets.length, "re-binding must be idempotent");
});

function sortPair(xs, ys, n) {
  var pairs = [];
  for (var k = 0; k < xs.length && k < ys.length && pairs.length < n; k++) {
    var xv = Number(xs[k]), yv = Number(ys[k]);
    if (isFinite(xv) && isFinite(yv)) pairs.push([xv, yv]);
  }
  pairs.sort(function (a, b) { return a[0] - b[0]; });
  return [pairs.map(function (p) { return p[0]; }), pairs.map(function (p) { return p[1]; })];
}

check("bound datasets interpolate through the bank contract", function () {
  var bank = LIVE.A.bankForNode(PAYLOAD, "N2G01");
  LIVE.A.bindDatasets(bank, PAYLOAD.series);
  /* the first dataset with a strict gap: merged rows can repeat a timestamp */
  var d = null, at = -1;
  for (var i = 0; i < bank.datasets.length && d === null; i++) {
    var cand = bank.datasets[i], xs = cand.x;
    for (var k = 0; k + 1 < xs.length; k++) {
      if (xs[k + 1] > xs[k]) { d = cand; at = k; break; }
    }
  }
  assert(d, "no dataset has two distinct knots to interpolate between");
  assert(d.x.length === d.series[0].data.length, "x and y must stay aligned: " + d.id);
  var x0 = d.x[at], x1 = d.x[at + 1], y0 = d.series[0].data[at], y1 = d.series[0].data[at + 1];
  var mid = y0 + (y1 - y0) * 0.5;
  var computed = interpAt(d, (x0 + x1) / 2);
  assert(Math.abs(computed - mid) < 1e-9, "interp must be linear between knots: " + computed + " vs " + mid);
  eq(interpAt(d, x0), y0, "knots must reproduce exactly");
  assert(!isFinite(interpAt(d, x0 - 1)), "outside the domain must be NaN, not extrapolated");
});
function interpAt(d, x) {
  var xs = d.x, ys = d.series[0].data;
  if (x < xs[0] || x > xs[xs.length - 1]) return NaN;
  for (var i = 1; i < xs.length; i++) {
    if (xs[i] >= x) {
      var span = xs[i] - xs[i - 1];
      return span === 0 ? ys[i - 1] : ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / span;
    }
  }
  return ys[ys.length - 1];
}

check("coverage totals are consistent", function () {
  var cov = LIVE.A.coverage(PAYLOAD);
  var nodesWithMath = 0, itemsTotal = 0;
  PAYLOAD.nodes.forEach(function (n) {
    var it = itemsOf(n);
    if (it.length) { nodesWithMath++; itemsTotal += it.length; }
  });
  eq(cov.nodes_total, PAYLOAD.nodes.length, "nodes_total");
  eq(cov.nodes_with_math, nodesWithMath, "nodes_with_math");
  eq(cov.nodes_without_math, PAYLOAD.nodes.length - nodesWithMath, "nodes_without_math");
  eq(cov.nodes_with_math + cov.nodes_without_math, cov.nodes_total, "node split must sum");
  eq(cov.items_total, itemsTotal, "items_total");
  eq(cov.embedded + cov.spec_only + cov.rejected, cov.items_total, "verdicts must sum to items_total");
  var branchItems = 0, branchVerdicts = 0;
  Object.keys(cov.by_branch).forEach(function (b) {
    var x = cov.by_branch[b];
    branchItems += x.items;
    branchVerdicts += x.embedded + x.spec_only + x.rejected;
    eq(x.embedded + x.spec_only + x.rejected, x.items, "branch " + b + " verdicts must sum to its items");
    assert(x.items >= x.nodes, "branch " + b + " cannot hold fewer items than nodes");
  });
  eq(branchItems, cov.items_total, "by_branch must cover every item");
  eq(branchVerdicts, cov.items_total, "by_branch verdicts must cover every item");
  eq(cov.embedded + cov.spec_only, cov.items_total - cov.rejected, "verdict arithmetic");
  assert(cov.equations_total >= cov.items_total, "each item yields at least one equation part");
  var dsNodes = PAYLOAD.nodes.filter(function (n) { return (n.ds || []).length; }).length;
  eq(cov.nodes_with_ds, dsNodes, "nodes_with_ds");
  eq(cov.ingest, "live", "the stub must be detected");
  eq(BARE.A.coverage(PAYLOAD).ingest, "fallback", "without the stub the fallback must be reported");
});

check("coverage reasons are named and counted", function () {
  var cov = LIVE.A.coverage(PAYLOAD);
  var sum = 0, bad = 0;
  Object.keys(cov.reasons).forEach(function (k) {
    assert(cov.reasons[k] > 0, "reason count must be positive: " + k);
    sum += cov.reasons[k];
    /* codes are namespaced by whoever produced them: tex./expr./side. locally,
       latex.* from the v14 ingestor. What must never leak is a bare message. */
    if (!/^[a-z][a-z0-9-]*\./.test(k)) bad++;
  });
  assert(sum > 0, "at least one reason must be recorded");
  eq(bad, 0, "every reason code must be namespaced (tex./expr./side.)");
  var nonEmbedded = cov.spec_only + cov.rejected;
  assert(nonEmbedded > 0, "the fixture must contain degraded formulas");
  /* an embedded item contributes no reason, so reasons only track the rest */
  assert(sum >= nonEmbedded, "each degraded item states at least one reason");
});

check("coverage agrees with the built bank", function () {
  var cov = LIVE.A.coverage(PAYLOAD);
  var bank = LIVE.A.fromPayload(PAYLOAD);
  eq(bank.equations.length, cov.equations_total, "bank equations must match the counted parts");
  eq(cov.constraints_total, bank.equations.filter(function (e) { return e.kind === "constraint"; }).length);
  eq(cov.series_bound, cov.series_total, "every series row must be bindable");
  var byVerdict = { embedded: 0, spec_only: 0, rejected: 0 };
  bank.equations.forEach(function (e) { byVerdict[e.verdict]++; });
  assert(byVerdict.embedded + byVerdict.spec_only + byVerdict.rejected === bank.equations.length, "part verdicts must cover the bank");
  Object.keys(byVerdict).forEach(function (v) {
    assert(typeof byVerdict[v] === "number", "verdict bucket " + v);
  });
});

check("stub and fallback agree on the verdict classes, not on the counts", function () {
  var live = LIVE.A.coverage(PAYLOAD), bare = BARE.A.coverage(PAYLOAD);
  eq(live.items_total, bare.items_total, "both paths see the same items");
  eq(live.nodes_with_math, bare.nodes_with_math);
  [live, bare].forEach(function (c) {
    eq(c.embedded + c.spec_only + c.rejected, c.items_total, "sum invariant");
  });
  assert(bare.equations_total > 0, "fallback must still produce equations");
});

check("the stub contract holds when fed through the module", function () {
  var items = [];
  PAYLOAD.nodes.forEach(function (n) { itemsOf(n).forEach(function (it) { items.push(it); }); });
  var audit = STUB.audit(items);
  eq(audit.total, audit.compiled + audit.degraded + audit.rejected, "audit must account for every part");
  assert(audit.total > 0, "audit saw nothing");
  Object.keys(audit.reasons).forEach(function (k) { assert(audit.reasons[k] > 0, "audit reason count"); });
});

check("audit mirrors the IngestLatex contract on both paths", function () {
  var items = [];
  PAYLOAD.nodes.forEach(function (n) { itemsOf(n).forEach(function (it) { items.push(it); }); });
  [LIVE, BARE].forEach(function (S, i) {
    var a = S.A.audit(items);
    var livePath = i === 0;
    eq(a.ingest, livePath ? "live" : "fallback", "audit must report which parser ran");
    eq(a.total, a.compiled + a.degraded + a.rejected, "audit must account for every part");
    assert(a.total > 0, "audit saw nothing");
    if (livePath) {
      /* the ingestor may report contract keys (total/compiled/degraded) or v14 keys
         (items/embedded/computable/display_only); the module must map, not re-count */
      var direct = (LIVE_INGEST || STUB).audit(items);
      var dTotal = direct.total !== undefined ? direct.total : direct.items;
      var dComp = direct.compiled !== undefined ? direct.compiled : direct.embedded;
      var dDeg = direct.degraded !== undefined ? direct.degraded : (direct.computable + direct.display_only);
      eq(a.total, dTotal, "delegated total must be the ingestor's own count");
      eq(a.compiled, dComp, "delegated compiled must be the ingestor's own count");
      eq(a.degraded, dDeg, "delegated degraded must be the ingestor's own count");
      eq(a.rejected, direct.rejected, "delegated rejected must be the ingestor's own count");
    } else {
      eq(a.compiled, BARE.A.audit(items).compiled, "fallback numbers must not drift");
    }
    var sum = 0;
    Object.keys(a.reasons).forEach(function (k) { assert(a.reasons[k] > 0, "reason count"); sum += a.reasons[k]; });
    eq(Object.keys(a.reasons).sort().join(","), Object.keys(a.reasons).join(","), "reasons must be key-sorted for byte-stable JSON");
    assert(JSON.stringify(a) === JSON.stringify(S.A.audit(items)), "audit must be deterministic");
  });
});

check("stub equations honour the shared record shape", function () {
  var tex = "P_i = V_i \\sum_j V_j, \\quad |P_{ij}| \\le \\bar P_{ij}, \\quad \\min_x c^T x";
  var viaModule = LIVE.A.equationsOf(tex, { title: "t", tag: "tag" });
  function indexOfOp(v) { return ["<=", ">=", "<", ">", "~=", "!="].indexOf(v); }
  var viaStub = (LIVE_INGEST || STUB).equations(tex, {});
  assert(viaModule.length === viaStub.length, "module must defer part count to the ingestor: " + viaModule.length + " vs " + viaStub.length);
  /* kind normalisation belongs to the bank layer, not to equationsOf (a raw
     delegation): a third-party ingestor may use other labels (v14 says
     "expression"), yet every bank record must speak the contract vocabulary. */
  var probe = { nodes: [{ i: "PROBE", p: "", t: "probe", math: { items: [{ title: "p", tag: "g", tex: tex }] } }], series: [] };
  var bank = LIVE.A.fromPayload(probe);
  assert(bank.equations.length > 0, "the probe tex must yield bank records");
  bank.equations.forEach(function (e) {
    assert(["equation", "constraint", "objective"].indexOf(e.kind) >= 0, "bank kind must be contract vocabulary, got " + e.kind);
    eq(e.provenance.tex, tex, "bank must keep the raw tex whatever the ingestor returned");
  });
  bank.constraints.forEach(function (c) {
    assert(["<=", ">=", "<", ">", "~=", "!="][indexOfOp(c.op)] !== undefined, "bank op must be an order relation, got " + c.op);
  });
  viaStub.forEach(function (e, i) {
    eq(typeof e.lhs, "string", "lhs");
    eq(typeof e.rhs, "string", "rhs");
    /* the record must carry the raw tex, under source (contract) or tex (v14) */
    assert(e.source === tex || e.tex === tex, "a record must carry the raw tex, got " + e.source);
    assert(Array.isArray(e.diagnostics), "diagnostics must be a list");
    eq(JSON.stringify(viaModule[i].kind), JSON.stringify(e.kind), "kind must pass through unchanged");
  });
  eq(STUB.equations("", {}), [], "empty tex yields no equations");
});

/* ---------------------------------------------------------------- *
 * Netherlands payload. FR and NL share the payload canon but not the
 * vocabulary: NL nodes publish their declared rows under `series` (FR uses
 * `ds`), NL series units are Cyrillic, and the NL tree is rooted at a
 * Cyrillic title. These checks exist because each of those three facts broke
 * a France-only assumption in the converter.
 * ---------------------------------------------------------------- */
var NL_FIXTURE = path.join(ROOT, "data", "fixtures", "nl-payload-subset.json");
var NL = null;
check("NL fixture loads on the same payload canon as FR", function () {
  assert(fs.existsSync(NL_FIXTURE), "NL fixture missing: " + NL_FIXTURE + " — regenerate with data/fixtures/make-nl-subset.py");
  var raw = fs.readFileSync(NL_FIXTURE, "utf8");
  assert(raw.length < 200 * 1024, "NL fixture must stay under 200 KB, got " + raw.length);
  NL = JSON.parse(raw);
  ["nodes", "links", "quiz", "roles", "series", "meta"].forEach(function (k) {
    assert(Object.prototype.hasOwnProperty.call(NL, k), "payload key missing: " + k);
  });
  assert(NL.nodes.length >= 20, "NL fixture should carry at least 20 nodes");
  assert(NL.nodes.some(function (n) { return n.i === "N2G01"; }), "N2G01 must be in the NL fixture");
  assert(NL.series.length >= 4, "NL fixture must carry real series rows");
  assert(NL.nodes.some(function (n) { return (n.series || []).length; }), "NL fixture must exercise the series declaration channel");
  assert(NL.nodes.some(function (n) { return typeof n.math === "string"; }), "NL fixture must keep the math-as-string anomaly");
});

check("NL series declarations reach the bank (FR reads n.ds, NL writes n.series)", function () {
  var bank = LIVE.A.bankForNode(NL, "N2G01");
  var node = NL.nodes.filter(function (n) { return n.i === "N2G01"; })[0];
  assert((node.series || []).length, "the NL node must declare rows for this check to mean anything");
  var declared = bank.meta.atlas.series_declared;
  assert(declared.length, "series_declared must not be empty for an NL node that names its rows");
  node.series.forEach(function (s) { assert(declared.indexOf(s) >= 0, "declared row lost: " + s); });
  eq(declared, declared.slice().sort(), "declared list must be sorted for a stable diff");
  /* every declared id that exists as a row must be flagged on the dataset record */
  var byId = Object.create(null);
  bank.datasets.forEach(function (d) { byId[String(d.id)] = d; });
  declared.forEach(function (s) { if (byId[s]) eq(byId[s].declared, true, "declared flag on " + s); });
  var avail = NL.series.filter(function (s) { return (node.series || []).indexOf(s.id) >= 0; }).length;
  assert(bank.meta.atlas.series_available >= avail, "scope must include the rows the node declared");
});

check("NL coverage counts the series channel instead of reporting zero", function () {
  var cov = LIVE.A.coverage(NL);
  eq(cov.nodes_total, NL.nodes.length, "nodes_total");
  eq(cov.nodes_with_math + cov.nodes_without_math, cov.nodes_total, "node split must sum");
  eq(cov.embedded + cov.spec_only + cov.rejected, cov.items_total, "verdicts must sum");
  assert(Object.keys(cov.by_branch).length >= 4, "NL branches must be counted, got " + Object.keys(cov.by_branch).length);
  eq(cov.nodes_with_ds, 0, "NL nodes do not use the ds key");
  assert(cov.nodes_with_series > 0, "nodes_with_series must count the NL declaration channel");
  var distinct = Object.create(null);
  NL.nodes.forEach(function (n) { (n.series || []).forEach(function (s) { distinct[String(s)] = 1; }); });
  eq(cov.series_declared, Object.keys(distinct).length, "series_declared must be the distinct id count");
  var rows = Object.create(null);
  NL.series.forEach(function (s) { rows[String(s.id)] = 1; });
  var dangling = Object.keys(distinct).filter(function (s) { return !rows[s]; }).length;
  eq(cov.series_missing, dangling, "a declared id with no row must be reported, not hidden");
  eq(cov.series_bound, cov.series_total, "every NL row present must bind into the bank");
});

check("NL rows keep their own units — the converter must not rewrite them", function () {
  var bank = LIVE.A.fromPayload(NL);
  var byId = Object.create(null);
  bank.datasets.forEach(function (d) { byId[String(d.id)] = d; });
  NL.series.forEach(function (s) {
    var d = byId[String(s.id)];
    assert(d, "NL row missing from the bank: " + s.id);
    eq(d.unit, s.unit, "unit must pass through byte-equal for " + s.id);
    assert(s.unit, "NL fixture rows must carry the atlas' own unit strings");
  });
});

check("a Cyrillic atlas title yields its own bank id, not the fallback", function () {
  var fr = LIVE.A.fromPayload(PAYLOAD), nl = LIVE.A.fromPayload(NL);
  assert(fr.id !== nl.id, "FR and NL banks must not collide: " + fr.id);
  assert(nl.id !== "atlas-atlas", "NL id collapsed to the fallback: " + nl.id);
  assert(nl.id.indexOf("niderlandov") >= 0, "NL id must transliterate the title, got " + nl.id);
  eq(nl.id, LIVE.A.fromPayload(NL).id, "id must be deterministic");
  eq(nl.provenance.atlas, nl.id.replace(/^atlas-/, ""), "provenance must name the same atlas");
});

check("NL math stays out of the bank where it is not a formula item list", function () {
  var bank = LIVE.A.fromPayload(NL);
  var strNodes = NL.nodes.filter(function (n) { return typeof n.math === "string"; }).map(function (n) { return n.i; });
  assert(strNodes.length, "the fixture must contain a node whose math is a bare string");
  var refs = Object.create(null);
  bank.equations.forEach(function (e) { refs[e.provenance.node] = 1; });
  strNodes.forEach(function (i) { assert(!refs[i], "math-as-string node leaked into the bank: " + i); });
});

check("no dynamic code execution in the shipped sources", function () {
  ["assets/atlas/atlas-synth.js", "tools/atlas-synth-check.js"].forEach(function (rel) {
    var src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    var code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    assert(!/\beval\s*\(/.test(code), rel + " must not call eval");
    assert(!/new\s+Function\s*\(/.test(code), rel + " must not build Function");
    assert(!/\bsetTimeout\s*\(|\bsetInterval\s*\(/.test(code), rel + " must not schedule");
    assert(!/\bDate\.now\s*\(|\bnew Date\b/.test(code) || rel.indexOf("tools/") === 0, rel + " must not read the clock");
    assert(!/\bMath\.random\b/.test(code), rel + " must not use randomness");
  });
  var mod = fs.readFileSync(path.join(ROOT, "assets", "atlas", "atlas-synth.js"), "utf8");
  assert(!/\bwindow\.\w+\s*=/.test(mod), "module must not write globals outside U3VE");
});

check("module is ES5-parseable and self-contained", function () {
  var src = fs.readFileSync(path.join(ROOT, "assets", "atlas", "atlas-synth.js"), "utf8");
  assert(/^\(function \(global\) \{/m.test(src) || /\(function \(global\)/.test(src), "must be an IIFE like the other modules");
  assert(src.indexOf("\"use strict\"") > 0, "must be strict mode");
  /* Comments and literals are not code; an ES6 arrow must be found in code only,
     and a TeX arrow stored as a string ("⇒", "=>") must not be a false alarm. */
  var code = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:\\])\/\/[^\n]*/g, "$1");
  code = code.replace(/"(?:[^"\\\n]|\\.)*"/g, '""').replace(/'(?:[^'\\\n]|\\.)*'/g, "''");
  code = code.replace(/\/(?:[^/\\\n\[]|\\.|\[[^\]]*\])+\/[gimsuy]*/g, "/re/");
  assert(!/=>/.test(code), "module must not contain an arrow function");
  ["const ", "let ", "...", "`", "class ", "function*", " of "].forEach(function (es6) {
    assert(code.indexOf(es6) < 0, "module must stay ES5, found: " + es6);
  });
});

check("constraint operators survive the conversion", function () {
  var OPS = { "<=": 1, ">=": 1, "==": 1, "~=": 1, "!=": 1, "<": 1, ">": 1 };
  var bank = BARE.A.fromPayload(PAYLOAD);
  assert(bank.constraints.length > 0, "the fixture must contain bounded statements");
  bank.constraints.forEach(function (c) {
    assert(OPS[c.op], "constraint lost or mangled its operator: " + c.op + " in " + c.id);
    assert(c.lhs && c.rhs, "a constraint needs both operands: " + c.id);
    assert(!/[<>]/.test(c.lhs) && !/[<>]/.test(c.rhs), "operator leaked into an operand: " + c.id);
  });
  /* the two views of a bounded statement must agree record for record */
  var byId = Object.create(null);
  bank.equations.forEach(function (e) { byId[e.id] = e; });
  bank.constraints.forEach(function (c) {
    var mirror = byId[c.mirrors];
    assert(mirror, "constraint " + c.id + " must mirror an equation");
    eq(mirror.kind, "constraint", c.id);
    eq(mirror.op, c.op, c.id);
    eq(mirror.provenance.ref, c.provenance.ref, c.id);
  });
});

check("maxEquations trims both views together", function () {
  var bank = BARE.A.fromPayload(PAYLOAD, { id: "trim", title: "t", maxEquations: 40 });
  eq(bank.equations.length, 40, "trim must cap the equation list");
  eq(bank.meta.trimmed, true, "trimming must be reported");
  var ids = Object.create(null);
  bank.equations.forEach(function (e) { ids[e.id] = 1; });
  bank.constraints.forEach(function (c) { assert(ids[c.mirrors], "orphan constraint survived the trim: " + c.id); });
  var diag = bank.diagnostics.filter(function (d) { return d.code === "bank.truncated"; });
  eq(diag.length, 1, "one truncation diagnostic");
});

check("empty and malformed payloads do not explode", function () {
  [{}, { nodes: [] }, { nodes: [{ i: "X" }] }, { nodes: [{ i: "Y", math: { items: [{ tex: "" }] } }] }].forEach(function (p, i) {
    var bank = BARE.A.fromPayload(p);
    eq(bank.schema, "u3ve.bank/1.2", "empty payload " + i);
    var cov = BARE.A.coverage(p);
    eq(cov.embedded + cov.spec_only + cov.rejected, cov.items_total, "empty payload coverage " + i);
    void i;
  });
  var threw = false;
  try { BARE.A.bankForNode(PAYLOAD, "NO-SUCH-NODE"); } catch (e) { threw = true; }
  assert(threw, "an unknown node id must raise, not return an empty bank");
});

console.log(fail ? "ATLAS-SYNTH CHECK FAILED · " + fail + " failure(s)" : "ATLAS-SYNTH CHECK PASSED · " + ok + " checks");
if (fail) process.exit(1);

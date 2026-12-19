/* U3VE v16 kernel gate: identifiability, binding, diagnosis.
   node tools/graph-check.js
   Covers what no other gate covers:
     · incidence + maximum matching + Dulmage–Mendelsohn classification
     · numerical rank identifiability (structural square ≠ identifiable)
     · series binding through sum()/prod() into a numeric answer
     · the composed SynthDiagnose report and its actionable verdict
   Deterministic, no network, no DOM. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const sandbox = { console, Math, JSON, Date, Number, Object, Array, String, RegExp, isFinite, parseFloat, parseInt, Map, Set, Error, TypeError };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
[
  "assets/expr.js", "assets/synth/bank.js", "assets/ingest/ingest-latex.js",
  "assets/synth/bindings.js", "assets/synth/graph.js", "assets/synth/diagnose.js",
  "assets/atlas/atlas-synth.js"
].forEach((f) => vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f }));

const U = sandbox.U3VE;
const E = sandbox.Expr;
let pass = 0, fail = 0;
function check(name, fn) {
  try { fn(); console.log("  ok  " + name); pass++; }
  catch (e) { console.log("FAIL  " + name + "\n      " + e.message); fail++; }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg || "mismatch") + ": " + JSON.stringify(a) + " !== " + JSON.stringify(b)); }

check("modules exported", () => {
  ["Bindings", "ModelGraph", "SynthDiagnose"].forEach((k) => { if (!U[k]) throw new Error("U3VE." + k + " missing"); });
});

/* ---------------- structure: Dulmage–Mendelsohn ---------------- */
check("square determined system is classified determined", () => {
  const bank = U.SynthesisBank.normalize({
    symbols: { a: { role: "output" }, b: { role: "output" }, x: { role: "input", value: 4 } },
    equations: [{ id: "e1", lhs: "a", rhs: "x+1" }, { id: "e2", lhs: "b", rhs: "a*2" }]
  });
  const g = U.ModelGraph.analyzeBank(bank);
  eq(g.gap.verdict, "determined", "verdict");
  eq(g.square, true, "square");
});

check("one equation for two unknowns is underdetermined and names them", () => {
  const bank = U.SynthesisBank.normalize({
    symbols: { x: { role: "output" }, y: { role: "output" } },
    equations: [{ id: "e1", lhs: "x", rhs: "y+1" }]
  });
  const g = U.ModelGraph.analyzeBank(bank);
  eq(g.gap.verdict, "underdetermined", "verdict");
  const missing = g.gap.unknownsWithoutValue.map((m) => m.symbol).sort().join(",");
  eq(missing, "x,y", "missing unknowns");
});

check("two equations for one unknown is overdetermined and reports redundancy", () => {
  const bank = U.SynthesisBank.normalize({
    symbols: { x: { role: "output" }, y: { role: "input", value: 3 } },
    equations: [{ id: "e1", lhs: "x", rhs: "y+1" }, { id: "e2", lhs: "x", rhs: "2*y" }]
  });
  const g = U.ModelGraph.analyzeBank(bank);
  eq(g.gap.verdict, "overdetermined", "verdict");
  if (!(g.gap.redundantEquations >= 1)) throw new Error("redundant equation not reported");
});

check("assignment target is not counted as an extra unknown", () => {
  // x = y + 1 with y known is a solved assignment, not a 1x2 underdetermined system.
  const bank = U.SynthesisBank.normalize({
    symbols: { x: { role: "output" }, y: { role: "input", value: 2 } },
    equations: [{ id: "e1", lhs: "x", rhs: "y+1", target: "x", kind: "assignment" }]
  });
  const g = U.ModelGraph.analyzeBank(bank);
  eq(g.gap.unknowns, 1, "unknown count");
  eq(g.gap.verdict, "determined", "verdict");
});

check("parameter without a value stays an unknown to estimate", () => {
  const bank = U.SynthesisBank.normalize({
    symbols: { a: { role: "parameter" }, b: { role: "parameter" }, y0: { role: "independent", value: 1 }, y1: { role: "independent", value: 3 } },
    equations: [{ id: "r0", lhs: "a + b*0", rhs: "y0" }, { id: "r1", lhs: "a + b*1", rhs: "y1" }]
  });
  const g = U.ModelGraph.analyzeBank(bank);
  if (g.gap.unknowns < 2) throw new Error("parameters were treated as known");
});

check("normalizing twice does not promote a default into a measurement", () => {
  /* Regression: re-deriving `given` from `value` made every defaulted symbol known, so a
     half-empty bank reported itself as solved. This is exactly the failure that hid gaps. */
  const once = U.SynthesisBank.normalize({
    symbols: { y: { role: "constant", value: 2 } },
    equations: [{ id: "a", lhs: "z", rhs: "x + y" }]
  });
  const twice = U.SynthesisBank.normalize(once);
  eq(twice.symbols.x.given, false, "x must stay unknown after a second normalize");
  eq(U.ModelGraph.analyzeBank(twice).gap.verdict, "underdetermined", "verdict after re-normalize");
});

check("axis that an equation defines is reported, not silently re-roled", () => {
  const bank = U.SynthesisBank.normalize({
    symbols: { t: { role: "independent" }, q: { role: "output" } },
    equations: [{ id: "e1", lhs: "t", rhs: "q*2" }]
  });
  const hit = (bank.diagnostics || []).filter((d) => d.code === "symbol.axis-defined");
  if (!hit.length) throw new Error("axis/target conflict must be announced");
  if (!hit[0].fix) throw new Error("conflict must carry a fix");
});

check("bipartite matching is maximum, not greedy", () => {
  // classic greedy trap: e1 can take v1 (its only option) but e2 can also take v1
  const inc = { vars: ["v1", "v2", "v3"], rows: [[1, 0, 0], [1, 0, 0], [0, 1, 1]], nEq: 3, nVar: 3 };
  const m = U.ModelGraph.match(inc);
  eq(m.size, 2, "matching size"); // v1 for one of e1/e2, v2 or v3 for e3
});

/* ---------------- numerical identifiability ---------------- */
check("structurally square but numerically rank-deficient is caught", () => {
  const bank = U.SynthesisBank.normalize({
    symbols: { a: { role: "parameter" }, b: { role: "parameter" }, y: { role: "independent" } },
    equations: [{ id: "r", lhs: "a*2 + b*4", rhs: "y" }]
  });
  // one equation, two parameters: give 4 observations of the same collinear direction
  [1, 2, 3, 4].forEach((i) => {
    bank.equations.push({ id: "obs" + i, lhs: "a*2 + b*4", rhs: "y_" + i });
    bank.symbols["y_" + i] = { role: "independent", value: 6 * i };
  });
  const id = U.ModelGraph.estimate(bank, { parameters: ["a", "b"], start: { a: 1, b: 1 }, scope: {} });
  if (id.verdict === "identifiable") throw new Error("collinear parameters reported identifiable");
  if (!/not unique/.test(id.summary)) throw new Error("summary must say the fit is not unique: " + id.summary);
});

check("two-parameter fit on four non-collinear points is identifiable", () => {
  const bank = { schema: "u3ve.bank/1.0", symbols: { a: { role: "parameter" }, b: { role: "parameter" } }, equations: [], constraints: [] };
  [0, 1, 2, 3].forEach((i) => {
    bank.equations.push({ id: "r" + i, lhs: "a + b*" + i, rhs: "y_" + i });
    bank.symbols["y_" + i] = { role: "independent", value: [1, 3, 5, 7][i] };
  });
  const id = U.ModelGraph.estimate(bank, { parameters: ["a", "b"], start: { a: 0, b: 0 } });
  eq(id.verdict, "identifiable", "verdict: " + id.summary);
  const fit = U.ModelGraph.leastSquares(bank, { parameters: ["a", "b"], start: { a: 0, b: 0 } });
  eq(Math.round(fit.fit.a * 100) / 100, 1, "intercept");
  eq(Math.round(fit.fit.b * 100) / 100, 2, "slope");
});

check("identifiability verdict is deterministic across repeated runs", () => {
  const bank = { schema: "u3ve.bank/1.0", symbols: { k: { role: "parameter" } }, equations: [] };
  [1, 2, 3, 4].forEach((i) => {
    bank.equations.push({ id: "e" + i, lhs: "k*" + i, rhs: "m" + i });
    bank.symbols["m" + i] = { role: "independent", value: 2.5 * i };
  });
  const a = U.ModelGraph.estimate(bank, { parameters: ["k"], start: { k: 1 } });
  const b = U.ModelGraph.estimate(bank, { parameters: ["k"], start: { k: 1 } });
  eq(JSON.stringify(a), JSON.stringify(b), "not byte-stable");
});

/* ---------------- bindings: LaTeX + data -> number ---------------- */
check("indexed series binds through sum() to a numeric answer", () => {
  const eqs = U.IngestLatex.equations("E=\\sum_{t=0}^{2} P_t");
  const usable = U.IngestLatex.toBankFragments("E=\\sum_{t=0}^{2} P_t");
  if (!usable.length) throw new Error("formula did not become a bank fragment: " + JSON.stringify(eqs[0] && eqs[0].status));
  const sc = { P_t: { __series: true, base: "P_t", index: "t", values: [10, 20, 30], start: 0 } };
  const c = E.tryCompile(usable[0].rhs);
  if (!c.ok) throw new Error("rhs does not compile: " + c.error);
  eq(E.evaluate(c.ast, sc), 60, "sum over series");
});

check("bindings catalog maps a France-style series onto P_t", () => {
  const cat = U.Bindings.catalog([{ id: "prod", title: "Production P", symbol: "P_t", index: "t", values: [1, 2, 3, 4], unit: "MW" }]);
  if (!cat.length) throw new Error("catalog dropped the series");
  const bound = U.Bindings.bind("sum(t,0,3,P_t)", cat);
  if (!bound.bindings.length) throw new Error("P_t not bound: " + JSON.stringify(bound).slice(0, 160));
  eq(bound.bindings[0].symbol, "P_t", "bound symbol");
  const scoper = U.Bindings.makeScoper(bound);
  let acc = 0;
  for (let t = 0; t <= 3; t++) acc += E.evaluate(E.tryCompile("P_t").ast, scoper(t, {}));
  eq(acc, 10, "sum over bound series");
});

check("symbolic upper bound resolves from the series length", () => {
  const cat = U.Bindings.catalog([{ id: "p", title: "P", symbol: "P_t", index: "t", values: [5, 5, 5, 5, 5] }]);
  const r = U.Bindings.resolveBounds("sum(t,0,n,P_t)", cat, { params: { n: 4 } });
  eq(r.expr, "sum(t,0,4,P_t)", "bound not resolved: " + JSON.stringify(r));
  const bound = U.Bindings.bind(r.expr, cat);
  const sc = U.Bindings.makeScoper(bound);
  let v = 0;
  for (let t = 0; t <= 4; t++) v += E.evaluate(E.tryCompile("P_t").ast, sc(t, {}));
  eq(v, 25, "value after resolving");
});

check("tolerance is strict, not 0.5", () => {
  const ok = U.Bindings.matches(1.0000001, 1, undefined);
  const bad = U.Bindings.matches(1.4, 1);
  if (!ok) throw new Error("1e-7 delta rejected");
  if (bad) throw new Error("0.4 delta accepted — tolerance still permissive");
});
/* ---- evidence discipline: a name may not stand in for a declaration ---- */
check("a one-letter base never binds by substring on a dataset name", () => {
  /* "per", "power", any region word contains the letter p — substring matching bound every
     one-letter symbol to every series, so consumption silently evaluated a temperature row. */
  const cat = U.Bindings.catalog([
    { id: "climate-occitanie", title: "Климат-стресс · occitanie (tmax, сутки)", index: "t", values: [30, 31, 29] },
    { id: "power-per-type", title: "per-type generation", index: "t", values: [10, 20, 30] }
  ]);
  const r = U.Bindings.bind("p_t", cat);
  if (r.bindings.length) throw new Error("p_t bound without being declared: " + JSON.stringify(r.bindings[0]));
  eq(r.unresolved.join(","), "p_t", "an unresolved symbol must be reported, not hidden");
});
check("an index letter is evidence only with a declared symbol or base", () => {
  const cat = U.Bindings.catalog([
    { id: "mix", title: "generation mix", base: "P", index: "g", values: [1, 2, 3] }
  ]);
  const r = U.Bindings.bind("P_g + Q_g", cat);
  eq(r.bindings.map((b) => b.symbol).join(","), "P_g", "declared base must bind");
  eq(r.bindings[0].how, "declared-base", "binding must state which evidence committed it");
  eq(r.unresolved.join(","), "Q_g", "Q_g is not declared anywhere");
});
check("node scope ranks candidates but never commits an identity", () => {
  /* the node declares one dataset while its formula mentions several distinct series:
     letting that answer for all of them is a guess dressed as evidence. */
  const cat = U.Bindings.catalog([{ id: "cons", title: "consumption", index: "t", values: [1, 2, 3] }]);
  const d = U.Bindings.decide("E_i", cat, { series: ["cons"] });
  eq(d.bound, null, "scope alone must not bind");
  eq(d.needs_confirmation, true, "a scoped candidate is a question to ask, not a number to use");
  eq(d.candidates[0].dataset, "cons", "and the question must carry its best candidate");
});
check("a confirmation becomes evidence, permanently", () => {
  const cat = U.Bindings.catalog([{ id: "cons", title: "consumption", index: "t", values: [4, 5, 6] }]);
  const led = U.Bindings.confirm(null, "p_t", "cons");
  const cat2 = U.Bindings.applyLedger(cat, led);
  const r = U.Bindings.bind("p_t + 1", cat2);
  eq(r.bindings.length, 1, "confirmed symbol must bind");
  eq(r.bindings[0].how, "declared-symbol", "confirmation must act as a declaration");
  eq(U.Bindings.bind("p_t + 1", cat).bindings.length, 0, "the unconfirmed catalog must stay unbound");
});
check("index vs decoration is decidable from the source, not from a dictionary", () => {
  const src = "q_t = sum(i,0,23,P_i) ; min sum(g,c_g*P_g) ; p_bar = 1.2 ; V_under <= V_i ; Delta_E = q_tau";
  const binders = U.Bindings.bindersOf(src);
  eq(binders.join(","), "i,g", "binders read from sum/prod heads");
  const letters = U.Bindings.indexLetters(src, binders);
  [["P_i", true], ["P_g", true], ["q_t", true], ["V_i", true], ["p_bar", false],
   ["V_under", false], ["Delta_E", false], ["q_tau", false], ["n_S_N", false]].forEach(function (c) {
    const got = U.Bindings.isIndexed(c[0], binders, letters);
    if (got !== c[1]) throw new Error(c[0] + " classified as " + got + ", expected " + c[1]);
  });
});
check("a whole bank binds as one matching, not as N independent argmaxes", () => {
  /* asked one symbol at a time, p_t, q_t and u_t all take the single row the node declared, and
     the bank then evaluates consumption, price and outage on identical numbers. */
  const cat = U.Bindings.catalog([
    { id: "load", title: "consumption", index: "t", values: [1, 2, 3], unit: "MW" },
    { id: "flow", title: "flows", index: "t", values: [4, 5, 6], unit: "MW" }
  ]);
  const pl = U.Bindings.plan(["p_t", "q_t", "u_t"], cat, { series: ["load", "flow"], allowScope: true });
  const ds = pl.bound.map((x) => x.dataset);
  if (new Set(ds).size !== ds.length) throw new Error("one dataset served several families: " + JSON.stringify(pl.bound));
  if (ds.length > 2) throw new Error("more bindings than rows");
  pl.unresolved.forEach((x) => { if (!x.needs_confirmation) throw new Error("an unbound symbol must be asked"); });
});
check("the plan is deterministic and evidence-labelled", () => {
  const cat = U.Bindings.catalog([
    { id: "a", title: "alpha", base: "P", index: "t", values: [1, 2] },
    { id: "b", title: "beta", index: "t", values: [3, 4] }
  ]);
  const p1 = JSON.stringify(U.Bindings.plan(["P_t", "Q_t"], cat, {}));
  const p2 = JSON.stringify(U.Bindings.plan(["Q_t", "P_t"], cat, {}));
  eq(p1, p2, "input order must not change the matching");
  const hit = U.Bindings.plan(["P_t"], cat, {}).bound[0];
  if (!hit || hit.reasons.indexOf("declared base") < 0) throw new Error("binding must state its evidence");
});
check("the France fixture exposes scoped bindings per node instead of 21 blind rows", () => {
  const payload = JSON.parse(fs.readFileSync(path.join(ROOT, "data/fixtures/fr-payload-subset.json"), "utf8"));
  const bank = U.AtlasSynth.bankForNode(payload, "N2G03");
  if (!bank.meta.atlas.series_declared.length) throw new Error("node declares ds but scope is empty");
  if (!(bank.meta.atlas.series_available >= bank.meta.atlas.series_declared.length)) {
    throw new Error("scope must be a subset");
  }
  /* p_t must not be silently bound to a temperature row any more */
  const pt = (bank.meta.atlas.bindings || []).find((x) => x.symbol === "p_t");
  if (!pt) throw new Error("p_t missing from binding decisions");
  if (pt.bound && /climate/.test(pt.bound)) throw new Error("p_t bound to a climate series");
  if (!pt.bound && !pt.needs_confirmation) throw new Error("an unbound symbol must be raised for confirmation");
  if (pt.candidates[0].dataset !== "rte-fr-consolidated-power-consumption") {
    throw new Error("top candidate for p_t should be the consumption row the node declared: " + pt.candidates[0].dataset);
  }
  /* decorated names are notation, not series: they must not be offered data */
  if ((bank.meta.atlas.bindings || []).some((x) => /^(p_bar|V_under|Delta_E|SOC_under)$/.test(x.symbol))) {
    throw new Error("a decorated scalar was offered a dataset");
  }
});

check("the NL fixture scopes bindings to the rows it declares under n.series", () => {
  const payload = JSON.parse(fs.readFileSync(path.join(ROOT, "data/fixtures/nl-payload-subset.json"), "utf8"));
  const bank = U.AtlasSynth.bankForNode(payload, "N2G01");
  const declared = bank.meta.atlas.series_declared;
  /* NL declares rows as n.series, not n.ds; an empty scope here means the converter
     went back to reading one name and the binder is blind again for the whole atlas. */
  if (!declared.length) throw new Error("NL node declares series but series_declared is empty");
  if (!(bank.meta.atlas.series_available >= declared.length)) throw new Error("scope must be a subset");
  const bl = bank.meta.atlas.bindings || [];
  if (!bl.length) throw new Error("NL node with underscore symbols produced no binding decisions");
  const leaked = [];
  bl.forEach((x) => (x.candidates || []).forEach((c) => {
    if (declared.indexOf(c.dataset) < 0) leaked.push(x.symbol + "→" + c.dataset);
  }));
  if (leaked.length) throw new Error("candidates outside the declared NL scope: " + leaked.join(", "));
  bl.forEach((x) => {
    if (!x.bound && !x.needs_confirmation) throw new Error(x.symbol + " was dropped without being raised");
  });
});


/* ---------------- composed diagnosis ---------------- */
check("diagnosis names the missing unknown and offers a fix", () => {
  const bank = U.SynthesisBank.normalize({
    symbols: { x: { role: "output" }, y: { role: "output" } },
    equations: [{ id: "e1", lhs: "x", rhs: "y+1" }]
  });
  const rep = U.SynthDiagnose.report(bank);
  eq(rep.layers.structure.verdict, "underdetermined", "verdict");
  const act = rep.actions.filter((a) => a.code === "structure.underdetermined")[0];
  if (!act || !/x, y/.test(act.message)) throw new Error("action missing or unnamed: " + JSON.stringify(act));
  if (!act.fix) throw new Error("action must carry a fix");
});

check("diagnosis reports estimability for declared parameters", () => {
  const bank = { schema: "u3ve.bank/1.0", symbols: { a: { role: "parameter" }, b: { role: "parameter" } }, equations: [], constraints: [] };
  [0, 1, 2, 3].forEach((i) => {
    bank.equations.push({ id: "r" + i, lhs: "a + b*" + i, rhs: "y_" + i });
    bank.symbols["y_" + i] = { role: "independent", value: [1, 3, 5, 7][i] };
  });
  const rep = U.SynthDiagnose.report(bank);
  eq(rep.layers.identifiability.verdict, "identifiable", "identifiability");
  eq(rep.layers.structure.verdict, "overdetermined", "structure of a fit");
  if (!rep.actions.some((a) => a.code === "structure.overdetermined")) throw new Error("surplus must be reported as a falsifiability asset: " + JSON.stringify(rep.actions.map((a) => a.code)));
});

check("diagnosis is pure: same bank, byte-identical report", () => {
  const bank = U.SynthesisBank.normalize({
    symbols: { p: { role: "parameter" }, q: { role: "output" } },
    equations: [{ id: "e1", lhs: "q", rhs: "p*2" }]
  });
  const r1 = U.SynthDiagnose.report(bank);
  const r2 = U.SynthDiagnose.report(bank);
  eq(JSON.stringify(r1), JSON.stringify(r2), "report not stable");
});

check("diagnosis survives a broken bank without throwing", () => {
  const rep = U.SynthDiagnose.report({ schema: "u3ve.bank/1.0", symbols: {}, equations: [{ id: "e", lhs: "((((", rhs: "" }] });
  if (!rep || rep.ok !== true) throw new Error("report should still be produced: " + JSON.stringify(rep).slice(0, 120));
});

/* ---------------- the whole chain: atlas payload -> number ---------------- */
const ATLAS_FIXTURE = {
  nodes: [
    { i: "nl", title: "NL" },
    { i: "nl-a", p: "nl", title: "Node A", math: { items: [
      { tex: "E=\\sum_{t=0}^{2} P_t" },
      { tex: "C=\\alpha \\cdot \\sum_{t=0}^{2} (P_t \\cdot ef_t)" }
    ] } },
    { i: "nl-b", p: "nl", title: "Node B", math: { items: [{ tex: "D=\\sum_{t=0}^{2} P_t" }] } }
  ],
  series: [
    { id: "P", title: "Production P", symbol: "P_t", index: "t", values: [10, 20, 30], years: [0, 1, 2], unit: "MW" },
    { id: "ef", title: "Emission factor ef", symbol: "ef_t", index: "t", values: [0.5, 0.4, 0.3], years: [0, 1, 2], unit: "t/MWh" }
  ],
  links: [], roles: [], quiz: [], meta: { title: "NL fixture" }
};

/* ---------------- residual plan: laws vs aggregates ---------------- */
function fitBank() {
  const bank = { schema: "u3ve.bank/1.0", symbols: {
    a: { role: "parameter" }, b: { role: "parameter" },
    x: { role: "independent", min: 0, max: 3 }, y: { role: "output" }
  }, equations: [{ id: "e1", lhs: "y", rhs: "a*x+b" }], constraints: [], datasets: [] };
  bank.datasets = [{ id: "obs", title: "obs", x: [0, 1, 2, 3], series: [{ label: "o", data: [1, 3, 5, 7] }], symbol: "y", index: "x" }];
  return bank;
}

check("a law over a dataset unrolls into one residual per row", () => {
  const bank = fitBank();
  const scope = U.ModelGraph.residualPlan ? null : null;
  const sc = { y: { __series: true, base: "y", index: "x", values: [1, 3, 5, 7], x: [0, 1, 2, 3], start: 0 } };
  const plan = U.ModelGraph.residualPlan(bank, Object.assign({ a: 1, b: 1, x: 0, y: 0 }, sc), {});
  eq(plan.items.length, 4, "four observations must give four residuals");
  eq(plan.counts.laws, 1, "the equation is a law");
  eq(plan.counts.aggregates, 0, "no aggregate here");
});

check("an aggregate equation stays a single residual", () => {
  const bank = { schema: "u3ve.bank/1.0", symbols: { E: { role: "output" } }, equations: [
    { id: "agg", lhs: "E", rhs: "sum(t,0,2,P_t)" }], constraints: [], datasets: [] };
  const sc = { P_t: { __series: true, base: "P_t", index: "t", values: [10, 20, 30], start: 0 }, E: 0 };
  const plan = U.ModelGraph.residualPlan(bank, sc, {});
  eq(plan.items.length, 1, "sum() must not be unrolled row by row");
  eq(plan.counts.aggregates, 1, "aggregate counted");
});

check("fit recovers parameters from atlas-shaped data (the school-task loop)", () => {
  const bank = fitBank();
  const rep = U.SynthDiagnose.report(bank, {});
  const fit = rep.layers.fit;
  if (!fit || fit.error) throw new Error("fit layer missing: " + JSON.stringify(fit));
  eq(fit.trusted, true, "identifiable + converged must be trusted: " + JSON.stringify(fit));
  eq(Math.round(fit.values[0].value * 1e6) / 1e6, 2, "slope a");
  eq(Math.round(fit.values[1].value * 1e6) / 1e6, 1, "intercept b");
  eq(fit.rows_used, 4, "all four rows used");
});

check("series that no formula reads is an error, not a green bank", () => {
  const bank = fitBank();
  bank.equations = [{ id: "free", lhs: "q", rhs: "2*3" }];   // data attached, never used
  const rep = U.SynthDiagnose.report(bank);
  eq(rep.layers.data.unreferenced.length, 1, "one detached series");
  const act = rep.actions.filter((a) => a.code === "data.detached");
  if (!act.length) throw new Error("detached data must be an action: " + rep.actions.map((a) => a.code).join(","));
  eq(act[0].severity, "error", "detached data is not a warning");
  if (!act[0].fix) throw new Error("detached data action must carry a fix");
});

check("a fit over partial data is reported but never trusted (INV-7)", () => {
  const bank = fitBank();
  bank.equations.push({ id: "u", lhs: "mystery_var", rhs: "a + 1" });   // unevaluable row
  const fit = U.SynthDiagnose.report(bank).layers.fit;
  if (!fit || fit.error) throw new Error("fit layer missing: " + JSON.stringify(fit));
  eq(fit.trusted, false, "partial coverage must not be trusted");
  eq(fit.why, "partial-data", "why: " + fit.why);
  if (fit.coverage >= 1) throw new Error("coverage must be reported below 1: " + fit.coverage);
  if (!/residual row/.test(fit.coverage_note || "")) throw new Error("coverage note missing");
});

check("a fit over more parameters than the budget is refused by name", () => {
  const bank = fitBank();
  for (let i = 0; i < 30; i++) bank.symbols["p" + i] = { role: "parameter" };
  const fit = U.SynthDiagnose.report(bank).layers.fit;
  eq(fit.skipped, "parameter-budget", "over-budget fit must be skipped: " + JSON.stringify(fit));
  eq(fit.parameters, 32, "the refusal must state how many parameters were in scope");
  eq(fit.limit, 24, "the refusal must state the budget");
  if (!/block the page/.test(fit.why || "")) throw new Error("the refusal must say why: " + fit.why);
});

check("a row the model cannot evaluate is masked, not fatal", () => {
  const bank = fitBank();
  bank.equations.push({ id: "bad", lhs: "sqrt(-1)*a", rhs: "y" });
  const fit = U.ModelGraph.leastSquares(bank, { parameters: ["a", "b"], start: { a: 1, b: 1 },
    scope: { y: { __series: true, base: "y", index: "x", values: [1, 3, 5, 7], x: [0, 1, 2, 3], start: 0 } } });
  if (!isFinite(fit.cost)) throw new Error("one unevaluable row destroyed the cost");
  if (!(fit.rows_dropped >= 1)) throw new Error("dropped rows must be counted");
});

check("a node bank carries its own series (no second call needed)", () => {
  if (!U.AtlasSynth) throw new Error("AtlasSynth not loaded");
  const bank = U.AtlasSynth.bankForNode(ATLAS_FIXTURE, "nl-a", {});
  eq(bank.datasets.length, ATLAS_FIXTURE.series.length, "node bank must ship its data");
  const cat = U.Bindings.catalog(bank.datasets);
  eq(cat.length, 2, "catalog must read the engine dataset shape");
  eq(cat[0].symbol, "P_t", "declared symbol must survive toDataset");
});

check("data-fed symbols are inputs to the structure, not unknowns", () => {
  const bank = U.AtlasSynth.bankForNode(ATLAS_FIXTURE, "nl-a", {});
  const g = U.ModelGraph.analyzeBank(bank);
  const missing = (g.gap.unknownsWithoutValue || []).map((m) => m.symbol);
  if (missing.indexOf("P_t") >= 0 || missing.indexOf("ef_t") >= 0)
    throw new Error("a symbol the data already supplies was counted as unknown: " + missing.join(","));
});

check("formula + atlas data evaluates to the number the model implies", () => {
  const bank = U.AtlasSynth.bankForNode(ATLAS_FIXTURE, "nl-a", {});
  const cat = U.Bindings.catalog(bank.datasets);
  const eqn = bank.equations.filter((e) => /P_t/.test(e.rhs))[0];
  if (!eqn) throw new Error("no indexed equation reached the bank");
  const r = U.Bindings.resolveBounds(eqn.rhs, cat);
  const bound = U.Bindings.bind(r.expr, cat);
  if (!bound.bindings.length) throw new Error("binder resolved nothing: " + r.expr);
  const scoper = U.Bindings.makeScoper(bound);
  const lo = Number(/\((\w+),(-?\d+),(-?\d+),/.exec(r.expr)[2]);
  const hi = Number(/\((\w+),(-?\d+),(-?\d+),/.exec(r.expr)[3]);
  let acc = 0;
  for (let i = lo; i <= hi; i++) acc += E.evaluate(E.tryCompile("P_t").ast, scoper(i, {}));
  eq(acc, 60, "E = sum(P_t) over the bound series");
});

check("diagnosis stays honest on an open atlas bank", () => {
  const bank = U.AtlasSynth.bankForNode(ATLAS_FIXTURE, "nl-a", {});
  const rep = U.SynthDiagnose.report(bank);
  eq(rep.layers.structure.verdict, "underdetermined", "alpha/C/D are genuinely undefined here");
  const act = rep.actions.filter((a) => a.code === "structure.underdetermined")[0];
  const miss = (act.message || "");
  if (/P_t/.test(miss)) throw new Error("diagnosis must not demand data the atlas already gives");
  if (!/alpha/.test(miss)) throw new Error("diagnosis must name the real gap (alpha): " + miss);
});

check("user-visible strings carry no Cyrillic (page speaks English)", () => {
  const fs = require("fs");
  const cyr = /[а-яёА-ЯЁ]/;
  ["assets/ingest/ingest-latex.js", "assets/synth/graph.js", "assets/synth/bindings.js", "assets/synth/diagnose.js", "assets/synth/ui.js"]
    .forEach((rel) => {
      const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      const hits = src.split(/\r?\n/).filter((l) => cyr.test(l) && /message|summary|ctx\.say|toast|placeholder|label:/.test(l));
      if (hits.length) throw new Error(rel + ": " + hits.length + " cyrillic UI string(s): " + hits[0].trim().slice(0, 90));
    });
});

check("diagnosis explains itself in one readable block", () => {
  const bank = U.SynthesisBank.normalize({
    symbols: { x: { role: "output" }, y: { role: "output" } },
    equations: [{ id: "e1", lhs: "x", rhs: "y+1" }]
  });
  const text = U.SynthDiagnose.explain(U.SynthDiagnose.report(bank));
  if (!/underdetermined/.test(text) || text.length < 40) throw new Error("explain too thin: " + text);
});

/* ---------------- solver honesty on real France axes ----------------
   These four checks exist because the kernel produced a wrong number it called converged.
   The hourly France load axis is stored as epoch milliseconds (t ~ 1.79e12) while the load is
   ~4.1e4, so the design columns of a + b*t differ by 11 orders of magnitude and their Gram
   determinant is exactly zero in double precision. Everything below pins that case down. */
const FRAX = JSON.parse(fs.readFileSync(path.join(ROOT, "data/fixtures/fr-payload-subset.json"), "utf8"));
const FRROW = FRAX.series.find((x) => x.id === "rte-fr-consolidated-power-consumption");
const FX = FRROW.years.slice(0, 12).map(Number);
const FY = FRROW.values.slice(0, 12).map(Number);
function lawBank(rhs, params) {
  const symbols = Object.create(null);
  params.forEach((p) => { symbols[p] = { role: "parameter" }; });
  return U.SynthesisBank.normalize({
    equations: [{ lhs: "p_t", rhs: rhs }], symbols: symbols,
    datasets: [{ id: "load", symbol: "p_t", base: "p", index: "t", x: FX, series: [{ data: FY }], unit: "MW" }]
  });
}
function closedForm(cols) {
  /* textbook least squares through normal equations on a CENTERED, rescaled axis (hours): the
     well-conditioned reference the kernel must agree with, computed here and not imported */
  const n = cols.length, G = [], v = new Array(n).fill(0);
  for (let a = 0; a < n; a++) G.push(new Array(n).fill(0));
  for (let i = 0; i < FX.length; i++)
    for (let a = 0; a < n; a++) { v[a] += cols[a][i] * FY[i]; for (let b = 0; b < n; b++) G[a][b] += cols[a][i] * cols[b][i]; }
  for (let k = 0; k < n; k++) {
    let p = k; for (let r = k + 1; r < n; r++) if (Math.abs(G[r][k]) > Math.abs(G[p][k])) p = r;
    [G[k], G[p]] = [G[p], G[k]]; [v[k], v[p]] = [v[p], v[k]];
    for (let r = k + 1; r < n; r++) { const f = G[r][k] / G[k][k]; for (let c = k; c < n; c++) G[r][c] -= f * G[k][c]; v[r] -= f * v[k]; }
  }
  const x = new Array(n);
  for (let k = n - 1; k >= 0; k--) { let s = v[k]; for (let c = k + 1; c < n; c++) s -= G[k][c] * x[c]; x[k] = s / G[k][k]; }
  let rss = 0;
  for (let i = 0; i < FX.length; i++) { let pr = 0; for (let a = 0; a < n; a++) pr += x[a] * cols[a][i]; rss += (pr - FY[i]) ** 2; }
  return { x: x, rmse: Math.sqrt(rss / FX.length) };
}
check("a linear law on an epoch-millisecond axis solves to the textbook answer", () => {
  const hours = FX.map((t) => (t - FX[0]) / 3600000);
  const ref = closedForm([new Array(12).fill(1), hours]);
  const bank = lawBank("a + b*t", ["a", "b"]);
  const fit = U.ModelGraph.leastSquares(bank, { parameters: ["a", "b"], scope: U.SynthDiagnose.seriesScope(bank) });
  if (fit.method !== "affine-lsq") throw new Error("an affine law must not be walked by an iterative solver: " + JSON.stringify(fit.affine_skipped || fit.method));
  if (!fit.trusted) throw new Error("a full-rank fit on all rows must be trusted: " + (fit.why || ""));
  /* slope and intercept in original coordinates: a + b*t with t in ms must reproduce the
     centered fit's slope per hour within the conditioning of the axis itself */
  const slopePerHour = fit.fit.b * 3600000;
  if (Math.abs(slopePerHour - ref.x[1]) > 1e-3 * (Math.abs(ref.x[1]) + 1)) throw new Error("slope differs from closed form: " + slopePerHour + " vs " + ref.x[1]);
  if (Math.abs(fit.rmse - ref.rmse) > 1e-3 * ref.rmse + 1) throw new Error("rmse differs from closed form: " + fit.rmse + " vs " + ref.rmse);
  /* the fitted line must reproduce the data, not merely minimise a formula the UI cannot read */
  const resid = fit.residual.filter(Number.isFinite);
  if (resid.length !== 12) throw new Error("one residual per row expected, got " + resid.length);
  const maxAbs = Math.max.apply(null, resid.map(Math.abs));
  if (maxAbs > 4 * ref.rmse) throw new Error("worst row is far worse than rmse claims: " + maxAbs + " vs " + ref.rmse);
});
check("rank does not depend on the units the axis is written in", () => {
  const G = U.ModelGraph;
  const ms = FX.map((t) => [1, t]);
  const hrs = FX.map((t) => [1, (t - FX[0]) / 3600000]);
  const rms = G.columnRank(ms, 1e-9).rank, rhs = G.columnRank(hrs, 1e-9).rank;
  if (rms !== 2 || rhs !== 2) throw new Error("a line on 12 distinct hours is rank 2 in any units: ms=" + rms + " hours=" + rhs);
  const dup = FX.map((t) => [1 + t, 2 + 2 * t]);
  if (G.columnRank(dup, 1e-9).rank !== 1) throw new Error("two proportional columns must be rank 1");
  const oneRow = [[3, 1]];
  if (G.columnRank(oneRow, 1e-9).rank !== 1) throw new Error("one row cannot carry rank 2");
});
check("a non-affine law is refused by the affine path, not silently solved by it", () => {
  const bank = lawBank("a*(1 + b*exp(c*t))", ["a", "b", "c"]);
  const fit = U.ModelGraph.leastSquares(bank, { parameters: ["a", "b", "c"], scope: U.SynthDiagnose.seriesScope(bank) });
  if (fit.method === "affine-lsq") throw new Error("a*b and exp(c*t) are not affine in the parameters");
  if (!fit.affine_skipped) throw new Error("the refusal must be reported, not hidden");
  if (!fit.affine_skipped.deficient && !(fit.affine_skipped.deviation > 0)) throw new Error("skipped without a reason: " + JSON.stringify(fit.affine_skipped));
});
check("a law quadratic in the axis is still affine in the parameters", () => {
  /* t*t is a DESIGN column, not a parameter power: a + b*t^2 has one exact linear optimum and the
     kernel must use it. Guarding this keeps the affine test about parameters, not about the data. */
  const bank = lawBank("a + b*t*t", ["a", "b"]);
  const fit = U.ModelGraph.leastSquares(bank, { parameters: ["a", "b"], scope: U.SynthDiagnose.seriesScope(bank) });
  if (fit.method !== "affine-lsq") throw new Error("a + b*t^2 is affine in (a,b) but was sent to the iterative path");
  if (!Number.isFinite(fit.rmse)) throw new Error("no fit quality reported");
});
check("a rank-deficient law is never presented as a solution", () => {
  const bank = lawBank("a*(1 + t) + b*(2 + 2*t)", ["a", "b"]);
  const fit = U.ModelGraph.leastSquares(bank, { parameters: ["a", "b"], scope: U.SynthDiagnose.seriesScope(bank) });
  if (fit.trusted === true) throw new Error("proportional columns cannot both be identified");
  if (fit.identifiability.rank === 2) throw new Error("rank must report the deficiency");
});

console.log("\n" + (fail ? "GRAPH CHECK FAILED" : "GRAPH CHECK PASSED") + " · " + (pass + fail) + " checks, " + fail + " failed");
process.exit(fail ? 1 : 0);

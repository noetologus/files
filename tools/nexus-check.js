#!/usr/bin/env node
/* Contract tests for the v13 Nexus typed model synthesis layer. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
global.window = global;
[
  "assets/expr.js",
  "assets/nexus/units.js",
  "assets/nexus/ontology.js",
  "assets/nexus/typed.js",
  "assets/nexus/assembler.js",
  "assets/nexus/structure.js",
  "assets/nexus/dae.js",
  "assets/nexus/analysis.js",
  "assets/nexus/conflicts.js",
  "assets/nexus/extract.js",
  "assets/nexus/presets.js"
].forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }));

const U = global.U3VE;
let ok = 0, fail = 0;
function check(name, fn) {
  try { fn(); ok++; console.log("ok   " + name); }
  catch (e) { fail++; console.error("FAIL " + name + ": " + e.message); }
}
function eq(a, b, msg) {
  const sa = JSON.stringify(a), sb = JSON.stringify(b);
  if (sa !== sb) throw new Error(`${msg || "mismatch"}: ${sa} !== ${sb}`);
}
function near(a, b, eps, msg) {
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) > (eps || 1e-6)) {
    throw new Error(`${msg || "not near"}: ${a} !== ${b}`);
  }
}
function simple() {
  const m = U.NexusIR.empty({ title: "simple", options: { t0: 0, t1: 4, dt: 1 } });
  const add = (type, id, params) => U.NexusIR.addComponent(m, type, { id, params: params || {} });
  add("Bus", "bus", { slack: 1 });
  add("Wind", "wind", { p_max: 1000, cf: 0.5 });
  add("Load", "load", { fixed: 300, dataset: "" });
  add("Battery", "batt", { capacity: 1000, p_max: 100, policy: 0.4, soc0: 0.5 });
  add("Interconnector", "ic", { capacity: 500 });
  ["wind:p:bus:bus", "load:p:bus:bus", "batt:p:bus:bus", "ic:p:bus:bus"].forEach((s) => {
    const p = s.split(":"); U.NexusIR.connect(m, p[0], p[1], p[2], p[3]);
  });
  return m;
}
function charging() {
  const m = U.NexusIR.empty({ title: "charging", options: { t0: 0, t1: 2, dt: 1 } });
  const add = (type, id, params) => U.NexusIR.addComponent(m, type, { id, params: params || {} });
  add("Bus", "bus", { slack: 1 });
  add("Wind", "wind", { p_max: 1000, cf: 1 });
  add("Load", "load", { fixed: 200, dataset: "" });
  add("Battery", "batt", { capacity: 1000, p_max: 100, policy: 0.5, soc0: 0.5 });
  add("Interconnector", "ic", { capacity: 1000 });
  ["wind:p:bus:bus", "load:p:bus:bus", "batt:p:bus:bus", "ic:p:bus:bus"].forEach((s) => {
    const p = s.split(":"); U.NexusIR.connect(m, p[0], p[1], p[2], p[3]);
  });
  return m;
}

check("unit algebra converts and checks dimensions", () => {
  near(U.NexusUnits.convert(1, "MWh", "kWh").value, 1000, 1e-9);
  near(U.NexusUnits.convert(0, "degC", "K").value, 273.15, 1e-9);
  eq(U.NexusUnits.compatible("MW", "MWh/h"), true);
  eq(U.NexusUnits.compatible("MW", "MWh"), false);
  eq(U.NexusUnits.dimText(U.NexusUnits.parse("MW").unit.dim), "M·L^2/T^3");
});

/* ---------------- Netherlands atlas notation ---------------- *
 * The NL atlas publishes its series units in Cyrillic and with typographic '·'.
 * Before this a parse failure removed the row from every dimensional veto in
 * silence, so France-only notation was a hole rather than an error. The labels
 * below are taken verbatim from the payload rows (see data/fixtures/nl-shape-note.md
 * and make-nl-subset.py); a label not present in the data must stay UNKNOWN. */
check("NL cyrillic unit labels parse and match their latin dimension", () => {
  const pairs = [["МВт", "MW"], ["ГВт", "GW"], ["МВт·ч", "MWh"], ["ГВт·ч", "GWh"], ["ТВт·ч", "TWh"], ["ТДж", "TJ"], ["км²", "km^2"], ["м³", "m^3"], ["ч", "h"]];
  pairs.forEach(([cy, la]) => {
    const a = U.NexusUnits.parse(cy), b = U.NexusUnits.parse(la);
    eq(a.ok, true, cy + " must parse: " + a.error);
    eq(b.ok, true, la + " must parse");
    eq(U.NexusUnits.dimText(a.unit.dim), U.NexusUnits.dimText(b.unit.dim), cy + " vs " + la + " dimension");
    eq(U.NexusUnits.compatible(cy, la), true, cy + " must be compatible with " + la);
  });
  near(U.NexusUnits.convert(1, "ГВт·ч", "GWh").value, 1, 1e-12, "ГВт·ч == GWh");
  eq(U.NexusUnits.compatible("ГВт", "ГВт·ч"), false, "capacity and energy must not be interchangeable");
});

check("NL multi-word and dimensionless labels are registered only as written", () => {
  /* These strings cannot be composed from atoms — they are whole labels the atlas
     uses, so they are admitted by exact string, each with a stated dimension. */
  const exact = { "о.е.": "1", "тыс.": "1", "событий": "1", "доля суток": "1", "r": "1", "ч": "T", "кг н.э.": "M", "°C·сут": "T·Th", "градусо-дни": "T·Th" };
  Object.keys(exact).forEach((u) => {
    const r = U.NexusUnits.parse(u);
    eq(r.ok, true, u + " must parse: " + r.error);
    eq(U.NexusUnits.dimText(r.unit.dim), exact[u], u + " dimension");
  });
  /* nothing is invented: an unregistered Cyrillic phrase stays an unknown unit */
  eq(U.NexusUnits.parse("мегаватт-в-кубометре").ok, false, "unknown cyrillic label must fail, not guess");
  eq(U.NexusUnits.parse("МВт·ч·сут·км²").ok, true, "composable product must still parse");
});

check("every unit label in the NL fixture parses", () => {
  const fx = path.join(ROOT, "data", "fixtures", "nl-payload-subset.json");
  if (!fs.existsSync(fx)) throw new Error("NL fixture missing — run data/fixtures/make-nl-subset.py");
  const payload = JSON.parse(fs.readFileSync(fx, "utf8"));
  if (payload.series.length < 4) throw new Error("fixture must carry series rows");
  const bad = payload.series.filter((s) => s.unit && !U.NexusUnits.parse(s.unit).ok)
    .map((s) => s.id + "=" + JSON.stringify(s.unit) + " (" + (U.NexusUnits.parse(s.unit).error || "") + ")");
  eq(bad, [], "unparsable NL units: " + bad.join(", "));
});

check("conditional and min/max units use branch dimensions", () => {
  const symbols = { x: { unit: "MW" }, a: { unit: "MW" }, b: { unit: "MW" }, t: { unit: "h" } };
  eq(U.NexusUnits.checkEquation("x", "if(t>0,a,b)", symbols).ok, true);
  eq(U.NexusUnits.checkEquation("x", "min(0,a)", symbols).ok, true);
  eq(U.NexusUnits.checkEquation("x", "max(a,0)", symbols).ok, true);
  eq(U.NexusUnits.checkEquation("x", "if(t>0,a,t)", symbols).ok, false);
  eq(U.NexusUnits.checkEquation("x", "if(t>0,0,a)", symbols).ok, true);
  eq(U.NexusUnits.checkEquation("x", 'if(t>0,interp("d",t),a)', symbols).ok, true);
});

check("ontology exposes typed ports and domains", () => {
  const c = U.NexusOntology.component("Line", "l1");
  eq(U.NexusOntology.portsOf(c).map((p) => p.id), ["a", "b"]);
  eq(U.NexusOntology.portOf(c, "a").domain, "electrical");
  eq(U.NexusOntology.portOf(c, "a").potential, "theta_a");
  eq(U.NexusOntology.component("Battery", "b").params.capacity, 4000);
});

check("NL scenario assembles without errors", () => {
  const m = U.NexusPresets.get("nl-2030");
  const s = U.NexusAssembler.assemble(m);
  eq(s.stats.components, 17);
  eq(s.stats.connections, 16);
  eq(s.stats.equations, 25);
  eq(s.stats.errors, 0);
  eq(s.states.length, 1);
  eq(s.states[0].id, "batt_n_soc");
});

check("NL scenario is structurally square and index 1", () => {
  const s = U.NexusAssembler.assemble(U.NexusPresets.get("nl-2030"));
  const st = U.NexusStructure.analyze(s);
  eq(st.square, true);
  eq(st.equations, 25);
  eq(st.unknowns, 25);
  eq(st.unmatchedEquations.length, 0);
  eq(st.unmatchedVariables.length, 0);
  eq(st.pantelides.highIndex, false);
  eq(st.pantelides.index, 1);
  eq(st.blocks.length, 25);
});

check("NL scenario solves a 24-hour DAE", () => {
  const s = U.NexusAssembler.assemble(U.NexusPresets.get("nl-2030"));
  const r = U.NexusDAE.solve(s);
  eq(r.ok, true);
  eq(r.rows.length, 25);
  if (!(r.maxResidual < 1e-6)) throw new Error("residual too high: " + r.maxResidual);
  if (r.metrics.socMin < 0.05) throw new Error("SOC below reserve: " + r.metrics.socMin);
  eq(r.constraintViolations.length, 0);
  if (!(r.metrics.maxLine < 7000 + 1e-6)) throw new Error("line over capacity: " + r.metrics.maxLine);
});

check("cost integrates step intervals, not the initial row", () => {
  const s = U.NexusAssembler.assemble(U.NexusPresets.get("nl-2030"));
  const r = U.NexusDAE.solve(s);
  const gas = r.series.gas_c_p.slice(1).reduce((a, v) => a + v, 0);
  const imports = r.series.ic_n_p.slice(1).reduce((a, v) => a + Math.max(0, v), 0);
  near(r.metrics.cost, gas * 58 + imports * 72, 1e-3);
});

check("electrical balance holds in every row", () => {
  const s = U.NexusAssembler.assemble(U.NexusPresets.get("nl-2030"));
  const r = U.NexusDAE.solve(s);
  for (const row of r.rows) {
    const v = row.values;
    const supply = v.wind_n_p + v.solar_s_p + v.gas_c_p + v.batt_n_p + v.ic_n_p;
    const demand = v.load_c_p + v.load_s_p + v.hp_c_p;
    near(supply, demand, 1e-5, "row t=" + row.t);
  }
});

check("line conservation p_b = -p_a", () => {
  const s = U.NexusAssembler.assemble(U.NexusPresets.get("nl-2030"));
  const r = U.NexusDAE.solve(s);
  for (const row of r.rows) {
    near(row.values.line_nc_p_a + row.values.line_nc_p_b, 0, 1e-5);
    near(row.values.line_cs_p_a + row.values.line_cs_p_b, 0, 1e-5);
  }
});

check("storage ODE charges with negative power", () => {
  const s = U.NexusAssembler.assemble(charging());
  const r = U.NexusDAE.solve(s);
  eq(r.ok, true);
  if (!(r.series.batt_soc[1] > r.series.batt_soc[0])) throw new Error("SOC did not increase while charging");
});

check("missing dataset is an assembly error", () => {
  const m = U.NexusPresets.get("nl-2030");
  m.datasets = m.datasets.filter((d) => d.id !== "nl_wind_cf");
  const s = U.NexusAssembler.assemble(m);
  if (!s.diagnostics.some((d) => d.code === "dataset.missing")) throw new Error("dataset.missing not diagnosed");
  const r = U.NexusDAE.solve(s);
  eq(r.ok, false);
});

check("excessive time horizon is rejected", () => {
  const m = simple();
  m.options.t1 = 1e6;
  const r = U.NexusDAE.solve(U.NexusAssembler.assemble(m));
  eq(r.ok, false);
  if (!/limit/.test(r.error || "")) throw new Error("step limit was not reported");
});

check("normalize tolerates malformed collections", () => {
  const m = U.NexusIR.normalize({ components: {}, connections: "x", fragments: null, datasets: 5 });
  eq(m.components.length, 0);
  eq(m.connections.length, 0);
  eq(m.fragments.length, 0);
  eq(m.datasets.length, 0);
  const n = U.NexusIR.normalize({ components: [{ id: 1, type: "Bus" }, { id: 2, type: "Wind" }], connections: [{ from: { component: 2, port: "p" }, to: { component: 1, port: "bus" } }] });
  eq(n.connections.length, 1);
  eq(typeof n.connections[0].from.component, "string");
});

check("unconnected gas is diagnosed, not priced", () => {
  const m = U.NexusPresets.get("microgrid");
  U.NexusIR.addComponent(m, "Gas", { id: "extra-gas", params: { p_max: 500, cost: 70, eta: 0.5, co2_intensity: 0.25 } });
  const s = U.NexusAssembler.assemble(m);
  const st = U.NexusStructure.analyze(s);
  eq(st.square, false);
  eq(st.unmatchedVariables.indexOf("extra_gas_p") >= 0, true);
  const r = U.NexusDAE.solve(s);
  eq(r.ok, false);
  if (!/not square/.test(r.error || "")) throw new Error("unconnected gas was not diagnosed");
});

check("unconnected component does not change dispatch", () => {
  const base = U.NexusDAE.solve(U.NexusAssembler.assemble(U.NexusPresets.get("microgrid")));
  const m = U.NexusPresets.get("microgrid");
  U.NexusIR.addComponent(m, "Wind", { id: "extra-wind", params: { p_max: 1000, cf: 0.9 } });
  const extra = U.NexusDAE.solve(U.NexusAssembler.assemble(m));
  eq(extra.ok, true);
  near(extra.metrics.cost, base.metrics.cost, 1e-6);
  near(extra.metrics.co2, base.metrics.co2, 1e-6);
});

check("unit mismatch blocks a coherent model", () => {
  const m = simple();
  U.NexusIR.addFragment(m, { id: "bad-unit", lhs: "wind_p", rhs: "t", unit: "MW" });
  const s = U.NexusAssembler.assemble(m);
  if (!s.diagnostics.some((d) => d.code === "unit.mismatch")) throw new Error("unit mismatch not diagnosed");
});

check("duplicate equation ids are diagnosed", () => {
  const m = U.NexusPresets.get("microgrid");
  m.fragments.push({ id: "f_dup", lhs: "wind_p", rhs: "wind_p_max*wind_cf", enabled: true });
  m.fragments.push({ id: "f_dup", lhs: "wind_p", rhs: "0", enabled: true });
  const s = U.NexusAssembler.assemble(m);
  const d = s.diagnostics.filter((x) => x.code === "equation.duplicate" && x.severity === "error");
  eq(d.length, 1);
});

check("duplicate target produces a minimal conflict", () => {
  const m = simple();
  U.NexusIR.addFragment(m, { id: "dup", lhs: "wind_p", rhs: "0", unit: "MW" });
  const s = U.NexusAssembler.assemble(m);
  const st = U.NexusStructure.analyze(s);
  const c = U.NexusConflicts.detect(s, st);
  const dup = c.items.filter((x) => x.code === "conflict.duplicate")[0];
  if (!dup) throw new Error("duplicate conflict not detected");
  if (!dup.equations.includes("dup")) throw new Error("minimal set does not contain the user fragment");
});

check("domain mismatch is rejected by the IR", () => {
  const valid = U.NexusIR.empty();
  U.NexusIR.addComponent(valid, "Bus", { id: "bus" });
  U.NexusIR.addComponent(valid, "Wind", { id: "wind" });
  let threw = false;
  try { U.NexusIR.connect(valid, "wind", "p", "bus", "bus"); } catch (e) { threw = true; }
  eq(threw, false); // wind p -> electrical bus is valid
  const m = simple();
  threw = false;
  try { U.NexusIR.connect(m, "wind", "p", "batt", "p"); } catch (e) { threw = true; }
  eq(threw, false); // flow-to-flow is allowed by the IR; the assembler diagnoses it
  threw = false;
  try { U.NexusIR.connect(m, "wind", "p", "bus", "bus"); } catch (e) { threw = true; }
  eq(threw, true); // exact duplicate is rejected
  threw = false;
  try {
    const h = U.NexusIR.empty();
    U.NexusIR.addComponent(h, "Bus", { id: "e" });
    U.NexusIR.addComponent(h, "HeatBus", { id: "h" });
    U.NexusIR.connect(h, "e", "bus", "h", "bus");
  } catch (e) { threw = true; }
  eq(threw, true);
});

check("text front-end extracts candidates without executing", () => {
  const e = U.NexusExtract.extract("Wind capacity = 6000 MW. Gas price = 32 EUR/MWh. Assume no losses.\np_gas = p_max * 0.5");
  eq(e.equations.length, 1);
  eq(e.components.map((c) => c.type).sort(), ["Gas", "Wind"]);
  eq(e.assumptions.length, 1);
  if (!e.numbers.some((n) => n.unit === "MW" && n.value === 6000)) throw new Error("6000 MW not extracted");
});

check("sensitivity ranks parameters and marks weak ones", () => {
  const s = U.NexusAssembler.assemble(U.NexusPresets.get("microgrid"));
  const a = U.NexusAnalysis.sensitivity(s, { maxParams: 3, solve: { maxIterations: 30 } });
  eq(a.ok, true);
  if (!(a.rank >= 1)) throw new Error("rank is zero");
  if (!a.rows.some((r) => r.status === "identifiable")) throw new Error("no identifiable parameter");
});

check("Monte Carlo is deterministic for a fixed seed", () => {
  const s = U.NexusAssembler.assemble(U.NexusPresets.get("microgrid"));
  const a = U.NexusAnalysis.uncertainty(s, { samples: 3, maxParams: 1, seed: 7, solve: { maxIterations: 25 } });
  const b = U.NexusAnalysis.uncertainty(s, { samples: 3, maxParams: 1, seed: 7, solve: { maxIterations: 25 } });
  eq(a.ok, true);
  eq(b.ok, true);
  const id = Object.keys(a.outputs)[0];
  near(a.outputs[id].mean[0], b.outputs[id].mean[0], 1e-12);
});

check("solver is deterministic", () => {
  const s1 = U.NexusAssembler.assemble(U.NexusPresets.get("microgrid"));
  const s2 = U.NexusAssembler.assemble(U.NexusPresets.get("microgrid"));
  const a = U.NexusDAE.solve(s1), b = U.NexusDAE.solve(s2);
  eq(a.ok, true); eq(b.ok, true);
  near(a.metrics.cost, b.metrics.cost, 1e-9);
  near(a.series.gas_p[3], b.series.gas_p[3], 1e-12);
});

check("high-index systems are diagnosed, not silently solved", () => {
  const s = U.NexusAssembler.assemble(simple());
  s.equations = s.equations.filter((e) => e.kind !== "differential");
  const st = U.NexusStructure.analyze(s);
  eq(st.pantelides.highIndex, true);
  const r = U.NexusDAE.solve(s);
  eq(r.ok, false);
});

if (fail) {
  console.error(`\nNEXUS CHECK FAILED · ${ok} ok · ${fail} fail`);
  process.exit(1);
}
console.log(`\nNEXUS CHECK PASSED · ${ok} checks`);

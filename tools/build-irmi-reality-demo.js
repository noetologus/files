#!/usr/bin/env node
/* Build the P0.2 Reality/Formal demo deterministically. */
"use strict";
var fs = require("fs");
var path = require("path");
var vm = require("vm");
var ROOT = path.resolve(__dirname, "..");
global.window = global;
["assets/domain/canonical-json.js", "assets/domain/fnv1a.js", "assets/irmi/contracts.js",
 "assets/irmi/units.js", "assets/irmi/reality.js", "assets/irmi/formal.js"].forEach(function (f) {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f });
});
var R = global.U3VE.IRMI.reality, F = global.U3VE.IRMI.formal;
var REG = JSON.parse(fs.readFileSync(path.join(ROOT, "data/irmi/formal-registry.json"), "utf8"));
var r = R.newRecord({ id: "demo.reality.hosting", title: "Hosting capacity LV feeder", kind: "manual", ref: "atlas:demo" });
r.entities.push({ id: "e1", label: "LV feeder", kind: "AGENT", roles: ["system", "party"], status: "reported", src: "atlas:title" });
r.entities.push({ id: "e2", label: "solar feed-in", kind: "PROCESS", roles: ["resource"], status: "reported", src: "atlas:tag" });
r.entities.push({ id: "e3", label: "transformer", kind: "RESOURCE", roles: ["resource"], status: "reported", src: "atlas:input" });
r.states.push({ id: "s1", label: "active power", of: "e1", variable: "P", scale: "numeric", unit: "MW", value: null, t: { kind: "discrete" }, status: "reported", src: "atlas:math" });
r.states.push({ id: "s2", label: "voltage", of: "e1", variable: "V", scale: "numeric", unit: "kV", value: null, t: { kind: "discrete" }, status: "measured", src: "atlas:series" });
r.states.push({ id: "s3", label: "thermal loading", of: "e3", variable: "T", scale: "numeric", unit: "degC", value: null, t: { kind: "discrete" }, status: "reported", src: "atlas:math" });
r.relations.push({ id: "r1", kind: "FLOW", from: "e2", to: "e1", sign: 1, time: "discrete", status: "reported", src: "atlas:math", nonlinear: false });
r.relations.push({ id: "r2", kind: "PART_OF", from: "e3", to: "e1", sign: 0, time: "none", status: "reported", src: "atlas:links", nonlinear: false });
r.causes.push({ id: "c1", from: "e2", to: "s1", sign: 1, mechanism: "feed-in", evidence: "literature", status: "reported", src: "atlas:drv", phrase: "solar feed-in increases active power", conditions: [] });
r.causes.push({ id: "c2", from: "s1", to: "s2", sign: -1, mechanism: "voltage drop", evidence: "literature", status: "reported", src: "atlas:drv", phrase: "power flow lowers voltage", conditions: [] });
r.causes.push({ id: "c3", from: "s2", to: "e2", sign: 0, mechanism: "protection", evidence: "hypothesis", status: "unknown", src: "atlas:openq", phrase: "voltage may limit feed-in", conditions: ["reverse flow"] });
r.norms.push({ id: "n1", variable: "s2", op: "<=", value: 1.1, unit: "kV", deontic: "must", issuer: "grid code", status: "reported", src: "atlas:reg", critical: true });
r.goals.push({ id: "g1", phrase: "maximize hosting capacity", variable: "s1", direction: "max", target: null, horizon: "2030", stakeholder: "DSO", status: "reported", src: "atlas:prob" });
r.interventions.push({ id: "i1", what: "increase transformer capacity", affects: ["s1", "s3"], evidence: "intervention", structural: true, regime: false, status: "reported", src: "atlas:cons" });
r.epistemics.data.push({ id: "d1", series: "SCADA active power", coverage: 0.9, unit: "MW", status: "measured", src: "atlas:series" });
r.epistemics.uncertainty.push("forecast", "parameter");
r.time.kind = "discrete"; r.time.data_kind = "discrete"; r.time.horizon = "2030"; r.time.note = "hourly SCADA + formula time";
r.boundary.scope = "LV feeder"; r.boundary.levels = ["feeder", "substation"]; r.boundary.spatial = true;
r.source.generated = "demo.reality.hosting";
var sig = R.signature(r), diag = R.validate(r, REG), ddd = R.detectDDD(r), al = F.align(r, sig, REG), qs = F.questions(r, sig, al, ddd, diag, REG);
var out = { schema: "irmi.reality-demo/0.2", at: "2027-01-02T00:00:00Z", record: r, signature: sig, diagnostics: diag, ddd: ddd, alignment: al, questions: qs, counterfactual: F.counterfactual([r], REG), fragment: F.fragment(r, al, qs) };
fs.writeFileSync(path.join(ROOT, "data/irmi/reality-demo.json"), JSON.stringify(out, null, 2) + "\n");
fs.writeFileSync(path.join(ROOT, "out/irmi/reality.json"), JSON.stringify(out, null, 2) + "\n");
console.log("IRMI reality demo: dims=" + JSON.stringify(sig.dims) + " klir=" + sig.klir + " ladder=" + al.ladder.max + " questions=" + qs.count);

#!/usr/bin/env node
/* Build the four IRMI P0.1 demo records deterministically. */
"use strict";
var fs = require("fs");
var path = require("path");
var vm = require("vm");
var ROOT = path.resolve(__dirname, "..");
global.window = global;
["assets/domain/canonical-json.js", "assets/domain/fnv1a.js", "assets/irmi/contracts.js",
 "assets/irmi/units.js", "assets/irmi/registry.js", "assets/irmi/linker.js",
 "assets/irmi/runner.js", "assets/irmi/guarantees.js"].forEach(function (f) {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f });
});
var I = global.U3VE.IRMI, M = I.registry.MODELS, A = I.registry.ADAPTERS;
function m(id) { return JSON.parse(JSON.stringify(M.filter(function (x) { return x.id === id; })[0])); }
function p(id, intent, connections) { return { id: id, intent: intent, question: id, scope_ref: "atlas:context.demo", required_connections: connections || [] }; }
function build(id, intent, models, inputs, connections) {
  var plan = I.linker.compile(p(id, intent, connections), models, A, { inputs: inputs });
  var run = I.runner.execute(plan, inputs);
  return { id: id, intent: intent, plan: plan, run: run };
}
var A1 = build("demo.thermal", "ASSESS", [m("model.thermal"), m("model.degradation.a")],
  { "model.thermal.electrical_power": 1000, "model.thermal.ambient_temp": 25 },
  [{ from: "model.thermal.hotspot_temp", to: "model.degradation.a.hotspot_temp" }]);
var B1 = build("demo.missing", "PREDICT", [m("model.network.flow")], { "model.network.flow.demand": 50 });
var C1 = build("demo.hosting", "OPTIMIZE", [m("model.network.flow"), m("model.economics"), m("model.hosting.optimization")],
  { "model.network.flow.demand": 100, "model.network.flow.capacity": 80, "model.economics.price": 50 },
  [{ from: "model.network.flow.served", to: "model.economics.served" },
   { from: "model.network.flow.constraint", to: "model.hosting.optimization.limit" },
   { from: "model.economics.objective", to: "model.hosting.optimization.objective" }]);
var D1 = build("demo.conflict", "COMPARE", [m("model.degradation.a"), m("model.degradation.b")],
  { "model.degradation.a.hotspot_temp": 80, "model.degradation.b.cycles": 100 });
var demo = { schema: "irmi.demo/1.0", version: I.VERSION, at: "2027-01-02T00:00:00Z",
  scenarios: [A1, B1, C1, D1] };
fs.mkdirSync(path.join(ROOT, "data/irmi"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "data/irmi/demo.json"), JSON.stringify(demo, null, 2) + "\n");
fs.mkdirSync(path.join(ROOT, "out/irmi"), { recursive: true });
[A1, B1, C1, D1].forEach(function (x) { fs.writeFileSync(path.join(ROOT, "out/irmi", x.id.replace("demo.", "") + ".json"), JSON.stringify(x, null, 2) + "\n"); });
console.log("IRMI demo: " + [A1, B1, C1, D1].map(function (x) { return x.id + "=" + x.run.verdict; }).join(" · "));

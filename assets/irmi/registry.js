/* IRMI P0.1 — reference ModelSpec and Adapter registry.
   These are descriptions, not truth claims. Runner implementations are separate. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var IRMI = U.IRMI = U.IRMI || {};
  var none = { regime: [], dt: null, horizon: null, spatial: null, assumptions_ref: [] };
  function port(name, direction, sem, unit, kind, scope) {
    return { name: name, direction: direction, sem_type: sem, unit: unit, kind: kind || "VALUE",
      scope: scope || none, uncertainty: { type: "NONE", payload: null } };
  }
  var MODELS = [
    { id: "model.network.flow", version: "1.0.0", family: "NETWORK", status: "IMPLEMENTED",
      equations_ref: "irmi://network/flow", assumptions: [{ id: "single_bus", text: "single-bus balance for P0.1", ref: "atlas:assumption.single_bus" }],
      solver_req: { required_inputs: ["demand", "capacity"], strategy: "deterministic" }, ports: [
        port("demand", "IN", "oeo:ElectricPower", "MW"), port("capacity", "IN", "irmi:Capacity", "MW"),
        port("served", "OUT", "oeo:ElectricPower", "MW"), port("unserved", "OUT", "irmi:UnservedEnergy", "MW"),
        port("constraint", "OUT", "irmi:CapacityConstraint", "MW", "CONSTRAINT")
      ], meta: { implementation: "network.flow" } },
    { id: "model.thermal", version: "1.0.0", family: "CONTINUOUS_DYNAMICS", status: "IMPLEMENTED",
      equations_ref: "irmi://thermal/lumped", assumptions: [{ id: "lumped", text: "lumped thermal capacitance", ref: "atlas:assumption.lumped" }],
      solver_req: { required_inputs: ["electrical_power", "ambient_temp"], strategy: "deterministic" }, ports: [
        port("electrical_power", "IN", "oeo:ElectricPower", "kW"), port("ambient_temp", "IN", "irmi:Temperature", "degC"),
        port("hotspot_temp", "OUT", "irmi:Temperature", "degC"), port("heat_loss", "OUT", "irmi:Heat", "kW")
      ], meta: { implementation: "thermal.lumped" } },
    { id: "model.storage", version: "1.0.0", family: "STATE_TRANSITION", status: "IMPLEMENTED",
      equations_ref: "irmi://storage/soc", assumptions: [{ id: "soc_linear", text: "linear SOC for P0.1", ref: "atlas:assumption.soc_linear" }],
      solver_req: { required_inputs: ["power", "duration"], strategy: "deterministic" }, ports: [
        port("power", "IN", "oeo:ElectricPower", "kW"), port("duration", "IN", "irmi:Duration", "h"),
        port("power_out", "OUT", "oeo:ElectricPower", "kW"), port("energy", "OUT", "oeo:Energy", "kWh")
      ], meta: { implementation: "storage.power" } },
    { id: "model.economics", version: "1.0.0", family: "OPTIMIZATION_CONTROL", status: "IMPLEMENTED",
      equations_ref: "irmi://economics/cost", assumptions: [{ id: "linear_cost", text: "linear energy cost", ref: "atlas:assumption.linear_cost" }],
      solver_req: { required_inputs: ["served", "price"], strategy: "deterministic" }, ports: [
        port("served", "IN", "oeo:ElectricPower", "MW"), port("price", "IN", "irmi:Price", "EUR/MWh"),
        port("cost", "OUT", "irmi:Cost", "EUR/h"), port("objective", "OUT", "irmi:Cost", "EUR/h", "OBJECTIVE")
      ], meta: { implementation: "economics.cost" } },
    { id: "model.hosting.optimization", version: "1.0.0", family: "OPTIMIZATION_CONTROL", status: "REFERENCE",
      equations_ref: "irmi://optimization/hosting", assumptions: [{ id: "convex", text: "convex feasible set", ref: "atlas:assumption.convex" }],
      solver_req: { required_inputs: [], strategy: "external" }, ports: [
        port("capacity", "IN", "irmi:Capacity", "MW"), port("objective", "IN", "irmi:Cost", "EUR/h", "OBJECTIVE"),
        port("limit", "IN", "irmi:CapacityConstraint", "MW", "CONSTRAINT"), port("plan", "OUT", "irmi:Plan", "1")
      ], meta: { implementation: "optimization.reference", note: "reference only; no numeric optimizer in P0.1" } },
    { id: "model.degradation.a", version: "1.0.0", family: "INFERENCE", status: "IMPLEMENTED",
      equations_ref: "irmi://degradation/a", assumptions: [{ id: "arrhenius", text: "thermal acceleration", ref: "atlas:assumption.arrhenius" }],
      solver_req: { required_inputs: ["hotspot_temp"], strategy: "deterministic" }, ports: [
        port("hotspot_temp", "IN", "irmi:Temperature", "degC"), port("health", "OUT", "irmi:Health", "1"),
        port("evidence", "OUT", "irmi:Evidence", "1")
      ], meta: { implementation: "degradation.a" } },
    { id: "model.degradation.b", version: "1.0.0", family: "INFERENCE", status: "REFERENCE",
      equations_ref: "irmi://degradation/b", assumptions: [{ id: "cycle_count", text: "cycle-count model", ref: "atlas:assumption.cycle" }],
      solver_req: { required_inputs: ["cycles"], strategy: "deterministic" }, ports: [
        port("cycles", "IN", "irmi:CycleCount", "1"), port("health", "OUT", "irmi:Health", "1")
      ], meta: { implementation: "degradation.b" } }
  ];
  var ADAPTERS = [
    { id: "adapter.kw_to_mw", version: "1.0.0", src: "oeo:ElectricPower@kW", dst: "oeo:ElectricPower@MW",
      map: { type: "EXPR", value: "x/1000" }, lossy: false, loss_note: null,
      warrants: [{ kind: "THEORY", evidence_ref: "atlas:evidence.unit-conversion" }],
      tests: [{ input: 1000, expected: 1, tol: 1e-12 }, { input: 0, expected: 0, tol: 1e-12 }] },
    { id: "adapter.kwh_to_mwh", version: "1.0.0", src: "oeo:Energy@kWh", dst: "oeo:Energy@MWh",
      map: { type: "EXPR", value: "x/1000" }, lossy: false, loss_note: null,
      warrants: [{ kind: "THEORY", evidence_ref: "atlas:evidence.unit-conversion" }],
      tests: [{ input: 1000, expected: 1, tol: 1e-12 }] },
    { id: "adapter.min15_to_h", version: "1.0.0", src: "irmi:Time@min15", dst: "irmi:Time@h",
      map: { type: "EXPR", value: "x/4" }, lossy: true, loss_note: "15-minute states are aggregated to hourly means",
      warrants: [{ kind: "TEST", evidence_ref: "atlas:evidence.time-aggregation" }],
      tests: [{ input: 4, expected: 1, tol: 1e-12 }] },
    { id: "adapter.c_to_k", version: "1.0.0", src: "irmi:Temperature@degC", dst: "irmi:Temperature@K",
      map: { type: "EXPR", value: "x+273.15" }, lossy: false, loss_note: null,
      warrants: [{ kind: "THEORY", evidence_ref: "atlas:evidence.thermodynamic-scale" }],
      tests: [{ input: 0, expected: 273.15, tol: 1e-9 }] }
  ];
  IRMI.registry = { MODELS: MODELS, ADAPTERS: ADAPTERS };
})(typeof window !== "undefined" ? window : globalThis);

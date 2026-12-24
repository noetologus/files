/* Canonical concept registry (v32 §3.2).
   Small, explicit and versioned on purpose: the aggregation layer must be able
   to say "these two ports mean different things" without guessing from units.
   `assets/data/concepts.json` is the same data for tools that do not run JS;
   tools/cal-coverage.js refuses a tree where the two copies drift. */
(function (global) {
  "use strict";
  global.U3VE = global.U3VE || {};
  global.U3VE.CONCEPTS = {
    schema: "u3ve.concepts/1.0",
    version: "1.0.0",
    concepts: [
      { id: "elec.node", label: "Electrical bus node", domain: "electrical", quantityKind: "potential", boundaryRole: "interface", timeSemantics: "instantaneous", signConvention: "into-node", couplesWith: ["elec.gen", "elec.load", "elec.storage", "elec.line", "elec.import"], transform: "identity" },
      { id: "elec.gen", label: "Net electrical generation", domain: "electrical", quantityKind: "power", boundaryRole: "internal", timeSemantics: "dispatch", signConvention: "positive-into-bus", couplesWith: ["elec.node"], transform: "identity" },
      { id: "elec.load", label: "Net electrical load", domain: "electrical", quantityKind: "power", boundaryRole: "internal", timeSemantics: "dispatch", signConvention: "negative-into-bus", couplesWith: ["elec.node"], transform: "sign-flip" },
      { id: "elec.storage", label: "Storage power", domain: "electrical", quantityKind: "power", boundaryRole: "internal", timeSemantics: "dispatch", signConvention: "bidirectional", couplesWith: ["elec.node"], transform: "identity" },
      { id: "elec.line", label: "Line flow", domain: "electrical", quantityKind: "power", boundaryRole: "internal", timeSemantics: "dispatch", signConvention: "lossless-two-port", couplesWith: ["elec.node"], transform: "identity" },
      { id: "elec.import", label: "Exogenous import", domain: "electrical", quantityKind: "power", boundaryRole: "exogenous", timeSemantics: "dispatch", signConvention: "positive-into-bus", couplesWith: ["elec.node"], transform: "identity" },
      { id: "heat.node", label: "Heat bus node", domain: "heat", quantityKind: "potential", boundaryRole: "interface", timeSemantics: "instantaneous", signConvention: "into-node", couplesWith: ["heat.gen", "heat.load"], transform: "identity" },
      { id: "heat.gen", label: "Heat injection", domain: "heat", quantityKind: "power", boundaryRole: "internal", timeSemantics: "dispatch", signConvention: "positive-into-bus", couplesWith: ["heat.node"], transform: "identity" },
      { id: "heat.load", label: "Heat withdrawal", domain: "heat", quantityKind: "power", boundaryRole: "internal", timeSemantics: "dispatch", signConvention: "negative-into-bus", couplesWith: ["heat.node"], transform: "sign-flip" },
      { id: "fuel.node", label: "Fuel bus node", domain: "fuel", quantityKind: "potential", boundaryRole: "interface", timeSemantics: "instantaneous", signConvention: "into-node", couplesWith: ["fuel.gen", "fuel.draw"], transform: "identity" },
      { id: "fuel.gen", label: "Fuel supply", domain: "fuel", quantityKind: "power", boundaryRole: "internal", timeSemantics: "dispatch", signConvention: "positive-into-bus", couplesWith: ["fuel.node"], transform: "identity" },
      { id: "fuel.draw", label: "Fuel consumption", domain: "fuel", quantityKind: "power", boundaryRole: "internal", timeSemantics: "dispatch", signConvention: "negative-into-bus", couplesWith: ["fuel.node"], transform: "sign-flip" }
    ],
    portMap: {
      "Bus.bus": "elec.node",
      "HeatBus.bus": "heat.node",
      "FuelBus.bus": "fuel.node",
      "Wind.p": "elec.gen",
      "Solar.p": "elec.gen",
      "Gas.p": "elec.gen",
      "Gas.f": "fuel.draw",
      "Load.p": "elec.load",
      "Battery.p": "elec.storage",
      "Line.a": "elec.line",
      "Line.b": "elec.line",
      "Interconnector.p": "elec.import",
      "HeatPump.p": "elec.load",
      "HeatPump.q": "heat.gen",
      "HeatLoad.q": "heat.load",
      "GasSource.f": "fuel.gen"
    }
  };
})(typeof window !== "undefined" ? window : globalThis);

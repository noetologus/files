/* U3VE Nexus energy ontology.
   Typed components with ports, parameters, states and default equations.
   The ontology is deliberately small and explicit: electrical buses, heat
   buses, fuel buses, generators, loads, storage, lines and converters.
   It is a library of model fragments, not a hidden physics engine. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var DOMAINS = {
    electrical: { id: "electrical", label: "Electrical", color: "#5ef2ff", unit: "MW", potential: "rad", flow: "MW" },
    heat: { id: "heat", label: "Heat", color: "#ffb15c", unit: "MW", potential: "K", flow: "MW" },
    fuel: { id: "fuel", label: "Fuel", color: "#3ddc97", unit: "MW", potential: "EUR/MWh", flow: "MW" },
    signal: { id: "signal", label: "Signal", color: "#c7a7ff", unit: "p.u.", potential: "", flow: "p.u." }
  };

  function p(label, unit, value, min, max, description) {
    return { label: label, unit: unit, value: value, min: min, max: max, step: (max - min) / 100, description: description || "" };
  }
  function port(id, domain, kind, opts) {
    opts = opts || {};
    return {
      id: id, domain: domain, kind: kind || "flow", label: opts.label || id,
      flow: opts.flow || "", potential: opts.potential || "", sign: opts.sign == null ? 1 : opts.sign,
      capacity: opts.capacity || null
    };
  }

  var TYPES = {
    Bus: {
      label: "Electrical bus", group: "network", color: DOMAINS.electrical.color,
      description: "A node of the AC/DC network. The potential is a voltage angle; the balance is Kirchhoff's current law.",
      ports: [port("bus", "electrical", "bus", { label: "AC bus", potential: "theta" })],
      params: {
        v_nom: p("Nominal voltage", "kV", 380, 110, 400, "Nominal voltage, metadata for now"),
        slack: p("Slack bus", "p.u.", 0, 0, 1, "1 = reference angle (theta = 0)")
      },
      symbols: [{ id: "theta", role: "algebraic", unit: "rad", quantity: "voltageAngle", label: "θ" }],
      outputs: ["theta"]
    },
    HeatBus: {
      label: "Heat bus", group: "network", color: DOMAINS.heat.color,
      description: "A heat balance node. Flow-only in v13; temperature potential is reserved.",
      ports: [port("bus", "heat", "bus", { label: "Heat bus" })],
      params: { t_supply: p("Supply temperature", "degC", 70, 40, 120) },
      symbols: [], outputs: []
    },
    FuelBus: {
      label: "Fuel bus", group: "network", color: DOMAINS.fuel.color,
      description: "A fuel energy balance node. Flow is thermal energy, not mass.",
      ports: [port("bus", "fuel", "bus", { label: "Fuel bus" })],
      params: { price: p("Fuel price", "EUR/MWh", 32, 5, 150) },
      symbols: [], outputs: []
    },
    Wind: {
      label: "Wind farm", group: "generation", color: DOMAINS.electrical.color,
      description: "Wind generation with a capacity-factor profile from a dataset.",
      ports: [port("p", "electrical", "flow", { label: "P", flow: "p", sign: 1 })],
      params: {
        p_max: p("Installed capacity", "MW", 6000, 0, 20000),
        cf: p("Capacity factor", "p.u.", 0.45, 0, 1, "Fallback when no dataset is bound"),
        dataset: p("Capacity-factor dataset", "text", 0, 0, 0, "Dataset id, e.g. nl_wind_cf")
      },
      symbols: [{ id: "p", role: "algebraic", unit: "MW", quantity: "activePower", label: "P" }],
      outputs: ["p"]
    },
    Solar: {
      label: "Solar PV", group: "generation", color: "#ffd166",
      description: "Solar PV with a capacity-factor profile from a dataset.",
      ports: [port("p", "electrical", "flow", { label: "P", flow: "p", sign: 1 })],
      params: {
        p_max: p("Installed capacity", "MW", 8000, 0, 30000),
        cf: p("Capacity factor", "p.u.", 0.18, 0, 1, "Fallback when no dataset is bound"),
        dataset: p("Capacity-factor dataset", "text", 0, 0, 0, "Dataset id, e.g. nl_solar_cf")
      },
      symbols: [{ id: "p", role: "algebraic", unit: "MW", quantity: "activePower", label: "P" }],
      outputs: ["p"]
    },
    Gas: {
      label: "Gas turbine", group: "generation", color: "#ff9f6b",
      description: "Dispatchable gas generation with electrical efficiency, fuel consumption and CO₂.",
      ports: [
        port("p", "electrical", "flow", { label: "P", flow: "p", sign: 1 }),
        port("f", "fuel", "flow", { label: "Fuel", flow: "f", sign: -1 })
      ],
      params: {
        p_max: p("Electrical capacity", "MW", 7000, 0, 20000),
        eta: p("Electrical efficiency", "p.u.", 0.55, 0.2, 0.65),
        cost: p("Marginal cost", "EUR/MWh", 58, 0, 300),
        co2_intensity: p("CO₂ intensity", "tCO2/MWh", 0.20, 0, 1)
      },
      symbols: [
        { id: "p", role: "algebraic", unit: "MW", quantity: "activePower", label: "P" },
        { id: "f", role: "algebraic", unit: "MW", quantity: "fuelPower", label: "Fuel" },
        { id: "co2", role: "output", unit: "tCO2/h", quantity: "co2Rate", label: "CO₂" }
      ],
      outputs: ["p", "f", "co2"]
    },
    Load: {
      label: "Electrical load", group: "demand", color: "#c7a7ff",
      description: "Demand with a time series or a fixed value. Positive demand is withdrawn from the bus.",
      ports: [port("p", "electrical", "flow", { label: "P", flow: "p", sign: -1 })],
      params: {
        share: p("Demand share", "p.u.", 0.6, 0, 1, "Share of the system demand dataset"),
        fixed: p("Fixed demand", "MW", 0, 0, 30000),
        dataset: p("Demand dataset", "text", 0, 0, 0, "Dataset id, e.g. nl_demand")
      },
      symbols: [{ id: "p", role: "algebraic", unit: "MW", quantity: "activePower", label: "P" }],
      outputs: ["p"]
    },
    Battery: {
      label: "Battery storage", group: "storage", color: "#3ddc97",
      description: "Energy storage with a state of charge ODE, charge/discharge efficiencies and a simple dispatch policy.",
      ports: [port("p", "electrical", "flow", { label: "P", flow: "p", sign: 1 })],
      params: {
        capacity: p("Energy capacity", "MWh", 4000, 0, 50000),
        p_max: p("Power capacity", "MW", 1500, 0, 10000),
        eta_c: p("Charge efficiency", "p.u.", 0.95, 0.5, 1),
        eta_d: p("Discharge efficiency", "p.u.", 0.95, 0.5, 1),
        soc0: p("Initial SOC", "p.u.", 0.55, 0, 1),
        policy: p("Dispatch share", "p.u.", 0.35, 0, 1, "Share of net load covered by the battery policy")
      },
      symbols: [
        { id: "p", role: "algebraic", unit: "MW", quantity: "activePower", label: "P" },
        { id: "soc", role: "state", unit: "p.u.", quantity: "stateOfCharge", label: "SOC", initial: "soc0", min: 0, max: 1 },
        { id: "d_soc", role: "derivative", unit: "1/h", quantity: "stateOfChargeRate", label: "dSOC/dt", of: "soc" }
      ],
      outputs: ["p", "soc"]
    },
    Line: {
      label: "Transmission line", group: "network", color: "#8bd8ff",
      description: "Linear DC-like power flow: p = b·(θa − θb). The line has two electrical ports.",
      ports: [
        port("a", "electrical", "line", { label: "A", flow: "p_a", potential: "theta_a", sign: -1 }),
        port("b", "electrical", "line", { label: "B", flow: "p_b", potential: "theta_b", sign: -1 })
      ],
      params: {
        b: p("Susceptance", "MW/rad", 50000, 1, 1e7, "Linear transfer sensitivity"),
        capacity: p("Capacity", "MW", 2200, 0, 20000)
      },
      symbols: [
        { id: "p_a", role: "algebraic", unit: "MW", quantity: "activePower", label: "P A→B" },
        { id: "p_b", role: "algebraic", unit: "MW", quantity: "activePower", label: "P B→A" },
        { id: "theta_a", role: "algebraic", unit: "rad", quantity: "voltageAngle", label: "θ A" },
        { id: "theta_b", role: "algebraic", unit: "rad", quantity: "voltageAngle", label: "θ B" }
      ],
      outputs: ["p_a", "p_b"]
    },
    Interconnector: {
      label: "Interconnector", group: "network", color: "#ff7aa2",
      description: "Import/export link. The flow is the slack variable that closes the system balance.",
      ports: [port("p", "electrical", "flow", { label: "P", flow: "p", sign: 1 })],
      params: {
        capacity: p("Import capacity", "MW", 4000, 0, 20000),
        price: p("Import price", "EUR/MWh", 72, 0, 400),
        co2: p("Import CO₂", "tCO2/MWh", 0.12, 0, 1)
      },
      symbols: [{ id: "p", role: "algebraic", unit: "MW", quantity: "activePower", label: "P" }],
      outputs: ["p"]
    },
    HeatPump: {
      label: "Heat pump", group: "conversion", color: "#ffb15c",
      description: "Electrical-to-heat conversion with a coefficient of performance.",
      ports: [
        port("p", "electrical", "flow", { label: "P", flow: "p", sign: -1 }),
        port("q", "heat", "flow", { label: "Q", flow: "q", sign: 1 })
      ],
      params: { cop: p("COP", "p.u.", 3.5, 1, 8) },
      symbols: [
        { id: "p", role: "algebraic", unit: "MW", quantity: "activePower", label: "P" },
        { id: "q", role: "algebraic", unit: "MW", quantity: "heatPower", label: "Q" }
      ],
      outputs: ["p", "q"]
    },
    HeatLoad: {
      label: "Heat load", group: "demand", color: "#e0b1ff",
      description: "Heat demand with a time series or a fixed value.",
      ports: [port("q", "heat", "flow", { label: "Q", flow: "q", sign: -1 })],
      params: {
        fixed: p("Fixed heat demand", "MW", 0, 0, 20000),
        dataset: p("Heat demand dataset", "text", 0, 0, 0, "Dataset id, e.g. nl_heat")
      },
      symbols: [{ id: "q", role: "algebraic", unit: "MW", quantity: "heatPower", label: "Q" }],
      outputs: ["q"]
    },
    GasSource: {
      label: "Gas source", group: "supply", color: "#3ddc97",
      description: "Fuel supply. The fuel balance determines the source flow.",
      ports: [port("f", "fuel", "flow", { label: "F", flow: "f", sign: 1 })],
      params: { price: p("Gas price", "EUR/MWh", 32, 0, 200), co2: p("Fuel CO₂", "tCO2/MWh", 0.20, 0, 1) },
      symbols: [{ id: "f", role: "algebraic", unit: "MW", quantity: "fuelPower", label: "F" }],
      outputs: ["f"]
    }
  };

  function defaults(type) {
    var t = TYPES[type];
    if (!t) return {};
    var out = {};
    Object.keys(t.params || {}).forEach(function (k) { out[k] = t.params[k].value; });
    return out;
  }
  function component(type, id, x, y, overrides) {
    var t = TYPES[type];
    if (!t) throw new Error("Unknown component type: " + type);
    return {
      id: id, type: type, label: (overrides && overrides.label) || t.label,
      x: x == null ? 120 : x, y: y == null ? 120 : y,
      params: Object.assign(defaults(type), overrides && overrides.params || {}),
      provenance: (overrides && overrides.provenance) || { source: "ontology", kind: "component", ref: type, confidence: 1 }
    };
  }
  function portsOf(component) {
    var t = TYPES[component.type];
    return t ? t.ports : [];
  }
  function portOf(component, portId) {
    return portsOf(component).filter(function (p) { return p.id === portId; })[0] || null;
  }
  function palette() {
    return Object.keys(TYPES).map(function (id) {
      return { id: id, label: TYPES[id].label, group: TYPES[id].group, color: TYPES[id].color, description: TYPES[id].description };
    });
  }
  function groups() {
    var out = {};
    palette().forEach(function (t) { (out[t.group] = out[t.group] || []).push(t); });
    return out;
  }

  U.NexusOntology = {
    schema: "u3ve.nexus.ontology/1.0",
    domains: DOMAINS, types: TYPES, defaults: defaults, component: component,
    portsOf: portsOf, portOf: portOf, palette: palette, groups: groups
  };
})(window);

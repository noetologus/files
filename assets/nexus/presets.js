/* U3VE Nexus scenarios.
   The Dutch 2030 scenario is a synthetic 24-hour energy-node model: three
   electrical buses, wind/solar/gas/battery/interconnector, a heat pump and a
   fuel bus. Numbers are demonstrative, not a calibrated forecast. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function series(name, unit, data) { return { name: name, unit: unit, data: data }; }
  function data(id, title, unit, x, data, source) {
    return { id: id, title: title, unit: unit, x: x, series: [series(title, unit, data)], source: source || "synthetic scenario" };
  }
  function hours() { var a = []; for (var i = 0; i <= 24; i++) a.push(i); return a; }

  var NL_DEMAND = [9800,9400,9200,9100,9200,9600,10500,11800,12800,13400,13700,13800,13600,13400,13500,14000,14800,15500,15300,14700,13800,12600,11400,10400,9800];
  var NL_WIND = [0.62,0.60,0.58,0.56,0.55,0.54,0.52,0.50,0.48,0.46,0.45,0.46,0.48,0.50,0.52,0.54,0.56,0.58,0.60,0.62,0.63,0.64,0.64,0.63,0.62];
  var NL_SOLAR = [0,0,0,0,0,0,0.02,0.10,0.22,0.35,0.48,0.58,0.64,0.62,0.54,0.42,0.28,0.14,0.04,0,0,0,0,0,0];
  var NL_HEAT = [900,880,860,850,850,870,920,980,1020,1040,1030,1010,990,980,990,1020,1080,1140,1160,1120,1060,1000,960,930,900];

  function nl2030() {
    var m = U.NexusIR.empty({
      id: "nl-2030", title: "NL 2030 energy node",
      description: "Synthetic Dutch 2030 dispatch: offshore wind, solar, gas, battery, interconnector, heat pump and demand.",
      options: { t0: 0, t1: 24, dt: 1, maxIterations: 50, tolerance: 1e-7 }
    });
    var add = function (type, id, x, y, params) { return U.NexusIR.addComponent(m, type, { id: id, x: x, y: y, params: params || {} }); };
    add("Bus", "bus_n", 170, 60, { slack: 1, v_nom: 380 });
    add("Bus", "bus_c", 390, 210, { slack: 0, v_nom: 380 });
    add("Bus", "bus_s", 610, 60, { slack: 0, v_nom: 380 });
    add("Wind", "wind_n", 20, 230, { p_max: 6000, dataset: "nl_wind_cf" });
    add("Battery", "batt_n", 20, 390, { capacity: 4000, p_max: 1500, policy: 0.35, soc0: 0.55 });
    add("Interconnector", "ic_n", 20, 550, { capacity: 4000, price: 72, co2: 0.12 });
    add("Gas", "gas_c", 220, 390, { p_max: 9000, eta: 0.55, cost: 58, co2_intensity: 0.20 });
    add("Load", "load_c", 390, 350, { share: 0.60, dataset: "nl_demand" });
    add("HeatPump", "hp_c", 390, 490, { cop: 3.5 });
    add("HeatLoad", "heat_c", 560, 680, { dataset: "nl_heat" });
    add("Solar", "solar_s", 680, 230, { p_max: 8000, dataset: "nl_solar_cf" });
    add("Load", "load_s", 680, 350, { share: 0.40, dataset: "nl_demand" });
    add("Line", "line_nc", 270, 120, { b: 45000, capacity: 7000 });
    add("Line", "line_cs", 500, 120, { b: 45000, capacity: 7000 });
    add("FuelBus", "fuel_c", 180, 530, { price: 32 });
    add("GasSource", "gs_c", 180, 650, { price: 32, co2: 0.20 });
    add("HeatBus", "heat_bus_c", 560, 560, { t_supply: 70 });
    var C = function (a, ap, b, bp) { U.NexusIR.connect(m, a, ap, b, bp); };
    C("wind_n", "p", "bus_n", "bus");
    C("batt_n", "p", "bus_n", "bus");
    C("ic_n", "p", "bus_n", "bus");
    C("gas_c", "p", "bus_c", "bus");
    C("load_c", "p", "bus_c", "bus");
    C("hp_c", "p", "bus_c", "bus");
    C("solar_s", "p", "bus_s", "bus");
    C("load_s", "p", "bus_s", "bus");
    C("line_nc", "a", "bus_n", "bus");
    C("line_nc", "b", "bus_c", "bus");
    C("line_cs", "a", "bus_c", "bus");
    C("line_cs", "b", "bus_s", "bus");
    C("hp_c", "q", "heat_bus_c", "bus");
    C("heat_c", "q", "heat_bus_c", "bus");
    C("gas_c", "f", "fuel_c", "bus");
    C("gs_c", "f", "fuel_c", "bus");
    m.datasets = [
      data("nl_demand", "NL electricity demand", "MW", hours(), NL_DEMAND),
      data("nl_wind_cf", "Offshore wind capacity factor", "p.u.", hours(), NL_WIND),
      data("nl_solar_cf", "Solar capacity factor", "p.u.", hours(), NL_SOLAR),
      data("nl_heat", "Heat demand", "MW", hours(), NL_HEAT)
    ];
    return U.NexusIR.normalize(m);
  }

  function microgrid() {
    var m = U.NexusIR.empty({ id: "microgrid", title: "Microgrid island", description: "One bus, wind, solar, battery, gas and a fixed load.", options: { t0: 0, t1: 12, dt: 1 } });
    var add = function (type, id, x, y, params) { return U.NexusIR.addComponent(m, type, { id: id, x: x, y: y, params: params || {} }); };
    add("Bus", "bus", 480, 220, { slack: 1 });
    add("Wind", "wind", 120, 120, { p_max: 800, dataset: "mg_wind" });
    add("Solar", "solar", 120, 330, { p_max: 600, dataset: "mg_solar" });
    add("Load", "load", 820, 120, { fixed: 500 });
    add("Battery", "batt", 820, 330, { capacity: 800, p_max: 200, policy: 0.4, soc0: 0.5 });
    add("Gas", "gas", 480, 470, { p_max: 500, eta: 0.5, cost: 70, co2_intensity: 0.25 });
    add("Interconnector", "ic", 480, 620, { capacity: 300, price: 90 });
    add("FuelBus", "fuel", 300, 560, {});
    add("GasSource", "gs", 300, 680, {});
    ["wind:p:bus:bus", "solar:p:bus:bus", "load:p:bus:bus", "batt:p:bus:bus", "gas:p:bus:bus", "ic:p:bus:bus", "gas:f:fuel:bus", "gs:f:fuel:bus"].forEach(function (s) { var p = s.split(":"); U.NexusIR.connect(m, p[0], p[1], p[2], p[3]); });
    m.datasets = [
      data("mg_wind", "Microgrid wind CF", "p.u.", [0,1,2,3,4,5,6,7,8,9,10,11,12], [0.5,0.55,0.6,0.62,0.6,0.55,0.5,0.45,0.4,0.35,0.3,0.28,0.3]),
      data("mg_solar", "Microgrid solar CF", "p.u.", [0,1,2,3,4,5,6,7,8,9,10,11,12], [0,0,0,0.05,0.2,0.45,0.65,0.7,0.6,0.4,0.2,0.05,0])
    ];
    return U.NexusIR.normalize(m);
  }

  function heat() {
    var m = U.NexusIR.empty({ id: "heat-node", title: "Heat pump node", description: "Electricity to heat conversion with a heat balance and an interconnector backup.", options: { t0: 0, t1: 12, dt: 1 } });
    var add = function (type, id, x, y, params) { return U.NexusIR.addComponent(m, type, { id: id, x: x, y: y, params: params || {} }); };
    add("Bus", "bus", 420, 160, { slack: 1 });
    add("Wind", "wind", 120, 120, { p_max: 300, cf: 0.4 });
    add("HeatPump", "hp", 420, 340, { cop: 4 });
    add("HeatLoad", "heat", 720, 340, { fixed: 600 });
    add("HeatBus", "heat_bus", 570, 470, {});
    add("Interconnector", "ic", 420, 540, { capacity: 400, price: 80 });
    ["wind:p:bus:bus", "hp:p:bus:bus", "ic:p:bus:bus", "hp:q:heat_bus:bus", "heat:q:heat_bus:bus"].forEach(function (s) { var p = s.split(":"); U.NexusIR.connect(m, p[0], p[1], p[2], p[3]); });
    return U.NexusIR.normalize(m);
  }

  function blank() {
    var m = U.NexusIR.empty({ id: "blank", title: "Blank energy node", description: "A single bus with a load and a slack interconnector.", options: { t0: 0, t1: 12, dt: 1 } });
    var add = function (type, id, x, y, params) { return U.NexusIR.addComponent(m, type, { id: id, x: x, y: y, params: params || {} }); };
    add("Bus", "bus", 420, 220, { slack: 1 });
    add("Load", "load", 720, 220, { fixed: 100 });
    add("Interconnector", "ic", 420, 420, { capacity: 500 });
    ["load:p:bus:bus", "ic:p:bus:bus"].forEach(function (s) { var p = s.split(":"); U.NexusIR.connect(m, p[0], p[1], p[2], p[3]); });
    return U.NexusIR.normalize(m);
  }

  var PRESETS = [
    { id: "nl-2030", label: "NL 2030 energy node", description: "3 buses · wind · solar · gas · battery · heat pump · interconnector", build: nl2030 },
    { id: "microgrid", label: "Microgrid island", description: "1 bus · wind · solar · battery · gas · fixed load", build: microgrid },
    { id: "heat-node", label: "Heat pump node", description: "electricity → heat · COP · heat balance", build: heat },
    { id: "blank", label: "Blank energy node", description: "start from one bus and a load", build: blank }
  ];
  function get(id) {
    var p = PRESETS.filter(function (x) { return x.id === id; })[0] || PRESETS[0];
    return p.build();
  }
  U.NexusPresets = { presets: PRESETS, get: get, list: function () { return PRESETS.map(function (p) { return { id: p.id, label: p.label, description: p.description }; }); } };
})(window);

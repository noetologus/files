/* Domain models for Energy Holland nodes. These are scenario models: every
   output is a named expression over the time cursor t. They are synthetic
   demonstrations of the node ontology, not calibrated site data. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var C = U.Catalog;
  function P(label, min, max, step, value, unit, group, priority) {
    return { label: label, min: min, max: max, step: step, value: value, unit: unit || "", group: group || "Scenario", priority: priority };
  }
  function add(model) {
    model.custom = false;
    model.version = model.version || "1.0";
    C.models.push(model);
    C.byId[model.id] = model;
  }

  var DAY = {
    demand: "0.62 + 0.26*sin((t-8)/24*2*pi) + 0.22*exp(-((t-19)^2)/7)",
    solar: "solarCap*max(0, sin(pi*(t-6)/12))*(1-cloud)",
    wind: "windCap*(0.55+0.45*sin(t/3.2+windPhase))"
  };
  var DAY_SERIES = [
    { id: "demand", label: "Спрос", unit: "GW", color: "#ffb15c" },
    { id: "solar", label: "Солнце", unit: "GW", color: "#3ddc97" },
    { id: "wind", label: "Ветер", unit: "GW", color: "#5ef2ff" },
    { id: "gas", label: "Газ", unit: "GW", color: "#ff6b9d" },
    { id: "price", label: "Цена", unit: "€/MWh", color: "#a78bfa" }
  ];

  add({
    id: "sim-energy-day", nodes: ["energy"], family: "sim",
    title: "Суточный энергобаланс",
    description: "Спрос, солнце, ветер, газ, цена и CO₂ в течение суток. Сценарий для проверки режима узла.",
    formulaText: "outputs(t) · demand, solar, wind, gas, price, co2",
    exprs: {
      demand: DAY.demand, solar: DAY.solar, wind: DAY.wind,
      gas: "max(0, demand - solar - wind)",
      price: "basePrice + 28*max(0, demand-solar-wind) + 6*sin(t/2.1)",
      co2: "gas*0.42"
    },
    domain: { t: [0, 24] },
    params: {
      solarCap: P("Солнечная мощность", 0, 1.2, 0.01, 0.55, "p.u.", "Генерация", 0.9),
      windCap: P("Ветровая мощность", 0, 1.2, 0.01, 0.4, "p.u.", "Генерация", 0.85),
      cloud: P("Облачность", 0, 1, 0.01, 0.25, "p.u.", "Погода", 0.8),
      windPhase: P("Фаза ветра", 0, 6.28, 0.01, 1.2, "rad", "Погода", 0.5),
      basePrice: P("Базовая цена", 20, 100, 1, 55, "€/MWh", "Рынок", 0.75)
    },
    sim: {
      duration: 24, steps: 121, cursor: 12, series: DAY_SERIES,
      holo: { param: "cloud", motion: ["solarCap"], output: "gas" },
      stacked: ["solar", "wind", "gas"],
      radar: ["demand", "solar", "wind", "gas", "price", "co2"]
    },
    fixtures: [
      { label: "gas ≥ 0", expr: "gas", vars: { t: 12 }, mode: "min", expected: 0, tolerance: 1e-9 },
      { label: "solar ≥ 0", expr: "solar", vars: { t: 12 }, mode: "min", expected: 0, tolerance: 1e-9 },
      { label: "price > 0", expr: "price", vars: { t: 12 }, mode: "min", expected: 1, tolerance: 1e-9 }
    ],
    sources: ["Energy Holland 3 node model (synthetic demo)"],
    limits: ["Synthetic daily profile; not calibrated to the live site."]
  });

  add({
    id: "sim-energy-storage", nodes: ["energy"], family: "sim",
    title: "Накопитель и арбитраж",
    description: "Заряд/разряд накопителя, SOC и стоимость арбитража на суточном профиле.",
    formulaText: "outputs(t) · soc, charge, discharge, price, value",
    exprs: {
      demand: DAY.demand, solar: DAY.solar, wind: DAY.wind,
      surplus: "max(0, solar+wind-demand)",
      deficit: "max(0, demand-solar-wind)",
      charge: "min(chargePower, surplus)*eff",
      discharge: "min(dischargePower, deficit)/eff",
      soc: "clamp(soc0 + 0.28*sin((t-8)/24*2*pi), 0, 1)",
      price: "basePrice + 28*deficit + 6*sin(t/2.1)",
      value: "price*(discharge-charge)"
    },
    domain: { t: [0, 24] },
    params: {
      solarCap: P("Солнечная мощность", 0, 1.2, 0.01, 0.55, "p.u.", "Генерация", 0.8),
      windCap: P("Ветровая мощность", 0, 1.2, 0.01, 0.4, "p.u.", "Генерация", 0.7),
      cloud: P("Облачность", 0, 1, 0.01, 0.25, "p.u.", "Погода", 0.6),
      windPhase: P("Фаза ветра", 0, 6.28, 0.01, 1.2, "rad", "Погода", 0.4),
      chargePower: P("Мощность заряда", 0.05, 1, 0.01, 0.35, "GW", "Накопитель", 0.9),
      dischargePower: P("Мощность разряда", 0.05, 1, 0.01, 0.35, "GW", "Накопитель", 0.9),
      eff: P("КПД цикла", 0.5, 1, 0.01, 0.9, "p.u.", "Накопитель", 0.8),
      soc0: P("Начальный SOC", 0, 1, 0.01, 0.5, "p.u.", "Накопитель", 0.75),
      basePrice: P("Базовая цена", 20, 100, 1, 55, "€/MWh", "Рынок", 0.6)
    },
    sim: {
      duration: 24, steps: 121, cursor: 12,
      series: [
        { id: "soc", label: "SOC", unit: "p.u.", color: "#5ef2ff" },
        { id: "charge", label: "Заряд", unit: "GW", color: "#3ddc97" },
        { id: "discharge", label: "Разряд", unit: "GW", color: "#ffb15c" },
        { id: "price", label: "Цена", unit: "€/MWh", color: "#a78bfa" },
        { id: "value", label: "Арбитраж", unit: "€", color: "#ff6b9d" }
      ],
      stacked: ["charge", "discharge"],
      radar: ["soc", "charge", "discharge", "price", "value"],
      holo: { param: "dischargePower", motion: ["eff"], output: "value" }
    },
    fixtures: [
      { label: "SOC in [0,1]", expr: "soc", vars: { t: 12 }, mode: "max", expected: 1, tolerance: 1e-9 },
      { label: "charge ≥ 0", expr: "charge", vars: { t: 12 }, mode: "min", expected: 0, tolerance: 1e-9 }
    ],
    sources: ["Energy Holland 3 node model (synthetic demo)"],
    limits: ["SOC is a synthetic profile, not an integrated state equation."]
  });

  add({
    id: "sim-energy-mix", nodes: ["energy"], family: "sim",
    title: "Структура генерации",
    description: "Доли солнца, ветра и газа в покрытии спроса; цена и CO₂ как следствие структуры.",
    formulaText: "outputs(t) · solar, wind, gas, renewableShare, fossilShare, co2",
    exprs: {
      demand: DAY.demand, solar: DAY.solar, wind: DAY.wind,
      gas: "max(0, demand-solar-wind)",
      renewableShare: "(solar+wind)/max(demand,1e-6)*100",
      fossilShare: "gas/max(demand,1e-6)*100",
      price: "basePrice + 28*max(0, demand-solar-wind)",
      co2: "gas*0.42"
    },
    domain: { t: [0, 24] },
    params: {
      solarCap: P("Солнечная мощность", 0, 1.2, 0.01, 0.55, "p.u.", "Генерация", 0.9),
      windCap: P("Ветровая мощность", 0, 1.2, 0.01, 0.4, "p.u.", "Генерация", 0.85),
      cloud: P("Облачность", 0, 1, 0.01, 0.25, "p.u.", "Погода", 0.8),
      windPhase: P("Фаза ветра", 0, 6.28, 0.01, 1.2, "rad", "Погода", 0.5),
      basePrice: P("Базовая цена", 20, 100, 1, 55, "€/MWh", "Рынок", 0.7)
    },
    sim: {
      duration: 24, steps: 121, cursor: 12,
      series: [
        { id: "solar", label: "Солнце", unit: "GW", color: "#3ddc97" },
        { id: "wind", label: "Ветер", unit: "GW", color: "#5ef2ff" },
        { id: "gas", label: "Газ", unit: "GW", color: "#ff6b9d" },
        { id: "renewableShare", label: "ВИЭ", unit: "%", color: "#3ddc97" },
        { id: "fossilShare", label: "Ископаемое", unit: "%", color: "#ffb15c" },
        { id: "price", label: "Цена", unit: "€/MWh", color: "#a78bfa" }
      ],
      stacked: ["solar", "wind", "gas"],
      radar: ["renewableShare", "fossilShare", "price", "co2"],
      holo: { param: "cloud", motion: ["solarCap"], output: "renewableShare" }
    },
    fixtures: [
      { label: "renewableShare ≥ 0", expr: "renewableShare", vars: { t: 12 }, mode: "min", expected: 0, tolerance: 1e-9 },
      { label: "fossilShare ≥ 0", expr: "fossilShare", vars: { t: 12 }, mode: "min", expected: 0, tolerance: 1e-9 }
    ],
    sources: ["Energy Holland 3 node model (synthetic demo)"],
    limits: ["Shares are model outputs, not metered shares."]
  });

  add({
    id: "sim-mobility-day", nodes: ["mobility"], family: "sim",
    title: "Суточная мобильность",
    description: "Поездки, общественный транспорт, EV, автомобиль, загрузка и выбросы в течение суток.",
    formulaText: "outputs(t) · trips, transit, ev, car, congestion, emissions",
    exprs: {
      trips: "baseTrips*(0.25 + 0.9*exp(-((t-8)^2)/5) + 0.7*exp(-((t-18)^2)/6))",
      transit: "trips*transitShare",
      ev: "trips*evShare",
      car: "max(0, trips-transit-ev)",
      congestion: "clamp(car/max(capacity,1e-6), 0, 1.5)",
      emissions: "car*0.18 + transit*0.04",
      price: "basePrice + 12*congestion"
    },
    domain: { t: [0, 24] },
    params: {
      baseTrips: P("Базовый поток", 1, 10, 0.1, 4, "k trips/h", "Спрос", 0.9),
      transitShare: P("Доля транспорта", 0, 0.8, 0.01, 0.35, "p.u.", "Структура", 0.85),
      evShare: P("Доля EV", 0, 0.8, 0.01, 0.2, "p.u.", "Структура", 0.85),
      capacity: P("Пропускная способность", 1, 10, 0.1, 4, "k trips/h", "Сеть", 0.8),
      basePrice: P("Базовая цена", 0, 20, 0.5, 5, "€", "Рынок", 0.6)
    },
    sim: {
      duration: 24, steps: 121, cursor: 8,
      series: [
        { id: "trips", label: "Поездки", unit: "k trips/h", color: "#ffb15c" },
        { id: "transit", label: "Транспорт", unit: "k trips/h", color: "#5ef2ff" },
        { id: "ev", label: "EV", unit: "k trips/h", color: "#3ddc97" },
        { id: "car", label: "Авто", unit: "k trips/h", color: "#ff6b9d" },
        { id: "congestion", label: "Загрузка", unit: "p.u.", color: "#a78bfa" },
        { id: "emissions", label: "Выбросы", unit: "t/h", color: "#ffb15c" }
      ],
      stacked: ["transit", "ev", "car"],
      radar: ["trips", "transit", "ev", "car", "congestion", "emissions"],
      holo: { param: "evShare", motion: ["baseTrips"], output: "congestion" }
    },
    fixtures: [
      { label: "car ≥ 0", expr: "car", vars: { t: 8 }, mode: "min", expected: 0, tolerance: 1e-9 },
      { label: "emissions ≥ 0", expr: "emissions", vars: { t: 8 }, mode: "min", expected: 0, tolerance: 1e-9 }
    ],
    sources: ["Mobility node model (synthetic demo)"],
    limits: ["Synthetic profiles; no live traffic data."]
  });

  add({
    id: "sim-mobility-ev", nodes: ["mobility"], family: "sim",
    title: "Загрузка сети от EV",
    description: "Базовая нагрузка, заряд EV, суммарная нагрузка и цена в зависимости от числа EV и мощности зарядки.",
    formulaText: "outputs(t) · baseLoad, evLoad, totalLoad, price",
    exprs: {
      baseLoad: "0.4 + 0.2*sin((t-8)/24*2*pi)",
      evLoad: "evCount*chargePower*max(0, sin(pi*(t-17)/10))",
      totalLoad: "baseLoad + evLoad",
      price: "basePrice + 20*max(0, totalLoad-gridCap)",
      peak: "max(totalLoad, 0)"
    },
    domain: { t: [0, 24] },
    params: {
      evCount: P("Число EV", 0, 100, 1, 35, "k", "EV", 0.9),
      chargePower: P("Мощность зарядки", 0.01, 0.2, 0.001, 0.05, "GW/k", "EV", 0.85),
      gridCap: P("Пропускная способность", 0.5, 2, 0.01, 1, "GW", "Сеть", 0.8),
      basePrice: P("Базовая цена", 20, 100, 1, 55, "€/MWh", "Рынок", 0.6)
    },
    sim: {
      duration: 24, steps: 121, cursor: 17,
      series: [
        { id: "baseLoad", label: "Базовая", unit: "GW", color: "#5ef2ff" },
        { id: "evLoad", label: "EV", unit: "GW", color: "#3ddc97" },
        { id: "totalLoad", label: "Итого", unit: "GW", color: "#ffb15c" },
        { id: "price", label: "Цена", unit: "€/MWh", color: "#a78bfa" }
      ],
      stacked: ["baseLoad", "evLoad"],
      radar: ["baseLoad", "evLoad", "totalLoad", "price", "peak"],
      holo: { param: "chargePower", motion: ["evCount"], output: "totalLoad" }
    },
    fixtures: [
      { label: "evLoad ≥ 0", expr: "evLoad", vars: { t: 17 }, mode: "min", expected: 0, tolerance: 1e-9 },
      { label: "totalLoad ≥ baseLoad", expr: "totalLoad", vars: { t: 17 }, mode: "min", expected: 0.4, tolerance: 1e-9 }
    ],
    sources: ["Mobility node model (synthetic demo)"],
    limits: ["No charging schedule optimization; smart charging is a future model."]
  });

  add({
    id: "sim-heat-day", nodes: ["heat"], family: "sim",
    title: "Тепловой баланс",
    description: "Тепловой спрос, тепловой насос, газовый котёл, COP и CO₂ в течение суток.",
    formulaText: "outputs(t) · heatDemand, heatPump, boiler, cop, co2",
    exprs: {
      heatDemand: "baseDemand*(1 + 0.6*(referenceTemp-outdoorTemp)/10)*(0.75 + 0.25*sin((t-6)/24*2*pi))",
      cop: "max(1.5, 4.2 - 0.08*(referenceTemp-outdoorTemp))",
      heatPump: "min(heatDemand, hpCapacity*cop)",
      boiler: "max(0, heatDemand-heatPump)",
      gas: "boiler/0.9",
      co2: "gas*0.2",
      price: "basePrice + 15*max(0, heatDemand-hpCapacity*cop)"
    },
    domain: { t: [0, 24] },
    params: {
      baseDemand: P("Базовый спрос", 1, 20, 0.1, 8, "MW", "Спрос", 0.9),
      outdoorTemp: P("Температура улицы", -10, 20, 0.5, 4, "°C", "Погода", 0.9),
      referenceTemp: P("Расчётная температура", 10, 25, 0.5, 18, "°C", "Погода", 0.7),
      hpCapacity: P("Мощность теплового насоса", 0.5, 15, 0.1, 5, "MW", "Оборудование", 0.85),
      basePrice: P("Базовая цена", 20, 120, 1, 60, "€/MWh", "Рынок", 0.6)
    },
    sim: {
      duration: 24, steps: 121, cursor: 6,
      series: [
        { id: "heatDemand", label: "Спрос", unit: "MW", color: "#ffb15c" },
        { id: "heatPump", label: "Тепловой насос", unit: "MW", color: "#3ddc97" },
        { id: "boiler", label: "Котёл", unit: "MW", color: "#ff6b9d" },
        { id: "cop", label: "COP", unit: "p.u.", color: "#5ef2ff" },
        { id: "co2", label: "CO₂", unit: "t/h", color: "#a78bfa" }
      ],
      stacked: ["heatPump", "boiler"],
      radar: ["heatDemand", "heatPump", "boiler", "cop", "co2"],
      holo: { param: "outdoorTemp", motion: ["baseDemand"], output: "co2" }
    },
    fixtures: [
      { label: "cop ≥ 1", expr: "cop", vars: { t: 6 }, mode: "min", expected: 1, tolerance: 1e-9 },
      { label: "boiler ≥ 0", expr: "boiler", vars: { t: 6 }, mode: "min", expected: 0, tolerance: 1e-9 }
    ],
    sources: ["Heat node model (synthetic demo)"],
    limits: ["Steady-state heat balance; no building thermal inertia."]
  });
})(window);

/* A small, real-domain subset of the Atlas: Dutch energy system nodes.
   Each node carries the models that the Atlas links to it. */
(function (global) {
  "use strict";

  var NODES = [
    { id:"ATL-GEN-WIND-OFFSHORE", section:"Generation", title:"Offshore wind energy conversion",
      desc:"Offshore wind farms convert North Sea wind into electricity. Power curves, wake losses, capacity factors, annual energy production and grid connection.",
      kw:"offshore wind turbine power curve capacity factor north sea weibull annual energy production offshore wind farm", models:["wind"] },
    { id:"ATL-GEN-WIND-ONSHORE", section:"Generation", title:"Onshore wind energy conversion",
      desc:"Onshore turbines, wind resource assessment, power curves, capacity factors and spatial planning for wind energy.",
      kw:"onshore wind turbine power curve capacity factor wind resource", models:["wind"] },
    { id:"ATL-GEN-SOLAR-PV", section:"Generation", title:"Photovoltaic generation",
      desc:"Solar photovoltaic modules convert irradiance into electricity. Irradiance, cell temperature, performance ratio, specific yield and rooftop and utility-scale PV.",
      kw:"solar photovoltaic pv irradiance cell temperature performance ratio specific yield solar panel rooftop", models:["pv"] },
    { id:"ATL-GEN-CONV-GAS", section:"Generation", title:"Gas-fired generation",
      desc:"Combined cycle and open cycle gas turbines provide dispatchable electricity. Heat rate, fuel cost, CO2 intensity and marginal cost.",
      kw:"gas turbine ccgt ocgt dispatchable generation heat rate fuel cost marginal cost natural gas", models:["merit"] },
    { id:"ATL-GEN-NUCLEAR", section:"Generation", title:"Nuclear generation",
      desc:"Baseload nuclear generation, fuel cycle, availability and marginal cost in the supply stack.",
      kw:"nuclear baseload generation fuel availability marginal cost", models:["merit"] },
    { id:"ATL-GEN-COAL", section:"Generation", title:"Coal-fired generation",
      desc:"Coal plants in the generation stack, fuel and CO2 cost, phase-out policy and marginal cost.",
      kw:"coal generation phase out fuel cost co2 marginal cost", models:["merit"] },
    { id:"ATL-MKT-DAYAHEAD", section:"Markets", title:"Day-ahead electricity market clearing",
      desc:"Day-ahead spot market matches supply and demand. Merit order, marginal price, supply stack, clearing volume and inframarginal rent.",
      kw:"day ahead spot market merit order marginal price supply stack clearing volume electricity price epex", models:["merit"] },
    { id:"ATL-MKT-BALANCING", section:"Markets", title:"Balancing and ancillary services",
      desc:"Frequency containment, automatic and manual reserves, balancing capacity markets and real-time system operation.",
      kw:"balancing reserve ancillary services frequency containment real time system operation", models:["merit"] },
    { id:"ATL-MKT-IMBALANCE", section:"Markets", title:"Imbalance settlement",
      desc:"Imbalance pricing, responsible parties, settlement and incentives for balancing responsible parties.",
      kw:"imbalance settlement responsible party pricing incentive", models:["merit"] },
    { id:"ATL-MKT-CROSSBORDER", section:"Markets", title:"Cross-border capacity and flows",
      desc:"Interconnectors, cross-border capacity allocation, flow-based market coupling and import export flows.",
      kw:"interconnector cross border capacity flow based market coupling import export", models:["merit"] },
    { id:"ATL-TRANS-TSO", section:"Transmission", title:"High-voltage transmission operation",
      desc:"Transmission system operator, high-voltage grid, security of supply, system balance, offshore grid connection and interconnection.",
      kw:"transmission system operator tso high voltage grid security of supply system balance offshore grid interconnection tenneT", models:["merit"] },
    { id:"ATL-TRANS-CONGESTION", section:"Transmission", title:"Congestion management",
      desc:"Network congestion, redispatch, curtailment, congestion forecasting and grid capacity.",
      kw:"congestion redispatch curtailment grid capacity network constraint", models:["merit"] },
    { id:"ATL-TRANS-SUBSTATION", section:"Transmission", title:"Substations and transformers",
      desc:"Substations, transformers, switchgear and asset management for high-voltage infrastructure.",
      kw:"substation transformer switchgear asset management high voltage", models:[] },
    { id:"ATL-DIST-DSO", section:"Distribution", title:"Distribution network operation",
      desc:"Distribution system operator, medium and low voltage networks, connections, metering and network losses.",
      kw:"distribution system operator dso low voltage network connection metering losses", models:[] },
    { id:"ATL-DIST-FLEX", section:"Distribution", title:"Distribution flexibility",
      desc:"Flexible capacity, congestion at distribution level, smart charging and demand response.",
      kw:"flexibility demand response smart charging congestion distribution capacity", models:["merit"] },
    { id:"ATL-HEAT-DISTRICT", section:"Heat", title:"District heating networks",
      desc:"District heating supplies heat to buildings through a network. Heat demand, degree days, heat loss, peak load, load duration and heat production.",
      kw:"district heating network heat demand degree days heat loss peak load load duration heating", models:["heat"] },
    { id:"ATL-HEAT-HEATPUMP", section:"Heat", title:"Heat pumps",
      desc:"Heat pumps electrify heating. Coefficient of performance, source temperature, seasonal performance and building heat loss.",
      kw:"heat pump coefficient of performance cop electrification building heat loss", models:["heat"] },
    { id:"ATL-HEAT-STORAGE", section:"Heat", title:"Thermal storage",
      desc:"Thermal storage buffers heat demand and production, shifting load and improving peak capacity.",
      kw:"thermal storage buffer heat peak load shifting", models:["heat"] },
    { id:"ATL-HEAT-INDUSTRY", section:"Heat", title:"Industrial heat",
      desc:"Process heat for industry, high temperature heat, electrification and waste heat recovery.",
      kw:"industrial heat process heat high temperature electrification waste heat", models:["heat"] },
    { id:"ATL-GAS-TRANSPORT", section:"Gas", title:"Gas transmission",
      desc:"Gas transmission system, pipelines, pressure, flow, linepack and security of gas supply.",
      kw:"gas transmission pipeline pressure flow linepack gasunie security of supply", models:[] },
    { id:"ATL-GAS-DISTRIBUTION", section:"Gas", title:"Gas distribution",
      desc:"Gas distribution networks, connections, metering and conversion to hydrogen or heat.",
      kw:"gas distribution network connection metering conversion hydrogen", models:[] },
    { id:"ATL-GAS-STORAGE", section:"Gas", title:"Gas storage",
      desc:"Gas storage facilities, seasonal balancing and security of supply.",
      kw:"gas storage seasonal balancing security of supply", models:[] },
    { id:"ATL-H2-ELECTROLYSIS", section:"Hydrogen", title:"Electrolysis and hydrogen production",
      desc:"Electrolysers convert renewable electricity into hydrogen. PEM and alkaline stacks, efficiency, specific consumption, load factor, capex and levelised cost of hydrogen.",
      kw:"electrolysis electrolyser hydrogen production pem alkaline efficiency specific consumption levelised cost lcoh capex renewable hydrogen", models:["h2"] },
    { id:"ATL-H2-BACKBONE", section:"Hydrogen", title:"Hydrogen backbone",
      desc:"Hydrogen transport backbone, repurposed gas pipelines, hydrogen network and industrial clusters.",
      kw:"hydrogen backbone transport pipeline network industrial cluster", models:["h2"] },
    { id:"ATL-H2-SALTCAVERN", section:"Hydrogen", title:"Salt cavern storage",
      desc:"Salt cavern hydrogen storage, seasonal storage and strategic reserve.",
      kw:"salt cavern hydrogen storage seasonal strategic reserve", models:["h2"] },
    { id:"ATL-IND-ELECTRIFICATION", section:"Industry", title:"Industrial electrification",
      desc:"Electrification of industrial processes, power demand, flexibility and emissions reduction.",
      kw:"industrial electrification process power demand flexibility emissions", models:["h2"] },
    { id:"ATL-IND-REFINING", section:"Industry", title:"Refining and petrochemicals",
      desc:"Refineries and petrochemical plants, hydrogen demand, process heat and decarbonisation.",
      kw:"refining petrochemical hydrogen demand process heat decarbonisation shell", models:["h2"] },
    { id:"ATL-STORAGE-BESS", section:"Storage", title:"Battery energy storage",
      desc:"Battery storage provides flexibility, arbitrage and frequency services. Capacity, duration, efficiency and degradation.",
      kw:"battery storage bess flexibility arbitrage frequency capacity duration efficiency degradation", models:["merit"] },
    { id:"ATL-STORAGE-PHS", section:"Storage", title:"Pumped hydro storage",
      desc:"Pumped hydro storage, head, reservoir and round-trip efficiency.",
      kw:"pumped hydro storage reservoir round trip efficiency", models:["merit"] },
    { id:"ATL-DEMAND-LOAD", section:"Demand", title:"Electricity demand and load forecasting",
      desc:"Electricity demand, load profiles, forecasting, temperature sensitivity and peak demand.",
      kw:"electricity demand load profile forecasting temperature sensitivity peak demand", models:["heat","pv"] },
    { id:"ATL-DEMAND-PROFILE", section:"Demand", title:"Load profiles",
      desc:"Household and business load profiles, daily and seasonal patterns, smart meters.",
      kw:"load profile household business daily seasonal pattern smart meter", models:["pv"] },
    { id:"ATL-EMISS-ETS", section:"Emissions", title:"EU emissions trading",
      desc:"EU ETS carbon price, allowances, marginal abatement and CO2 cost in the merit order.",
      kw:"eu ets carbon price allowance co2 cost emissions trading marginal abatement", models:["merit"] },
    { id:"ATL-EMISS-CO2", section:"Emissions", title:"CO2 accounting",
      desc:"CO2 intensity of electricity and heat, emission factors, avoided emissions and reporting.",
      kw:"co2 emissions intensity emission factor avoided emissions reporting", models:["wind","heat","h2","pv"] },
    { id:"ATL-REG-TARIFF", section:"Regulation", title:"Network tariffs",
      desc:"Regulated network tariffs, transport tariffs, connection charges and revenue regulation.",
      kw:"network tariff transport tariff connection charge revenue regulation", models:[] },
    { id:"ATL-REG-BALANCE", section:"Regulation", title:"Security of supply",
      desc:"Security of supply, adequacy, capacity margin and strategic reserve.",
      kw:"security of supply adequacy capacity margin strategic reserve", models:["merit"] },
    { id:"ATL-DATA-ENTSOE", section:"Data", title:"ENTSO-E transparency data",
      desc:"ENTSO-E Transparency Platform: generation, load, prices, flows and outages for European electricity systems.",
      kw:"entso-e transparency platform generation load price flow outage data", models:["merit"] }
  ];

  var STOP = ("the and for with from that this into their its are was were has have had will would can could should "
    + "our your they them also more most other such than then when where which while who whom whose not but all any "
    + "about across after again against among around because before between both during each few further here how "
    + "over same some only own very just now once out off on in to of a an is it as at by be or we you i he she "
    + "een van het de en in op te voor met dat die dit zijn wordt worden door als bij naar om ook nog wel geen "
    + "company companies business businesses firm firms energy dutch netherlands nederland group").split(/\s+/);
  var STOPMAP = Object.create(null);
  STOP.forEach(function (w) { STOPMAP[w] = 1; });

  function terms(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\u00c0-\u024f]+/g, " ")
      .split(/\s+/)
      .filter(function (w) { return w.length >= 3 && !STOPMAP[w]; });
  }

  function nodeText(n) { return n.title + " " + n.desc + " " + n.kw + " " + n.section; }

  function buildIndex() {
    var df = Object.create(null), docs = [], N = NODES.length;
    NODES.forEach(function (n) {
      var toks = terms(nodeText(n)), tf = Object.create(null);
      toks.forEach(function (t) { tf[t] = (tf[t] || 0) + 1; });
      Object.keys(tf).forEach(function (t) { df[t] = (df[t] || 0) + 1; });
      docs.push({ node: n, tf: tf, len: toks.length });
    });
    var idf = Object.create(null);
    Object.keys(df).forEach(function (t) { idf[t] = Math.log((N + 1) / (df[t] + 0.5)) + 1; });
    return { docs: docs, idf: idf };
  }

  var INDEX = buildIndex();

  function vectorize(tf) {
    var v = Object.create(null), norm = 0;
    Object.keys(tf).forEach(function (t) {
      var w = (1 + Math.log(tf[t])) * (INDEX.idf[t] || 1);
      v[t] = w; norm += w * w;
    });
    return { v: v, norm: Math.sqrt(norm) || 1 };
  }

  function match(queryText, limit) {
    var qtf = Object.create(null);
    terms(queryText).forEach(function (t) { qtf[t] = (qtf[t] || 0) + 1; });
    var q = vectorize(qtf);
    var scored = INDEX.docs.map(function (d) {
      var dv = vectorize(d.tf), dot = 0;
      Object.keys(q.v).forEach(function (t) { if (dv.v[t]) dot += q.v[t] * dv.v[t]; });
      return { node: d.node, score: dot / (q.norm * dv.norm) };
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, limit || 6);
  }

  function aggregateModels(matches) {
    var byModel = Object.create(null);
    matches.forEach(function (m) {
      m.node.models.forEach(function (id) {
        if (!byModel[id]) byModel[id] = { id: id, score: 0, nodes: [] };
        byModel[id].score += m.score;
        byModel[id].nodes.push(m.node);
      });
    });
    return Object.keys(byModel).map(function (k) { return byModel[k]; })
      .sort(function (a, b) { return b.score - a.score; });
  }

  global.Atlas = { nodes: NODES, match: match, aggregateModels: aggregateModels, terms: terms, nodeText: nodeText };
})(window);

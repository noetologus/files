/* Atlas tree fixture.
   TreeNode ids are stable objects; modelNode is a model class, not a tree node.
   Replace this fixture with the real Atlas API without changing the UI contract. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var tree = {
    id: "eh3", label: "Energy Holland 3", type: "firm", code: "EH3",
    note: "Portfolio of Dutch energy, mobility and heat nodes.",
    children: [
      {
        id: "portfolio", label: "Portfolio", type: "portfolio", code: "PF",
        children: [
          {
            id: "rotterdam", label: "Rotterdam Hub", type: "site", code: "RTM",
            note: "Port, grid, district heating and fleet operations.",
            children: [
              {
                id: "nl-rotterdam-grid", label: "Rotterdam Grid", type: "node",
                modelNode: "energy", defaultModelId: "sim-energy-day", status: "feed",
                modelIds: ["sim-energy-day", "sim-energy-storage", "sim-energy-mix"],
                presentation: {
                  context: "Rotterdam Grid · 110 kV hub",
                  caption: "Сценарий узла Rotterdam Grid: портовая нагрузка, offshore wind и газовая подпитка.",
                  analysis: "Узел анализируется по суточному балансу мощности, структуре генерации и стоимости резерва.",
                  source: "Atlas EH3 · Rotterdam Grid · ENTSO-E NL"
                },
                subtitle: "110 kV hub · port cluster",
                note: "The grid node balances port demand, offshore wind and gas backup. The scenario surface is time × solar capacity × gas.",
                metrics: [
                  { label: "Peak load", value: 1.24, unit: "GW" },
                  { label: "Renewable share", value: 54.1, unit: "%" },
                  { label: "Nodes", value: 18, unit: "" },
                  { label: "CO₂ intensity", value: 0.163, unit: "t/MWh" }
                ],
                tags: ["grid", "offshore wind", "gas backup"],
                dataBindings: [{
                  provider: "ENTSO-E", area: "NL", eic: "10YNL----------L",
                  datasets: ["actual-load", "generation", "price"],
                  note: "Actual load and generation are MW; price is EUR/MWh and must stay on a separate axis."
                }],
                children: [
                  {
                    id: "nl-rotterdam-ss", label: "Waalbrug 110 kV", type: "asset",
                    modelNode: "energy", defaultModelId: "sim-energy-storage", status: "feed",
                    modelIds: ["sim-energy-storage", "sim-energy-day", "sim-energy-mix"],
                    presentation: {
                      context: "Waalbrug 110 kV · 40 MWh buffer",
                      caption: "Подстанция Waalbrug: буфер 40 MWh сглаживает пики и арбитражные окна.",
                      analysis: "Анализируется использование SOC, ограничения мощности и стоимость арбитража.",
                      source: "Atlas EH3 · Waalbrug 110 kV"
                    },
                    subtitle: "substation + 40 MWh buffer",
                    metrics: [{ label: "Buffer", value: 40, unit: "MWh" }, { label: "Feeders", value: 6, unit: "" }],
                    dataBindings: [{ provider: "ENTSO-E", area: "NL", eic: "10YNL----------L", datasets: ["actual-load"] }]
                  }
                ]
              },
              {
                id: "nl-rotterdam-fleet", label: "Rotterdam Fleet", type: "node",
                modelNode: "mobility", defaultModelId: "sim-mobility-day", status: "demo",
                modelIds: ["sim-mobility-day", "sim-mobility-ev"],
                presentation: {
                  context: "Rotterdam Fleet · electric vans + charge hubs",
                  caption: "Парк электрических фургонов: поездки, зарядные хабы и загрузка сети.",
                  analysis: "Анализируется пиковый спрос на поездки, доля EV и загрузка зарядной инфраструктуры.",
                  source: "Atlas EH3 · Rotterdam Fleet"
                },
                subtitle: "electric vans + charge hubs",
                note: "Fleet load is not an ENTSO-E dataset. The node keeps a demo feed and a clear “no direct feed” state.",
                metrics: [
                  { label: "Vehicles", value: 420, unit: "" },
                  { label: "Depot power", value: 4.2, unit: "MW" },
                  { label: "Charge hubs", value: 7, unit: "" }
                ],
                tags: ["EV", "depot", "flexibility"],
                dataBindings: []
              },
              {
                id: "nl-rotterdam-heat", label: "Rotterdam Heat", type: "node",
                modelNode: "heat", defaultModelId: "sim-heat-day", status: "demo",
                modelIds: ["sim-heat-day"],
                presentation: {
                  context: "Rotterdam Heat · district heating",
                  caption: "Районное теплоснабжение: тепловой насос, газовый котёл и погодный спрос.",
                  analysis: "Анализируется, когда теплового насоса не хватает и какую долю закрывает котёл.",
                  source: "Atlas EH3 · Rotterdam Heat"
                },
                subtitle: "district heating · heat pumps",
                note: "Heat demand is weather-driven. ENTSO-E does not publish this node's heat curve; the demo is labelled.",
                metrics: [
                  { label: "Connected", value: 12.4, unit: "k homes" },
                  { label: "Heat pumps", value: 38, unit: "MW" },
                  { label: "Peak temp", value: 71, unit: "°C" }
                ],
                tags: ["district heat", "heat pump", "weather"],
                dataBindings: []
              }
            ]
          },
          {
            id: "amsterdam", label: "Amsterdam Hub", type: "site", code: "AMS",
            note: "Urban grid and mobility.",
            children: [
              {
                id: "nl-amsterdam-grid", label: "Amsterdam Grid", type: "node",
                modelNode: "energy", defaultModelId: "sim-energy-mix", status: "feed",
                modelIds: ["sim-energy-mix", "sim-energy-day", "sim-energy-storage"],
                presentation: {
                  context: "Amsterdam Grid · urban ring",
                  caption: "Городское кольцо Амстердама: высокая доля ВИЭ и структура покрытия спроса.",
                  analysis: "Анализируется структура генерации, доля ВИЭ и остаточная газовая компонента.",
                  source: "Atlas EH3 · Amsterdam Grid · ENTSO-E NL"
                },
                subtitle: "urban ring · high renewable share",
                metrics: [
                  { label: "Peak load", value: 0.86, unit: "GW" },
                  { label: "Renewable share", value: 61.8, unit: "%" },
                  { label: "Storage", value: 22, unit: "MWh" }
                ],
                tags: ["urban grid", "solar", "storage"],
                dataBindings: [{ provider: "ENTSO-E", area: "NL", eic: "10YNL----------L", datasets: ["actual-load", "generation"] }]
              },
              {
                id: "nl-amsterdam-fleet", label: "Amsterdam Fleet", type: "node",
                modelNode: "mobility", defaultModelId: "sim-mobility-ev", status: "demo",
                modelIds: ["sim-mobility-ev", "sim-mobility-day"],
                presentation: {
                  context: "Amsterdam Fleet · tram + municipal fleet",
                  caption: "Муниципальный парк и трамвай: зарядная нагрузка и пропускная способность сети.",
                  analysis: "Анализируется вклад EV в суммарную нагрузку и риск превышения пропускной способности.",
                  source: "Atlas EH3 · Amsterdam Fleet"
                },
                subtitle: "tram + municipal fleet",
                metrics: [{ label: "Vehicles", value: 180, unit: "" }, { label: "Chargers", value: 54, unit: "" }],
                dataBindings: []
              }
            ]
          }
        ]
      },
      {
        id: "rnd", label: "R&D and methods", type: "branch", code: "R&D",
        children: [
          {
            id: "nl-lab", label: "Matlab / model lab", type: "node",
            modelNode: "lab", defaultModelId: "explicit-wave", status: "sandbox",
            modelIds: ["explicit-wave", "explicit-saddle", "explicit-gaussian", "param-sphere", "param-torus"],
            presentation: {
              context: "Matlab / model lab · sandbox",
              caption: "Лаборатория моделей: здесь проверяются контракты, 3D-сцены и импорт из Атласа.",
              analysis: "Анализируется выбранная математическая модель и её визуальный базис.",
              source: "Atlas EH3 · R&D and methods"
            },
            subtitle: "compose and stress-test models",
            note: "The lab is not a physical asset. It exists to test the universal model contract, imports and 3D scenes.",
            metrics: [{ label: "Built-in", value: 38, unit: "models" }, { label: "Families", value: 14, unit: "" }],
            tags: ["R&D", "composer", "import"],
            dataBindings: []
          }
        ]
      }
    ]
  };

  // A wider portfolio fixture. It intentionally mixes complete nodes, partial
  // nodes and nodes without an executable model, so the stand proves that it
  // can absorb an external Atlas without owning its schema.
  function extraNode(site, spec) {
    var subtitle = spec.subtitle || "";
    var presentation = spec.presentation || {
      context: spec.label + " · " + (subtitle || site.label),
      caption: spec.label + ": " + (subtitle || "atlas node") + ".",
      analysis: "Внешний узел Atlas отображается в модель стенда без изменения ядра визуализации.",
      source: "Atlas EH3 · " + site.label + " · " + spec.label
    };
    var out = {
      id: spec.id, label: spec.label, type: spec.type || "node",
      modelNode: spec.modelNode, status: spec.status || "demo",
      presentation: presentation, subtitle: subtitle,
      note: spec.note || "External Atlas node. The stand maps it to a model; it does not depend on the Atlas schema.",
      metrics: spec.metrics || [], tags: spec.tags || [],
      dataBindings: spec.dataBindings || []
    };
    if (spec.defaultModelId) out.defaultModelId = spec.defaultModelId;
    if (spec.modelIds) out.modelIds = spec.modelIds;
    return out;
  }
  var extraSites = [
    { id: "utrecht", label: "Utrecht Hub", code: "UTR", note: "Regional grid, district heat and municipal fleet.", nodes: [
      { id: "nl-utrecht-grid", label: "Utrecht Grid", modelNode: "energy", defaultModelId: "sim-energy-day", subtitle: "regional 150 kV hub", status: "feed", metrics: [{ label: "Peak load", value: 0.74, unit: "GW" }, { label: "Renewable", value: 48, unit: "%" }], tags: ["grid", "regional"] },
      { id: "nl-utrecht-heat", label: "Utrecht Heat", modelNode: "heat", defaultModelId: "sim-heat-day", subtitle: "district heating ring", status: "demo", metrics: [{ label: "Connected", value: 8.2, unit: "k homes" }], tags: ["heat", "district"] },
      { id: "nl-utrecht-fleet", label: "Utrecht Fleet", modelNode: "mobility", defaultModelId: "sim-mobility-ev", subtitle: "municipal EV depot", status: "demo", modelIds: ["sim-mobility-ev"], metrics: [{ label: "Vehicles", value: 210, unit: "" }], tags: ["EV", "depot"] }
    ]},
    { id: "eindhoven", label: "Eindhoven Hub", code: "EIN", note: "Brainport industry and high-tech campus.", nodes: [
      { id: "nl-eindhoven-grid", label: "Eindhoven Grid", modelNode: "energy", defaultModelId: "sim-energy-mix", subtitle: "urban ring · industry", status: "feed", metrics: [{ label: "Peak load", value: 0.63, unit: "GW" }], tags: ["grid", "industry"] },
      { id: "nl-eindhoven-campus", label: "High-tech Campus", modelNode: "energy", defaultModelId: "sim-energy-storage", subtitle: "campus microgrid + buffer", status: "partial", modelIds: ["sim-energy-storage"], metrics: [{ label: "Buffer", value: 18, unit: "MWh" }], tags: ["campus", "storage"] },
      { id: "nl-eindhoven-fleet", label: "Eindhoven Fleet", modelNode: "mobility", defaultModelId: "sim-mobility-day", subtitle: "city logistics", status: "demo", tags: ["logistics", "EV"] }
    ]},
    { id: "groningen", label: "Groningen Hub", code: "GRN", note: "North-east grid, solar and heat transition.", nodes: [
      { id: "nl-groningen-grid", label: "Groningen Grid", modelNode: "energy", defaultModelId: "sim-energy-storage", subtitle: "north-east 220 kV", status: "feed", metrics: [{ label: "Storage", value: 64, unit: "MWh" }], tags: ["grid", "storage"] },
      { id: "nl-groningen-heat", label: "Groningen Heat", modelNode: "heat", defaultModelId: "sim-heat-day", subtitle: "heat transition district", status: "demo", tags: ["heat", "transition"] },
      { id: "nl-groningen-solar", label: "Groningen Solar", modelNode: "energy", defaultModelId: "sim-energy-mix", subtitle: "solar + gas backup", status: "feed", modelIds: ["sim-energy-mix"], metrics: [{ label: "Solar", value: 310, unit: "MWp" }], tags: ["solar", "renewables"] }
    ]},
    { id: "zeeland", label: "Zeeland Hub", code: "ZLD", note: "Coastal wind, grid and hydrogen import.", nodes: [
      { id: "nl-zeeland-wind", label: "Zeeland Wind", modelNode: "energy", defaultModelId: "sim-energy-mix", subtitle: "coastal wind cluster", status: "feed", metrics: [{ label: "Wind", value: 1.1, unit: "GW" }], tags: ["wind", "coastal"] },
      { id: "nl-zeeland-grid", label: "Zeeland Grid", modelNode: "energy", defaultModelId: "sim-energy-day", subtitle: "coastal 380 kV", status: "feed", tags: ["grid", "coastal"] },
      { id: "nl-zeeland-hydrogen", label: "Zeeland Hydrogen", modelNode: "energy", subtitle: "hydrogen import terminal", status: "partial", note: "No executable model is attached yet; the stand falls back to the energy node model and labels the gap.", tags: ["hydrogen", "import"] }
    ]},
    { id: "north-sea", label: "North Sea Wind", code: "NSW", note: "Offshore wind farms and export cables.", nodes: [
      { id: "nl-northsea-array", label: "North Sea Array", modelNode: "energy", defaultModelId: "sim-energy-mix", subtitle: "offshore wind array", status: "feed", metrics: [{ label: "Capacity", value: 2.4, unit: "GW" }], tags: ["offshore", "wind"] },
      { id: "nl-northsea-cable", label: "North Sea Cable", modelNode: "energy", defaultModelId: "sim-energy-storage", subtitle: "export cable + buffer", status: "feed", modelIds: ["sim-energy-storage"], tags: ["cable", "storage"] }
    ]},
    { id: "datavalley", label: "Data Valley", code: "DVL", note: "Data-centre cluster with large flexible load.", nodes: [
      { id: "nl-datavalley-dc", label: "Data Valley DC", modelNode: "energy", defaultModelId: "sim-energy-storage", subtitle: "hyperscale data centre", status: "feed", metrics: [{ label: "Load", value: 420, unit: "MW" }], tags: ["data centre", "flex"] },
      { id: "nl-datavalley-grid", label: "Data Valley Grid", modelNode: "energy", defaultModelId: "sim-energy-day", subtitle: "dedicated 150 kV ring", status: "feed", tags: ["grid", "data centre"] }
    ]},
    { id: "flevoland", label: "Flevoland Hub", code: "FLV", note: "Solar, wind and polder grid.", nodes: [
      { id: "nl-flevoland-solar", label: "Flevoland Solar", modelNode: "energy", defaultModelId: "sim-energy-mix", subtitle: "solar polder cluster", status: "feed", metrics: [{ label: "Solar", value: 540, unit: "MWp" }], tags: ["solar", "polder"] },
      { id: "nl-flevoland-grid", label: "Flevoland Grid", modelNode: "energy", defaultModelId: "sim-energy-day", subtitle: "polder 110 kV", status: "feed", tags: ["grid", "polder"] }
    ]},
    { id: "limburg", label: "Limburg Hub", code: "LIM", note: "Industry, heat and cross-border flows.", nodes: [
      { id: "nl-limburg-industry", label: "Limburg Industry", modelNode: "energy", defaultModelId: "sim-energy-day", subtitle: "industrial cluster", status: "feed", metrics: [{ label: "Load", value: 380, unit: "MW" }], tags: ["industry", "grid"] },
      { id: "nl-limburg-heat", label: "Limburg Heat", modelNode: "heat", defaultModelId: "sim-heat-day", subtitle: "industrial heat network", status: "demo", tags: ["heat", "industry"] }
    ]},
    { id: "twente", label: "Twente Hub", code: "TWN", note: "Campus microgrid and regional fleet.", nodes: [
      { id: "nl-twente-campus", label: "Twente Campus", modelNode: "energy", defaultModelId: "sim-energy-storage", subtitle: "campus microgrid", status: "partial", modelIds: ["sim-energy-storage"], metrics: [{ label: "Buffer", value: 12, unit: "MWh" }], tags: ["campus", "microgrid"] },
      { id: "nl-twente-fleet", label: "Twente Fleet", modelNode: "mobility", defaultModelId: "sim-mobility-ev", subtitle: "regional EV fleet", status: "demo", tags: ["EV", "regional"] }
    ]},
    { id: "thehague", label: "The Hague Hub", code: "HAG", note: "Government district, grid and heat.", nodes: [
      { id: "nl-hague-grid", label: "The Hague Grid", modelNode: "energy", defaultModelId: "sim-energy-day", subtitle: "city-centre ring", status: "feed", tags: ["grid", "urban"] },
      { id: "nl-hague-heat", label: "The Hague Heat", modelNode: "heat", defaultModelId: "sim-heat-day", subtitle: "city heat network", status: "demo", tags: ["heat", "urban"] }
    ]},
    { id: "arnhem", label: "Arnhem Hub", code: "ARN", note: "Grid, hydrogen valley and industry.", nodes: [
      { id: "nl-arnhem-grid", label: "Arnhem Grid", modelNode: "energy", defaultModelId: "sim-energy-mix", subtitle: "eastern 150 kV", status: "feed", tags: ["grid", "east"] },
      { id: "nl-arnhem-hydrogen", label: "Arnhem Hydrogen", modelNode: "energy", subtitle: "hydrogen valley", status: "partial", note: "Model not attached; fallback is explicit and visible in the catalog.", tags: ["hydrogen", "valley"] }
    ]},
    { id: "friesland", label: "Friesland Hub", code: "FRI", note: "Wind, heat and rural grid.", nodes: [
      { id: "nl-friesland-wind", label: "Friesland Wind", modelNode: "energy", defaultModelId: "sim-energy-mix", subtitle: "rural wind cluster", status: "feed", tags: ["wind", "rural"] },
      { id: "nl-friesland-heat", label: "Friesland Heat", modelNode: "heat", defaultModelId: "sim-heat-day", subtitle: "rural heat network", status: "demo", tags: ["heat", "rural"] }
    ]},
    { id: "westland", label: "Westland Hub", code: "WST", note: "Greenhouse heat and grid.", nodes: [
      { id: "nl-westland-heat", label: "Westland Greenhouses", modelNode: "heat", defaultModelId: "sim-heat-day", subtitle: "greenhouse heat cluster", status: "demo", metrics: [{ label: "Heat", value: 96, unit: "MW" }], tags: ["heat", "greenhouse"] },
      { id: "nl-westland-grid", label: "Westland Grid", modelNode: "energy", defaultModelId: "sim-energy-day", subtitle: "greenhouse 110 kV", status: "feed", tags: ["grid", "greenhouse"] }
    ]},
    { id: "moerdijk", label: "Moerdijk Port", code: "MOE", note: "Port industry and storage.", nodes: [
      { id: "nl-moerdijk-industry", label: "Moerdijk Industry", modelNode: "energy", defaultModelId: "sim-energy-day", subtitle: "port industrial cluster", status: "feed", tags: ["port", "industry"] },
      { id: "nl-moerdijk-storage", label: "Moerdijk Storage", modelNode: "energy", defaultModelId: "sim-energy-storage", subtitle: "port buffer", status: "feed", modelIds: ["sim-energy-storage"], tags: ["storage", "port"] }
    ]},
    { id: "chemelot", label: "Chemelot", code: "CHM", note: "Chemical site with heat and power.", nodes: [
      { id: "nl-chemelot-industry", label: "Chemelot Industry", modelNode: "energy", defaultModelId: "sim-energy-mix", subtitle: "chemical cluster", status: "feed", tags: ["industry", "chemical"] },
      { id: "nl-chemelot-heat", label: "Chemelot Heat", modelNode: "heat", defaultModelId: "sim-heat-day", subtitle: "process heat", status: "demo", tags: ["heat", "process"] }
    ]},
    { id: "eemshaven", label: "Eemshaven", code: "EEM", note: "Generation cluster and landing point.", nodes: [
      { id: "nl-eemshaven-generation", label: "Eemshaven Generation", modelNode: "energy", defaultModelId: "sim-energy-mix", subtitle: "generation cluster", status: "feed", metrics: [{ label: "Capacity", value: 1.8, unit: "GW" }], tags: ["generation", "coastal"] },
      { id: "nl-eemshaven-grid", label: "Eemshaven Grid", modelNode: "energy", defaultModelId: "sim-energy-day", subtitle: "landing 380 kV", status: "feed", tags: ["grid", "landing"] }
    ]},
    { id: "drechtsteden", label: "Drechtsteden", code: "DRS", note: "River fleet and district heat.", nodes: [
      { id: "nl-drechtsteden-fleet", label: "Drechtsteden Fleet", modelNode: "mobility", defaultModelId: "sim-mobility-day", subtitle: "river logistics", status: "demo", tags: ["fleet", "river"] },
      { id: "nl-drechtsteden-heat", label: "Drechtsteden Heat", modelNode: "heat", defaultModelId: "sim-heat-day", subtitle: "district heat", status: "demo", tags: ["heat", "district"] }
    ]},
    { id: "brabant", label: "Brabant Hub", code: "BRA", note: "Storage, grid and logistics.", nodes: [
      { id: "nl-brabant-grid", label: "Brabant Grid", modelNode: "energy", defaultModelId: "sim-energy-storage", subtitle: "south 150 kV", status: "feed", tags: ["grid", "south"] },
      { id: "nl-brabant-fleet", label: "Brabant Fleet", modelNode: "mobility", defaultModelId: "sim-mobility-ev", subtitle: "logistics EV fleet", status: "demo", tags: ["EV", "logistics"] }
    ]}
  ];
  extraSites.forEach(function (site) {
    var siteNode = {
      id: "site-" + site.id, label: site.label, type: "site", code: site.code,
      note: site.note, children: site.nodes.map(function (n) { return extraNode(site, n); })
    };
    tree.children[0].children.push(siteNode);
  });

  var byId = {}, nodes = [], parents = {};
  (function walk(node, parent) {
    byId[node.id] = node;
    if (parent) parents[node.id] = parent;
    if (node.type === "node" || node.type === "asset") nodes.push(node);
    (node.children || []).forEach(function (child) { walk(child, node); });
  })(tree, null);

  function pathOf(id) {
    var out = [], cur = byId[id];
    while (cur) { out.unshift(cur); cur = parents[cur.id]; }
    return out;
  }

  U.AtlasData = {
    tree: tree, byId: byId, nodes: nodes, parents: parents,
    pathOf: pathOf,
    defaultNode: "nl-rotterdam-grid",
    modelNodes: [
      { id: "energy", label: "Energy", accent: "#5ef2ff" },
      { id: "mobility", label: "Mobility", accent: "#3ddc97" },
      { id: "heat", label: "Heat", accent: "#ff6b9d" },
      { id: "lab", label: "Lab", accent: "#ffb15c" }
    ]
  };
})(window);

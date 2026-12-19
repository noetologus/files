/* Firm dossiers, the matching call, unique stand identity and the offer template. */
(function (global) {
  "use strict";

  var FIRMS = [
    {
      id: "tennet", activity: "electricity transmission and market operation", code: "TENNET", name: "TenneT TSO B.V.", short: "TenneT",
      sector: "Transmission System Operator", hq: "Arnhem, NL", size: "≈ 5,400 employees",
      modelId: "merit", status: "demo ready",
      profile: "TenneT operates the high-voltage electricity transmission grid in the Netherlands and Germany. It connects offshore wind farms, manages cross-border interconnectors, procures balancing reserves and keeps the system balanced in real time. Security of supply, congestion management and market coupling are core tasks.",
      focus: "offshore wind grid connection interconnection balancing reserve congestion management day ahead market transmission system operator security of supply",
      pains: [
        "Offshore wind growth increases congestion and redispatch pressure on the onshore grid.",
        "Variable renewable output makes balancing reserves and imbalance settlement harder to size.",
        "Cross-border interconnection and market coupling decisions need faster quantitative support."
      ],
      signals: ["Offshore wind connections", "Balancing markets", "Interconnectors", "Grid congestion"],
      sources: [
        { label: "tennet.eu", url: "https://www.tennet.eu/" },
        { label: "TenneT annual report", url: "https://www.tennet.eu/investors/" },
        { label: "ENTSO-E Transparency", url: "https://transparency.entsoe.eu/" }
      ]
    },
    {
      id: "eneco", activity: "energy supply and district heating", code: "ENECO", name: "Eneco", short: "Eneco",
      sector: "Energy supply / District heating", hq: "Rotterdam, NL", size: "≈ 5,000 employees",
      modelId: "heat", status: "demo ready",
      profile: "Eneco supplies electricity and gas to households and businesses and operates district heating networks in Dutch cities. It invests in wind and solar, installs heat pumps and develops sustainable heat sources. Heat demand forecasting, peak load and network heat loss are daily operational concerns.",
      focus: "district heating network heat demand degree days heat loss peak load heat pump sustainable heat buildings customer supply",
      pains: [
        "Heat demand and peak load are hard to forecast as buildings are insulated and heat pumps are added.",
        "Decarbonising district heating requires comparing sources against a changing demand profile.",
        "Heat network losses and tariffs need a transparent, model-based explanation for customers."
      ],
      signals: ["District heating", "Heat pumps", "Sustainable heat", "Customer supply"],
      sources: [
        { label: "eneco.nl", url: "https://www.eneco.nl/" },
        { label: "Eneco annual report", url: "https://www.eneco.nl/over-ons/jaarverslag/" },
        { label: "KNMI climate data", url: "https://www.knmi.nl/" }
      ]
    },
    {
      id: "vattenfall", activity: "offshore wind and heat", code: "VATTEN", name: "Vattenfall", short: "Vattenfall",
      sector: "Offshore wind / Heat", hq: "Amsterdam, NL", size: "≈ 20,000 employees (group)",
      modelId: "wind", status: "demo ready",
      profile: "Vattenfall develops and operates offshore wind farms in the North Sea, supplies electricity and heat, and runs district heating networks. Wind resource assessment, turbine power curves, annual energy production and power purchase agreements drive project economics.",
      focus: "offshore wind turbine power curve capacity factor annual energy production north sea wind farm power purchase agreement heat",
      pains: [
        "Offshore wind yield estimates carry uncertainty that directly affects PPA and investment cases.",
        "Turbine and wake losses need to be separated from the wind resource when explaining performance.",
        "Portfolio decisions require fast comparison of turbine classes and wind climates."
      ],
      signals: ["Offshore wind", "Hollandse Kust", "PPA", "District heating"],
      sources: [
        { label: "vattenfall.com", url: "https://www.vattenfall.com/" },
        { label: "Vattenfall annual report", url: "https://group.vattenfall.com/investors/" },
        { label: "Vestas turbine datasheets", url: "https://www.vestas.com/" }
      ]
    },
    {
      id: "shell", activity: "hydrogen and refining", code: "SHELL", name: "Shell Nederland", short: "Shell",
      sector: "Hydrogen / Refining", hq: "The Hague, NL", size: "≈ 80,000 employees (group)",
      modelId: "h2", status: "demo ready",
      profile: "Shell operates refining and petrochemical assets in the Netherlands and is developing renewable hydrogen and offshore wind. Electrolyser economics, hydrogen offtake, industrial decarbonisation and power procurement determine the viability of hydrogen projects.",
      focus: "hydrogen electrolyser electrolysis levelised cost lcoh refining petrochemical industrial decarbonisation renewable hydrogen power purchase offshore wind",
      pains: [
        "Electrolyser business cases are sensitive to power price, load hours and CAPEX assumptions.",
        "Hydrogen offtake and industrial decarbonisation need a transparent cost stack per kilogram.",
        "Comparing renewable hydrogen with grey hydrogen requires consistent, auditable assumptions."
      ],
      signals: ["Hydrogen", "Refining", "Industrial decarbonisation", "Offshore wind"],
      sources: [
        { label: "shell.nl", url: "https://www.shell.nl/" },
        { label: "Shell energy transition report", url: "https://www.shell.com/energy-and-innovation/the-energy-future.html" },
        { label: "IEA Global Hydrogen Review", url: "https://www.iea.org/reports/global-hydrogen-review-2023" }
      ]
    },
    {
      id: "zonneplan", activity: "solar PV and retail energy", code: "ZONNEPLAN", name: "Zonneplan", short: "Zonneplan",
      sector: "Solar PV / Retail energy", hq: "Zwolle, NL", size: "≈ 500 employees",
      modelId: "pv", status: "demo ready",
      profile: "Zonneplan sells solar panels, home batteries and dynamic energy contracts. It forecasts PV yield for customers, optimises self-consumption and battery arbitrage, and explains payback periods. Irradiance, temperature and performance ratio drive the yield model.",
      focus: "solar photovoltaic pv solar panel irradiance cell temperature performance ratio specific yield battery self consumption payback",
      pains: [
        "Customer payback depends on PV yield, irradiance and temperature that are hard to explain simply.",
        "Battery and self-consumption value depends on the shape of the solar and load profile.",
        "Sales conversations need a working yield model rather than a brochure estimate."
      ],
      signals: ["Solar panels", "Home batteries", "Dynamic tariffs", "Self-consumption"],
      sources: [
        { label: "zonneplan.nl", url: "https://www.zonneplan.nl/" },
        { label: "PVGIS", url: "https://re.jrc.ec.europa.eu/pvg_tools/" },
        { label: "KNMI solar radiation", url: "https://www.knmi.nl/" }
      ]
    }
  ];

  var BY_ID = {};
  FIRMS.forEach(function (f) { BY_ID[f.id] = f; });

  function hash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return ("00000000" + h.toString(16).toUpperCase()).slice(-8);
  }

  function standId(firm, model) {
    return "UMS-NL-" + firm.code + "-" + hash(firm.id + "|" + (model ? model.id : "")).slice(0, 6);
  }
  function standUrl(firm, model) {
    return "https://stand.progs.store/" + standId(firm, model).toLowerCase();
  }

  function matchesFor(firm, limit) {
    return Atlas.match(firm.profile + " " + firm.sector + " " + firm.focus, limit || 6);
  }

  function portfolioFor(firm) {
    var matches = matchesFor(firm, 8);
    var agg = Atlas.aggregateModels(matches).filter(function (a) { return Models.byId[a.id]; });
    return { matches: matches, portfolio: agg };
  }

  function primaryModel(firm) {
    return Models.byId[firm.modelId] || Models.list[0];
  }

  function email(firm, model, matches) {
    var id = standId(firm, model);
    var url = standUrl(firm, model);
    var others = matches.filter(function (m) { return m.node.models.indexOf(model.id) < 0; })
      .slice(0, 2).map(function (m) { return m.node.title; });
    var pain = firm.pains[0];
    var subject = firm.short + " — a working " + model.title.toLowerCase() + " on the Atlas";
    var body =
"Dear " + firm.short + " team,\n\n" +
"We have studied " + firm.name + "'s public material on " + firm.activity + ". One hypothesis stood out: " + pain.charAt(0).toLowerCase() + pain.slice(1) + "\n\n" +
"To make this concrete rather than theoretical, we assembled a working demonstration prototype on our engineering platform. It is not a claim that this product existed before; it is a model built on our existing Atlas of " + "31,584 mathematical model nodes" + " and adapted to your domain.\n\n" +
"The stand lets you move the real drivers — for example " + model.params.slice(0, 3).map(function (p) { return p.label; }).join(", ") + " — and see the effect immediately." + (others.length ? " Related Atlas nodes that also scored highly for " + firm.short + " include: " + others.join("; ") + "." : "") + "\n\n" +
"Open the stand: " + url + "\nReference: " + id + "\n\n" +
"The stand is read-only, uses illustrative data and is isolated from any of your systems. If the direction is relevant, we can discuss a scoped prototype on your own data.\n\n" +
"Kind regards,\nAtlas Engineering\n\n" +
"— If this is not relevant, reply \"unsubscribe\" and we will remove the dossier. We process only public company information and the contact address, under legitimate interest; see our privacy note.";
    return { subject: subject, body: body, id: id, url: url };
  }

  function pipeline(firm) {
    var model = primaryModel(firm);
    var m = matchesFor(firm, 6);
    var agg = Atlas.aggregateModels(m).filter(function (a) { return Models.byId[a.id]; });
    return [
      { key: "intel", title: "Company intelligence", detail: "Collect public profile, products, signals and hiring/strategy language.", log: ["GET " + firm.sources[0].url + " (public pages)", "signals: " + firm.signals.join(", "), "profile tokens: " + Atlas.terms(firm.profile).length] },
      { key: "match", title: "Atlas node matching", detail: "Rank the Atlas nodes by TF-IDF similarity to the firm profile.", log: m.slice(0, 4).map(function (x) { return x.node.id + "  " + (x.score * 100).toFixed(1) + "%  " + x.node.title; }) },
      { key: "aggregate", title: "Model aggregation", detail: "Collect every model attached to the matched nodes and rank the portfolio.", log: agg.map(function (a) { return a.id + "  score " + a.score.toFixed(3) + "  via " + a.nodes.length + " node(s)"; }) },
      { key: "compose", title: "Stand composition", detail: "Bind the selected model to the universal runtime and render it.", log: ["model: " + model.id + " (" + model.family + ")", "params: " + model.params.length + " · charts: 2 · surface: 2D parameter grid", "runtime: one engine, no domain code"] },
      { key: "identity", title: "Stand identity", detail: "Create the dossier folder and the unique reference for this firm.", log: ["dossier: /firms/" + firm.id + "/", "stand id: " + standId(firm, model), "url: " + standUrl(firm, model)] },
      { key: "offer", title: "Offer generation", detail: "Fill the personalised offer template with the firm's pain, models and reference.", log: ["subject: " + email(firm, model, m).subject, "attachment: model spec + sources", "compliance: opt-out line included"] }
    ];
  }

  global.Firms = {
    list: FIRMS, byId: BY_ID, standId: standId, standUrl: standUrl,
    matchesFor: matchesFor, portfolioFor: portfolioFor, primaryModel: primaryModel,
    email: email, pipeline: pipeline, hash: hash
  };
})(window);

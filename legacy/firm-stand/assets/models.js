/* The model library. Every module conforms to the same contract:
   params[] in  ->  { indicators[], charts[], surface } out.
   The stand runtime knows nothing about energy; it only knows this contract. */
(function (global) {
  "use strict";

  function linspace(a, b, n) {
    var out = [], d = (b - a) / (n - 1);
    for (var i = 0; i < n; i++) out.push(a + i * d);
    return out;
  }
  function clamp(x, a, b) { return Math.min(Math.max(x, a), b); }
  function f(x, d) { if (!isFinite(x)) return "—"; return x.toFixed(d == null ? 1 : d); }
  function fk(x) { return x.toLocaleString("en-US"); }

  /* ---------------- 1. Merit order / day-ahead clearing ---------------- */
  var merit = {
    id: "merit", firmId: "tennet", firm: "TenneT TSO B.V.", sector: "Transmission / Markets",
    atlasNode: "ATL-MKT-DAYAHEAD", atlasTitle: "Day-ahead electricity market clearing",
    title: "Merit-order electricity price",
    titleRu: "Маржинальная цена электроэнергии (merit order)",
    family: "Optimisation landscape",
    tagline: "Supply stack, marginal technology and the clearing price of the day-ahead market.",
    summary: "Generators are stacked by short-run marginal cost. Demand clears the stack at the marginal unit; that unit sets the price. The model shows how gas, CO2 and renewable volumes move the clearing price.",
    math: "MC = P_fuel / η + (0.202 / η) · P_CO₂ + O&M   ·   price = MC of the marginal unit",
    params: [
      { id: "demand", label: "Demand", unit: "GW", min: 8, max: 20, step: 0.5, value: 14, dec: 1 },
      { id: "res", label: "Must-run renewables", unit: "GW", min: 0, max: 16, step: 0.5, value: 9, dec: 1 },
      { id: "gas", label: "Gas price (TTF)", unit: "€/MWh", min: 15, max: 60, step: 1, value: 35, dec: 0 },
      { id: "co2", label: "CO₂ price (ETS)", unit: "€/t", min: 20, max: 140, step: 5, value: 80, dec: 0 },
      { id: "coal", label: "Coal price", unit: "€/MWh", min: 20, max: 80, step: 1, value: 45, dec: 0 }
    ],
    sources: [
      { label: "ENTSO-E Transparency Platform", url: "https://transparency.entsoe.eu/" },
      { label: "EPEX SPOT NL day-ahead", url: "https://www.epexspot.com/en/market-results" },
      { label: "EU ETS / ICE carbon price", url: "https://www.ice.com/products/197/EUA-Futures" }
    ],
    compute: function (p) {
      function gasCost(eff) { return p.gas / eff + (0.202 / eff) * p.co2 + (eff > 0.5 ? 2 : 4); }
      function stack() {
        return [
          { name: "Must-run RES", cap: p.res, cost: 0, color: "#3ddc97" },
          { name: "Nuclear", cap: 0.5, cost: 12, color: "#7bdff2" },
          { name: "Coal", cap: 4.0, cost: p.coal, color: "#8a8f98" },
          { name: "Gas CCGT", cap: 9.0, cost: gasCost(0.55), color: "#ffb15c" },
          { name: "Gas OCGT", cap: 3.0, cost: gasCost(0.40), color: "#ff7a59" },
          { name: "Oil peaker", cap: 1.0, cost: 230, color: "#ff4d6d" }
        ].sort(function (a, b) { return a.cost - b.cost; });
      }
      function clearAt(demand) {
        var st = stack(), cum = 0;
        for (var i = 0; i < st.length; i++) {
          if (cum + st[i].cap >= demand) return { price: st[i].cost, tech: st[i].name, stack: st };
          cum += st[i].cap;
        }
        var last = st[st.length - 1];
        return { price: last.cost, tech: last.name, stack: st };
      }
      function totalCost(st, demand) {
        var rem = demand, t = 0;
        for (var i = 0; i < st.length; i++) {
          var take = Math.min(st[i].cap, rem);
          t += take * st[i].cost; rem -= take;
          if (rem <= 0) break;
        }
        return t;
      }

      var c = clearAt(p.demand), st = c.stack;
      var total = totalCost(st, p.demand) * 0.001;          // M€/h
      var consumer = p.demand * 1000 * c.price / 1e6;       // M€/h
      var resShare = clamp(Math.min(p.res, p.demand) / p.demand * 100, 0, 100);

      // supply-stack step series
      var sx = [], sy = [], cum = 0;
      st.forEach(function (u, i) {
        if (i === 0) { sx.push(0); sy.push(u.cost); }
        sx.push(cum); sy.push(u.cost);
        cum += u.cap;
        sx.push(cum); sy.push(u.cost);
      });

      // price vs demand
      var dx = linspace(8, 20, 49), dy = dx.map(function (d) { return clearAt(d).price; });

      // surface: price(demand, gas)
      var xs = linspace(8, 20, 34), ys = linspace(15, 60, 34), z = [];
      var gasSaved = p.gas;
      ys.forEach(function (g) {
        p.gas = g;
        z.push(xs.map(function (d) { return clearAt(d).price; }));
      });
      p.gas = gasSaved;

      return {
        indicators: [
          { label: "Clearing price", value: c.price, unit: "€/MWh", dec: 0, tone: "accent" },
          { label: "Marginal technology", value: c.tech, unit: "", tone: "warm" },
          { label: "Renewable share of demand", value: resShare, unit: "%", dec: 0 },
          { label: "System cost", value: total, unit: "M€/h", dec: 1 },
          { label: "Consumer cost", value: consumer, unit: "M€/h", dec: 1 },
          { label: "Inframarginal rent", value: consumer - total, unit: "M€/h", dec: 1 }
        ],
        charts: [
          { title: "Supply stack", type: "line", xLabel: "Cumulative capacity, GW", yLabel: "€/MWh",
            x: sx, series: [{ label: "Marginal cost", data: sy, color: "#5ef2ff", step: true }],
            marker: { x: p.demand, label: "demand", color: "#ffb15c" } },
          { title: "Price vs demand", type: "line", xLabel: "Demand, GW", yLabel: "€/MWh",
            x: dx, series: [{ label: "Clearing price", data: dy, color: "#ffb15c", fill: true }],
            marker: { x: p.demand, label: "now", color: "#5ef2ff" } }
        ],
        surface: {
          xLabel: "Demand, GW", yLabel: "Gas, €/MWh", zLabel: "€/MWh", unit: "€/MWh", dec: 0,
          x: xs, y: ys, z: z, marker: { x: p.demand, y: p.gas }
        },
        notes: [
          "Illustrative Dutch stack: must-run RES, 0.5 GW nuclear, 4 GW coal, 9 GW CCGT, 3 GW OCGT, 1 GW peaker.",
          "CO₂ intensity of natural gas assumed 0.202 t/MWh_th; CCGT η = 55 %, OCGT η = 40 %."
        ]
      };
    }
  };

  /* ---------------- 2. Wind turbine power curve ---------------- */
  var wind = {
    id: "wind", firmId: "vattenfall", firm: "Vattenfall", sector: "Offshore wind",
    atlasNode: "ATL-GEN-WIND-OFFSHORE", atlasTitle: "Offshore wind energy conversion",
    title: "Offshore wind power curve & AEP",
    titleRu: "Кривая мощности ветротурбины и годовая выработка",
    family: "Parametric surface",
    tagline: "One turbine, a Weibull wind climate and the annual energy production of a wind farm.",
    summary: "The power curve converts wind speed into electrical power. Integrating it against a Weibull wind-speed distribution gives the capacity factor and the annual energy production.",
    math: "P(v) = P_r · (v³ − v_in³)/(v_r³ − v_in³)   ·   CF = ∫ (P(v)/P_r) · f_Weibull(v) dv",
    params: [
      { id: "A", label: "Weibull scale A", unit: "m/s", min: 6, max: 12, step: 0.1, value: 9.0, dec: 1 },
      { id: "k", label: "Weibull shape k", unit: "", min: 1.4, max: 3.6, step: 0.05, value: 2.1, dec: 2 },
      { id: "turbines", label: "Turbines", unit: "", min: 10, max: 300, step: 5, value: 80, dec: 0 },
      { id: "price", label: "Power price", unit: "€/MWh", min: 40, max: 140, step: 1, value: 75, dec: 0 }
    ],
    sources: [
      { label: "Vestas V150-4.2 MW power curve (public datasheet)", url: "https://www.vestas.com/en/products/v150-4-2-mw" },
      { label: "ECN / KNMI North Sea wind climate", url: "https://www.ecn.nl/" },
      { label: "ENTSO-E actual generation", url: "https://transparency.entsoe.eu/" }
    ],
    compute: function (p) {
      var RATED = 4.2, CUT_IN = 3, RATED_V = 11.5, CUT_OUT = 25;
      function power(v) {
        if (v < CUT_IN || v >= CUT_OUT) return 0;
        if (v >= RATED_V) return RATED;
        return RATED * (Math.pow(v, 3) - Math.pow(CUT_IN, 3)) / (Math.pow(RATED_V, 3) - Math.pow(CUT_IN, 3));
      }
      function weibull(v) { return (p.k / p.A) * Math.pow(v / p.A, p.k - 1) * Math.exp(-Math.pow(v / p.A, p.k)); }
      function cf(A, k) {
        var s = 0, dv = 0.1, savedA = p.A, savedK = p.k;
        p.A = A; p.k = k;
        for (var v = dv / 2; v < 30; v += dv) s += (power(v) / RATED) * weibull(v) * dv;
        p.A = savedA; p.k = savedK;
        return s;
      }

      var capacityFactor = cf(p.A, p.k);
      var aepMWh = capacityFactor * RATED * p.turbines * 8760;
      var aepGWh = aepMWh / 1000;
      var revenue = aepMWh * p.price / 1e6;
      var flh = capacityFactor * 8760;
      var co2 = aepMWh * 0.33 / 1000;

      var vx = linspace(0, 28, 57);
      var vy = vx.map(power);
      var wx = linspace(0, 25, 51);
      var wy = wx.map(weibull);

      var xs = linspace(6, 12, 34), ys = linspace(1.4, 3.6, 34), z = [];
      ys.forEach(function (k) { z.push(xs.map(function (A) { return cf(A, k) * 100; })); });

      return {
        indicators: [
          { label: "Capacity factor", value: capacityFactor * 100, unit: "%", dec: 1, tone: "accent" },
          { label: "Annual energy production", value: aepGWh, unit: "GWh", dec: 0 },
          { label: "Full-load hours", value: flh, unit: "h", dec: 0 },
          { label: "Revenue", value: revenue, unit: "M€/yr", dec: 1, tone: "green" },
          { label: "CO₂ avoided", value: co2, unit: "kt/yr", dec: 1 },
          { label: "Installed capacity", value: p.turbines * RATED, unit: "MW", dec: 0 }
        ],
        charts: [
          { title: "Turbine power curve", type: "line", xLabel: "Wind speed, m/s", yLabel: "MW",
            x: vx, series: [{ label: "P(v)", data: vy, color: "#5ef2ff", fill: true }],
            marker: { x: p.A, label: "A", color: "#ffb15c" } },
          { title: "Weibull wind distribution", type: "line", xLabel: "Wind speed, m/s", yLabel: "density",
            x: wx, series: [{ label: "f(v)", data: wy, color: "#a78bfa", fill: true }] }
        ],
        surface: {
          xLabel: "Weibull A, m/s", yLabel: "Weibull k", zLabel: "CF, %", unit: "%", dec: 0,
          x: xs, y: ys, z: z, marker: { x: p.A, y: p.k }
        },
        notes: [
          "Curve approximates a 4.2 MW class offshore turbine: cut-in 3 m/s, rated 11.5 m/s, cut-out 25 m/s.",
          "AEP is a first-order estimate; wake losses, availability and electrical losses are not included."
        ]
      };
    }
  };

  /* ---------------- 3. District heating degree-day model ---------------- */
  var heat = {
    id: "heat", firmId: "eneco", firm: "Eneco", sector: "District heating",
    atlasNode: "ATL-HEAT-DISTRICT", atlasTitle: "District heating networks",
    title: "District-heating demand model",
    titleRu: "Модель спроса на тепло в тепловой сети",
    family: "Degree-day model",
    tagline: "Heat loss, degree-days and the load-duration curve of a city heating network.",
    summary: "Building heat demand is proportional to the difference between indoor and outdoor temperature. Aggregating a typical year gives annual heat, peak load, degree-days and the load-duration curve.",
    math: "Q_day = UA · max(0, T_indoor − T_out) · 24 + Q_hw · 24   ·   HDD = Σ max(0, 18 − T_day)",
    params: [
      { id: "ua", label: "Network heat-loss coefficient", unit: "MW/K", min: 2, max: 14, step: 0.2, value: 8, dec: 1 },
      { id: "indoor", label: "Indoor temperature", unit: "°C", min: 18, max: 24, step: 0.5, value: 20, dec: 1 },
      { id: "hw", label: "Hot-water base load", unit: "MW", min: 0, max: 60, step: 5, value: 25, dec: 0 },
      { id: "design", label: "Design outdoor temp.", unit: "°C", min: -12, max: 0, step: 1, value: -7, dec: 0 },
      { id: "price", label: "Heat price", unit: "€/MWh", min: 30, max: 120, step: 1, value: 55, dec: 0 }
    ],
    sources: [
      { label: "KNMI climate normals, De Bilt 1991–2020", url: "https://www.knmi.nl/nederland-nu/klimatologie/gegevens" },
      { label: "Eneco district heating", url: "https://www.eneco.nl/duurzame-energie/warmte/" },
      { label: "Euroheat & Power statistics", url: "https://www.euroheat.org/" }
    ],
    compute: function (p) {
      var MDAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      var daily = [];
      for (var d = 0; d < 365; d++) {
        var seasonal = 10.6 - 7.6 * Math.cos(2 * Math.PI * (d - 15) / 365);
        var noise = 1.7 * Math.sin(d * 0.62) * Math.sin(d * 0.21 + 1.1) + 0.8 * Math.sin(d * 1.9 + 2.2);
        var t = seasonal + noise;
        var q = Math.max(0, p.ua * (p.indoor - t)) * 24 + p.hw * 24;
        daily.push({ t: t, q: q });
      }
      var annualMWh = daily.reduce(function (s, x) { return s + x.q; }, 0);
      var hdd = daily.reduce(function (s, x) { return s + Math.max(0, 18 - x.t); }, 0);
      var peak = p.ua * (p.indoor - p.design) + p.hw;
      var monthly = [], idx = 0;
      MDAYS.forEach(function (days, m) {
        var sum = 0;
        for (var i = 0; i < days; i++) sum += daily[idx++].q;
        monthly.push(sum);
      });
      var duration = daily.map(function (x) { return x.q; }).sort(function (a, b) { return b - a; });

      var gasM3 = annualMWh * 102 / 1e6;
      var co2 = annualMWh * 0.202 / 1000;
      var cost = annualMWh * p.price / 1e6;

      var xs = linspace(2, 14, 34), ys = linspace(18, 24, 34), z = [];
      ys.forEach(function (indoor) {
        var row = [];
        xs.forEach(function (ua) {
          var sum = 0;
          for (var i = 0; i < 365; i++) {
            var seasonal = 10.6 - 7.6 * Math.cos(2 * Math.PI * (i - 15) / 365);
            var noise = 1.7 * Math.sin(i * 0.62) * Math.sin(i * 0.21 + 1.1) + 0.8 * Math.sin(i * 1.9 + 2.2);
            var t = seasonal + noise;
            sum += Math.max(0, ua * (indoor - t)) * 24 + p.hw * 24;
          }
          row.push(sum / 1000);
        });
        z.push(row);
      });

      return {
        indicators: [
          { label: "Annual heat demand", value: annualMWh / 1000, unit: "GWh", dec: 1, tone: "accent" },
          { label: "Peak load", value: peak, unit: "MW", dec: 0, tone: "warm" },
          { label: "Heating degree-days", value: hdd, unit: "K·d", dec: 0 },
          { label: "Gas equivalent", value: gasM3, unit: "mln m³", dec: 1 },
          { label: "CO₂", value: co2, unit: "kt/yr", dec: 1 },
          { label: "Annual heat cost", value: cost, unit: "M€/yr", dec: 1, tone: "green" }
        ],
        charts: [
          { title: "Monthly heat demand", type: "bar", xLabel: "Month", yLabel: "GWh",
            x: MONTHS, series: [{ label: "Heat", data: monthly.map(function (x) { return x / 1000; }), color: "#ffb15c" }] },
          { title: "Load-duration curve", type: "line", xLabel: "Days, sorted", yLabel: "MW",
            x: linspace(1, 365, duration.length), series: [{ label: "Load", data: duration.map(function (q) { return q / 24; }), color: "#5ef2ff", fill: true }],
            marker: { x: 1, label: "peak", color: "#ff6b9d" } }
        ],
        surface: {
          xLabel: "UA, MW/K", yLabel: "Indoor, °C", zLabel: "GWh/yr", unit: "GWh", dec: 0,
          x: xs, y: ys, z: z, marker: { x: p.ua, y: p.indoor }
        },
        notes: [
          "Typical-year outdoor temperature reconstructed from De Bilt seasonal normals, not measured hourly data.",
          "Heat demand is a linear degree-day approximation; domestic hot water is modelled as a constant base load."
        ]
      };
    }
  };

  /* ---------------- 4. Electrolyser / LCOH ---------------- */
  var h2 = {
    id: "h2", firmId: "shell", firm: "Shell Nederland", sector: "Hydrogen",
    atlasNode: "ATL-H2-ELECTROLYSIS", atlasTitle: "Electrolysis and hydrogen production",
    title: "Electrolyser output & LCOH",
    titleRu: "Производство водорода и уровеньизованная стоимость",
    family: "Cost surface",
    tagline: "Electricity, CAPEX and load hours determine the levelised cost of hydrogen.",
    summary: "An electrolyser converts electricity into hydrogen at a specific consumption. Annualising CAPEX and adding OPEX and power gives the levelised cost per kilogram of hydrogen.",
    math: "LCOH = (CAPEX·CRF + OPEX + E·p_el) / m_H₂   ·   m_H₂ = E / c_specific",
    params: [
      { id: "cap", label: "Electrolyser capacity", unit: "MW", min: 20, max: 300, step: 10, value: 100, dec: 0 },
      { id: "flh", label: "Full-load hours", unit: "h/yr", min: 1000, max: 7000, step: 100, value: 4000, dec: 0 },
      { id: "price", label: "Electricity price", unit: "€/MWh", min: 20, max: 120, step: 1, value: 50, dec: 0 },
      { id: "capex", label: "CAPEX", unit: "€/kW", min: 400, max: 1800, step: 25, value: 1000, dec: 0 },
      { id: "kwh", label: "Specific consumption", unit: "kWh/kg", min: 45, max: 60, step: 0.5, value: 52, dec: 1 },
      { id: "wacc", label: "WACC", unit: "%", min: 3, max: 12, step: 0.5, value: 8, dec: 1 },
      { id: "life", label: "Lifetime", unit: "yr", min: 15, max: 30, step: 1, value: 20, dec: 0 },
      { id: "opex", label: "OPEX", unit: "% CAPEX", min: 1, max: 6, step: 0.5, value: 3, dec: 1 }
    ],
    sources: [
      { label: "IEA Global Hydrogen Review", url: "https://www.iea.org/reports/global-hydrogen-review-2023" },
      { label: "IRENA electrolyser cost data", url: "https://www.irena.org/Energy-Transition/Technology/Hydrogen" },
      { label: "HyCC / Shell hydrogen projects", url: "https://www.hycc.nl/" }
    ],
    compute: function (p) {
      function calc(price, capex) {
        var elecMWh = p.cap * p.flh;
        var h2kg = elecMWh * 1000 / p.kwh;
        var capexTotal = p.cap * 1000 * capex;
        var crf = p.wacc / 100 / (1 - Math.pow(1 + p.wacc / 100, -p.life));
        var annualCapex = capexTotal * crf;
        var annualOpex = capexTotal * p.opex / 100;
        var elecCost = elecMWh * price;
        var total = annualCapex + annualOpex + elecCost;
        return { elecMWh: elecMWh, h2kg: h2kg, capexTotal: capexTotal, annualCapex: annualCapex, annualOpex: annualOpex, elecCost: elecCost, total: total, lcoh: total / h2kg };
      }
      var c = calc(p.price, p.capex);
      var px = linspace(20, 120, 51), py = px.map(function (x) { return calc(x, p.capex).lcoh; });
      var breakdown = [c.annualCapex / c.h2kg, c.annualOpex / c.h2kg, c.elecCost / c.h2kg];
      var xs = linspace(20, 120, 34), ys = linspace(400, 1800, 34), z = [];
      ys.forEach(function (cx) { z.push(xs.map(function (pr) { return calc(pr, cx).lcoh; })); });

      return {
        indicators: [
          { label: "Levelised cost of H₂", value: c.lcoh, unit: "€/kg", dec: 2, tone: "accent" },
          { label: "Hydrogen output", value: c.h2kg / 1e6, unit: "kt/yr", dec: 2 },
          { label: "Electricity demand", value: c.elecMWh / 1000, unit: "GWh/yr", dec: 0 },
          { label: "Total CAPEX", value: c.capexTotal / 1e6, unit: "M€", dec: 0 },
          { label: "CO₂ avoided vs grey H₂", value: c.h2kg * 9.5 / 1e6, unit: "kt/yr", dec: 1, tone: "green" },
          { label: "Share of electricity in cost", value: c.elecCost / c.total * 100, unit: "%", dec: 0 }
        ],
        charts: [
          { title: "LCOH vs electricity price", type: "line", xLabel: "€/MWh", yLabel: "€/kg",
            x: px, series: [{ label: "LCOH", data: py, color: "#5ef2ff", fill: true }],
            marker: { x: p.price, label: "now", color: "#ffb15c" } },
          { title: "Cost breakdown", type: "bar", xLabel: "", yLabel: "€/kg",
            x: ["CAPEX", "OPEX", "Power"], series: [{ label: "€/kg", data: breakdown, color: "#a78bfa" }] }
        ],
        surface: {
          xLabel: "Power price, €/MWh", yLabel: "CAPEX, €/kW", zLabel: "LCOH, €/kg", unit: "€/kg", dec: 2,
          x: xs, y: ys, z: z, marker: { x: p.price, y: p.capex }
        },
        notes: [
          "Specific consumption of 52 kWh/kg corresponds to roughly 64 % lower heating value efficiency.",
          "CAPEX is overnight cost; stack replacement and degradation are not modelled explicitly."
        ]
      };
    }
  };

  /* ---------------- 5. PV output ---------------- */
  var pv = {
    id: "pv", firmId: "zonneplan", firm: "Zonneplan", sector: "Solar PV",
    atlasNode: "ATL-GEN-SOLAR-PV", atlasTitle: "Photovoltaic generation",
    title: "PV plant output & yield",
    titleRu: "Выработка солнечной электростанции",
    family: "Response surface",
    tagline: "Irradiance, cell temperature and performance ratio turn sunlight into kilowatt-hours.",
    summary: "PV power scales with irradiance and falls as the cell heats up. The model links irradiance and ambient temperature to instantaneous power, specific yield and annual production.",
    math: "P = P_stc · (G/1000) · (1 + γ·(T_cell − 25)) · PR   ·   T_cell = T_amb + (NOCT − 20)/800 · G",
    params: [
      { id: "size", label: "Installed capacity", unit: "MWp", min: 0.5, max: 50, step: 0.5, value: 10, dec: 1 },
      { id: "G", label: "Irradiance", unit: "W/m²", min: 0, max: 1000, step: 10, value: 800, dec: 0 },
      { id: "tamb", label: "Ambient temperature", unit: "°C", min: 0, max: 40, step: 0.5, value: 20, dec: 1 },
      { id: "pr", label: "Performance ratio", unit: "", min: 0.70, max: 0.95, step: 0.01, value: 0.86, dec: 2 },
      { id: "poa", label: "Annual in-plane irradiance", unit: "kWh/m²", min: 800, max: 1300, step: 10, value: 1050, dec: 0 },
      { id: "tempco", label: "Temp. coefficient", unit: "%/°C", min: -0.50, max: -0.20, step: 0.01, value: -0.35, dec: 2 }
    ],
    sources: [
      { label: "PVGIS irradiance database", url: "https://re.jrc.ec.europa.eu/pvg_tools/" },
      { label: "KNMI solar radiation", url: "https://www.knmi.nl/nederland-nu/klimatologie/gegevens" },
      { label: "IEC 60904 / module datasheets", url: "https://www.iec.ch/" }
    ],
    compute: function (p) {
      var gamma = p.tempco / 100;
      function cellTemp(G, tamb) { return tamb + (45 - 20) / 800 * G; }
      function power(G, tamb, size) {
        var tc = cellTemp(G, tamb);
        var f = 1 + gamma * (tc - 25);
        return Math.max(0, size * (G / 1000) * f * p.pr);
      }
      var instant = power(p.G, p.tamb, p.size);
      var annualMWh = p.size * p.poa * p.pr;
      var cf = annualMWh / (p.size * 8760) * 100;
      var specific = p.poa * p.pr;
      var co2 = annualMWh * 0.33 / 1000;

      var hx = linspace(0, 24, 49), hy = hx.map(function (h) {
        var g = (h > 6 && h < 18) ? 1000 * Math.sin(Math.PI * (h - 6) / 12) : 0;
        var ta = p.tamb + 5 * Math.sin(Math.PI * (h - 7) / 13);
        return power(g, ta, p.size);
      });
      var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      var w = [3.2, 5.0, 8.2, 11.6, 13.6, 14.0, 14.2, 12.6, 9.8, 6.4, 3.8, 2.6];
      var wsum = w.reduce(function (a, b) { return a + b; }, 0);
      var monthly = w.map(function (x) { return annualMWh * x / wsum / 1000; });

      var xs = linspace(0, 1000, 34), ys = linspace(0, 40, 34), z = [];
      ys.forEach(function (ta) { z.push(xs.map(function (g) { return power(g, ta, p.size); })); });

      return {
        indicators: [
          { label: "Instantaneous power", value: instant, unit: "MW", dec: 2, tone: "accent" },
          { label: "Annual yield", value: annualMWh / 1000, unit: "GWh", dec: 1 },
          { label: "Specific yield", value: specific, unit: "kWh/kWp", dec: 0, tone: "green" },
          { label: "Capacity factor", value: cf, unit: "%", dec: 1 },
          { label: "Cell temperature", value: cellTemp(p.G, p.tamb), unit: "°C", dec: 1, tone: "warm" },
          { label: "CO₂ avoided", value: co2, unit: "kt/yr", dec: 1 }
        ],
        charts: [
          { title: "Clear-sky daily profile", type: "line", xLabel: "Hour", yLabel: "MW",
            x: hx, series: [{ label: "P(h)", data: hy, color: "#ffb15c", fill: true }] },
          { title: "Monthly yield", type: "bar", xLabel: "Month", yLabel: "GWh",
            x: months, series: [{ label: "Yield", data: monthly, color: "#5ef2ff" }] }
        ],
        surface: {
          xLabel: "Irradiance, W/m²", yLabel: "Ambient, °C", zLabel: "MW", unit: "MW", dec: 2,
          x: xs, y: ys, z: z, marker: { x: p.G, y: p.tamb }
        },
        notes: [
          "NOCT model with NOCT = 45 °C; performance ratio bundles soiling, inverter and wiring losses.",
          "Annual yield uses in-plane irradiance, not a full hourly simulation."
        ]
      };
    }
  };

  var LIST = [merit, wind, heat, h2, pv];
  var BY_ID = {};
  LIST.forEach(function (m) { BY_ID[m.id] = m; });

  global.Models = { list: LIST, byId: BY_ID, helpers: { linspace: linspace, f: f, fk: fk, clamp: clamp } };
})(window);

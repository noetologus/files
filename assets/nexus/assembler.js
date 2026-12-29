/* U3VE Nexus assembler.
   Components -> symbols + local equations; connections -> potential equalities
   and bus flow terms; buses -> conservation equations; user fragments -> typed
   equations. The output is a flat, inspectable system; nothing is executed. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var DATA = Object.create(null);
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function sanitize(id) {
    var s = String(id == null ? "" : id).replace(/[^A-Za-z0-9_]/g, "_");
    if (!s || /^[0-9]/.test(s)) s = "c_" + s;
    return s;
  }
  function prov(source, kind, ref, extra) { return U.NexusIR.prov(source, kind, ref, extra); }
  function term(sign, id) { return (sign < 0 ? "-" : "+") + id; }
  function sumExpr(terms) {
    if (!terms.length) return "0";
    var s = terms[0].replace(/^\+/, "");
    for (var i = 1; i < terms.length; i++) s += terms[i];
    return s;
  }
  function uniq(list) { var seen = Object.create(null), out = []; list.forEach(function (x) { if (x && !seen[x]) { seen[x] = 1; out.push(x); } }); return out; }

  function setData(datasets) {
    DATA = Object.create(null);
    (datasets || []).forEach(function (d) {
      var xs = (d.x || []).map(function (v) {
        if (typeof v === "number") return v;
        var n = Number(v);
        return v !== "" && isFinite(n) ? n : Date.parse(v);
      });
      var series = (d.series || [])[0];
      var ys = series && series.data ? series.data.map(function (v) { return typeof v === "number" ? v : Number(v); }) : [];
      var pairs = [];
      for (var i = 0; i < xs.length && i < ys.length; i++) if (isNum(xs[i]) && isNum(ys[i])) pairs.push([xs[i], ys[i]]);
      pairs.sort(function (a, b) { return a[0] - b[0]; });
      DATA[d.id] = { x: pairs.map(function (p) { return p[0]; }), y: pairs.map(function (p) { return p[1]; }) };
    });
    if (global.Expr && global.Expr.FUNCS) {
      global.Expr.FUNCS.interp = function (name, x) {
        var table = DATA[String(name)];
        if (!table || !table.x.length || !isNum(x)) return NaN;
        if (x < table.x[0] || x > table.x[table.x.length - 1]) return NaN;
        var lo = 0, hi = table.x.length - 1;
        while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (table.x[mid] <= x) lo = mid; else hi = mid; }
        var span = table.x[hi] - table.x[lo];
        return span === 0 ? table.y[lo] : table.y[lo] + (table.y[hi] - table.y[lo]) * (x - table.x[lo]) / span;
      };
    }
  }

  function assemble(model) {
    model = U.NexusIR.normalize(model);
    setData(model.datasets);
    var sys = {
      schema: "u3ve.nexus.system/1.0", modelId: model.id, title: model.title,
      symbols: Object.create(null), equations: [], constraints: [], states: [],
      parameters: [], inputs: [], outputs: [], time: "t", datasets: model.datasets.slice(),
      options: Object.assign({}, model.options), diagnostics: [], provenance: model.provenance,
      componentMap: Object.create(null), connectedComponents: Object.create(null)
    };
    function diag(severity, code, message, extra) {
      sys.diagnostics.push(Object.assign({ severity: severity, code: code, message: message }, extra || {}));
    }
    model.connections.forEach(function (e) {
      if (e && e.from && e.to) { sys.connectedComponents[e.from.component] = 1; sys.connectedComponents[e.to.component] = 1; }
    });
    function addSym(id, s) {
      if (!id || sys.symbols[id]) return sys.symbols[id];
      var sym = Object.assign({
        id: id, name: id, label: s.label || id, role: s.role || "algebraic",
        unit: s.unit || "", quantity: s.quantity || "", value: s.value, min: s.min, max: s.max,
        initial: s.initial, source: s.source || "", component: s.component || "", port: s.port || "",
        description: s.description || "", of: s.of || null, equation: s.equation || null
      }, s);
      sys.symbols[id] = sym;
      if (sym.role === "parameter") sys.parameters.push(id);
      if (sym.role === "input") sys.inputs.push(id);
      if (sym.role === "output") sys.outputs.push(id);
      return sym;
    }
    function addEq(e) {
      if (!e || !e.lhs || !e.rhs) return;
      var id = e.id || ("eq" + (sys.equations.length + 1));
      var existing = sys.equations.filter(function (x) { return x.id === id; })[0];
      if (existing) {
        if (existing.lhs === e.lhs && existing.rhs === e.rhs) diag("warn", "equation.duplicate", "Duplicate equation ignored: " + id, { equation: id });
        else diag("error", "equation.duplicate", "Equation id reused with a different expression: " + id, { equation: id });
        return existing;
      }
      var out = Object.assign({
        id: id, lhs: e.lhs, rhs: e.rhs, kind: e.kind || "constitutive",
        unit: e.unit || "", origin: e.origin || "ontology",
        provenance: e.provenance || prov("ontology", e.kind || "equation", id),
        validity: e.validity || "", assumptions: e.assumptions || [],
        vars: [], derivative: e.derivative || null, state: e.state || null
      }, e);
      sys.equations.push(out);
      return out;
    }

    addSym("t", { role: "time", unit: "h", label: "Time", value: model.options.t0, source: "system" });
    addSym("dt", { role: "constant", unit: "h", label: "Time step", value: model.options.dt, source: "system" });

    var prefixes = Object.create(null), used = Object.create(null);
    model.components.forEach(function (c) {
      var base = sanitize(c.id), p = base, n = 2;
      while (used[p]) p = base + "_" + (n++);
      used[p] = 1; prefixes[c.id] = p;
      sys.componentMap[c.id] = { prefix: p, component: c, sym: Object.create(null) };
    });
    function S(c, local) { return prefixes[c.id] + "_" + local; }
    function mapSym(c, local, extra) {
      var rec = sys.componentMap[c.id];
      if (!rec.sym[local]) rec.sym[local] = S(c, local);
      return addSym(S(c, local), Object.assign({ component: c.id, source: "component:" + c.id }, extra || {}));
    }

    model.components.forEach(function (c) {
      var type = U.NexusOntology.types[c.type];
      if (!type) return;
      Object.keys(type.params || {}).forEach(function (k) {
        var p = type.params[k], v = c.params[k];
        addSym(S(c, k), {
          role: "parameter", unit: p.unit, quantity: k, label: p.label || k,
          value: typeof v === "number" ? v : p.value, min: p.min, max: p.max,
          component: c.id, source: "component:" + c.id + ".params." + k,
          description: p.description || ""
        });
      });
      (type.symbols || []).forEach(function (s) {
        var initial = null;
        if (s.role === "state" && s.initial && c.params[s.initial] != null) initial = c.params[s.initial];
        mapSym(c, s.id, {
          role: s.role, unit: s.unit, quantity: s.quantity, label: s.label || s.id,
          value: s.role === "state" ? initial : undefined, initial: initial,
          min: s.min, max: s.max, of: s.of ? S(c, s.of) : null,
          description: s.description || ""
        });
      });
      (type.outputs || []).forEach(function (o) {
        var id = S(c, o);
        if (sys.symbols[id] && sys.symbols[id].role !== "state") sys.symbols[id].role = "output";
        if (sys.outputs.indexOf(id) < 0) sys.outputs.push(id);
      });
    });

    var loadIds = [], elecHpIds = [], heatLoadIds = [], windIds = [], solarIds = [], battIds = [], gasIds = [], interIds = [], lineIds = [];
    model.components.forEach(function (c) {
      if (["Wind","Solar"].includes(c.type)) {
        var id = S(c, "p"), pmax = S(c, "p_max"), cf = S(c, "cf"), ds = String(c.params.dataset || "");
        addEq({ id: "eq_" + id, lhs: id, rhs: ds ? pmax + "*interp(\"" + ds + "\",t)" : pmax + "*" + cf, kind: "constitutive", origin: "component", provenance: prov("ontology", "constitutive", c.type + "." + c.id), assumptions: ds ? ["dataset:" + ds] : ["constant capacity factor"] });
        if (c.type === "Wind") windIds.push(id); else solarIds.push(id);
      } else if (c.type === "Load") {
        var id2 = S(c, "p"), share = S(c, "share"), fixed = S(c, "fixed"), ds2 = String(c.params.dataset || "");
        addEq({ id: "eq_" + id2, lhs: id2, rhs: ds2 ? share + "*interp(\"" + ds2 + "\",t)" : fixed, kind: "constitutive", origin: "component", provenance: prov("ontology", "demand", c.id) });
        loadIds.push(id2);
      } else if (c.type === "HeatLoad") {
        var id3 = S(c, "q"), ds3 = String(c.params.dataset || "");
        addEq({ id: "eq_" + id3, lhs: id3, rhs: ds3 ? "interp(\"" + ds3 + "\",t)" : S(c, "fixed"), kind: "constitutive", origin: "component", provenance: prov("ontology", "heat-demand", c.id) });
        heatLoadIds.push(id3);
      } else if (c.type === "HeatPump") {
        var q = S(c, "q"), pp = S(c, "p"), cop = S(c, "cop");
        addEq({ id: "eq_" + q, lhs: q, rhs: cop + "*" + pp, kind: "constitutive", origin: "component", provenance: prov("ontology", "conversion", c.id), assumptions: ["constant COP"] });
        elecHpIds.push(pp);
      } else if (c.type === "Gas") {
        gasIds.push(S(c, "p"));
        var fp = S(c, "f"), eta = S(c, "eta"), co2 = S(c, "co2"), co2p = S(c, "co2_intensity");
        addEq({ id: "eq_" + fp, lhs: fp, rhs: S(c, "p") + "/" + eta, kind: "constitutive", origin: "component", provenance: prov("ontology", "efficiency", c.id) });
        addEq({ id: "eq_" + co2, lhs: co2, rhs: fp + "*" + co2p, kind: "constitutive", origin: "component", provenance: prov("ontology", "emissions", c.id) });
      } else if (c.type === "Battery") {
        battIds.push(S(c, "p"));
        var soc = S(c, "soc"), dsoc = S(c, "d_soc"), cap = S(c, "capacity"), etaC = S(c, "eta_c"), etaD = S(c, "eta_d");
        addEq({ id: "eq_" + dsoc, lhs: dsoc, rhs: "if(" + S(c, "p") + ">=0,-" + S(c, "p") + "/(" + cap + "*" + etaD + "),-" + S(c, "p") + "*" + etaC + "/" + cap + ")", kind: "differential", origin: "component", derivative: dsoc, state: soc, provenance: prov("ontology", "storage-ode", c.id), assumptions: ["backward Euler integration"] });
        var st = sys.symbols[soc];
        if (st) { st.initial = c.params.soc0; st.value = c.params.soc0; }
        sys.states.push({ id: soc, derivative: dsoc, initial: c.params.soc0, initialSymbol: S(c, "soc0"), component: c.id, min: 0, max: 1, unit: "p.u." });
      } else if (c.type === "Line") {
        lineIds.push(c.id);
        var pa = S(c, "p_a"), pb = S(c, "p_b"), ta = S(c, "theta_a"), tb = S(c, "theta_b"), b = S(c, "b");
        addEq({ id: "eq_" + pa, lhs: pa, rhs: b + "*(" + ta + "-" + tb + ")", kind: "constitutive", origin: "connection", provenance: prov("ontology", "dc-power-flow", c.id), assumptions: ["linear DC-like flow"] });
        addEq({ id: "eq_" + pb, lhs: pb, rhs: "-" + pa, kind: "constitutive", origin: "connection", provenance: prov("ontology", "line-conservation", c.id) });
      } else if (c.type === "Interconnector") {
        interIds.push(S(c, "p"));
      }
    });

    var busFlows = Object.create(null);
    var connectedFlows = Object.create(null);
    function addFlow(bus, flow, sign) {
      connectedFlows[flow] = 1;
      if (!busFlows[bus.id]) busFlows[bus.id] = [];
      busFlows[bus.id].push({ flow: flow, sign: sign });
    }
    model.connections.forEach(function (e) {
      var a = model.components.filter(function (c) { return c.id === e.from.component; })[0];
      var b = model.components.filter(function (c) { return c.id === e.to.component; })[0];
      if (!a || !b) return;
      var pa = U.NexusOntology.portOf(a, e.from.port), pb = U.NexusOntology.portOf(b, e.to.port);
      if (!pa || !pb) return;
      var bus = null, dev = null, busPort = null, devPort = null;
      if (pa.kind === "bus" && pb.kind !== "bus") { bus = a; busPort = pa; dev = b; devPort = pb; }
      else if (pb.kind === "bus" && pa.kind !== "bus") { bus = b; busPort = pb; dev = a; devPort = pa; }
      else { diag("error", "connection.no-bus", "Connection " + e.id + " must have exactly one bus port.", { connection: e.id }); return; }
      var flow = devPort.flow ? S(dev, devPort.flow) : "";
      if (!flow || !sys.symbols[flow]) { diag("error", "connection.flow", "Port " + dev.id + "." + devPort.id + " has no flow symbol.", { connection: e.id }); return; }
      addFlow(bus, flow, devPort.sign == null ? 1 : devPort.sign);
      if (busPort.potential && devPort.potential) {
        var bp = S(bus, busPort.potential), dp = S(dev, devPort.potential);
        if (sys.symbols[bp] && sys.symbols[dp]) addEq({ id: "eq_" + e.id, lhs: bp, rhs: dp, kind: "connection", origin: "connection", provenance: e.provenance, assumptions: ["ideal connection"] });
      }
    });

    var buses = model.components.filter(function (c) { return c.type === "Bus"; });
    var heatBuses = model.components.filter(function (c) { return c.type === "HeatBus"; });
    var fuelBuses = model.components.filter(function (c) { return c.type === "FuelBus"; });
    var slack = buses.filter(function (c) { return Number(c.params.slack) >= 0.5; })[0] || null;
    if (buses.length && !slack) {
      slack = buses[0];
      diag("warn", "network.slack", "No bus is marked as slack; " + slack.id + " is used as the reference.");
    }
    buses.forEach(function (bus) {
      var flows = busFlows[bus.id] || [];
      if (!flows.length) { diag("warn", "bus.empty", "Electrical bus " + bus.id + " has no connected flows."); return; }
      if (bus === slack) {
        addEq({ id: "eq_slack_" + bus.id, lhs: S(bus, "theta"), rhs: "0", kind: "reference", origin: "network", provenance: prov("ontology", "reference-angle", bus.id), assumptions: ["slack angle = 0"] });
        return;
      }
      addEq({ id: "eq_balance_" + bus.id, lhs: sumExpr(flows.map(function (f) { return term(f.sign, f.flow); })), rhs: "0", kind: "balance", origin: "network", provenance: prov("ontology", "kirchhoff-current", bus.id), assumptions: ["ideal electrical bus"] });
    });
    if (buses.length) {
      var all = [];
      buses.forEach(function (bus) { (busFlows[bus.id] || []).forEach(function (f) { all.push(f); }); });
      if (all.length) addEq({ id: "eq_balance_total", lhs: sumExpr(all.map(function (f) { return term(f.sign, f.flow); })), rhs: "0", kind: "balance", origin: "network", provenance: prov("ontology", "system-power-balance", "electrical"), assumptions: ["sum of bus balances"] });
    }
    heatBuses.forEach(function (bus) {
      var flows = busFlows[bus.id] || [];
      if (!flows.length) { diag("warn", "bus.empty", "Heat bus " + bus.id + " has no connected flows."); return; }
      addEq({ id: "eq_balance_" + bus.id, lhs: sumExpr(flows.map(function (f) { return term(f.sign, f.flow); })), rhs: "0", kind: "balance", origin: "network", provenance: prov("ontology", "heat-balance", bus.id) });
    });
    fuelBuses.forEach(function (bus) {
      var flows = busFlows[bus.id] || [];
      if (!flows.length) { diag("warn", "bus.empty", "Fuel bus " + bus.id + " has no connected flows."); return; }
      addEq({ id: "eq_balance_" + bus.id, lhs: sumExpr(flows.map(function (f) { return term(f.sign, f.flow); })), rhs: "0", kind: "balance", origin: "network", provenance: prov("ontology", "fuel-balance", bus.id) });
    });

    function connectedOnly(ids) { return ids.filter(function (id) { return connectedFlows[id]; }); }
    var demandExpr = connectedOnly(loadIds.concat(elecHpIds)).join("+") || "0";
    var renewExpr = connectedOnly(windIds.concat(solarIds)).join("+") || "0";
    var netExpr = "(" + demandExpr + ")-(" + renewExpr + ")";
    var battSum = connectedOnly(battIds).join("+") || "0";
    model.components.forEach(function (c) {
      if (c.type === "Battery") {
        var bp = S(c, "p"), pmax = S(c, "p_max"), policy = S(c, "policy");
        if (!connectedFlows[bp]) return;
        var soc = S(c, "soc"), cap = S(c, "capacity"), etaC = S(c, "eta_c"), etaD = S(c, "eta_d");
        var dis = "min(" + pmax + ",max(0,(" + soc + "-0.1)*" + cap + "*" + etaD + "/dt))";
        var chg = "min(" + pmax + ",max(0,(0.95-" + soc + ")*" + cap + "/(" + etaC + "*dt)))";
        addEq({ id: "eq_policy_" + bp, lhs: bp, rhs: "if(" + netExpr + ">0,min((" + netExpr + ")*" + policy + "," + dis + "),max((" + netExpr + ")*" + policy + ",-" + chg + "))", kind: "policy", origin: "scenario", provenance: prov("scenario", "battery-policy", c.id), assumptions: ["battery covers a fixed share of net load", "SOC-aware power limits", "no foresight"] });
      } else if (c.type === "Gas") {
        var gp = S(c, "p"), gmax = S(c, "p_max");
        if (!connectedFlows[gp]) return;
        addEq({ id: "eq_policy_" + gp, lhs: gp, rhs: "clamp(" + netExpr + "-(" + battSum + "),0," + gmax + ")", kind: "policy", origin: "scenario", provenance: prov("scenario", "gas-merit-order", c.id), assumptions: ["gas fills residual load after renewables and battery", "single gas block"] });
      }
    });
    if (interIds.length > 1) diag("warn", "interconnector.multiple", "More than one interconnector is free; the total balance cannot identify all of them.");
    if (!interIds.length && buses.length) diag("warn", "interconnector.missing", "No interconnector/slack flow component: the total balance may overdetermine the system.");

    model.fragments.forEach(function (f) {
      if (f.enabled === false) return;
      var lhs = f.lhs, rhs = f.rhs;
      if (f.kind === "parameter") {
        if (!/^[A-Za-z_]\w*$/.test(lhs)) {
          diag("error", "fragment.parameter", "Parameter fragment needs a plain identifier: " + lhs, { fragment: f.id });
          return;
        }
        var pv = Number(rhs);
        if (!isFinite(pv)) {
          diag("error", "fragment.parameter", "Parameter " + lhs + " needs a numeric value, got " + rhs, { fragment: f.id });
          return;
        }
        addSym(lhs, { role: "parameter", unit: f.unit, quantity: f.quantity, label: f.label || lhs,
          value: pv, component: "user", source: f.provenance.source || "user" });
        return;
      }
      if (/^[A-Za-z_]\w*$/.test(lhs) && !sys.symbols[lhs]) addSym(lhs, { role: "algebraic", unit: f.unit, quantity: f.quantity, label: lhs, component: "user", source: f.provenance.source || "user" });
      addEq({ id: f.id, lhs: lhs, rhs: rhs, kind: f.kind || "constitutive", origin: "user", unit: f.unit,
        literalUnits: f.literalUnits || [], provenance: f.provenance, validity: f.validity, assumptions: f.assumptions, userFragment: true });
    });

    function addConstraint(id, lhs, op, rhs, provenance, message) {
      sys.constraints.push({ id: id, lhs: lhs, op: op, rhs: rhs, provenance: provenance, message: message || "" });
    }
    model.components.forEach(function (c) {
      if (c.type === "Battery") {
        var soc = S(c, "soc"), bp = S(c, "p"), pmax = S(c, "p_max");
        addConstraint("c_" + soc + "_lo", soc, ">=", "0.05", prov("ontology", "constraint", c.id), "SOC lower reserve");
        addConstraint("c_" + soc + "_hi", soc, "<=", "0.95", prov("ontology", "constraint", c.id), "SOC upper reserve");
        addConstraint("c_" + bp + "_lo", bp, ">=", "-" + pmax, prov("ontology", "constraint", c.id), "charge power limit");
        addConstraint("c_" + bp + "_hi", bp, "<=", pmax, prov("ontology", "constraint", c.id), "discharge power limit");
      } else if (c.type === "Gas") {
        addConstraint("c_" + S(c, "p") + "_hi", S(c, "p"), "<=", S(c, "p_max"), prov("ontology", "constraint", c.id), "gas capacity");
        addConstraint("c_" + S(c, "p") + "_lo", S(c, "p"), ">=", "0", prov("ontology", "constraint", c.id), "gas minimum");
      } else if (c.type === "Interconnector") {
        addConstraint("c_" + S(c, "p") + "_hi", S(c, "p"), "<=", S(c, "capacity"), prov("ontology", "constraint", c.id), "import capacity");
        addConstraint("c_" + S(c, "p") + "_lo", S(c, "p"), ">=", "-" + S(c, "capacity"), prov("ontology", "constraint", c.id), "export capacity");
      } else if (c.type === "Line") {
        addConstraint("c_" + S(c, "p_a") + "_hi", S(c, "p_a"), "<=", S(c, "capacity"), prov("ontology", "constraint", c.id), "line capacity");
        addConstraint("c_" + S(c, "p_a") + "_lo", S(c, "p_a"), ">=", "-" + S(c, "capacity"), prov("ontology", "constraint", c.id), "line reverse capacity");
      }
    });

    function unitDiagnosticCode(dc) {
      if (/^unknown symbol/.test(dc.reason || "")) return "expr.unknown";
      if (/^unknown unit/.test(dc.reason || "")) return "unit.unknown";
      if (/^dimension mismatch/.test(dc.reason || "")) return "unit.mismatch";
      return "unit.check";
    }
    sys.equations.forEach(function (e) {
      var l = global.Expr ? global.Expr.tryCompile(e.lhs) : null;
      var r = global.Expr ? global.Expr.tryCompile(e.rhs) : null;
      if (l && l.ok) e.lhsAst = l.ast; else diag("error", "expr.lhs", "Equation " + e.id + " left side: " + (l ? l.error : "Expr missing"), { equation: e.id });
      if (r && r.ok) e.rhsAst = r.ast; else diag("error", "expr.rhs", "Equation " + e.id + " right side: " + (r ? r.error : "Expr missing"), { equation: e.id });
      var vars = [];
      if (l && l.ok) vars = vars.concat(global.Expr.varsOf(l.ast));
      if (r && r.ok) vars = vars.concat(global.Expr.varsOf(r.ast));
      e.vars = uniq(vars).filter(function (v) { return !!sys.symbols[v]; });
      /* `P_test [kW] = 5000` is a declared value: the literal carries the
         left-side scale. Only a compound right side can be a dimension clash. */
      var literalValue = /^[-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?$/.test(String(e.rhs).trim());
      var dc = literalValue && e.unit ? { ok: true, literal: true } : U.NexusUnits.checkEquation(e.lhs, e.rhs, sys.symbols);
      e.unitCheck = dc;
      if (!dc.ok) diag("error", unitDiagnosticCode(dc), "Equation " + e.id + ": " + dc.reason, { equation: e.id, lhs: e.lhs, rhs: e.rhs });
      else if (dc.unknown) diag("info", "unit.unknown", "Equation " + e.id + " has a data-dependent unit; checked at runtime.", { equation: e.id });
    });
    sys.constraints.forEach(function (c) {
      var dc = U.NexusUnits.checkEquation(c.lhs, c.rhs, sys.symbols);
      c.unitCheck = dc;
      if (!dc.ok) diag("error", unitDiagnosticCode(dc), "Constraint " + c.id + ": " + dc.reason, { constraint: c.id });
    });

    var datasetIds = Object.create(null); model.datasets.forEach(function (d) { datasetIds[d.id] = 1; });
    var refs = [];
    sys.equations.forEach(function (e) {
      var re = /interp\s*\(\s*["']([^"']+)["']/g, m;
      while ((m = re.exec(e.rhs))) refs.push({ name: m[1], equation: e.id });
    });
    refs.forEach(function (r) {
      if (!datasetIds[r.name]) diag("error", "dataset.missing", "Equation " + r.equation + " references missing dataset '" + r.name + "'.", { equation: r.equation, dataset: r.name });
    });
    sys.equations.forEach(function (e) {
      if (!e.provenance || !e.provenance.source) diag("warn", "provenance.missing", "Equation " + e.id + " has no provenance.", { equation: e.id });
    });
    sys.stats = {
      components: model.components.length, connections: model.connections.length,
      equations: sys.equations.length, symbols: Object.keys(sys.symbols).length,
      states: sys.states.length, parameters: sys.parameters.length,
      outputs: sys.outputs.length, constraints: sys.constraints.length,
      datasets: model.datasets.length, errors: sys.diagnostics.filter(function (d) { return d.severity === "error"; }).length
    };
    return sys;
  }

  U.NexusAssembler = { assemble: assemble, setData: setData, data: function () { return DATA; } };
})(window);

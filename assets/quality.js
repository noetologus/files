/* Deterministic build-quality analyzer (v31 §4.2).
   Pure: no DOM, no clock, no network. It reads a materialized Nexus model plus
   optional context (datasets, interface, structure) and returns findings whose
   `suggestedOps` are ordinary journal ops, so the apply flow can sandbox them
   through the same gates a human edit goes through. The LLM layer may propose
   candidates, but only these ops are ever appended. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function arr(v) { return Array.isArray(v) ? v : []; }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function portOf(component, portId) {
    return component && U.NexusOntology ? U.NexusOntology.portOf(component, portId) : null;
  }
  function src() { return { module: "quality", actor: "human" }; }
  function finding(code, cls, severity, target, why, unlock, ops, extra) {
    return Object.assign({ code: code, class: cls, severity: severity, target: target, why: why, unlock: unlock,
      suggestedOps: arr(ops), evidenceRequired: false, confidence: 1 }, extra || {});
  }
  function connOp(conn, extra) {
    return Object.assign({ op: "add", kind: "connection", payload: clone(conn), source: src() }, extra || {});
  }

  function ruleFlowWithoutBus(model) {
    var out = [];
    arr(model.connections).forEach(function (c) {
      var a = comp(model, c.from && c.from.component), b = comp(model, c.to && c.to.component);
      var pa = portOf(a, c.from && c.from.port), pb = portOf(b, c.to && c.to.port);
      if (!pa || !pb || pa.kind !== "flow" || pb.kind !== "flow") return;
      var busId = "Bus-q" + (out.length + 1);
      out.push(finding("RW-01", "rewiring", "warn", "conn:" + c.id,
        "two flow ports meet without a bus, so the balance has no node",
        "insert a bus of the same domain and connect both ports to it",
        [
          { op: "add", kind: "component", payload: { id: busId, type: "Bus", label: "Bus for " + c.id }, source: src() },
          connOp({ id: "conn-q" + (out.length + 1) + "a", from: c.from, to: { component: busId, port: "bus" }, domain: pa.domain, kind: "flow", params: {} }),
          connOp({ id: "conn-q" + (out.length + 1) + "b", from: { component: busId, port: "bus" }, to: c.to, domain: pa.domain, kind: "flow", params: {} }),
          { op: "remove", target: "conn:" + c.id, source: src() }
        ]));
    });
    return out;
  }

  function ruleDomainMismatch(model) {
    var out = [];
    arr(model.connections).forEach(function (c) {
      var pa = portOf(comp(model, c.from && c.from.component), c.from && c.from.port);
      var pb = portOf(comp(model, c.to && c.to.component), c.to && c.to.port);
      if (!pa || !pb || pa.domain === pb.domain) return;
      out.push(finding("RW-02", "rewiring", "error", "conn:" + c.id,
        "the connection crosses domains (" + pa.domain + " → " + pb.domain + ")",
        "connect ports of one domain or insert a converter; no op is suggested",
        []));
    });
    return out;
  }

  function ruleParallelDuplicates(model) {
    var out = [], seen = Object.create(null);
    arr(model.connections).forEach(function (c) {
      var key = [c.from && c.from.component, c.from && c.from.port, c.to && c.to.component, c.to && c.to.port].sort().join("|");
      if (!seen[key]) { seen[key] = c.id; return; }
      out.push(finding("RW-03", "rewiring", "warn", "conn:" + c.id,
        "duplicate parallel connection to conn:" + seen[key],
        "remove the redundant connection",
        [{ op: "remove", target: "conn:" + c.id, source: src() }]));
    });
    return out;
  }

  function ruleInterfaceUnused(model, iface) {
    var out = [];
    arr(iface).forEach(function (port) {
      var target = String(port.mapsTo || "");
      var m = /^comp:([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(target);
      var ok = m && portOf(comp(model, m[1]), m[2]);
      if (ok) return;
      out.push(finding("RW-05", "rewiring", "warn", "iface:" + port.id,
        "the interface port does not resolve to a component port (" + (target || "no mapsTo") + ")",
        "connect the interface port to a real port or remove it",
        [{ op: "iface", action: "remove", payload: { port: { id: port.id } }, source: src() }]));
    });
    return out;
  }

  function ruleLonelyBus(model) {
    var out = [];
    arr(model.components).filter(function (c) { return c.type === "Bus"; }).forEach(function (bus) {
      var links = arr(model.connections).filter(function (c) {
        return (c.from && c.from.component === bus.id) || (c.to && c.to.component === bus.id);
      });
      if (links.length !== 1) return;
      out.push(finding("RW-06", "rewiring", "info", "comp:" + bus.id,
        "the bus balances a single flow port, so it cannot close a balance",
        "connect the counterpart flow port or remove the bus",
        []));
    });
    return out;
  }

  /* v32.3 R-8.3: an isolated component — a node with no connection at all — is
     dead weight in the ontology: it cannot take part in any balance. Reported
     as info (removing it is the only action; a single-port bus with one link is
     RW-06, a different shape). */
  function ruleIsolatedComponent(model) {
    var out = [];
    var linked = Object.create(null);
    arr(model.connections).forEach(function (c) {
      if (c.from && c.from.component) linked[c.from.component] = 1;
      if (c.to && c.to.component) linked[c.to.component] = 1;
    });
    arr(model.components).forEach(function (c) {
      if (linked[c.id]) return;
      out.push(finding("RW-07", "rewiring", "info", "comp:" + c.id,
        "the component is isolated: no connection touches " + c.id,
        "connect it to a bus of its domain or remove it",
        [{ op: "remove", target: "comp:" + c.id, source: src() }]));
    });
    return out;
  }

  function ruleRefineConnection(model, datasets) {
    var out = [];
    var hasData = Object.keys(datasets || {}).length > 0;
    if (!hasData) return out;
    arr(model.connections).forEach(function (c) {
      if (c.params && Object.keys(c.params).length) return;
      var hash = Object.keys(datasets)[0];
      out.push(finding("RF-01", "refine", "info", "conn:" + c.id,
        "the connection is still an L0 identity, while a dataset is attached",
        "refine the connection model (line impedance, converter efficiency) with evidence",
        [{ op: "refine", target: "conn:" + c.id, fidelity: "L2", evidence: { datasetHash: hash, source: "quality" }, payload: { value: { fidelity: "L2" } }, source: src() }],
        { evidenceRequired: true }));
    });
    return out;
  }

  function ruleUnits(model) {
    var out = [];
    arr(model.fragments).forEach(function (f) {
      if (f.unit && f.unit !== "?" && f.unit !== "1") return;
      out.push(finding("RF-03", "refine", "warn", "eq:" + f.id,
        "the equation has no unit, so its balance cannot be checked",
        "declare the unit from data or from the text brief",
        []));
    });
    return out;
  }

  function ruleStructure(structure) {
    var out = [];
    if (!structure) return out;
    if (Number(structure.under) > 0) {
      out.push(finding("ST-01", "structure", "error", "structure",
        structure.under + " degree(s) of freedom remain", "declare decision variables or add a constraint", []));
    }
    if (Number(structure.over) > 0) {
      out.push(finding("ST-03", "structure", "warn", "structure",
        structure.over + " redundant equation(s)", "relax or remove the redundant equation", []));
    }
    arr(structure.scc).forEach(function (block) {
      if (!block || !block.length || block.length < 2) return;
      out.push(finding("ST-02", "structure", "warn", "scc:" + block.join("+"),
        "algebraic loop between " + block.join(", "), "break the loop with an integrator or a delay", []));
    });
    return out;
  }

  function comp(model, id) {
    return arr(model.components).filter(function (c) { return c.id === id; })[0] || null;
  }

  function analyze(model, opts) {
    opts = opts || {};
    model = model || { components: [], connections: [], fragments: [] };
    var findings = []
      .concat(ruleFlowWithoutBus(model))
      .concat(ruleDomainMismatch(model))
      .concat(ruleParallelDuplicates(model))
      .concat(ruleInterfaceUnused(model, opts.interface || []))
      .concat(ruleLonelyBus(model))
      .concat(ruleIsolatedComponent(model))
      .concat(ruleRefineConnection(model, opts.datasets))
      .concat(ruleUnits(model))
      .concat(ruleStructure(opts.structure));
    findings.sort(function (a, b) {
      return a.code === b.code ? String(a.target).localeCompare(String(b.target)) : a.code.localeCompare(b.code);
    });
    var byCode = {};
    findings.forEach(function (f) { byCode[f.code] = (byCode[f.code] || 0) + 1; });
    return {
      schema: "u3ve.quality-findings/1.0",
      findings: findings,
      summary: { total: findings.length, byCode: byCode,
        blocking: findings.filter(function (f) { return f.severity === "error"; }).length,
        actionable: findings.filter(function (f) { return f.suggestedOps.length > 0; }).length }
    };
  }

  U.Quality = { analyze: analyze, RULES: ["RW-01", "RW-02", "RW-03", "RW-05", "RW-06", "RW-07", "RF-01", "RF-03", "ST-01", "ST-02", "ST-03"] };
})(typeof window !== "undefined" ? window : globalThis);

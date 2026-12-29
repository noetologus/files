/* U3VE Nexus typed model IR.
   A NexusModel is a graph of typed components, typed connections, datasets and
   user fragments. Normalisation is defensive: bad components/ports are dropped
   with diagnostics instead of reaching the solver. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var SCHEMA = "u3ve.nexus/1.0";
  var MAX_COMPONENTS = 120, MAX_CONNECTIONS = 240, MAX_FRAGMENTS = 400, MAX_DATASETS = 80;

  function uid(prefix) { return prefix + "-" + Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e6).toString(36); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function prov(source, kind, ref, extra) {
    return Object.assign({ source: source || "user", kind: kind || "fragment", ref: ref || "", confidence: 1 }, extra || {});
  }
  function empty(opts) {
    return normalize({
      schema: SCHEMA, id: opts && opts.id || uid("nexus"),
      title: opts && opts.title || "Untitled energy model",
      description: opts && opts.description || "A typed energy model assembled from ontology fragments.",
      domain: "energy-nl",
      components: [], connections: [], fragments: [], datasets: [],
      options: Object.assign({ t0: 0, t1: 24, dt: 1, maxIterations: 40, tolerance: 1e-7, solver: "be" }, opts && opts.options || {})
    });
  }
  function normalize(input) {
    input = input || {};
    var out = {
      schema: SCHEMA, id: input.id || uid("nexus"), title: input.title || "Energy model",
      description: input.description || "", domain: input.domain || "energy-nl",
      components: [], connections: [], fragments: [], datasets: [],
      options: Object.assign({ t0: 0, t1: 24, dt: 1, maxIterations: 40, tolerance: 1e-7, solver: "be" }, input.options || {}),
      provenance: input.provenance || prov("user", "model", "nexus"),
      diagnostics: []
    };
    var ids = Object.create(null);
    (Array.isArray(input.components) ? input.components : []).slice(0, MAX_COMPONENTS).forEach(function (c) {
      if (!c || !c.id || !c.type) return;
      if (ids[c.id]) { out.diagnostics.push({ severity: "error", code: "component.duplicate", message: "Duplicate component id: " + c.id }); return; }
      var type = U.NexusOntology && U.NexusOntology.types[c.type];
      if (!type) { out.diagnostics.push({ severity: "error", code: "component.type", message: "Unknown component type: " + c.type }); return; }
      ids[c.id] = 1;
      out.components.push({
        id: String(c.id), type: String(c.type), label: c.label || type.label,
        x: isFinite(c.x) ? c.x : 80, y: isFinite(c.y) ? c.y : 80,
        params: Object.assign(U.NexusOntology.defaults(c.type), c.params || {}),
        provenance: c.provenance || prov("ontology", "component", c.type)
      });
    });
    var cids = Object.create(null); out.components.forEach(function (c) { cids[c.id] = c; });
    var seenConnections = Object.create(null);
    (Array.isArray(input.connections) ? input.connections : []).slice(0, MAX_CONNECTIONS).forEach(function (e) {
      if (!e || !e.from || !e.to) return;
      if (e.from.component === e.to.component && e.from.port === e.to.port) {
        out.diagnostics.push({ severity: "error", code: "connection.self", message: "A port cannot connect to itself." }); return;
      }
      var ckey = [String(e.from.component), String(e.from.port), String(e.to.component), String(e.to.port)].join("|");
      var rkey = [String(e.to.component), String(e.to.port), String(e.from.component), String(e.from.port)].join("|");
      if (seenConnections[ckey] || seenConnections[rkey]) {
        out.diagnostics.push({ severity: "error", code: "connection.duplicate", message: "Duplicate connection." }); return;
      }
      seenConnections[ckey] = 1;
      var a = cids[e.from.component], b = cids[e.to.component];
      if (!a || !b) { out.diagnostics.push({ severity: "error", code: "connection.component", message: "Connection references a missing component." }); return; }
      var pa = U.NexusOntology.portOf(a, e.from.port), pb = U.NexusOntology.portOf(b, e.to.port);
      if (!pa || !pb) { out.diagnostics.push({ severity: "error", code: "connection.port", message: "Connection references a missing port." }); return; }
      if (pa.domain !== pb.domain) { out.diagnostics.push({ severity: "error", code: "connection.domain", message: "Cannot connect " + pa.domain + " to " + pb.domain + "." }); return; }
      if (pa.kind === "bus" && pb.kind === "bus") { out.diagnostics.push({ severity: "error", code: "connection.bus", message: "A bus cannot be connected directly to another bus." }); return; }
      out.connections.push({
        id: e.id || uid("conn"), from: { component: String(e.from.component), port: String(e.from.port) },
        to: { component: String(e.to.component), port: String(e.to.port) }, domain: pa.domain,
        kind: e.kind || (pa.kind === "line" || pb.kind === "line" ? "line" : "flow"),
        params: Object.assign({}, e.params || {}),
        provenance: e.provenance || prov("user", "connection", pa.domain)
      });
    });
    (Array.isArray(input.fragments) ? input.fragments : []).slice(0, MAX_FRAGMENTS).forEach(function (f) {
      if (!f) return;
      var lhs = String(f.lhs || f.left || "").trim(), rhs = String(f.rhs || f.right || f.expr || "").trim();
      if (!lhs || !rhs) return;
      out.fragments.push({
        id: f.id || uid("frag"), kind: f.kind || "constitutive", name: f.name || f.id || "fragment",
        lhs: lhs, rhs: rhs, unit: f.unit || "", quantity: f.quantity || "",
        validity: f.validity || "", assumptions: Array.isArray(f.assumptions) ? f.assumptions.slice() : [],
        enabled: f.enabled !== false, provenance: f.provenance || prov("user", "fragment", f.name || "fragment"),
        confidence: f.confidence == null ? 1 : f.confidence, tags: f.tags || [],
        /* v32.5 §4.1: literal bracket units (`100 [MW] + 25 [degC]`) must survive
           normalization so the gate can refuse a mixed-dimension sum. */
        literalUnits: Array.isArray(f.literalUnits) ? f.literalUnits.slice() : []
      });
    });
    (Array.isArray(input.datasets) ? input.datasets : []).slice(0, MAX_DATASETS).forEach(function (d) {
      if (!d || !d.id) return;
      out.datasets.push({
        id: String(d.id), title: d.title || d.id, unit: d.unit || "",
        x: Array.isArray(d.x) ? d.x.slice() : [], series: Array.isArray(d.series) ? d.series.slice() : [],
        source: d.source || "user", provenance: d.provenance || prov(d.source || "user", "dataset", d.id)
      });
    });
    return out;
  }
  function addComponent(model, type, opts) {
    opts = opts || {};
    var n = model.components.length;
    var c = U.NexusOntology.component(type, opts.id || uid(type.toLowerCase()), opts.x == null ? 90 + (n % 4) * 230 : opts.x, opts.y == null ? 90 + Math.floor(n / 4) * 150 : opts.y, opts);
    model.components.push(c);
    return c;
  }
  function removeComponent(model, id) {
    model.components = model.components.filter(function (c) { return c.id !== id; });
    model.connections = model.connections.filter(function (e) { return e.from.component !== id && e.to.component !== id; });
  }
  function connect(model, aComp, aPort, bComp, bPort) {
    var a = model.components.filter(function (c) { return c.id === aComp; })[0];
    var b = model.components.filter(function (c) { return c.id === bComp; })[0];
    if (!a || !b) throw new Error("Unknown component");
    var pa = U.NexusOntology.portOf(a, aPort), pb = U.NexusOntology.portOf(b, bPort);
    if (!pa || !pb) throw new Error("Unknown port");
    if (aComp === bComp && aPort === bPort) throw new Error("A port cannot connect to itself");
    var duplicate = model.connections.some(function (e) {
      return (e.from.component === aComp && e.from.port === aPort && e.to.component === bComp && e.to.port === bPort) ||
        (e.from.component === bComp && e.from.port === bPort && e.to.component === aComp && e.to.port === aPort);
    });
    if (duplicate) throw new Error("This connection already exists");
    if (pa.domain !== pb.domain) throw new Error("Port domains do not match: " + pa.domain + " vs " + pb.domain);
    if (pa.kind === "bus" && pb.kind === "bus") throw new Error("Bus-to-bus connections are not allowed");
    var e = { id: uid("conn"), from: { component: aComp, port: aPort }, to: { component: bComp, port: bPort }, domain: pa.domain, kind: pa.kind === "line" || pb.kind === "line" ? "line" : "flow", params: {}, provenance: prov("user", "connection", pa.domain) };
    model.connections.push(e);
    return e;
  }
  function disconnect(model, id) { model.connections = model.connections.filter(function (e) { return e.id !== id; }); }
  function addFragment(model, f) {
    var frag = normalize({ fragments: [f] }).fragments[0];
    if (frag) model.fragments.push(frag);
    return frag;
  }
  function addDataset(model, d) {
    var ds = normalize({ datasets: [d] }).datasets[0];
    if (ds) model.datasets.push(ds);
    return ds;
  }
  function connectionsFor(model, componentId, portId) {
    return model.connections.filter(function (e) {
      return (e.from.component === componentId && (!portId || e.from.port === portId)) ||
        (e.to.component === componentId && (!portId || e.to.port === portId));
    });
  }
  function otherEnd(e, componentId, portId) {
    if (e.from.component === componentId && e.from.port === portId) return e.to;
    if (e.to.component === componentId && e.to.port === portId) return e.from;
    return null;
  }
  function toJSON(model) { return JSON.stringify(model, null, 2); }

  U.NexusIR = {
    SCHEMA: SCHEMA, empty: empty, normalize: normalize, clone: clone, prov: prov, uid: uid,
    addComponent: addComponent, removeComponent: removeComponent, connect: connect,
    disconnect: disconnect, addFragment: addFragment, addDataset: addDataset,
    connectionsFor: connectionsFor, otherEnd: otherEnd, toJSON: toJSON
  };
})(window);

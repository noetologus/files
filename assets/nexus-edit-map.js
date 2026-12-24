/* Nexus editor → journal translation (v31 §3.2).
   Pure: no DOM, no clock, no storage. The editor emits an editEvent, this module
   turns it into exactly one journal op or a list of diagnostics, and the shell
   appends it. Keeping the mapping here is what makes adapter-contract testable
   without a browser. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function diag(code, construct, why, unlock, severity) {
    return { severity: severity || "error", code: code, construct: construct || "", why: why || "", unlock: unlock || "" };
  }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function find(list, id) { return arr(list).filter(function (x) { return x && x.id === id; })[0] || null; }
  function portOf(component, portId) {
    if (!component || !U.NexusOntology) return null;
    return U.NexusOntology.portOf(component, portId);
  }
  function source() { return { module: "nexus-editor", actor: "human" }; }

  function validate(model, event) {
    var out = [];
    event = event || {};
    if (event.kind === "add-component") {
      if (!event.type) out.push(diag("IMPORT-INVALID", "component", "a component needs an ontology type", "pick a type from the palette"));
      else if (U.NexusOntology && !U.NexusOntology.types[event.type]) out.push(diag("IMPORT-INVALID", event.type, "unknown ontology type", "pick a type from the palette"));
      return out;
    }
    if (event.kind === "remove-component") {
      if (!find(model.components, event.id)) out.push(diag("TARGET-NOT-FOUND", "comp:" + event.id, "component does not exist", "refresh the editor"));
      return out;
    }
    if (event.kind === "remove-connection") {
      if (!find(model.connections, event.id)) out.push(diag("TARGET-NOT-FOUND", "conn:" + event.id, "connection does not exist", "refresh the editor"));
      return out;
    }
    if (event.kind === "set-param") {
      var owner = find(model.components, event.component);
      if (!owner) { out.push(diag("TARGET-NOT-FOUND", "comp:" + event.component, "component does not exist", "refresh the editor")); return out; }
      if (!event.param) out.push(diag("IMPORT-INVALID", "param", "set-param needs a parameter name", "choose a parameter"));
      if (event.value === undefined || event.value === null || (typeof event.value === "number" && !isFinite(event.value))) {
        out.push(diag("IMPORT-INVALID", "comp:" + event.component + ".param:" + event.param, "parameter value must be finite", "enter a number"));
      }
      return out;
    }
    if (event.kind !== "add-connection") return out;

    var from = event.from || {}, to = event.to || {};
    var a = find(model.components, from.component), b = find(model.components, to.component);
    if (!a || !b) { out.push(diag("TARGET-NOT-FOUND", "conn", "both endpoints must exist", "pick existing components")); return out; }
    if (a.id === b.id && from.port === to.port) { out.push(diag("CONNECTION-SELF", "comp:" + a.id, "a port cannot connect to itself", "choose another port")); return out; }
    var pa = portOf(a, from.port), pb = portOf(b, to.port);
    if (!pa || !pb) { out.push(diag("PORT-NOT-FOUND", (pa ? b.id : a.id), "port does not exist on the component", "pick a port from the inspector")); return out; }
    if (pa.domain !== pb.domain) {
      out.push(diag("DOMAIN-MISMATCH", "conn", pa.domain + " cannot meet " + pb.domain, "connect ports of one domain or insert a converter"));
      return out;
    }
    var busA = pa.kind === "bus", busB = pb.kind === "bus";
    if (pa.kind === "flow" && pb.kind === "flow" && !busA && !busB) {
      out.push(diag("CONNECTION-NO-BUS", "conn", "two flow ports need a bus between them", "add a bus component and connect both ports to it"));
    }
    if (busA && busB) out.push(diag("CONNECTION-NO-BUS", "conn", "bus-to-bus connections are not allowed", "connect through a line or a component"));
    if (pa.unit && pb.unit && pa.unit !== pb.unit) {
      out.push(diag("UNIT-CONFLICT", "conn", pa.unit + " cannot meet " + pb.unit, "insert a converter or fix the unit"));
    }
    var dup = arr(model.connections).filter(function (c) {
      var f = c.from || {}, t = c.to || {};
      return (f.component === a.id && f.port === from.port && t.component === b.id && t.port === to.port) ||
        (t.component === a.id && t.port === from.port && f.component === b.id && f.port === to.port);
    })[0];
    if (dup) out.push(diag("CONNECTION-DUPLICATE", "conn:" + dup.id, "this pair of ports is already connected", "remove the duplicate instead"));
    return out;
  }

  function connectionPayload(model, event, pa, pb) {
    var key = [event.from.component, event.from.port, event.to.component, event.to.port].join("|");
    var stable = U.Hash && U.Hash.sha256Hex ? "conn-" + U.Hash.sha256Hex(key).slice(0, 12) : "conn-" + key;
    var kind = pa.kind === "line" || pb.kind === "line" ? "line" : (pa.kind === "bus" || pb.kind === "bus" ? "flow" : "flow");
    return { id: stable, from: { component: event.from.component, port: event.from.port }, to: { component: event.to.component, port: event.to.port }, domain: pa.domain, kind: kind, params: {} };
  }

  /* One editEvent → one journal op. `layer` comes from the caller so the editor
     never decides where an edit lands. */
  function toOp(event, ctx) {
    ctx = ctx || {};
    var layer = ctx.layer || "L1";
    var model = ctx.model || { components: [], connections: [] };
    event = event || {};
    var diagnostics = validate(model, event);
    if (diagnostics.some(function (d) { return d.severity === "error"; })) return { op: null, diagnostics: diagnostics };

    if (event.kind === "add-component") {
      var id = event.id || nextId(model, event.type);
      return { op: { op: "add", kind: "component", layer: layer, payload: { id: id, type: event.type, label: event.label, x: event.x, y: event.y, params: event.params || {} }, source: source() }, diagnostics: diagnostics };
    }
    if (event.kind === "remove-component") {
      return { op: { op: "remove", target: "comp:" + event.id, layer: layer, source: source() }, diagnostics: diagnostics };
    }
    if (event.kind === "remove-connection") {
      return { op: { op: "remove", target: "conn:" + event.id, layer: layer, source: source() }, diagnostics: diagnostics };
    }
    if (event.kind === "set-param") {
      return { op: { op: "set", target: "comp:" + event.component + ".param:" + event.param, payload: { value: event.value }, layer: layer, source: source() }, diagnostics: diagnostics };
    }
    if (event.kind === "move") {
      // Presentation, not model: no stateHash change (§2.4).
      return { op: { op: "presentation", layer: layer, payload: { id: event.id, x: event.x, y: event.y }, source: source() }, diagnostics: diagnostics };
    }
    if (event.kind === "add-connection") {
      var a = find(model.components, event.from.component), b = find(model.components, event.to.component);
      var pa = portOf(a, event.from.port), pb = portOf(b, event.to.port);
      return { op: { op: "add", kind: "connection", layer: layer, payload: connectionPayload(model, event, pa, pb), source: source() }, diagnostics: diagnostics };
    }
    return { op: null, diagnostics: [diag("IMPORT-INVALID", event.kind || "event", "unknown edit event", "use add-component/remove-component/add-connection/remove-connection/set-param/move")] };
  }

  function nextId(model, type) {
    var used = {};
    arr(model.components).forEach(function (c) { used[c.id] = 1; });
    var base = String(type || "C").replace(/[^A-Za-z0-9]/g, "");
    for (var i = 1; i < 1000; i++) if (!used[base + i]) return base + i;
    return base + "-x";
  }

  /* Positions live in the materialized project, outside the IR, so a drag can
     never change stateHash. */
  function applyPresentation(map, op) {
    var out = Object.assign({}, map || {});
    var p = op && op.payload;
    if (!p || !p.id) return out;
    out[p.id] = { x: Number(p.x) || 0, y: Number(p.y) || 0 };
    return out;
  }

  U.NexusEditMap = { toOp: toOp, validate: validate, applyPresentation: applyPresentation, nextId: nextId };
})(typeof window !== "undefined" ? window : globalThis);

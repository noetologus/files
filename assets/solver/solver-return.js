/* v32.5 §2.1: the solution goes back to the Workbench.
 *
 * The solver solved the model the Workbench handed over; the Workbench needs the
 * flows back to paint the Netcongestie overlay (edge load vs capacity). The
 * channel is the same local handoff slot the other transfers use: one JSON
 * envelope under one key, consumed once. Pure data, no DOM. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var KEY = "u3ve.solver.return";
  var SCHEMA = "u3ve.solver.return/1.0";

  function store() {
    try { return global.localStorage || null; } catch (e) { return null; }
  }
  function offer(payload) {
    var s = store();
    if (!s) return { ok: false, message: "localStorage is unavailable" };
    var doc = Object.assign({ schema: SCHEMA, at: new Date().toISOString() }, payload || {});
    try { s.setItem(KEY, JSON.stringify(doc)); }
    catch (e) { return { ok: false, message: "storage refused: " + (e && e.message || e) }; }
    return { ok: true, payload: doc };
  }
  function consume() {
    var s = store(); if (!s) return null;
    var raw = null;
    try { raw = s.getItem(KEY); s.removeItem(KEY); } catch (e) { return null; }
    if (!raw) return null;
    try {
      var doc = JSON.parse(raw);
      return doc && doc.schema === SCHEMA ? doc : null;
    } catch (e) { return null; }
  }
  function peek() {
    var s = store(); if (!s) return null;
    try {
      var raw = s.getItem(KEY);
      if (!raw) return null;
      var doc = JSON.parse(raw);
      return doc && doc.schema === SCHEMA ? doc : null;
    } catch (e) { return null; }
  }

  /* Load fraction per connection id: |flow| / capacity.
     The flow symbol of a port is <component>_<port.flow> (Wind.p -> wind_p, see
     WorkbenchM2.bankFromGate); the capacity is the component's own limit
     (capacity, p_max, fixed) or the connection's own capacity param. */
  function portOfSide(byId, side) {
    var c = byId[side.component];
    if (!c) return null;
    var p = U.NexusOntology && U.NexusOntology.portOf ? U.NexusOntology.portOf(c, side.port) : null;
    return { c: c, p: p };
  }
  function flowSide(conn, byId) {
    var sides = [portOfSide(byId, conn.from), portOfSide(byId, conn.to)].filter(Boolean);
    if (!sides.length) return null;
    return sides.filter(function (s) { return !(s.p && s.p.kind === "bus"); })[0] || sides[0];
  }
  function capacityOf(conn, comp) {
    var cp = comp.params || {};
    return Number((conn.params && conn.params.capacity) || cp.capacity || cp.p_max || cp.fixed);
  }
  /* The flow side of a connection (the non-bus one) and its |flow|/capacity. */
  function flowFraction(conn, byId, values) {
    if (!conn || !conn.from || !conn.to) return null;
    var pick = flowSide(conn, byId);
    if (!pick) return null;
    var flowId = pick.p && pick.p.flow ? pick.c.id + "_" + pick.p.flow : null;
    var v = flowId != null && values[flowId] != null ? Number(values[flowId]) : NaN;
    var cap = capacityOf(conn, pick.c);
    return isFinite(v) && isFinite(cap) && cap > 0 ? Math.abs(v) / cap : null;
  }
  function loads(model, values) {
    var out = {}, note = { mapped: 0, unmatched: 0 };
    if (!model || !values) return { loads: out, note: note };
    var byId = {};
    (model.components || []).forEach(function (c) { byId[c.id] = c; });
    (model.connections || []).forEach(function (conn) {
      var frac = conn ? flowFraction(conn, byId, values) : null;
      if (frac == null) { note.unmatched++; return; }
      out[conn.id] = frac;
      note.mapped++;
    });
    return { loads: out, note: note };
  }

  U.SolverReturn = { SCHEMA: SCHEMA, key: KEY, offer: offer, consume: consume, peek: peek, loads: loads };
})(typeof window !== "undefined" ? window : globalThis);

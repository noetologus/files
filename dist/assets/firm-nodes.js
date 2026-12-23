/* Firm-node registry shared by Workbench, Synthesis, Mathesis and the Stand.
   IndexedDB remains the project body; this small localStorage index is the
   cross-page list and the current selection. Keys never enter it. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var KEY = "u3ve.firmNodes";
  var CURRENT = "u3ve.firmNodes.current";
  var SCHEMA = "u3ve.firmNodes/1.0";
  var memory = { schema: SCHEMA, nodes: [], current: null };

  function storage() { try { return global.localStorage || null; } catch (e) { return null; } }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function normalize(raw) {
    if (!raw || typeof raw !== "object") return { schema: SCHEMA, nodes: [], current: null };
    var nodes = Array.isArray(raw.nodes) ? raw.nodes : Array.isArray(raw) ? raw : [];
    return { schema: SCHEMA, nodes: nodes.filter(function (n) { return n && n.id; }), current: raw.current || null };
  }
  function read() {
    var s = storage();
    if (!s) return clone(memory);
    try { return normalize(JSON.parse(s.getItem(KEY) || "null")); } catch (e) { return clone(memory); }
  }
  function write(state) {
    memory = normalize(state);
    var s = storage();
    if (!s) return memory;
    try { s.setItem(KEY, JSON.stringify(memory)); } catch (e) {}
    return memory;
  }
  function row(project) {
    return { id: project.id, title: project.title || project.id, atlasNodeId: project.prototype && project.prototype.atlasNodeId || null,
      updatedAt: project.updatedAt || null, layers: (project.layers || []).length, head: project.head && project.head.commit || null };
  }
  function upsert(project) {
    if (!project || !project.id) return read();
    var state = read(), found = false;
    state.nodes = state.nodes.map(function (n) { if (n.id === project.id) { found = true; return row(project); } return n; });
    if (!found) state.nodes.push(row(project));
    return write(state);
  }
  function remove(id) {
    var state = read();
    state.nodes = state.nodes.filter(function (n) { return n.id !== id; });
    if (state.current === id) state.current = null;
    return write(state);
  }
  function rename(id, title) {
    var state = read();
    state.nodes.forEach(function (n) { if (n.id === id) n.title = title; });
    return write(state);
  }
  function select(id) {
    var state = read();
    state.current = id || null;
    write(state);
    var s = storage();
    if (s) { try { s.setItem(CURRENT, id || ""); } catch (e) {} }
    return state;
  }
  function current() {
    var state = read();
    return state.current || (storage() && storage().getItem(CURRENT)) || null;
  }
  function list() { return read().nodes.slice(); }
  function merge(projects) {
    var state = read(), by = {};
    state.nodes.forEach(function (n) { by[n.id] = n; });
    (projects || []).forEach(function (p) { if (p && p.id) by[p.id] = Object.assign({}, by[p.id] || {}, row(p)); });
    return Object.keys(by).map(function (k) { return by[k]; });
  }
  function onChange(fn) {
    if (!global.addEventListener || typeof fn !== "function") return;
    global.addEventListener("storage", function (ev) { if (ev.key === KEY || ev.key === CURRENT) fn(read()); });
  }

  U.FirmNodes = { SCHEMA: SCHEMA, KEY: KEY, read: read, write: write, list: list, upsert: upsert,
    remove: remove, rename: rename, select: select, current: current, merge: merge, onChange: onChange };
})(typeof window !== "undefined" ? window : globalThis);

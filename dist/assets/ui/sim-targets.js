/* Pure selection logic for simulation targets.
   Kept free of DOM and global state so the contract can be tested in Node. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function copy(obj) {
    var out = {};
    Object.keys(obj || {}).forEach(function (k) { out[k] = !!obj[k]; });
    return out;
  }

  function editable(analysis) {
    return ((analysis && analysis.parameters) || []).filter(function (p) { return p.editable !== false; });
  }

  function ids(analysis) {
    return editable(analysis).map(function (p) { return p.id; });
  }

  function defaults(analysis) {
    var src = (analysis && analysis.defaultMotion) || {};
    var out = {};
    ids(analysis).forEach(function (id) { out[id] = !!src[id]; });
    return out;
  }

  function toggle(motion, id) {
    var m = copy(motion);
    m[id] = !m[id];
    return m;
  }

  function setAll(motion, list, on) {
    var m = copy(motion);
    (list || []).forEach(function (id) { m[id] = !!on; });
    return m;
  }

  function invert(motion, list) {
    var m = copy(motion);
    (list || []).forEach(function (id) { m[id] = !m[id]; });
    return m;
  }

  function active(analysis, motion) {
    return editable(analysis).filter(function (p) { return motion && motion[p.id] === true; });
  }

  function surfaceParam(analysis, simState) {
    return (simState && simState.surfaceParam) || (analysis && analysis.surfaceParam) || null;
  }

  function explain(analysis, motion, surface) {
    var on = active(analysis, motion);
    if (!on.length) return "No simulation targets selected. Play will only advance the time cursor.";
    if (surface && on.every(function (p) { return p.id === surface; })) {
      return "The selected target is the surface axis. Choose another parameter to deform the surface; moving this one only shifts the slice.";
    }
    return null;
  }

  U.SimTargets = {
    editable: editable, ids: ids, defaults: defaults, toggle: toggle,
    setAll: setAll, invert: invert, active: active, surfaceParam: surfaceParam,
    explain: explain
  };
})(typeof window !== "undefined" ? window : globalThis);

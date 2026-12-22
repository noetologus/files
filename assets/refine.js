/* Refinement ladder: L0 atlas, L1 passport, L2 measured, L3 verified.
   The active definition of an address is the last enabled refine in its
   origin stack. Disabling a layer therefore falls back automatically; no
   compensating operation is needed. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  var FIDELITY = {
    L0: { id: "L0", label: "ATLAS", title: "Atlas snapshot", needsEvidence: false },
    L1: { id: "L1", label: "SPEC", title: "Passport / specification", needsEvidence: false },
    L2: { id: "L2", label: "CAL", title: "Measured / calibrated", needsEvidence: true },
    L3: { id: "L3", label: "VERIFIED", title: "Verified against a validation report", needsEvidence: true }
  };

  function layerOf(project, layerId) {
    return (project.layers || []).filter(function (l) { return l.id === layerId; })[0] || null;
  }
  function fidelityOf(project, layerId) {
    var layer = layerOf(project, layerId);
    return layer && FIDELITY[layer.fidelity] ? layer.fidelity : (layerId === "L0" ? "L0" : "L1");
  }
  function badge(fidelity) { return (FIDELITY[fidelity] || FIDELITY.L1).label; }
  function stack(mat, target) {
    return (mat.origin && mat.origin[target] && mat.origin[target].stack || []).slice();
  }
  function active(mat, target) {
    var s = stack(mat, target);
    return s.length ? s[s.length - 1] : null;
  }
  function evidenceFor(op) {
    if (op.op === "calibrate") return { datasetHash: op.datasetHash || null, fitReport: op.fitReport || null };
    return op.evidence || null;
  }
  function requireEvidence(op) {
    var f = op.fidelity || (op.op === "calibrate" ? "L2" : "L1");
    if (!FIDELITY[f] || !FIDELITY[f].needsEvidence) return [];
    var ev = evidenceFor(op);
    if (!ev || (!ev.datasetHash && !ev.fitReport && !ev.fileHash && !ev.validation)) {
      return [{ severity: "error", code: "FIT-QUALITY", construct: op.target || "calibrate",
        why: "fidelity " + f + " requires a dataset hash, fit report or validation reference",
        unlock: "attach evidence or use L1" }];
    }
    return [];
  }
  function toggle(project, layerId, enabled) {
    return U.Journal.setLayerEnabled(project, project.head.branch, layerId, enabled);
  }
  function resetToSnapshot(project) {
    var next = U.Journal.blank({ title: project.title, snapshot: project.prototype.snapshot,
      interface: project.interface, pins: project.pins, settings: project.settings });
    next.id = project.id;
    next.prototype = JSON.parse(JSON.stringify(project.prototype));
    next.rev = (project.rev || 0) + 1;
    return next;
  }
  function chain(mat, target) {
    return stack(mat, target).map(function (x) {
      return { seq: x.seq, layer: x.layer, fidelity: x.fidelity, badge: badge(x.fidelity),
        evidence: x.evidence || null, source: x.source || null };
    });
  }
  function fidelityMap(mat) {
    var out = {};
    Object.keys(mat.origin || {}).forEach(function (target) {
      var a = active(mat, target);
      if (a) out[target] = a.fidelity;
    });
    return out;
  }

  U.Refine = {
    FIDELITY: FIDELITY, layerOf: layerOf, fidelityOf: fidelityOf, badge: badge,
    stack: stack, active: active, chain: chain, evidenceFor: evidenceFor,
    requireEvidence: requireEvidence, toggle: toggle, resetToSnapshot: resetToSnapshot,
    fidelityMap: fidelityMap
  };
})(typeof window !== "undefined" ? window : globalThis);

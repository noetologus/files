/* IRMI P0.1 — uncertainty and causal-guarantee policy.
   Mixed uncertainty is not collapsed to a number. Correlation is not causality. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var IRMI = U.IRMI = U.IRMI || {};
  var TYPES = ["NONE", "PROB", "FUZZY", "INTERVAL"];
  function merge(a, b) {
    a = a || { type: "NONE", payload: null }; b = b || { type: "NONE", payload: null };
    if (TYPES.indexOf(a.type) < 0 || TYPES.indexOf(b.type) < 0) return { type: "CONFLICT", payload: { a: a, b: b }, reason: "unknown uncertainty type" };
    if (a.type === "NONE") return { type: b.type, payload: b.payload, reason: "" };
    if (b.type === "NONE") return { type: a.type, payload: a.payload, reason: "" };
    if (a.type !== b.type) return { type: "CONFLICT", payload: { a: a, b: b }, reason: "mixed " + a.type + " + " + b.type + " is not merged" };
    return { type: a.type, payload: { a: a.payload, b: b.payload }, reason: "same type retained separately" };
  }
  function interventionAllowed(claim) {
    claim = claim || {};
    if (claim.causal_model !== true) return { allowed: false, reason: "causal model is not confirmed" };
    if (!claim.intervention_allowed) return { allowed: false, reason: "intervention is not licensed" };
    if (!claim.evidence_refs || !claim.evidence_refs.length) return { allowed: false, reason: "no causal evidence refs" };
    return { allowed: true, reason: "causal model + intervention + evidence" };
  }
  function correlationToCausation(claim) {
    if (claim && claim.correlation && !claim.causal_model) return { allowed: false, reason: "correlation is not causation" };
    return interventionAllowed(claim);
  }
  IRMI.uncertainty = { TYPES: TYPES, merge: merge };
  IRMI.guarantees = { interventionAllowed: interventionAllowed, correlationToCausation: correlationToCausation };
})(typeof window !== "undefined" ? window : globalThis);

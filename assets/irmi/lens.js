/* IRMI P0.1 — LENS.
   A bounded projection over Atlas records. It stores references, not an Atlas
   copy; every claim keeps its epistemic status. Nothing inferred from prose is
   promoted to OBSERVED. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var IRMI = U.IRMI = U.IRMI || {};
  var PROBLEM_TYPES = ["DEVIATION", "CONFLICT", "BOTTLENECK", "RISK", "INCOMPATIBILITY",
    "CAPABILITY_GAP", "EPISTEMIC_GAP", "OPPORTUNITY", "INSTABILITY"];
  var EPISTEMIC = ["OBSERVED", "MEASURED", "REPORTED", "DOCUMENTED", "INFERRED", "HYPOTHESIS", "PROPOSED", "UNKNOWN", "CONFLICTED"];
  var FEATURES = ["OBJECTS", "PROPERTIES", "STATES", "PROCESSES", "EVENTS", "RELATIONS", "STRUCTURE",
    "MECHANISM", "CONSTRAINTS", "FUNCTION", "GOALS", "RESOURCES", "BOUNDARIES", "UNCERTAINTY"];
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function refOf(x) { return typeof x === "string" ? x : str(x && (x.id || x.ref)); }
  function normalizeEvidence(list, defaultStatus) {
    return arr(list).map(function (e) {
      if (typeof e === "string") return { ref: e, claim_type: "REFERENCE", epistemic_status: defaultStatus || "DOCUMENTED", source_ref: e, valid_time: "", context_ref: "", provenance_ref: "" };
      if (!e || typeof e !== "object") return null;
      var status = EPISTEMIC.indexOf(e.epistemic_status) >= 0 ? e.epistemic_status : (defaultStatus || "INFERRED");
      return { ref: refOf(e), claim_type: str(e.claim_type || "REFERENCE"), epistemic_status: status,
        source_ref: str(e.source_ref || e.ref), valid_time: str(e.valid_time || ""),
        context_ref: str(e.context_ref || ""), provenance_ref: str(e.provenance_ref || "") };
    }).filter(Boolean);
  }
  function fromAtlas(records, opts) {
    opts = opts || {};
    var nodes = arr(records);
    var focus = nodes.map(function (n) { return refOf(n); }).filter(Boolean);
    var relation = opts.problematic_relation || (nodes[0] && nodes[0].problematic_relation) || "EPISTEMIC_GAP";
    if (PROBLEM_TYPES.indexOf(relation) < 0) relation = "EPISTEMIC_GAP";
    var evidence = normalizeEvidence(opts.evidence || nodes.reduce(function (a, n) { return a.concat(arr(n.evidence)); }, []), "DOCUMENTED");
    var unknowns = [];
    nodes.forEach(function (n) {
      arr(n.unknowns).forEach(function (u) { unknowns.push(typeof u === "string" ? { ref: str(n.id), question: u, status: "UNKNOWN" } : u); });
    });
    arr(opts.unknowns).forEach(function (u) { unknowns.push(u); });
    var signature = {};
    FEATURES.forEach(function (f) {
      signature[f] = { state: "UNKNOWN", value: null, evidence_refs: [], context_ref: str(opts.context_ref || ""), method: "not-assessed", confidence: null };
    });
    var marked = opts.signature || {};
    Object.keys(marked).forEach(function (k) {
      if (signature[k]) signature[k] = { state: marked[k].state || "UNKNOWN", value: marked[k].value == null ? null : marked[k].value,
        evidence_refs: arr(marked[k].evidence_refs), context_ref: str(marked[k].context_ref || opts.context_ref || ""),
        method: str(marked[k].method || "engineer"), confidence: marked[k].confidence == null ? null : Number(marked[k].confidence) };
    });
    var problem = { schema: IRMI.VERSION, id: str(opts.id || "problem." + (focus[0] || "unfocused")),
      intent: IRMI.INTENTS.indexOf(opts.intent) >= 0 ? opts.intent : "ASSESS",
      question: str(opts.question || ("Что определяет проблему " + (focus[0] || "?") + "?")),
      scope_ref: str(opts.scope_ref || "atlas:context.default"),
      norm_refs: arr(opts.norm_refs).map(str), lens_ref: str(opts.lens_ref || "lens." + (focus[0] || "unfocused") + ".001"),
      required_connections: arr(opts.required_connections).map(function (x) { return { from: str(x && x.from), to: str(x && x.to) }; }),
      kernel: { id: str(opts.id || "problem." + (focus[0] || "unfocused")), focus_refs: focus,
        problematic_relation: relation, context_ref: str(opts.context_ref || "atlas:context.default"),
        evidence_refs: evidence.map(function (e) { return e.ref; }), evidence: evidence, unknowns: unknowns,
        decision_relevance: str(opts.decision_relevance || "not-assessed"), intent: opts.intent || "ASSESS",
        signature: signature } };
    return problem;
  }
  function assertStatus(problem) {
    var bad = [];
    arr(problem && problem.kernel && problem.kernel.evidence_refs).forEach(function (ref, i) {
      var ev = arr(problem.kernel.evidence).filter(function (x) { return x.ref === ref; })[0];
      if (ev && EPISTEMIC.indexOf(ev.epistemic_status) < 0) bad.push({ index: i, ref: ref, status: ev.epistemic_status });
    });
    return { ok: bad.length === 0, bad: bad };
  }
  IRMI.lens = { fromAtlas: fromAtlas, PROBLEM_TYPES: PROBLEM_TYPES, EPISTEMIC: EPISTEMIC,
    FEATURES: FEATURES, normalizeEvidence: normalizeEvidence, assertStatus: assertStatus };
})(typeof window !== "undefined" ? window : globalThis);

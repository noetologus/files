/* Typed, reified relations for the enterprise problem portfolio.
   The atlas graph is weighted but untyped: its edges are navigation evidence.
   A causal or constraint claim exists only when a relation record says so, and
   every record carries origin, status and evidence. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  var TYPES = {
    IS_A:        { family: "taxonomy", label: "является разновидностью", inverse: "HAS_SUBTYPE" },
    HAS_SUBTYPE: { family: "taxonomy", label: "имеет подтип", inverse: "IS_A" },
    PART_OF:     { family: "taxonomy", label: "входит в состав", inverse: "HAS_PART" },
    HAS_PART:    { family: "taxonomy", label: "содержит часть", inverse: "PART_OF" },
    CAUSES:      { family: "causal", label: "вызывает", inverse: "CAUSED_BY" },
    CAUSED_BY:   { family: "causal", label: "вызвана", inverse: "CAUSES" },
    AMPLIFIES:   { family: "causal", label: "усиливает", inverse: "AMPLIFIED_BY" },
    AMPLIFIED_BY:{ family: "causal", label: "усиливается", inverse: "AMPLIFIES" },
    MITIGATES:   { family: "causal", label: "снижает", inverse: "MITIGATED_BY" },
    MITIGATED_BY:{ family: "causal", label: "снижается", inverse: "MITIGATES" },
    DEPENDS_ON:  { family: "dependency", label: "зависит от", inverse: "REQUIRED_BY" },
    REQUIRED_BY: { family: "dependency", label: "требуется для", inverse: "DEPENDS_ON" },
    REQUIRES:    { family: "dependency", label: "требует", inverse: "REQUIRED_FOR" },
    REQUIRED_FOR:{ family: "dependency", label: "требуется для", inverse: "REQUIRES" },
    CONSTRAINS:  { family: "constraint", label: "ограничивает", inverse: "CONSTRAINED_BY" },
    CONSTRAINED_BY:{ family: "constraint", label: "ограничена", inverse: "CONSTRAINS" },
    CONFLICTS_WITH:{ family: "constraint", label: "конфликтует", inverse: "CONFLICTS_WITH" },
    MEASURED_BY: { family: "evidence", label: "измеряется", inverse: "MEASURES" },
    MEASURES:    { family: "evidence", label: "измеряет", inverse: "MEASURED_BY" },
    EVIDENCED_BY:{ family: "evidence", label: "подтверждается", inverse: "EVIDENCES" },
    EVIDENCES:   { family: "evidence", label: "подтверждает", inverse: "EVIDENCED_BY" },
    ADDRESSES:   { family: "solution", label: "адресует", inverse: "ADDRESSED_BY" },
    ADDRESSED_BY:{ family: "solution", label: "адресуется", inverse: "ADDRESSES" },
    SOLVED_BY:   { family: "solution", label: "решается", inverse: "SOLVES" },
    SOLVES:      { family: "solution", label: "решает", inverse: "SOLVED_BY" },
    ASSOCIATED_WITH:{ family: "affinity", label: "связана", inverse: "ASSOCIATED_WITH" }
  };

  var STATUS = { proposed: 1, confirmed: 1, rejected: 1 };
  var ORIGIN = { engineer: 1, ai: 1, import: 1, example: 1, engine: 1, canonical: 1 };

  function typeOf(id) { return TYPES[id] || null; }
  function inverseOf(id) { return TYPES[id] ? TYPES[id].inverse : id; }
  function familyOf(id) { return TYPES[id] ? TYPES[id].family : "unknown"; }
  function labelOf(id) { return TYPES[id] ? TYPES[id].label : id; }
  function isCausal(id) { return familyOf(id) === "causal"; }
  function isStructural(id) {
    var f = familyOf(id);
    return f === "causal" || f === "dependency" || f === "constraint";
  }
  function isSymmetric(id) { return id === "CONFLICTS_WITH" || id === "ASSOCIATED_WITH"; }

  function weightOf(rel, opts) {
    opts = opts || {};
    if (!rel) return 0;
    var w = Number(rel.weight);
    if (!isFinite(w)) w = 1;
    w = Math.max(0, Math.min(1, w));
    var c = Number(rel.confidence);
    if (!isFinite(c)) c = rel.status === "confirmed" ? 1 : 0.5;
    c = Math.max(0, Math.min(1, c));
    if (rel.status === "rejected" && !opts.includeRejected) return 0;
    if (rel.status === "proposed" && !opts.includeProposed) return 0;
    /* An unconfirmed claim is not a fact.  It contributes at a discount, and
       the caller can ask for confirmed-only. */
    return w * c * (rel.status === "confirmed" ? 1 : (opts.proposedFactor == null ? 0.5 : opts.proposedFactor));
  }

  function validate(rel, ids) {
    var errors = [], warnings = [];
    if (!rel || typeof rel !== "object") return { ok: false, errors: ["relation is not an object"], warnings: warnings };
    if (!rel.id) errors.push("relation.id is required");
    if (!rel.source) errors.push("relation.source is required");
    if (!rel.target) errors.push("relation.target is required");
    if (rel.source && rel.target && rel.source === rel.target) errors.push("self-relation is not allowed");
    if (!TYPES[rel.type]) errors.push("unknown relation type: " + rel.type);
    if (!STATUS[rel.status]) errors.push("relation.status must be proposed|confirmed|rejected");
    if (!ORIGIN[rel.origin]) errors.push("relation.origin must be engineer|ai|import|example|engine|canonical");
    if (rel.weight != null && (!isFinite(Number(rel.weight)) || Number(rel.weight) < 0 || Number(rel.weight) > 1)) {
      errors.push("relation.weight must be in [0,1]");
    }
    if (rel.confidence != null && (!isFinite(Number(rel.confidence)) || Number(rel.confidence) < 0 || Number(rel.confidence) > 1)) {
      errors.push("relation.confidence must be in [0,1]");
    }
    if (ids) {
      if (rel.source && !ids[rel.source]) errors.push("relation.source does not exist: " + rel.source);
      if (rel.target && !ids[rel.target]) errors.push("relation.target does not exist: " + rel.target);
    }
    if (rel.status === "confirmed" && !(rel.evidence && rel.evidence.length)) {
      warnings.push("confirmed relation has no evidence record");
    }
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  function normalize(rel, seq) {
    return {
      id: rel.id || ("r-" + (seq || 0)),
      source: rel.source,
      target: rel.target,
      type: rel.type,
      weight: rel.weight == null ? 1 : Number(rel.weight),
      confidence: rel.confidence == null ? (rel.status === "confirmed" ? 1 : 0.5) : Number(rel.confidence),
      status: rel.status || "proposed",
      origin: rel.origin || "import",
      evidence: Array.isArray(rel.evidence) ? rel.evidence.slice() : [],
      rationale: rel.rationale || "",
      at: rel.at || "",
      version: rel.version || 1
    };
  }

  PS.Relations = {
    TYPES: TYPES, STATUS: STATUS, ORIGIN: ORIGIN, typeOf: typeOf, inverseOf: inverseOf,
    familyOf: familyOf, labelOf: labelOf, isCausal: isCausal, isStructural: isStructural,
    isSymmetric: isSymmetric, weightOf: weightOf, validate: validate, normalize: normalize
  };
})(typeof window !== "undefined" ? window : globalThis);

/* Ensemble positioning in the general basis and in engineer-created bases.
   Pure domain: no DOM, no clock, no storage, no network. A created basis is a
   versioned definition (dimensions, theories, patterns, features, context,
   ports, maturity, statuses) with a seed set. Positioning reports inside,
   boundary, outside, blocked and unknown separately; it never collapses them
   into a single score and never treats an absent observation as zero. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var P = {};

  P.SCHEMA = "u3ve.eprp.positioning/1.0";
  P.BASIS_SCHEMA = "u3ve.basis.created/1.0";
  P.BASIS_SET_SCHEMA = "u3ve.basis.created-set/1.0";
  P.VERSION = "1.0";
  P.DIMS = ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "X1", "X2"];
  P.THRESHOLD = 0.3;

  function str(x) { return x == null ? "" : String(x); }
  function norm(x) { return str(x).replace(/\s+/g, " ").trim(); }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function uniq(a) { var s = Object.create(null), o = []; (a || []).forEach(function (x) { if (x != null && !s[x]) { s[x] = 1; o.push(x); } }); return o; }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }
  function C() { return U.BasisCore; }
  function PZ() { return U.BasisPositioning; }
  function hash(s) { var c = C(); return c && c.hashText ? c.hashText(s) : String(s); }
  function digest(v) {
    var c = C();
    if (c && c.digestOf) return c.digestOf(v);
    return "fnv1a-64:0000000000000000";
  }
  function contentForDigest(v) {
    var c = clone(v);
    delete c.digest;
    if (c.identity) delete c.identity.generatedAt;
    if (c.meta) delete c.meta.builtAt;
    return c;
  }
  function mrRank(mr) {
    var list = C() && C().MR || ["MR-0", "MR-1", "MR-2", "MR-3"];
    var i = list.indexOf(str(mr));
    return i < 0 ? 0 : i;
  }
  function arr(v) { return Array.isArray(v) ? v : (v == null ? [] : [v]); }
  function criterionList(list, kind) {
    var seen = Object.create(null), out = [];
    arr(list).forEach(function (x) {
      var item = typeof x === "string" ? { id: x } : (x || {});
      var id = norm(item.id || item.name || item.symbol || "");
      if (!id || seen[id]) return;
      seen[id] = 1;
      var row = { id: id, required: item.required !== false };
      if (kind === "dimensions") row.threshold = isNum(item.threshold) ? item.threshold : P.THRESHOLD;
      if (kind === "ports") {
        row.symbol = norm(item.symbol || id);
        row.unit = norm(item.unit || "");
        row.direction = norm(item.direction || "");
      }
      out.push(row);
    });
    return out;
  }
  function normaliseDefinition(def) {
    def = def || {};
    var dims = criterionList(def.dimensions, "dimensions");
    return {
      dimensions: dims,
      theories: criterionList(def.theories, "theories"),
      patterns: criterionList(def.patterns, "patterns"),
      features: criterionList(def.features, "features"),
      contextKinds: criterionList(def.contextKinds, "contextKinds"),
      ports: criterionList(def.ports, "ports"),
      scores: arr(def.scores).map(function (x) {
        var row = typeof x === "string" ? { axis: x } : (x || {});
        var axis = norm(row.axis || row.id || "");
        return { axis: axis, min: isNum(row.min) ? row.min : null, max: isNum(row.max) ? row.max : null, required: row.required !== false };
      }),
      minMR: C() && C().MR.indexOf(def.minMR) >= 0 ? def.minMR : "MR-0",
      statuses: uniq(arr(def.statuses).map(norm).filter(Boolean)).length ? uniq(arr(def.statuses).map(norm).filter(Boolean)) : ["in-basket", "candidate", "deferred"]
    };
  }
  function definitionDigest(basis) {
    return digest({
      schema: basis.schema, id: basis.id, version: basis.version,
      seed: basis.seed, definition: basis.definition, origin: basis.origin
    });
  }

  P.newBasis = function (meta) {
    meta = meta || {};
    var seed = uniq(arr(meta.seed && meta.seed.instanceIds || meta.instanceIds).map(norm).filter(Boolean));
    var name = norm(meta.name) || "Базис предприятия";
    var basis = {
      schema: P.BASIS_SCHEMA,
      id: norm(meta.id) || ("cb-" + hash(name + "|" + seed.join(",")).slice(0, 8)),
      name: name,
      purpose: norm(meta.purpose || ""),
      version: isNum(meta.version) ? meta.version : 1,
      status: meta.status === "sealed" ? "sealed" : "draft",
      origin: norm(meta.origin || "engineer"),
      author: norm(meta.author || ""),
      createdAt: meta.now || "",
      updatedAt: meta.now || "",
      seed: { instanceIds: seed, selection: clone(meta.selection || null) },
      definition: normaliseDefinition(meta.definition),
      meta: { builtAt: meta.now || "", note: norm(meta.note || "") },
      digest: ""
    };
    basis.digest = definitionDigest(basis);
    return ok({ basis: basis });
  };

  P.refresh = function (basis) {
    if (!basis) return basis;
    basis.definition = normaliseDefinition(basis.definition);
    basis.digest = definitionDigest(basis);
    return basis;
  };

  P.validateBasis = function (basis) {
    var errors = [];
    if (!basis || typeof basis !== "object") return { ok: false, errors: ["basis is not an object"] };
    if (basis.schema !== P.BASIS_SCHEMA) errors.push("schema must be " + P.BASIS_SCHEMA);
    if (!norm(basis.id)) errors.push("id is required");
    if (!norm(basis.name)) errors.push("name is required");
    if (!isNum(basis.version) || basis.version < 1) errors.push("version must be a positive number");
    if (!basis.seed || !Array.isArray(basis.seed.instanceIds)) errors.push("seed.instanceIds must be an array");
    var d = basis.definition;
    if (!d || typeof d !== "object") errors.push("definition is required");
    else {
      ["dimensions", "theories", "patterns", "features", "contextKinds", "ports"].forEach(function (k) {
        if (!Array.isArray(d[k])) errors.push("definition." + k + " must be an array");
      });
      (d.dimensions || []).forEach(function (x) {
        if (P.DIMS.indexOf(x.id) < 0) errors.push("unknown dimension " + x.id);
        if (x.threshold != null && (!isNum(x.threshold) || x.threshold < 0 || x.threshold > 1)) errors.push("bad threshold for " + x.id);
      });
      if (C() && C().MR.indexOf(d.minMR) < 0) errors.push("unknown minMR " + d.minMR);
      (d.statuses || []).forEach(function (s) { if (C() && C().STATES.indexOf(s) < 0) errors.push("unknown status " + s); });
      (d.ports || []).forEach(function (x) { if (!norm(x.symbol || x.id)) errors.push("port without symbol"); });
      (d.scores || []).forEach(function (x) {
        if (C() && C().AXES.indexOf(x.axis) < 0) errors.push("unknown score axis " + x.axis);
        ["min", "max"].forEach(function (k) { if (x[k] != null && (!isNum(x[k]) || x[k] < 0 || x[k] > 5)) errors.push("bad score " + k + " for " + x.axis); });
      });
    }
    if (basis.score != null || basis.weight != null) errors.push("scalar score/weight is forbidden");
    if (basis.digest && basis.digest !== definitionDigest(basis)) errors.push("digest mismatch");
    return { ok: !errors.length, errors: errors };
  };

  P.bases = function (basket) {
    var list = (basket && basket.bases || []).slice();
    return list.sort(function (a, b) { return String(a.id).localeCompare(String(b.id)); });
  };

  P.derive = function (basket, instanceIds, meta) {
    meta = meta || {};
    var c = C();
    if (!basket || !c) return fail("E-POS-BASIS", "basket and core are required");
    var ids = uniq(arr(instanceIds).map(norm).filter(Boolean));
    if (!ids.length) return fail("E-POS-SEED", "Не выбрано ни одного экземпляра");
    var insts = [];
    for (var i = 0; i < ids.length; i++) {
      var inst = c.findInstance(basket, ids[i]);
      if (!inst) return fail("E-POS-SEED", "Экземпляр не найден: " + ids[i]);
      insts.push(inst);
    }
    var dims = Object.create(null), theories = Object.create(null), patterns = Object.create(null), features = Object.create(null);
    var minMR = "MR-3";
    insts.forEach(function (inst) {
      var sig = inst.positioning && inst.positioning.signature || {};
      Object.keys(sig.dims || {}).forEach(function (k) { if (isNum(sig.dims[k]) && sig.dims[k] >= P.THRESHOLD) dims[k] = 1; });
      (inst.positioning && inst.positioning.alignment && inst.positioning.alignment.theories || []).forEach(function (t) {
        if (t && t.id && t.status !== "INCOMPATIBLE") theories[t.id] = 1;
      });
      (inst.positioning && inst.positioning.alignment && inst.positioning.alignment.patterns || []).forEach(function (p) {
        if (p && p.id && (p.status === "MATCHED" || p.status === "PARTIAL")) patterns[p.id] = 1;
      });
      var f = sig.features;
      if (Array.isArray(f)) f.forEach(function (x) { if (x) features[x] = 1; });
      else if (f && typeof f === "object") Object.keys(f).forEach(function (k) { if (f[k]) features[k] = 1; });
      var mr = inst.gates && inst.gates.mr || "MR-0";
      if (mrRank(mr) < mrRank(minMR)) minMR = mr;
    });
    var eprp = c.eprpOf(basket) || {};
    var contextKinds = [];
    if (eprp.context && eprp.context.scope) {
      Object.keys(eprp.context.scope).forEach(function (k) { if ((eprp.context.scope[k] || []).length) contextKinds.push(k); });
    }
    var definition = {
      dimensions: Object.keys(dims).sort().map(function (id) { return { id: id, threshold: P.THRESHOLD, required: true }; }),
      theories: Object.keys(theories).sort().map(function (id) { return { id: id, required: false }; }),
      patterns: Object.keys(patterns).sort().map(function (id) { return { id: id, required: false }; }),
      features: Object.keys(features).sort().map(function (id) { return { id: id, required: true }; }),
      contextKinds: contextKinds.map(function (id) { return { id: id, required: false }; }),
      ports: [], scores: [],
      minMR: minMR,
      statuses: ["in-basket", "candidate", "deferred"]
    };
    var basis = P.newBasis({
      id: meta.id, name: meta.name || ("Базис из " + ids.length + " экземпляров"),
      purpose: meta.purpose || "", version: meta.version, origin: meta.origin || "derived",
      author: meta.author, now: meta.now, seed: { instanceIds: ids }, definition: definition,
      note: meta.note
    });
    if (!basis.ok) return basis;
    return ok({ basis: basis.basis, derivedFrom: ids.slice() });
  };

  function signatureOf(inst) {
    var sig = inst && inst.positioning && inst.positioning.signature || null;
    if (!sig) return null;
    var dims = sig.dims || {};
    var features = Object.create(null);
    if (Array.isArray(sig.features)) sig.features.forEach(function (x) { if (x) features[x] = 1; });
    else if (sig.features && typeof sig.features === "object") Object.keys(sig.features).forEach(function (k) { if (sig.features[k]) features[k] = 1; });
    var theories = Object.create(null), patterns = Object.create(null);
    (inst.positioning.alignment && inst.positioning.alignment.theories || []).forEach(function (t) { if (t && t.id) theories[t.id] = t; });
    (inst.positioning.alignment && inst.positioning.alignment.patterns || []).forEach(function (p) { if (p && p.id) patterns[p.id] = p; });
    return { dims: dims, features: features, theories: theories, patterns: patterns };
  }
  function portMatch(inst, criterion) {
    var ports = inst && inst.ports || [];
    for (var i = 0; i < ports.length; i++) {
      var p = ports[i] || {};
      if (norm(p.symbol || p.id) !== criterion.symbol) continue;
      if (criterion.unit && norm(p.unit) !== criterion.unit) continue;
      if (criterion.direction && norm(p.direction) !== criterion.direction) continue;
      return true;
    }
    return false;
  }
  function memberPosition(basket, basis, inst, opts) {
    opts = opts || {};
    var c = C();
    var def = basis.definition || {};
    var seed = (basis.seed && basis.seed.instanceIds || []).indexOf(inst.id) >= 0;
    var sig = signatureOf(inst);
    var eprp = opts.eprp || (c.eprpOf(basket) || {});
    var ownAssertions = (eprp.assertions || []).filter(function (a) { return a.instanceId === inst.id; });
    var matched = [], missing = [], blocked = [], unknown = [];
    var reqMatched = [], reqMissing = [], reqBlocked = [], reqUnknown = [];
    function check(kind, id, required, test) {
      var r = test(), key = kind + ":" + id;
      if (r === true) { matched.push(key); if (required) reqMatched.push(key); }
      else if (r === "blocked") { blocked.push(key); if (required) reqBlocked.push(key); }
      else if (r === "unknown") { unknown.push(key); if (required) reqUnknown.push(key); }
      else { missing.push(key); if (required) reqMissing.push(key); }
    }
    (def.dimensions || []).forEach(function (d) {
      check("dim", d.id, d.required !== false, function () {
        if (!sig) return "unknown";
        var v = sig.dims[d.id];
        if (!isNum(v)) return "unknown";
        return v >= (isNum(d.threshold) ? d.threshold : P.THRESHOLD);
      });
    });
    (def.theories || []).forEach(function (t) {
      check("theory", t.id, t.required !== false, function () {
        if (!sig) return "unknown";
        var x = sig.theories[t.id];
        if (!x) return false;
        if (x.status === "INCOMPATIBLE") return "blocked";
        return true;
      });
    });
    (def.patterns || []).forEach(function (p) {
      check("pattern", p.id, p.required !== false, function () {
        if (!sig) return "unknown";
        var x = sig.patterns[p.id];
        if (!x) return false;
        if (x.status === "EXCLUDED") return "blocked";
        return x.status === "MATCHED" || x.status === "PARTIAL";
      });
    });
    (def.features || []).forEach(function (f) {
      check("feature", f.id, f.required !== false, function () {
        if (!sig) return "unknown";
        return !!sig.features[f.id];
      });
    });
    (def.ports || []).forEach(function (p) {
      check("port", p.symbol || p.id, p.required !== false, function () { return portMatch(inst, p); });
    });
    (def.contextKinds || []).forEach(function (k) {
      check("context", k.id, k.required !== false, function () {
        if (!ownAssertions.length) return "unknown";
        return ownAssertions.some(function (a) {
          var ref = a.contextRef || {};
          return !!(ref[k.id] || ref[k.id.replace(/s$/, "")]);
        });
      });
    });
    (def.scores || []).forEach(function (sc) {
      check("score", sc.axis, sc.required !== false, function () {
        var raw = inst.scores && inst.scores[sc.axis] || {};
        var v = isNum(raw.value) ? raw.value : null;
        if (v == null) return "unknown";
        if (sc.min != null && v < sc.min) return false;
        if (sc.max != null && v > sc.max) return false;
        return true;
      });
    });
    if (def.minMR) check("minMR", def.minMR, true, function () { return mrRank(inst.gates && inst.gates.mr) >= mrRank(def.minMR); });
    if ((def.statuses || []).length) check("status", inst.status, true, function () { return def.statuses.indexOf(inst.status) >= 0; });

    var required = reqMatched.length + reqMissing.length + reqBlocked.length + reqUnknown.length;
    var coverage = required ? Math.round((reqMatched.length / required) * 1000) / 1000 : null;
    var status;
    if (reqBlocked.length) status = "blocked";
    else if (seed) status = "inside";
    else if (!sig) status = "unknown";
    else if (!required) status = "unknown";
    else if (!reqMatched.length && reqUnknown.length) status = "unknown";
    else if (reqMatched.length === required) status = "inside";
    else if (reqMatched.length > 0) status = "boundary";
    else status = "outside";
    var reasons = [];
    if (seed) reasons.push("seed member of the created basis");
    if (!sig) reasons.push("no OPE position for this instance");
    if (blocked.length) reasons.push("blocked: " + blocked.join(", "));
    if (missing.length) reasons.push("missing: " + missing.join(", "));
    if (unknown.length) reasons.push("unknown: " + unknown.join(", "));
    if (!reasons.length) reasons.push("all required criteria matched");
    return {
      instanceId: inst.id, title: inst.title || inst.id,
      nodeId: inst.canonical && inst.canonical.nodeId || "",
      requirements: (inst.requirements || []).slice(),
      mr: inst.gates && inst.gates.mr || "MR-0", status: status,
      seed: seed, coverage: coverage, matched: matched, missing: missing,
      blocked: blocked, unknown: unknown,
      required: { matched: reqMatched, missing: reqMissing, blocked: reqBlocked, unknown: reqUnknown, total: required },
      reasons: reasons
    };
  }

  function criteriaOf(basis) {
    var d = basis.definition || {}, out = [];
    (d.dimensions || []).forEach(function (x) { out.push({ kind: "dim", id: x.id, required: x.required !== false, threshold: x.threshold }); });
    (d.theories || []).forEach(function (x) { out.push({ kind: "theory", id: x.id, required: x.required !== false }); });
    (d.patterns || []).forEach(function (x) { out.push({ kind: "pattern", id: x.id, required: x.required !== false }); });
    (d.features || []).forEach(function (x) { out.push({ kind: "feature", id: x.id, required: x.required !== false }); });
    (d.contextKinds || []).forEach(function (x) { out.push({ kind: "context", id: x.id, required: x.required !== false }); });
    (d.ports || []).forEach(function (x) { out.push({ kind: "port", id: x.symbol || x.id, required: x.required !== false }); });
    (d.scores || []).forEach(function (x) { out.push({ kind: "score", id: x.axis, required: x.required !== false }); });
    return out;
  }

  P.positionBasis = function (basket, basis, opts) {
    opts = opts || {};
    var c = C();
    if (!basket || !c) return fail("E-POS-BASIS", "basket and core are required");
    var v = P.validateBasis(basis);
    if (!v.ok) return fail("E-POS-BASIS", v.errors.join("; "));
    var selected = (opts.instances || []).slice();
    var seedIds = (basis.seed && basis.seed.instanceIds || []).slice();
    var members = selected.map(function (inst) { return memberPosition(basket, basis, inst, opts); });
    var criteria = criteriaOf(basis);
    var criterionRows = criteria.map(function (cr) {
      var matchedBy = members.filter(function (m) { return m.matched.indexOf(cr.kind + ":" + cr.id) >= 0; }).map(function (m) { return m.instanceId; });
      var blockedBy = members.filter(function (m) { return m.blocked.indexOf(cr.kind + ":" + cr.id) >= 0; }).map(function (m) { return m.instanceId; });
      var unknownBy = members.filter(function (m) { return m.unknown.indexOf(cr.kind + ":" + cr.id) >= 0; }).map(function (m) { return m.instanceId; });
      return {
        kind: cr.kind, id: cr.id, required: cr.required,
        status: matchedBy.length ? "covered" : blockedBy.length ? "blocked" : unknownBy.length ? "unknown" : "uncovered",
        matchedBy: matchedBy, blockedBy: blockedBy, unknownBy: unknownBy
      };
    });
    var requiredRows = criterionRows.filter(function (r) { return r.required; });
    var coveredRows = requiredRows.filter(function (r) { return r.status === "covered"; });
    var optionalRows = criterionRows.filter(function (r) { return !r.required; });
    var statusCounts = {};
    members.forEach(function (m) { statusCounts[m.status] = (statusCounts[m.status] || 0) + 1; });
    var known = criterionRows.filter(function (r) { return r.status !== "unknown"; }).length;
    var coverage = requiredRows.length ? Math.round((coveredRows.length / requiredRows.length) * 1000) / 1000 : null;
    var novelty = { dims: [], theories: [], patterns: [], features: [] };
    var defDims = Object.create(null), defTheories = Object.create(null), defPatterns = Object.create(null), defFeatures = Object.create(null);
    (basis.definition.dimensions || []).forEach(function (x) { defDims[x.id] = 1; });
    (basis.definition.theories || []).forEach(function (x) { defTheories[x.id] = 1; });
    (basis.definition.patterns || []).forEach(function (x) { defPatterns[x.id] = 1; });
    (basis.definition.features || []).forEach(function (x) { defFeatures[x.id] = 1; });
    selected.forEach(function (inst) {
      var sig = signatureOf(inst);
      if (!sig) return;
      Object.keys(sig.dims).forEach(function (k) { if (sig.dims[k] >= P.THRESHOLD && !defDims[k] && novelty.dims.indexOf(k) < 0) novelty.dims.push(k); });
      Object.keys(sig.theories).forEach(function (k) { if (sig.theories[k].status !== "INCOMPATIBLE" && !defTheories[k] && novelty.theories.indexOf(k) < 0) novelty.theories.push(k); });
      Object.keys(sig.patterns).forEach(function (k) { if (["MATCHED", "PARTIAL"].indexOf(sig.patterns[k].status) >= 0 && !defPatterns[k] && novelty.patterns.indexOf(k) < 0) novelty.patterns.push(k); });
      Object.keys(sig.features).forEach(function (k) { if (!defFeatures[k] && novelty.features.indexOf(k) < 0) novelty.features.push(k); });
    });
    ["dims", "theories", "patterns", "features"].forEach(function (k) { novelty[k].sort(); });
    var status = !members.length ? "empty" : statusCounts.blocked ? "blocked" : (statusCounts.inside === members.length ? "positioned" : statusCounts.inside || statusCounts.boundary ? "partial" : statusCounts.unknown === members.length ? "unknown" : "outside");
    return ok({
      basisPosition: {
        schema: "u3ve.basis.created.position/1.0",
        id: basis.id, name: basis.name, version: basis.version, digest: basis.digest,
        origin: basis.origin, purpose: basis.purpose,
        status: status,
        seed: { instanceIds: seedIds, present: seedIds.filter(function (id) { return members.some(function (m) { return m.instanceId === id; }); }) },
        ensemble: { counts: statusCounts, inside: members.filter(function (m) { return m.status === "inside"; }).map(function (m) { return m.instanceId; }), boundary: members.filter(function (m) { return m.status === "boundary"; }).map(function (m) { return m.instanceId; }), outside: members.filter(function (m) { return m.status === "outside"; }).map(function (m) { return m.instanceId; }), blocked: members.filter(function (m) { return m.status === "blocked"; }).map(function (m) { return m.instanceId; }), unknown: members.filter(function (m) { return m.status === "unknown"; }).map(function (m) { return m.instanceId; }) },
        members: members,
        trace: { nodes: uniq(members.map(function (m) { return m.nodeId; }).filter(Boolean)), requirements: uniq(members.reduce(function (acc, m) { return acc.concat(m.requirements || []); }, [])) },
        criteria: criterionRows,
        coverage: { total: criterionRows.length, required: requiredRows.length, covered: coveredRows.length, optional: optionalRows.length, optionalCovered: optionalRows.filter(function (r) { return r.status === "covered"; }).length, known: known, ratio: coverage, status: requiredRows.length && coveredRows.length === requiredRows.length ? "covered" : coveredRows.length ? "partial" : "uncovered" },
        uncovered: criterionRows.filter(function (r) { return r.status === "uncovered"; }).map(function (r) { return r.kind + ":" + r.id; }),
        blocked: criterionRows.filter(function (r) { return r.status === "blocked"; }).map(function (r) { return r.kind + ":" + r.id; }),
        unknown: criterionRows.filter(function (r) { return r.status === "unknown"; }).map(function (r) { return r.kind + ":" + r.id; }),
        novelty: novelty,
        reasons: [
          status === "positioned" ? "all selected members are inside" : "",
          status === "partial" ? "some members are boundary or unknown" : "",
          status === "blocked" ? "a member violates a required criterion" : "",
          status === "outside" ? "no member satisfies the basis" : ""
        ].filter(Boolean)
      }
    });
  };

  function generalPosition(basket, selected, opts) {
    var agg = opts.aggregate ? (opts.aggregate.aggregate || opts.aggregate) : null;
    if (!agg && U.BasisAggregate && U.BasisAggregate.analyze) {
      var a = U.BasisAggregate.analyze(basket, { now: opts.now, registry: opts.registry, weights: opts.weights });
      if (a.ok) agg = a.aggregate;
    }
    var dims = [], theories = [], patterns = [];
    if (agg && agg.left) {
      P.DIMS.forEach(function (id) {
        var d = agg.left.dims && agg.left.dims[id] || {};
        var members = selected.filter(function (inst) {
          var v = inst.positioning && inst.positioning.signature && inst.positioning.signature.dims && inst.positioning.signature.dims[id];
          return isNum(v) && v >= P.THRESHOLD;
        }).map(function (inst) { return inst.id; });
        dims.push({
          id: id, covered: !!d.covered, max: d.max == null ? null : d.max, mean: d.mean == null ? null : d.mean,
          unknown: d.unknown || 0, members: members,
          status: d.covered ? "covered" : (d.max == null ? "unknown" : "absent")
        });
      });
      theories = (agg.right && agg.right.theories || []).map(function (t) {
        return { id: t.id, name: t.name, families: t.families, status: t.status, reachable: !!t.reachable, emergent: !!t.emergent, contributors: (t.contributors || []).slice(), requires: (t.requires || []).slice() };
      });
      patterns = (agg.right && agg.right.patterns || []).map(function (p) {
        return { id: p.id, name: p.name, status: p.status, score: p.score, missing: (p.missing || []).slice() };
      });
    } else {
      P.DIMS.forEach(function (id) {
        var vals = selected.map(function (inst) {
          var v = inst.positioning && inst.positioning.signature && inst.positioning.signature.dims && inst.positioning.signature.dims[id];
          return isNum(v) ? v : null;
        }).filter(isNum);
        dims.push({ id: id, covered: vals.some(function (v) { return v >= P.THRESHOLD; }), max: vals.length ? Math.max.apply(null, vals) : null, mean: vals.length ? Math.round((vals.reduce(function (s, v) { return s + v; }, 0) / vals.length) * 1000) / 1000 : null, unknown: selected.length - vals.length, members: selected.filter(function (inst) { var v = inst.positioning && inst.positioning.signature && inst.positioning.signature.dims && inst.positioning.signature.dims[id]; return isNum(v) && v >= P.THRESHOLD; }).map(function (inst) { return inst.id; }), status: vals.some(function (v) { return v >= P.THRESHOLD; }) ? "covered" : vals.length ? "absent" : "unknown" });
      });
    }
    var coveredDims = dims.filter(function (d) { return d.covered; }).length;
    var reachable = theories.filter(function (t) { return t.reachable; }).length;
    var matchedPatterns = patterns.filter(function (p) { return p.status === "MATCHED" || p.status === "PARTIAL"; }).length;
    return {
      basis: opts.general ? { schema: opts.general.schema, digest: opts.general.digest, summary: U.BasisGeneral && U.BasisGeneral.summary ? U.BasisGeneral.summary(opts.general) : null } : null,
      dimensions: dims,
      theories: theories,
      patterns: patterns,
      coverage: {
        dimensions: { covered: coveredDims, total: P.DIMS.length, ratio: Math.round((coveredDims / P.DIMS.length) * 1000) / 1000 },
        theories: { reachable: reachable, total: theories.length, ratio: theories.length ? Math.round((reachable / theories.length) * 1000) / 1000 : 0 },
        patterns: { matched: matchedPatterns, total: patterns.length, ratio: patterns.length ? Math.round((matchedPatterns / patterns.length) * 1000) / 1000 : 0 }
      },
      unknowns: dims.filter(function (d) { return d.status === "unknown"; }).map(function (d) { return "dim:" + d.id; }).concat(theories.filter(function (t) { return t.status === "BLOCKED"; }).map(function (t) { return "theory:" + t.id; })),
      status: coveredDims ? "positioned" : "unknown"
    };
  }

  function weightedPosition(basket, opts) {
    var W = U.BasisWeights;
    var r = opts.weights ? (opts.weights.weights ? opts.weights : { ok: true, weights: opts.weights }) : (W ? W.build(basket, opts) : null);
    if (!r || !r.ok) return { schema: "u3ve.basis.weights/1.0", axes: [], members: [], coverage: {}, collapse: false, error: r && (r.message || r.code) || "weights unavailable" };
    var w = r.weights;
    var axes = (C().AXES || []).map(function (a) {
      var x = w.aggregate[a] || {};
      return { id: a, mean: x.mean == null ? null : x.mean, min: x.min == null ? null : x.min, max: x.max == null ? null : x.max, known: x.known || 0, unknown: x.unknown || 0, coverage: x.coverage == null ? 0 : x.coverage };
    });
    var knownAxes = axes.filter(function (a) { return a.known > 0; }).length;
    return {
      schema: w.schema, digest: w.digest, axes: axes,
      members: (w.members || []).map(function (m) { return { id: m.id, vector: clone(m.vector), known: m.known, missing: (m.missing || []).slice() }; }),
      coverage: { axes: knownAxes, total: axes.length, ratio: axes.length ? Math.round((knownAxes / axes.length) * 1000) / 1000 : 0 },
      collapse: false
    };
  }

  function realityPosition(basket, eprp) {
    var P0 = PZ();
    var ctx = eprp && eprp.context || null;
    var assertions = eprp && eprp.assertions || [];
    var evidence = eprp && eprp.evidence || [];
    var relations = eprp && eprp.relations || [];
    var kinds = P0 && P0.CONTEXT_KINDS || ["departments", "processes", "assets", "locations", "operatingModes", "products", "contracts", "regulations"];
    var context = kinds.map(function (k) {
      var n = ctx && ctx.scope && ctx.scope[k] ? ctx.scope[k].length : 0;
      return { id: k, count: n, status: n ? "covered" : "unknown" };
    });
    var contradictions = assertions.filter(function (a) { return a.manifestation && a.manifestation.mode === "contradictory"; }).length + relations.filter(function (r) { return r.type === "CONFLICTS_WITH"; }).length;
    var unknown = assertions.filter(function (a) { return a.manifestation && a.manifestation.mode === "unknown"; }).length;
    var verified = evidence.filter(function (e) { return e.verified === true; }).length;
    var coveredContext = context.filter(function (c) { return c.status === "covered"; }).length;
    return {
      context: context,
      counts: { assertions: assertions.length, evidence: evidence.length, verified: verified, relations: relations.length, contradictions: contradictions, unknown: unknown },
      coverage: { context: { covered: coveredContext, total: context.length, ratio: Math.round((coveredContext / context.length) * 1000) / 1000 }, assertions: assertions.length, evidence: evidence.length, relations: relations.length },
      status: !ctx ? "unknown" : contradictions ? "conflicted" : (assertions.length && evidence.length && relations.length ? "positioned" : "partial"),
      unknowns: assertions.filter(function (a) { return a.manifestation && a.manifestation.mode === "unknown"; }).map(function (a) { return a.id; })
    };
  }

  function crossBasis(bases, selected) {
    var conflicts = [], agreements = [];
    for (var i = 0; i < bases.length; i++) for (var j = i + 1; j < bases.length; j++) {
      var a = bases[i], b = bases[j];
      var insideA = a.ensemble.inside.concat(a.ensemble.boundary);
      var insideB = b.ensemble.inside.concat(b.ensemble.boundary);
      selected.forEach(function (inst) {
        var inA = insideA.indexOf(inst.id) >= 0, inB = insideB.indexOf(inst.id) >= 0;
        if (inA && !inB) conflicts.push({ instanceId: inst.id, inside: a.id, outside: b.id });
        else if (!inA && inB) conflicts.push({ instanceId: inst.id, inside: b.id, outside: a.id });
        else if (inA && inB) agreements.push({ instanceId: inst.id, bases: [a.id, b.id] });
      });
    }
    return { agreements: agreements, conflicts: conflicts, status: conflicts.length ? "conflicted" : "consistent" };
  }

  P.position = function (basket, opts) {
    opts = opts || {};
    var c = C(), p0 = PZ();
    if (!basket || !c || !p0) return fail("E-POS", "basis modules are not loaded");
    var eprp = opts.eprp || c.eprpOf(basket) || {};
    var selection = opts.selection || c.selectEnsemble(basket, opts.policy || {});
    var selected = (basket.instances || []).filter(function (i) { return (selection.selected || []).indexOf(i.id) >= 0; });
    var generalR = opts.general ? (opts.general.general ? opts.general : { ok: true, general: opts.general }) : (U.BasisGeneral ? U.BasisGeneral.build(opts.registry || U.BasisRegistryData, { now: opts.now }) : null);
    var general = generalR && generalR.ok ? generalR.general : null;
    var generalPos = generalPosition(basket, selected, { now: opts.now, registry: opts.registry, aggregate: opts.aggregate, weights: opts.weights, general: general });
    var weighted = weightedPosition(basket, { now: opts.now, weights: opts.weights });
    var bases = [];
    var basisErrors = [];
    P.bases(basket).forEach(function (b) {
      var r = P.positionBasis(basket, b, { instances: selected });
      if (r.ok) bases.push(r.basisPosition); else basisErrors.push({ id: b.id, code: r.code, message: r.message });
    });
    var reality = realityPosition(basket, eprp);
    var model = null;
    if (opts.topology && U.BasisTopology) {
      var t = opts.topology.topology || opts.topology;
      model = { schema: t.schema, digest: t.digest, groups: (t.groups || []).length, candidates: (t.portfolio && t.portfolio.candidates || []).length, unmodeled: (t.unmodeled || []).length, gaps: (t.gaps || []).length };
    }
    var cross = crossBasis(bases, selected);
    var unknowns = uniq(generalPos.unknowns.concat(weighted.axes.filter(function (a) { return !a.known; }).map(function (a) { return "axis:" + a.id; })).concat(reality.unknowns.map(function (x) { return "assertion:" + x; })).concat(bases.reduce(function (a, b) { return a.concat(b.uncovered.map(function (x) { return b.id + ":" + x; })); }, [])));
    var conflicts = cross.conflicts.slice();
    if (reality.status === "conflicted") conflicts.push({ kind: "reality" });
    var summary = {
      status: !selected.length ? "unpositioned" : conflicts.length ? "conflicted" : unknowns.length ? "partial" : "positioned",
      members: selected.length,
      general: generalPos.coverage.dimensions,
      weighted: weighted.coverage,
      created: { total: bases.length, positioned: bases.filter(function (b) { return b.status === "positioned"; }).length, partial: bases.filter(function (b) { return b.status === "partial"; }).length, unknown: bases.filter(function (b) { return b.status === "unknown" || b.status === "empty"; }).length },
      reality: reality.status, model: model ? "available" : "not-attached",
      unknowns: unknowns.length, conflicts: conflicts.length
    };
    var position = {
      schema: P.SCHEMA, version: P.VERSION,
      identity: {
        id: "pos-" + hash(str(basket.id) + "|" + str(basket.digest) + "|" + selection.selected.join(",")).slice(0, 10),
        basisId: basket.id, revision: basket.revision || null, sourceDigest: basket.digest || c.digestOf(c.contentForDigest(basket)),
        generatedAt: opts.now || ""
      },
      ensemble: { selection: clone(selection), members: selected.map(function (i) { return { id: i.id, title: i.title, status: i.status, mr: i.gates && i.gates.mr || "MR-0" }; }) },
      trace: { nodes: uniq(selected.map(function (i) { return i.canonical && i.canonical.nodeId; }).filter(Boolean)), requirements: uniq(selected.reduce(function (acc, i) { return acc.concat(i.requirements || []); }, [])) },
      general: generalPos,
      weighted: weighted,
      created: { schema: P.BASIS_SET_SCHEMA, bases: bases, errors: basisErrors, total: bases.length },
      reality: reality,
      model: model,
      cross: cross,
      unknowns: unknowns,
      conflicts: conflicts,
      summary: summary,
      provenance: { rule: "positioning/1.0", general: general && general.digest || null, weighted: weighted.digest || null, created: bases.map(function (b) { return b.digest; }), aggregate: opts.aggregate && (opts.aggregate.digest || opts.aggregate.aggregate && opts.aggregate.aggregate.digest) || null },
      digest: ""
    };
    position.digest = digest(contentForDigest(position));
    return ok({ position: position });
  };

  P.summary = function (position) {
    if (!position) return null;
    return {
      schema: position.schema, digest: position.digest, id: position.identity && position.identity.id,
      status: position.summary && position.summary.status,
      general: position.general && position.general.coverage.dimensions,
      weighted: position.weighted && position.weighted.coverage,
      created: position.summary && position.summary.created,
      unknowns: (position.unknowns || []).length, conflicts: (position.conflicts || []).length,
      reality: position.reality && position.reality.status
    };
  };

  P.toMarkdown = function (position) {
    if (!position) return "";
    var L = ["# Позиционирование ансамбля", ""];
    L.push("- Схема: `" + position.schema + "`");
    L.push("- Дайджест: `" + position.digest + "`");
    L.push("- Статус: **" + (position.summary && position.summary.status || "—") + "**");
    L.push("- Экземпляров: **" + (position.ensemble && position.ensemble.members.length || 0) + "**");
    L.push("", "## Общий базис", "");
    L.push("| Измерение | Статус | Max | Mean | Unknown |");
    L.push("|---|---|---|---|---|");
    (position.general && position.general.dimensions || []).forEach(function (d) { L.push("| " + d.id + " | " + d.status + " | " + (d.max == null ? "—" : d.max) + " | " + (d.mean == null ? "—" : d.mean) + " | " + d.unknown + " |"); });
    L.push("", "## Взвешенный базис · восемь осей", "");
    L.push("| Ось | Mean | Min | Max | Покрытие |");
    L.push("|---|---|---|---|---|");
    (position.weighted && position.weighted.axes || []).forEach(function (a) { L.push("| " + a.id + " | " + (a.mean == null ? "—" : a.mean) + " | " + (a.min == null ? "—" : a.min) + " | " + (a.max == null ? "—" : a.max) + " | " + a.known + " |"); });
    L.push("", "## Созидаемые базисы", "");
    if (!(position.created && position.created.bases || []).length) L.push("- Ни одного базиса не создано.");
    (position.created && position.created.bases || []).forEach(function (b) {
      L.push("### " + b.name + " · v" + b.version);
      L.push("");
      L.push("- Статус: **" + b.status + "**");
      L.push("- Внутри: " + (b.ensemble.inside.join(", ") || "—"));
      L.push("- На границе: " + (b.ensemble.boundary.join(", ") || "—"));
      L.push("- Вне: " + (b.ensemble.outside.join(", ") || "—"));
      L.push("- Неизвестно: " + (b.ensemble.unknown.join(", ") || "—"));
      L.push("- Покрытие критериев: " + (b.coverage.ratio == null ? "—" : Math.round(b.coverage.ratio * 100) + "%"));
      if (b.uncovered.length) L.push("- Не покрыто: " + b.uncovered.join(", "));
      L.push("");
    });
    L.push("## Реальность", "");
    L.push("- Контекст: " + (position.reality && position.reality.coverage.context.covered) + "/" + (position.reality && position.reality.coverage.context.total));
    L.push("- Утверждения: " + (position.reality && position.reality.counts.assertions));
    L.push("- Доказательства: " + (position.reality && position.reality.counts.evidence) + ", verified " + (position.reality && position.reality.counts.verified));
    L.push("- Связи: " + (position.reality && position.reality.counts.relations));
    L.push("- Противоречия: " + (position.reality && position.reality.counts.contradictions));
    L.push("", "## Неизвестное и конфликты", "");
    L.push("- Unknowns: " + ((position.unknowns || []).join(", ") || "—"));
    L.push("- Conflicts: " + ((position.conflicts || []).map(function (c) { return c.instanceId || c.kind || "—"; }).join(", ") || "—"));
    L.push("");
    return L.join("\n");
  };

  U.BasisPositions = P;
  if (typeof module !== "undefined" && module.exports) module.exports = P;
})(typeof window !== "undefined" ? window : globalThis);

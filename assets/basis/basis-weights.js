/* Weighted basis — eight independent score axes kept as a vector.
   The contract deliberately has no scalar weight and no composite score.
   It exposes member vectors, per-axis aggregates and pairwise channels; the
   aggregate layer may consume the channels, but it must not collapse them. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var W = {};

  W.SCHEMA = "u3ve.basis.weights/1.0";
  W.POLICY_SCHEMA = "u3ve.basis.weights.policy/1.0";
  W.FALLBACK_AXES = ["similarity", "applicability", "importance", "consequences", "urgency", "frequency", "confidence", "dataCompleteness"];

  function str(x) { return x == null ? "" : String(x); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }
  function digest(v) {
    if (U.BasisCore && U.BasisCore.digestOf) return U.BasisCore.digestOf(v);
    if (U.CanonicalJSON && U.FNV1a) return "fnv1a-64:" + U.FNV1a.hex64(U.CanonicalJSON.stringify(v));
    return "";
  }
  function axes() { return (U.BasisCore && U.BasisCore.AXES) || W.FALLBACK_AXES; }
  function activeInstances(basket, opts) {
    var statuses = (opts && opts.statuses) || ["in-basket", "candidate", "deferred"];
    var ids = opts && opts.instanceIds ? Object.create(null) : null;
    if (ids) opts.instanceIds.forEach(function (id) { ids[id] = 1; });
    return ((basket && basket.instances) || []).filter(function (i) {
      return statuses.indexOf(i.status) >= 0 && (!ids || ids[i.id]);
    });
  }
  function vectorOf(inst) {
    var C = U.BasisCore || {}, meta = C.AXIS_META || {};
    var values = {}, normalized = {}, known = 0, missing = [];
    axes().forEach(function (a) {
      var raw = inst && inst.scores && inst.scores[a] || {};
      var v = isNum(raw.value) ? raw.value : null;
      values[a] = v;
      normalized[a] = v == null ? null : Math.round((v / 5) * 1000) / 1000;
      if (v == null) missing.push(a); else known++;
    });
    return {
      values: values,
      normalized: normalized,
      known: known,
      missing: missing,
      meta: { axes: axes().slice(), scale: { min: 0, max: 5 }, collapse: false, labels: Object.keys(meta).reduce(function (o, k) { o[k] = meta[k]; return o; }, {}) }
    };
  }

  W.build = function (basket, opts) {
    opts = opts || {};
    if (!basket) return fail("E-WEIGHTS-EMPTY", "Базис не передан");
    var insts = activeInstances(basket, opts);
    if (!insts.length) return fail("E-WEIGHTS-EMPTY", "В базисе нет активных экземпляров");
    var members = insts.map(function (inst) {
      var v = vectorOf(inst);
      return {
        id: inst.id,
        nodeId: inst.canonical && inst.canonical.nodeId || "",
        title: inst.title || inst.id,
        status: inst.status,
        block: inst.canonical && inst.canonical.block || "",
        layer: inst.canonical && inst.canonical.layer || "",
        vector: v.values,
        normalized: v.normalized,
        known: v.known,
        missing: v.missing
      };
    });
    var aggregate = {};
    axes().forEach(function (a) {
      var vals = members.map(function (m) { return m.vector[a]; }).filter(isNum);
      var sum = vals.reduce(function (s, x) { return s + x; }, 0);
      aggregate[a] = {
        known: vals.length,
        unknown: members.length - vals.length,
        sum: vals.length ? sum : null,
        mean: vals.length ? Math.round((sum / vals.length) * 1000) / 1000 : null,
        min: vals.length ? Math.min.apply(null, vals) : null,
        max: vals.length ? Math.max.apply(null, vals) : null,
        coverage: members.length ? Math.round((vals.length / members.length) * 1000) / 1000 : 0
      };
    });
    var weights = {
      schema: W.SCHEMA,
      policy: {
        schema: W.POLICY_SCHEMA,
        collapse: false,
        missing: "exclude-from-axis-aggregate",
        scale: { min: 0, max: 5 },
        axes: axes().slice(),
        note: "Восемь осей остаются раздельными; ни один потребитель не получает свёрнутый балл."
      },
      members: members,
      aggregate: aggregate,
      digest: ""
    };
    weights.digest = digest(contentForDigest(weights));
    return ok({ weights: weights, counts: W.summary(weights) });
  };

  function contentForDigest(weights) {
    var c = clone(weights);
    delete c.digest;
    return c;
  }

  W.validate = function (weights) {
    var errors = [];
    if (!weights || typeof weights !== "object") return { ok: false, errors: ["weights is not an object"] };
    if (weights.schema !== W.SCHEMA) errors.push("schema must be " + W.SCHEMA);
    if (!weights.policy || weights.policy.schema !== W.POLICY_SCHEMA) errors.push("policy is missing");
    if (weights.policy && weights.policy.collapse !== false) errors.push("collapse must be false");
    if (weights.score != null || weights.weight != null) errors.push("a scalar score/weight is forbidden");
    if (!Array.isArray(weights.members)) errors.push("members must be an array");
    (weights.members || []).forEach(function (m) {
      if (!m || !str(m.id)) errors.push("member without id");
      axes().forEach(function (a) {
        if (!m || !m.vector || !Object.prototype.hasOwnProperty.call(m.vector, a)) errors.push("member " + (m && m.id) + " misses axis " + a);
        else if (m.vector[a] != null && (!isNum(m.vector[a]) || m.vector[a] < 0 || m.vector[a] > 5)) errors.push("member " + m.id + " has invalid " + a);
      });
    });
    if (weights.digest && weights.digest !== digest(contentForDigest(weights))) errors.push("digest mismatch");
    return { ok: !errors.length, errors: errors };
  };

  W.member = function (weights, id) {
    return ((weights && weights.members) || []).filter(function (m) { return m.id === id; })[0] || null;
  };
  W.vectorFor = function (weights, id) {
    var m = W.member(weights, id);
    return m ? { values: clone(m.vector), normalized: clone(m.normalized), known: m.known, missing: m.missing.slice() } : null;
  };
  W.groupProfile = function (weights, field) {
    if (!weights || !weights.members) return null;
    var groups = Object.create(null);
    weights.members.forEach(function (m) {
      var key = str(m[field] || "—");
      var g = groups[key] = groups[key] || { key: key, members: [], axes: {} };
      g.members.push(m.id);
      axes().forEach(function (a) {
        var x = g.axes[a] = g.axes[a] || { known: 0, sum: 0, unknown: 0 };
        if (isNum(m.vector[a])) { x.known++; x.sum += m.vector[a]; } else x.unknown++;
      });
    });
    var out = Object.create(null);
    Object.keys(groups).sort().forEach(function (key) {
      var g = groups[key];
      var axesOut = {};
      axes().forEach(function (a) {
        var x = g.axes[a];
        axesOut[a] = { known: x.known, unknown: x.unknown, sum: x.known ? Math.round(x.sum * 1000) / 1000 : null, mean: x.known ? Math.round((x.sum / x.known) * 1000) / 1000 : null, coverage: g.members.length ? Math.round((x.known / g.members.length) * 1000) / 1000 : 0 };
      });
      out[key] = { key: key, members: g.members.slice().sort(), axes: axesOut };
    });
    return { schema: "u3ve.basis.weights.groups/1.0", field: field, groups: out, collapse: false };
  };
  W.edgeChannels = function (weights, aId, bId) {
    var a = W.member(weights, aId), b = W.member(weights, bId);
    if (!a || !b) return null;
    var out = {};
    axes().forEach(function (axis) {
      var av = a.vector[axis], bv = b.vector[axis];
      if (!isNum(av) || !isNum(bv)) out[axis] = { known: false, a: av == null ? null : av, b: bv == null ? null : bv };
      else out[axis] = { known: true, a: av, b: bv, min: Math.min(av, bv), mean: Math.round(((av + bv) / 2) * 1000) / 1000, max: Math.max(av, bv), delta: Math.abs(av - bv) };
    });
    return out;
  };
  W.summary = function (weights) {
    if (!weights) return null;
    var agg = weights.aggregate || {};
    return {
      schema: weights.schema, digest: weights.digest,
      members: (weights.members || []).length,
      axes: axes().slice(),
      coverage: axes().reduce(function (o, a) { o[a] = agg[a] ? agg[a].coverage : 0; return o; }, {}),
      means: axes().reduce(function (o, a) { o[a] = agg[a] ? agg[a].mean : null; return o; }, {}),
      collapse: false
    };
  };
  W.toMarkdown = function (weights) {
    if (!weights) return "";
    var L = ["# Взвешенный базис · " + (weights.schema || ""), ""];
    L.push("- Дайджест: `" + weights.digest + "`");
    L.push("- Экземпляров: **" + (weights.members || []).length + "**");
    L.push("- Свёртка: **запрещена**; ниже восемь отдельных осей.");
    L.push("");
    L.push("| Ось | Среднее | Мин | Макс | Покрытие |");
    L.push("|---|---|---|---|---|");
    axes().forEach(function (a) {
      var x = weights.aggregate[a] || {};
      L.push("| " + a + " | " + (x.mean == null ? "—" : x.mean) + " | " + (x.min == null ? "—" : x.min) + " | " + (x.max == null ? "—" : x.max) + " | " + (x.known || 0) + "/" + (weights.members || []).length + " |");
    });
    L.push("");
    return L.join("\n");
  };

  U.BasisWeights = W;
  if (typeof module !== "undefined" && module.exports) module.exports = W;
})(typeof window !== "undefined" ? window : globalThis);

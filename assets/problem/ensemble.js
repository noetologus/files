/* Problem Ensemble Engine (PES): weighting, structural analysis, sparse tensor
   projections and what-if scenarios.  The graph is the semantic source of truth;
   every matrix/tensor below is a derived view rebuilt from the same relations. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};
  var R = PS.Relations, O = PS.Ontology;

  var DEFAULT_WEIGHTS = { importance: 0.25, impact: 0.20, urgency: 0.20, frequency: 0.15, applicability: 0.20 };
  var LAMBDA = 0.30;

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round(v, n) { var p = Math.pow(10, n == null ? 3 : n); return Math.round(v * p) / p; }
  function instances(pf) { return (pf.instances || []).filter(function (x) { return x.status !== "rejected"; }); }
  function indexOf(list) { var m = Object.create(null); list.forEach(function (x, i) { m[x.id] = i; }); return m; }

  function weights(input) {
    var w = {}, sum = 0;
    Object.keys(DEFAULT_WEIGHTS).forEach(function (k) {
      var v = input && input[k] != null ? Number(input[k]) : DEFAULT_WEIGHTS[k];
      if (!isFinite(v) || v < 0) v = DEFAULT_WEIGHTS[k];
      w[k] = v; sum += v;
    });
    if (sum <= 0) { w = clone(DEFAULT_WEIGHTS); sum = 1; }
    Object.keys(w).forEach(function (k) { w[k] = w[k] / sum; });
    return w;
  }

  function localPriority(x, w) {
    w = w || weights();
    var s = 0;
    Object.keys(w).forEach(function (k) { s += w[k] * Number(x.profile && x.profile[k] || 0); });
    return clamp(s, 0, 10);
  }

  /* Direction of influence for priority propagation.
     CAUSES/AMPLIFIES/CONSTRAINS act from source to target.
     "A depends on B" means B influences A, so the influence edge is B -> A. */
  function influenceDirection(rel) {
    if (rel.type === "DEPENDS_ON" || rel.type === "REQUIRES") return "reverse";
    return "forward";
  }
  function isInfluence(rel) {
    return ["CAUSES", "AMPLIFIES", "CONSTRAINS", "DEPENDS_ON", "REQUIRES", "MITIGATES", "CONFLICTS_WITH"].indexOf(rel.type) >= 0;
  }

  function influenceEdges(pf, opts) {
    opts = opts || {};
    var list = instances(pf), idx = indexOf(list), out = [];
    (pf.relations || []).forEach(function (r) {
      if (r.status === "rejected") return;
      if (!isInfluence(r)) return;
      if (idx[r.source] == null || idx[r.target] == null) return;
      var w = R.weightOf(r, { includeProposed: opts.includeProposed !== false, proposedFactor: opts.proposedFactor == null ? 0.55 : opts.proposedFactor });
      if (w <= 0) return;
      var from = r.source, to = r.target;
      if (influenceDirection(r) === "reverse") { from = r.target; to = r.source; }
      if (r.type === "MITIGATES") w = -w; /* a mitigation reduces, it does not add */
      out.push({ from: from, to: to, weight: w, type: r.type, relationId: r.id, status: r.status });
      if (r.type === "CONFLICTS_WITH") out.push({ from: to, to: from, weight: w, type: r.type, relationId: r.id, status: r.status });
    });
    return out;
  }

  function influenceMatrix(pf, opts) {
    var list = instances(pf), idx = indexOf(list), n = list.length;
    var m = [], i, j;
    for (i = 0; i < n; i++) { m.push([]); for (j = 0; j < n; j++) m[i].push(0); }
    influenceEdges(pf, opts).forEach(function (e) {
      var a = idx[e.from], b = idx[e.to];
      if (a == null || b == null) return;
      if (Math.abs(e.weight) > Math.abs(m[a][b])) m[a][b] = e.weight;
    });
    return { ids: list.map(function (x) { return x.id; }), matrix: m };
  }

  function pageRank(matrix, ids, opts) {
    opts = opts || {};
    var n = ids.length, d = opts.damping == null ? 0.85 : opts.damping;
    var rank = [], out = [], i, j;
    for (i = 0; i < n; i++) { rank.push(1 / n); out.push(0); }
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) out[i] += Math.abs(matrix.matrix[i][j]);
    for (var it = 0; it < (opts.iterations || 40); it++) {
      var next = [], base = (1 - d) / n;
      for (i = 0; i < n; i++) next.push(base);
      for (i = 0; i < n; i++) {
        for (j = 0; j < n; j++) {
          var w = Math.abs(matrix.matrix[i][j]);
          if (w <= 0) continue;
          if (out[i] > 0) next[j] += d * rank[i] * w / out[i];
          else next[j] += d * rank[i] / Math.max(1, n);
        }
      }
      var diff = 0;
      for (i = 0; i < n; i++) { diff += Math.abs(next[i] - rank[i]); rank = next; }
      if (diff < 1e-9) break;
    }
    var sum = rank.reduce(function (a, b) { return a + b; }, 0) || 1;
    var outMap = Object.create(null);
    ids.forEach(function (id, i) { outMap[id] = rank[i] / sum; });
    return outMap;
  }

  function systemicLocal(pf, w, opts) {
    opts = opts || {};
    var list = instances(pf), idx = indexOf(list), n = list.length;
    var L = list.map(function (x) { return localPriority(x, w); });
    var E = influenceEdges(pf, opts), lambda = opts.lambda == null ? LAMBDA : Number(opts.lambda);
    var one = L.slice(), cascade = L.slice();
    E.forEach(function (e) {
      var a = idx[e.from], b = idx[e.to];
      if (a == null || b == null) return;
      one[b] += lambda * e.weight * L[a] / 10;
    });
    for (var it = 0; it < (opts.cascadeSteps || 6); it++) {
      var next = L.slice();
      E.forEach(function (e) {
        var a = idx[e.from], b = idx[e.to];
        if (a == null || b == null) return;
        next[b] += lambda * e.weight * cascade[a] / 10;
      });
      cascade = next;
    }
    var out = Object.create(null);
    list.forEach(function (x, i) {
      out[x.id] = { local: clamp(L[i], 0, 10), systemic: clamp(one[i], 0, 10), cascade: clamp(cascade[i], 0, 10) };
    });
    return out;
  }

  function rank(pf, opts) {
    opts = opts || {};
    var w = weights(opts.weights), list = instances(pf), idx = indexOf(list);
    var sl = systemicLocal(pf, w, opts), matrix = influenceMatrix(pf, opts);
    var pr = pageRank(matrix, matrix.ids, opts);
    var rows = list.map(function (x) {
      var i = idx[x.id], lev = sl[x.id].local, elim = 0; /* leverage includes the problem's own pain */
      for (var j = 0; j < matrix.matrix[i].length; j++) {
        var wt = matrix.matrix[i][j];
        if (wt === 0) continue;
        lev += Math.abs(wt) * sl[list[j].id].local / 10;
        if (wt > 0) elim += wt * sl[list[j].id].local; /* solving i removes part of j's driver */
      }
      var conf = Number(x.profile && x.profile.confidence || 0) / 10;
      var pressure = Math.max(0, sl[x.id].systemic - sl[x.id].local);
      var pocs = PS.POCS && opts.index ? PS.POCS.position(x, PS.POCS.nodeOf(opts.index, x), { portfolio: pf }) : null;
      return {
        instanceId: x.id, title: x.title, status: x.status, layer: x.layer,
        profile: clone(x.profile), local: round(sl[x.id].local, 3), systemic: round(sl[x.id].systemic, 3),
        pressure: round(pressure, 3), leverage: round(clamp(lev, 0, 10), 3),
        cascade: round(sl[x.id].cascade, 3), centrality: round(pr[x.id] || 0, 4),
        eliminationEffect: round(elim, 3),
        effect: round(clamp(sl[x.id].local + elim / 10, 0, 10), 3),
        confidenceRank: round(clamp(sl[x.id].local * (0.5 + 0.5 * conf), 0, 10), 3),
        mathReadiness: x.mathReadiness,
        pocsCoverage: pocs ? (12 - pocs.unknowns.length) / 12 : null,
        pocsUnknowns: pocs ? pocs.unknowns : [],
        pocsStructures: pocs ? pocs.mathStructures : []
      };
    });
    var metric = opts.metric || "systemic";
    rows.sort(function (a, b) { return (b[metric] || 0) - (a[metric] || 0); });
    rows.forEach(function (r, i) { r.rank = i + 1; r.band = [i + 1, i + 1]; });

    /* Rank stability: perturb the weight vector and the profile, recompute the
       order, and widen the band.  A single number is never presented as stable
       when the order is not. */
    if (opts.stability !== false) {
      var variants = [];
      for (var k = 0; k < 4; k++) {
        var ww = clone(w);
        Object.keys(ww).forEach(function (key, j) {
          ww[key] = Math.max(0.01, ww[key] * (1 + (k % 2 ? 0.25 : -0.25) * (j % 2 ? 1 : -1)));
        });
        var sum = Object.keys(ww).reduce(function (a, key) { return a + ww[key]; }, 0);
        Object.keys(ww).forEach(function (key) { ww[key] /= sum; });
        var probe = clone(pf);
        probe.instances.forEach(function (x) {
          O.PROFILE_FIELDS.forEach(function (f) {
            if (f === "similarity") return;
            x.profile[f] = clamp(Number(x.profile[f] || 0) + (k % 2 ? 1 : -1), 0, 10);
          });
        });
        var rr = rank(probe, { weights: ww, metric: metric, stability: false, lambda: opts.lambda, includeProposed: opts.includeProposed });
        variants.push(rr);
      }
      rows.forEach(function (r) {
        var lo = r.rank, hi = r.rank;
        variants.forEach(function (vv) {
          var hit = (vv.rows || []).filter(function (x) { return x.instanceId === r.instanceId; })[0];
          if (hit) { lo = Math.min(lo, hit.rank); hi = Math.max(hi, hit.rank); }
        });
        r.band = [lo, hi];
        r.stable = hi - lo <= 2;
      });
    }
    return {
      schema: "u3ve.problem-ranking/1.0", metric: metric, weights: w,
      lambda: opts.lambda == null ? LAMBDA : Number(opts.lambda),
      rows: rows, method: "local profile + directional influence: pressure is incoming, leverage is outgoing; rank band is a sensitivity probe, not a confidence interval"
    };
  }

  function structure(pf, opts) {
    opts = opts || {};
    var list = instances(pf), idx = indexOf(list), n = list.length;
    var parent = list.map(function (_, i) { return i; });
    function find(i) { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; }
    function union(a, b) { a = find(a); b = find(b); if (a !== b) parent[b] = a; }
    var structural = (pf.relations || []).filter(function (r) {
      return r.status !== "rejected" && idx[r.source] != null && idx[r.target] != null && R.isStructural(r.type);
    });
    structural.forEach(function (r) { union(idx[r.source], idx[r.target]); });
    var comps = Object.create(null);
    list.forEach(function (x, i) { var root = find(i); (comps[root] = comps[root] || []).push(x.id); });
    var degree = Object.create(null), outdeg = Object.create(null), indeg = Object.create(null);
    list.forEach(function (x) { degree[x.id] = outdeg[x.id] = indeg[x.id] = 0; });
    structural.forEach(function (r) {
      var a = r.source, b = r.target;
      outdeg[a]++; indeg[b]++; degree[a]++; degree[b]++;
    });
    var hubs = list.map(function (x) { return { instanceId: x.id, title: x.title, degree: degree[x.id] || 0 }; })
      .sort(function (a, b) { return b.degree - a.degree; }).slice(0, 8);
    var isolated = list.filter(function (x) { return (degree[x.id] || 0) === 0; }).map(function (x) { return x.id; });
    var commonCauses = list.filter(function (x) { return (outdeg[x.id] || 0) >= 2; }).map(function (x) { return { instanceId: x.id, title: x.title, out: outdeg[x.id] }; });
    var cycles = [];
    var seen = Object.create(null);
    function dfs(origin, cur, path) {
      if (path.length > 12) return;
      (pf.relations || []).forEach(function (r) {
        if (r.status === "rejected" || !R.isCausal(r.type) || r.source !== cur) return;
        if (r.target === origin) cycles.push(path.concat([origin]));
        else if (!seen[r.target]) { seen[r.target] = 1; dfs(origin, r.target, path.concat([r.target])); seen[r.target] = 0; }
      });
    }
    list.forEach(function (x) { seen[x.id] = 1; dfs(x.id, x.id, [x.id]); seen[x.id] = 0; });
    var conflicts = (pf.relations || []).filter(function (r) { return r.status !== "rejected" && r.type === "CONFLICTS_WITH"; })
      .map(function (r) { return { relationId: r.id, a: r.source, b: r.target, status: r.status, weight: r.weight }; });
    var layers = Object.create(null);
    list.forEach(function (x) { layers[x.layer] = (layers[x.layer] || 0) + 1; });
    return {
      schema: "u3ve.problem-structure/1.0", clusters: Object.keys(comps).map(function (k) { return comps[k]; }),
      clusterCount: Object.keys(comps).length, hubs: hubs, isolated: isolated, commonCauses: commonCauses,
      cycles: cycles, conflicts: conflicts, layers: layers, structuralRelations: structural.length,
      density: n > 1 ? round(2 * structural.length / (n * (n - 1)), 4) : 0
    };
  }

  function tensor(pf, opts) {
    opts = opts || {};
    var list = instances(pf), idx = indexOf(list);
    var types = Object.keys(R.TYPES).filter(function (t) { return t !== "ASSOCIATED_WITH"; });
    var typeIndex = Object.create(null);
    types.forEach(function (t, i) { typeIndex[t] = i; });
    var i = [], j = [], k = [], v = [];
    (pf.relations || []).forEach(function (r) {
      if (r.status === "rejected" || idx[r.source] == null || idx[r.target] == null) return;
      if (typeIndex[r.type] == null) return;
      var w = R.weightOf(r, { includeProposed: opts.includeProposed !== false, proposedFactor: opts.proposedFactor == null ? 0.55 : opts.proposedFactor });
      if (w <= 0) return;
      i.push(idx[r.source]); j.push(idx[r.target]); k.push(typeIndex[r.type]); v.push(round(w, 6));
      if (R.isSymmetric(r.type) && idx[r.target] !== idx[r.source]) {
        i.push(idx[r.target]); j.push(idx[r.source]); k.push(typeIndex[r.type]); v.push(round(w, 6));
      }
    });
    return {
      schema: "u3ve.problem-tensor/1.0", coo: true,
      ids: list.map(function (x) { return x.id; }), types: types,
      shape: [list.length, list.length, types.length], i: i, j: j, k: k, v: v, nonzeros: v.length,
      note: "Sparse COO projection of the typed graph; rebuild it from relations, never store it as the source of truth."
    };
  }
  function slice(t, type) {
    var k = t.types.indexOf(type), out = { type: type, i: [], j: [], v: [] };
    if (k < 0) return out;
    for (var n = 0; n < t.v.length; n++) if (t.k[n] === k) { out.i.push(t.i[n]); out.j.push(t.j[n]); out.v.push(t.v[n]); }
    return out;
  }
  function matricize(t, type) {
    var n = t.shape[0], m = [], i, j;
    for (i = 0; i < n; i++) { m.push([]); for (j = 0; j < n; j++) m[i].push(0); }
    var s = slice(t, type);
    for (var q = 0; q < s.v.length; q++) m[s.i[q]][s.j[q]] += s.v[q];
    return { ids: t.ids.slice(), matrix: m, type: type };
  }
  function layerIncidence(pf) {
    var list = instances(pf), layers = O.LAYERS;
    var rows = list.map(function (x) {
      var set = (x.layers && x.layers.length) ? x.layers : [x.layer];
      return layers.map(function (l) { return set.indexOf(l) >= 0 ? 1 : 0; });
    });
    return { ids: list.map(function (x) { return x.id; }), layers: layers.slice(), rows: rows };
  }

  function scenario(pf, input, opts) {
    opts = opts || {};
    input = input || {};
    var w = weights(opts.weights), list = instances(pf), base = systemicLocal(pf, w, opts);
    var solved = Object.create(null), removed = Object.create(null);
    (input.solve || []).forEach(function (id) { solved[id] = 1; });
    (input.remove || []).forEach(function (id) { removed[id] = 1; });
    var probe = clone(pf);
    var edge = influenceEdges(pf, opts);
    var affected = Object.create(null), resolved = [];
    Object.keys(solved).forEach(function (id) { resolved.push(id); });
    Object.keys(removed).forEach(function (id) { resolved.push(id); });
    var after = Object.create(null);
    list.forEach(function (x) {
      if (solved[x.id] || removed[x.id]) { after[x.id] = 0; return; }
      var v = base[x.id].systemic;
      edge.forEach(function (e) {
        if (e.to !== x.id) return;
        if (!solved[e.from] && !removed[e.from]) return;
        /* solving/removing a driver reduces the target's systemic burden by the
           declared edge strength.  A negative edge (mitigation) is left alone. */
        if (e.weight > 0) v -= e.weight * base[e.from].local * (opts.effect == null ? 0.5 : Number(opts.effect));
        affected[x.id] = (affected[x.id] || 0) + 1;
      });
      after[x.id] = clamp(v, 0, 10);
    });
    var rows = list.map(function (x) {
      return { instanceId: x.id, title: x.title, before: round(base[x.id].systemic, 3), after: round(after[x.id] || 0, 3),
        delta: round((after[x.id] || 0) - base[x.id].systemic, 3), resolved: !!solved[x.id] || !!removed[x.id],
        affectedBy: affected[x.id] || 0 };
    }).sort(function (a, b) { return a.delta - b.delta; });
    return {
      schema: "u3ve.problem-scenario/1.0", input: clone(input), rows: rows,
      resolved: resolved, affected: Object.keys(affected).length,
      assumptions: ["solving a problem removes its positive causal burden at the declared edge strength",
        "mitigating edges are not counted as resolved", "the scenario is a graph transformation, not a forecast"]
    };
  }

  PS.Ensemble = {
    DEFAULT_WEIGHTS: DEFAULT_WEIGHTS, LAMBDA: LAMBDA, weights: weights, localPriority: localPriority,
    influenceEdges: influenceEdges, influenceMatrix: influenceMatrix, pageRank: pageRank,
    systemicLocal: systemicLocal, rank: rank, structure: structure,
    tensor: tensor, slice: slice, matricize: matricize, layerIncidence: layerIncidence,
    scenario: scenario
  };
})(typeof window !== "undefined" ? window : globalThis);

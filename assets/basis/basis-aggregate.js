/* Basis aggregate — the layer that treats the basket as one ontological
   object, not as a queue of nodes. It reads the same instance positioning that
   the OPE adapter already produced; it never calls eval, never mutates the
   canonical Atlas nodes and never invents a fact that no member carries.

   Formal core:
   - left basis  : PRB dimensions + aggregate structural coordinates;
   - right basis : UFKB theories and formal patterns, reached through the
                   union of left features and dimensions;
   - correspondence: a requirement closure between dimension sets and theory
                   sets, evaluated per cluster and for the whole basis;
   - structure  : attribute hypergraph, formal concepts, a 2-skeleton with
                  GF(2) Betti numbers, a transversal matroid and a graph
                  sheaf approximation (H0/H1).
   The result is evidence, not a single score. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var G = {};

  G.SCHEMA = "u3ve.basis.aggregate/1.0";
  G.ENGINE = "basis-aggregate/1.0";
  G.LEFT_STRUCT = [
    { id: "S1", name: "Связность", en: "Integration", rule: "доля реализованных связей между экземплярами" },
    { id: "S2", name: "Замыкание", en: "Closure", rule: "доля решённых соседей" },
    { id: "S3", name: "Согласованность", en: "Coherence", rule: "1 − доля обструкций" },
    { id: "S4", name: "Трассируемость", en: "Traceability", rule: "покрытие требований" },
    { id: "S5", name: "Онтологическая экономия", en: "Economy", rule: "1 − доля избыточных экземпляров" },
    { id: "S6", name: "Эмерджентность", en: "Emergence", rule: "доля теорий, достижимых только агрегатом" },
    { id: "S7", name: "Разнообразие", en: "Diversity", rule: "разнообразие блоков и слоёв" },
    { id: "S8", name: "Зрелость", en: "Maturity", rule: "средний МР экземпляров" }
  ];

  function str(x) { return x == null ? "" : String(x); }
  function norm(x) { return str(x).replace(/\s+/g, " ").trim(); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function round(v, n) { var p = Math.pow(10, n == null ? 3 : n); return Math.round(v * p) / p; }
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function uniq(a) { var s = Object.create(null), o = []; (a || []).forEach(function (x) { if (x != null && !s[x]) { s[x] = 1; o.push(x); } }); return o; }
  function byId(a, b) { return str(a).localeCompare(str(b)); }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }

  function registry(opts) { return (opts && opts.registry) || U.BasisRegistryData || null; }
  function core() { return U.BasisCore || null; }
  function digest(v) {
    var C = core();
    if (C && C.digestOf) return C.digestOf(v);
    return "fnv1a-64:" + str(v && v.schema);
  }

  function activeInstances(basket) {
    return (basket.instances || []).filter(function (x) {
      return x.status === "in-basket" || x.status === "candidate" || x.status === "deferred";
    });
  }

  function memberOf(inst) {
    var pos = inst.positioning || {};
    var sig = pos.signature || {};
    var dims = sig.dims || {};
    var features = sig.features || {};
    var present = [];
    Object.keys(features).forEach(function (k) { if (features[k] && features[k].present) present.push(k); });
    var theories = ((pos.alignment && pos.alignment.theories) || []).filter(function (t) { return t.status && t.status !== "INCOMPATIBLE"; });
    var patterns = ((pos.alignment && pos.alignment.patterns) || []).filter(function (p) { return p.status && p.status !== "EXCLUDED"; });
    var families = [];
    theories.forEach(function (t) { String(t.families || "").split("").forEach(function (f) { if (f) families.push(f); }); });
    return {
      id: inst.id, nodeId: inst.canonical && inst.canonical.nodeId,
      label: inst.title || (inst.canonical && inst.canonical.label) || inst.id,
      block: inst.canonical && inst.canonical.block || "—",
      layer: inst.canonical && inst.canonical.layer || "—",
      tags: (inst.canonical && inst.canonical.tags || []).slice(),
      dims: dims, features: present, featureMap: features,
      theories: theories.map(function (t) { return { id: t.id, name: t.name, families: t.families || "", status: t.status, score: t.score }; }),
      patterns: patterns.map(function (p) { return { id: p.id, name: p.name, status: p.status, score: p.score, theories: p.theories || [] }; }),
      families: uniq(families).sort(),
      requirements: (inst.requirements || []).slice(),
      ports: clone(inst.ports || []),
      scores: inst.scores || {},
      mr: inst.gates && inst.gates.mr || "MR-0",
      owner: inst.owner || "",
      stakeholders: (inst.stakeholders || []).slice(),
      evidence: clone(inst.evidence || []),
      statement: inst.statement || "",
      positioned: !!inst.positioning
    };
  }

  function dimValue(m, d) {
    var v = m && m.dims ? m.dims[d] : null;
    return typeof v === "number" && isFinite(v) ? v : null;
  }
  function dimsCovered(m) {
    var out = [];
    ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "X1", "X2"].forEach(function (d) { var v = dimValue(m, d); if (v != null && v >= 0.3) out.push(d); });
    return out;
  }

  function attrSet(m) {
    var a = [];
    m.features.forEach(function (f) { a.push("f:" + f); });
    a.push("b:" + m.block); a.push("l:" + m.layer);
    m.tags.forEach(function (t) { a.push("t:" + t); });
    m.families.forEach(function (f) { a.push("fam:" + f); });
    m.requirements.forEach(function (r) { a.push("req:" + r); });
    return uniq(a).sort(byId);
  }

  function intersect(a, b) {
    var bs = Object.create(null); b.forEach(function (x) { bs[x] = 1; });
    return a.filter(function (x) { return bs[x]; });
  }

  function conceptClusters(members) {
    var attrs = {}, byKey = {};
    members.forEach(function (m) { attrs[m.id] = attrSet(m); });
    for (var i = 0; i < members.length; i++) for (var j = i + 1; j < members.length; j++) {
      var shared = intersect(attrs[members[i].id], attrs[members[j].id]);
      if (!shared.length) continue;
      var extent = members.filter(function (m) { return shared.every(function (a) { return attrs[m.id].indexOf(a) >= 0; }); }).map(function (m) { return m.id; }).sort(byId);
      if (extent.length < 2) continue;
      var intent = attrs[extent[0]].slice();
      extent.forEach(function (id) { intent = intersect(intent, attrs[id]); });
      var key = extent.join("|");
      if (!byKey[key] || intent.length > byKey[key].intent.length) byKey[key] = { extent: extent, intent: intent };
    }
    var list = Object.keys(byKey).map(function (k) { return byKey[k]; });
    list.sort(function (a, b) {
      return b.extent.length - a.extent.length || b.intent.length - a.intent.length || a.extent.join("|").localeCompare(b.extent.join("|"));
    });
    var out = [], seen = Object.create(null);
    list.forEach(function (c) {
      var key = c.extent.join("|");
      if (seen[key]) return; seen[key] = 1;
      out.push(c);
    });
    return out.slice(0, 10);
  }

  function buildGraph(members, weights) {
    var attrs = {}, edges = [], edgeMap = {};
    members.forEach(function (m) { attrs[m.id] = attrSet(m); });
    for (var i = 0; i < members.length; i++) for (var j = i + 1; j < members.length; j++) {
      var a = members[i], b = members[j];
      var shared = intersect(attrs[a.id], attrs[b.id]);
      var w = shared.length;
      var reasons = shared.slice(0, 5);
      if (a.block === b.block) { w += 1; reasons.push("block:" + a.block); }
      if (a.layer === b.layer) { w += 0.5; reasons.push("layer:" + a.layer); }
      if (w <= 0) continue;
      var key = a.id + "|" + b.id;
      var edge = { from: a.id, to: b.id, weight: round(w, 2), reasons: uniq(reasons).slice(0, 6) };
      if (weights && U.BasisWeights && U.BasisWeights.edgeChannels) {
        var channels = U.BasisWeights.edgeChannels(weights, a.id, b.id);
        if (channels) edge.channels = channels;
      }
      edgeMap[key] = edge;
    }
    Object.keys(edgeMap).forEach(function (k) { edges.push(edgeMap[k]); });
    edges.sort(function (a, b) { return b.weight - a.weight || a.from.localeCompare(b.from) || a.to.localeCompare(b.to); });
    return { nodes: members.map(function (m) { return m.id; }), edges: edges };
  }

  function components(members, graph) {
    var adj = {}, seen = {}, out = [];
    members.forEach(function (m) { adj[m.id] = []; });
    graph.edges.forEach(function (e) { adj[e.from].push(e.to); adj[e.to].push(e.from); });
    members.forEach(function (m) {
      if (seen[m.id]) return;
      var q = [m.id], comp = []; seen[m.id] = 1;
      while (q.length) {
        var x = q.shift(); comp.push(x);
        (adj[x] || []).forEach(function (y) { if (!seen[y]) { seen[y] = 1; q.push(y); } });
      }
      out.push(comp.sort(byId));
    });
    return out;
  }

  function rankGF2(rows, cols) {
    var m = rows.map(function (r) { return r.slice(); }), r = 0;
    for (var c = 0; c < cols && r < m.length; c++) {
      var p = -1;
      for (var i = r; i < m.length; i++) if (m[i][c]) { p = i; break; }
      if (p < 0) continue;
      var t = m[r]; m[r] = m[p]; m[p] = t;
      for (var k = 0; k < m.length; k++) {
        if (k !== r && m[k][c]) for (var j = c; j < cols; j++) m[k][j] ^= m[r][j];
      }
      r++;
    }
    return r;
  }

  function simplicial(members, graph) {
    var idx = {}, adj = {};
    members.forEach(function (m, i) { idx[m.id] = i; adj[m.id] = Object.create(null); });
    graph.edges.forEach(function (e) { adj[e.from][e.to] = 1; adj[e.to][e.from] = 1; });
    var edges = graph.edges.map(function (e) { return [e.from, e.to]; });
    var triangles = [];
    for (var i = 0; i < members.length; i++) for (var j = i + 1; j < members.length; j++) for (var k = j + 1; k < members.length; k++) {
      var a = members[i].id, b = members[j].id, c = members[k].id;
      if (adj[a][b] && adj[b][c] && adj[a][c]) triangles.push([a, b, c]);
    }
    var d1 = members.map(function () { return new Array(edges.length).fill(0); });
    edges.forEach(function (e, j) { d1[idx[e[0]]][j] = 1; d1[idx[e[1]]][j] = 1; });
    var d2 = edges.map(function () { return new Array(triangles.length).fill(0); });
    var ekey = {};
    edges.forEach(function (e, j) { ekey[e[0] + "|" + e[1]] = j; ekey[e[1] + "|" + e[0]] = j; });
    triangles.forEach(function (t, j) {
      [[t[0], t[1]], [t[1], t[2]], [t[0], t[2]]].forEach(function (e) { var i = ekey[e[0] + "|" + e[1]]; if (i != null) d2[i][j] = 1; });
    });
    var r1 = rankGF2(d1, edges.length), r2 = rankGF2(d2, triangles.length);
    var b0 = members.length - r1, b1 = edges.length - r1 - r2, b2 = triangles.length - r2;
    return { vertices: members.length, edges: edges.length, triangles: triangles.length, rank1: r1, rank2: r2, betti: [b0, b1, b2], euler: members.length - edges.length + triangles.length, trianglesList: triangles.slice(0, 20) };
  }

  function rankMatroid(ids, attrs) {
    var match = Object.create(null), rank = 0;
    function dfs(id, seen) {
      var a = attrs[id] || [];
      for (var i = 0; i < a.length; i++) {
        var x = a[i];
        if (seen[x]) continue; seen[x] = 1;
        if (!match[x] || dfs(match[x], seen)) { match[x] = id; return true; }
      }
      return false;
    }
    ids.forEach(function (id) { if (dfs(id, Object.create(null))) rank++; });
    return rank;
  }

  function matroid(members) {
    var attrs = {};
    members.forEach(function (m) { attrs[m.id] = attrSet(m); });
    var ids = members.map(function (m) { return m.id; }).sort(byId);
    var basis = [], r = 0;
    ids.forEach(function (id) {
      var nr = rankMatroid(basis.concat([id]), attrs);
      if (nr > r) { basis.push(id); r = nr; }
    });
    var circuits = [];
    ids.filter(function (id) { return basis.indexOf(id) < 0; }).forEach(function (id) {
      var c = [id], cur = rankMatroid(c, attrs);
      basis.forEach(function (b) {
        if (cur === c.length) { c.push(b); cur = rankMatroid(c, attrs); }
      });
      if (cur < c.length) {
        var min = c.slice();
        c.forEach(function (x) {
          var t = min.filter(function (y) { return y !== x; });
          if (t.length && rankMatroid(t, attrs) < t.length) min = t;
        });
        circuits.push(min.sort(byId));
      }
    });
    var closure = basis.slice();
    ids.forEach(function (id) {
      if (basis.indexOf(id) >= 0) return;
      if (rankMatroid(basis.concat([id]), attrs) === r) closure.push(id);
    });
    return { rank: r, basis: basis, circuits: circuits, redundant: ids.length - r, closure: closure.sort(byId), closurePct: ids.length ? round(closure.length / ids.length) : 0 };
  }

  function sheaf(members, graph) {
    var adj = {}, seen = {}, comps = [];
    members.forEach(function (m) { adj[m.id] = []; });
    graph.edges.forEach(function (e) { adj[e.from].push(e.to); adj[e.to].push(e.from); });
    members.forEach(function (m) {
      if (seen[m.id]) return;
      var q = [m.id], c = []; seen[m.id] = 1;
      while (q.length) { var x = q.shift(); c.push(x); (adj[x] || []).forEach(function (y) { if (!seen[y]) { seen[y] = 1; q.push(y); } }); }
      comps.push(c.sort(byId));
    });
    var h0 = comps.length, h1 = Math.max(0, graph.edges.length - members.length + h0);
    var obstructions = [];
    var ports = {};
    members.forEach(function (m) {
      m.ports.forEach(function (p) {
        if (!p.symbol) return;
        var key = p.symbol;
        (ports[key] = ports[key] || []).push({ member: m.id, unit: p.unit || "", scale: p.scale || "", op: p.op || "", value: p.value });
      });
    });
    Object.keys(ports).forEach(function (k) {
      var rows = ports[k];
      for (var i = 0; i < rows.length; i++) for (var j = i + 1; j < rows.length; j++) {
        if (rows[i].member === rows[j].member) continue;
        if (rows[i].unit !== rows[j].unit) obstructions.push({ type: "unit", key: k, a: rows[i].member, b: rows[j].member, detail: "Один символ, разные единицы: " + (rows[i].unit || "—") + " / " + (rows[j].unit || "—") });
        if (rows[i].op && rows[j].op && (rows[i].op !== rows[j].op || rows[i].value !== rows[j].value)) obstructions.push({ type: "limit", key: k, a: rows[i].member, b: rows[j].member, detail: "Один символ, разные пределы" });
      }
    });
    (members || []).forEach(function (m) {
      m.evidence.forEach(function (e) {
        if (e.modelRef && e.digest) {
          members.forEach(function (n) {
            if (n.id <= m.id) return;
            n.evidence.forEach(function (f) {
              if (f.modelRef === e.modelRef && f.digest && f.digest !== e.digest) obstructions.push({ type: "evidence", key: e.modelRef, a: m.id, b: n.id, detail: "Один modelRef, разные дайджесты" });
            });
          });
        }
      });
    });
    return { h0: h0, h1: h1, components: comps, obstructions: obstructions, globalSection: obstructions.length === 0, partialSections: obstructions.length ? Math.max(0, h0 - 1) : h0 };
  }

  function aggregateFeatures(members, graph, simp) {
    var out = {}, levels = {};
    members.forEach(function (m) {
      m.features.forEach(function (f) { out[f] = true; levels[f] = Math.max(levels[f] || 0, (m.featureMap[f] && m.featureMap[f].level) || 0.5); });
    });
    var blocks = uniq(members.map(function (m) { return m.block; })).filter(function (x) { return x && x !== "—"; });
    var layers = uniq(members.map(function (m) { return m.layer; })).filter(function (x) { return x && x !== "—"; });
    var owners = uniq(members.map(function (m) { return m.owner; }).filter(Boolean));
    var models = members.reduce(function (s, m) { return s + m.evidence.filter(function (e) { return e.modelRef; }).length; }, 0);
    var interventions = members.some(function (m) { return (m.theories || []).some(function (t) { return /CONTROL|DECISION|OPT|MULTI/i.test(t.id); }); });
    var causal = members.some(function (m) { return (m.features || []).indexOf("causal_claims") >= 0 || (m.features || []).indexOf("causality") >= 0; });
    var data = members.some(function (m) { return (m.features || []).indexOf("data") >= 0 || (m.features || []).indexOf("series") >= 0; });
    if (graph.nodes.length >= 3 && graph.edges.length >= 2) { out.network = true; levels.network = clamp(graph.edges.length / Math.max(1, graph.nodes.length)); }
    if (simp.betti[1] > 0) { out.structural_cycles = true; levels.structural_cycles = clamp(simp.betti[1] / Math.max(1, graph.edges.length)); }
    if (layers.length >= 2) { out.hierarchy = true; levels.hierarchy = clamp(layers.length / 3); }
    if (owners.length >= 2) { out.parties = true; levels.parties = clamp(owners.length / 3); }
    if (models >= 2) { out.multiple_models = true; levels.multiple_models = clamp(models / 4); }
    if (interventions) { out.interventions = true; levels.interventions = 0.6; }
    if (causal) { out.causality = true; levels.causality = 0.6; }
    if (data) { out.data = true; levels.data = 0.6; }
    if (members.some(function (m) { return !!m.statement; })) { out.problem_statement = true; levels.problem_statement = 0.7; }
    return { present: Object.keys(out).sort(byId), levels: levels, blocks: blocks, layers: layers };
  }

  function aggregateDims(members) {
    var dims = {};
    ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "X1", "X2"].forEach(function (d) {
      var vals = members.map(function (m) { return dimValue(m, d); });
      var known = vals.filter(function (v) { return v != null; });
      var max = known.length ? Math.max.apply(null, known) : null;
      dims[d] = {
        max: max == null ? null : round(max),
        mean: known.length ? round(known.reduce(function (s, v) { return s + v; }, 0) / known.length) : null,
        unknown: vals.length - known.length,
        covered: max != null && max >= 0.3
      };
    });
    return dims;
  }

  function aggregateFor(members, registryData, weights) {
    var graph = buildGraph(members, weights);
    var simp = simplicial(members, graph);
    var feats = aggregateFeatures(members, graph, simp);
    var dims = aggregateDims(members);
    var coveredDims = Object.keys(dims).filter(function (d) { return dims[d].covered; });
    var memberTheoryIds = uniq(members.reduce(function (a, m) { return a.concat(m.theories.map(function (t) { return t.id; })); }, []));
    var memberPatternIds = uniq(members.reduce(function (a, m) { return a.concat(m.patterns.filter(function (p) { return p.status === "MATCHED" || p.status === "PARTIAL"; }).map(function (p) { return p.id; })); }, []));
    var patterns = (registryData && registryData.patterns || []).map(function (p) {
      var req = p.required || [], forb = p.forbidden || [];
      var have = req.filter(function (f) { return feats.present.indexOf(f) >= 0; });
      var bad = forb.filter(function (f) { return feats.present.indexOf(f) >= 0; });
      var status = bad.length ? "EXCLUDED" : have.length === req.length && req.length ? "MATCHED" : have.length ? "PARTIAL" : "EXCLUDED";
      var memberStatus = "EXCLUDED";
      members.forEach(function (m) {
        m.patterns.forEach(function (x) { if (x.id === p.id && (x.status === "MATCHED" || (x.status === "PARTIAL" && memberStatus !== "MATCHED"))) memberStatus = x.status; });
      });
      return { id: p.id, name: p.name, status: status, score: req.length ? round(have.length / req.length) : 0, required: req, missing: req.filter(function (f) { return feats.present.indexOf(f) < 0; }), theories: p.theories || [], memberStatus: memberStatus, emergent: (status === "MATCHED" || status === "PARTIAL") && memberStatus === "EXCLUDED" };
    });
    var STATUS_ORDER = { "INCOMPATIBLE": 0, "POTENTIAL_MATCH": 1, "STRUCTURALLY_MATCHED": 2, "ASSUMPTIONS_CHECKED": 3, "DATA_READY": 4, "MODEL_CONSTRUCTED": 5, "MODEL_VALIDATED": 6, "CONTEXT_VALIDATED": 7 };
    function covers(m, req) { return req.every(function (d) { var v = dimValue(m, d); return v != null && v >= 0.3; }); }
    var theories = (registryData && registryData.ufkb && registryData.ufkb.theories || []).map(function (t) {
      var req = t.requires || [];
      var have = req.filter(function (d) { return coveredDims.indexOf(d) >= 0; });
      var reachable = req.length === 0 || have.length === req.length;
      var memberStatus = null, memberReachable = false;
      members.forEach(function (m) {
        m.theories.forEach(function (x) {
          if (x.id !== t.id) return;
          memberReachable = true;
          if (!memberStatus || (STATUS_ORDER[x.status] || 0) > (STATUS_ORDER[memberStatus] || 0)) memberStatus = x.status;
        });
      });
      var singleMemberCovers = members.some(function (m) { return covers(m, req); });
      var contributors = members.filter(function (m) { return req.some(function (d) { var v = dimValue(m, d); return v != null && v >= 0.3; }); }).map(function (m) { return m.id; });
      var emergent = reachable && !singleMemberCovers && contributors.length >= 2;
      return {
        id: t.id, name: t.name, families: t.families || "", requires: req, reachable: reachable,
        status: reachable ? (emergent ? "EMERGENT" : "REACHABLE") : (memberReachable ? "MEMBER_ONLY" : "BLOCKED"),
        memberStatus: memberStatus, emergent: emergent,
        contributors: contributors, synergy: emergent, assumptions: t.assumptions || "", limitations: t.limitations || ""
      };
    });
    var reachable = theories.filter(function (t) { return t.reachable; });
    var emergent = reachable.filter(function (t) { return t.emergent; });
    var synergy = reachable.filter(function (t) { return t.synergy; });
    var families = {};
    (registryData && registryData.ufkb && registryData.ufkb.families || []).forEach(function (f) {
      var id = f[0], all = theories.filter(function (t) { return String(t.families).indexOf(id) >= 0; });
      families[id] = {
        id: id, name: f[1], total: all.length,
        reachable: all.filter(function (t) { return t.reachable; }).length,
        emergent: all.filter(function (t) { return t.emergent; }).length,
        memberOnly: all.filter(function (t) { return t.status === "MEMBER_ONLY"; }).length,
        coverage: all.length ? round(all.filter(function (t) { return t.reachable; }).length / all.length) : 0
      };
    });
    var relational = feats.present.filter(function (f) { return !members.some(function (m) { return m.features.indexOf(f) >= 0; }); });
    return {
      members: members.map(function (m) { return m.id; }),
      left: { dims: dims, coveredDims: coveredDims, features: feats, relationalFeatures: relational, blocks: feats.blocks, layers: feats.layers },
      right: { patterns: patterns, theories: theories, families: families, reachable: reachable.length, emergent: emergent.length, synergy: synergy.length, memberTheoryCount: memberTheoryIds.length, memberPatternCount: memberPatternIds.length },
      structure: { graph: graph, components: components(members, graph), simplicial: simp },
      emergence: {
        emergentTheories: emergent.map(function (t) { return t.id; }),
        emergentPatterns: patterns.filter(function (p) { return p.emergent; }).map(function (p) { return p.id; }),
        relationalFeatures: relational,
        coverageGain: Math.max(0, coveredDims.length - Math.max.apply(null, members.map(function (m) { return dimsCovered(m).length; }).concat([0]))),
        synergyTheories: synergy.map(function (t) { return t.id; }),
        profile: {
          theories: emergent.length,
          patterns: patterns.filter(function (p) { return p.emergent; }).length,
          features: relational.length,
          coverageGain: Math.max(0, coveredDims.length - Math.max.apply(null, members.map(function (m) { return dimsCovered(m).length; }).concat([0]))),
          synergy: synergy.length
        }
      }
    };
  }

  function leftCoordinates(agg, members, basket, opts) {
    var C = core();
    var an = C && C.analytics ? C.analytics(basket) : { closure: { pct: 0 }, trace: { reqTotal: 0, reqCovered: 0 } };
    var n = Math.max(1, members.length);
    var e = agg.structure.graph.edges.length;
    var maxE = Math.max(1, n * (n - 1) / 2);
    var blocks = uniq(members.map(function (m) { return m.block; })).length;
    var layers = uniq(members.map(function (m) { return m.layer; })).length;
    var mr = members.reduce(function (s, m) { return s + (parseInt(String(m.mr).replace("MR-", ""), 10) || 0); }, 0) / n / 3;
    var coords = {};
    ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "X1", "X2"].forEach(function (d) {
      coords[d] = { id: d, name: d, value: agg.left.dims[d].max, source: "PRB", covered: agg.left.dims[d].covered };
    });
    var struct = [
      ["S1", clamp(e / maxE)],
      ["S2", clamp(an.closure && an.closure.pct != null ? an.closure.pct : 0)],
      ["S3", clamp(1 - (agg.structure.sheaf ? agg.structure.sheaf.obstructions.length : 0) / (n + 1))],
      ["S4", clamp(an.trace && an.trace.reqTotal ? an.trace.reqCovered / an.trace.reqTotal : 0)],
      ["S5", clamp(1 - (agg.structure.matroid ? agg.structure.matroid.redundant / n : 0))],
      ["S6", clamp(agg.right.reachable ? agg.right.emergent / agg.right.reachable : 0)],
      ["S7", clamp((blocks + layers) / (2 * n))],
      ["S8", clamp(mr)]
    ];
    struct.forEach(function (x) {
      var meta = G.LEFT_STRUCT.filter(function (m) { return m.id === x[0]; })[0];
      coords[x[0]] = { id: x[0], name: meta ? meta.name : x[0], en: meta ? meta.en : x[0], value: round(x[1]), source: "aggregate", rule: meta ? meta.rule : "" };
    });
    return { coords: coords, covered: Object.keys(coords).filter(function (k) { return coords[k].value >= 0.3; }).length, total: Object.keys(coords).length };
  }

  function correspondence(agg, members, clusters, registryData, weights) {
    var fams = (registryData && registryData.ufkb && registryData.ufkb.families || []).map(function (f) { return f[0]; });
    function row(label, list) {
      var a = aggregateFor(list, registryData, weights);
      var cells = {};
      fams.forEach(function (f) {
        var all = a.right.theories.filter(function (t) { return String(t.families).indexOf(f) >= 0; });
        cells[f] = { reachable: all.filter(function (t) { return t.reachable; }).length, total: all.length, emergent: all.filter(function (t) { return t.emergent; }).length };
      });
      return { id: label, members: list.map(function (m) { return m.id; }), cells: cells, emergent: a.right.emergent, reachable: a.right.reachable };
    }
    var rows = [row("basis", members)];
    clusters.forEach(function (c, i) {
      var list = members.filter(function (m) { return c.extent.indexOf(m.id) >= 0; });
      if (list.length) rows.push(row("C" + (i + 1), list));
    });
    var leftToRight = {};
    ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "X1", "X2"].forEach(function (d) {
      leftToRight[d] = (registryData && registryData.ufkb && registryData.ufkb.theories || []).filter(function (t) { return (t.requires || []).indexOf(d) >= 0; }).length;
    });
    var rightToLeft = {};
    fams.forEach(function (f) {
      var ds = {};
      (registryData && registryData.ufkb && registryData.ufkb.theories || []).forEach(function (t) { if (String(t.families).indexOf(f) >= 0) (t.requires || []).forEach(function (d) { ds[d] = (ds[d] || 0) + 1; }); });
      rightToLeft[f] = ds;
    });
    var allTheories = (registryData && registryData.ufkb && registryData.ufkb.theories || []);
    function F(S) { return allTheories.filter(function (t) { return (t.requires || []).every(function (d) { return S.indexOf(d) >= 0; }); }); }
    function G(T) { var ds = []; T.forEach(function (t) { (t.requires || []).forEach(function (d) { if (ds.indexOf(d) < 0) ds.push(d); }); }); return ds.sort(byId); }
    function closure(S) {
      var seen = {}, dims = S.slice(), theories = [];
      for (var i = 0; i < 12; i++) {
        var T = F(dims);
        var next = G(T);
        var key = next.join("|") + "::" + T.map(function (t) { return t.id; }).join("|");
        if (seen[key]) { theories = T; break; }
        seen[key] = 1; dims = next; theories = T;
      }
      return { dims: dims, theories: theories.map(function (t) { return t.id; }) };
    }
    var starts = [agg.left.coveredDims.slice(), ["D1", "D2"], ["D1", "D4"], ["D2", "D6", "D7"], ["D4", "D6", "D7", "D8"], ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8"]];
    var fixed = [], seenF = {};
    starts.forEach(function (S) {
      var c = closure(S);
      var key = c.dims.join("|") + "::" + c.theories.join("|");
      if (seenF[key]) return; seenF[key] = 1;
      fixed.push({ dims: c.dims, theories: c.theories.slice(0, 20), theoryCount: c.theories.length });
    });
    fixed.sort(function (a, b) { return b.theoryCount - a.theoryCount || a.dims.join("|").localeCompare(b.dims.join("|")); });
    var c0 = closure(agg.left.coveredDims.slice());
    return {
      families: fams, rows: rows, leftToRight: leftToRight, rightToLeft: rightToLeft,
      requirementClosure: {
        leftClosed: c0.dims, rightClosed: c0.theories.slice(0, 20),
        fixedPoints: fixed.slice(0, 5),
        rule: "F(S) = теории, все requires которых лежат в S; G(T) = объединение requires; это оператор замыкания требований, а не доказанное галуа-сопряжение"
      }
    };
  }

  G.analyze = function (basket, opts) {
    opts = opts || {};
    var reg = registry(opts);
    if (!basket) return fail("E-AGG-EMPTY", "Базис не передан");
    var insts = activeInstances(basket);
    if (!insts.length) return fail("E-AGG-EMPTY", "В базисе нет активных экземпляров");
    if (!reg || !reg.patterns || !reg.ufkb) return fail("E-REG", "Реестр dual-basis не загружен");
    var members = insts.map(memberOf);
    var wr = opts.weights || (U.BasisWeights && U.BasisWeights.build ? U.BasisWeights.build(basket, opts) : null);
    var weights = wr && wr.ok ? wr.weights : null;
    var agg = aggregateFor(members, reg, weights);
    var clustersRaw = conceptClusters(members);
    var generic = { "f:objects": 1, "f:states": 1, "f:relations": 1, "f:limits": 1, "f:norms": 1, "f:problem_statement": 1, "f:data": 1, "f:series": 1, "f:choices": 1, "f:objective": 1, "f:measures": 1, "f:uncertainty": 1 };
    var freq = {};
    members.forEach(function (m) { attrSet(m).forEach(function (a) { freq[a] = (freq[a] || 0) + 1; }); });
    function clusterLabel(intent) {
      var cand = intent.filter(function (a) { return !generic[a]; }).sort(function (a, b) { return (freq[a] || 0) - (freq[b] || 0) || a.localeCompare(b); });
      if (!cand.length) cand = intent.slice();
      return cand.slice(0, 3).map(function (x) { return x.replace(/^[a-z]+:/, ""); }).join(" · ");
    }
    var clusters = clustersRaw.map(function (c, i) {
      var list = members.filter(function (m) { return c.extent.indexOf(m.id) >= 0; });
      var a = aggregateFor(list, reg, weights);
      return {
        id: "C" + (i + 1), members: c.extent, intent: c.intent.slice(0, 12), label: clusterLabel(c.intent),
        leftCovered: a.left.coveredDims.length, rightReachable: a.right.reachable, emergent: a.right.emergent,
        families: Object.keys(a.right.families).filter(function (k) { return a.right.families[k].reachable > 0; })
      };
    });
    var mat = matroid(members);
    var sh = sheaf(members, agg.structure.graph);
    agg.structure.matroid = mat;
    agg.structure.sheaf = sh;
    agg.structure.clusters = clusters;
    agg.structure.colimit = {
      objects: members.map(function (m) { return m.id; }),
      morphisms: agg.structure.graph.edges.map(function (e) { return { from: e.from, to: e.to, weight: e.weight, reasons: e.reasons }; }),
      components: agg.structure.components.length,
      clusters: clusters.length,
      carrier: "aggregate",
      note: "Копредел диаграммы экземпляров: объект-носитель, в котором склеены общие признаки, требования и порты."
    };
    agg.left = agg.left || {};
    agg.left.coordinates = leftCoordinates(agg, members, basket, opts);
    agg.correspondence = correspondence(agg, members, clustersRaw, reg, weights);
    agg.weights = weights;
    agg.weighted = weights && U.BasisWeights && U.BasisWeights.groupProfile ? {
      byBlock: U.BasisWeights.groupProfile(weights, "block"),
      byLayer: U.BasisWeights.groupProfile(weights, "layer")
    } : null;
    agg.provenance = {
      engine: G.ENGINE, schema: G.SCHEMA, members: members.map(function (m) { return { id: m.id, nodeId: m.nodeId, title: m.label, mr: m.mr }; }),
      atlasPortfolio: clone(basket.atlasPortfolio || null), generatedAt: opts.now || ""
    };
    agg.basis = { id: basket.id, revision: basket.revision || 1, status: basket.status || "draft", digest: basket.digest || "" };
    agg.schema = G.SCHEMA;
    agg.generatedAt = opts.now || "";
    agg.digest = digest({ schema: G.SCHEMA, basis: agg.basis, left: agg.left, right: agg.right, structure: agg.structure, emergence: agg.emergence, correspondence: agg.correspondence, weights: agg.weights, weighted: agg.weighted, provenance: agg.provenance });
    return ok({ aggregate: agg, members: members, clusters: clusters });
  };

  G.nature = function (aggregate) {
    if (!aggregate) return "portfolio";
    var emergent = aggregate.right ? aggregate.right.emergent : 0;
    var p = aggregate.emergence && aggregate.emergence.profile || {};
    var relational = aggregate.emergence && aggregate.emergence.relationalFeatures || [];
    if (emergent > 0) return "emergent";
    if ((p.coverageGain || 0) > 0 || relational.length > 0) return "aggregate";
    return "portfolio";
  };

  G.summary = function (aggregate) {
    if (!aggregate) return null;
    return {
      schema: aggregate.schema, digest: aggregate.digest,
      basis: aggregate.basis,
      nature: G.nature(aggregate),
      members: aggregate.provenance ? aggregate.provenance.members.length : 0,
      clusters: aggregate.structure && aggregate.structure.clusters ? aggregate.structure.clusters.length : 0,
      leftCovered: aggregate.left && aggregate.left.coordinates ? aggregate.left.coordinates.covered : 0,
      rightReachable: aggregate.right ? aggregate.right.reachable : 0,
      emergent: aggregate.right ? aggregate.right.emergent : 0,
      weights: aggregate.weights && U.BasisWeights ? U.BasisWeights.summary(aggregate.weights) : null,
      betti: aggregate.structure && aggregate.structure.simplicial ? aggregate.structure.simplicial.betti : null,
      globalSection: aggregate.structure && aggregate.structure.sheaf ? aggregate.structure.sheaf.globalSection : null
    };
  };

  G.toMarkdown = function (aggregate) {
    if (!aggregate) return "";
    var L = [], a = aggregate;
    L.push("# Агрегат базиса · " + (a.basis && a.basis.id || "—"));
    L.push("");
    L.push("- Схема: `" + a.schema + "`");
    L.push("- Дайджест: `" + a.digest + "`");
    L.push("- Природа: **" + (G.nature(a) === "emergent" ? "эмерджентный базис" : G.nature(a) === "aggregate" ? "агрегатный базис" : "портфель экземпляров") + "**");
    L.push("- Экземпляров: **" + (a.provenance && a.provenance.members ? a.provenance.members.length : 0) + "**");
    L.push("- Кластеров: **" + (a.structure && a.structure.clusters ? a.structure.clusters.length : 0) + "**");
    L.push("- Левых координат покрыто: **" + (a.left && a.left.coordinates ? a.left.coordinates.covered : 0) + "/" + (a.left && a.left.coordinates ? a.left.coordinates.total : 0) + "**");
    L.push("- Правых теорий достижимо: **" + (a.right ? a.right.reachable : 0) + "**, эмерджентных: **" + (a.right ? a.right.emergent : 0) + "**");
    L.push("");
    if (a.weights && U.BasisWeights) {
      L.push("## Взвешенный базис");
      L.push("");
      L.push("| Ось | Среднее | Покрытие |");
      L.push("|---|---|---|");
      Object.keys(a.weights.aggregate || {}).forEach(function (k) {
        var x = a.weights.aggregate[k];
        L.push("| " + k + " | " + (x.mean == null ? "—" : x.mean) + " | " + x.known + "/" + (a.weights.members || []).length + " |");
      });
      L.push("");
    }
    L.push("## Эмерджентность");
    L.push("");
    L.push("| Ось | Значение |");
    L.push("|---|---|");
    var p = a.emergence && a.emergence.profile || {};
    Object.keys(p).forEach(function (k) { L.push("| " + k + " | " + p[k] + " |"); });
    L.push("");
    L.push("## Кластеры");
    L.push("");
    L.push("| Кластер | Участники | Левое покрытие | Правые теории | Эмерджентные |");
    L.push("|---|---|---|---|---|");
    (a.structure && a.structure.clusters || []).forEach(function (c) {
      L.push("| " + c.id + " · " + c.label + " | " + c.members.join(", ") + " | " + c.leftCovered + " | " + c.rightReachable + " | " + c.emergent + " |");
    });
    L.push("");
    L.push("## Структура");
    L.push("");
    if (a.structure && a.structure.simplicial) L.push("- Симплициальный комплекс: V=" + a.structure.simplicial.vertices + ", E=" + a.structure.simplicial.edges + ", T=" + a.structure.simplicial.triangles + ", Betti=" + a.structure.simplicial.betti.join("/") + ", Euler=" + a.structure.simplicial.euler);
    if (a.structure && a.structure.matroid) L.push("- Матроид: ранг=" + a.structure.matroid.rank + ", базис=" + a.structure.matroid.basis.join(", ") + ", избыточных=" + a.structure.matroid.redundant);
    if (a.structure && a.structure.sheaf) L.push("- Пучок: H0=" + a.structure.sheaf.h0 + ", H1=" + a.structure.sheaf.h1 + ", глобальное сечение=" + (a.structure.sheaf.globalSection ? "да" : "нет") + ", обструкций=" + a.structure.sheaf.obstructions.length);
    L.push("");
    L.push("## Эмерджентные теории");
    L.push("");
    (a.emergence && a.emergence.emergentTheories || []).forEach(function (id) { L.push("- `" + id + "`"); });
    L.push("");
    return L.join("\n");
  };

  U.BasisAggregate = G;
  if (typeof module !== "undefined" && module.exports) module.exports = G;
})(typeof window !== "undefined" ? window : globalThis);

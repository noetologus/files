/* EPRP discovery — pure domain views over a basket.
   No DOM, no clock, no storage, no network. An ensemble is one object; an
   individual basis is a candidate set-cover, never a claim of proof. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var D = {};

  D.ENSEMBLE_SCHEMA = "u3ve.eprp.ensemble/1.0";
  D.BASIS_SCHEMA = "u3ve.eprp.basis/1.0";
  D.RIGHT_SCHEMA = "u3ve.eprp.right-basis/1.0";
  D.READINESS_SCHEMA = "u3ve.eprp.readiness/1.0";
  D.DISCOVERY_SCHEMA = "u3ve.eprp.discovery/1.0";
  D.DISCOVERY_SET_SCHEMA = "u3ve.eprp.discovery-set/1.0";
  D.PRB_DIMS = ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "X1", "X2"];
  D.THRESHOLD = { extent: 0.3, fuzzy: 0.3, probability: 0.5, crisp: 1, interval: 0.3 };

  function str(x) { return x == null ? "" : String(x); }
  function norm(x) { return str(x).replace(/\s+/g, " ").trim(); }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function uniq(a) { var s = Object.create(null), o = []; (a || []).forEach(function (x) { if (x != null && !s[x]) { s[x] = 1; o.push(x); } }); return o; }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }
  function P() { return U.BasisPositioning; }
  function C() { return U.BasisCore; }
  function hash(s) { var p = P(); return p && p.hashText ? p.hashText(s) : String(s); }

  function selectedIds(basket, opts) {
    var c = C(), p = opts.policy || {};
    if (c && c.selectEnsemble) return c.selectEnsemble(basket, p).selected;
    return (basket.instances || []).filter(function (i) { return i.status === "in-basket" || (p.includeCandidate && i.status === "candidate") || (p.includeDeferred && i.status === "deferred"); }).map(function (i) { return i.id; });
  }

  function presenceValue(m) {
    if (!m) return null;
    if (m.mode === "crisp") return m.value === 1 ? 1 : 0;
    if (m.mode === "extent" || m.mode === "probability" || m.mode === "fuzzy") return isNum(m.value) ? m.value : null;
    if (m.mode === "interval") return isNum(m.lower) && isNum(m.upper) ? (m.lower + m.upper) / 2 : null;
    return null;
  }
  function presenceStatus(assertions) {
    var list = assertions || [];
    if (!list.length) return "unknown";
    if (list.some(function (a) { return a.manifestation && a.manifestation.mode === "contradictory"; })) return "contradictory";
    var known = list.filter(function (a) { return a.manifestation && a.manifestation.mode !== "unknown"; });
    if (!known.length) return "unknown";
    var best = 0, any = false;
    known.forEach(function (a) {
      var v = presenceValue(a.manifestation);
      if (v == null) return;
      any = true;
      var threshold = D.THRESHOLD[a.manifestation.mode] == null ? 0.3 : D.THRESHOLD[a.manifestation.mode];
      best = Math.max(best, v >= threshold ? 1 : (v > 0 ? 0.5 : 0));
    });
    if (!any) return "unknown";
    return best >= 1 ? "covered" : (best > 0 ? "partial" : "absent");
  }
  function assertionsFor(eprp, instanceId) {
    var p = P();
    return p && p.assertionsFor ? p.assertionsFor(eprp.assertions, instanceId) : (eprp.assertions || []).filter(function (a) { return a.instanceId === instanceId; });
  }
  function contextTargets(ctx) {
    var out = [];
    if (!ctx) return out;
    var p = P();
    p.CONTEXT_KINDS.forEach(function (k) {
      (ctx.scope && ctx.scope[k] || []).forEach(function (item) {
        out.push({ id: "ctx:" + k + ":" + item.id, kind: "context", contextKind: k, label: item.label, ref: { kind: k, id: item.id } });
      });
    });
    return out;
  }
  function targetStatus(eprp, instanceId, target, instance) {
    if (target.kind === "context") {
      var own = assertionsFor(eprp, instanceId).filter(function (a) {
        var r = a.contextRef || {};
        return r[target.contextKind] === target.ref.id || r[target.contextKind.replace(/s$/, "")] === target.ref.id;
      });
      return presenceStatus(own);
    }
    if (target.kind === "prb") {
      var dims = instance && instance.positioning && instance.positioning.signature && instance.positioning.signature.dims || {};
      var v = dims[target.dim];
      if (v == null) return "unknown";
      return v >= 0.3 ? "covered" : (v > 0 ? "partial" : "absent");
    }
    return "unknown";
  }
  function allTargets(eprp, basket) {
    var out = contextTargets(eprp.context);
    D.PRB_DIMS.forEach(function (d) { out.push({ id: "prb:" + d, kind: "prb", dim: d, label: d }); });
    return out;
  }
  function components(nodes, edges) {
    var adj = {}, seen = {}, out = [];
    nodes.forEach(function (n) { adj[n] = []; });
    edges.forEach(function (e) { if (adj[e.from] && adj[e.to]) { adj[e.from].push(e.to); adj[e.to].push(e.from); } });
    nodes.forEach(function (n) {
      if (seen[n]) return;
      var q = [n], comp = [];
      seen[n] = 1;
      while (q.length) {
        var x = q.shift(); comp.push(x);
        (adj[x] || []).forEach(function (y) { if (!seen[y]) { seen[y] = 1; q.push(y); } });
      }
      out.push(comp.sort());
    });
    out.sort(function (a, b) { return a.join("|").localeCompare(b.join("|")); });
    return out;
  }

  D.ensemble = function (basket, opts) {
    opts = opts || {};
    var p = P(), c = C();
    if (!basket) return fail("E-EPRP-ENSEMBLE", "basket is required");
    if (!p || !c) return fail("E-EPRP-ENSEMBLE", "basis modules are not loaded");
    var eprp = opts.eprp || c.eprpOf(basket);
    var ids = selectedIds(basket, opts);
    var instances = (basket.instances || []).filter(function (i) { return ids.indexOf(i.id) >= 0; });
    if (!instances.length) return fail("E-EPRP-ENSEMBLE", "selection is empty");
    var targets = allTargets(eprp, basket);
    var coverage = { context: { covered: [], partial: [], unknown: [], contradictory: [], absent: [] }, prb: { covered: [], partial: [], unknown: [], contradictory: [], absent: [] }, ufkb: { reachable: [], blocked: [], emergent: [] } };
    var memberCoverage = {};
    instances.forEach(function (inst) {
      memberCoverage[inst.id] = [];
      targets.forEach(function (t) {
        var st = targetStatus(eprp, inst.id, t, inst);
        if (st === "covered" || st === "partial") memberCoverage[inst.id].push(t.id);
      });
    });
    targets.forEach(function (t) {
      var states = instances.map(function (inst) { return targetStatus(eprp, inst.id, t, inst); });
      var st = states.indexOf("contradictory") >= 0 ? "contradictory" : states.indexOf("covered") >= 0 ? "covered" : states.indexOf("partial") >= 0 ? "partial" : states.indexOf("absent") >= 0 ? "absent" : "unknown";
      var bucket = t.kind === "context" ? coverage.context : coverage.prb;
      if (bucket[st]) bucket[st].push(t.id);
    });
    var rel = eprp.relations || [];
    var graph = p.relationGraph(rel);
    var agg = opts.aggregate || null;
    if (agg && agg.right) {
      coverage.ufkb.reachable = (agg.right.theories || []).filter(function (t) { return t.reachable; }).map(function (t) { return t.id; });
      coverage.ufkb.blocked = (agg.right.theories || []).filter(function (t) { return !t.reachable; }).map(function (t) { return t.id; });
      coverage.ufkb.emergent = (agg.right.theories || []).filter(function (t) { return t.emergent; }).map(function (t) { return t.id; });
    } else {
      var rb = D.rightBasis(basket, { eprp: eprp, policy: opts.policy });
      if (rb.ok) (rb.rightBasis.apparatus || []).forEach(function (a) {
        if (a.status === "applicable" || a.status === "conditionally_applicable") coverage.ufkb.reachable.push(a.id);
        else coverage.ufkb.blocked.push(a.id);
      });
    }
    var members = instances.map(function (inst) {
      var own = assertionsFor(eprp, inst.id);
      var summary = p.summarizePresence(own);
      return {
        id: inst.id, title: inst.title, status: inst.status, mr: inst.gates && inst.gates.mr || "MR-0",
        presence: summary, coverage: memberCoverage[inst.id] || [],
        relations: p.relationsFor(rel, inst.id).length,
        evidence: (inst.evidence || []).length,
        why: "covers " + (memberCoverage[inst.id] || []).length + " targets"
      };
    });
    var contradictions = (eprp.assertions || []).filter(function (a) { return a.manifestation && a.manifestation.mode === "contradictory"; }).map(function (a) { return a.id; });
    var unknowns = coverage.context.unknown.concat(coverage.prb.unknown);
    var recommendations = [];
    if (unknowns.length) recommendations.push("Заполнить неизвестные цели: " + unknowns.slice(0, 6).join(", "));
    if (contradictions.length) recommendations.push("Снять противоречия: " + contradictions.join(", "));
    if (!rel.length) recommendations.push("Добавить типизированные связи; без них структура ансамбля пуста.");
    var cycles = p.structuralCycles(rel);
    return ok({
      ensemble: {
        schema: D.ENSEMBLE_SCHEMA,
        selection: { selected: ids, policy: opts.policy || c.defaultSelection(), targets: targets.map(function (t) { return t.id; }) },
        members: members,
        coverage: coverage,
        structure: {
          graph: graph, components: components(graph.nodes, graph.edges),
          centrality: p.centrality(rel), constraints: rel.filter(function (r) { return r.type === "CONSTRAINS"; }).map(function (r) { return r.id; }),
          cycles: cycles, causalFeedback: cycles.filter(function (x) { return x.causalFeedback; })
        },
        dominance: agg && agg.right ? { families: agg.right.families || {}, blocks: agg.left && agg.left.blocks || {} } : { families: {}, blocks: {} },
        emergent: agg && agg.emergence ? clone(agg.emergence) : { theories: [], patterns: [], features: [] },
        unknowns: uniq(unknowns), contradictions: uniq(contradictions), recommendations: recommendations,
        provenance: { rule: "ensemble/1.0", members: ids.slice(), aggregate: agg && agg.digest || null }
      }
    });
  };

  function dimSetOf(inst) {
    var d = inst && inst.positioning && inst.positioning.signature && inst.positioning.signature.dims || {};
    var out = Object.create(null);
    Object.keys(d).forEach(function (k) { if (typeof d[k] === "number" && d[k] >= 0.3) out[k] = d[k]; });
    return out;
  }
  function featureSetOf(inst) {
    var f = inst && inst.positioning && inst.positioning.signature && inst.positioning.signature.features;
    var out = Object.create(null);
    if (Array.isArray(f)) f.forEach(function (x) { if (x) out[String(x)] = 1; });
    else if (f && typeof f === "object") Object.keys(f).forEach(function (k) { if (f[k]) out[k] = 1; });
    return out;
  }
  function theorySetOf(inst) {
    var t = inst && inst.positioning && inst.positioning.alignment && inst.positioning.alignment.theories || [];
    var out = Object.create(null);
    t.forEach(function (x) { if (x && x.id && x.status !== "INCOMPATIBLE") out[x.id] = 1; });
    return out;
  }
  function patternSetOf(inst) {
    var p = inst && inst.positioning && inst.positioning.alignment && inst.positioning.alignment.patterns || [];
    var out = Object.create(null);
    p.forEach(function (x) { if (x && x.id && x.status !== "INCOMPATIBLE") out[x.id] = 1; });
    return out;
  }
  function jaccard(a, b) {
    var aa = Object.keys(a), bb = Object.keys(b);
    if (!aa.length && !bb.length) return 0;
    var inter = aa.filter(function (k) { return b[k]; }).length;
    var union = aa.length + bb.length - inter;
    return union ? Math.round((inter / union) * 1000) / 1000 : 0;
  }
  function compareMatch(a, b) {
    var order = ["features", "dims", "theories", "patterns"];
    for (var i = 0; i < order.length; i++) {
      if (a.match[order[i]] !== b.match[order[i]]) return b.match[order[i]] - a.match[order[i]];
    }
    return a.id.localeCompare(b.id);
  }
  D.selectedPosition = function (basket, instanceId, opts) {
    opts = opts || {};
    var c = C(), p = P();
    if (!basket || !c || !p) return fail("E-EPRP-SELECTED", "basis modules are not loaded");
    var ids = selectedIds(basket, opts);
    var inst = (basket.instances || []).filter(function (i) { return i.id === instanceId; })[0];
    if (!inst) return fail("E-EPRP-SELECTED", "unknown instance: " + instanceId);
    var selected = (basket.instances || []).filter(function (i) { return ids.indexOf(i.id) >= 0; });
    var target = { dims: dimSetOf(inst), features: featureSetOf(inst), theories: theorySetOf(inst), patterns: patternSetOf(inst) };
    var comparisons = selected.filter(function (x) { return x.id !== instanceId; }).map(function (x) {
      var other = { dims: dimSetOf(x), features: featureSetOf(x), theories: theorySetOf(x), patterns: patternSetOf(x) };
      return { id: x.id, title: x.title, match: { features: jaccard(target.features, other.features), dims: jaccard(target.dims, other.dims), theories: jaccard(target.theories, other.theories), patterns: jaccard(target.patterns, other.patterns) } };
    }).sort(compareMatch);
    var nearest = comparisons[0] || null;
    var selectedDims = Object.create(null), selectedTheories = Object.create(null), selectedFeatures = Object.create(null);
    selected.forEach(function (x) {
      Object.keys(dimSetOf(x)).forEach(function (k) { selectedDims[k] = 1; });
      Object.keys(theorySetOf(x)).forEach(function (k) { selectedTheories[k] = 1; });
      Object.keys(featureSetOf(x)).forEach(function (k) { selectedFeatures[k] = 1; });
    });
    var coveredDims = Object.keys(target.dims).filter(function (k) { return selectedDims[k]; });
    var missingDims = Object.keys(selectedDims).filter(function (k) { return !target.dims[k]; });
    var coveredTheories = Object.keys(target.theories).filter(function (k) { return selectedTheories[k]; });
    var missingTheories = Object.keys(selectedTheories).filter(function (k) { return !target.theories[k]; });
    var coveredFeatures = Object.keys(target.features).filter(function (k) { return selectedFeatures[k]; });
    var missingFeatures = Object.keys(selectedFeatures).filter(function (k) { return !target.features[k]; });
    var positioned = Object.keys(target.dims).length || Object.keys(target.features).length || Object.keys(target.theories).length || Object.keys(target.patterns).length;
    var inSelection = ids.indexOf(instanceId) >= 0;
    var status = !selected.length ? "unknown" : !positioned ? "unknown" : inSelection ? "inside" : (nearest && (nearest.match.features > 0 || nearest.match.dims > 0 || nearest.match.theories > 0 || nearest.match.patterns > 0) ? "boundary" : "outside");
    var reasons = [];
    if (!selected.length) reasons.push("selected basis is empty");
    if (inSelection) reasons.push("instance is in the selected basis");
    if (!positioned) reasons.push("instance has no OPE position");
    if (nearest) reasons.push("nearest selected member: " + nearest.id);
    return ok({
      selectedPosition: {
        schema: "u3ve.eprp.selected-position/1.0",
        instanceId: instanceId,
        status: status,
        selected: { ids: ids.slice(), count: selected.length, policy: opts.policy || c.defaultSelection() },
        match: nearest ? { nearest: nearest.id, title: nearest.title, features: nearest.match.features, dims: nearest.match.dims, theories: nearest.match.theories, patterns: nearest.match.patterns } : null,
        distance: nearest ? { features: Math.round((1 - nearest.match.features) * 1000) / 1000, dims: Math.round((1 - nearest.match.dims) * 1000) / 1000, theories: Math.round((1 - nearest.match.theories) * 1000) / 1000, patterns: Math.round((1 - nearest.match.patterns) * 1000) / 1000 } : null,
        coverage: {
          dims: { covered: coveredDims.sort(), missing: missingDims.sort(), total: Object.keys(selectedDims).length, ratio: Object.keys(selectedDims).length ? Math.round((coveredDims.length / Object.keys(selectedDims).length) * 1000) / 1000 : 0 },
          theories: { covered: coveredTheories.sort(), missing: missingTheories.sort(), total: Object.keys(selectedTheories).length, ratio: Object.keys(selectedTheories).length ? Math.round((coveredTheories.length / Object.keys(selectedTheories).length) * 1000) / 1000 : 0 },
          features: { covered: coveredFeatures.sort(), missing: missingFeatures.sort(), total: Object.keys(selectedFeatures).length, ratio: Object.keys(selectedFeatures).length ? Math.round((coveredFeatures.length / Object.keys(selectedFeatures).length) * 1000) / 1000 : 0 }
        },
        reasons: reasons,
        provenance: { rule: "selected-position/1.0", selection: "u3ve.eprp.selection/1.0" }
      }
    });
  };
  D.selectedPositions = function (basket, opts) {
    opts = opts || {};
    return ((basket && basket.instances) || []).map(function (i) {
      var r = D.selectedPosition(basket, i.id, opts);
      return r.ok ? r.selectedPosition : { instanceId: i.id, status: "unknown", error: r.code };
    });
  };

  D.rightBasis = function (basket, opts) {
    opts = opts || {};
    var p = P(), c = C();
    if (!basket) return fail("E-EPRP-RIGHT", "basket is required");
    if (!p || !c) return fail("E-EPRP-RIGHT", "basis modules are not loaded");
    var agg = opts.aggregate || null;
    var ids = selectedIds(basket, opts);
    var covered = agg && agg.left && agg.left.coveredDims || [];
    if (!covered.length) {
      var dimSet = {};
      (basket.instances || []).forEach(function (inst) {
        if (ids.indexOf(inst.id) < 0) return;
        var dims = inst.positioning && inst.positioning.signature && inst.positioning.signature.dims || {};
        Object.keys(dims).forEach(function (d) { if (dims[d] >= 0.3) dimSet[d] = 1; });
      });
      covered = Object.keys(dimSet).sort();
    }
    var theories = agg && agg.right && agg.right.theories || [];
    if (!theories.length && U.BasisRegistryData && U.BasisRegistryData.ufkb && U.BasisRegistryData.ufkb.theories) {
      theories = U.BasisRegistryData.ufkb.theories.map(function (t) { return clone(t); });
    }
    var hardBlocked = {};
    (basket.instances || []).forEach(function (inst) {
      if (ids.indexOf(inst.id) < 0) return;
      var ts = inst.positioning && inst.positioning.alignment && inst.positioning.alignment.theories || [];
      ts.forEach(function (t) { if (t.status === "INCOMPATIBLE") hardBlocked[t.id] = (hardBlocked[t.id] || []).concat([inst.id]); });
    });
    var apparatus = theories.map(function (t) {
      var req = t.requires || [];
      var missing = req.filter(function (d) { return covered.indexOf(d) < 0; });
      var blockedBy = hardBlocked[t.id] || [];
      var status = blockedBy.length || t.status === "BLOCKED" ? "assumption_violation" : (!missing.length ? "applicable" : (missing.length < req.length ? "conditionally_applicable" : "insufficient_data"));
      return {
        id: t.id, family: t.families || "", name: t.name || t.id, theoryRefs: [t.id], requires: req,
        status: status, blocking: missing.concat(blockedBy), blockedBy: blockedBy, missing: missing, evidenceRefs: [],
        action: blockedBy.length ? "Снять жёсткое нарушение предпосылок: " + blockedBy.join(", ") : (missing.length ? "Закрыть: " + missing.join(", ") : "Проверить предпосылки и данные.")
      };
    }).sort(function (a, b) { return a.id.localeCompare(b.id); });
    return ok({ rightBasis: { schema: D.RIGHT_SCHEMA, apparatus: apparatus, selectedTask: opts.formalism || null, provenance: { rule: "right-basis/1.0", aggregate: agg && agg.digest || null } } });
  };

  D.individualBasis = function (basket, opts) {
    opts = opts || {};
    var p = P(), c = C();
    if (!basket) return fail("E-EPRP-BASIS", "basket is required");
    if (!p || !c) return fail("E-EPRP-BASIS", "basis modules are not loaded");
    var eprp = opts.eprp || c.eprpOf(basket);
    var ids = selectedIds(basket, opts);
    var instances = (basket.instances || []).filter(function (i) { return ids.indexOf(i.id) >= 0; });
    if (!instances.length) return fail("E-EPRP-BASIS", "selection is empty");
    var targets = allTargets(eprp, basket);
    var vectors = {};
    instances.forEach(function (inst) {
      vectors[inst.id] = {};
      targets.forEach(function (t) {
        var st = targetStatus(eprp, inst.id, t, inst);
        if (st === "covered" || st === "partial") vectors[inst.id][t.id] = st;
      });
    });
    var covered = {}, chosen = [];
    function gain(id) { return Object.keys(vectors[id]).filter(function (t) { return !covered[t]; }).length; }
    while (true) {
      var best = null, bestGain = 0;
      instances.forEach(function (inst) {
        if (chosen.indexOf(inst.id) >= 0) return;
        var g = gain(inst.id);
        if (g > bestGain || (g === bestGain && g > 0 && (!best || inst.id.localeCompare(best) < 0))) { best = inst.id; bestGain = g; }
      });
      if (!best || bestGain <= 0) break;
      chosen.push(best);
      Object.keys(vectors[best]).forEach(function (t) { covered[t] = vectors[best][t]; });
    }
    var redundancy = chosen.filter(function (id) {
      var rest = chosen.filter(function (x) { return x !== id; });
      var union = {};
      rest.forEach(function (x) { Object.keys(vectors[x]).forEach(function (t) { union[t] = 1; }); });
      return Object.keys(covered).every(function (t) { return union[t]; });
    });
    var why = {};
    chosen.forEach(function (id) { why[id] = Object.keys(vectors[id]).filter(function (t) { return covered[t]; }); });
    var ratio = targets.length ? Object.keys(covered).length / targets.length : 0;
    var rb = D.rightBasis(basket, { aggregate: opts.aggregate, formalism: opts.formalism });
    return ok({
      basis: {
        schema: D.BASIS_SCHEMA,
        status: ratio >= 0.6 && chosen.length >= 2 ? "heuristic" : "candidate",
        selected: chosen,
        coverage: { covered: Object.keys(covered).sort(), total: targets.length, ratio: Math.round(ratio * 1000) / 1000 },
        redundancy: redundancy,
        why: why,
        rightBasis: rb.ok ? rb.rightBasis : null,
        taskSpecific: opts.formalism ? { formalism: opts.formalism, sufficient: rb.ok && (rb.rightBasis.apparatus || []).some(function (a) { return a.status === "applicable"; }) } : null,
        provenance: { rule: "individual-basis/1.0", targets: targets.map(function (t) { return t.id; }) }
      }
    });
  };

  D.readiness = function (basket, opts) {
    opts = opts || {};
    var p = P(), c = C();
    if (!basket) return fail("E-EPRP-READY", "basket is required");
    if (!p || !c) return fail("E-EPRP-READY", "basis modules are not loaded");
    var eprp = opts.eprp || c.eprpOf(basket);
    var ids = selectedIds(basket, opts);
    var instances = (basket.instances || []).filter(function (i) { return ids.indexOf(i.id) >= 0; });
    var ctx = eprp.context;
    var assertions = eprp.assertions || [];
    var relations = eprp.relations || [];
    var evidence = eprp.evidence || [];
    var right = D.rightBasis(basket, { aggregate: opts.aggregate, formalism: opts.formalism });
    var dims = {
      problem_definition: { status: ctx && norm(ctx.enterprise && ctx.enterprise.name) && instances.length ? "ready" : "blocked", missing: ctx && norm(ctx.enterprise && ctx.enterprise.name) ? [] : ["enterprise.name"], action: "Задать предприятие и хотя бы один экземпляр." },
      boundary_context: { status: ctx && Object.keys(ctx.scope || {}).some(function (k) { return (ctx.scope[k] || []).length; }) ? "partial" : "blocked", missing: [], action: "Заполнить подразделения, процессы, активы и границы." },
      variables: { status: instances.some(function (i) { return (i.ports || []).length; }) ? "partial" : "blocked", missing: [], action: "Добавить измеримые порты с единицами." },
      parameters: { status: assertions.some(function (a) { return a.manifestation && a.manifestation.mode !== "unknown"; }) ? "partial" : "unknown", missing: [], action: "Зафиксировать параметры и их источники." },
      data: { status: evidence.length ? "partial" : "unknown", missing: [], action: "Добавить измерения, документы или ряды." },
      dynamics: { status: assertions.some(function (a) { return a.time && (a.time.from || a.time.to || a.time.observedAt); }) ? "partial" : "unknown", missing: [], action: "Указать временные интервалы и класс динамики." },
      constraints: { status: relations.some(function (r) { return r.type === "CONSTRAINS"; }) || (ctx && (ctx.constraints || []).length) ? "partial" : "unknown", missing: [], action: "Собрать ограничения, не усредняя конфликтующие пределы." },
      theory_applicability: { status: right.ok && (right.rightBasis.apparatus || []).some(function (a) { return a.status === "applicable"; }) ? "ready" : (right.ok ? "partial" : "unknown"), missing: [], action: "Закрыть blocking-предпосылки выбранных теорий." },
      model_construction: { status: "blocked", missing: ["model artifact"], action: "Передать базис в Solver/Стенд и собрать модель." },
      validation: { status: evidence.some(function (e) { return e.verified === true; }) ? "partial" : "blocked", missing: ["verified evidence"], action: "Провести валидацию на реальных данных." }
    };
    Object.keys(dims).forEach(function (k) { dims[k].reasons = []; dims[k].refs = []; });
    return ok({ readiness: { schema: D.READINESS_SCHEMA, dimensions: dims, mr: opts.mr || (instances[0] && instances[0].gates && instances[0].gates.mr) || "MR-0", aggregate: opts.aggregate ? opts.aggregate.digest : null, provenance: { rule: "readiness/1.0" } } });
  };

  D.discovery = function (basket, opts) {
    opts = opts || {};
    var p = P(), c = C();
    if (!basket) return fail("E-EPRP-DISCOVERY", "basket is required");
    if (!p || !c) return fail("E-EPRP-DISCOVERY", "basis modules are not loaded");
    var eprp = opts.eprp || c.eprpOf(basket);
    var ids = selectedIds(basket, opts);
    var instances = (basket.instances || []).filter(function (i) { return ids.indexOf(i.id) >= 0; });
    var targets = allTargets(eprp, basket);
    var items = [];
    function add(type, title, description, why, blocking, centrality, gap, uncertainty, costInverse) {
      var priority = 2 * blocking + 1.5 * centrality + 1 * gap + 1 * uncertainty + 0.5 * costInverse;
      items.push({
        schema: D.DISCOVERY_SCHEMA,
        id: "disc-" + hash(type + "|" + title + "|" + description).slice(0, 10),
        type: type, title: title, description: description, basisRefs: [], evidenceRefs: [],
        hypothesis: true, confidence: null, priority: Math.round(priority * 100) / 100, status: "candidate",
        suggestedAction: "Проверить у инженера; не добавлять автоматически.", why: { rule: "discovery/1.0", inputs: [], calculation: "2*" + blocking + "+1.5*" + centrality + "+1*" + gap + "+1*" + uncertainty + "+0.5*" + costInverse }
      });
    }
    var ctx = eprp.context || {};
    var assertions = eprp.assertions || [];
    var relations = eprp.relations || [];
    var evidence = eprp.evidence || [];

    targets.forEach(function (t) {
      var states = instances.map(function (i) { return targetStatus(eprp, i.id, t, i); });
      if (states.every(function (s) { return s === "unknown"; })) {
        add(t.kind === "prb" ? "uncovered_prb" : "unaccounted_context", "Нет данных: " + t.label, "Цель " + t.id + " не покрыта ни одним экземпляром.", "uncovered_" + t.kind, 0, 0, 1, 1, 1);
      } else if (states.some(function (s) { return s === "contradictory"; })) {
        add("contradiction", "Противоречие: " + t.label, "Цель " + t.id + " имеет противоречивые утверждения.", "contradiction", 1, 0.5, 1, 1, 1);
      }
    });

    assertions.forEach(function (a) {
      var hasEvidence = (a.evidenceRefs || []).length > 0 || evidence.some(function (e) { return (e.supports || []).indexOf(a.id) >= 0 || (e.contradicts || []).indexOf(a.id) >= 0; });
      if (!hasEvidence) add("evidence_gap", "Нет доказательства: " + a.statement.slice(0, 60), "Утверждение " + a.id + " не имеет evidence.", "evidence_gap", 0, 0.5, 1, 1, 1);
      var linked = relations.some(function (r) { return r.sourceId === a.instanceId || r.targetId === a.instanceId; });
      if (!linked) add("unexplained_assertion", "Не объяснено: " + a.statement.slice(0, 60), "Утверждение " + a.id + " не включено ни в одну типизированную связь.", "unexplained_assertion", 0, 0.5, 1, 1, 1);
      if (a.manifestation && a.manifestation.mode === "unknown") add("missing_parameter", "Неизвестный параметр: " + a.statement.slice(0, 60), "Утверждение " + a.id + " помечено unknown; значение и знаменатель отсутствуют.", "missing_parameter", 0, 0, 1, 1, 1);
    });

    var relationPairs = {};
    relations.forEach(function (r) { relationPairs[[r.sourceId, r.targetId].sort().join("|")] = 1; });
    instances.forEach(function (a, i) {
      instances.slice(i + 1).forEach(function (b) {
        if (!relationPairs[[a.id, b.id].sort().join("|")]) {
          add("missing_relation", "Нет связи: " + a.title + " ↔ " + b.title, "Пара " + a.id + " / " + b.id + " не имеет типизированной связи.", "missing_relation", 0, 0.5, 1, 1, 1);
        }
      });
    });

    instances.forEach(function (inst) {
      (inst.ports || []).forEach(function (port) {
        if (port.unit == null || norm(port.unit) === "" || norm(port.unit) === "1") {
          if (port.direction === "in" || port.direction === "out" || port.direction === "control") add("unmeasurable_variable", "Нет единицы: " + (port.name || port.symbol || inst.title), "Порт " + (port.symbol || port.name) + " не имеет физической единицы.", "unmeasurable_variable", 0, 0.5, 1, 1, 1);
        }
      });
      if (!(inst.evidence || []).length) add("evidence_gap", "Нет данных экземпляра: " + inst.title, "У экземпляра " + inst.id + " нет привязанных evidence.", "evidence_gap", 0, 0.5, 1, 1, 1);
    });

    if (!(ctx.constraints || []).length && !relations.some(function (r) { return r.type === "CONSTRAINS"; })) {
      add("unknown_constraint", "Неизвестны ограничения", "Контекст не содержит ограничений и нет связей CONSTRAINS.", "unknown_constraint", 1, 0, 1, 1, 1);
    }
    if (!(ctx.timeContext && (ctx.timeContext.from || ctx.timeContext.to)) && !assertions.some(function (a) { return a.time && (a.time.from || a.time.to || a.time.observedAt); })) {
      add("temporal_mode", "Не задан временной режим", "Нет периода контекста и временных меток утверждений.", "temporal_mode", 0, 0, 1, 1, 1);
    }
    relations.forEach(function (r) {
      if (p.CAUSAL[r.type] && r.epistemicStatus === "hypothesized") add("systemic_consequence", "Причинность без подтверждения: " + r.sourceId + " → " + r.targetId, "Связь " + r.id + " является гипотезой и может дать системное последствие.", "systemic_consequence", 1, 0.5, 0, 1, 1);
    });
    var cycles = p.structuralCycles(relations);
    cycles.forEach(function (cy) {
      if (cy.causalFeedback) add("systemic_consequence", "Причинная петля: " + cy.nodes.join(" → "), "Петля требует проверки последствий и устойчивости.", "systemic_consequence", 1, 1, 1, 1, 1);
    });

    var right = D.rightBasis(basket, { aggregate: opts.aggregate, formalism: opts.formalism });
    if (right.ok) (right.rightBasis.apparatus || []).forEach(function (a) {
      if (a.status === "assumption_violation" || a.status === "insufficient_data") add("unmet_theory_precondition", "Теория заблокирована: " + a.name, "Предпосылки: " + (a.blocking || []).join(", "), "unmet_theory_precondition", 1, 0, 1, 1, 1);
    });
    items.sort(function (a, b) { return b.priority - a.priority || a.id.localeCompare(b.id); });
    return ok({ discovery: { schema: D.DISCOVERY_SET_SCHEMA, items: items.slice(0, 100), provenance: { rule: "discovery-set/1.0", targets: targets.map(function (t) { return t.id; }) } } });
  };

  U.BasisDiscovery = D;
  if (typeof module !== "undefined" && module.exports) module.exports = D;
})(typeof window !== "undefined" ? window : globalThis);

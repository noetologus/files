/* Ontology alignment: match an enterprise problem to canonical atlas nodes,
   position it in the hierarchy, and ask the questions that the match cannot
   answer.  The score is a transparent weighted overlap, not an embedding and
   not a probability.  The AI may propose; only a human confirms. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};
  var T = PS.Text;

  var DEFAULT = {
    topK: 8,
    accept: 0.45,
    review: 0.25,
    ambiguityGap: 0.07,
    kinds: ["problem"],
    weights: { title: 0.30, body: 0.25, tags: 0.15, io: 0.12, path: 0.08, concept: 0.05, kind: 0.05 }
  };
  var KIND_FACTOR = { problem: 1, section: 0.55, domain: 0.35, block: 0.22, root: 0.1 };

  function asText(v) { return Array.isArray(v) ? v.join(" ") : String(v == null ? "" : v); }
  function nodeBody(n) {
    return [n.problem, asText(n.tags), asText(n.inputs), asText(n.outputs), asText(n.constraints),
      asText(n.failureModes), asText(n.metrics), asText(n.math && n.math.titles)].join(" ");
  }
  function nodeIO(n) { return [asText(n.inputs), asText(n.outputs), asText(n.metrics)].join(" "); }
  function nodePath(n) { return [asText(n.path), n.title, asText(n.tags)].join(" "); }

  function prepare(index, opts) {
    opts = opts || {};
    var docs = index.nodes.map(function (n) { return [n.title, nodeBody(n), nodePath(n)].join(" "); });
    var idf = T.idf(docs);
    var features = Object.create(null);
    index.nodes.forEach(function (n) {
      features[n.id] = {
        title: T.set(n.title), body: T.set(nodeBody(n)), tags: T.set(asText(n.tags)),
        io: T.set(nodeIO(n)), path: T.set(nodePath(n)),
        concepts: T.set(nodeBody(n) + " " + nodePath(n) + " " + nodeIO(n)),
        all: T.set([n.title, nodeBody(n), nodePath(n), nodeIO(n)].join(" "))
      };
    });
    return { index: index, idf: idf, features: features, opts: opts };
  }

  function query(input) {
    if (typeof input === "string") input = { text: input };
    input = input || {};
    var parts = [input.text, input.object, input.symptom, input.cause, input.process,
      input.consequence, input.conditions, input.scale].filter(Boolean);
    var text = parts.join(" ");
    var facets = {
      object: T.set(input.object || ""), symptom: T.set(input.symptom || ""),
      cause: T.set(input.cause || ""), process: T.set(input.process || ""),
      consequence: T.set(input.consequence || ""), conditions: T.set(input.conditions || ""),
      scale: T.set(input.scale || "")
    };
    return {
      text: text, tokens: T.set(text), facets: facets,
      wantsOpen: /не решен|нерешён|открыт|unsolved|open problem|белое пятно/i.test(text),
      wantsSolved: /решено|solved|зрело|standard|стандарт/i.test(text),
      causeCue: /причин|cause|из-за|из за|вследствие/i.test(text),
      effectCue: /следств|последств|effect|результат|приводит к/i.test(text)
    };
  }

  function facetBreakdown(q, n) {
    function ov(qs, ds) { return Object.keys(qs).length ? T.round(T.overlap(qs, ds), 4) : 0; }
    return {
      object: ov(q.facets.object, T.set(n.title)),
      symptom: ov(q.facets.symptom, T.set([n.problem, asText(n.failureModes)].join(" "))),
      cause: ov(q.facets.cause, T.set([n.problem, asText(n.tags)].join(" "))),
      process: ov(q.facets.process, T.set([asText(n.path), n.title].join(" "))),
      consequence: ov(q.facets.consequence, T.set([asText(n.outputs), asText(n.failureModes), asText(n.metrics)].join(" "))),
      conditions: ov(q.facets.conditions, T.set([asText(n.constraints), asText(n.tags)].join(" "))),
      scale: ov(q.facets.scale, T.set([asText(n.tags), asText(n.path), asText(n.metrics)].join(" ")))
    };
  }

  function facetScore(q, f, n) {
    var parts = [], weights = [];
    /* field-wise overlap is more honest than one bag: a symptom should meet the
       problem statement, a consequence should meet outputs/failure modes. */
    function ov(qs, ds, w) { if (Object.keys(qs).length) { parts.push(T.overlap(qs, ds)); weights.push(w); } }
    ov(q.facets.object, f.title, 1.2);
    ov(q.facets.symptom, f.body, 1.2);
    ov(q.facets.cause, f.body, 1.0);
    ov(q.facets.process, f.path, 0.8);
    ov(q.facets.consequence, T.set(asText(n.outputs) + " " + asText(n.failureModes) + " " + asText(n.metrics)), 0.9);
    ov(q.facets.conditions, T.set(asText(n.constraints) + " " + asText(n.tags)), 0.9);
    ov(q.facets.scale, T.set(asText(n.tags) + " " + asText(n.path) + " " + asText(n.metrics)), 0.6);
    if (!parts.length) return 0;
    var num = 0, den = 0;
    for (var i = 0; i < parts.length; i++) { num += parts[i] * weights[i]; den += weights[i]; }
    return den ? num / den : 0;
  }

  function fieldScore(qText, doc, idf) {
    /* Coverage (does the node contain the query's concepts?) and precision
       (how much of the query is explained by this field?) answer different
       questions.  A long query must not be punished for extra words. */
    var q = T.set(qText), d = T.set(doc);
    return 0.65 * T.overlap(q, d) + 0.35 * T.weightedOverlap(qText, doc, idf);
  }

  function scoreNode(q, n, features, idf, opts) {
    opts = opts || DEFAULT;
    var f = features[n.id], w = opts.weights || DEFAULT.weights;
    var components = {
      title: fieldScore(q.text, n.title, idf),
      body: fieldScore(q.text, nodeBody(n), idf),
      tags: fieldScore(q.text, asText(n.tags), idf),
      io: fieldScore(q.text, nodeIO(n), idf),
      path: fieldScore(q.text, nodePath(n), idf),
      concept: T.overlap(q.tokens, f.concepts),
      kind: KIND_FACTOR[n.kind] == null ? 0.2 : KIND_FACTOR[n.kind]
    };
    var textScore = 0;
    Object.keys(w).forEach(function (k) { textScore += (components[k] || 0) * w[k]; });
    var facets = facetScore(q, f, n);
    var breakdown = facetBreakdown(q, n);
    var score = textScore * 0.72 + facets * 0.28;
    if (q.wantsOpen && n.state === "open") score += 0.04;
    if (q.wantsSolved && n.state === "solved") score += 0.04;
    if (q.wantsOpen && n.state === "solved") score -= 0.03;
    components.text = T.round(textScore);
    components.facets = T.round(facets);
    return { score: Math.max(0, Math.min(1, score)), components: components, facets: breakdown };
  }

  function position(index, node) {
    if (!node) return null;
    var ancestors = PS.Ontology.ancestorIds(index, node.id).map(function (id) { return index.byId[id]; }).filter(Boolean);
    var parent = node.parent && index.byId[node.parent] ? index.byId[node.parent] : null;
    var siblings = parent ? (index.children[parent.id] || []).filter(function (id) { return id !== node.id; }).map(function (id) { return index.byId[id]; }) : [];
    var children = (index.children[node.id] || []).map(function (id) { return index.byId[id]; });
    return {
      nodeId: node.id, path: node.path.length ? node.path : ancestors.concat([node]).map(function (x) { return x.title; }),
      depth: node.depth, parent: parent ? { id: parent.id, title: parent.title, kind: parent.kind } : null,
      ancestors: ancestors.map(function (x) { return { id: x.id, title: x.title, kind: x.kind }; }),
      siblings: siblings.slice(0, 8).map(function (x) { return { id: x.id, title: x.title, kind: x.kind }; }),
      children: children.slice(0, 8).map(function (x) { return { id: x.id, title: x.title, kind: x.kind }; }),
      level: node.kind === "problem" ? (node.depth >= 4 ? "specific" : "task") : node.kind
    };
  }

  function diag(code, severity, message, extra) {
    var d = { code: code, severity: severity, message: message };
    if (extra) Object.keys(extra).forEach(function (k) { d[k] = extra[k]; });
    return d;
  }

  function decisionFor(score, opts) {
    if (score < (opts.review == null ? DEFAULT.review : opts.review)) return "new-node";
    return score < (opts.accept == null ? DEFAULT.accept : opts.accept) ? "review" : "accept";
  }

  function mappingTypeOf(node, decision, opts) {
    if (decision === "new-node") return "NEW_NODE_PROPOSAL";
    if (!node || node.kind !== "problem") return "PARTIAL_MATCH";
    var childProblems = (opts.index && opts.index.children && opts.index.children[node.id] || [])
      .map(function (id) { return opts.index.byId[id]; })
      .filter(function (n) { return n && n.kind === "problem"; });
    if (childProblems.length) return opts.split ? "SPLITS" : "PARTIAL_MATCH";
    return "INSTANCE_OF";
  }

  function align(index, input, opts) {
    opts = opts || {};
    var prepared = opts.prepared || prepare(index, opts);
    var q = query(input);
    var kinds = opts.kinds || DEFAULT.kinds;
    var pool = kinds.length ? index.nodes.filter(function (n) { return kinds.indexOf(n.kind) >= 0; }) : index.nodes;
    var rows = pool.map(function (n) {
      var s = scoreNode(q, n, prepared.features, prepared.idf, opts);
      return { nodeId: n.id, node: n, score: T.round(s.score, 4), components: s.components, facets: s.facets };
    }).sort(function (a, b) { return b.score - a.score; });
    var topK = Math.max(1, opts.topK || DEFAULT.topK);
    var candidates = rows.slice(0, topK).map(function (r) {
      return { nodeId: r.nodeId, title: r.node.title, kind: r.node.kind, layer: r.node.layer,
        state: r.node.state, criticality: r.node.criticality, trl: r.node.trl,
        score: r.score, components: r.components, facets: r.facets,
        coverage: PS.Basis ? T.round(PS.Basis.coverage(r.node), 4) : 0,
        mappingType: mappingTypeOf(r.node, decisionFor(r.score, opts), { index: index, split: opts.split }),
        position: position(index, r.node), node: r.node };
    });
    var best = candidates[0] || null;
    var second = candidates[1] || null;
    var bestNode = best ? index.byId[best.nodeId] : null;
    var decision = !best || best.score < (opts.review == null ? DEFAULT.review : opts.review) ? "new-node"
      : best.score < (opts.accept == null ? DEFAULT.accept : opts.accept) ? "review" : "accept";
    var diagnostics = [];
    if (!best) {
      diagnostics.push(diag("A-01", "error", "No candidate at all: describe the object, symptom, cause and consequence."));
    } else {
      if (decision === "new-node") diagnostics.push(diag("A-01", "warning", "No canonical node is close enough; propose a new node or broaden the description."));
      if (second && Math.abs(best.score - second.score) < (opts.ambiguityGap || DEFAULT.ambiguityGap)) {
        diagnostics.push(diag("A-02", "warning", "Two candidates are too close: choose the parent/child explicitly or add a distinguishing condition.",
          { candidates: [best.nodeId, second.nodeId], gap: T.round(Math.abs(best.score - second.score), 3) }));
      }
      if (["section", "domain", "block", "root"].indexOf(best.kind) >= 0) {
        diagnostics.push(diag("A-03", "warning", "The best match is a container, not a problem node. Position the instance deeper or explain why the container is the right level.",
          { nodeId: best.nodeId, kind: best.kind }));
      }
      var childProblems = (index.children[best.nodeId] || []).map(function (id) { return index.byId[id]; })
        .filter(function (n) { return n && n.kind === "problem"; });
      if (childProblems.length && !opts.split) {
        diagnostics.push(diag("A-10", "warning", "The node is a bundle of sub-problems. Choose the sub-problem or declare SPLITS explicitly.",
          { nodeId: best.nodeId, splitCandidates: childProblems.slice(0, 8).map(function (n) { return { id: n.id, title: n.title }; }) }));
      }
      if (q.causeCue && /последств|риск|следств|effect/i.test(bestNode.title + " " + bestNode.problem)) {
        diagnostics.push(diag("A-05", "warning", "Cause/consequence may be swapped: the text names a cause, the node reads like a consequence.", { nodeId: best.nodeId }));
      }
      if (q.effectCue && /причин|cause/i.test(bestNode.title)) {
        diagnostics.push(diag("A-05", "warning", "Cause/consequence may be swapped: the text names a consequence, the node reads like a cause.", { nodeId: best.nodeId }));
      }
      if (!bestNode.evidence.length && !bestNode.math.items && best.kind === "problem") {
        diagnostics.push(diag("A-06", "warning", "The node has no evidence or model record. Add a measurement or an explicit unknown.", { nodeId: best.nodeId }));
      }
      if (!bestNode.inputs.length && !bestNode.outputs.length && best.kind === "problem") {
        diagnostics.push(diag("A-07", "warning", "The node does not state inputs/outputs. Without them a mathematical model cannot be built.", { nodeId: best.nodeId }));
      }
      if (bestNode.layer === "information" && q.text && !/@dataquality|@measurement|данн|измерен|телеметр/i.test(q.text)) {
        diagnostics.push(diag("A-09", "info", "An information-layer node was chosen for a non-data problem; check that the problem is not a symptom of a data gap.", { nodeId: best.nodeId }));
      }
    }
    if (opts.portfolio && best) {
      var used = Object.create(null);
      (opts.portfolio.instances || []).forEach(function (x) {
        if (x.status === "rejected") return;
        (x.canonicalNodeIds || []).forEach(function (cid) { used[cid] = x.id; });
      });
      if (used[best.nodeId]) diagnostics.push(diag("A-04", "warning", "This canonical node is already used by another instance; check for a duplicate before adding.", { nodeId: best.nodeId, instanceId: used[best.nodeId] }));
    }
    var proposal = null;
    if (decision === "new-node" && best) {
      var parents = index.nodes.filter(function (n) { return ["section", "domain"].indexOf(n.kind) >= 0; })
        .map(function (n) { var s = scoreNode(q, n, prepared.features, prepared.idf, opts); return { nodeId: n.id, title: n.title, kind: n.kind, score: T.round(s.score, 4) }; })
        .sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
      proposal = { kind: "new-node", mappingType: "NEW_NODE_PROPOSAL", title: q.text, nearestParents: parents,
        reason: "No existing node carries the stated object + symptom + consequence at the required specificity." };
    }
    return {
      schema: "u3ve.problem-alignment/1.0", query: q.text, facets: Object.keys(q.facets).filter(function (k) { return Object.keys(q.facets[k]).length; }),
      candidates: candidates, best: best, decision: decision,
      diagnostics: diagnostics, proposal: proposal,
      thresholds: { accept: opts.accept == null ? DEFAULT.accept : opts.accept, review: opts.review == null ? DEFAULT.review : opts.review },
      method: "deterministic weighted overlap; components are reported, not hidden"
    };
  }

  function questions(alignment, node) {
    var out = [];
    if (!alignment || !alignment.best) {
      return ["Опишите объект воздействия, наблюдаемый симптом, предполагаемую причину, процесс и последствие.",
        "Укажите масштаб: подразделение, актив, участок сети, временной горизонт."];
    }
    var n = node || alignment.best.node;
    if (!n.inputs.length) out.push("Какие данные и параметры доступны на входе? Что именно измеряется?");
    if (!n.outputs.length) out.push("Какой результат должен быть получен и в каких единицах?");
    if (!n.constraints.length) out.push("Какие жёсткие ограничения действуют: нормативные, технические, бюджетные?");
    if (!n.metrics.length) out.push("По какой метрике вы поймёте, что проблема решена?");
    if (!n.evidence.length) out.push("Есть ли фактические данные, инциденты или расчёты, подтверждающие проблему?");
    out.push("Одинаково ли проблема проявляется во всех подразделениях/активах, или только в части?");
    out.push("Это постоянная проблема или она возникает при определённых сценариях нагрузки/погоды/рынка?");
    out.push("Что произойдёт, если проблему не решать: экономические потери, риск, ограничение развития?");
    return out.slice(0, 8);
  }

  function neighbors(index, portfolio, instanceId, opts) {
    opts = opts || {};
    var kinds = opts.kinds || DEFAULT.kinds;
    var instance = (portfolio.instances || []).filter(function (x) { return x.id === instanceId; })[0];
    if (!instance) return { ok: false, error: "instance not found", candidates: [] };
    var canonical = (instance.canonicalNodeIds || []).slice();
    (portfolio.alignments || []).forEach(function (a) {
      if (a.instanceId === instanceId && a.status !== "rejected" && a.canonicalNodeId && canonical.indexOf(a.canonicalNodeId) < 0) canonical.push(a.canonicalNodeId);
    });
    var used = Object.create(null), rejected = Object.create(null), instancesOf = Object.create(null);
    (portfolio.instances || []).forEach(function (x) {
      (x.canonicalNodeIds || []).forEach(function (cid) {
        if (x.id !== instanceId && x.status !== "rejected") used[cid] = x.id;
        (instancesOf[cid] = instancesOf[cid] || []).push(x.id);
      });
    });
    (portfolio.instances || []).forEach(function (x) {
      if (x.status === "rejected") (x.canonicalNodeIds || []).forEach(function (cid) { rejected[cid] = "instance rejected"; });
    });
    (portfolio.decisions || []).forEach(function (d) {
      if (d.action === "reject" && d.canonicalNodeId) rejected[d.canonicalNodeId] = d.reason || "rejected";
    });
    (portfolio.rejectedNodes || []).forEach(function (r) { rejected[r.node] = r.reason || "rejected"; });
    (portfolio.deferredNodes || []).forEach(function (r) { rejected[r.node] = r.reason || "deferred"; });
    var scores = Object.create(null);
    function touch(id, parts) {
      if (!index.byId[id] || used[id] || rejected[id]) return;
      if (kinds.length && kinds.indexOf(index.byId[id].kind) < 0) return;
      var s = scores[id] = scores[id] || { nodeId: id, components: {}, reasons: [] };
      Object.keys(parts).forEach(function (k) {
        if (parts[k] > (s.components[k] || 0)) s.components[k] = parts[k];
      });
      if (parts.reason && s.reasons.indexOf(parts.reason) < 0) s.reasons.push(parts.reason);
    }
    canonical.forEach(function (cid) {
      var n = index.byId[cid];
      if (!n) return;
      (index.children[cid] || []).forEach(function (kid) { touch(kid, { relation: 0.66, reason: "подузел — уточнение этой проблемы" }); });
      if (n.parent) {
        touch(n.parent, { relation: 0.4, reason: "родительский раздел" });
        (index.children[n.parent] || []).forEach(function (sib) { if (sib !== cid) touch(sib, { relation: 0.5, reason: "сосед по разделу" }); });
      }
      (index.adjacency[cid] || []).slice(0, 24).forEach(function (a) {
        touch(a.id, { relation: 0.45 + 0.55 * Number(a.weight || 0), reason: "связь графа (" + a.kind + ")" });
      });
      var mine = Object.create(null);
      (n.tags || []).forEach(function (t) { mine[String(t).toLowerCase()] = 1; });
      var scanned = 0;
      (index.nodes || []).forEach(function (cand) {
        if (scanned++ > 4000 || cand.id === cid || cand.kind !== "problem") return;
        var overlap = [];
        (cand.tags || []).forEach(function (t) { if (mine[String(t).toLowerCase()]) overlap.push(t); });
        if (overlap.length >= 2 && !scores[cand.id]) touch(cand.id, { relation: 0.2 + 0.1 * overlap.length, reason: "общие теги: " + overlap.slice(0, 3).join(", ") });
      });
      (instancesOf[cid] || []).forEach(function (iid) {
        (portfolio.relations || []).forEach(function (r) {
          if (r.status === "rejected" || (r.source !== iid && r.target !== iid)) return;
          var otherInstance = r.source === iid ? r.target : r.source;
          var other = (portfolio.instances || []).filter(function (x) { return x.id === otherInstance; })[0];
          if (!other) return;
          var w = PS.Relations.weightOf(r, { includeProposed: true, proposedFactor: 0.8 });
          (other.canonicalNodeIds || []).forEach(function (oid) {
            touch(oid, { relation: Math.max(0.6, w), reason: "типизированная связь " + r.type });
          });
        });
      });
    });
    var q = query({ text: [instance.title, instance.statement, instance.deviation].join(" ") });
    var prepared = opts.prepared || prepare(index, opts);
    var rows = Object.keys(scores).map(function (id) {
      var n = index.byId[id], s = scores[id];
      var sem = scoreNode(q, n, prepared.features, prepared.idf, opts).score;
      var impact = (n.criticality || 0) / 5;
      var gap = (n.inputs.length && n.metrics.length && n.evidence.length) ? 0.8 : 0.4;
      var novelty = 1;
      canonical.forEach(function (cid) {
        var d = PS.Ontology.depthDistance(index, cid, id);
        if (d < 2) novelty = Math.min(novelty, 0.35);
      });
      var relation = s.components.relation || 0;
      var score = 0.35 * relation + 0.25 * sem + 0.15 * impact + 0.15 * gap + 0.05 * novelty + 0.05;
      return {
        nodeId: id, title: n.title, kind: n.kind, layer: n.layer, criticality: n.criticality, state: n.state,
        score: T.round(score, 3), components: { relation: T.round(relation, 3), semantic: T.round(sem, 3), impact: T.round(impact, 3), gap: T.round(gap, 3), novelty: T.round(novelty, 3) },
        coverage: PS.Basis ? T.round(PS.Basis.coverage(n), 4) : 0,
        mappingType: "PARTIAL_MATCH",
        why: s.reasons.slice(0, 3), suggestedRelationType: s.components.relation >= 0.9 ? "PART_OF" : "ASSOCIATED_WITH",
        status: "proposed"
      };
    }).sort(function (a, b) { return b.score - a.score; });
    return { ok: true, instanceId: instanceId, canonicalNodeIds: canonical, candidates: rows.slice(0, opts.limit || 8), method: "hierarchy + atlas affinity + typed relations" };
  }

  function gaps(index, portfolio, opts) {
    opts = opts || {};
    var out = [];
    var covered = Object.create(null), layers = Object.create(null);
    (portfolio.instances || []).forEach(function (x) {
      if (x.status === "rejected") return;
      layers[x.layer] = 1;
      (x.canonicalNodeIds || []).forEach(function (cid) { covered[cid] = 1; });
    });
    (portfolio.instances || []).forEach(function (x) {
      if (x.status === "rejected") return;
      var cn = (x.canonicalNodeIds || []).map(function (cid) { return index.byId[cid]; }).filter(Boolean);
      var hasData = !!(x.mathNeeds && x.mathNeeds.data && x.mathNeeds.data.length) ||
        cn.some(function (n) { return /data|данн|измерен|телеметр|метролог/i.test(n.title + " " + n.problem); });
      if (!hasData && cn.some(function (n) { return n.state === "open" && n.math.items > 0; })) {
        out.push({ code: "G-01", severity: "warning", instanceId: x.id,
          message: "Открытая задача с математической моделью не имеет связанного узла данных/измерений.",
          rule: "model without data", candidates: [] });
      }
      if (!cn.some(function (n) { return n.outputs && n.outputs.length; })) {
        out.push({ code: "G-02", severity: "warning", instanceId: x.id,
          message: "У экземпляра не определён выход: непонятно, что должно быть посчитано.", rule: "missing output", candidates: [] });
      }
      var causalOut = (portfolio.relations || []).filter(function (r) { return r.source === x.id && PS.Relations.isCausal(r.type); });
      if (causalOut.length && !cn.some(function (n) { return n.state === "open"; })) {
        out.push({ code: "G-03", severity: "info", instanceId: x.id,
          message: "Причинная связь исходит из уже решённой задачи: проверьте, не является ли причина следствием.", rule: "causal direction", candidates: [] });
      }
    });
    ["information", "organizational", "economic", "regulatory"].forEach(function (l) {
      if (!layers[l]) out.push({ code: "G-04", severity: "info", instanceId: "", layer: l,
        message: "В портфеле нет ни одной проблемы слоя «" + l + "»: техническое решение может оказаться нереализуемым.",
        rule: "layer coverage", candidates: [] });
    });
    return out;
  }

  PS.Alignment = {
    DEFAULT: DEFAULT, prepare: prepare, query: query, scoreNode: scoreNode, align: align,
    position: position, questions: questions, neighbors: neighbors, gaps: gaps
  };
})(typeof window !== "undefined" ? window : globalThis);

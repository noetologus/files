/* Enterprise Problem Portfolio mutations.
   All functions are pure: they return a new portfolio object and never touch
   the DOM, the clock or storage.  The caller injects a clock when determinism
   matters, and persists the result through an adapter. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};
  var O = PS.Ontology;

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function now(clock) { return O.nowIso(clock); }
  function find(list, id) { return (list || []).filter(function (x) { return x.id === id; })[0] || null; }
  function journal(pf, action, detail, clock) {
    pf.journal = pf.journal || [];
    pf.journal.push({ at: now(clock), action: action, detail: detail || {} });
    pf.updatedAt = now(clock) || pf.updatedAt;
  }
  function ensure(pf) {
    if (!pf || pf.schema !== O.PORTFOLIO_SCHEMA) throw new Error("not a u3ve.problem-portfolio/1.0 object");
    pf.instances = pf.instances || [];
    pf.alignments = pf.alignments || [];
    pf.relations = pf.relations || [];
    pf.decisions = pf.decisions || [];
    pf.rejectedNodes = pf.rejectedNodes || [];
    pf.deferredNodes = pf.deferredNodes || [];
    pf.proposals = pf.proposals || [];
    pf.revalidation = pf.revalidation || [];
    pf.atlasPins = pf.atlasPins || {};
    pf.profile = O.enterpriseProfile(pf.profile || { name: pf.enterprise });
    pf.basis = pf.basis || { schema: "u3ve.problem-basis-space/1.0", id: O.hashId("pbs", pf.id || pf.title || "legacy"),
      version: "0.1", ontology: "POCS-0.1", createdAt: pf.createdAt || "", frozen: false,
      note: "PBS — конкретный базис предприятия; POCS — его координатная онтология." };
    pf.trace = pf.trace || { models: [], requirements: [], components: [], tests: [], scenarios: [] };
    return pf;
  }

  function addInstance(pf, input, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var instance = O.newInstance(input, opts);
    var canonical = (input.canonicalNodeIds || []).slice();
    if (input.node && input.node.id && canonical.indexOf(input.node.id) < 0) canonical.push(input.node.id);
    var alignments = input.alignments || [];
    function canonicalOf(a) { return a && (a.canonicalNodeId || a.nodeId || (a.best && a.best.nodeId)) || ""; }
    if (input.alignment && canonicalOf(input.alignment)) alignments = [input.alignment].concat(alignments);
    alignments.forEach(function (a) {
      var cid = canonicalOf(a);
      if (!cid) return;
      if (canonical.indexOf(cid) < 0) canonical.push(cid);
      var al = O.newAlignment({
        instanceId: instance.id, canonicalNodeId: cid,
        similarity: a.similarity, status: a.status || (input.confirm ? "confirmed" : "proposed"),
        method: a.method || opts.method || "engineer", rationale: a.rationale || "",
        deviation: a.deviation || input.deviation || "", evidence: a.evidence || [],
        components: a.components || {}, facets: a.facets || {}, mappingType: a.mappingType || "INSTANCE_OF",
        atlasVersion: a.atlasVersion || "", nodeHash: a.nodeHash || "", scope: a.scope || input.scope || "",
        diagnostics: a.diagnostics || [], at: now(opts.clock)
      }, opts);
      pf.alignments.push(al);
    });
    canonical.forEach(function (cid) {
      var covered = pf.alignments.some(function (a) { return a.instanceId === instance.id && a.canonicalNodeId === cid; });
      if (covered) return;
      pf.alignments.push(O.newAlignment({
        instanceId: instance.id, canonicalNodeId: cid,
        similarity: input.profile && input.profile.similarity || 0,
        status: input.confirm ? "confirmed" : "proposed", method: opts.method || "engineer",
        rationale: input.rationale || "", deviation: input.deviation || "",
        evidence: input.evidence || [], diagnostics: [], mappingType: "INSTANCE_OF", scope: input.scope || ""
      }, opts));
    });
    instance.canonicalNodeIds = canonical;
    if (input.confirm) instance.status = "confirmed";
    pf.instances.push(instance);
    journal(pf, "add-instance", { instanceId: instance.id, canonicalNodeIds: canonical }, opts.clock);
    return { portfolio: pf, instance: instance };
  }

  function updateInstance(pf, id, patch, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var x = find(pf.instances, id);
    if (!x) return { ok: false, error: "instance not found: " + id, portfolio: pf };
    var allowed = ["title", "statement", "scope", "deviation", "profile", "layer", "layers",
      "status", "mathReadiness", "mathNeeds", "evidence", "canonicalNodeIds", "origin",
      "fingerprint", "basis", "basisTime", "irrelevant"];
    allowed.forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(patch, k)) x[k] = clone(patch[k]);
    });
    if (patch.profile) x.profile = O.validateProfile(patch.profile).profile;
    x.updatedAt = now(opts.clock) || x.updatedAt;
    x.version = (x.version || 1) + 1;
    journal(pf, "update-instance", { instanceId: id, fields: Object.keys(patch) }, opts.clock);
    return { ok: true, portfolio: pf, instance: x };
  }

  function decision(pf, input, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var x = find(pf.instances, input.instanceId);
    if (!x) return { ok: false, error: "instance not found: " + input.instanceId, portfolio: pf };
    var action = input.action;
    var statusMap = { confirm: "confirmed", reject: "rejected", defer: "deferred", "needs-evidence": "needs-evidence", reopen: "proposed" };
    if (!statusMap[action]) return { ok: false, error: "unknown decision: " + action, portfolio: pf };
    x.status = statusMap[action];
    x.updatedAt = now(opts.clock) || x.updatedAt;
    if (action === "confirm") {
      (x.canonicalNodeIds || []).forEach(function (cid) {
        (pf.alignments || []).forEach(function (a) {
          if (a.instanceId === x.id && a.canonicalNodeId === cid && a.status === "proposed") a.status = "confirmed";
        });
      });
    }
    var reason = input.reason || "";
    var canon = input.canonicalNodeId ? [input.canonicalNodeId] : (x.canonicalNodeIds || []);
    if (!canon.length) canon = [""];
    canon.forEach(function (cid) {
      pf.decisions.push({
        at: now(opts.clock) || "", action: action, instanceId: x.id,
        canonicalNodeId: cid, reason: reason, by: input.by || "engineer"
      });
    });
    journal(pf, "decision", { instanceId: x.id, action: action, reason: input.reason || "" }, opts.clock);
    return { ok: true, portfolio: pf, instance: x };
  }

  function addAlignment(pf, input, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var x = find(pf.instances, input.instanceId);
    if (!x) return { ok: false, error: "instance not found: " + input.instanceId, portfolio: pf };
    var cid = input.canonicalNodeId || input.nodeId || "";
    if (!cid) return { ok: false, error: "canonicalNodeId is required", portfolio: pf };
    input = clone(input); input.canonicalNodeId = cid;
    var existing = (pf.alignments || []).filter(function (a) {
      return a.instanceId === input.instanceId && a.canonicalNodeId === cid;
    })[0];
    if (existing) {
      existing.similarity = input.similarity == null ? existing.similarity : Number(input.similarity);
      existing.status = input.status || existing.status;
      existing.rationale = input.rationale || existing.rationale;
      existing.deviation = input.deviation || existing.deviation;
      existing.components = input.components || existing.components;
      existing.facets = input.facets || existing.facets || {};
      existing.mappingType = input.mappingType || existing.mappingType || "INSTANCE_OF";
      existing.diagnostics = input.diagnostics || existing.diagnostics || [];
      existing.at = now(opts.clock) || existing.at;
    } else {
      pf.alignments.push(O.newAlignment(input, opts));
    }
    if (x.canonicalNodeIds.indexOf(input.canonicalNodeId) < 0) x.canonicalNodeIds.push(input.canonicalNodeId);
    x.updatedAt = now(opts.clock) || x.updatedAt;
    journal(pf, "add-alignment", { instanceId: x.id, canonicalNodeId: input.canonicalNodeId }, opts.clock);
    return { ok: true, portfolio: pf, instance: x };
  }

  function removeAlignment(pf, instanceId, canonicalNodeId, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    pf.alignments = (pf.alignments || []).filter(function (a) {
      return !(a.instanceId === instanceId && a.canonicalNodeId === canonicalNodeId);
    });
    var x = find(pf.instances, instanceId);
    if (x) {
      x.canonicalNodeIds = (x.canonicalNodeIds || []).filter(function (c) { return c !== canonicalNodeId; });
      x.updatedAt = now(opts.clock) || x.updatedAt;
    }
    journal(pf, "remove-alignment", { instanceId: instanceId, canonicalNodeId: canonicalNodeId }, opts.clock);
    return { ok: true, portfolio: pf };
  }

  function addRelation(pf, input, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var rel = PS.Relations.normalize(input, (pf.relations || []).length + 1);
    rel.at = now(opts.clock) || rel.at;
    var ids = Object.create(null);
    pf.instances.forEach(function (x) { ids[x.id] = 1; });
    var v = PS.Relations.validate(rel, ids);
    if (!v.ok) return { ok: false, errors: v.errors, warnings: v.warnings, portfolio: pf };
    var exists = (pf.relations || []).filter(function (r) {
      if (PS.Relations.isSymmetric(rel.type)) {
        return r.type === rel.type && ((r.source === rel.source && r.target === rel.target) || (r.source === rel.target && r.target === rel.source));
      }
      return r.source === rel.source && r.target === rel.target && r.type === rel.type;
    })[0];
    if (exists) return { ok: false, error: "relation already exists", relation: exists, portfolio: pf };
    pf.relations.push(rel);
    journal(pf, "add-relation", { relationId: rel.id, type: rel.type }, opts.clock);
    return { ok: true, portfolio: pf, relation: rel, warnings: v.warnings };
  }

  function updateRelation(pf, id, patch, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var r = find(pf.relations, id);
    if (!r) return { ok: false, error: "relation not found: " + id, portfolio: pf };
    ["type", "weight", "confidence", "status", "origin", "evidence", "rationale"].forEach(function (k) {
      if (Object.prototype.hasOwnProperty.call(patch, k)) r[k] = clone(patch[k]);
    });
    r.version = (r.version || 1) + 1;
    r.at = now(opts.clock) || r.at;
    var ids = Object.create(null);
    pf.instances.forEach(function (x) { ids[x.id] = 1; });
    var v = PS.Relations.validate(r, ids);
    if (!v.ok) return { ok: false, errors: v.errors, portfolio: pf };
    journal(pf, "update-relation", { relationId: id, status: r.status }, opts.clock);
    return { ok: true, portfolio: pf, relation: r, warnings: v.warnings };
  }

  function removeRelation(pf, id, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    pf.relations = (pf.relations || []).filter(function (r) { return r.id !== id; });
    journal(pf, "remove-relation", { relationId: id }, opts.clock);
    return { ok: true, portfolio: pf };
  }

  function updatePocs(pf, id, patch, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var x = find(pf.instances, id);
    if (!x) return { ok: false, error: "instance not found: " + id, portfolio: pf };
    if (!PS.POCS) return { ok: false, error: "POCS module is not loaded", portfolio: pf };
    var current = x.pocs && x.pocs.coordinates || {};
    var next = {};
    Object.keys(current).forEach(function (k) { if (PS.POCS.AXIS_BY_KEY[k]) next[k] = PS.POCS.normalizeCoordinate(k, current[k]); });
    var patchCoords = patch && patch.coordinates || patch || {};
    PS.POCS.AXES.forEach(function (a) {
      if (patchCoords[a.key] == null) return;
      next[a.key] = PS.POCS.normalizeCoordinate(a.key, patchCoords[a.key]);
    });
    var v = PS.POCS.validate(next);
    if (!v.ok) return { ok: false, errors: v.errors, portfolio: pf };
    x.pocs = { version: PS.POCS.VERSION, coordinates: next,
      observer: patch && patch.observer || (x.pocs && x.pocs.observer) || {},
      mathStructures: patch && patch.mathStructures || (x.pocs && x.pocs.mathStructures) || [],
      updatedAt: now(opts.clock) || "" };
    x.updatedAt = now(opts.clock) || x.updatedAt;
    x.version = (x.version || 1) + 1;
    journal(pf, "update-pocs", { instanceId: id, axes: Object.keys(patchCoords) }, opts.clock);
    return { ok: true, portfolio: pf, instance: x, pocs: x.pocs };
  }

  function updatePfsae(pf, id, patch, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var x = find(pf.instances, id);
    if (!x) return { ok: false, error: "instance not found: " + id, portfolio: pf };
    if (!PS.PFSAE) return { ok: false, error: "PFSAE module is not loaded", portfolio: pf };
    var next = x.pfsae && typeof x.pfsae === "object" ? clone(x.pfsae) : {};
    var p = patch && typeof patch === "object" ? patch : {};
    ["acceptedPatternId", "rejectedPatternIds", "components", "signature", "notes", "status"].forEach(function (k) {
      if (p[k] !== undefined) next[k] = p[k];
    });
    var v = PS.PFSAE.validatePatch(next);
    if (!v.ok) return { ok: false, errors: v.errors, portfolio: pf };
    next.updatedAt = now(opts.clock) || "";
    x.pfsae = next;
    x.updatedAt = now(opts.clock) || x.updatedAt;
    x.version = (x.version || 1) + 1;
    journal(pf, "update-pfsae", { instanceId: id, acceptedPatternId: next.acceptedPatternId || "" }, opts.clock);
    return { ok: true, portfolio: pf, instance: x, pfsae: next };
  }

  function updateProfile(pf, patch, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var next = {};
    Object.keys(pf.profile || {}).forEach(function (k) { next[k] = pf.profile[k]; });
    Object.keys(patch || {}).forEach(function (k) { next[k] = patch[k]; });
    pf.profile = O.enterpriseProfile(next);
    pf.updatedAt = now(opts.clock) || pf.updatedAt;
    journal(pf, "update-profile", { fields: Object.keys(patch || {}) }, opts.clock);
    return { ok: true, portfolio: pf, profile: pf.profile };
  }

  function addProposal(pf, input, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    input = input || {};
    var title = String(input.title || "").trim();
    if (!title) return { ok: false, error: "proposal title is required", portfolio: pf };
    var parent = String(input.parent || input.parentNodeId || "");
    var existing = (pf.proposals || []).filter(function (p) {
      return String(p.title).toLowerCase() === title.toLowerCase() && String(p.parent || "") === parent && p.status !== "rejected";
    })[0];
    if (existing) return { ok: false, error: "proposal already exists", proposal: existing, portfolio: pf };
    var p = {
      id: O.hashId("prop", title + "|" + parent + "|" + (input.scope || "")),
      title: title,
      statement: String(input.statement || ""),
      parent: parent,
      parentCandidates: Array.isArray(input.parentCandidates) ? clone(input.parentCandidates) : [],
      nearestParents: Array.isArray(input.nearestParents) ? clone(input.nearestParents) : [],
      scope: String(input.scope || ""),
      reason: String(input.reason || "no canonical node at the required specificity"),
      mappingType: "NEW_NODE_PROPOSAL",
      status: "proposed",
      origin: String(input.origin || "ai"),
      createdAt: now(opts.clock) || "",
      decidedAt: "",
      decidedBy: ""
    };
    pf.proposals.push(p);
    journal(pf, "propose-node", { proposalId: p.id, title: title, parent: parent }, opts.clock);
    return { ok: true, portfolio: pf, proposal: p };
  }

  function decideProposal(pf, id, action, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var p = find(pf.proposals, id);
    if (!p) return { ok: false, error: "proposal not found: " + id, portfolio: pf };
    if (["accepted", "rejected", "submitted"].indexOf(action) < 0) return { ok: false, error: "unknown proposal action: " + action, portfolio: pf };
    p.status = action;
    p.decidedAt = now(opts.clock) || "";
    p.decidedBy = String(opts.by || "engineer");
    journal(pf, "decide-proposal", { proposalId: id, action: action }, opts.clock);
    return { ok: true, portfolio: pf, proposal: p };
  }

  function pinNodes(pf, index, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var seen = Object.create(null);
    pf.instances.forEach(function (x) {
      if (x.status === "rejected") return;
      (x.canonicalNodeIds || []).forEach(function (cid) {
        if (seen[cid] || !index || !index.byId || !index.byId[cid]) return;
        seen[cid] = 1;
        var n = index.byId[cid];
        pf.atlasPins[cid] = {
          version: n.version || 1,
          fingerprint: PS.Basis ? PS.Basis.fingerprint(n) : null,
          title: n.title,
          at: now(opts.clock) || ""
        };
      });
    });
    journal(pf, "pin-atlas", { nodes: Object.keys(pf.atlasPins).length }, opts.clock);
    return { ok: true, portfolio: pf, pins: pf.atlasPins };
  }

  function checkDrift(pf, index, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var drift = [];
    Object.keys(pf.atlasPins || {}).forEach(function (cid) {
      var pin = pf.atlasPins[cid], n = index && index.byId && index.byId[cid];
      if (!n) { drift.push({ node: cid, title: pin.title, kind: "missing", reason: "canonical node is absent from the current slice" }); return; }
      var fp = PS.Basis ? PS.Basis.fingerprint(n) : null;
      if ((n.version || 1) !== (pin.version || 1) || JSON.stringify(fp) !== JSON.stringify(pin.fingerprint)) {
        drift.push({ node: cid, title: n.title, kind: "changed", reason: "canonical node changed after the instance was positioned" });
      }
    });
    pf.revalidation = drift.map(function (d) {
      return { node: d.node, title: d.title, kind: d.kind, reason: d.reason, status: "pending", at: now(opts.clock) || "" };
    });
    return { ok: true, portfolio: pf, drift: drift, count: drift.length };
  }

  function addEvidence(pf, instanceId, evidence, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var x = find(pf.instances, instanceId);
    if (!x) return { ok: false, error: "instance not found", portfolio: pf };
    var e = typeof evidence === "string" ? { title: evidence } : (evidence || {});
    x.evidence = x.evidence || [];
    x.evidence.push({ id: e.id || "", kind: e.kind || "note", title: e.title || "", url: e.url || "", note: e.note || "", strength: e.strength == null ? 0.5 : Number(e.strength) });
    x.updatedAt = now(opts.clock) || x.updatedAt;
    journal(pf, "add-evidence", { instanceId: instanceId }, opts.clock);
    return { ok: true, portfolio: pf, instance: x };
  }

  function rejectNode(pf, input, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var raw = input && (input.node || input.canonicalNodeId);
    var node = String(raw && typeof raw === "object" ? (raw.node || raw.id || "") : (raw || ""));
    if (!node) return { ok: false, error: "node is required", portfolio: pf };
    pf.rejectedNodes = (pf.rejectedNodes || []).filter(function (r) { return r.node !== node; });
    pf.deferredNodes = (pf.deferredNodes || []).filter(function (r) { return r.node !== node; });
    pf.rejectedNodes.push({ node: node, reason: String(input.reason || "rejected"), scope: String(input.scope || "enterprise"), at: now(opts.clock) || "", by: input.by || "engineer" });
    (pf.instances || []).forEach(function (x) {
      if (x.status !== "rejected" && (x.canonicalNodeIds || []).indexOf(node) >= 0) x.status = "rejected";
    });
    journal(pf, "reject-node", { node: node, reason: input.reason || "" }, opts.clock);
    return { ok: true, portfolio: pf };
  }

  function deferNode(pf, input, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    var raw = input && input.node;
    var node = String(raw && typeof raw === "object" ? (raw.node || raw.id || "") : (raw || ""));
    if (!node) return { ok: false, error: "node is required", portfolio: pf };
    pf.deferredNodes = (pf.deferredNodes || []).filter(function (r) { return r.node !== node; });
    pf.deferredNodes.push({ node: node, reason: String(input.reason || ""), scope: String(input.scope || "enterprise"), at: now(opts.clock) || "", by: input.by || "engineer" });
    journal(pf, "defer-node", { node: node }, opts.clock);
    return { ok: true, portfolio: pf };
  }

  function reopenNode(pf, nodeId, opts) {
    opts = opts || {};
    pf = ensure(clone(pf));
    pf.rejectedNodes = (pf.rejectedNodes || []).filter(function (r) { return r.node !== nodeId; });
    pf.deferredNodes = (pf.deferredNodes || []).filter(function (r) { return r.node !== nodeId; });
    journal(pf, "reopen-node", { node: nodeId }, opts.clock);
    return { ok: true, portfolio: pf };
  }

  function isNodeRejected(pf, nodeId, scope) {
    return (pf.rejectedNodes || []).some(function (r) {
      if (r.node !== nodeId) return false;
      if (!scope || !r.scope || r.scope === "enterprise") return true;
      return r.scope === scope;
    });
  }

  function summary(pf) {
    pf = ensure(pf);
    var s = { instances: pf.instances.length, confirmed: 0, proposed: 0, rejected: 0, deferred: 0, needsEvidence: 0,
      relations: (pf.relations || []).length, confirmedRelations: 0, canonicalNodes: 0, layers: {},
      rejectedNodes: (pf.rejectedNodes || []).length, deferredNodes: (pf.deferredNodes || []).length,
      proposals: (pf.proposals || []).length, revalidation: (pf.revalidation || []).length,
      math: { "MR-0": 0, "MR-1": 0, "MR-2": 0, "MR-3": 0, "MR-BLOCKED": 0 } };
    var canon = Object.create(null);
    pf.instances.forEach(function (x) {
      if (x.status === "confirmed") s.confirmed++;
      else if (x.status === "proposed") s.proposed++;
      else if (x.status === "rejected") s.rejected++;
      else if (x.status === "deferred") s.deferred++;
      else if (x.status === "needs-evidence") s.needsEvidence++;
      s.layers[x.layer] = (s.layers[x.layer] || 0) + 1;
      s.math[x.mathReadiness] = (s.math[x.mathReadiness] || 0) + 1;
      (x.canonicalNodeIds || []).forEach(function (c) { canon[c] = 1; });
    });
    (pf.relations || []).forEach(function (r) { if (r.status === "confirmed") s.confirmedRelations++; });
    s.canonicalNodes = Object.keys(canon).length;
    return s;
  }

  function byCanonical(pf) {
    pf = ensure(pf);
    var out = Object.create(null);
    pf.instances.forEach(function (x) {
      if (x.status === "rejected") return;
      (x.canonicalNodeIds || []).forEach(function (cid) { (out[cid] = out[cid] || []).push(x.id); });
    });
    return out;
  }

  PS.Portfolio = {
    addInstance: addInstance, updateInstance: updateInstance, decision: decision,
    addAlignment: addAlignment, removeAlignment: removeAlignment,
    addRelation: addRelation, updateRelation: updateRelation, removeRelation: removeRelation,
    addEvidence: addEvidence, updateProfile: updateProfile, updatePocs: updatePocs, updatePfsae: updatePfsae, addProposal: addProposal, decideProposal: decideProposal,
    pinNodes: pinNodes, checkDrift: checkDrift, rejectNode: rejectNode, deferNode: deferNode, reopenNode: reopenNode,
    isNodeRejected: isNodeRejected, summary: summary, byCanonical: byCanonical
  };
})(typeof window !== "undefined" ? window : globalThis);

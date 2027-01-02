/* Interoperability adapter: atlas.portfolio/0.1 -> u3ve.problem-portfolio/1.0.
   The Atlas basket prototype keys relations by canonical node; this normalizer
   resolves them to enterprise instance ids and keeps fingerprints, basis
   vectors, rejected nodes and deferred nodes.  Nothing is guessed silently: an
   unknown node or relation endpoint is counted in diagnostics. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};
  var O = PS.Ontology;

  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function profileNum(v, d, scale) { var n = num(v, d); return clamp(n <= 1 && scale ? n * 10 : n, 0, 10); }
  function nodeId(v) { return v && typeof v === "object" ? str(v.node || v.id || "") : str(v); }

  function normalize(raw, index, opts) {
    opts = opts || {};
    raw = raw && raw.portfolio ? raw.portfolio : raw;
    if (!raw || typeof raw !== "object") throw new Error("portfolio import: object expected");
    if (raw.schema === O.PORTFOLIO_SCHEMA) return raw;
    if (!Array.isArray(raw.instances)) throw new Error("portfolio import: instances[] required");
    if (raw.schema && raw.schema !== "atlas.portfolio/0.1") throw new Error("portfolio import: unsupported schema " + raw.schema);

    var meta = raw.meta || {};
    var pf = O.createPortfolio({
      title: meta.title || "Импортированный портфель",
      enterprise: meta.company || "",
      profile: raw.profile || meta.profile || { name: meta.company || "" },
      atlasId: "atlas.emd.energy",
      version: meta.atlas_generated || "",
      at: meta.created || raw.exported || "",
      id: raw.id || ""
    });
    pf.importedFrom = "atlas.portfolio/0.1";
    pf.importedAt = str(raw.exported || "");
    pf.rejectedNodes = [];
    pf.deferredNodes = [];
    var diagnostics = [];
    var byNode = Object.create(null);
    var usedIds = Object.create(null);

    raw.instances.forEach(function (r, i) {
      var cid = nodeId(r.node);
      var node = index && index.byId && index.byId[cid];
      if (!node) {
        diagnostics.push({ code: "I-01", severity: "warning", message: "Канонический узел не найден в срезе: " + cid });
        node = { id: cid, title: str(r.fp && r.fp.l || r.label || cid), kind: "problem", layer: str(r.basis && (r.basis.layer || r.basis.yk) || "meta") };
      }
      var id = str(r.id || O.hashId("ep-import", cid + "|" + i));
      if (usedIds[id]) id = id + "-" + i;
      usedIds[id] = 1;
      var profile = {
        similarity: clamp(num(r.sim, 0.7), 0, 1),
        applicability: profileNum(r.scale, 5, false),
        importance: profileNum(r.rel, 5, false),
        impact: profileNum(r.crit, 5, false),
        urgency: profileNum(r.urg, 5, false),
        frequency: profileNum(r.freq, 5, false),
        confidence: profileNum(r.conf, 0.5, true),
        coverage: profileNum(r.cov, 0.5, true)
      };
      var basis = PS.Basis ? PS.Basis.normalizeBasis(r.basis || PS.Basis.of(node)) : (r.basis || null);
      var evidence = r.evidence;
      if (typeof evidence === "string") evidence = evidence ? [{ title: evidence, kind: "import" }] : [];
      else evidence = arr(evidence).map(function (e) { return typeof e === "string" ? { title: e, kind: "import" } : e; });
      var inst = O.newInstance({
        id: id, title: str(r.label || (r.fp && r.fp.l) || node.title), statement: str(r.comment || node.problem || ""),
        scope: str(r.scope || ""), deviation: str(r.deviation || ""), profile: profile,
        layer: basis && basis.layer || node.layer, layers: [basis && basis.layer || node.layer],
        status: r.status === "confirmed" ? "confirmed" : "proposed",
        mathReadiness: "MR-" + clamp(num(r.mr, 0), 0, 3),
        mathNeeds: { variables: [], data: [], models: [] },
        evidence: evidence, origin: "import", canonicalNodeIds: [cid],
        fingerprint: r.fp || (PS.Basis ? PS.Basis.fingerprint(node) : null),
        basis: basis, basisTime: r.basis && r.basis.time ? num(r.basis.time.r, 0) : null,
        pocs: r.pocs || null,
        pfsae: r.pfsae || null,
        irrelevant: arr(r.irrelevant).map(str)
      }, { at: meta.updated || meta.created || "" });
      pf.instances.push(inst);
      byNode[cid] = inst.id;
      pf.alignments.push(O.newAlignment({
        instanceId: inst.id, canonicalNodeId: cid, similarity: profile.similarity,
        status: inst.status === "confirmed" ? "confirmed" : "proposed", method: "import",
        rationale: "atlas.portfolio/0.1", deviation: inst.deviation, evidence: inst.evidence,
        mappingType: r.mappingType || "INSTANCE_OF", facets: r.facets || {},
        atlasVersion: meta.atlas_generated || "", nodeHash: r.nodeHash || ""
      }, { at: meta.updated || meta.created || "" }));
    });

    (raw.relations || []).forEach(function (r, i) {
      var source = byNode[r.s] || (usedIds[r.s] ? r.s : "");
      var target = byNode[r.t] || (usedIds[r.t] ? r.t : "");
      if (!source || !target) {
        diagnostics.push({ code: "I-02", severity: "warning", message: "Связь " + (r.id || i) + " пропущена: конец не сопоставлен" });
        return;
      }
      var rel = PS.Relations.normalize({
        id: r.id, source: source, target: target, type: r.kind, weight: r.w,
        confidence: r.status === "confirmed" ? 1 : 0.5, status: r.status,
        origin: r.src || "import", rationale: r.note || "",
        evidence: r.note ? [{ title: r.note, kind: "import" }] : []
      }, i + 1);
      rel.at = str(r.at || meta.updated || meta.created || "");
      var v = PS.Relations.validate(rel, (function () { var m = Object.create(null); pf.instances.forEach(function (x) { m[x.id] = 1; }); return m; })());
      if (!v.ok) {
        diagnostics.push({ code: "I-03", severity: "warning", message: "Связь " + (r.id || i) + " отклонена: " + v.errors.join("; ") });
        return;
      }
      pf.relations.push(rel);
    });

    arr(raw.rejected).forEach(function (r) {
      var id = nodeId(r.node);
      if (id) pf.rejectedNodes.push({ node: id, reason: str(r.reason || "rejected"), at: str(r.at || ""), by: "import" });
    });
    arr(raw.deferred).forEach(function (r) {
      var id = nodeId(r.node);
      if (id) pf.deferredNodes.push({ node: id, reason: str(r.reason || ""), at: str(r.at || ""), by: "import" });
    });
    arr(raw.proposals).forEach(function (p) {
      var pr = PS.Portfolio.addProposal(pf, {
        title: p.title || p.label || "", statement: p.statement || p.problem || "", parent: p.parent || "",
        nearestParents: p.nearestParents || p.parentCandidates || [], reason: p.reason || "",
        origin: p.origin || "import", scope: p.scope || ""
      }, { at: meta.updated || meta.created || "" });
      if (pr.ok) pf = pr.portfolio;
    });
    arr(raw.log).forEach(function (l) {
      pf.journal.push({ at: str(l.at || ""), action: "import-log", detail: { actor: str(l.actor || ""), text: str(l.text || "") } });
    });

    var v = O.validatePortfolio(pf, index);
    return { portfolio: pf, diagnostics: diagnostics.concat(v.diagnostics), valid: v.ok };
  }

  PS.ImportPortfolio = { normalize: normalize };
})(typeof window !== "undefined" ? window : globalThis);

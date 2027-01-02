/* Basis export/import adapter — file download, clipboard, the Solver handoff
   and the evidence return path. All product decisions stay in the core. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var E = {};

  function str(x) { return x == null ? "" : String(x); }
  function safeName(s) { return str(s).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "basis"; }
  function download(name, text, mime) {
    try {
      var blob = new Blob([text], { type: mime || "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      return { ok: true, name: name };
    } catch (e) { return { ok: false, message: str(e && e.message || e) }; }
  }
  E.download = download;

  E.exportBasket = function (basket, store) {
    var text = store ? store.exportText(basket) : JSON.stringify(basket, null, 2);
    return download(safeName(basket.id) + "-r" + basket.revision + ".json", text, "application/json");
  };
  E.exportPortfolio = function (basket) {
    var p = U.BasisCore.exportPortfolio(basket);
    if (U.BasisAggregate && U.BasisAggregate.analyze) {
      var a = U.BasisAggregate.analyze(basket, { now: new Date().toISOString() });
      if (a.ok) p.aggregate = U.BasisAggregate.summary(a.aggregate);
    }
    return download(safeName(basket.id) + "-portfolio.json", JSON.stringify(p, null, 2), "application/json");
  };
  E.exportAggregate = function (basket) {
    if (!U.BasisAggregate) return { ok: false, message: "Aggregate layer is not loaded" };
    var a = U.BasisAggregate.analyze(basket, { now: new Date().toISOString() });
    if (!a.ok) return a;
    return download(safeName(basket.id) + "-aggregate.json", JSON.stringify(a.aggregate, null, 2), "application/json");
  };
  E.exportAggregateMarkdown = function (basket) {
    if (!U.BasisAggregate) return { ok: false, message: "Aggregate layer is not loaded" };
    var a = U.BasisAggregate.analyze(basket, { now: new Date().toISOString() });
    if (!a.ok) return a;
    return download(safeName(basket.id) + "-aggregate.md", U.BasisAggregate.toMarkdown(a.aggregate), "text/markdown");
  };
  E.exportGeneral = function () {
    if (!U.BasisGeneral) return { ok: false, message: "General basis is not loaded" };
    var r = U.BasisGeneral.build(U.BasisRegistryData, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download("u3ve-basis-general-1.0.json", JSON.stringify(r.general, null, 2), "application/json");
  };
  E.exportWeights = function (basket) {
    if (!U.BasisWeights) return { ok: false, message: "Weights are not loaded" };
    var r = U.BasisWeights.build(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-weights.json", JSON.stringify(r.weights, null, 2), "application/json");
  };
  E.exportComposition = function (basket) {
    if (!U.BasisComposition) return { ok: false, message: "Composition is not loaded" };
    var r = U.BasisComposition.build(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-composition.json", JSON.stringify(r.composition, null, 2), "application/json");
  };
  E.exportCompositionMarkdown = function (basket) {
    if (!U.BasisComposition) return { ok: false, message: "Composition is not loaded" };
    var r = U.BasisComposition.build(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-composition.md", U.BasisComposition.toMarkdown(r.composition), "text/markdown");
  };
  E.exportCandidates = function (basket) {
    if (!U.BasisCandidate) return { ok: false, message: "Candidate layer is not loaded" };
    var r = U.BasisCandidate.build(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-candidates.json", JSON.stringify(r.candidates, null, 2), "application/json");
  };
  E.exportCandidatesMarkdown = function (basket) {
    if (!U.BasisCandidate) return { ok: false, message: "Candidate layer is not loaded" };
    var r = U.BasisCandidate.build(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-candidates.md", U.BasisCandidate.toMarkdown(r.candidates), "text/markdown");
  };
  E.exportTopology = function (basket) {
    if (!U.BasisTopology) return { ok: false, message: "Topology is not loaded" };
    var r = U.BasisTopology.build(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-topology.json", JSON.stringify(r.topology, null, 2), "application/json");
  };
  E.exportTopologyMarkdown = function (basket) {
    if (!U.BasisTopology) return { ok: false, message: "Topology is not loaded" };
    var r = U.BasisTopology.build(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-topology.md", U.BasisTopology.toMarkdown(r.topology), "text/markdown");
  };
  E.exportBundle = function (basket) {
    if (!U.BasisBundle) return { ok: false, message: "Bundle is not loaded" };
    var r = U.BasisBundle.build(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-bundle.json", JSON.stringify(r.bundle, null, 2), "application/json");
  };
  E.exportBundleMarkdown = function (basket) {
    if (!U.BasisBundle) return { ok: false, message: "Bundle is not loaded" };
    var r = U.BasisBundle.build(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-bundle.md", U.BasisBundle.toMarkdown(r.bundle), "text/markdown");
  };
  E.exportTwin = function (basket) {
    if (!U.BasisTwin) return { ok: false, message: "Twin is not loaded" };
    var r = U.BasisTwin.build(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-twin.json", JSON.stringify(r.twin, null, 2), "application/json");
  };
  E.exportTwinMarkdown = function (basket) {
    if (!U.BasisTwin) return { ok: false, message: "Twin is not loaded" };
    var r = U.BasisTwin.build(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-twin.md", U.BasisTwin.toMarkdown(r.twin), "text/markdown");
  };
  E.sendTwinToAtlas = function (basket) {
    try {
      if (!U.BasisTwin) return { ok: false, message: "Twin is not loaded" };
      var r = U.BasisTwin.build(basket, { now: new Date().toISOString() });
      if (!r.ok) return r;
      global.localStorage.setItem("u3ve.atlas.twin", JSON.stringify(r.twin));
      global.open("atlas.html?twin=1", "_blank", "noopener");
      return { ok: true, twin: r.twin };
    } catch (e) { return { ok: false, message: str(e && e.message || e) }; }
  };
  E.exportPositions = function (basket) {
    if (!U.BasisPositions) return { ok: false, message: "Positioning is not loaded" };
    var r = U.BasisPositions.position(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-positions.json", JSON.stringify(r.position, null, 2), "application/json");
  };
  E.exportPositionsMarkdown = function (basket) {
    if (!U.BasisPositions) return { ok: false, message: "Positioning is not loaded" };
    var r = U.BasisPositions.position(basket, { now: new Date().toISOString() });
    if (!r.ok) return r;
    return download(safeName(basket.id) + "-positions.md", U.BasisPositions.toMarkdown(r.position), "text/markdown");
  };
  E.exportCreatedBases = function (basket) {
    if (!U.BasisPositions) return { ok: false, message: "Positioning is not loaded" };
    var bases = U.BasisPositions.bases(basket);
    var set = { schema: U.BasisPositions.BASIS_SET_SCHEMA, version: U.BasisPositions.VERSION, sourceBasis: basket.id, bases: bases, digest: U.BasisCore.digestOf({ schema: U.BasisPositions.BASIS_SET_SCHEMA, bases: bases }) };
    return download(safeName(basket.id) + "-created-bases.json", JSON.stringify(set, null, 2), "application/json");
  };
  E.exportCreatedBasis = function (basket, id) {
    if (!U.BasisPositions) return { ok: false, message: "Positioning is not loaded" };
    var b = U.BasisCore.findCreatedBasis(basket, id);
    if (!b) return { ok: false, code: "E-ID", message: "Созидаемый базис не найден: " + id };
    return download(safeName(basket.id) + "-" + safeName(id) + ".json", JSON.stringify(b, null, 2), "application/json");
  };

  E.exportEprp = function (basket) {
    var h = U.BasisCore.exportEprpHandoff(basket, { now: new Date().toISOString() });
    if (!h.ok) return h;
    return download(safeName(basket.id) + "-eprp.json", JSON.stringify(h.handoff, null, 2), "application/json");
  };
  E.exportEprpMarkdown = function (basket) {
    var h = U.BasisCore.exportEprpHandoff(basket, { now: new Date().toISOString() });
    if (!h.ok) return h;
    var x = h.handoff, L = [];
    L.push("# EPRP handoff · " + (x.context && x.context.enterprise && x.context.enterprise.name || basket.id));
    L.push("", "- Схема: `" + x.schema + "`");
    L.push("- Экземпляров: **" + x.problemInstances.length + "**");
    L.push("- Утверждений: **" + x.assertions.length + "**");
    L.push("- Связей: **" + x.relations.length + "**");
    L.push("- Unknowns: **" + x.unknowns.length + "** · противоречий: **" + x.contradictions.length + "**");
    L.push("", "## Готовность", "");
    Object.keys(x.readiness && x.readiness.dimensions || {}).forEach(function (k) { var d = x.readiness.dimensions[k]; L.push("- **" + k + "**: " + d.status + (d.missing && d.missing.length ? " · missing " + d.missing.join(", ") : "")); });
    L.push("", "## Фронтир", "");
    (x.discovery && x.discovery.items || []).slice(0, 12).forEach(function (d) { L.push("- **" + d.priority + "** · " + d.type + " · " + d.title); });
    var dec = x.discoveryDecisions || {};
    if (Object.keys(dec).length) {
      L.push("", "## Решения по фронтиру", "");
      Object.keys(dec).sort().forEach(function (id) { var d = dec[id]; L.push("- `" + id + "` · **" + d.decision + "**" + (d.note ? " · " + d.note : "")); });
    }
    L.push("", "## Правый базис", "");
    (x.theoryCandidates || []).filter(function (t) { return t.status === "applicable"; }).slice(0, 12).forEach(function (t) { L.push("- `" + t.id + "` · " + t.name); });
    L.push("", "## Провенанс", "", "- База: `" + x.provenance.sourceBasisId + "` · ревизия " + x.provenance.sourceRevision, "- Дайджест: `" + x.provenance.sourceDigest + "`", "");
    return download(safeName(basket.id) + "-eprp.md", L.join("\n"), "text/markdown");
  };
  E.sendEprpToAtlas = function (basket) {
    try {
      var h = U.BasisCore.exportEprpHandoff(basket, { now: new Date().toISOString() });
      if (!h.ok) return h;
      global.localStorage.setItem("u3ve.atlas.eprp", JSON.stringify(h.handoff));
      global.open("atlas.html?eprp=1", "_blank", "noopener");
      return { ok: true };
    } catch (e) { return { ok: false, message: str(e && e.message || e) }; }
  };
  E.sendToAtlas = function (basket) {
    try {
      var p = U.BasisCore.exportPortfolio(basket);
      if (U.BasisAggregate && U.BasisAggregate.analyze) {
        var a = U.BasisAggregate.analyze(basket, { now: new Date().toISOString() });
        if (a.ok) {
          p.aggregate = U.BasisAggregate.summary(a.aggregate);
          global.localStorage.setItem("u3ve.atlas.aggregate", JSON.stringify(a.aggregate));
        }
      }
      if (U.BasisPositions) {
        var pr = U.BasisPositions.position(basket, { now: new Date().toISOString() });
        if (pr.ok) { p.positioning = U.BasisPositions.summary(pr.position); global.localStorage.setItem("u3ve.atlas.positions", JSON.stringify(pr.position)); }
      }
      global.localStorage.setItem("u3ve.atlas.portfolio", JSON.stringify(p));
      global.open("atlas.html?portfolio=1", "_blank", "noopener");
      return { ok: true };
    } catch (e) { return { ok: false, message: str(e && e.message || e) }; }
  };
  E.importEprpFromAtlas = function (basket, opts) {
    var raw = null;
    try { raw = global.localStorage.getItem("u3ve.atlas.eprp"); } catch (e) {}
    if (!raw) return { ok: false, code: "E-ATLAS", message: "В браузере нет EPRP из Атласа" };
    var parsed;
    try { parsed = JSON.parse(raw); } catch (e) { return { ok: false, code: "E-SCHEMA", message: "EPRP Атласа не JSON" }; }
    var r = U.BasisCore.importEprpHandoff(basket, parsed, opts || {});
    if (r.ok) r.mode = "eprp";
    return r;
  };
  E.importFromAtlas = function (basket, opts) {
    var raw = null;
    try { raw = global.localStorage.getItem("u3ve.atlas.portfolio"); } catch (e) {}
    if (!raw) return { ok: false, code: "E-ATLAS", message: "В браузере нет портфеля из Атласа" };
    var parsed;
    try { parsed = JSON.parse(raw); } catch (e) { return { ok: false, code: "E-SCHEMA", message: "Портфель Атласа не JSON" }; }
    return U.BasisCore.importPortfolio(basket, parsed, opts || {});
  };
  E.exportBrief = function (basket, inst) {
    var b = U.BasisCore.exportBrief(basket, inst);
    return download(safeName(inst.id) + "-brief.json", JSON.stringify(b, null, 2), "application/json");
  };
  E.copy = function (text) {
    try {
      if (global.navigator && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        return { ok: true };
      }
      var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand("copy"); ta.remove();
      return { ok: true };
    } catch (e) { return { ok: false, message: str(e && e.message || e) }; }
  };

  E.sendToSolver = function (basket, inst) {
    if (!U.SolverHandoff) return { ok: false, message: "Solver handoff is not loaded" };
    var text = U.BasisCore.solverText(basket, inst);
    return U.SolverHandoff.offer(text, {
      source: "atlas", node: inst.canonical.nodeId, title: inst.title,
      instance: inst.id, mode: "solve"
    });
  };
  E.solverPending = function () { return U.SolverHandoff && U.SolverHandoff.peek ? U.SolverHandoff.peek() : null; };

  E.readFile = function (file, cb) {
    if (!file) return cb({ ok: false, message: "No file" });
    var reader = new FileReader();
    reader.onload = function () { cb({ ok: true, text: String(reader.result || "") }); };
    reader.onerror = function () { cb({ ok: false, message: "File read failed" }); };
    reader.readAsText(file);
  };

  E.importEvidenceText = function (basket, instanceId, text, opts) {
    var parsed;
    try { parsed = JSON.parse(String(text || "")); } catch (e) { return { ok: false, code: "E-EVIDENCE", message: "Evidence is not JSON" }; }
    if (parsed && parsed.schema === "u3ve.handoff/2.0") {
      var read = U.Handoff && U.Handoff.read(parsed, Math.floor(Date.now() / 1000));
      if (!read.ok) return { ok: false, code: read.code, message: read.message };
      parsed = read.payload;
    }
    return U.BasisCore.applyEvidence(basket, instanceId, parsed, opts || {});
  };
  E.importLocalEvidence = function (basket, instanceId, opts) {
    var raw = null;
    try { raw = global.localStorage.getItem("u3ve.handoff.evidence"); } catch (e) {}
    if (!raw) return { ok: false, code: "E-EVIDENCE", message: "No solver evidence is waiting in this browser" };
    return E.importEvidenceText(basket, instanceId, raw, opts);
  };
  E.openAtlas = function (nodeId) {
    var url = "atlas.html#node=" + encodeURIComponent(str(nodeId));
    try { global.open(url, "_blank", "noopener"); return { ok: true, url: url }; }
    catch (e) { return { ok: false, message: str(e && e.message || e) }; }
  };
  E.openProcessor = function (nodeId) {
    var url = "Atlas_ontologicheskiy_protsessor.html?node=" + encodeURIComponent(str(nodeId));
    try { global.open(url, "_blank", "noopener"); return { ok: true, url: url }; }
    catch (e) { return { ok: false, message: str(e && e.message || e) }; }
  };

  E.markdownBrief = function (basket, inst) {
    var b = U.BasisCore.exportBrief(basket, inst);
    var L = [];
    L.push("# " + b.instance.title, "");
    L.push("- **Экземпляр:** `" + b.instance.id + "`");
    L.push("- **Узел Атласа:** `" + b.canonical.nodeId + "` · " + b.canonical.label);
    L.push("- **Блок:** " + b.canonical.block + " · **слой:** " + b.canonical.layer);
    L.push("- **Зрелость:** " + b.instance.maturity);
    L.push("");
    L.push("## Постановка", "", b.instance.statement || "—", "");
    L.push("## Оценки (вектор, не балл)", "", "| Ось | Значение |", "|---|---|");
    U.BasisCore.AXES.forEach(function (a) { L.push("| " + a + " | " + (b.scores[a] == null ? "—" : b.scores[a]) + " |"); });
    L.push("", "## Порты", "", "| Направление | Символ | Единица | Имя |", "|---|---|---|---|");
    (b.ports || []).forEach(function (p) { L.push("| " + p.direction + " | " + (p.symbol || "—") + " | " + (p.unit || "—") + " | " + (p.name || "—") + " |"); });
    L.push("", "## Требования", "");
    (b.requirements || []).forEach(function (r) { L.push("- **" + r.id + "** (" + (r.priority || "—") + "): " + (r.text || "")); });
    L.push("", "## Открытые вопросы", "");
    (b.questions || []).slice(0, 12).forEach(function (q) { L.push("- " + q.text); });
    L.push("", "## Трассировка", "");
    L.push("- Модель: " + (b.trace.modelRef || "—"));
    L.push("- Сертификат: " + (b.trace.certificate && b.trace.certificate.digest || "—"));
    L.push("");
    return L.join("\n");
  };
  E.exportMarkdown = function (basket, inst) {
    return download(safeName(inst.id) + "-brief.md", E.markdownBrief(basket, inst), "text/markdown");
  };

  U.BasisExport = E;
  if (typeof module !== "undefined" && module.exports) module.exports = E;
})(typeof window !== "undefined" ? window : globalThis);

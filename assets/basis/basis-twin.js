/* Firm twin — the enterprise in the problem space.
   It binds the general basis, the weighted basket, the aggregate, the EPRP
   reality layer, the selected-basis positions and the composition result into
   one versioned object. It is a view: it never mutates the basket. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var T = {};

  T.SCHEMA = "u3ve.firm.twin/1.0";
  T.VERSION = "1.0";

  function str(x) { return x == null ? "" : String(x); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }
  function digest(v) {
    if (U.BasisCore && U.BasisCore.digestOf) return U.BasisCore.digestOf(v);
    if (U.CanonicalJSON && U.FNV1a) return "fnv1a-64:" + U.FNV1a.hex64(U.CanonicalJSON.stringify(v));
    return "";
  }
  function contentForDigest(twin) { var c = clone(twin); delete c.digest; return c; }
  function statusCounts(positions) {
    return (positions || []).reduce(function (o, p) { o[p.status] = (o[p.status] || 0) + 1; return o; }, {});
  }

  T.build = function (basket, opts) {
    opts = opts || {};
    var C = U.BasisCore, P = U.BasisPositioning, D = U.BasisDiscovery;
    var AG = U.BasisAggregate, W = U.BasisWeights, GG = U.BasisGeneral, CP = U.BasisComposition;
    if (!basket || !C || !P || !D) return fail("E-TWIN", "Не загружены basis-core, positioning или discovery");
    var eprp = C.eprpOf(basket);
    var generalR = opts.general ? (opts.general.general ? opts.general : { ok: true, general: opts.general }) : (GG ? GG.build(opts.registry || U.BasisRegistryData, { now: opts.now }) : null);
    var weightsR = opts.weights ? (opts.weights.weights ? opts.weights : { ok: true, weights: opts.weights }) : (W ? W.build(basket, opts) : null);
    var weights = weightsR && weightsR.ok ? weightsR.weights : null;
    var aggregateR = opts.aggregate ? (opts.aggregate.aggregate ? opts.aggregate : { ok: true, aggregate: opts.aggregate }) : (AG ? AG.analyze(basket, { now: opts.now, registry: opts.registry, weights: weights }) : null);
    var aggregate = aggregateR && aggregateR.ok ? aggregateR.aggregate : null;
    var compositionR = opts.composition ? (opts.composition.composition ? opts.composition : { ok: true, composition: opts.composition }) : (CP ? CP.build(basket, { policy: opts.policy, weights: weights }) : null);
    var composition = compositionR && compositionR.ok ? compositionR.composition : null;
    var selection = C.selectEnsemble(basket, opts.policy || {});
    var selectedIds = selection.selected || [];
    var positions = D.selectedPositions(basket, { policy: opts.policy });
    var posById = Object.create(null);
    positions.forEach(function (p) { posById[p.instanceId] = p; });
    var instances = (basket.instances || []).map(function (inst) {
      return {
        id: inst.id,
        nodeId: inst.canonical && inst.canonical.nodeId || "",
        title: inst.title,
        statement: inst.statement || "",
        status: inst.status,
        mr: inst.gates && inst.gates.mr || "MR-0",
        global: inst.positioning ? clone(inst.positioning) : null,
        reality: P.realityPosition(inst.id, eprp.assertions, eprp.evidence),
        selected: posById[inst.id] || null,
        weights: weights && W ? W.vectorFor(weights, inst.id) : null
      };
    });
    var readinessR = D.readiness(basket, { aggregate: aggregate, formalism: opts.formalism });
    var twin = {
      schema: T.SCHEMA,
      version: T.VERSION,
      identity: {
        id: "twin-" + C.hashText(str(basket.id) + "|" + str(basket.org) + "|" + str(basket.digest)).slice(0, 10),
        title: basket.title || "Цифровой двойник фирмы",
        org: basket.org || "",
        sourceBasis: {
          id: basket.id, revision: basket.revision, status: basket.status,
          digest: basket.digest || C.digestOf(C.contentForDigest(basket)),
          sealedAt: basket.sealedAt || null
        },
        generatedAt: opts.now || ""
      },
      context: eprp.context ? clone(eprp.context) : null,
      eprp: {
        schema: eprp.schema,
        digest: C.eprpDigestOfSources(basket),
        selection: clone(selection),
        assertions: clone(eprp.assertions || []),
        evidence: clone(eprp.evidence || []),
        relations: clone(eprp.relations || [])
      },
      basis: {
        general: generalR && generalR.ok ? { schema: generalR.general.schema, digest: generalR.general.digest, summary: GG.summary(generalR.general) } : null,
        weights: weights ? { schema: weights.schema, digest: weights.digest, summary: W.summary(weights) } : null,
        aggregate: aggregate ? { schema: aggregate.schema, digest: aggregate.digest, nature: AG.nature(aggregate), summary: AG.summary(aggregate) } : null,
        composition: composition ? { schema: composition.schema, digest: composition.digest, summary: CP.summary(composition) } : null
      },
      instances: instances,
      positions: {
        global: instances.filter(function (i) { return i.global; }).length,
        reality: instances.filter(function (i) { return i.reality && i.reality.reality; }).length,
        selected: statusCounts(positions),
        rows: positions
      },
      composition: composition,
      readiness: readinessR && readinessR.ok ? readinessR.readiness : null,
      digest: ""
    };
    twin.digest = digest(contentForDigest(twin));
    return ok({ twin: twin, summary: T.summary(twin) });
  };

  T.validate = function (twin) {
    var errors = [];
    if (!twin || typeof twin !== "object") return { ok: false, errors: ["twin is not an object"] };
    if (twin.schema !== T.SCHEMA) errors.push("schema must be " + T.SCHEMA);
    if (twin.version !== T.VERSION) errors.push("version must be " + T.VERSION);
    if (!twin.identity || !str(twin.identity.id)) errors.push("identity.id is required");
    if (!Array.isArray(twin.instances)) errors.push("instances must be an array");
    if (!twin.basis || !twin.basis.general || twin.basis.general.schema !== "u3ve.basis.general/1.0") errors.push("basis.general is missing");
    if (!twin.basis || !twin.basis.weights || twin.basis.weights.schema !== "u3ve.basis.weights/1.0") errors.push("basis.weights is missing");
    if (!twin.basis || !twin.basis.aggregate || twin.basis.aggregate.schema !== "u3ve.basis.aggregate/1.0") errors.push("basis.aggregate is missing");
    if (!twin.basis || !twin.basis.composition || twin.basis.composition.schema !== "u3ve.basis.composition/1.0") errors.push("basis.composition is missing");
    (twin.instances || []).forEach(function (i) {
      if (!i || !str(i.id)) errors.push("instance without id");
      if (!i.global) errors.push("instance " + (i && i.id) + " has no global position");
      if (!i.selected || i.selected.schema !== "u3ve.eprp.selected-position/1.0") errors.push("instance " + (i && i.id) + " has no selected position");
    });
    if (twin.digest && twin.digest !== digest(contentForDigest(twin))) errors.push("digest mismatch");
    return { ok: !errors.length, errors: errors };
  };

  T.summary = function (twin) {
    if (!twin) return null;
    return {
      schema: twin.schema, version: twin.version, digest: twin.digest,
      id: twin.identity && twin.identity.id,
      org: twin.identity && twin.identity.org,
      instances: (twin.instances || []).length,
      selected: twin.positions && twin.positions.selected || {},
      general: twin.basis && twin.basis.general ? twin.basis.general.digest : null,
      weights: twin.basis && twin.basis.weights ? twin.basis.weights.digest : null,
      aggregate: twin.basis && twin.basis.aggregate ? twin.basis.aggregate.digest : null,
      composition: twin.basis && twin.basis.composition ? twin.basis.composition.summary : null,
      readiness: twin.readiness ? twin.readiness.mr : null
    };
  };

  T.toMarkdown = function (twin) {
    if (!twin) return "";
    var L = ["# Цифровой двойник фирмы", ""];
    L.push("- Схема: `" + twin.schema + "`");
    L.push("- Дайджест: `" + twin.digest + "`");
    L.push("- Организация: **" + (twin.identity.org || "—") + "**");
    L.push("- Экземпляров: **" + (twin.instances || []).length + "**");
    L.push("- Общий базис: `" + (twin.basis.general ? twin.basis.general.digest : "—") + "`");
    L.push("- Взвешенный базис: `" + (twin.basis.weights ? twin.basis.weights.digest : "—") + "`");
    L.push("- Агрегат: `" + (twin.basis.aggregate ? twin.basis.aggregate.digest : "—") + "` · " + (twin.basis.aggregate ? twin.basis.aggregate.nature : "—"));
    L.push("");
    L.push("## Позиции");
    L.push("");
    (twin.instances || []).forEach(function (i) {
      L.push("- **" + i.id + " · " + i.title + "** — " + (i.selected ? i.selected.status : "unknown"));
    });
    L.push("");
    if (twin.composition) {
      L.push("## Композиция");
      L.push("");
      L.push("- Кандидатов в одну модель: **" + (twin.composition.components || []).length + "**");
      L.push("- Только сосуществуют: **" + (twin.composition.coexist || []).length + "** пар");
      L.push("- Конфликты: **" + (twin.composition.conflicts || []).length + "**");
      L.push("");
    }
    return L.join("\n");
  };

  U.BasisTwin = T;
  if (typeof module !== "undefined" && module.exports) module.exports = T;
})(typeof window !== "undefined" ? window : globalThis);

/* General basis — the versioned left/right contract for describing Atlas
   problem nodes. It wraps the executable dual-basis registry; it does not
   replace OPE and it does not contain enterprise instances.

   Left  : PRB dimensions, categories, problem formula, typing rules,
           distinctions, DDD, uncertainty and time scales.
   Right : UFKB families/theories, formal patterns, alignment, fit criteria,
           hard incompatibilities and the status ladder.
   Both sides are exported together with a deterministic digest. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var G = {};

  G.SCHEMA = "u3ve.basis.general/1.0";
  G.VERSION = "1.0";
  G.EXPECTED_DIMS = ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "X1", "X2"];

  function str(x) { return x == null ? "" : String(x); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function fail(code, message) { return { ok: false, code: code, message: message }; }
  function ok(x) { var o = { ok: true }; Object.keys(x || {}).forEach(function (k) { o[k] = x[k]; }); return o; }
  function digest(v) {
    if (U.BasisCore && U.BasisCore.digestOf) return U.BasisCore.digestOf(v);
    if (U.CanonicalJSON && U.FNV1a) return "fnv1a-64:" + U.FNV1a.hex64(U.CanonicalJSON.stringify(v));
    return "";
  }
  function contentForDigest(general) {
    var c = clone(general);
    delete c.digest;
    if (c.meta) delete c.meta.builtAt;
    return c;
  }

  G.build = function (registry, opts) {
    opts = opts || {};
    registry = registry || U.BasisRegistryData;
    if (!registry || !registry.prb || !registry.ufkb) return fail("E-GENERAL-REG", "Реестр общего базиса не загружен");
    var prb = registry.prb, ufkb = registry.ufkb;
    var dimensions = clone(prb.dimensions || []).concat(clone(prb.transversal || []));
    var ids = Object.create(null);
    dimensions.forEach(function (d) { if (d && d.id) ids[d.id] = 1; });
    var missing = G.EXPECTED_DIMS.filter(function (d) { return !ids[d]; });
    if (missing.length) return fail("E-GENERAL-DIMS", "В общем базисе нет измерений: " + missing.join(", "));
    var theoryIds = Object.create(null);
    (ufkb.theories || []).forEach(function (t) { if (t && t.id) theoryIds[t.id] = 1; });
    var patternIds = Object.create(null);
    (registry.patterns || []).forEach(function (p) { if (p && p.id) patternIds[p.id] = 1; });

    var general = {
      schema: G.SCHEMA,
      version: G.VERSION,
      meta: {
        title: "Общий онтологический базис проблем Атласа",
        registrySchema: registry.meta && registry.meta.schema || "",
        registryVersion: registry.meta && registry.meta.version || "",
        registryDate: registry.meta && registry.meta.date || "",
        sources: clone(registry.meta && registry.meta.sources || []),
        builtAt: opts.now || "",
        purpose: "Описывать узлы Атласа до предприятия: что существует, чем измеряется, как связано, почему возникает, что возможно, что должно быть и что известно."
      },
      sides: {
        left: { id: "left", name: "Метафизика и онтология", role: "что существует, в каких категориях и с какими обязательствами", axes: G.EXPECTED_DIMS.slice() },
        right: { id: "right", name: "Математика, философские системы, системный анализ", role: "какие формальные структуры и теории применимы и на каких предпосылках", families: clone(ufkb.families || []) }
      },
      left: {
        schema: "u3ve.basis.general.left/1.0",
        dimensions: dimensions,
        categories16: clone(prb.categories16_map || []),
        problemFormula: clone(prb.problem_formula || []),
        wellPosedness: clone(prb.wellposedness || []),
        typingRules: clone(prb.typing_rules || []),
        executableTypingRules: clone(prb.typing_rules_executable || []),
        distinctions: clone(prb.distinctions || []),
        ddd: clone(prb.ddd || []),
        uncertaintyKinds: clone(prb.uncertainty_kinds || []),
        timeScales: clone(prb.time_scales || []),
        features: clone(registry.features || []),
        unknownPolicy: clone(prb.unknown_policy || null)
      },
      right: {
        schema: "u3ve.basis.general.right/1.0",
        families: clone(ufkb.families || []),
        klirLevels: clone(ufkb.klir_levels || []),
        theories: clone(ufkb.theories || []),
        patterns: clone(registry.patterns || []),
        alignment: clone(registry.alignment_L1 || []),
        fitCriteria: clone(registry.fit_criteria || []),
        hardIncompatibilities: clone(registry.hard_incompatibilities || []),
        statusLadder: clone(registry.status_ladder || [])
      },
      digest: ""
    };
    general.digest = digest(contentForDigest(general));
    return ok({ general: general, counts: G.summary(general) });
  };

  G.validate = function (general) {
    var errors = [];
    if (!general || typeof general !== "object") return { ok: false, errors: ["general basis is not an object"] };
    if (general.schema !== G.SCHEMA) errors.push("schema must be " + G.SCHEMA);
    if (general.version !== G.VERSION) errors.push("version must be " + G.VERSION);
    if (!general.left || general.left.schema !== "u3ve.basis.general.left/1.0") errors.push("left side is missing");
    if (!general.right || general.right.schema !== "u3ve.basis.general.right/1.0") errors.push("right side is missing");
    if (general.left && Array.isArray(general.left.dimensions)) {
      var ids = Object.create(null);
      general.left.dimensions.forEach(function (d) { if (d && d.id) ids[d.id] = 1; });
      G.EXPECTED_DIMS.forEach(function (d) { if (!ids[d]) errors.push("missing dimension " + d); });
    } else errors.push("left.dimensions must be an array");
    if (general.right) {
      if (!Array.isArray(general.right.theories) || !general.right.theories.length) errors.push("right.theories is empty");
      if (!Array.isArray(general.right.patterns) || !general.right.patterns.length) errors.push("right.patterns is empty");
      var tids = Object.create(null), pids = Object.create(null);
      (general.right.theories || []).forEach(function (t) { if (!t || !str(t.id)) errors.push("theory without id"); else if (tids[t.id]) errors.push("duplicate theory " + t.id); else tids[t.id] = 1; });
      (general.right.patterns || []).forEach(function (p) { if (!p || !str(p.id)) errors.push("pattern without id"); else if (pids[p.id]) errors.push("duplicate pattern " + p.id); else pids[p.id] = 1; });
    }
    if (general.digest && general.digest !== digest(contentForDigest(general))) errors.push("digest mismatch");
    return { ok: !errors.length, errors: errors };
  };

  G.summary = function (general) {
    if (!general) return null;
    var left = general.left || {}, right = general.right || {};
    return {
      schema: general.schema, version: general.version, digest: general.digest,
      dimensions: (left.dimensions || []).length,
      categories: (left.categories16 || []).length,
      features: (left.features || []).length,
      theories: (right.theories || []).length,
      patterns: (right.patterns || []).length,
      families: (right.families || []).length,
      alignment: (right.alignment || []).length
    };
  };

  G.index = function (general) {
    var out = { dims: Object.create(null), theories: Object.create(null), patterns: Object.create(null) };
    ((general && general.left && general.left.dimensions) || []).forEach(function (d) { if (d && d.id) out.dims[d.id] = d; });
    ((general && general.right && general.right.theories) || []).forEach(function (t) { if (t && t.id) out.theories[t.id] = t; });
    ((general && general.right && general.right.patterns) || []).forEach(function (p) { if (p && p.id) out.patterns[p.id] = p; });
    return out;
  };

  G.toMarkdown = function (general) {
    if (!general) return "";
    var s = G.summary(general), L = [];
    L.push("# Общий базис проблем Атласа");
    L.push("");
    L.push("- Схема: `" + s.schema + "`");
    L.push("- Версия: `" + s.version + "`");
    L.push("- Дайджест: `" + s.digest + "`");
    L.push("- Левая сторона: " + s.dimensions + " измерений, " + s.categories + " категорий, " + s.features + " признаков.");
    L.push("- Правая сторона: " + s.theories + " теорий, " + s.patterns + " паттернов, " + s.families + " семейств.");
    L.push("");
    L.push("## Левая сторона · онтология");
    L.push("");
    (general.left.dimensions || []).forEach(function (d) { L.push("- **" + d.id + " · " + (d.name || "") + "** — " + (d.question || "")); });
    L.push("");
    L.push("## Правая сторона · формальные системы");
    L.push("");
    (general.right.families || []).forEach(function (f) { L.push("- **" + f[0] + "** — " + f[1]); });
    L.push("");
    return L.join("\n");
  };

  U.BasisGeneral = G;
  if (typeof module !== "undefined" && module.exports) module.exports = G;
})(typeof window !== "undefined" ? window : globalThis);

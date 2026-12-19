/* Catalog renderer: node -> family -> model tree with search, filters,
   favorites, recents and inline formulas. The module is a pure function of
   its options; the application owns the state and persistence. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function normalize(s) {
    return String(s == null ? "" : s).toLowerCase().replace(/\s+/g, " ").trim();
  }

  function modelFormula(model) {
    if (!model) return "";
    if (model.formulaText) return model.formulaText;
    var exprs = model.exprs || {};
    var keys = Object.keys(exprs);
    if (keys.length) return keys[0] + " = " + exprs[keys[0]];
    return model.description || "";
  }

  function haystack(model) {
    var parts = [model.title, model.id, model.family, model.formulaText, model.description];
    Object.keys(model.exprs || {}).forEach(function (k) {
      parts.push(k, model.exprs[k]);
      var fn = model.exprs[k];
      if (fn) parts.push(fn.replace(/[^A-Za-z_][A-Za-z0-9_]*/g, " "));
    });
    Object.keys(model.params || {}).forEach(function (k) {
      parts.push(k);
      var p = model.params[k] || {};
      parts.push(p.label, p.unit, p.group);
    });
    return normalize(parts.filter(Boolean).join(" "));
  }

  function matches(model, query) {
    var q = normalize(query);
    if (!q) return true;
    var hay = haystack(model);
    return q.split(" ").every(function (token) { return hay.indexOf(token) >= 0; });
  }

  function filterModel(model, opts) {
    var filter = (opts && opts.filter) || "all";
    var favSet = opts && opts._favSet;
    if (filter === "sim" && model.family !== "sim") return false;
    if (filter === "math" && (model.family === "sim" || model.family === "data")) return false;
    if (filter === "fav" && (!favSet || !favSet[model.id])) return false;
    return matches(model, opts && opts.query);
  }

  function render(opts) {
    opts = opts || {};
    var nodes = opts.nodes || [];
    var families = opts.families || [];
    var modelsFor = opts.modelsFor || function () { return []; };
    var currentModel = opts.currentModel || "";
    var query = normalize(opts.query);
    var filter = opts.filter || "all";
    var favSet = {};
    (opts.favorites || []).forEach(function (id) { favSet[id] = true; });
    var local = {};
    Object.keys(opts).forEach(function (k) { local[k] = opts[k]; });
    local._favSet = favSet;

    var modelById = opts.modelById || function (id) { return U.Catalog && U.Catalog.byId ? U.Catalog.byId[id] : null; };
    var famById = {};
    families.forEach(function (f) { famById[f.id] = f; });

    function row(model) {
      var formula = modelFormula(model);
      var isFav = !!favSet[model.id];
      var openFormula = opts.formulaOpen === model.id;
      var html = '<div class="catalog-row">' +
        '<button class="catalog-item' + (model.id === currentModel ? " active" : "") + '" data-model="' + esc(model.id) + '"' +
        (model.id === currentModel ? ' aria-current="true"' : "") + '>' +
        '<span class="ci-title">' + esc(model.title) + '</span>' +
        '<span class="ci-formula" title="' + esc(formula) + '">' + esc(formula) + '</span>' +
        '</button>' +
        '<span class="catalog-row-actions">' +
        '<button class="ci-act ci-fav' + (isFav ? " on" : "") + '" data-fav="' + esc(model.id) + '" aria-pressed="' + isFav + '" aria-label="Toggle favorite" title="Favorite">' + (isFav ? "★" : "☆") + '</button>' +
        '<button class="ci-act ci-formula-btn" data-formula="' + esc(model.id) + '" aria-expanded="' + openFormula + '" aria-label="Show expressions" title="Expressions">ƒ</button>' +
        '</span></div>';
      if (openFormula) {
        var keys = Object.keys(model.exprs || {});
        html += '<div class="catalog-formula-card">' + (keys.length ? keys.map(function (k) {
          return '<div class="cf-row"><b>' + esc(k) + '</b><span>' + esc(model.exprs[k]) + '</span></div>';
        }).join("") : '<div class="cf-row"><span>' + esc(model.description || "No symbolic expressions.") + '</span></div>') + '</div>';
      }
      return html;
    }

    function uniqueModels(list) {
      var seen = {}, out = [];
      list.forEach(function (m) { if (m && !seen[m.id]) { seen[m.id] = true; out.push(m); } });
      return out;
    }

    var html = "";
    var favModels = (opts.favorites || []).map(modelById).filter(Boolean).filter(function (m) { return filterModel(m, local); });
    var recentModels = (opts.recents || []).map(modelById).filter(Boolean).filter(function (m) { return filterModel(m, local) && !favSet[m.id]; });
    if (favModels.length && filter !== "fav" && !query) {
      html += '<div class="catalog-section" role="group" aria-label="Pinned"><div class="catalog-section-head"><span>PINNED</span><em>' + favModels.length + '</em></div>' +
        uniqueModels(favModels).map(row).join("") + '</div>';
    }
    if (recentModels.length && filter === "all" && !query) {
      html += '<div class="catalog-section" role="group" aria-label="Recent"><div class="catalog-section-head"><span>RECENT</span><em>' + recentModels.length + '</em></div>' +
        uniqueModels(recentModels).map(row).join("") + '</div>';
    }

    var total = 0;
    nodes.forEach(function (node) {
      var nodeModels = uniqueModels(modelsFor(node.id) || []).filter(function (m) { return filterModel(m, local); });
      if (!nodeModels.length) return;
      total += nodeModels.length;
      var openValue = opts.openNodes ? opts.openNodes[node.id] : undefined;
      var nodeOpen = query ? true : (openValue === true || (openValue !== false && node.id === opts.currentNode));
      html += '<div class="catalog-node">' +
        '<button class="catalog-node-head" data-cat-node="' + esc(node.id) + '" aria-expanded="' + nodeOpen + '">' +
        '<span class="cn-caret">' + (nodeOpen ? "▾" : "▸") + '</span>' +
        '<i class="cn-dot" style="background:' + esc(node.accent || "var(--cyan)") + '"></i>' +
        '<span class="cn-title">' + esc(node.short || node.title) + '</span>' +
        '<em class="cn-count">' + nodeModels.length + '</em></button>';
      if (nodeOpen) {
        html += '<div>';
        var groups = {};
        nodeModels.forEach(function (m) { (groups[m.family] = groups[m.family] || []).push(m); });
        families.forEach(function (f) {
          var list = groups[f.id];
          if (!list || !list.length) return;
          var key = "node:" + node.id + ":family:" + f.id;
          var fValue = opts.openFamilies ? opts.openFamilies[key] : undefined;
          var hasCurrent = list.some(function (m) { return m.id === currentModel; });
          var familyOpen = query ? true : (fValue === true || (fValue !== false && hasCurrent));
          html += '<div class="catalog-family">' +
            '<button class="catalog-family-head" data-cat-family="' + esc(key) + '" aria-expanded="' + familyOpen + '">' +
            '<span class="cf-caret">' + (familyOpen ? "▾" : "▸") + '</span>' +
            '<span class="cf-glyph">' + esc(f.glyph || "·") + '</span>' +
            '<span class="cf-title">' + esc(f.label) + '</span><em class="cf-count">' + list.length + '</em></button>';
          if (familyOpen) html += '<div class="catalog-models">' + list.map(row).join("") + '</div>';
          html += '</div>';
        });
        html += '</div>';
      }
      html += '</div>';
    });

    if (!total) {
      html += '<div class="catalog-empty" role="none">No models match' + (query ? ' “' + esc(opts.query) + '”' : "") + '.</div>';
    }
    return html;
  }

  U.CatalogUI = {
    render: render, matches: matches, modelFormula: modelFormula,
    normalize: normalize, filterModel: filterModel
  };
})(typeof window !== "undefined" ? window : globalThis);

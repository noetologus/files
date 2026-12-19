/* Node registry: a node owns several models. The lab node is the fallback for
   mathematical models that are not bound to a domain node. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var C = U.Catalog;
  var list = [
    {
      id: "energy", title: "Энергоузел", short: "Энергия", accent: "#ffb15c",
      subtitle: "Баланс, накопитель и структура генерации",
      description: "Суточные сценарии узла: спрос, ВИЭ, газ, цена, CO₂ и арбитраж накопителя.",
      presentation: {
        context: "Энергоузел · баланс и структура",
        caption: "Сценарий энергоузла: спрос, солнце, ветер, газ, цена и CO₂.",
        analysis: "Анализируется суточный баланс мощности и структура покрытия спроса.",
        source: "U3VE · Energy node"
      },
      models: ["sim-energy-day", "sim-energy-storage", "sim-energy-mix"],
      defaultModel: "sim-energy-day"
    },
    {
      id: "mobility", title: "Мобильность", short: "Мобильность", accent: "#5ef2ff",
      subtitle: "Поездки, EV и загрузка сети",
      description: "Суточный спрос на поездки, структура транспорта, зарядка EV и выбросы.",
      presentation: {
        context: "Мобильность · поездки и EV",
        caption: "Сценарий мобильности: поездки, транспорт, EV, загрузка сети и выбросы.",
        analysis: "Анализируется пиковый спрос и вклад электрического транспорта.",
        source: "U3VE · Mobility node"
      },
      models: ["sim-mobility-day", "sim-mobility-ev"],
      defaultModel: "sim-mobility-day"
    },
    {
      id: "heat", title: "Тепло", short: "Тепло", accent: "#ff6b9d",
      subtitle: "Тепловой насос, котёл и COP",
      description: "Тепловой баланс узла: спрос, тепловой насос, газовый котёл и CO₂.",
      presentation: {
        context: "Тепло · насос и котёл",
        caption: "Тепловой баланс: спрос, тепловой насос, газовый котёл и CO₂.",
        analysis: "Анализируется, когда теплового насоса не хватает и какую долю закрывает котёл.",
        source: "U3VE · Heat node"
      },
      models: ["sim-heat-day"],
      defaultModel: "sim-heat-day"
    },
    {
      id: "lab", title: "Матлаборатория", short: "Матлаб", accent: "#3ddc97",
      subtitle: "Базовые математические семейства",
      description: "Все базовые модели U3VE: поверхности, изоповерхности, ОДУ, карты, оптимизация, вероятность, матрицы, графы и регрессия.",
      presentation: {
        context: "Матлаборатория · универсальный стенд",
        caption: "Лаборатория моделей: формулы, поверхности, ОДУ, графы и данные.",
        analysis: "Анализируется выбранная математическая модель и её визуальный базис.",
        source: "U3VE · Model lab"
      },
      models: null,
      defaultModel: "explicit-wave"
    }
  ];
  var byId = {};
  list.forEach(function (n) { byId[n.id] = n; });

  function normalizeNode(n) {
    if (!n || !n.id) return null;
    var out = {};
    Object.keys(n).forEach(function (k) { out[k] = n[k]; });
    out.id = String(n.id);
    out.title = n.title || n.id;
    out.short = n.short || n.title || n.id;
    out.accent = n.accent || "#5ef2ff";
    out.subtitle = n.subtitle || "";
    out.description = n.description || "";
    out.presentation = n.presentation || {};
    out.models = n.models === "auto" ? null : (Array.isArray(n.models) ? n.models.slice() : null);
    out.defaultModel = n.defaultModel || (out.models && out.models[0]) || null;
    return out;
  }
  function modelsFor(id) {
    var node = byId[id];
    if (!node) return [];
    if (node.models) return node.models.map(function (mid) { return C.byId[mid]; }).filter(Boolean);
    return C.models.filter(function (m) { return !m.nodes || !m.nodes.length; });
  }
  function nodeOf(modelId) {
    var m = C.byId[modelId];
    if (!m) return list[0] ? list[0].id : "lab";
    if (m.node) return m.node;
    if (m.nodes && m.nodes.length) return m.nodes[0];
    if (byId.lab) return "lab";
    return list[0] ? list[0].id : "lab";
  }
  function count(id) { return modelsFor(id).length; }
  function replace(nodes, opts) {
    if (!Array.isArray(nodes) || !nodes.length) return U.Nodes;
    var next = nodes.map(normalizeNode).filter(Boolean);
    if (!next.length) return U.Nodes;
    list.length = 0;
    next.forEach(function (n) { list.push(n); });
    byId = {};
    list.forEach(function (n) { byId[n.id] = n; });
    U.Nodes.byId = byId;
    U.Nodes.defaultNode = (opts && opts.defaultNode && byId[opts.defaultNode]) ? opts.defaultNode : list[0].id;
    return U.Nodes;
  }
  function add(node) {
    var n = normalizeNode(node);
    if (!n) return U.Nodes;
    var at = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === n.id) { at = i; break; }
    if (at >= 0) list[at] = n; else list.push(n);
    byId[n.id] = n;
    return U.Nodes;
  }
  function remove(id) {
    var at = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) { at = i; break; }
    if (at < 0) return U.Nodes;
    list.splice(at, 1); delete byId[id];
    if (U.Nodes.defaultNode === id) U.Nodes.defaultNode = list[0] ? list[0].id : null;
    return U.Nodes;
  }

  U.Nodes = {
    list: list, byId: byId, modelsFor: modelsFor, nodeOf: nodeOf, count: count,
    defaultNode: "energy", replace: replace, add: add, remove: remove, normalize: normalizeNode
  };
})(window);

/* The universal basis: eleven descriptive axes and their numeric projection.
   The descriptive axes answer "where in the Atlas is this problem?"; the vector
   is the disposable B tensor (instances x 11) used by the basis map and by the
   mathematization brief.  Canonical nodes are immutable: an enterprise instance
   carries its own basis corrections with a reason. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  var LAYER_ORDER = PS.Ontology ? PS.Ontology.LAYERS : ["physical", "technological", "information", "organizational", "economic", "regulatory", "social", "risk", "meta"];
  var LAYER_LABEL = {
    physical: "физика / ядро", technological: "технология", information: "информация / метрика",
    organizational: "организация / рынок", economic: "экономика", regulatory: "норма / регулирование",
    social: "социальное", risk: "риск / этика", meta: "метаонтология"
  };
  var AXES = [
    { key: "layer", label: "Слой смысла", question: "к какому контуру относится?" },
    { key: "subtype", label: "Род задачи", question: "что это за род?" },
    { key: "time", label: "Масштаб времени", question: "на каком горизонте?" },
    { key: "trl", label: "Готовность (TRL)", question: "насколько зрело?" },
    { key: "scale", label: "Масштаб ветви", question: "сколько «вещества»?" },
    { key: "tags", label: "Методы и стандарты", question: "какие методы затронуты?" },
    { key: "tools", label: "Инструменты", question: "какие библиотеки?" },
    { key: "protocols", label: "Протоколы", question: "какие интерфейсы?" },
    { key: "regulatory", label: "Регулирование", question: "какие нормы?" },
    { key: "method", label: "Математический подход", question: "какой аппарат применим?" },
    { key: "role", label: "Роль", question: "чья линза это видит?" }
  ];
  var VECTOR_AXES = ["время", "TRL", "теги", "инструменты", "протоколы", "регулирование", "слой", "аппарат", "критичность", "сходство", "уверенность"];
  var TIME_RANK = ["не указан", "статично", "мс", "с", "мин", "часы", "сутки", "неделя", "месяц", "год", "годы", "дата"];
  var LAYER_ALIAS = { core: "physical", tech: "technological", comm: "organizational", law: "regulatory", metric: "information", dark: "risk", neutral: "meta" };

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }

  function normalizeTime(value) {
    if (value == null || value === "") return { r: 0, label: "не указан" };
    var s = str(value);
    if (/^\d{4}/.test(s)) return { r: 11, label: "дата: " + s.slice(0, 10), date: true };
    var low = s.toLowerCase();
    var map = [["мс", 2], ["ms", 2], ["миллисек", 2], ["сек", 3], [" сек", 3], ["мин", 4], ["час", 5],
      ["сут", 6], ["дн", 6], ["нед", 7], ["мес", 8], ["год", 9], ["лет", 10], ["статич", 1]];
    for (var i = 0; i < map.length; i++) if (low.indexOf(map[i][0]) >= 0) return { r: map[i][1], label: s };
    return { r: 0, label: s };
  }

  function normalizeBasis(raw) {
    raw = raw || {};
    var time = raw.time && typeof raw.time === "object" ? raw.time : normalizeTime(raw.time);
    var rawLayer = str(raw.layer || raw.yk || "meta");
    var layer = LAYER_ALIAS[rawLayer] || rawLayer;
    var rawTrl = raw.trlk != null ? raw.trlk : (typeof raw.trl === "number" ? raw.trl : null);
    return {
      layer: layer,
      layerLabel: str(raw.layerLabel || raw.y || LAYER_LABEL[layer] || LAYER_LABEL[rawLayer] || "—"),
      subtype: str(raw.subtype || "—"),
      time: { r: clamp(num(time.r, 0), 0, 11), label: str(time.label || "не указан"), date: !!time.date },
      trl: rawTrl == null ? null : clamp(num(rawTrl, 0), 0, 9),
      trlLabel: str(raw.trlLabel || (raw.trl != null ? raw.trl : (rawTrl == null ? "не указан" : rawTrl + " / 5"))),
      scale: str(raw.scale == null ? "—" : raw.scale),
      tags: num(raw.tags, 0), tools: num(raw.tools, 0),
      protocols: num(raw.protocols != null ? raw.protocols : raw.proto, 0),
      regulatory: num(raw.regulatory != null ? raw.regulatory : raw.reg, 0),
      method: str(raw.method || "—"), role: str(raw.role || "—")
    };
  }

  function of(node) {
    node = node || {};
    var math = node.math || {};
    var items = num(math.items, 0);
    var titles = arr(math.titles).filter(Boolean);
    var b = {
      layer: node.layer || "meta",
      layerLabel: LAYER_LABEL[node.layer] || node.layer || "—",
      subtype: node.kind === "problem" ? "problem" : (node.kind || "—"),
      time: normalizeTime(node.time != null ? node.time : node.ts),
      trl: node.trl == null ? null : num(node.trl, 0),
      trlLabel: node.trl == null ? "не указан" : node.trl + " / 5",
      scale: node.scale != null ? str(node.scale) : (arr(node.metrics).length ? arr(node.metrics).length + " метрик" : "—"),
      tags: arr(node.tags).length,
      tools: arr(node.tools).length,
      protocols: arr(node.protocols || node.proto).length,
      regulatory: arr(node.regulatory || node.reg).length,
      method: items ? (titles.slice(0, 2).join(", ") || "формулы (" + items + ")") : "—",
      role: arr(node.roles).join(", ") || "—"
    };
    return normalizeBasis(b);
  }

  function fingerprint(node) {
    node = node || {};
    return { id: str(node.id), l: str(node.title), p: str(node.parent), blk: str((node.path || [])[0]), path: arr(node.path).slice(0, 4) };
  }

  var COVER_FIELDS = ["problem", "inputs", "outputs", "constraints", "failureModes", "metrics", "evidence", "tags", "math", "roles"];
  function coverage(node) {
    var hit = 0;
    COVER_FIELDS.forEach(function (k) {
      var v = node && node[k];
      if (v && (typeof v !== "object" || Object.keys(v).length)) hit++;
    });
    return hit / COVER_FIELDS.length;
  }

  function boilerplate(node, index) {
    if (!node || !index) return [];
    var parent = index.byId && index.byId[node.parent];
    if (!parent) return [];
    var fields = [];
    ["inputs", "outputs", "constraints", "failureModes", "metrics"].forEach(function (key) {
      var a = arr(node[key]), b = arr(parent[key]);
      if (a.length && b.length && JSON.stringify(a) === JSON.stringify(b)) fields.push(key);
    });
    return fields;
  }

  function basisOf(instance, node) {
    return instance && instance.basis ? normalizeBasis(instance.basis) : of(node || {});
  }

  function vector(instance, node) {
    var b = basisOf(instance, node), p = instance && instance.profile || {};
    var time = instance && instance.basisTime != null && instance.basisTime !== "" ? num(instance.basisTime, b.time.r) : b.time.r;
    var layerIdx = Math.max(0, LAYER_ORDER.indexOf(b.layer));
    return [
      clamp(time / 11, 0, 1), clamp((b.trl || 0) / 5, 0, 1), clamp(b.tags / 10, 0, 1),
      clamp(b.tools / 10, 0, 1), clamp(b.protocols / 10, 0, 1), clamp(b.regulatory / 10, 0, 1),
      clamp((layerIdx + 1) / LAYER_ORDER.length, 0, 1), b.method === "—" ? 0 : 1,
      clamp((node && node.criticality || 0) / 5, 0, 1), clamp(num(p.similarity, 0), 0, 1), clamp(num(p.confidence, 0) / 10, 0, 1)
    ];
  }

  function active(pf) { return (pf.instances || []).filter(function (x) { return x.status !== "rejected"; }); }
  function nodeOf(index, x) { return index && index.byId && index.byId[(x.canonicalNodeIds || [])[0]]; }

  function matrix(pf, index) {
    var rows = active(pf).map(function (x) {
      var node = nodeOf(index, x);
      var b = basisOf(x, node || {});
      return {
        instanceId: x.id, title: x.title, layer: b.layer || x.layer,
        vector: vector(x, node || {}), basis: b, fingerprint: fingerprint(node || {})
      };
    });
    return { schema: "u3ve.problem-basis/1.0", axes: VECTOR_AXES, shape: [rows.length, VECTOR_AXES.length], rows: rows };
  }

  function map(pf, index) {
    var layers = LAYER_ORDER.map(function (l) { return { layer: l, label: LAYER_LABEL[l], items: [] }; });
    matrix(pf, index).rows.forEach(function (r) {
      var row = layers.filter(function (l) { return l.layer === r.layer; })[0] || layers[layers.length - 1];
      row.items.push({ instanceId: r.instanceId, title: r.title, time: r.basis.time.r, timeLabel: r.basis.time.label, trl: r.basis.trl, similarity: r.vector[9], confidence: r.vector[10] });
    });
    return { schema: "u3ve.problem-basis-map/1.0", layers: layers.filter(function (l) { return l.items.length; }), emptyLayers: layers.filter(function (l) { return !l.items.length; }).map(function (l) { return l.layer; }) };
  }

  function gaps(pf, index) {
    var m = matrix(pf, index), rows = m.rows;
    var axes = VECTOR_AXES.map(function (label, i) {
      var filled = rows.filter(function (r) { return r.vector[i] > 0.001; }).length;
      return { key: label, index: i, filled: filled, missing: rows.length - filled };
    });
    return {
      schema: "u3ve.problem-basis-gaps/1.0", instances: rows.length,
      axes: axes, emptyAxes: axes.filter(function (a) { return a.filled === 0; }).map(function (a) { return a.key; }),
      emptyLayers: map(pf, index).emptyLayers
    };
  }

  PS.Basis = {
    AXES: AXES, VECTOR_AXES: VECTOR_AXES, TIME_RANK: TIME_RANK, LAYER_ORDER: LAYER_ORDER, LAYER_LABEL: LAYER_LABEL,
    normalizeTime: normalizeTime, normalizeBasis: normalizeBasis, of: of, basisOf: basisOf, fingerprint: fingerprint,
    coverage: coverage, boilerplate: boilerplate, vector: vector, matrix: matrix, map: map, gaps: gaps
  };
})(typeof window !== "undefined" ? window : globalThis);

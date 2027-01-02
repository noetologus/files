/* Problem Reality Basis (PRB-0.1).
   The ontological side of the dual basis: what exists in the problem situation,
   before any mathematical discipline is chosen.  It is deliberately independent
   of POCS (the coordinate layer) and of UFKB (the formal-method layer). */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  var VERSION = "PRB-0.1";

  var CATEGORIES = [
    { id: "ENTITY", label: "Сущность", question: "Что существует?" },
    { id: "PROPERTY", label: "Свойство", question: "Чем сущность характеризуется?" },
    { id: "STATE", label: "Состояние", question: "Как система существует сейчас?" },
    { id: "PROCESS", label: "Процесс", question: "Как происходит изменение?" },
    { id: "EVENT", label: "Событие", question: "Что изменило состояние?" },
    { id: "RELATION", label: "Отношение", question: "Как связаны элементы?" },
    { id: "STRUCTURE", label: "Структура", question: "Как организовано целое?" },
    { id: "MECHANISM", label: "Механизм", question: "Почему возникает поведение?" },
    { id: "CONDITION", label: "Условие", question: "При каких обстоятельствах это возможно?" },
    { id: "CONSTRAINT", label: "Ограничение", question: "Что сужает допустимое?" },
    { id: "FUNCTION", label: "Функция", question: "Что система должна выполнять?" },
    { id: "GOAL", label: "Цель", question: "Какое состояние требуется?" },
    { id: "NORM", label: "Норма", question: "Что предписано или допустимо?" },
    { id: "RESOURCE", label: "Ресурс", question: "Что доступно и преобразуется?" },
    { id: "POTENTIAL", label: "Потенциал", question: "Что принципиально возможно?" },
    { id: "BOUNDARY", label: "Граница", question: "Что входит в систему, а что вне?" }
  ];

  var DDD = [
    { id: "TENSION", label: "Напряжение", question: "Какие тенденции тянут в разные стороны?" },
    { id: "CONTRADICTION", label: "Противоречие", question: "Какие требования несовместимы?" },
    { id: "TRADE_OFF", label: "Компромисс", question: "Чем приходится платить?" },
    { id: "TRANSITION", label: "Переход", question: "Из какого режима в какой?" },
    { id: "THRESHOLD", label: "Порог", question: "Где меняется режим поведения?" },
    { id: "EMERGENCE", label: "Эмерджентность", question: "Какое свойство возникает только у целого?" },
    { id: "DEGRADATION", label: "Деградация", question: "Что утрачивается со временем?" },
    { id: "ADAPTATION", label: "Адаптация", question: "Как система меняет поведение?" },
    { id: "TRANSFORMATION", label: "Преобразование", question: "Что нужно перестроить?" },
    { id: "DEVELOPMENT", label: "Развитие", question: "Какое новое качество возникает?" }
  ];

  var DISTINCTIONS = [
    { id: "OBJECT_PROBLEM", left: "объект", right: "проблема", rule: "Объект — не проблема. Проблема — отношение фактического и должного." },
    { id: "STATE_PROCESS", left: "состояние", right: "процесс", rule: "Состояние — срез; процесс — изменение во времени." },
    { id: "SYMPTOM_CAUSE", left: "симптом", right: "причина", rule: "Симптом не доказывает причину." },
    { id: "CAUSE_CONDITION", left: "причина", right: "условие", rule: "Условие может быть необходимым, но не производить эффект." },
    { id: "CORRELATION_CAUSATION", left: "корреляция", right: "причинность", rule: "Совместное изменение не доказывает воздействие." },
    { id: "GOAL_NORM", left: "цель", right: "норма", rule: "Желаемое не всегда нормативно предписано." },
    { id: "CONSTRAINT_DEFICIT", left: "ограничение", right: "дефицит", rule: "Ограничение — граница допустимого; дефицит — количество." },
    { id: "OBSERVATION_INTERPRETATION", left: "наблюдение", right: "интерпретация", rule: "Измерение и объяснение измерения — разные утверждения." },
    { id: "POSSIBILITY_REALIZATION", left: "возможность", right: "реализация", rule: "Потенциал не означает фактическое использование." },
    { id: "MODEL_REALITY", left: "модель", right: "реальность", rule: "Модель представляет аспекты реальности, но не тождественна ей." }
  ];

  var COMPONENTS = [
    { key: "actualState", symbol: "Sa", label: "Фактическое состояние", category: "STATE", question: "Что наблюдается фактически?" },
    { key: "desiredState", symbol: "Sd", label: "Желаемое состояние", category: "GOAL", question: "Что должно быть вместо этого?" },
    { key: "deviation", symbol: "Δ", label: "Отклонение / различие", category: "STATE", question: "В чём именно различие?" },
    { key: "function", symbol: "G", label: "Затронутая функция / цель", category: "FUNCTION", question: "Какая функция нарушена?" },
    { key: "norm", symbol: "N", label: "Норма / допустимое состояние", category: "NORM", question: "Кто и чем задаёт допустимость?" },
    { key: "causal", symbol: "C", label: "Причины и условия", category: "MECHANISM", question: "Что порождает и удерживает отклонение?" },
    { key: "boundary", symbol: "B", label: "Границы системы", category: "BOUNDARY", question: "Что входит в систему?" },
    { key: "temporal", symbol: "T", label: "Временная структура", category: "PROCESS", question: "Когда и на каком горизонте?" },
    { key: "evidence", symbol: "E", label: "Свидетельства и основания", category: "RELATION", question: "Чем это подтверждено?" }
  ];

  var RELATIONS = ["HAS_PROPERTY", "HAS_STATE", "UNDERGOES", "CAUSES", "ENABLES", "CONSTRAINS",
    "REALIZES", "VIOLATES", "EVIDENCES", "PART_OF", "CONTAINS", "CROSSES_BOUNDARY",
    "EMERGES_AT_LEVEL", "SCALES_WITH", "DEPENDS_ON_CONTEXT", "CONFLICTS_WITH"];

  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function low(v) { return str(v).toLowerCase(); }
  function uniq(a) { var seen = Object.create(null), out = []; arr(a).forEach(function (x) { var k = str(x); if (k && !seen[k]) { seen[k] = 1; out.push(k); } }); return out; }
  function has(text, words) { return words.some(function (w) { return text.indexOf(w) >= 0; }); }
  function first(text, re) { var m = text.match(re); return m ? m[0] : ""; }
  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function textOf(instance, node) {
    instance = instance || {}; node = node || {};
    return low([instance.title, instance.statement, instance.deviation, instance.scope,
      instance.profile && instance.profile.note, node.title, node.problem, node.layer,
      arr(node.tags).join(" "), arr(node.inputs).join(" "), arr(node.outputs).join(" "),
      arr(node.constraints).join(" "), arr(node.failureModes).join(" "), arr(node.metrics).join(" "),
      arr(node.evidence).map(function (e) { return e && (e.title || e.note); }).join(" "),
      node.math && node.math.summary].join(" "));
  }

  function makeComponent(key, value, status, source, confidence, evidence) {
    return { key: key, value: str(value), status: status || (str(value) ? "REPORTED" : "UNKNOWN"),
      source: source || "inferred", confidence: Math.max(0, Math.min(1, num(confidence, 0.5))),
      evidence: arr(evidence).slice() };
  }

  function inferCategories(text, node, instance) {
    var found = Object.create(null);
    function add(id) { if (id) found[id] = 1; }
    if (text.trim()) add("ENTITY");
    if (has(text, ["свойств", "надежн", "гибкост", "мощност", "качество", "производительн", "температур"])) add("PROPERTY");
    if (has(text, ["состояни", "сейчас", "фактическ", "наблюда", "отклонен", "перегруз", "пропуск"])) add("STATE");
    if (has(text, ["процесс", "прогноз", "управлен", "активац", "обслуживан", "цикл", "поток"])) add("PROCESS");
    if (has(text, ["событи", "авари", "отказ", "запрос", "переключен", "возникл"])) add("EVENT");
    if (has(text, ["связ", "зависит", "координац", "обмен", "отношен", "влияет"])) add("RELATION");
    if (has(text, ["структур", "тополог", "иерарх", "архитектур", "сетев"])) add("STRUCTURE");
    if (has(text, ["механизм", "причин", "приводит", "обуслов", "порожда", "из-за"])) add("MECHANISM");
    if (has(text, ["услови", "при ", "режим", "сценари", "если "])) add("CONDITION");
    if (arr(node.constraints).length || has(text, ["ограничен", "пропускн", "бюджет", "не более", "не менее", "лимит"])) add("CONSTRAINT");
    if (has(text, ["функци", "балансир", "прогнозир", "управлен", "защит", "измерен", "распределен"])) add("FUNCTION");
    if (has(text, ["цель", "требует", "ожидает", "максимиз", "минимиз", "должн"])) add("GOAL");
    if (has(text, ["норм", "стандарт", "регламент", "допустим", "закон", "требован"])) add("NORM");
    if (has(text, ["ресурс", "мощност", "батаре", "гибкост", "бюджет", "топлив", "мощн"])) add("RESOURCE");
    if (has(text, ["возможн", "потенциал", "может ", "способн", "доступн"])) add("POTENTIAL");
    if (instance && instance.scope || node && arr(node.path).length > 2) add("BOUNDARY");
    return Object.keys(found).sort();
  }

  function componentValue(instance, node, pocs, key) {
    var text = textOf(instance, node);
    if (key === "actualState") return instance.deviation || first(text, /(?:наблюдается|фактически|сейчас|есть)\s+[^.;]{3,120}/) || instance.statement || node.problem || "";
    if (key === "desiredState") return first(text, /(?:требуется|должно|цель|ожидается|нужно)\s+[^.;]{3,120}/);
    if (key === "deviation") return instance.deviation || (has(text, ["отклонен", "проблем", "недостат", "перегруз", "пропуск", "очеред", "дефицит"]) ? instance.statement || node.problem : "");
    if (key === "function") {
      var fn = pocs && pocs.coordinates && pocs.coordinates.function;
      return fn && fn.values && fn.values.length ? fn.values.join(", ") : (arr(node.outputs).join(", ") || first(text, /(?:функци|назначен)\s+[^.;]{3,100}/));
    }
    if (key === "norm") return arr(node.constraints).join("; ") || first(text, /(?:норм|стандарт|регламент|допустим)\s+[^.;]{3,120}/);
    if (key === "causal") {
      var ca = pocs && pocs.coordinates && pocs.coordinates.causal;
      return (ca && ca.values && ca.values.join(", ")) || arr(node.failureModes).join("; ") || first(text, /(?:причин|из-за|вследствие|механизм)\s+[^.;]{3,120}/);
    }
    if (key === "boundary") return instance.scope || arr(node.path).join(" / ");
    if (key === "temporal") {
      var dy = pocs && pocs.coordinates && pocs.coordinates.dynamic;
      return dy && dy.values && dy.values.length ? dy.values.join(", ") : (has(text, ["динамик", "прогноз", "переход", "цикл", "сутк", "час"]) ? "временная структура не уточнена" : "");
    }
    if (key === "evidence") return arr(instance.evidence).map(function (e) { return e.title || e.note; }).filter(Boolean).join("; ");
    return "";
  }

  function statusFor(key, value, instance, node) {
    if (!str(value)) return "UNKNOWN";
    if (key === "evidence") return arr(instance.evidence).some(function (e) { return /измер|measure|pmu|scada|данн/i.test(str(e.kind) + " " + str(e.title)); }) ? "OBSERVED" : "REPORTED";
    if (key === "desiredState" || key === "norm") return has(low(value), ["требует", "должн", "норм", "стандарт"]) ? "REPORTED" : "HYPOTHESIS";
    if (key === "causal") return "HYPOTHESIS";
    return "REPORTED";
  }

  function detectDialectics(text, node, instance) {
    var out = [];
    function add(type, label, participants, evidence) {
      out.push({ id: "ddd:" + type.toLowerCase() + ":" + (out.length + 1), type: type, label: label,
        participants: arr(participants), status: "HYPOTHESIS", evidence: arr(evidence) });
    }
    if (arr(node.constraints).length >= 2 || has(text, ["конфликт", "противореч", "одновременно", "с одной стороны", "с другой стороны"])) {
      add("CONTRADICTION", "Требования к системе могут быть несовместимы", arr(node.constraints).slice(0, 4), node.constraints);
    }
    if (has(text, ["баланс", "напряжен", "trade-off", "компромисс", "цена"])) add("TENSION", "Напряжение между критериями", ["стоимость", "надёжность", "гибкость"], []);
    if (has(text, ["trade-off", "компромисс"])) add("TRADE_OFF", "Явный компромисс", ["критерий A", "критерий B"], []);
    if (has(text, ["переход", "переключен", "перевод", "трансформ"])) add("TRANSITION", "Изменение режима или представления", ["текущий режим", "целевой режим"], []);
    if (has(text, ["порог", "критическ", "предельн"])) add("THRESHOLD", "Порог изменения поведения", ["нагрузка", "порог"], []);
    if (has(text, ["эмерджент", "системн свойств", "целое"])) add("EMERGENCE", "Свойство целого не сводится к элементам", ["элементы", "целое"], []);
    if (has(text, ["деград", "износ", "старен", "ухудшен"])) add("DEGRADATION", "Утрата свойств или функций", ["ресурс", "время"], []);
    if (has(text, ["адапт", "гибк", "самонастрой", "приспособ"])) add("ADAPTATION", "Изменение поведения в ответ на условия", ["система", "среда"], []);
    if (has(text, ["преобразован", "реконфигур", "модернизац"])) add("TRANSFORMATION", "Существенная перестройка системы", ["структура", "функция"], []);
    if (has(text, ["развити", "эволюц", "рост"])) add("DEVELOPMENT", "Возникновение нового качества", ["система", "среда"], []);
    return out;
  }

  function detectDistinctions(text) {
    return DISTINCTIONS.map(function (d) {
      var both = text.indexOf(d.left) >= 0 && text.indexOf(d.right) >= 0;
      var explicit = has(text, ["не равно", "различать", "не является", "отличать", "не тождественно"]);
      return { id: d.id, left: d.left, right: d.right, rule: d.rule,
        status: both && !explicit ? "POSSIBLE_CONFUSION" : "CLEAR",
        question: both && !explicit ? "Разведите «" + d.left + "» и «" + d.right + "»: " + d.rule : d.rule };
    });
  }

  function position(instance, node, opts) {
    opts = opts || {};
    instance = instance || {}; node = node || {};
    var pocs = opts.pocs || (PS.POCS && PS.POCS.position ? PS.POCS.position(instance, node, opts) : null);
    var text = textOf(instance, node);
    var components = {};
    COMPONENTS.forEach(function (c) {
      var value = componentValue(instance, node, pocs, c.key);
      var status = statusFor(c.key, value, instance, node);
      if (c.key === "evidence" && !value && arr(instance.evidence).length) status = "REPORTED";
      components[c.key] = makeComponent(c.key, value, status, c.key === "boundary" ? "instance" : "inferred",
        status === "UNKNOWN" ? 0 : (instance.profile && num(instance.profile.confidence, 5) / 10 || 0.5), c.key === "evidence" ? instance.evidence : []);
    });
    var categories = inferCategories(text, node, instance);
    var graph = { nodes: [], edges: [] };
    COMPONENTS.forEach(function (c) {
      graph.nodes.push({ id: "prb:" + c.key, category: c.category, label: c.label,
        value: components[c.key].value, status: components[c.key].status });
    });
    categories.forEach(function (cat) {
      if (!COMPONENTS.some(function (c) { return c.category === cat; })) graph.nodes.push({ id: "prb:cat:" + cat, category: cat, label: cat, value: "", status: "CONTEXT" });
    });
    function edge(a, b, type) { graph.edges.push({ source: "prb:" + a, target: "prb:" + b, type: type }); }
    edge("actualState", "desiredState", "DIFFERS_FROM");
    edge("actualState", "deviation", "HAS_DEVIATION");
    edge("causal", "deviation", "EXPLAINS");
    edge("function", "desiredState", "REALIZES");
    edge("norm", "desiredState", "CONSTRAINS");
    edge("boundary", "actualState", "BOUNDS");
    edge("evidence", "deviation", "EVIDENCES");
    var dialectics = detectDialectics(text, node, instance);
    var distinctions = detectDistinctions(text);
    var diagnostics = [];
    if (!components.actualState.value && !components.deviation.value) diagnostics.push({ code: "PRB-G01", severity: "error", message: "Нет фактического состояния или отклонения: проблема не реконструирована." });
    if (!components.desiredState.value && !components.norm.value && !components.function.value) diagnostics.push({ code: "PRB-G02", severity: "warning", message: "Нет желаемого состояния, нормы или функции: неизвестно, относительно чего зафиксировано отклонение." });
    if (!components.evidence.value) diagnostics.push({ code: "PRB-G03", severity: "warning", message: "Нет свидетельств: утверждение остаётся гипотезой." });
    distinctions.filter(function (d) { return d.status === "POSSIBLE_CONFUSION"; }).forEach(function (d) {
      diagnostics.push({ code: "PRB-D-" + d.id, severity: "warning", message: d.question });
    });
    diagnostics.push({ code: "PRB-INFO", severity: "info", message: "PRB реконструирует реальность; она не выбирает математический аппарат." });
    return {
      schema: "u3ve.prb-problem/1.0", version: VERSION, id: str(instance.id || ""),
      title: str(instance.title || node.title || ""), text: text, components: components,
      representation: COMPONENTS.map(function (c) { return c.symbol + "=" + (components[c.key].value || "UNKNOWN"); }).join(", "),
      categories: categories, graph: graph, dialectics: dialectics, distinctions: distinctions,
      unknowns: Object.keys(components).filter(function (k) { return components[k].status === "UNKNOWN"; }),
      diagnostics: diagnostics, grammar: { ok: diagnostics.every(function (d) { return d.severity !== "error"; }), diagnostics: diagnostics },
      claim: "Реконструкция — гипотеза инженера, а не установленный факт."
    };
  }

  function validate(problem) {
    var errors = [], warnings = [];
    if (!problem || problem.schema !== "u3ve.prb-problem/1.0") errors.push("schema must be u3ve.prb-problem/1.0");
    var ids = CATEGORIES.map(function (c) { return c.id; });
    arr(problem && problem.categories).forEach(function (c) { if (ids.indexOf(c) < 0) errors.push("unknown category: " + c); });
    arr(problem && problem.graph && problem.graph.edges).forEach(function (e) {
      if (RELATIONS.indexOf(e.type) < 0) warnings.push("unknown PRB relation: " + e.type);
    });
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  PS.PRB = {
    VERSION: VERSION, CATEGORIES: CATEGORIES, DDD: DDD, DISTINCTIONS: DISTINCTIONS,
    COMPONENTS: COMPONENTS, RELATIONS: RELATIONS, position: position, validate: validate,
    textOf: textOf, inferCategories: inferCategories, detectDialectics: detectDialectics,
    detectDistinctions: detectDistinctions, clone: clone
  };
})(typeof window !== "undefined" ? window : globalThis);

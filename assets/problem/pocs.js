/* POCS — Problem Ontological Coordinate Space.
   A problem is a partial, typed assignment over twelve ontological axes, plus
   an observer frame, mathematical structures and an epistemic layer.
   Unknown is a value, not zero; category IDs are never ordinal numbers. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};
  var VERSION = "POCS-0.1";
  var SCHEMA = "u3ve.pocs-position/1.0";
  var SOURCES = { atlas: 1, inferred: 1, engineer: 1, ai: 1, import: 1, unknown: 1 };

  var FOUNDATIONS = [
    { id: "metaphysical", label: "Метафизический", question: "что существует и в каком роде?",
      sources: ["Аристотель: категории и четыре причины", "Кант: условия и границы познания", "Гегель: противоречие и развитие", "Уайтхед: процесс прежде субстанции"],
      rule: "Проблема — не вещь, а отношение состояния/процесса, нормы или цели и механизма." },
    { id: "systemic", label: "Системно-кибернетический", question: "где граница, контур и обратная связь?",
      sources: ["Берталанфи", "Эшби", "Медоуз", "Голдратт"],
      rule: "Положение задаётся уровнем и контуром; наблюдаемость и управляемость принадлежат контуру." },
    { id: "causal", label: "Причинно-механистический", question: "что порождает, усиливает и удерживает явление?",
      sources: ["Пёрл: DAG и интервенция", "Вудворд: механизм", "системная идентификация"],
      rule: "Корреляция, объяснение и причинность — разные отношения; центральность не есть причинность." },
    { id: "epistemic", label: "Эпистемический", question: "что известно и чем подтверждено?",
      sources: ["логика и теория доказательств", "статистика и байесовский вывод", "W3C PROV-O"],
      rule: "Наблюдение, интерпретация, гипотеза и решение не сливаются в одно поле." },
    { id: "mathematical", label: "Математический", question: "какая формальная структура стоит за проблемой?",
      sources: ["алгебра", "топология", "графы", "тензоры", "теория категорий", "динамические системы"],
      rule: "Вектор — проекция для задачи, не сама онтология; совместимость моделей проверяется отдельно." },
    { id: "engineering", label: "Инженерно-преобразовательный", question: "какое преобразование допустимо?",
      sources: ["системный анализ", "исследование операций", "TRIZ", "праксеология"],
      rule: "Потенциал преобразования не подменяет проблему заранее выбранным решением." }
  ];

  var CATEGORIES = [
    ["ENTITY", "Сущность", "то, что существует относительно системы"],
    ["STATE", "Состояние", "конфигурация сущности или системы"],
    ["PROCESS", "Процесс", "изменение состояний во времени"],
    ["EVENT", "Событие", "ограниченное во времени изменение или воздействие"],
    ["RELATION", "Отношение", "связь сущностей, состояний и процессов"],
    ["PROPERTY", "Свойство", "характеристика сущности или состояния"],
    ["CONSTRAINT", "Ограничение", "условие допустимости состояний или поведения"],
    ["GOAL", "Цель", "желаемое состояние или критерий функционирования"],
    ["NORM", "Норма", "нормативное, техническое или договорное требование"],
    ["OBSERVATION", "Наблюдение", "зарегистрированный факт и его происхождение"],
    ["MECHANISM", "Механизм", "способ, которым условия порождают изменение"],
    ["CAPABILITY", "Возможность", "то, что система способна делать при условиях"]
  ].map(function (x) { return { id: x[0], label: x[1], definition: x[2] }; });

  function vals(rows) {
    return rows.map(function (r) {
      if (typeof r === "string") return { id: r, label: r, group: "" };
      return { id: r[0], label: r[1], group: r[2] || "" };
    });
  }

  var AXES = [
    { key: "ontic", label: "Онтологическая природа", question: "что именно является проблемой?", values: vals([
      ["STATE_DEVIATION", "отклонение состояния", "форма"], ["PROCESS_DEGRADATION", "деградация процесса", "форма"],
      ["EVENT_DISRUPTION", "нарушение/событие", "форма"], ["RELATION_MISMATCH", "несогласованность отношения", "форма"],
      ["CONSTRAINT_VIOLATION", "нарушение ограничения", "форма"], ["CAPABILITY_GAP", "дефицит возможности", "форма"],
      ["RESOURCE_DEFICIT", "дефицит ресурса", "статус"], ["NORM_VIOLATION", "нарушение нормы", "статус"],
      ["GOAL_CONFLICT", "конфликт целей", "статус"], ["PERFORMANCE_GAP", "разрыв производительности", "статус"],
      ["EMERGENT_PATHOLOGY", "эмерджентная патология", "сложность"], ["DEFINITIONAL_AMBIGUITY", "неопределённость понятия", "сложность"]
    ]) },
    { key: "system", label: "Системное положение", question: "на каком уровне и в каком контуре?", values: vals([
      ["GLOBAL", "глобальный", "уровень"], ["ENERGY_SYSTEM", "энергосистема", "уровень"], ["ORGANIZATION", "организация", "уровень"],
      ["BUSINESS_DOMAIN", "бизнес-домен", "уровень"], ["SUBSYSTEM", "подсистема", "уровень"], ["ASSET", "актив", "уровень"],
      ["COMPONENT", "компонент", "уровень"], ["PROCESS", "процесс", "уровень"], ["INFORMATION_SYSTEM", "информационная система", "уровень"],
      ["MARKET", "рынок", "уровень"], ["REGULATORY_REGIME", "регуляторный режим", "уровень"],
      ["PHYSICAL", "физический контур", "контур"], ["CONTROL", "контур управления", "контур"], ["INFORMATION", "информационный контур", "контур"],
      ["ORGANIZATIONAL", "организационный контур", "контур"], ["ECONOMIC", "экономический контур", "контур"], ["REGULATORY", "регуляторный контур", "контур"],
      ["SOCIAL", "социальный контур", "контур"], ["RISK", "риск/этика", "контур"], ["META", "метаонтология", "контур"]
    ]) },
    { key: "phenomenon", label: "Феноменология", question: "как это наблюдается?", values: vals([
      ["INCOMPLETE_INFORMATION", "неполнота информации"], ["OVERLOAD", "перегрузка"], ["LATENCY", "задержка"],
      ["DATA_QUALITY", "качество данных"], ["UNCERTAINTY", "неопределённость"], ["CONSTRAINT_BINDING", "связывающее ограничение"],
      ["COST_PRESSURE", "ценовое давление"], ["INSTABILITY", "нестабильность"], ["UNRELIABILITY", "ненадёжность"],
      ["INEFFICIENCY", "неэффективность"], ["INACCESSIBILITY", "недоступность"], ["INCONSISTENCY", "несогласованность"],
      ["NONCOMPLIANCE", "несоответствие"], ["LOSS", "потеря/ущерб"], ["DEVIATION", "отклонение"], ["CONFLICT_OF_GOALS", "конфликт целей"]
    ]) },
    { key: "causal", label: "Причинно-механистическая", question: "что порождает и удерживает явление?", values: vals([
      ["ROOT_CAUSE", "первопричина", "роль"], ["DIRECT_CAUSE", "непосредственная причина", "роль"],
      ["CONTRIBUTING_FACTOR", "способствующий фактор", "роль"], ["CONDITION", "условие", "роль"],
      ["TRIGGER", "пусковой фактор", "роль"], ["MECHANISM", "механизм", "роль"], ["FEEDBACK", "обратная связь", "роль"],
      ["COMPENSATION", "компенсация", "роль"], ["PROTECTIVE_FACTOR", "защитный фактор", "роль"], ["UNRESOLVED", "не установлена", "статус"],
      ["TELEMETRY", "телеметрия/измерения", "гипотеза"], ["FORECAST", "прогноз", "гипотеза"], ["BEHAVIOUR", "поведение", "гипотеза"],
      ["MARKET", "рынок", "гипотеза"], ["REGULATION", "регулирование", "гипотеза"], ["ASSET", "актив/оборудование", "гипотеза"],
      ["PROCESS", "процесс", "гипотеза"], ["DATA", "данные", "гипотеза"], ["CONTROL", "управление", "гипотеза"],
      ["DESIGN", "проектирование", "гипотеза"], ["EXTERNAL", "внешняя среда", "гипотеза"]
    ]) },
    { key: "dynamic", label: "Динамическая", question: "как проблема развивается во времени?", values: vals([
      ["STATIC", "статическая", "профиль"], ["TRANSIENT", "переходная", "профиль"], ["CYCLIC", "циклическая", "профиль"],
      ["SEASONAL", "сезонная", "профиль"], ["ACCUMULATING", "накапливающаяся", "профиль"], ["DEGRADING", "деградирующая", "профиль"],
      ["CASCADING", "каскадная", "профиль"], ["REGIME_DEPENDENT", "зависит от режима", "профиль"], ["SELF_EXCITING", "самовозбуждающаяся", "профиль"],
      ["ADAPTIVE", "адаптивная", "профиль"], ["EVENT_DRIVEN", "событийная", "профиль"], ["PERSISTENT", "устойчиво присутствует", "профиль"],
      ["MS", "миллисекунды", "масштаб"], ["SECONDS", "секунды", "масштаб"], ["MINUTES", "минуты", "масштаб"], ["HOURS", "часы", "масштаб"],
      ["DAYS", "сутки", "масштаб"], ["WEEKS", "недели", "масштаб"], ["MONTHS", "месяцы", "масштаб"], ["YEARS", "годы", "масштаб"], ["UNKNOWN", "неизвестен", "масштаб"]
    ]) },
    { key: "context", label: "Контекстуальная", question: "при каких условиях это существует?", values: vals([
      ["GLOBAL", "глобальный", "охват"], ["COUNTRY", "страна", "охват"], ["REGION", "регион", "охват"],
      ["ORGANIZATION", "организация", "охват"], ["ASSET", "актив", "охват"], ["OPERATING_SCENARIO", "режим эксплуатации", "охват"],
      ["NL", "Нидерланды", "юрисдикция"], ["EU", "ЕС", "юрисдикция"], ["OTHER", "иная юрисдикция", "юрисдикция"],
      ["GRID_TOPOLOGY", "топология сети", "фактор"], ["GENERATION_MIX", "структура генерации", "фактор"], ["DEMAND_PROFILE", "профиль спроса", "фактор"],
      ["MARKET_DESIGN", "дизайн рынка", "фактор"], ["TARIFF_REGIME", "тарифный режим", "фактор"], ["TECH_STANDARD", "технический стандарт", "фактор"],
      ["DATA_ACCESS", "доступность данных", "фактор"], ["CLIMATE", "климат", "фактор"]
    ]) },
    { key: "function", label: "Функционально-целевая", question: "какая функция и цель нарушены?", values: vals([
      ["GENERATION", "генерация"], ["TRANSMISSION", "передача"], ["DISTRIBUTION", "распределение"], ["BALANCING", "балансирование"],
      ["FORECASTING", "прогнозирование"], ["CONTROL", "управление"], ["PROTECTION", "защита"], ["MEASUREMENT", "измерение"],
      ["STATE_ESTIMATION", "оценка состояния"], ["DISPATCH", "диспетчеризация"], ["RELIABILITY", "надёжность"], ["POWER_QUALITY", "качество электроэнергии"],
      ["FLEXIBILITY_COORDINATION", "координация гибкости"], ["MARKET_OPERATION", "работа рынка"], ["COMPLIANCE", "соответствие"],
      ["MAINTENANCE", "обслуживание"], ["PLANNING", "планирование"], ["GENERAL_OPERATION", "общая эксплуатация"]
    ]) },
    { key: "constraint", label: "Ограничительная", question: "что делает систему недостаточной?", values: vals([
      ["PHYSICAL", "физическое"], ["TECHNICAL", "техническое"], ["COMPUTATIONAL", "вычислительное"], ["INFORMATIONAL", "информационное"],
      ["TEMPORAL", "временное"], ["ECONOMIC", "экономическое"], ["REGULATORY", "регуляторное"], ["ORGANIZATIONAL", "организационное"],
      ["RESOURCE", "ресурсное"], ["ECOLOGICAL", "экологическое"], ["CONTRACTUAL", "договорное"], ["SAFETY", "безопасность"]
    ]) },
    { key: "epistemic", label: "Эпистемическая", question: "что мы действительно знаем?", values: vals([
      ["OBSERVED", "наблюдалось", "статус"], ["REPORTED", "сообщено инженером", "статус"], ["HYPOTHESIS", "гипотеза", "статус"],
      ["REQUIRES_VALIDATION", "требует проверки", "статус"], ["EVIDENCED", "есть доказательства", "статус"], ["VALIDATED", "валидировано", "статус"],
      ["CONTRADICTED", "опровергнуто", "статус"], ["UNKNOWN", "неизвестно", "статус"],
      ["MEASUREMENT", "измерение", "источник"], ["DOCUMENT", "документ", "источник"], ["EXPERT", "эксперт", "источник"], ["MODEL", "модель", "источник"],
      ["EXPERIMENT", "эксперимент", "источник"], ["ATLAS", "Atlas", "источник"], ["AI", "ИИ", "источник"],
      ["EVIDENCE_0", "E0 — нет основания", "уровень"], ["EVIDENCE_1", "E1 — сообщение", "уровень"], ["EVIDENCE_2", "E2 — наблюдение", "уровень"],
      ["EVIDENCE_3", "E3 — измерение", "уровень"], ["EVIDENCE_4", "E4 — модель/механизм", "уровень"], ["EVIDENCE_5", "E5 — эксперимент", "уровень"],
      ["EVIDENCE_6", "E6 — эксплуатационная валидация", "уровень"]
    ]) },
    { key: "mathematical", label: "Количественно-математическая", question: "как это можно формализовать?", values: vals([
      ["FORMALIZABILITY_NONE", "не формализуется", "готовность"], ["FORMALIZABILITY_PARTIAL", "частично формализуется", "готовность"],
      ["FORMALIZABILITY_FULL", "полностью формализуется", "готовность"], ["VARIABLES_MEASURABLE", "переменные измеримы", "компонент"],
      ["PARAMETERS_KNOWN", "параметры известны", "компонент"], ["CONSTRAINTS_KNOWN", "ограничения известны", "компонент"],
      ["DATA_AVAILABLE", "данные доступны", "компонент"], ["MODEL_EXISTS", "модель существует", "компонент"],
      ["MODEL_VALIDATED", "модель валидирована", "компонент"], ["MODEL_APPLICABLE", "модель применима к предприятию", "компонент"]
    ]) },
    { key: "value", label: "Критериально-ценностная", question: "почему это важно?", values: vals([
      ["IMPACT_LOW", "воздействие низкое"], ["IMPACT_MEDIUM", "воздействие среднее"], ["IMPACT_HIGH", "воздействие высокое"],
      ["RISK_LOW", "риск низкий"], ["RISK_MEDIUM", "риск средний"], ["RISK_HIGH", "риск высокий"],
      ["URGENCY_LOW", "срочность низкая"], ["URGENCY_MEDIUM", "срочность средняя"], ["URGENCY_HIGH", "срочность высокая"],
      ["COST_LOW", "стоимость низкая"], ["COST_MEDIUM", "стоимость средняя"], ["COST_HIGH", "стоимость высокая"],
      ["RESILIENCE_LOW", "устойчивость низкая"], ["RESILIENCE_MEDIUM", "устойчивость средняя"], ["RESILIENCE_HIGH", "устойчивость высокая"],
      ["STRATEGIC_LOW", "стратегическая значимость низкая"], ["STRATEGIC_MEDIUM", "стратегическая значимость средняя"], ["STRATEGIC_HIGH", "стратегическая значимость высокая"],
      ["FREQUENCY_LOW", "частота низкая"], ["FREQUENCY_MEDIUM", "частота средняя"], ["FREQUENCY_HIGH", "частота высокая"],
      ["REVERSIBILITY_LOW", "обратимость низкая"], ["REVERSIBILITY_HIGH", "обратимость высокая"]
    ]) },
    { key: "transform", label: "Инженерно-преобразовательная", question: "что можно сделать?", values: vals([
      ["OBSERVE", "наблюдать"], ["MEASURE", "измерять"], ["PREDICT", "прогнозировать"], ["DIAGNOSE", "диагностировать"],
      ["CONTROL", "управлять"], ["OPTIMIZE", "оптимизировать"], ["AUTOMATE", "автоматизировать"], ["COORDINATE", "координировать"],
      ["CONSTRAIN", "ограничивать"], ["COMPENSATE", "компенсировать"], ["RECONFIGURE", "реконфигурировать"], ["REDESIGN", "проектировать заново"],
      ["INVESTIGATE", "исследовать"], ["NONE", "преобразование не определено"]
    ]) }
  ];

  if (PS.MathStructures) {
    var mathAxis = AXES.filter(function (a) { return a.key === "mathematical"; })[0];
    PS.MathStructures.ids().forEach(function (id) {
      if (!mathAxis.values.some(function (v) { return v.id === id; })) mathAxis.values.push({ id: id, label: PS.MathStructures.labelOf(id), group: "структура" });
    });
  }

  var AXIS_KINDS = {
    ontic: "categorical", system: "hierarchical-set", phenomenon: "set", causal: "relational-set",
    dynamic: "ordinal-set", context: "hierarchical-set", function: "set", constraint: "set",
    epistemic: "ordinal-set", mathematical: "set-plus-structure", value: "ordinal-set", transform: "set"
  };
  var AXIS_BY_KEY = Object.create(null);
  AXES.forEach(function (a) {
    a.kind = AXIS_KINDS[a.key] || "set";
    a.valueMap = Object.create(null);
    a.values.forEach(function (v) { a.valueMap[v.id] = v; });
    AXIS_BY_KEY[a.key] = a;
  });


  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function low(v) { return str(v).toLowerCase(); }
  function unique(a) { var seen = Object.create(null); return arr(a).filter(function (x) { if (!x || seen[x]) return false; seen[x] = 1; return true; }); }
  function has(text, words) { return words.some(function (w) { return text.indexOf(w) >= 0; }); }
  function textOf(node, instance) {
    node = node || {}; instance = instance || {};
    return low([node.title, node.problem, instance.title, instance.statement, instance.deviation, instance.scope,
      arr(node.tags).join(" "), arr(node.inputs).join(" "), arr(node.outputs).join(" "), arr(node.constraints).join(" "),
      arr(node.failureModes).join(" "), arr(node.metrics).join(" "), node.math && node.math.summary,
      node.math && arr(node.math.titles).join(" "), arr(node.path).join(" "), arr(node.roles).join(" ")]
      .filter(Boolean).join(" ")).replace(/\s+/g, " ");
  }

  function coordinate(axisKey, values, facets, confidence, source) {
    var axis = AXIS_BY_KEY[axisKey];
    var clean = unique(values).filter(function (v) { return axis && axis.valueMap[v]; });
    return { axis: axisKey, values: clean, facets: facets || {},
      confidence: clamp(Number(confidence == null ? 0.5 : confidence), 0, 1),
      source: SOURCES[source] ? source : "inferred", unknown: clean.length === 0 };
  }

  function normalizeCoordinate(axisKey, raw) {
    var axis = AXIS_BY_KEY[axisKey];
    if (!axis) return null;
    if (raw == null) return coordinate(axisKey, [], {}, 0, "unknown");
    if (Array.isArray(raw)) return coordinate(axisKey, raw, {}, 0.5, "engineer");
    if (typeof raw === "string") return coordinate(axisKey, [raw], {}, 0.5, "engineer");
    var values = arr(raw.values || raw.value).map(function (v) { return axis.valueMap[v] ? v : (axis.valueMap[str(v).toUpperCase()] ? str(v).toUpperCase() : v); });
    return {
      axis: axisKey, values: unique(values).filter(function (v) { return axis.valueMap[v]; }),
      facets: raw.facets && typeof raw.facets === "object" ? JSON.parse(JSON.stringify(raw.facets)) : {},
      confidence: clamp(Number(raw.confidence == null ? 0.5 : raw.confidence), 0, 1),
      source: SOURCES[raw.source] ? raw.source : "engineer",
      unknown: raw.unknown === true || !values.length
    };
  }

  function emptyCoordinates() {
    var out = {};
    AXES.forEach(function (a) { out[a.key] = coordinate(a.key, [], {}, 0, "unknown"); });
    return out;
  }

  function normalizeCoordinates(raw) {
    var out = {}; raw = raw || {};
    AXES.forEach(function (a) { out[a.key] = normalizeCoordinate(a.key, raw[a.key]) || coordinate(a.key, [], {}, 0, "unknown"); });
    return out;
  }

  function validate(raw) {
    var errors = [], warnings = [];
    if (raw == null) return { ok: true, errors: errors, warnings: warnings };
    if (typeof raw !== "object" || Array.isArray(raw)) return { ok: false, errors: ["coordinates must be an object"], warnings: warnings };
    Object.keys(raw).forEach(function (key) { if (!AXIS_BY_KEY[key]) errors.push("unknown axis: " + key); });
    AXES.forEach(function (axis) {
      var c = raw[axis.key]; if (c == null) return;
      var values = Array.isArray(c) ? c : arr(c.values || c.value);
      values.forEach(function (v) { if (!axis.valueMap[v]) errors.push("unknown value " + v + " on axis " + axis.key); });
      if (c.confidence != null && (!isFinite(Number(c.confidence)) || Number(c.confidence) < 0 || Number(c.confidence) > 1)) errors.push("confidence out of [0,1] on " + axis.key);
      if (c.source != null && !SOURCES[c.source]) errors.push("unknown source on " + axis.key + ": " + c.source);
      if (!values.length && c.unknown !== true) warnings.push("axis " + axis.key + " has no value and is not marked unknown");
    });
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  function inferredCoordinates(instance, node, opts) {
    opts = opts || {};
    var t = " " + textOf(node, instance) + " ";
    var profile = instance.profile || {};
    var layers = [];
    if (node.layer) layers.push(String(node.layer).toUpperCase());
    if (has(t, ["информац", "телеметр", "данн", "прогноз", "наблюда"])) layers.push("INFORMATION");
    if (has(t, ["управлен", "режим", "диспетч", "контрол"])) layers.push("CONTROL");
    if (has(t, ["тариф", "рынок", "стоимост", "цен", "экономи"])) layers.push("ECONOMIC");
    if (has(t, ["регул", "норм", "стандарт", "закон"])) layers.push("REGULATORY");
    if (has(t, ["организац", "процесс", "договор", "координац"])) layers.push("ORGANIZATIONAL");
    var level = "SUBSYSTEM";
    if (node.kind === "asset") level = "ASSET";
    else if (node.kind === "component") level = "COMPONENT";
    else if (has(t, ["организац", "компан", "предприят"])) level = "ORGANIZATION";
    else if (has(t, ["рынок", "тариф", "бирж"])) level = "MARKET";
    else if (has(t, ["глобал", "страна", "европ"])) level = "GLOBAL";
    else if (has(t, ["систем", "сет"])) level = "ENERGY_SYSTEM";
    var ontic = ["STATE_DEVIATION"];
    if (has(t, ["деград", "износ", "старени", "ухудш"])) ontic = ["PROCESS_DEGRADATION"];
    else if (has(t, ["отказ", "авар", "событ", "инцидент"])) ontic = ["EVENT_DISRUPTION"];
    else if (has(t, ["конфликт", "противореч", "несогласов"])) ontic = ["GOAL_CONFLICT"];
    else if (has(t, ["норм", "тариф", "регул", "стандарт"])) ontic = ["NORM_VIOLATION"];
    else if (has(t, ["нет ", "отсутств", "недостат", "дефицит", "нехват"])) ontic = ["CAPABILITY_GAP"];
    else if (has(t, ["перегруз", "ограничен", "пропускн"])) ontic = ["CONSTRAINT_VIOLATION"];
    else if (has(t, ["неопределен", "неясн", "неполн"])) ontic = ["DEFINITIONAL_AMBIGUITY"];
    var phen = ["DEVIATION"];
    if (has(t, ["наблюда", "оценк состояния", "неполн", "телеметр"])) phen = ["INCOMPLETE_INFORMATION"];
    else if (has(t, ["перегруз", "пропускн", "ограничен"])) phen = ["OVERLOAD", "CONSTRAINT_BINDING"];
    else if (has(t, ["задерж", "латент", "врем"])) phen = ["LATENCY"];
    else if (has(t, ["пропуск", "ошибк", "качеств", "выброс"])) phen = ["DATA_QUALITY"];
    else if (has(t, ["неопределен", "вероятн", "риск"])) phen = ["UNCERTAINTY"];
    else if (has(t, ["стоимост", "цен", "тариф"])) phen = ["COST_PRESSURE"];
    else if (has(t, ["нестабил", "колебан", "устойчив"])) phen = ["INSTABILITY"];
    else if (has(t, ["очеред", "ожидан", "доступ"])) phen = ["INACCESSIBILITY"];
    var causal = ["UNRESOLVED"];
    if (has(t, ["телеметр", "датчик", "измерен", "scada", "pmu"])) causal = ["CONDITION", "TELEMETRY"];
    else if (has(t, ["прогноз", "предсказ"])) causal = ["MECHANISM", "FORECAST"];
    else if (has(t, ["поведен", "потреблен", "домохозяйств"])) causal = ["CONTRIBUTING_FACTOR", "BEHAVIOUR"];
    else if (has(t, ["рынок", "цен", "тариф"])) causal = ["CONDITION", "MARKET"];
    else if (has(t, ["регул", "норм", "стандарт"])) causal = ["CONDITION", "REGULATION"];
    else if (has(t, ["оборудован", "актив", "износ"])) causal = ["DIRECT_CAUSE", "ASSET"];
    else if (has(t, ["данн", "пропуск", "качеств"])) causal = ["CONTRIBUTING_FACTOR", "DATA"];
    var dyn = [];
    if (has(t, ["сезон"])) dyn.push("SEASONAL");
    if (has(t, ["цикл", "суточ", "период"])) dyn.push("CYCLIC");
    if (has(t, ["накоп", "рост", "ухудш"])) dyn.push("ACCUMULATING");
    if (has(t, ["каскад", "цепн"])) dyn.push("CASCADING");
    if (has(t, ["переход", "динамик", "инерц"])) dyn.push("TRANSIENT");
    if (has(t, ["режим"])) dyn.push("REGIME_DEPENDENT");
    if (!dyn.length) dyn.push("STATIC");
    var time = PS.Basis ? PS.Basis.normalizeTime(node.time != null ? node.time : node.ts) : { r: 0 };
    var timeScale = time.r >= 9 ? "YEARS" : time.r >= 7 ? "MONTHS" : time.r >= 5 ? "DAYS" : time.r >= 3 ? "HOURS" : time.r >= 2 ? "MINUTES" : "UNKNOWN";
    var ctx = ["ORGANIZATION"];
    if (instance.scope) ctx = [has(low(instance.scope), ["актив", "сет", "подстанц", "asset"]) ? "ASSET" : "ORGANIZATION"];
    var pf = opts.portfolio && opts.portfolio.profile || {};
    if (pf.jurisdiction) {
      var jur = String(pf.jurisdiction).toUpperCase();
      ctx.push(jur === "NL" || jur === "EU" ? jur : "OTHER");
    }
    if (pf.domain) ctx.push("GRID_TOPOLOGY");
    if (arr(pf.dataSources).length) ctx.push("DATA_ACCESS");
    if (has(t, ["рынок", "тариф"])) ctx.push("MARKET_DESIGN");
    if (has(t, ["регул", "норм", "стандарт"])) ctx.push("TECH_STANDARD");
    var funcs = [];
    if (has(t, ["прогноз"])) funcs.push("FORECASTING");
    if (has(t, ["наблюда", "оценк состояния", "измерен"])) funcs.push("STATE_ESTIMATION", "MEASUREMENT");
    if (has(t, ["управлен", "диспетч", "режим"])) funcs.push("CONTROL");
    if (has(t, ["баланс", "гибкост"])) funcs.push("BALANCING");
    if (has(t, ["тариф", "рынок", "цен"])) funcs.push("MARKET_OPERATION");
    if (has(t, ["надежн", "отказ"])) funcs.push("RELIABILITY");
    if (has(t, ["качеств", "напряжен"])) funcs.push("POWER_QUALITY");
    if (has(t, ["сет", "передач", "распредел"])) funcs.push("DISTRIBUTION");
    if (!funcs.length) funcs.push("GENERAL_OPERATION");
    var cons = [];
    if (has(t, ["ограничен", "пропускн", "мощност"])) cons.push("PHYSICAL", "TECHNICAL");
    if (has(t, ["данн", "телеметр", "измерен"])) cons.push("INFORMATIONAL");
    if (has(t, ["вычисл", "алгоритм"])) cons.push("COMPUTATIONAL");
    if (has(t, ["врем", "срок", "задерж"])) cons.push("TEMPORAL");
    if (has(t, ["тариф", "стоимост", "цен"])) cons.push("ECONOMIC");
    if (has(t, ["регул", "норм", "стандарт"])) cons.push("REGULATORY");
    if (has(t, ["организац", "договор"])) cons.push("ORGANIZATIONAL");
    if (!cons.length) cons.push(node.layer === "physical" ? "PHYSICAL" : "TECHNICAL");
    var ev = arr(instance.evidence);
    var evLevel = ev.length >= 3 ? "EVIDENCE_4" : ev.length === 2 ? "EVIDENCE_3" : ev.length === 1 ? "EVIDENCE_2" : "EVIDENCE_1";
    var epi = [ev.length ? "OBSERVED" : "HYPOTHESIS", evLevel];
    if (ev.length >= 2 && node.math && node.math.items) epi.push("EVIDENCED", "MODEL");
    if (node.state === "solved") epi.push("VALIDATED");
    var math = PS.MathStructures ? PS.MathStructures.detect(node, { mathematical: { values: [] }, mathReadiness: instance.mathReadiness }) : { candidates: [] };
    var mathValues = math.candidates.concat(["FORMALIZABILITY_" + (node.math && node.math.items ? "PARTIAL" : "NONE")]);
    if (node.math && node.math.items && arr(instance.mathNeeds && instance.mathNeeds.data).length) mathValues.push("DATA_AVAILABLE");
    if (node.math && node.math.items) mathValues.push("MODEL_EXISTS");
    if (instance.mathReadiness === "MR-3") mathValues.push("MODEL_VALIDATED", "MODEL_APPLICABLE");
    var value = [];
    [["impact", "IMPACT"], ["urgency", "URGENCY"], ["frequency", "FREQUENCY"], ["importance", "STRATEGIC"]].forEach(function (pair) {
      var n = Number(profile[pair[0]] || 0);
      if (n >= 7) value.push(pair[1] + "_HIGH"); else if (n >= 4) value.push(pair[1] + "_MEDIUM"); else if (n > 0) value.push(pair[1] + "_LOW");
    });
    if (node.criticality >= 4) value.push("RISK_HIGH");
    if (!value.length) value.push("IMPACT_MEDIUM");
    var trans = [];
    if (has(t, ["наблюда", "измерен", "телеметр"])) trans.push("OBSERVE", "MEASURE");
    if (has(t, ["прогноз"])) trans.push("PREDICT");
    if (has(t, ["управлен", "режим", "гибкост"])) trans.push("CONTROL", "OPTIMIZE");
    if (has(t, ["сет", "актив", "оборудован"])) trans.push("RECONFIGURE");
    if (has(t, ["организац", "договор", "рынок"])) trans.push("COORDINATE");
    if (has(t, ["риск", "авар", "отказ"])) trans.push("COMPENSATE");
    if (!trans.length) trans.push("INVESTIGATE");
    return {
      ontic: coordinate("ontic", ontic, { carrier: "SYSTEM" }, 0.55, "inferred"),
      system: coordinate("system", [level].concat(layers), { level: level, contours: unique(layers), boundary: instance.scope || "" }, 0.5, "inferred"),
      phenomenon: coordinate("phenomenon", phen, {}, 0.5, "inferred"),
      causal: coordinate("causal", causal, { established: causal.indexOf("UNRESOLVED") < 0 }, 0.35, "inferred"),
      dynamic: coordinate("dynamic", dyn.concat([timeScale]), { timescale: timeScale }, 0.4, "inferred"),
      context: coordinate("context", ctx, { scope: instance.scope || "", jurisdiction: pf.jurisdiction || "" }, 0.4, "inferred"),
      function: coordinate("function", funcs, {}, 0.45, "inferred"),
      constraint: coordinate("constraint", cons, { hard: arr(node.constraints).length > 0 }, 0.5, "inferred"),
      epistemic: coordinate("epistemic", epi, { evidenceCount: ev.length, level: evLevel }, 0.5, "inferred"),
      mathematical: coordinate("mathematical", mathValues, { candidates: math.candidates }, 0.5, "inferred"),
      value: coordinate("value", value, { criticality: node.criticality || null }, 0.4, "inferred"),
      transform: coordinate("transform", trans, {}, 0.4, "inferred")
    };
  }

  function observerFrame(instance, opts) {
    var o = instance && instance.pocs && instance.pocs.observer || opts && opts.observer || {};
    return { role: str(o.role || "engineer"), discipline: str(o.discipline || "systems engineering"),
      goal: str(o.goal || "problem basis"), method: str(o.method || "atlas + engineer correction"),
      dataAccess: str(o.dataAccess || ""), scale: str(o.scale || ""),
      assumptions: arr(o.assumptions).slice(), boundary: str(o.boundary || "") };
  }

  function position(instance, node, opts) {
    opts = opts || {};
    var inferred = inferredCoordinates(instance || {}, node || {}, opts);
    var explicit = instance && instance.pocs && instance.pocs.coordinates || {};
    var coords = {};
    AXES.forEach(function (a) {
      var raw = explicit[a.key];
      coords[a.key] = raw == null ? inferred[a.key] : normalizeCoordinate(a.key, raw) || inferred[a.key];
    });
    var mathStructures = instance && instance.pocs && arr(instance.pocs.mathStructures).length
      ? instance.pocs.mathStructures.slice()
      : (PS.MathStructures ? PS.MathStructures.detect(node || {}, { mathematical: coords.mathematical, mathReadiness: instance && instance.mathReadiness }).candidates : []);
    return { schema: SCHEMA, version: VERSION, instanceId: instance && instance.id || "",
      title: instance && instance.title || node && node.title || "", coordinates: coords,
      observer: observerFrame(instance, opts), mathStructures: unique(mathStructures),
      unknowns: AXES.filter(function (a) { return !coords[a.key].values.length; }).map(function (a) { return a.key; }),
      at: opts.at || "" };
  }

  function tokenSet(position, axisKey) {
    var c = position && position.coordinates && position.coordinates[axisKey];
    return c ? c.values : [];
  }
  function jaccard(a, b) {
    var A = unique(a), B = unique(b), inter = 0;
    A.forEach(function (x) { if (B.indexOf(x) >= 0) inter++; });
    var uni = unique(A.concat(B)).length;
    return uni ? inter / uni : 0;
  }
  function axisDistance(axisKey, a, b) {
    var A = tokenSet(a, axisKey), B = tokenSet(b, axisKey);
    if (!A.length || !B.length) return { d: null, unknown: true, a: A, b: B };
    if (axisKey === "mathematical") {
      var sa = A.filter(function (x) { return !/^FORMALIZABILITY_|^VARIABLES_|^PARAMETERS_|^CONSTRAINTS_|^DATA_|^MODEL_/.test(x); });
      var sb = B.filter(function (x) { return !/^FORMALIZABILITY_|^VARIABLES_|^PARAMETERS_|^CONSTRAINTS_|^DATA_|^MODEL_/.test(x); });
      if (sa.length && sb.length) return { d: 1 - jaccard(sa, sb), unknown: false, a: A, b: B };
    }
    return { d: 1 - jaccard(A, B), unknown: false, a: A, b: B };
  }

  var PROFILES = {
    semantic: { ontic: 0.18, phenomenon: 0.22, function: 0.12, system: 0.1, context: 0.1, constraint: 0.08, causal: 0.1, dynamic: 0.1 },
    phenomenological: { phenomenon: 0.35, ontic: 0.2, dynamic: 0.15, system: 0.1, function: 0.1, constraint: 0.1 },
    mechanistic: { causal: 0.38, constraint: 0.16, system: 0.14, dynamic: 0.12, ontic: 0.1, phenomenon: 0.1 },
    structural: { system: 0.3, function: 0.2, constraint: 0.16, ontic: 0.14, phenomenon: 0.1, causal: 0.1 },
    contextual: { context: 0.42, constraint: 0.2, value: 0.12, system: 0.1, function: 0.08, epistemic: 0.08 },
    mathematical: { mathematical: 0.5, dynamic: 0.15, constraint: 0.15, ontic: 0.1, system: 0.1 },
    engineering: { transform: 0.32, function: 0.22, constraint: 0.16, value: 0.14, system: 0.08, epistemic: 0.08 },
    causality: { causal: 0.58, dynamic: 0.18, context: 0.12, epistemic: 0.12 }
  };
  var PROFILE_LABELS = { semantic: "смысловое сходство", phenomenological: "сходство проявлений", mechanistic: "сходство механизмов",
    structural: "структурное сходство", contextual: "контекстная применимость", mathematical: "математическая совместимость",
    engineering: "переносимость решения", causality: "причинная гипотеза" };

  function similarity(a, b, opts) {
    opts = opts || {};
    var key = opts.profile || "semantic";
    var weights = opts.weights || PROFILES[key] || PROFILES.semantic;
    var keys = Object.keys(weights), total = 0, sum = 0, details = {}, unknown = [];
    var penalty = opts.unknownPenalty == null ? 0.75 : opts.unknownPenalty;
    keys.forEach(function (k) {
      var d = axisDistance(k, a, b);
      details[k] = d; total += weights[k];
      if (d.d == null) { sum += weights[k] * penalty; unknown.push(k); } else sum += weights[k] * d.d;
    });
    var score = total ? 1 - sum / total : 0;
    return { schema: "u3ve.pocs-similarity/1.0", profile: key, label: PROFILE_LABELS[key] || key,
      score: Math.max(0, Math.min(1, score)), axes: details, unknownAxes: unknown,
      note: "Сходство не является вероятностью истинности и не доказывает причинность." };
  }

  function compatibility(a, b, opts) {
    opts = opts || {};
    var blockers = [], warnings = [], shared = [];
    var sa = a.mathStructures || [], sb = b.mathStructures || [], best = { score: 0, shared: [] };
    sa.forEach(function (x) { sb.forEach(function (y) {
      var c = PS.MathStructures ? PS.MathStructures.compare(x, y) : { score: x === y ? 1 : 0, shared: [] };
      if (c.score > best.score) best = { score: c.score, a: x, b: y, shared: c.shared, blockers: c.blockers, warnings: c.warnings };
    }); });
    var mathScore = best.score;
    if (!sa.length || !sb.length) { mathScore = 0; warnings.push("математическая структура не определена у одной из проблем"); }
    if (best.blockers && best.blockers.length) blockers = blockers.concat(best.blockers);
    if (best.warnings && best.warnings.length) warnings = warnings.concat(best.warnings);
    if (best.shared) shared = best.shared;
    var ctx = axisDistance("context", a, b), dyn = axisDistance("dynamic", a, b), cons = axisDistance("constraint", a, b);
    var contextScore = ctx.d == null ? 0.5 : 1 - ctx.d;
    var dynamicScore = dyn.d == null ? 0.5 : 1 - dyn.d;
    var constraintScore = cons.d == null ? 0.5 : 1 - cons.d;
    var score = 0.5 * mathScore + 0.2 * contextScore + 0.15 * dynamicScore + 0.15 * constraintScore;
    if (blockers.length) score = Math.min(score, 0.45);
    return { schema: "u3ve.pocs-compatibility/1.0", score: Math.round(score * 1000) / 1000,
      compatible: blockers.length === 0 && score >= (opts.threshold == null ? 0.55 : opts.threshold),
      mathScore: mathScore, contextScore: contextScore, dynamicScore: dynamicScore, constraintScore: constraintScore,
      shared: shared, blockers: blockers, warnings: warnings,
      note: "Совместимость не равна сходству и не доказывает причинность." };
  }

  function active(pf) { return (pf.instances || []).filter(function (x) { return x.status !== "rejected"; }); }
  function nodeOf(index, x) { return (x.canonicalNodeIds || []).map(function (id) { return index && index.byId && index.byId[id]; }).filter(Boolean)[0] || {}; }

  function matrix(pf, index, opts) {
    var rows = active(pf).map(function (x) {
      var pos = position(x, nodeOf(index, x), { index: index, portfolio: pf, at: opts && opts.at });
      return { instanceId: x.id, title: x.title, status: x.status, coordinates: pos.coordinates,
        observer: pos.observer, mathStructures: pos.mathStructures,
        values: AXES.map(function (a) { return pos.coordinates[a.key].values; }),
        unknowns: pos.unknowns,
        coverage: AXES.filter(function (a) { return pos.coordinates[a.key].values.length; }).length / AXES.length };
    });
    return { schema: "u3ve.pocs-matrix/1.0", version: VERSION, axes: AXES.map(function (a) { return a.key; }), shape: [rows.length, AXES.length], rows: rows };
  }

  function gaps(pf, index, opts) {
    var m = matrix(pf, index, opts);
    var axes = AXES.map(function (a) {
      var filled = m.rows.filter(function (r) { return r.coordinates[a.key].values.length; }).length;
      return { key: a.key, label: a.label, filled: filled, missing: m.rows.length - filled };
    });
    return { schema: "u3ve.pocs-gaps/1.0", axes: axes, emptyAxes: axes.filter(function (a) { return a.filled === 0; }).map(function (a) { return a.key; }), instances: m.rows.length };
  }

  function analogies(pf, index, opts) {
    opts = opts || {};
    var m = matrix(pf, index, opts), out = [];
    for (var i = 0; i < m.rows.length; i++) for (var j = i + 1; j < m.rows.length; j++) {
      var a = m.rows[i], b = m.rows[j];
      var ca = { coordinates: a.coordinates, mathStructures: a.mathStructures };
      var cb = { coordinates: b.coordinates, mathStructures: b.mathStructures };
      var mech = similarity(ca, cb, { profile: "mechanistic" });
      var math = similarity(ca, cb, { profile: "mathematical" });
      var comp = compatibility(ca, cb);
      if (comp.compatible || (mech.score >= (opts.threshold == null ? 0.55 : opts.threshold) && comp.score >= 0.4)) {
        out.push({ source: a.instanceId, target: b.instanceId, sourceTitle: a.title, targetTitle: b.title,
          mechanistic: mech.score, mathematical: math.score, compatibility: comp.score, sharedStructures: comp.shared,
          blockers: comp.blockers, why: "механизм " + mech.score.toFixed(2) + " · математика " + comp.mathScore.toFixed(2) + " · контекст " + comp.contextScore.toFixed(2),
          notCausality: true });
      }
    }
    out.sort(function (a, b) { return (b.compatibility + b.mechanistic) - (a.compatibility + a.mechanistic); });
    return { schema: "u3ve.pocs-analogies/1.0", rows: out.slice(0, opts.top || 12), note: "Структурный аналог — кандидат на перенос метода, не причинная связь." };
  }

  function quality(pf, index, opts) {
    var m = matrix(pf, index, opts), n = m.rows.length;
    function fraction(fn) { return n ? m.rows.filter(fn).length / n : 0; }
    function distinct(axisKey) { var s = Object.create(null); m.rows.forEach(function (r) { tokenSet(r, axisKey).forEach(function (x) { s[x] = 1; }); }); return Object.keys(s).length; }
    var relations = (pf.relations || []).filter(function (r) { return r.status !== "rejected"; });
    var linked = Object.create(null); relations.forEach(function (r) { linked[r.source] = 1; linked[r.target] = 1; });
    var signatures = Object.create(null), dup = 0;
    m.rows.forEach(function (r) { var k = JSON.stringify(r.values); if (signatures[k]) dup++; signatures[k] = 1; });
    var checks = [
      { id: "ontological", label: "Онтологическое покрытие", score: fraction(function (r) { return tokenSet(r, "ontic").length > 0; }), detail: "род проблемы определён" },
      { id: "system", label: "Системное покрытие", score: Math.min(1, distinct("system") / 8), detail: "уровни и контуры" },
      { id: "functional", label: "Функциональное покрытие", score: Math.min(1, distinct("function") / 6), detail: "разные функции предприятия" },
      { id: "causal", label: "Причинное покрытие", score: fraction(function (r) { return tokenSet(r, "causal").some(function (x) { return x !== "UNRESOLVED"; }); }), detail: "есть причинные роли/гипотезы" },
      { id: "dynamic", label: "Динамическое покрытие", score: fraction(function (r) { return tokenSet(r, "dynamic").some(function (x) { return /^(STATIC|TRANSIENT|CYCLIC|SEASONAL|ACCUMULATING|DEGRADING|CASCADING|REGIME_DEPENDENT|PERSISTENT)$/.test(x); }); }), detail: "профиль развития" },
      { id: "contextual", label: "Контекстное покрытие", score: fraction(function (r) { return tokenSet(r, "context").length > 0; }), detail: "условия применимости" },
      { id: "evidence", label: "Доказательное покрытие", score: fraction(function (r) { return tokenSet(r, "epistemic").some(function (x) { return /^EVIDENCE_[3-6]$/.test(x); }); }), detail: "измерение или выше" },
      { id: "constraint", label: "Покрытие ограничений", score: fraction(function (r) { return tokenSet(r, "constraint").length > 0; }), detail: "границы допустимого" },
      { id: "mathematical", label: "Математическое покрытие", score: fraction(function (r) { return r.mathStructures.some(function (x) { return x !== "GENERAL_MATH"; }); }), detail: "не только «общая математика»" },
      { id: "relational", label: "Реляционная полнота", score: n ? Math.min(1, Object.keys(linked).length / n) : 0, detail: "проблемы включены в типизированные связи" },
      { id: "uncertainty", label: "Контроль неопределённости", score: n ? 1 - m.rows.reduce(function (a, r) { return a + r.unknowns.length / AXES.length; }, 0) / n : 0, detail: "доля пустых координат, явно помеченных" },
      { id: "redundancy", label: "Контроль избыточности", score: n ? 1 - dup / n : 0, detail: "координатные подписи не дублируются" }
    ];
    checks.forEach(function (c) { c.score = Math.max(0, Math.min(1, c.score)); c.status = c.score >= 0.75 ? "pass" : c.score >= 0.4 ? "partial" : "gap"; });
    var weak = checks.filter(function (c) { return c.status !== "pass"; });
    var actions = { ontological: "Уточнить род проблемы и её носитель.", system: "Добавить проблемы с других уровней и контуров.",
      functional: "Проверить, какие функции предприятия не представлены.", causal: "Сформулировать конкурирующие причинные гипотезы.",
      dynamic: "Указать временной профиль и режимную зависимость.", contextual: "Задать юрисдикцию, актив и режим эксплуатации.",
      evidence: "Добавить измерение, документ или модель с источником.", constraint: "Выписать физические, информационные и регуляторные границы.",
      mathematical: "Определить математическую структуру или причину её отсутствия.", relational: "Связать проблему с причиной, следствием или ограничением.",
      uncertainty: "Явно отметить неизвестные координаты; не заполнять их догадками.", redundancy: "Различить дублирующие проблемы по механизму или границам." };
    var rec = weak.map(function (c) { return { criterion: c.id, action: actions[c.id] || "Уточнить координату." }; });
    return { schema: "u3ve.problem-basis-quality/1.0", version: VERSION, instances: n, profile: checks, weak: weak,
      recommendations: rec, coverage: checks.reduce(function (a, c) { return a + c.score; }, 0) / checks.length,
      note: "Профиль готовности, не одна истина. Полнота не измеряется числом узлов." };
  }

  function suggestions(pf, index, opts) {
    var q = quality(pf, index, opts), out = [];
    q.weak.forEach(function (c) {
      var rec = q.recommendations.filter(function (r) { return r.criterion === c.id; })[0];
      out.push({ criterion: c.id, label: c.label, action: rec ? rec.action : "Уточнить координату." });
    });
    return { schema: "u3ve.pocs-suggestions/1.0", rows: out };
  }

  PS.POCS = {
    VERSION: VERSION, SCHEMA: SCHEMA, SOURCES: SOURCES, FOUNDATIONS: FOUNDATIONS, CATEGORIES: CATEGORIES,
    AXES: AXES, AXIS_BY_KEY: AXIS_BY_KEY, PROFILES: PROFILES, PROFILE_LABELS: PROFILE_LABELS,
    emptyCoordinates: emptyCoordinates, normalizeCoordinate: normalizeCoordinate, normalizeCoordinates: normalizeCoordinates,
    validate: validate, position: position, infer: inferredCoordinates, observerFrame: observerFrame,
    tokenSet: tokenSet, axisDistance: axisDistance, similarity: similarity, compatibility: compatibility,
    matrix: matrix, gaps: gaps, analogies: analogies, quality: quality, suggestions: suggestions,
    active: active, nodeOf: nodeOf
  };
})(typeof window !== "undefined" ? window : globalThis);

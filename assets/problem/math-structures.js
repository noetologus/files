/* Mathematical Structure Space for the Problem Basis Space.
   This is deliberately separate from the 12 POCS axes: two problems can be
   semantically different yet mathematically compatible.  A structure record
   describes the formal shape of a problem, not a particular model or solver. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  var DIMENSIONS = [
    { key: "stateSpace", label: "Пространство состояний" },
    { key: "variables", label: "Структура переменных" },
    { key: "parameters", label: "Параметры" },
    { key: "constraints", label: "Ограничения" },
    { key: "objective", label: "Целевая структура" },
    { key: "dynamics", label: "Динамика" },
    { key: "uncertainty", label: "Неопределённость" },
    { key: "boundary", label: "Граничные условия" },
    { key: "coupling", label: "Связи между моделями" },
    { key: "computationalClass", label: "Вычислительный класс" }
  ];

  /* Keywords are evidence for a candidate, never a proof.  The adapter keeps
     multiple candidates and exposes its reasons. */
  var DEFS = [
    { id: "LP", label: "Линейное программирование", family: "optimization",
      coords: { stateSpace: "CONTINUOUS_VECTOR", variables: "CONTINUOUS", parameters: "FIXED", constraints: "LINEAR", objective: "LINEAR", dynamics: "STATIC", uncertainty: "NONE", boundary: "FIXED", coupling: "NONE", computationalClass: "POLYNOMIAL" },
      keywords: ["линейн", "linear programming", " lp ", "симплекс", "simplex", "распределен ресурс"] },
    { id: "MILP", label: "Смешанно-целочисленное LP", family: "optimization",
      coords: { stateSpace: "MIXED_VECTOR", variables: "MIXED", parameters: "FIXED", constraints: "LINEAR", objective: "LINEAR", dynamics: "STATIC", uncertainty: "NONE", boundary: "FIXED", coupling: "NONE", computationalClass: "NP_HARD" },
      keywords: ["целочислен", "integer", "milp", "mip", "дискретн", "бинарн", "включ/выключ"] },
    { id: "QP", label: "Квадратичное программирование", family: "optimization",
      coords: { stateSpace: "CONTINUOUS_VECTOR", variables: "CONTINUOUS", parameters: "FIXED", constraints: "LINEAR_OR_QUADRATIC", objective: "QUADRATIC", dynamics: "STATIC", uncertainty: "NONE", boundary: "FIXED", coupling: "NONE", computationalClass: "POLYNOMIAL_CONVEX" },
      keywords: ["квадратич", "quadratic", "qp", "квадрат отклонен"] },
    { id: "NLP", label: "Нелинейное программирование", family: "optimization",
      coords: { stateSpace: "CONTINUOUS_VECTOR", variables: "CONTINUOUS", parameters: "FIXED", constraints: "NONLINEAR", objective: "NONLINEAR", dynamics: "STATIC", uncertainty: "NONE", boundary: "FIXED", coupling: "NONE", computationalClass: "NP_HARD_NONCONVEX" },
      keywords: ["нелинейн", "nonlinear", "nlp", "оптимальный поток", "optimal power flow", "opf"] },
    { id: "NETWORK_FLOW", label: "Потоки в сети", family: "graph",
      coords: { stateSpace: "GRAPH", variables: "EDGE_FLOWS", parameters: "CAPACITIES", constraints: "CONSERVATION_CAPACITY", objective: "COST_OR_LOSS", dynamics: "STATIC", uncertainty: "NONE", boundary: "GRAPH_BOUNDARY", coupling: "NODAL", computationalClass: "POLYNOMIAL" },
      keywords: ["поток", "flow", "сетев", "network", "пропускн", "перегруз", "congestion", "баланс мощност"] },
    { id: "STATE_ESTIMATION", label: "Оценка состояния", family: "estimation",
      coords: { stateSpace: "HIDDEN_STATE_VECTOR", variables: "STATE_AND_MEASUREMENT", parameters: "NOISE_COVARIANCE", constraints: "MEASUREMENT_MODEL", objective: "RESIDUAL_MINIMIZATION", dynamics: "STATIC_OR_DYNAMIC", uncertainty: "MEASUREMENT_NOISE", boundary: "OBSERVABILITY", coupling: "SENSOR_GRAPH", computationalClass: "LEAST_SQUARES_OR_KALMAN" },
      keywords: ["оценк состояния", "state estimation", "наблюдаем", "observability", "телеметр", "scada", "pmu", "калман", "kalman"] },
    { id: "OBSERVABILITY", label: "Анализ наблюдаемости", family: "estimation",
      coords: { stateSpace: "MEASUREMENT_MAP", variables: "STATE_AND_SENSOR", parameters: "NETWORK_TOPOLOGY", constraints: "RANK_CONDITION", objective: "COVERAGE", dynamics: "STATIC", uncertainty: "NONE", boundary: "SENSOR_SET", coupling: "GRAPH", computationalClass: "RANK_ANALYSIS" },
      keywords: ["наблюдаем", "observab", "полнота измерен", "sensor placement", "размещен датчик"] },
    { id: "ODE", label: "Обыкновенные дифференциальные уравнения", family: "dynamics",
      coords: { stateSpace: "CONTINUOUS_TRAJECTORY", variables: "CONTINUOUS_STATE", parameters: "RATES", constraints: "INITIAL_CONDITIONS", objective: "NONE_OR_TRAJECTORY", dynamics: "CONTINUOUS_ODE", uncertainty: "NONE", boundary: "INITIAL_FINAL", coupling: "STATE_COUPLING", computationalClass: "TIME_STEPPING" },
      keywords: ["динамик", "differential", "ode", "переходн", "инерц", "частот", "устойчивост"] },
    { id: "DAE", label: "Дифференциально-алгебраические уравнения", family: "dynamics",
      coords: { stateSpace: "CONTINUOUS_ALGEBRAIC", variables: "DIFFERENTIAL_AND_ALGEBRAIC", parameters: "RATES_AND_LOADS", constraints: "ALGEBRAIC", objective: "NONE", dynamics: "CONTINUOUS_DAE", uncertainty: "NONE", boundary: "INITIAL", coupling: "GRID_COUPLING", computationalClass: "DAE_SOLVER" },
      keywords: ["dae", "алгебраическ", "электромеханическ", "переходный процесс", "динамическая устойчивост"] },
    { id: "MPC", label: "Model Predictive Control", family: "control",
      coords: { stateSpace: "CONTINUOUS_OR_DISCRETE", variables: "STATE_AND_CONTROL", parameters: "HORIZON_WEIGHTS", constraints: "STATE_CONTROL", objective: "MULTI_STEP", dynamics: "DISCRETE_TIME", uncertainty: "OPTIONAL", boundary: "HORIZON", coupling: "PLANT_MODEL", computationalClass: "REPEATED_QP" },
      keywords: ["mpc", "model predictive", "прогнозное управлен", "горизонт управлен", "receding horizon"] },
    { id: "STOCHASTIC_OPT", label: "Стохастическая оптимизация", family: "optimization",
      coords: { stateSpace: "SCENARIO_SET", variables: "HERE_AND_NOW_AND_RECOURSE", parameters: "SCENARIO_PROBABILITIES", constraints: "SCENARIO", objective: "EXPECTED", dynamics: "TWO_STAGE_OR_MULTI", uncertainty: "PROBABILISTIC", boundary: "SCENARIO", coupling: "SCENARIO_TREE", computationalClass: "LARGE_SCALE" },
      keywords: ["стохастич", "stochastic", "сценар", "вероятност", "ожидаем", "two-stage", "recourse"] },
    { id: "ROBUST_OPT", label: "Робастная оптимизация", family: "optimization",
      coords: { stateSpace: "UNCERTAINTY_SET", variables: "HERE_AND_NOW", parameters: "BOUNDS", constraints: "FOR_ALL_UNCERTAINTY", objective: "WORST_CASE", dynamics: "STATIC", uncertainty: "SET_BOUNDED", boundary: "UNCERTAINTY_SET", coupling: "NONE", computationalClass: "CONVEX_OR_NP_HARD" },
      keywords: ["робаст", "robust", "худший случай", "worst-case", "неопределенност"] },
    { id: "MDP", label: "Марковский процесс принятия решений", family: "decision",
      coords: { stateSpace: "DISCRETE_STATE", variables: "STATE_ACTION", parameters: "TRANSITION_REWARD", constraints: "ACTION_SET", objective: "EXPECTED_RETURN", dynamics: "DISCRETE_STOCHASTIC", uncertainty: "PROBABILISTIC", boundary: "STATE_SPACE", coupling: "ENVIRONMENT", computationalClass: "DP_OR_RL" },
      keywords: ["марков", "markov", "mdp", "состоян-действ", "политик", "reinforcement", "обучен с подкреп"] },
    { id: "SYSTEM_DYNAMICS", label: "Системная динамика", family: "dynamics",
      coords: { stateSpace: "STOCK_FLOW", variables: "STOCKS_FLOWS", parameters: "DELAYS_FEEDBACKS", constraints: "CAUSAL_LOOPS", objective: "NONE", dynamics: "CONTINUOUS_FEEDBACK", uncertainty: "SCENARIO", boundary: "SYSTEM", coupling: "LOOPS", computationalClass: "SIMULATION" },
      keywords: ["системная динамик", "stock", "flow", "обратн связ", "задержк", "накоплен", "петл"] },
    { id: "CAUSAL_DAG", label: "Причинный DAG", family: "causal",
      coords: { stateSpace: "VARIABLE_GRAPH", variables: "OBSERVED_LATENT", parameters: "STRUCTURE", constraints: "ACYCLIC", objective: "IDENTIFICATION", dynamics: "STATIC_OR_LAGGED", uncertainty: "CONFOUNDING", boundary: "CAUSAL_SUFFICIENCY", coupling: "D_SEPARATION", computationalClass: "GRAPH_ANALYSIS" },
      keywords: ["причин", "causal", "dag", "контрфакт", "интервенц", "confound", "корреляц"] },
    { id: "BAYESIAN_NET", label: "Байесовская сеть", family: "probabilistic",
      coords: { stateSpace: "RANDOM_VECTOR", variables: "RANDOM_VARIABLES", parameters: "CONDITIONAL_PROBABILITIES", constraints: "DAG", objective: "POSTERIOR", dynamics: "STATIC_OR_TEMPORAL", uncertainty: "PROBABILISTIC", boundary: "PRIOR", coupling: "CONDITIONAL", computationalClass: "INFERENCE" },
      keywords: ["байес", "bayes", "вероятностн сет", "апостериор", "prior", "posterior"] },
    { id: "GRAPH_ESTIMATION", label: "Оценка на графе", family: "graph",
      coords: { stateSpace: "GRAPH_STATE", variables: "NODE_EDGE_STATE", parameters: "WEIGHTS", constraints: "GRAPH_STRUCTURE", objective: "SMOOTHNESS", dynamics: "STATIC", uncertainty: "NOISE", boundary: "GRAPH", coupling: "NEIGHBORHOOD", computationalClass: "SPARSE_LINEAR" },
      keywords: ["граф", "graph", "тополог", "сосед", "сетев структура", "laplacian"] },
    { id: "SCHEDULING", label: "Планирование и расписания", family: "optimization",
      coords: { stateSpace: "TASKS_TIME", variables: "START_ORDER", parameters: "DURATIONS", constraints: "PRECEDENCE_RESOURCE", objective: "MAKESPAN_COST", dynamics: "DISCRETE_TIME", uncertainty: "OPTIONAL", boundary: "HORIZON", coupling: "RESOURCE", computationalClass: "NP_HARD" },
      keywords: ["расписан", "scheduling", "очеред", "последовательн", "срок", "загрузк оборудован"] },
    { id: "ASSET_ALLOCATION", label: "Распределение ресурсов", family: "optimization",
      coords: { stateSpace: "RESOURCE_VECTOR", variables: "ALLOCATION", parameters: "COSTS_CAPACITIES", constraints: "BUDGET_CAPACITY", objective: "UTILITY_OR_COST", dynamics: "STATIC", uncertainty: "OPTIONAL", boundary: "BUDGET", coupling: "SHARED_RESOURCE", computationalClass: "LP_OR_MILP" },
      keywords: ["распределен ресурс", "allocation", "бюджет", "мощност", "гибкост", "портфел", "тариф"] },
    { id: "AGENT_BASED", label: "Агентное моделирование", family: "simulation",
      coords: { stateSpace: "AGENT_POPULATION", variables: "AGENT_STATE", parameters: "BEHAVIOUR_RULES", constraints: "LOCAL_RULES", objective: "EMERGENT", dynamics: "EVENT_OR_TIME_STEP", uncertainty: "STOCHASTIC", boundary: "POPULATION", coupling: "INTERACTION", computationalClass: "SIMULATION" },
      keywords: ["агент", "agent-based", "поведен", "домохозяйств", "рынок", "эмерджент"] },
    { id: "GENERAL_MATH", label: "Общая математическая постановка", family: "general",
      coords: { stateSpace: "UNKNOWN", variables: "UNKNOWN", parameters: "UNKNOWN", constraints: "UNKNOWN", objective: "UNKNOWN", dynamics: "UNKNOWN", uncertainty: "UNKNOWN", boundary: "UNKNOWN", coupling: "UNKNOWN", computationalClass: "UNKNOWN" },
      keywords: [] }
  ];

  var BY_ID = Object.create(null);
  DEFS.forEach(function (d) { BY_ID[d.id] = d; });

  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function low(v) { return str(v).toLowerCase(); }
  function unique(a) { var seen = Object.create(null); return arr(a).filter(function (x) { if (!x || seen[x]) return false; seen[x] = 1; return true; }); }

  function textOf(node) {
    node = node || {};
    return low([node.title, node.problem, arr(node.tags).join(" "),
      arr(node.inputs).join(" "), arr(node.outputs).join(" "), arr(node.constraints).join(" "),
      arr(node.failureModes).join(" "), arr(node.metrics).join(" "),
      node.math && node.math.summary, node.math && arr(node.math.titles).join(" "),
      arr(node.path).join(" "), arr(node.roles).join(" ")].filter(Boolean).join(" "));
  }

  function detect(node, pocs) {
    var text = " " + textOf(node) + " ";
    var direct = pocs && pocs.mathematical && arr(pocs.mathematical.values).filter(function (id) { return BY_ID[id]; });
    var scores = [];
    DEFS.forEach(function (d) {
      if (d.id === "GENERAL_MATH") return;
      var hits = d.keywords.filter(function (k) { return text.indexOf(k) >= 0; });
      var score = hits.length;
      if (direct && direct.indexOf(d.id) >= 0) score += 3;
      if (score > 0) scores.push({ id: d.id, score: score, hits: hits.slice(0, 4) });
    });
    scores.sort(function (a, b) { return b.score - a.score || a.id.localeCompare(b.id); });
    var ids = scores.slice(0, 4).map(function (s) { return s.id; });
    if (pocs && pocs.mathematical && pocs.mathReadiness === "MR-BLOCKED") {
      return { candidates: ids, blocked: true, reasons: ["MR-BLOCKED: математическая структура не подтверждена"] };
    }
    if (!ids.length) ids = ["GENERAL_MATH"];
    return { candidates: ids, blocked: false, reasons: scores.slice(0, 4).map(function (s) { return s.id + ": " + s.hits.join(", "); }) };
  }

  function get(id) { return BY_ID[id] || BY_ID.GENERAL_MATH; }
  function coordinates(id) { return get(id).coords; }
  function labelOf(id) { return get(id).label; }
  function familyOf(id) { return get(id).family; }
  function ids() { return DEFS.map(function (d) { return d.id; }); }

  function same(a, b) { return a === b || a === "UNKNOWN" || b === "UNKNOWN"; }

  function compare(idA, idB) {
    var a = coordinates(idA), b = coordinates(idB), blockers = [], warnings = [], shared = [], differences = [];
    DIMENSIONS.forEach(function (d) {
      if (a[d.key] && b[d.key] && a[d.key] === b[d.key]) shared.push(d.key);
      else if (a[d.key] && b[d.key] && a[d.key] !== "UNKNOWN" && b[d.key] !== "UNKNOWN") differences.push(d.key);
    });
    if (a.dynamics !== "UNKNOWN" && b.dynamics !== "UNKNOWN" && a.dynamics !== b.dynamics) {
      blockers.push("разные временные структуры: " + a.dynamics + " vs " + b.dynamics);
    }
    if (a.variables !== "UNKNOWN" && b.variables !== "UNKNOWN" && a.variables !== b.variables) {
      warnings.push("разные типы переменных: " + a.variables + " vs " + b.variables);
    }
    if (a.uncertainty !== "UNKNOWN" && b.uncertainty !== "UNKNOWN" && a.uncertainty !== b.uncertainty) {
      warnings.push("разная природа неопределённости: " + a.uncertainty + " vs " + b.uncertainty);
    }
    var known = DIMENSIONS.filter(function (d) { return a[d.key] !== "UNKNOWN" && b[d.key] !== "UNKNOWN"; }).length;
    var score = known ? shared.length / known : 0;
    if (blockers.length) score = Math.min(score, 0.45);
    return { score: Math.round(score * 1000) / 1000, shared: shared, differences: differences, blockers: blockers, warnings: warnings, knownDimensions: known, unknown: known === 0 };
  }

  function compatibility(a, b) {
    var r = compare(a, b);
    return {
      schema: "u3ve.math-compatibility/1.0", a: a, b: b, score: r.score,
      shared: r.shared, blockers: r.blockers, warnings: r.warnings,
      compatible: r.blockers.length === 0 && r.score >= 0.55,
      note: "Совместимость математических структур не доказывает причинную связь и не заменяет проверку единиц и данных."
    };
  }

  function matrix(pf, index) {
    var PSBasis = PS.POCS;
    var rows = [];
    if (!PSBasis) return { schema: "u3ve.math-structure-matrix/1.0", rows: rows, dimensions: DIMENSIONS };
    (pf.instances || []).forEach(function (x) {
      if (x.status === "rejected") return;
      var node = (x.canonicalNodeIds || []).map(function (id) { return index && index.byId && index.byId[id]; }).filter(Boolean)[0];
      var pos = PSBasis.position(x, node || {}, { index: index });
      rows.push({ instanceId: x.id, title: x.title, structures: pos.mathStructures || [], coordinates: (pos.mathStructures || []).map(coordinates) });
    });
    return { schema: "u3ve.math-structure-matrix/1.0", dimensions: DIMENSIONS, rows: rows };
  }

  PS.MathStructures = {
    DIMENSIONS: DIMENSIONS, DEFS: DEFS, ids: ids, get: get, labelOf: labelOf, familyOf: familyOf,
    coordinates: coordinates, detect: detect, compare: compare, compatibility: compatibility, matrix: matrix
  };
})(typeof window !== "undefined" ? window : globalThis);

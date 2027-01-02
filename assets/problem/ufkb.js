/* Universal Formal Knowledge Basis (UFKB-0.1).
   The formal side of the dual basis.  A theory is not a tag: every record is a
   Formal Theory Passport (FTP) with objects, relations, assumptions, operations,
   limits and composability.  Structural patterns sit between the passport and a
   concrete problem, so no discipline is chosen from a keyword alone. */
(function (global) {
  "use strict";
  var U = global.U3VE = global.U3VE || {};
  var PS = U.ProblemSpace = U.ProblemSpace || {};

  var VERSION = "UFKB-0.1";

  var LEVELS = [
    { id: "L0", label: "Основания", question: "Что значит «следовать», «доказывать», «быть допустимым»?", themes: ["логика", "аксиоматика", "теория доказательств", "основания математики"] },
    { id: "L1", label: "Абстрактные структуры", question: "Из каких объектов и отношений строится форма", themes: ["множества", "отношения", "отображения", "алгебра", "порядки", "категории"] },
    { id: "L2", label: "Пространства и геометрия", question: "Что значит близость, форма и граница?", themes: ["топология", "метрика", "векторные пространства", "вероятностные пространства"] },
    { id: "L3", label: "Математическая динамика", question: "Как меняется состояние во времени?", themes: ["анализ", "дифференциальные уравнения", "динамические системы", "вариационное исчисление"] },
    { id: "L4", label: "Вычислительная математика", question: "Что и с какой стоимостью вычислимо?", themes: ["алгоритмы", "сложность", "численные методы", "дискретная математика"] },
    { id: "L5", label: "Вывод и решения", question: "Что следует из данных и что выбрать?", themes: ["статистика", "оптимизация", "решения", "причинный вывод", "игры"] },
    { id: "L6", label: "Системы и управление", question: "Как удерживать целое в допустимом режиме?", themes: ["кибернетика", "управление", "исследование операций", "системная динамика"] },
    { id: "L7", label: "Предметные и философские теории", question: "Что означает это в конкретной области и в акте познания?", themes: ["энергетика", "экономика", "инженерия", "философия науки", "эпистемология"] }
  ];

  var PRIMITIVES = [
    ["SET", "Множество", "совокупность различимых объектов"], ["ELEMENT", "Элемент", "принадлежность множеству"],
    ["RELATION", "Отношение", "связь между объектами"], ["FUNCTION", "Функция", "однозначное отображение"],
    ["MAPPING", "Отображение", "переход между структурами"], ["OPERATOR", "Оператор", "преобразование объекта или состояния"],
    ["STATE", "Состояние", "срез системы"], ["TRANSITION", "Переход", "изменение состояния"],
    ["SEQUENCE", "Последовательность", "упорядоченный ряд"], ["ORDER", "Порядок", "иерархия или предпочтение"],
    ["SPACE", "Пространство", "носитель структуры"], ["METRIC", "Метрика", "мера близости"],
    ["MEASURE", "Мера", "количественная оценка множеств"], ["PROBABILITY", "Вероятность", "мера неопределённости"],
    ["CONSTRAINT", "Ограничение", "сужение допустимого"], ["OBJECTIVE", "Целевая функция", "критерий выбора"],
    ["FLOW", "Поток", "перенос величины по связям"], ["ACCUMULATION", "Накопление", "изменение запаса"],
    ["FEEDBACK", "Обратная связь", "влияние выхода на вход"], ["TRANSFORMATION", "Преобразование", "изменение структуры"],
    ["INVARIANT", "Инвариант", "сохраняющееся свойство"], ["SYMMETRY", "Симметрия", "неизменность при преобразовании"],
    ["COMPOSITION", "Композиция", "сборка целого"], ["DECOMPOSITION", "Декомпозиция", "разложение целого"],
    ["OPTIMIZATION", "Оптимизация", "поиск лучшего допустимого"], ["INFERENCE", "Вывод", "получение нового знания"],
    ["INTERVENTION", "Воздействие", "вмешательство в систему"], ["APPROXIMATION", "Приближение", "замена сложного близким"]
  ].map(function (x, i) { return { id: x[0], label: x[1], nature: x[2], order: i + 1 }; });

  var OPERATORS = [
    ["COMPOSITION", "Собирать структуры"], ["PROJECTION", "Выделять аспекты"], ["AGGREGATION", "Объединять элементы"],
    ["DECOMPOSITION", "Разлагать сложное"], ["OPTIMIZATION", "Искать лучший допустимый вариант"], ["INTEGRATION", "Согласовывать непрерывные изменения"],
    ["DIFFERENTIATION", "Анализировать локальные изменения"], ["TRANSFORMATION", "Переводить представление"], ["INFERENCE", "Выводить утверждения"],
    ["SIMULATION", "Исследовать поведение модели"], ["IDENTIFICATION", "Определять неизвестные параметры"], ["VERIFICATION", "Проверять свойства"],
    ["CONTROL", "Воздействовать на систему"], ["ESTIMATION", "Оценивать скрытые состояния"], ["ABSTRACTION", "Выделять существенную структуру"],
    ["CLASSIFICATION", "Относить к классу"], ["PREDICTION", "Строить прогноз"], ["EXPLANATION", "Объяснять механизм"],
    ["SENSITIVITY", "Проверять чувствительность"], ["RECONCILIATION", "Согласовывать данные и модель"], ["LEARNING", "Уточнять модель по данным"]
  ].map(function (x, i) { return { id: x[0], label: x[1], order: i + 1 }; });

  function tp(id, name, level, family, objects, relations, assumptions, operations, patterns, outputs, limits, compose, keywords) {
    return { id: id, name: name, level: level, family: family, formalObjects: objects,
      primitiveRelations: relations, structuralAssumptions: assumptions, operations: operations,
      problemPatterns: patterns, outputs: outputs, limitations: limits, composableWith: compose,
      keywords: keywords || [], formalLevel: "Математическая / теоретическая структура" };
  }

  var THEORIES = [
    tp("MATH.SET_THEORY", "Теория множеств", "L1", "foundations", ["множества", "элементы"], ["принадлежность", "включение"], ["различимость объектов"], ["COMPOSITION", "DECOMPOSITION"], ["классы", "выборки"], ["области и классы"], ["не задаёт динамику"], ["MATH.LOGIC", "MATH.RELATION_THEORY"], ["множеств", "set"]),
    tp("MATH.RELATION_THEORY", "Теория отношений", "L1", "foundations", ["отношения", "домены"], ["арность", "композиция отношений"], ["заданы домены"], ["COMPOSITION", "ABSTRACTION"], ["связи и структуры"], ["формальная запись связей"], ["не объясняет причинность"], ["MATH.GRAPH_THEORY", "MATH.CATEGORY_THEORY"], ["отношен", "relation"]),
    tp("MATH.LOGIC", "Математическая логика", "L0", "foundations", ["формулы", "выводы"], ["следование", "непротиворечивость"], ["формальный язык"], ["INFERENCE", "VERIFICATION"], ["проверка непротиворечивости"], ["доказательства и модели"], ["не решает вопрос истины о мире"], ["MATH.MODEL_THEORY", "MATH.TYPE_THEORY"], ["логик", "logic", "непротивореч"]),
    tp("MATH.MODEL_THEORY", "Теория моделей", "L0", "foundations", ["языки", "интерпретации"], ["выполнимость", "элементарная эквивалентность"], ["задана семантика"], ["INFERENCE", "ABSTRACTION"], ["связь формального и реального"], ["интерпретации"], ["не гарантирует адекватность реальности"], ["MATH.LOGIC", "PHIL.SCIENCE"], ["модель", "интерпретац"]),
    tp("MATH.PROOF_THEORY", "Теория доказательств", "L0", "foundations", ["выводы", "правила"], ["доказуемость", "корректность"], ["формальная система"], ["VERIFICATION", "INFERENCE"], ["проверяемые заключения"], ["сертификаты вывода"], ["не создаёт содержательную модель"], ["MATH.LOGIC", "MATH.VERIFICATION"], ["доказательств", "proof"]),
    tp("MATH.TYPE_THEORY", "Теория типов", "L0", "foundations", ["типы", "термы"], ["типизация", "функциональность"], ["дисциплина типов"], ["VERIFICATION", "COMPOSITION"], ["запрет семантических ошибок"], ["типизированные представления"], ["не заменяет онтологию"], ["MATH.LOGIC", "MATH.CATEGORY_THEORY"], ["тип", "type"]),
    tp("MATH.ORDER_THEORY", "Теория порядков", "L1", "structures", ["частичные порядки", "решётки"], ["≤", "sup", "inf"], ["отношение порядка"], ["ABSTRACTION", "AGGREGATION"], ["иерархии и уточнения"], ["ранги и решётки"], ["не задаёт метрику"], ["MATH.CATEGORY_THEORY", "MATH.ALGEBRA"], ["порядок", "иерарх", "решёт"]),
    tp("MATH.CATEGORY_THEORY", "Теория категорий", "L1", "structures", ["объекты", "морфизмы"], ["композиция", "функтор", "естественное преобразование"], ["заданы объекты и морфизмы"], ["COMPOSITION", "TRANSFORMATION"], ["структуросохраняющие переходы"], ["универсальные конструкции"], ["абстрактна; требует выбора категории"], ["MATH.TYPE_THEORY", "MATH.ALGEBRA"], ["категор", "морфизм", "функтор"]),
    tp("MATH.ALGEBRA", "Алгебраические структуры", "L1", "structures", ["множества с операциями"], ["законы", "гомоморфизмы"], ["замкнутость операций"], ["COMPOSITION", "TRANSFORMATION"], ["композиция и преобразования"], ["алгебраические законы"], ["не представляет изменение"], ["MATH.LINEAR_ALGEBRA", "MATH.CATEGORY_THEORY"], ["алгебр", "групп", "кольц"]),
    tp("MATH.LINEAR_ALGEBRA", "Линейная алгебра", "L2", "geometry", ["векторы", "матрицы", "операторы"], ["линейность", "спектр"], ["линейность и конечномерность"], ["PROJECTION", "DECOMPOSITION", "OPTIMIZATION"], ["линейные модели и балансы"], ["векторы, матрицы, спектр"], ["нелинейность вне области"], ["MATH.CONVEX_GEOMETRY", "MATH.LP"], ["линейн", "матриц", "вектор"]),
    tp("MATH.METRIC_GEOMETRY", "Метрическая геометрия", "L2", "geometry", ["метрические пространства"], ["удалённость", "близость"], ["задана метрика"], ["AGGREGATION", "ABSTRACTION"], ["сравнение и кластеризация"], ["удалённости"], ["метрика не задаёт онтологию"], ["MATH.TOPOLOGY", "MATH.STATISTICS"], ["метрик", "удалённост", "близост"]),
    tp("MATH.TOPOLOGY", "Топология", "L2", "geometry", ["открытые множества", "окрестности"], ["связность", "непрерывность"], ["задана топология"], ["ABSTRACTION", "TRANSFORMATION"], ["связность и границы"], ["инварианты"], ["не даёт чисел сама по себе"], ["MATH.METRIC_GEOMETRY", "MATH.CATEGORY_THEORY"], ["тополог", "связност", "границ"]),
    tp("MATH.DIFFERENTIAL_GEOMETRY", "Дифференциальная геометрия", "L2", "geometry", ["многообразия", "касательные пространства"], ["кривизна", "связность"], ["гладкость"], ["DIFFERENTIATION", "TRANSFORMATION"], ["локальные структуры"], ["кривизна и локальные координаты"], ["только при гладкой структуре"], ["MATH.TOPOLOGY", "MATH.DYNAMICAL_SYSTEMS"], ["дифференциальн геометр", "многообраз", "кривизн"]),
    tp("MATH.CONVEX_GEOMETRY", "Выпуклая геометрия", "L2", "optimization", ["выпуклые множества", "конусы"], ["отделимость", "двойственность"], ["выпуклость"], ["OPTIMIZATION", "PROJECTION"], ["выпуклые допустимые области"], ["двойственные оценки"], ["невыпуклость ломает гарантии"], ["MATH.CONVEX_OPT", "MATH.LP"], ["выпукл", "convex"]),
    tp("MATH.GRAPH_THEORY", "Теория графов", "L1", "discrete", ["вершины", "рёбра", "пути"], ["смежность", "достижимость", "инцидентность"], ["дискретность и заданные связи"], ["ABSTRACTION", "COMPOSITION", "DECOMPOSITION"], ["сети зависимостей", "топология"], ["связность, циклы, центральность"], ["не доказывает причинность"], ["MATH.HYPERGRAPH", "MATH.NETWORK_FLOW"], ["граф", "сетев", "тополог", "связ"]),
    tp("MATH.HYPERGRAPH", "Гиперграфы", "L1", "discrete", ["гиперрёбра", "подмножества вершин"], ["инцидентность", "многоместность"], ["групповые связи"], ["COMPOSITION", "DECOMPOSITION"], ["многоместные конфигурации"], ["гиперрёбра"], ["сложнее визуализировать"], ["MATH.GRAPH_THEORY", "MATH.CATEGORY_THEORY"], ["гиперграф", "многоместн"]),
    tp("MATH.MATROID", "Матроиды", "L1", "discrete", ["независимые множества"], ["независимость", "ранг"], ["аксиомы матроида"], ["ABSTRACTION", "OPTIMIZATION"], ["структуры независимости"], ["ранг, базы, циклы"], ["узкая область применимости"], ["MATH.GRAPH_THEORY", "MATH.LP"], ["матроид", "независимост"]),
    tp("MATH.PETRI_NET", "Сети Петри", "L3", "discrete", ["позиции", "переходы", "маркировки"], ["токенизация", "параллельность"], ["дискретные события и ресурсы"], ["SIMULATION", "VERIFICATION"], ["процессы, события, синхронизация"], ["достижимые маркировки"], ["взрыв состояния"], ["MATH.AUTOMATA", "MATH.SCHEDULING"], ["петри", "параллельн", "синхронизац"]),
    tp("MATH.AUTOMATA", "Теория автоматов", "L3", "discrete", ["состояния", "алфавит", "переходы"], ["переход", "принятие"], ["дискретное состояние"], ["SIMULATION", "VERIFICATION"], ["дискретные события"], ["язык, достижимость"], ["не описывает непрерывную динамику"], ["MATH.PETRI_NET", "MATH.CONTROL"], ["автомат", "конечн состоян"]),
    tp("MATH.DYNAMICAL_SYSTEMS", "Динамические системы", "L3", "dynamics", ["фазовое пространство", "эволюция"], ["траектория", "аттрактор"], ["задан закон эволюции"], ["SIMULATION", "ESTIMATION"], ["нестабильность, деградация, колебания"], ["траектории, режимы, устойчивость"], ["требует корректной динамической модели"], ["MATH.ODE", "MATH.CONTROL", "MATH.STATE_ESTIMATION"], ["динамик", "устойчивост", "аттрактор", "переходн"]),
    tp("MATH.ODE", "Обыкновенные дифференциальные уравнения", "L3", "dynamics", ["непрерывное состояние", "время"], ["производная", "поток"], ["гладкость и начальные условия"], ["INTEGRATION", "SIMULATION"], ["непрерывные изменения"], ["траектории"], ["не для дискретных событий без гибридизации"], ["MATH.DYNAMICAL_SYSTEMS", "MATH.CONTROL"], ["ode", "дифференциальн", "непрерывн"]),
    tp("MATH.PDE", "Уравнения в частных производных", "L3", "dynamics", ["поля", "пространство-время"], ["локальные операторы", "граничные условия"], ["пространственная гладкость"], ["SIMULATION", "ESTIMATION"], ["распределённые среды"], ["поля и профили"], ["очень дорого и требует данных"], ["MATH.DYNAMICAL_SYSTEMS", "MATH.NUMERICS"], ["pde", "частных производн", "поле"]),
    tp("MATH.PROBABILITY", "Теория вероятностей", "L5", "uncertainty", ["случайные величины", "меры"], ["распределение", "независимость"], ["вероятностная модель"], ["INFERENCE", "ESTIMATION"], ["случайные воздействия"], ["распределения и риски"], ["не устраняет незнание механизма"], ["MATH.STATISTICS", "MATH.STOCHASTIC_PROCESS"], ["вероятн", "распределен", "риск"]),
    tp("MATH.STATISTICS", "Математическая статистика", "L5", "uncertainty", ["выборки", "оценки"], ["оценивание", "проверка гипотез"], ["статистическая модель"], ["ESTIMATION", "INFERENCE"], ["неполные наблюдения"], ["оценки и интервалы"], ["не создаёт причинность"], ["MATH.PROBABILITY", "MATH.BAYESIAN"], ["статистик", "выборк", "оценк"]),
    tp("MATH.BAYESIAN", "Байесовский вывод", "L5", "uncertainty", ["априорные и апостериорные распределения"], ["условная вероятность", "обновление"], ["априорная модель"], ["INFERENCE", "ESTIMATION"], ["обновление убеждений"], ["апостериор"], ["зависит от априора"], ["MATH.PROBABILITY", "MATH.CAUSAL_DAG"], ["байес", "апостериор", "prior"]),
    tp("MATH.STOCHASTIC_PROCESS", "Случайные процессы", "L3", "uncertainty", ["случайные траектории"], ["марковость", "корреляция"], ["вероятностная динамика"], ["SIMULATION", "ESTIMATION"], ["шум и случайные воздействия"], ["распределения траекторий"], ["требует вероятностных данных"], ["MATH.PROBABILITY", "MATH.MDP"], ["случайн процесс", "марков"]),
    tp("MATH.INFORMATION", "Теория информации", "L5", "information", ["энтропия", "каналы"], ["неопределённость", "взаимная информация"], ["вероятностная модель"], ["ABSTRACTION", "ESTIMATION"], ["наблюдаемость и энтропия"], ["меры информации"], ["не объясняет смысл"], ["MATH.PROBABILITY", "SYS.CYBERNETICS"], ["информац", "энтроп", "наблюдаем"]),
    tp("MATH.RELIABILITY", "Теория надёжности", "L5", "uncertainty", ["отказы", "время жизни"], ["интенсивность отказов", "резервирование"], ["статистика отказов"], ["ESTIMATION", "OPTIMIZATION"], ["деградация и отказы"], ["вероятность безотказной работы"], ["нужны данные отказов"], ["MATH.PROBABILITY", "MATH.STATISTICS"], ["надёжн", "отказ", "деград"]),
    tp("MATH.FUZZY", "Нечёткие множества", "L1", "uncertainty", ["степени принадлежности"], ["нечёткое включение"], ["функция принадлежности"], ["ABSTRACTION", "INFERENCE"], ["неоднозначная семантика"], ["нечёткие оценки"], ["не probability"], ["MATH.INTERVAL", "MATH.MULTI_OBJECTIVE"], ["нечётк", "fuzzy", "принадлежн"]),
    tp("MATH.INTERVAL", "Интервальная математика", "L5", "uncertainty", ["интервалы"], ["включение", "арифметика интервалов"], ["границы параметров"], ["ESTIMATION", "VERIFICATION"], ["неизвестные, но ограниченные параметры"], ["гарантированные границы"], ["консервативна"], ["MATH.ROBUST_OPT", "MATH.FUZZY"], ["интервал", "границ", "неопределённост"]),
    tp("MATH.LP", "Линейное программирование", "L5", "optimization", ["линейные переменные"], ["линейные неравенства"], ["линейность и непрерывность"], ["OPTIMIZATION"], ["распределение ресурсов"], ["оптимум и двойственные оценки"], ["нелинейность и целочисленность вне области"], ["MATH.MILP", "MATH.NETWORK_FLOW"], ["линейн", "lp", "симплекс"]),
    tp("MATH.MILP", "Смешанно-целочисленное программирование", "L5", "optimization", ["целые и непрерывные переменные"], ["линейные ограничения", "дискретность"], ["линейность", "целочисленность"], ["OPTIMIZATION", "SCHEDULING"], ["дискретный выбор"], ["оптимум, gap"], ["NP-трудность"], ["MATH.LP", "MATH.SCHEDULING"], ["целочислен", "milp", "бинарн"]),
    tp("MATH.CONVEX_OPT", "Выпуклая оптимизация", "L5", "optimization", ["выпуклые множества"], ["неравенства", "двойственность"], ["выпуклость"], ["OPTIMIZATION"], ["устойчивые оптимумы"], ["оптимум и сертификат"], ["невыпуклость"], ["MATH.CONVEX_GEOMETRY", "MATH.LP"], ["выпукл", "convex"]),
    tp("MATH.STOCHASTIC_OPT", "Стохастическая оптимизация", "L5", "optimization", ["сценарии", "решения"], ["ожидание", "recourse"], ["вероятностные сценарии"], ["OPTIMIZATION", "ESTIMATION"], ["прогнозная неопределённость"], ["ожидаемый оптимум"], ["качество сценариев"], ["MATH.PROBABILITY", "MATH.ROBUST_OPT"], ["стохастич", "сценар", "ожидаем"]),
    tp("MATH.ROBUST_OPT", "Робастная оптимизация", "L5", "optimization", ["множество неопределённости"], ["наихудший случай"], ["границы неопределённости"], ["OPTIMIZATION"], ["неизвестные, но ограниченные параметры"], ["гарантированный оптимум"], ["консервативность"], ["MATH.INTERVAL", "MATH.STOCHASTIC_OPT"], ["робаст", "худший случай"]),
    tp("MATH.MULTI_OBJECTIVE", "Многокритериальная оптимизация", "L5", "optimization", ["критерии", "Парето-множество"], ["доминирование", "компромисс"], ["несколько критериев"], ["OPTIMIZATION", "AGGREGATION"], ["конфликт критериев"], ["Парето-фронт"], ["выбор весов политический"], ["MATH.GAME_THEORY", "MATH.ROBUST_OPT"], ["многокритери", "парето", "компромисс"]),
    tp("MATH.GAME_THEORY", "Теория игр", "L5", "decision", ["игроки", "стратегии"], ["равновесие", "выигрыш"], ["рациональные агенты"], ["INFERENCE", "OPTIMIZATION"], ["взаимодействие решений"], ["равновесия и стратегии"], ["не описывает кооперацию автоматически"], ["MATH.MULTI_OBJECTIVE", "MATH.MDP"], ["игр", "стратег", "равновес"]),
    tp("MATH.QUEUEING", "Теория массового обслуживания", "L5", "decision", ["заявки", "обслуживающие узлы"], ["очередь", "интенсивность"], ["поток заявок"], ["SIMULATION", "ESTIMATION"], ["очереди и задержки"], ["время ожидания"], ["требует распределений"], ["MATH.PROBABILITY", "MATH.NETWORK_FLOW"], ["очеред", "задержк", "обслуживан"]),
    tp("MATH.SCHEDULING", "Теория расписаний", "L5", "optimization", ["задачи", "ресурсы", "время"], ["предшествование", "загрузка"], ["дискретное время"], ["OPTIMIZATION", "DECOMPOSITION"], ["порядок и сроки"], ["расписание"], ["NP-трудность"], ["MATH.MILP", "MATH.PETRI_NET"], ["расписан", "очеред", "срок"]),
    tp("MATH.NETWORK_FLOW", "Сетевые потоки", "L5", "optimization", ["сеть", "пропускные способности"], ["сохранение", "поток"], ["заданная сеть"], ["OPTIMIZATION", "SIMULATION"], ["потоки ресурсов", "перегрузка"], ["потоки и узкие места"], ["статическая сеть"], ["MATH.GRAPH_THEORY", "MATH.LP"], ["поток", "пропускн", "перегруз", "сетев"]),
    tp("MATH.STATE_ESTIMATION", "Оценка состояния", "L5", "estimation", ["скрытое состояние", "измерения"], ["модель измерений", "невязка"], ["модель и шум"], ["ESTIMATION", "RECONCILIATION"], ["неполные наблюдения"], ["оценка состояния и неопределённость"], ["наблюдаемость"], ["MATH.STATISTICS", "MATH.DYNAMICAL_SYSTEMS"], ["оценк состояния", "наблюдаем", "телеметр", "scada"]),
    tp("MATH.CONTROL", "Теория управления", "L6", "control", ["состояние", "управление"], ["обратная связь", "устойчивость"], ["модель объекта"], ["CONTROL", "OPTIMIZATION"], ["управляемость и устойчивость"], ["закон управления"], ["требует модели и измерений"], ["MATH.DYNAMICAL_SYSTEMS", "MATH.OPTIMIZATION"], ["управлен", "обратн связ", "контур"]),
    tp("MATH.MPC", "Model Predictive Control", "L6", "control", ["горизонт", "прогноз", "управление"], ["повторяющаяся оптимизация"], ["модель и прогноз"], ["CONTROL", "OPTIMIZATION", "PREDICTION"], ["прогнозное управление"], ["последовательность управлений"], ["вычислительная стоимость"], ["MATH.CONTROL", "MATH.STOCHASTIC_OPT"], ["mpc", "прогнозное управлен", "горизонт"]),
    tp("MATH.SYSTEM_DYNAMICS", "Системная динамика", "L6", "systems", ["запасы", "потоки", "петли"], ["обратная связь", "задержка"], ["структура определяет поведение"], ["SIMULATION", "ABSTRACTION"], ["накопление и петли"], ["траектории запасов"], ["не даёт точного оптимума"], ["SYS.CYBERNETICS", "MATH.ODE"], ["системная динамик", "накоплен", "петл", "задержк"]),
    tp("MATH.CAUSAL_DAG", "Причинный DAG", "L5", "causal", ["переменные", "направленные рёбра"], ["d-разделение", " intervention"], ["ацикличность и причинная достаточность"], ["INFERENCE", "EXPLANATION"], ["причинные гипотезы"], ["граф причин"], ["не доказывает причинность без допущений"], ["MATH.SCM", "MATH.BAYESIAN"], ["причин", "causal", "dag"]),
    tp("MATH.SCM", "Structural Causal Models", "L5", "causal", ["структурные уравнения", "экзогенные переменные"], ["интервенция", "контрфактуал"], ["структурные уравнения"], ["INFERENCE", "INTERVENTION"], ["контрфактический анализ"], ["эффекты вмешательств"], ["требует сильных допущений"], ["MATH.CAUSAL_DAG", "MATH.STATISTICS"], ["контрфакт", "интервенц", "scm"]),
    tp("MATH.OPTIMIZATION", "Общая оптимизационная постановка", "L5", "optimization", ["переменные", "допустимое множество", "критерий"], ["ограничения", "оптимальность"], ["заданы переменные, ограничения и критерий"], ["OPTIMIZATION", "DECOMPOSITION"], ["выбор допустимого варианта"], ["оптимум или компромисс"], ["пустая постановка без цели и данных"], ["MATH.LP", "MATH.MULTI_OBJECTIVE"], ["оптимиз", "оптимальн"]),
    tp("MATH.MDP", "Марковский процесс принятия решений", "L5", "decision", ["состояния", "действия", "переходы"], ["награда", "политика"], ["марковость и известная модель переходов"], ["OPTIMIZATION", "CONTROL"], ["последовательные решения"], ["политика"], ["марковость может не выполняться"], ["MATH.STOCHASTIC_PROCESS", "MATH.CONTROL"], ["марков", "mdp", "политик"]),
    tp("MATH.NUMERICS", "Численные методы", "L4", "computation", ["сетки", "итерации", "приближения"], ["сходимость", "устойчивость"], ["дискретизация"], ["APPROXIMATION", "SIMULATION"], ["вычислимые приближения"], ["численное решение"], ["погрешность и устойчивость"], ["MATH.ODE", "MATH.PDE"], ["численн", "приближен", "сетк"]),
    tp("MATH.COMPUTABILITY", "Теория вычислимости", "L4", "computation", ["алгоритмы", "функции"], ["разрешимость", "сводимость"], ["формальная модель вычислений"], ["VERIFICATION", "ABSTRACTION"], ["границы разрешимости"], ["классы разрешимости"], ["не о конкретной реализации"], ["MATH.COMPLEXITY", "MATH.VERIFICATION"], ["вычислим", "разрешим"]),
    tp("MATH.COMPLEXITY", "Теория сложности", "L4", "computation", ["задачи", "ресурсы"], ["сводимость", "классы сложности"], ["модель стоимости"], ["VERIFICATION", "OPTIMIZATION"], ["вычислительная стоимость"], ["класс сложности"], ["асимптотика не равна практике"], ["MATH.COMPUTABILITY", "MATH.VERIFICATION"], ["сложност", "np", "вычислительн"]),
    tp("MATH.VERIFICATION", "Формальная верификация", "L4", "computation", ["спецификации", "модели"], ["выполнение", "инвариант"], ["формальная спецификация"], ["VERIFICATION", "INFERENCE"], ["проверка свойств"], ["сертификат или контрпример"], ["нужна спецификация"], ["MATH.LOGIC", "MATH.AUTOMATA"], ["верификац", "инвариант", "спецификац"]),
    tp("SYS.GENERAL_SYSTEMS", "Общая теория систем", "L6", "systems", ["системы", "подсистемы"], ["целостность", "иерархия"], ["системная граница"], ["ABSTRACTION", "DECOMPOSITION"], ["уровни и целостность"], ["системная структура"], ["слишком обща без домена"], ["SYS.CYBERNETICS", "MATH.SYSTEM_DYNAMICS"], ["систем", "уровень", "целостн"]),
    tp("SYS.CYBERNETICS", "Кибернетика", "L6", "systems", ["контуры", "сигналы"], ["обратная связь", "наблюдаемость"], ["контур управления"], ["CONTROL", "ABSTRACTION"], ["наблюдаемость и управляемость"], ["контурные свойства"], ["не заменяет физику"], ["MATH.CONTROL", "MATH.INFORMATION"], ["кибернет", "обратн связ", "наблюдаем"]),
    tp("SYS.SOFT_SYSTEMS", "Мягкий системный анализ", "L6", "systems", ["акторы", "мировоззрения"], ["договорённость", "граница"], ["множество перспектив"], ["ABSTRACTION", "RECONCILIATION"], ["конфликт целей и рамок"], ["согласованная проблема"], ["не даёт численного оптимума"], ["PHIL.SCIENCE", "ORG.THEORY"], ["актор", "мировоззрен", "согласован"]),
    tp("SYS.CONSTRAINTS", "Теория ограничений", "L6", "systems", ["ограничение", "поток"], ["узкое место", "throughput"], ["система как поток"], ["ABSTRACTION", "OPTIMIZATION"], ["узкие места"], ["приоритет ограничения"], ["не всегда применима к сетям"], ["MATH.NETWORK_FLOW", "MATH.SYSTEM_DYNAMICS"], ["ограничен", "узкое место", "throughput"]),
    tp("PHIL.SCIENCE", "Философия науки", "L7", "philosophy", ["теории", "объяснения"], ["подтверждение", "фальсификация"], ["нормы объяснения"], ["ABSTRACTION", "INFERENCE"], ["границы применимости модели"], ["критерии объяснения"], ["не выбирает модель автоматически"], ["PHIL.EPISTEMOLOGY", "MATH.MODEL_THEORY"], ["объяснен", "подтвержд", "фальсифиц"]),
    tp("PHIL.EPISTEMOLOGY", "Теория познания", "L7", "philosophy", ["знание", "убеждение", "основание"], ["обоснование", "наблюдение"], ["различие знания и мнения"], ["ABSTRACTION", "INFERENCE"], ["наблюдение и интерпретация"], ["эпистемический статус"], ["не создаёт данные"], ["PHIL.SCIENCE", "MATH.STATISTICS"], ["знани", "наблюден", "интерпретац"]),
    tp("PHIL.DIALECTICS", "Диалектическая логика", "L7", "philosophy", ["противоречия", "переходы"], ["снятие", "развитие"], ["противоречие как отношение"], ["ABSTRACTION", "TRANSFORMATION"], ["напряжения и развитие"], ["конфигурация противоречия"], ["не доказывает развитие автоматически"], ["SYS.SOFT_SYSTEMS", "MATH.MULTI_OBJECTIVE"], ["противореч", "диалектик", "развити"]),
    tp("ORG.THEORY", "Теория организаций", "L7", "domain", ["акторы", "роли", "процессы"], ["координация", "власть"], ["организационная структура"], ["ABSTRACTION", "RECONCILIATION"], ["организационные причины"], ["структура и координация"], ["не универсальна"], ["SYS.SOFT_SYSTEMS", "ACTIVITY.THEORY"], ["организац", "роль", "координац"]),
    tp("ACTIVITY.THEORY", "Теория деятельности", "L7", "domain", ["субъект", "цель", "средство"], ["действие", "операция"], ["целенаправленная деятельность"], ["ABSTRACTION", "DECOMPOSITION"], ["цели, действия и средства"], ["деятельностная модель"], ["описательна"], ["SYS.SOFT_SYSTEMS", "ORG.THEORY"], ["деятельн", "субъект", "действ"])
  ];

  var THEORY_BY_ID = Object.create(null);
  THEORIES.forEach(function (t) { THEORY_BY_ID[t.id] = t; });

  var PATTERNS = [
    { id: "FP.STATE.ESTIMATION", label: "Частично наблюдаемая система", categories: ["STATE", "PROPERTY"], requires: ["states"], soft: ["uncertainty", "time"], hard: ["states"], theories: ["MATH.STATE_ESTIMATION", "MATH.STATISTICS", "MATH.DYNAMICAL_SYSTEMS"], operations: ["ESTIMATION", "RECONCILIATION"], question: "Есть ли скрытое состояние и измерения?" },
    { id: "FP.NETWORK.FLOW", label: "Потоки в сети", categories: ["RELATION", "STRUCTURE", "RESOURCE"], requires: ["relations", "flows"], soft: ["constraints", "resources"], hard: ["relations", "flows"], theories: ["MATH.GRAPH_THEORY", "MATH.NETWORK_FLOW", "MATH.LP"], operations: ["OPTIMIZATION", "SIMULATION"], question: "Переносится ли величина по связям?" },
    { id: "FP.CONSTRAINED.ALLOCATION", label: "Ограниченное распределение ресурсов", categories: ["RESOURCE", "CONSTRAINT", "GOAL"], requires: ["resources", "constraints", "objective"], soft: ["relations"], hard: ["resources", "constraints", "objective"], theories: ["MATH.LP", "MATH.MILP", "MATH.OPTIMIZATION"], operations: ["OPTIMIZATION", "DECOMPOSITION"], question: "Что распределяется при ограничениях?" },
    { id: "FP.DYNAMIC.SIMULATION", label: "Динамическая система", categories: ["STATE", "PROCESS", "STRUCTURE"], requires: ["states", "transitions", "time"], soft: ["feedback", "uncertainty"], hard: ["transitions", "time"], theories: ["MATH.DYNAMICAL_SYSTEMS", "MATH.ODE", "MATH.SYSTEM_DYNAMICS"], operations: ["SIMULATION", "INTEGRATION"], question: "Меняется ли состояние по правилу во времени?" },
    { id: "FP.DYNAMIC.OPTIMIZATION", label: "Динамическая оптимизация", categories: ["STATE", "PROCESS", "GOAL"], requires: ["states", "transitions", "time", "objective"], soft: ["constraints"], hard: ["transitions", "time", "objective"], theories: ["MATH.OPTIMIZATION", "MATH.MPC", "MATH.DYNAMICAL_SYSTEMS"], operations: ["OPTIMIZATION", "CONTROL"], question: "Нужно выбрать управление во времени?" },
    { id: "FP.STOCHASTIC.DECISION", label: "Решение при неопределённости", categories: ["STATE", "PROCESS", "GOAL", "CONDITION"], requires: ["uncertainty", "objective"], soft: ["time", "resources"], hard: ["uncertainty", "objective"], theories: ["MATH.STOCHASTIC_OPT", "MATH.PROBABILITY", "MATH.MDP"], operations: ["OPTIMIZATION", "INFERENCE"], question: "Есть ли сценарии и выбор?" },
    { id: "FP.CAUSAL.EXPLANATION", label: "Причинное объяснение", categories: ["MECHANISM", "CONDITION", "EVENT"], requires: ["causality"], soft: ["time"], hard: ["causality"], theories: ["MATH.CAUSAL_DAG", "MATH.SCM", "PHIL.SCIENCE"], operations: ["EXPLANATION", "INFERENCE"], question: "Нужно отделить причину от корреляции?" },
    { id: "FP.MULTI.CRITERIA", label: "Конфликт критериев", categories: ["GOAL", "CONSTRAINT", "FUNCTION"], requires: ["objective"], soft: ["constraints", "resources"], hard: [], theories: ["MATH.MULTI_OBJECTIVE", "MATH.GAME_THEORY", "PHIL.DIALECTICS"], operations: ["OPTIMIZATION", "AGGREGATION"], question: "Есть ли несколько несводимых критериев?" },
    { id: "FP.DISCRETE.EVENT", label: "Дискретные события и переходы", categories: ["EVENT", "PROCESS", "STATE"], requires: ["transitions"], soft: ["time", "resources"], hard: ["transitions"], theories: ["MATH.AUTOMATA", "MATH.PETRI_NET", "MATH.SCHEDULING"], operations: ["SIMULATION", "VERIFICATION"], question: "Состояние меняется событиями?" },
    { id: "FP.FEEDBACK.CONTROL", label: "Контур с обратной связью", categories: ["PROCESS", "STRUCTURE", "GOAL"], requires: ["feedback"], soft: ["transitions", "time"], hard: ["feedback"], theories: ["MATH.CONTROL", "SYS.CYBERNETICS", "MATH.MPC"], operations: ["CONTROL", "ESTIMATION"], question: "Влияет ли выход на вход?" },
    { id: "FP.DEGRADATION.THRESHOLD", label: "Деградация и порог", categories: ["STATE", "PROCESS", "CONSTRAINT"], requires: ["time", "states"], soft: ["thresholds"], hard: ["time"], theories: ["MATH.RELIABILITY", "MATH.DYNAMICAL_SYSTEMS", "SYS.CONSTRAINTS"], operations: ["ESTIMATION", "PREDICTION"], question: "Есть ли накопление и изменение режима?" },
    { id: "FP.GRAPH.STRUCTURE", label: "Графовая структура", categories: ["RELATION", "STRUCTURE"], requires: ["relations"], soft: ["objects", "hierarchy"], hard: ["relations"], theories: ["MATH.GRAPH_THEORY", "MATH.HYPERGRAPH", "MATH.CATEGORY_THEORY"], operations: ["ABSTRACTION", "DECOMPOSITION"], question: "Что с чем связано?" },
    { id: "FP.HIERARCHY", label: "Иерархия и уровни", categories: ["STRUCTURE", "BOUNDARY"], requires: ["hierarchy"], soft: ["relations"], hard: ["hierarchy"], theories: ["MATH.ORDER_THEORY", "SYS.GENERAL_SYSTEMS", "MATH.CATEGORY_THEORY"], operations: ["ABSTRACTION", "AGGREGATION"], question: "Есть ли уровни и уточнение?" },
    { id: "FP.SPATIAL.GEOMETRY", label: "Пространственная структура", categories: ["STRUCTURE", "BOUNDARY"], requires: ["spatial"], soft: ["relations"], hard: ["spatial"], theories: ["MATH.TOPOLOGY", "MATH.METRIC_GEOMETRY", "MATH.DIFFERENTIAL_GEOMETRY"], operations: ["ABSTRACTION", "PROJECTION"], question: "Важна ли геометрия или близость?" },
    { id: "FP.PETRI.PROCESS", label: "Процессы, события и ресурсы", categories: ["PROCESS", "EVENT", "RESOURCE"], requires: ["transitions", "resources"], soft: ["time"], hard: ["transitions", "resources"], theories: ["MATH.PETRI_NET", "MATH.AUTOMATA", "MATH.SCHEDULING"], operations: ["SIMULATION", "VERIFICATION"], question: "Есть ли параллельные процессы и ресурсы?" },
    { id: "FP.QUEUE.CONGESTION", label: "Очереди и перегрузка", categories: ["PROCESS", "RESOURCE", "CONSTRAINT"], requires: ["flows", "resources"], soft: ["time", "uncertainty"], hard: ["flows", "resources"], theories: ["MATH.QUEUEING", "MATH.NETWORK_FLOW", "MATH.STOCHASTIC_PROCESS"], operations: ["SIMULATION", "OPTIMIZATION"], question: "Где накапливается очередь?" }
  ];

  var PATTERN_KEYWORDS = {
    "FP.STATE.ESTIMATION": ["наблюдаем", "телеметр", "оценк состояния", "пропуск", "измерен", "scada", "pmu", "датчик"],
    "FP.NETWORK.FLOW": ["поток", "перегруз", "пропускн", "сетев", "congestion", "баланс мощност"],
    "FP.CONSTRAINED.ALLOCATION": ["распределен", "ресурс", "бюджет", "гибкост", "батаре", "план", "заявк"],
    "FP.DYNAMIC.SIMULATION": ["динамик", "прогноз", "модел", "сценари", "эволюц", "переход"],
    "FP.DYNAMIC.OPTIMIZATION": ["план", "оптимиз", "управлен", "батаре", "горизонт", "режим"],
    "FP.STOCHASTIC.DECISION": ["прогноз", "неопределен", "сценари", "вероятн", "риск", "цен", "случайн", "стохастич", "пропуск", "интервал"],
    "FP.CAUSAL.EXPLANATION": ["причин", "корреляц", "влияет", "механизм", "объясн"],
    "FP.MULTI.CRITERIA": ["баланс", "компромисс", "конфликт", "критери", "одновременно"],
    "FP.DISCRETE.EVENT": ["событи", "переключ", "дискрет", "цикл", "режим"],
    "FP.FEEDBACK.CONTROL": ["обратн", "контур", "управлен", "регулир", "fcr"],
    "FP.DEGRADATION.THRESHOLD": ["деград", "износ", "стар", "отказ", "надежн", "порог"],
    "FP.GRAPH.STRUCTURE": ["граф", "сеть", "тополог", "связ", "зависит"],
    "FP.HIERARCHY": ["иерарх", "уровн", "подсистем", "организац"],
    "FP.SPATIAL.GEOMETRY": ["пространств", "регион", "локал", "геометр", "удалённост"],
    "FP.PETRI.PROCESS": ["процесс", "параллельн", "синхрониз", "ресурс", "операц"],
    "FP.QUEUE.CONGESTION": ["очеред", "задержк", "обслуживан", "подключен"]
  };
  PATTERNS.forEach(function (p) { p.keywords = PATTERN_KEYWORDS[p.id] || []; });

  var PATTERN_BY_ID = Object.create(null);
  PATTERNS.forEach(function (p) { PATTERN_BY_ID[p.id] = p; });

  var FIT_KEYS = [
    { key: "ontological", label: "Онтологическое" }, { key: "structural", label: "Структурное" },
    { key: "dynamic", label: "Динамическое" }, { key: "causal", label: "Причинное" },
    { key: "constraint", label: "Ограничительное" }, { key: "epistemic", label: "Эпистемическое" },
    { key: "computational", label: "Вычислительное" }
  ];

  var STATUS_LADDER = ["POTENTIAL_MATCH", "STRUCTURALLY_MATCHED", "ASSUMPTIONS_CHECKED", "DATA_READY", "MODEL_CONSTRUCTED", "MODEL_VALIDATED", "CONTEXT_VALIDATED"];
  var REGISTRIES = [
    { id: "PRB", label: "PRB Registry", content: "Онтология реальности, 16 категорий, DDD и правила различения." },
    { id: "GRAMMAR", label: "Problem Grammar Registry", content: "Правила построения P = <Sa,Sd,Δ,G,N,C,B,T,E> и проверки типов." },
    { id: "UFKB", label: "UFKB Registry", content: "Теории, паспорта FTP, уровни L0–L7." },
    { id: "PATTERN", label: "Formal Pattern Registry", content: "Структурные сигнатуры и формальные паттерны." },
    { id: "ALIGNMENT", label: "Alignment Registry", content: "Связи PRB ↔ FP ↔ UFKB с оценками и статусами." },
    { id: "OPERATOR", label: "Operator Registry", content: "Композиция, декомпозиция, вывод, идентификация, управление." }
  ];

  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return v == null ? "" : String(v); }
  function low(v) { return str(v).toLowerCase(); }
  function uniq(a) { var seen = Object.create(null), out = []; arr(a).forEach(function (x) { var k = str(x); if (k && !seen[k]) { seen[k] = 1; out.push(k); } }); return out; }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function round(v, d) { var p = Math.pow(10, d == null ? 3 : d); return Math.round(num(v, 0) * p) / p; }
  function groupOf(sig, key) { return arr(sig && sig.groups).filter(function (g) { return g.key === key; })[0] || { key: key, present: false, strength: 0 }; }
  function has(sig, key) { var g = groupOf(sig, key); return !!g.present && num(g.strength, 0) >= 0.2; }

  function alignPattern(problem, signature, pattern, opts) {
    opts = opts || {};
    var hard = arr(pattern.hard), missing = [];
    hard.forEach(function (key) { if (!has(signature, key)) missing.push(key); });
    var blockers = missing.map(function (key) { return { code: "U-MISSING-" + key.toUpperCase(), key: key, message: "Паттерн требует «" + key + "», но сигнатура этого не подтверждает." }; });
    if (signature.observability === "UNKNOWN" && pattern.id === "FP.STATE.ESTIMATION") {
      blockers.push({ code: "U-OBSERVABILITY", key: "observability", message: "Наблюдаемость неизвестна: оценка состояния не может считаться проверенной." });
    }
    var text = low(problem.text || "");
    var kw = arr(pattern.keywords).filter(function (w) { return text.indexOf(low(w)) >= 0; });
    var semantic = arr(pattern.keywords).length ? Math.min(1, kw.length / Math.max(1, Math.ceil(arr(pattern.keywords).length * 0.35))) : 0.35;
    var structural = (hard.length ? (hard.length - missing.length) / hard.length : 0.5) * 0.75 + semantic * 0.25;
    var matches = arr(pattern.requires).filter(function (key) { return has(signature, key); }).length;
    var required = arr(pattern.requires).length || 1;
    var ontCats = arr(pattern.categories);
    var cats = arr(problem.categories);
    var ont = (ontCats.length ? ontCats.filter(function (c) { return cats.indexOf(c) >= 0; }).length / ontCats.length : 0.5) * 0.6 + semantic * 0.4;
    var dyn = pattern.requires.indexOf("transitions") >= 0 || pattern.requires.indexOf("time") >= 0 ? (has(signature, "transitions") || has(signature, "time") ? 0.8 : 0.2) : 0.6;
    var causal = pattern.requires.indexOf("causality") >= 0 ? (has(signature, "causality") ? 0.8 : 0.1) : 0.6;
    var constraint = pattern.requires.indexOf("constraints") >= 0 ? (has(signature, "constraints") ? 0.8 : 0.2) : 0.6;
    var evidence = arr(problem.components && problem.components.evidence && problem.components.evidence.value).length ? 0.7 : (problem.components && problem.components.evidence && problem.components.evidence.status !== "UNKNOWN" ? 0.5 : 0.25);
    var computational = has(signature, "resources") && has(signature, "transitions") ? 0.55 : 0.65;
    var fits = { ontological: round(ont), structural: round(structural), dynamic: round(dyn), causal: round(causal),
      constraint: round(constraint), epistemic: round(evidence), computational: round(computational) };
    var weights = opts.weights || { ontological: 0.2, structural: 0.25, dynamic: 0.15, causal: 0.12, constraint: 0.1, epistemic: 0.1, computational: 0.08 };
    var score = 0, wsum = 0;
    FIT_KEYS.forEach(function (k) { score += num(fits[k.key], 0) * num(weights[k.key], 0); wsum += num(weights[k.key], 0); });
    score = round(wsum ? score / wsum : 0);
    var status = blockers.length ? "INCOMPATIBLE" : (score >= 0.68 && structural >= 0.65 ? "STRUCTURALLY_MATCHED" : "POTENTIAL_MATCH");
    return {
      schema: "u3ve.ufkb-alignment/1.0", id: "FA." + problem.id + "." + pattern.id,
      patternId: pattern.id, patternLabel: pattern.label, question: pattern.question,
      theories: arr(pattern.theories), theoryLabels: arr(pattern.theories).map(function (id) { return THEORY_BY_ID[id] ? THEORY_BY_ID[id].name : id; }),
      operations: arr(pattern.operations), fits: fits, score: score,
      required: arr(pattern.requires), matched: matches, requiredCount: required,
      blockers: blockers, missing: missing, assumptions: uniq(arr(pattern.assumptions).concat(
        arr(pattern.theories).reduce(function (a, id) { return a.concat(arr((THEORY_BY_ID[id] || {}).structuralAssumptions)); }, []))).slice(0, 8),
      status: status, verdict: blockers.length ? "INCOMPATIBLE" : (score >= 0.5 ? "CANDIDATE" : "WEAK"),
      explanation: [
        "Структурное совпадение: " + matches + "/" + required + " признаков.",
        blockers.length ? "Жёсткие предпосылки не выполнены: " + blockers.map(function (b) { return b.key; }).join(", ") + "." : "Жёсткие предпосылки выполнены.",
        "Оценка — профиль семи критериев, не доказательство применимости."
      ],
      notProof: true
    };
  }

  function align(problem, signature, opts) {
    var candidates = PATTERNS.map(function (p) { return alignPattern(problem, signature, p, opts); })
      .sort(function (a, b) { return b.score - a.score || a.patternId.localeCompare(b.patternId); });
    var compatible = candidates.filter(function (c) { return c.status !== "INCOMPATIBLE"; });
    return {
      schema: "u3ve.ufkb-alignment/1.0", problemId: problem.id, candidates: candidates,
      selected: compatible.slice(0, 3), blocked: candidates.filter(function (c) { return c.status === "INCOMPATIBLE"; }),
      statusLadder: STATUS_LADDER.slice(),
      caveat: "POTENTIAL_MATCH ≠ модель построена; STRUCTURALLY_MATCHED ≠ данные готовы."
    };
  }

  function compose(alignment, problem, signature) {
    var picks = arr(alignment.selected).filter(function (c) { return c.status !== "INCOMPATIBLE"; }).slice(0, 4);
    var seen = Object.create(null), models = [];
    picks.forEach(function (c) {
      var family = (PATTERN_BY_ID[c.patternId] && PATTERN_BY_ID[c.patternId].id) || c.patternId;
      if (seen[family]) return;
      seen[family] = 1;
      models.push({ id: "M" + (models.length + 1), patternId: c.patternId, label: c.patternLabel,
        theories: c.theories, operations: c.operations, score: c.score, status: c.status });
    });
    var conflicts = [];
    if (models.length > 1) {
      var dynamic = models.some(function (m) { return /DYNAMIC|CONTROL|MPC/.test(m.patternId); });
      var staticOnly = models.length === 1 && !dynamic;
      if (dynamic && !has(signature, "time")) conflicts.push({ code: "C-TIME", message: "Динамическая модель выбрана без подтверждённого времени." });
      if (staticOnly && has(signature, "time")) conflicts.push({ code: "C-STATIC", message: "Есть временная структура, но модель только статическая." });
    }
    return {
      schema: "u3ve.ufkb-composition/1.0", models: models, conflicts: conflicts,
      status: models.length ? "COMPOSITION_PROPOSED" : "NO_MODEL",
      caveat: "Композиция — гипотеза ансамбля; переменные, единицы, горизонты и данные ещё не согласованы."
    };
  }

  function assumptionsFor(patternId) { return arr((PATTERN_BY_ID[patternId] || {}).assumptions); }
  function theory(id) { return THEORY_BY_ID[id] || null; }

  PS.UFKB = {
    VERSION: VERSION, LEVELS: LEVELS, PRIMITIVES: PRIMITIVES, OPERATORS: OPERATORS,
    THEORIES: THEORIES, THEORY_BY_ID: THEORY_BY_ID, PATTERNS: PATTERNS, PATTERN_BY_ID: PATTERN_BY_ID,
    FIT_KEYS: FIT_KEYS, STATUS_LADDER: STATUS_LADDER, REGISTRIES: REGISTRIES,
    align: align, alignPattern: alignPattern, compose: compose, assumptionsFor: assumptionsFor,
    theory: theory, has: has, groupOf: groupOf, round: round
  };
})(typeof window !== "undefined" ? window : globalThis);

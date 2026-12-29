/* Справка UOEE: темы по элементам интерфейса (ru/en). */
(function () {
  "use strict";
  const topics = {
    "shell.import": {
      title_ru: "Импорт источника", title_en: "Import a source",
      body_ru: "Открывает мастер импорта. Поддерживаются RDF/OWL, DTDL, JSON Schema, CSV, XLSX, ZIP, CIM, INTEGRACT и профиль uoee.custom. Каждый импорт сохраняет исходник в архив и пишет цепочку происхождения.",
      body_en: "Opens the import wizard. RDF/OWL, DTDL, JSON Schema, CSV, XLSX, ZIP, CIM, INTEGRACT and uoee.custom are supported. Every import archives the source and writes a provenance chain.",
    },
    "shell.undo": {
      title_ru: "Откат операции", title_en: "Undo operation",
      body_ru: "Откат применяет обратный changeset и удаляет созданную операцией ревизию. Состояние операции становится ROLLED_BACK.",
      body_en: "Undo applies the inverse changeset and removes the revision created by the operation. The state becomes ROLLED_BACK.",
    },
    "shell.language": {
      title_ru: "Язык интерфейса", title_en: "UI language",
      body_ru: "Переключает русский и английский. Все подписи берутся из словаря, поэтому переключение мгновенное и не теряет состояние.",
      body_en: "Switches Russian and English. All labels come from a dictionary, so switching is instant and keeps state.",
    },
    "library": {
      title_ru: "Библиотека онтологий", title_en: "Ontology library",
      body_ru: "Каталог реальных публичных онтологий: W3C (PROV-O, SKOS, ORG, DCAT, SOSA/SSN, OWL-Time, WGS84), GIST, BFO 2020, IAO, SAREF и SAREF4BLDG, schema.org, GeoNames, QUDT, эталон Palantir-style. Seed-набор уже в поставке и ставится офлайн; OBI, ENVO, DOID, GO и ChEBI качаются по запросу с проверкой sha256. Установка идёт тем же конвейером §7 в отдельный workspace «Библиотека онтологий», поэтому модели сразу видны в каталоге, открываются в графе и получают ревизию, провенанс и отчёт о потерях.",
      body_en: "Catalog of real public ontologies: W3C (PROV-O, SKOS, ORG, DCAT, SOSA/SSN, OWL-Time, WGS84), GIST, BFO 2020, IAO, SAREF and SAREF4BLDG, schema.org, GeoNames, QUDT and the Palantir-style reference shape. The seed set ships with the product and installs offline; OBI, ENVO, DOID, GO and ChEBI are downloaded on demand with sha256 verification. Installation uses the same §7 pipeline into a dedicated Ontology library workspace, so models appear in the catalog at once, open in the graph and get a revision, provenance and loss report.",
    },
    "catalog": {
      title_ru: "Каталог", title_en: "Catalog",
      body_ru: "Показывает модели, источники, ревизии и артефакты модулей. Отсюда можно открыть модель в графе или паспорт элемента.",
      body_en: "Shows models, sources, revisions and module artifacts. Open a model in the graph or an entity passport from here.",
    },
    "import": {
      title_ru: "Мастер импорта", title_en: "Import wizard",
      body_ru: "Шаги: файл → профиль → проверка → импорт. Диагностика и отчёт о потерях показываются до применения, чтобы агент видел цену решения.",
      body_en: "Steps: file → profile → inspection → import. Diagnostics and the loss report appear before applying so the cost is visible.",
    },
    "wb": {
      title_ru: "Рабочая область графа", title_en: "Graph workbench",
      body_ru: "11 режимов: граф, таблица, дерево, матрица, карта, хронология, diff, песочница, паспорт, конфликты, аудит. Инструменты выделения: одиночное, множественное, рамка, лассо.",
      body_en: "11 modes: graph, table, tree, matrix, map, timeline, diff, sandbox, passport, conflicts, audit. Selection tools: single, multi, rect, lasso.",
    },
    "pp": {
      title_ru: "Паспорт элемента", title_en: "Entity passport",
      body_ru: "Семь блоков: идентичность, payload, связи, происхождение, валидация, сопоставление, флаги. Здесь видно, откуда пришёл элемент и что от него зависит.",
      body_en: "Seven blocks: identity, payload, relations, provenance, validation, mapping, flags. See where the element came from and what depends on it.",
    },
    "ex": {
      title_ru: "Извлечение", title_en: "Extraction",
      body_ru: "24 предиката выделения, 8 замыканий, 4 уровня сохранности (G0–G3) и 5 политик границ. Предпросмотр показывает 7 счётчиков и 8 пунктов влияния.",
      body_en: "24 selection predicates, 8 closures, 4 guarantee levels (G0–G3) and 5 boundary policies. Preview shows 7 counters and 8 impact items.",
    },
    "guarantee": {
      title_ru: "Уровни сохранности", title_en: "Guarantee levels",
      body_ru: "G0 — без гарантий, G1 — структурная замкнутость (0 висячих), G2 — доказанная локальность, G3 — эквивалентность контрольных запросов. Понижение уровня всегда видно в диагностике.",
      body_en: "G0 — no guarantees, G1 — structural closure (0 dangling), G2 — proven locality, G3 — control-query equivalence. Any downgrade is visible in diagnostics.",
    },
    "locality": {
      title_ru: "⊥-локальность", title_en: "Bot-locality",
      body_ru: "Аксиома локальна, если после замены символов вне сигнатуры на ⊥ она становится тавтологией. Модуль строится до фиксированной точки.",
      body_en: "An axiom is local when replacing symbols outside the signature with ⊥ makes it a tautology. The module is built to a fixed point.",
    },
    "map": {
      title_ru: "Сопоставление", title_en: "Matching",
      body_ru: "Каскад S1–S8: identity_key, native_id, точная подпись, нечёткая подпись, синонимы, окружение, лексика, подсказка ИИ. Конфликты решаются явно: A, B, оба, вручную, разделить, новый.",
      body_en: "Cascade S1–S8: identity_key, native_id, exact label, fuzzy label, synonyms, neighbourhood, lexical, AI hint. Conflicts are resolved explicitly: A, B, both, manual, split, new.",
    },
    "cmp": {
      title_ru: "Композиция", title_en: "Composition",
      body_ru: "Пять режимов: union, intersection, overlay, priority, sandbox. Песочница возвращает 10 артефактов и 8 оценок, не меняя продакшн-модель.",
      body_en: "Five modes: union, intersection, overlay, priority, sandbox. The sandbox returns 10 artifacts and 8 scores without touching production.",
    },
    "val": {
      title_ru: "Валидация", title_en: "Validation",
      body_ru: "Четыре механизма (native, structural, logical, query), уровни L0–L11 и 10 лабораторий. Находки несут код, уровень и элемент.",
      body_en: "Four mechanisms (native, structural, logical, query), levels L0–L11 and 10 labs. Findings carry a code, level and element.",
    },
    "diff": {
      title_ru: "Семантическое сравнение", title_en: "Semantic diff",
      body_ru: "12 видов изменений, включая переименование, перенос, слияние и разделение. Восемь оценок: полнота, точность, recall, структурное и семантическое согласие, происхождение, конфликтность, доказательность.",
      body_en: "12 change types, including rename, move, merge and split. Eight scores: completeness, precision, recall, structural and semantic agreement, provenance, conflict rate, evidence.",
    },
    "ai": {
      title_ru: "ИИ-ассистент", title_en: "AI assistant",
      body_ru: "Восемь функций: нормализация, резюме, поиск конфликтов, подсказки сопоставления, гипотезы, семантический поиск, объяснение, генерация тестов. Мутирующие функции требуют подтверждения.",
      body_en: "Eight functions: normalize, summarize, detect conflicts, suggest matches, hypotheses, semantic search, explain, generate tests. Mutating functions require approval.",
    },
    "tl": {
      title_ru: "Журнал операций", title_en: "Operations timeline",
      body_ru: "Каждая операция обратима: changeset хранит до/после. Откат и повтор не теряют происхождение.",
      body_en: "Every operation is reversible: the changeset stores before/after. Undo and redo keep provenance.",
    },
    "export": {
      title_ru: "Экспорт и контроль целостности", title_en: "Export and integrity check",
      body_ru: "Выгрузка ревизии в один из 16 форматов: RDF (Turtle, N-Triples, N-Quads, TriG, JSON-LD, RDF/XML), OWL RDF/XML, OWL Functional, DTDL v3, JSON Schema 2020-12, CSV, XLSX, ZIP-пакет, CIM IEC 61970, INTEGRACT v9, uoee.custom. Рядом показываются размер, SHA-256 и отчёт о потерях. CSV и XLSX содержат таблицу элементов (код, название, тип, родитель) и читаются обратно импортёром; ZIP — настоящий архив с model.ttl, model.jsonld, elements.csv, manifest.json и README; CIM — CIM/XML с mRID; INTEGRACT — самостоятельный HTML с встроенным DATA. RDF-синтаксисы дополнительно проверяются на изоморфизм round-trip.",
      body_en: "Exports a revision into one of 16 formats: RDF (Turtle, N-Triples, N-Quads, TriG, JSON-LD, RDF/XML), OWL RDF/XML, OWL Functional, DTDL v3, JSON Schema 2020-12, CSV, XLSX, ZIP bundle, CIM IEC 61970, INTEGRACT v9, uoee.custom. Size, SHA-256 and the loss report sit next to it. CSV and XLSX carry an element table (code, name, type, parent) that the importer reads back; ZIP is a real archive with model.ttl, model.jsonld, elements.csv, manifest.json and README; CIM is CIM/XML with mRID; INTEGRACT is a standalone HTML with embedded DATA. RDF syntaxes are additionally checked for round-trip isomorphism.",
    },
    "set": {
      title_ru: "Настройки", title_en: "Settings",
      body_ru: "Лимиты парсера, профили, тема, язык, подсказки. Здесь же проверка готовности DoD.",
      body_en: "Parser limits, profiles, theme, language, hints. Definition-of-done checks live here too.",
    },
    "hp": {
      title_ru: "Справка", title_en: "Help",
      body_ru: "Темы справки привязаны к элементам интерфейса. Поиск по темам понимает русский и латиницу.",
      body_en: "Help topics are bound to UI elements. Topic search understands Russian and Latin script.",
    },
    "provenance": {
      title_ru: "Происхождение", title_en: "Provenance",
      body_ru: "Цепочка: элемент → файл → native_id → ревизия → операция. Хеши связаны, подмена ломает проверку.",
      body_en: "Chain: element → file → native_id → revision → operation. Hashes are linked; tampering breaks verification.",
    },
    "loss": {
      title_ru: "Отчёт о потерях", title_en: "Loss report",
      body_ru: "Перечисляет всё, что не переносится: исключённые символы, понижение уровня гарантии, бинарное содержимое. Без отчёта операция не применяется.",
      body_en: "Lists everything not carried over: excluded symbols, guarantee downgrade, binary content. No apply without a report.",
    },
  };
  function elementTopic(id) {
    const parts = String(id || "").split(".");
    const screen = parts[0] === "ui" ? parts[1] : parts[0];
    const base = topics[id] || topics[ALIASES[screen]] || topics["hp"];
    return base || null;
  }
  function get(id) {
    const base = elementTopic(id);
    if (!base) { return null; }
    const element = window.UOEE && window.UOEE.element ? window.UOEE.element(id) : null;
    const act = element && element.act;
    const detail = act && window.ACT_HELP ? window.ACT_HELP[act] : null;
    const lang = window.I18N && window.I18N.state ? window.I18N.state.lang : "ru";
    if (!detail) { return base; }
    return {
      title_ru: detail.ru + " — " + base.title_ru,
      title_en: detail.en + " — " + base.title_en,
      body_ru: detail.help_ru + " " + base.body_ru,
      body_en: detail.help_en + " " + base.body_en,
      lang: lang,
    };
  }
  function search(query) {
    const needle = String(query || "").toLowerCase();
    return Object.keys(topics).filter(function (id) {
      const topic = topics[id];
      return (id + " " + topic.title_ru + " " + topic.title_en).toLowerCase().indexOf(needle) >= 0;
    });
  }
  function render(id, lang) {
    const topic = get(id);
    const title = lang === "en" ? topic.title_en : topic.title_ru;
    const body = lang === "en" ? topic.body_en : topic.body_ru;
    return { title: title, body: body };
  }

  const ALIASES = {
    dashboard: "wb", graph: "wb", element: "pp", extraction: "ex", validation: "val",
    matching: "map", composition: "cmp", diff: "diff", ai: "ai", export: "export",
    ops: "tl", settings: "set", catalog: "catalog", import: "import", shell: "hp",
    dash: "wb", exp: "export",
  };
  const EXAMPLES = {
    wb: "SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10",
    import: "SELECT ?s WHERE { ?s a ?type } LIMIT 20",
    val: "SELECT ?s WHERE { ?s ?p ?o } LIMIT 5",
    map: "SELECT ?s ?o WHERE { ?s ?p ?o } LIMIT 5",
    diff: "SELECT ?s WHERE { ?s ?p ?o } LIMIT 5",
    ex: "SELECT ?s WHERE { ?s ?p ?o } LIMIT 5",
  };
  function topic(id) {
    const parts = String(id || "").split(".");
    const screen = parts[0] === "ui" ? parts[1] : parts[0];
    const key = topics[id] ? id : (ALIASES[screen] || "hp");
    const entry = topics[key] || topics["hp"];
    if (!entry) { return null; }
    const lang = window.I18N && window.I18N.state ? window.I18N.state.lang : "ru";
    return {
      title: lang === "en" ? entry.title_en : entry.title_ru,
      body: lang === "en" ? entry.body_en : entry.body_ru,
      example: EXAMPLES[key] || null,
    };
  }
  window.HELP = { topics: topics, get: get, search: search, render: render, topic: topic };
})();

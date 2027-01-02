# ТЗ · четыре контракта цифрового двойника фирмы

Версия: 1.0. Статус: исполняемая спецификация. Область: `assets/basis/`.

## 0. Зачем это

До этих контрактов корзина была набором экземпляров с сильной аналитикой, но без явного ответа на вопросы:

- что такое общий базис, в котором описаны узлы Атласа;
- что значит «взвешенный базис», если восемь осей нельзя сворачивать;
- где живёт фирма как целое, а не только её отдельные проблемы;
- какие проблемы можно соединить в одну модель, а какие могут только сосуществовать.

Четыре контракта закрывают эти вопросы и не подменяют друг друга.

## 1. `u3ve.basis.general/1.0`

Модуль: `assets/basis/basis-general.js`.

Общий базис — это версионированный объект с двумя сторонами.

### Левая сторона

`left.schema = "u3ve.basis.general.left/1.0"`.

Содержит:

- `dimensions` — D1…D8 и X1…X2;
- `categories16` — 16 категорий;
- `problemFormula` — B, x, V, S_a, S_n/S_g, Δ, M, I, T, E;
- `wellPosedness` — корректная, недоопределённая, некорректно типизированная, wicked;
- `typingRules` и `executableTypingRules`;
- `distinctions` — объект/проблема, состояние/процесс, причина/условие и т.д.;
- `ddd` — TENSION…TRANSFORMATION;
- `uncertaintyKinds`, `timeScales`, `features`, `unknownPolicy`.

### Правая сторона

`right.schema = "u3ve.basis.general.right/1.0"`.

Содержит:

- `families` — семейства UFKB;
- `theories` — 70 теорий с `requires`, `provides`, `assumptions`, `limitations`;
- `patterns` — 27 формальных паттернов;
- `alignment`, `fitCriteria`, `hardIncompatibilities`, `statusLadder`.

### Инварианты

- `schema = "u3ve.basis.general/1.0"`;
- все D1…D8, X1, X2 присутствуют;
- ID теорий и паттернов уникальны;
- `digest` — FNV-1a 64 по каноническому JSON без самого `digest`;
- общий базис не содержит экземпляров предприятия.

### API

- `BasisGeneral.build(registry, {now})`;
- `BasisGeneral.validate(general)`;
- `BasisGeneral.summary(general)`;
- `BasisGeneral.index(general)`;
- `BasisGeneral.toMarkdown(general)`.

## 2. `u3ve.basis.weights/1.0`

Модуль: `assets/basis/basis-weights.js`.

### Главный запрет

Контракт не содержит `score`, `weight` или любого другого свёрнутого балла. Восемь осей остаются раздельными.

### Состав

- `members[]`:
  - `id`, `nodeId`, `title`, `status`;
  - `vector` — восемь значений 0…5 или `null`;
  - `normalized` — восемь значений 0…1 или `null`;
  - `known`, `missing`.
- `aggregate` — по каждой оси:
  - `known`, `unknown`, `sum`, `mean`, `min`, `max`, `coverage`.
- `policy`:
  - `collapse: false`;
  - `missing: "exclude-from-axis-aggregate"`;
  - `scale: {min:0, max:5}`;
  - `axes` — восемь имён.

### Пара каналов

`BasisWeights.edgeChannels(weights, aId, bId)` возвращает по каждой оси:

- `known`;
- `a`, `b`;
- `min`, `mean`, `max`, `delta`.

Это не скаляр: агрегат получает `edge.channels`, а не `edge.score`.

`BasisWeights.groupProfile(weights, "block" | "layer")` строит профиль по блокам/слоям:
для каждой оси — `known`, `unknown`, `sum`, `mean`, `coverage`, `collapse:false`.
Агрегат кладёт результат в `aggregate.weighted.byBlock` и `aggregate.weighted.byLayer`.

### API

- `BasisWeights.build(basket, {statuses, instanceIds})`;
- `BasisWeights.validate(weights)`;
- `BasisWeights.member(weights, id)`;
- `BasisWeights.vectorFor(weights, id)`;
- `BasisWeights.edgeChannels(weights, aId, bId)`;
- `BasisWeights.summary(weights)`;
- `BasisWeights.toMarkdown(weights)`.

### Интеграция

`BasisAggregate.analyze()`:

- строит веса, если модуль загружен;
- кладёт полный контракт в `aggregate.weights`;
- добавляет `channels` в каждое ребро графа;
- включает `weights` в дайджест агрегата;
- `BasisAggregate.summary()` отдаёт `weights` с `collapse:false`.

## 3. `u3ve.eprp.selected-position/1.0`

Модуль: `assets/basis/basis-discovery.js`, функции `selectedPosition()` и `selectedPositions()`.

Позиция в общем базисе (`instance.positioning`) не перезаписывается. Выбранная позиция — отдельный вычисляемый объект:

- `status`: `inside` / `boundary` / `outside` / `unknown`;
- `selected.ids`, `selected.count`, `selected.policy`;
- `match.nearest` и четыре отдельных коэффициента: `features`, `dims`, `theories`, `patterns`;
- `distance` — четыре отдельных расстояния, не одно;
- `coverage.dims`, `coverage.theories`, `coverage.features` — покрытые, пропущенные, всего, доля;
- `reasons`;
- `provenance`.

`selectedPosition()` использует `C.selectEnsemble()` и не меняет корзину.

## 4. `u3ve.basis.composition/1.0`

Модуль: `assets/basis/basis-composition.js`.

### Правило

Пара проблем становится кандидатом в одну модель только если:

1. есть типизированная сильная связь:
   `DEPENDS_ON`, `CAUSES`, `CONSTRAINS`, `FEEDBACK_TO`;
2. нет `CONFLICTS_WITH`;
3. нет конфликта единиц или направлений по общим символам портов;
4. обе проблемы `MR-2+` и `modelable !== false`; иначе пара блокируется с `below-MR-2` / `not-modelable`, а не выдаётся за модель.

Слабая связь (`SIMILAR_TO`, `CO_OCCURS`, `SHARES_CONTEXT`) или её отсутствие означает только сосуществование.

### Выход

- `members[]` — выбранные проблемы с векторами весов;
- `components[]`:
  - `status: "candidate-model"`;
  - `members` — минимум два;
  - `edges` — сильные связи;
  - `proof: "structural-only"`;
  - `note` — явное предупреждение, что это не математическое доказательство совместности;
- `standalone[]` — одиночные проблемы;
- `pairs[]` — все пары со статусом `composable` / `coexist` / `conflict` / `blocked`;
- `coexist[]`, `conflicts[]`, `blocked[]`;
- `summary`;
- `digest`.

### API

- `BasisComposition.build(basket, {policy, weights})`;
- `BasisComposition.validate(composition)`;
- `BasisComposition.summary(composition)`;
- `BasisComposition.toMarkdown(composition)`.

## 4a. `u3ve.model.candidate/1.0`

`BasisCandidate.build()` — узкий мост от структурной композиции к моделированию. Он не строит модель и не вызывает `eval`.

Кандидат содержит:

- `members[]`: id, nodeId, block, layer, MR, modelable, веса, порты, требования, вопросы, блокеры;
- `edges[]`: сильные связи внутри компонента;
- `ports`: входы, выходы, параметры и конфликты;
- `requirements[]`, `questions[]`;
- `blockers[]` из инженерных гейтов;
- `modelDrafts[]` — черновой `solverText` по каждому члену, с явной пометкой «уравнения не построены»;
- `proof: "structural-only"`.

`BasisCandidate.validate()` запрещает кандидата без двух членов и без `structural-only`. `BasisCandidate.summary()` и `toMarkdown()` — для отчёта; `BasisExport.exportCandidates` / `exportCandidatesMarkdown` — для файла.

## 4b. `u3ve.model.topology/1.0`

Модуль: `assets/basis/basis-topology.js`.

Двойник фирмы — не одна модель, а карта локальных моделей. Топология собирает эту карту из композиции и кандидатов и **не строит уравнения**, не вызывает Solver и не меняет корзину.

### Состав

- `identity` — `topologyId`, `twinId`, дайджесты корзины, композиции, кандидатов и двойника;
- `models[]` — единицы моделей:
  - `id`, `candidateId`, `status: "candidate"`, `proof: "structural-only"`;
  - `members[]` — проблемы корзины;
  - `atlasNodeIds[]` — трассировка к узлам Атласа;
  - `requirementIds[]` — трассировка к требованиям ТЗ;
  - `mr`, `modelable`, `times[]`;
  - `ports` — входы, выходы, параметры, конфликты;
  - `digest`;
- `interfaces[]` — явные пары портов:
  - `fromModelId`, `toModelId`, `fromPort`, `toPort`, `symbol`;
  - `unit`, `scale`, `direction`;
  - `status: "compatible" | "conflict"`;
  - `adapter` — только явный адаптер, никакого молчаливого пересчёта;
  - `relationIds[]`;
- `edges[]` — связи между моделями:
  - `type`, `mode: "coupling" | "hierarchy" | "influence" | "portfolio" | "conflict"`;
  - `status: "active" | "blocked" | "conflict" | "portfolio" | "influence"`;
  - `relationIds[]`, `interfaceIds[]`, `reasons[]`;
- `hierarchy[]` — `PART_OF` / `REALIZES` как отдельный слой: `childModelId → parentModelId`;
- `portfolio[]` — слабые связи, которые дают только сравнение сценариев;
- `groups[]` — `coupled` / `hierarchical` группы:
  - `modelIds[]`, `edgeIds[]`, `interfaceIds[]`;
  - `status: "coupled" | "blocked" | "conflict"`;
  - `atlasNodeIds[]`, `requirementIds[]`, `blockers[]`;
- `standaloneModels[]` — модели без групповой связи;
- `unmodeled[]` — выбранные проблемы, не вошедшие в модель, с причиной `below-MR-2`, `not-modelable` или `no-strong-relation`;
- `conflicts[]` — конфликты единиц, масштаба и направления;
- `gaps[]` — `E-INTERFACE-MISSING`, `E-UNIT`, `E-SCALE`, `E-DIRECTION`, `E-TIME`, `E-FEEDBACK-TIME`, `E-REQUIREMENT-TRACE`, `E-ATLAS-TRACE`, `E-UNMODELED`;
- `plan` — `assemble`, `blocked`, `compare`, `standaloneModels`, `unmodeled`;
- `provenance`, `digest`.

### Инварианты

1. Единица модели строится только из `candidate-model`; `proof` всегда `structural-only`.
2. У каждой модели есть хотя бы один `atlasNodeIds`; отсутствие требования ТЗ — это `E-REQUIREMENT-TRACE`, а не тихая потеря.
3. Интерфейс совместим только при совпадении символа, единицы, масштаба и противоположных направлений. Иное — `conflict`; пересчёт единиц только через явный `adapter`.
4. `active`-ребро обязано иметь хотя бы один интерфейс; иначе оно `blocked` и даёт `E-INTERFACE-MISSING`.
5. `PART_OF` и `REALIZES` больше не склеивают проблемы в одного кандидата: это иерархия моделей, а не одна модель.
6. Слабые связи (`SIMILAR_TO`, `CO_OCCURS`, `SHARES_CONTEXT`) дают только `portfolio`, не группу и не совместное уравнение.
7. Группа — это разбиение: одна модель не может входить в две группы; одиночные модели остаются в `standaloneModels`.
8. `blocked`/`conflict` группа не попадает в `plan.assemble`; она остаётся видимой, но не выдаётся за готовую модель.
9. Дайджест топологии не включает производный `summary`; изменение `summary` не маскирует изменение источников.
10. `validate()` проверяет схему, уникальность моделей, трассировку, интерфейсы, рёбра, разбиение групп и дайджест.

### API

- `BasisTopology.build(basket, opts)` — `opts.composition`, `opts.candidates`, `opts.twin`, `opts.now`;
- `BasisTopology.validate(topology)`;
- `BasisTopology.summary(topology)`;
- `BasisTopology.toMarkdown(topology)`.

### Границы

Топология — **не** импорт в Стенд и **не** handoff в Solver. Она только фиксирует, какие модели существуют, как они связаны, где интерфейс совместим и где агрегация запрещена. Следующий слой — `Stand bundle` и групповой Solver handoff.

## 4c. `u3ve.model.bundle/1.0`

Модуль: `assets/basis/basis-bundle.js`.

Bundle — манифест для Стенда. Он собирает топологию, модели-единицы, интерфейсы, группы и черновики, но **не содержит уравнений**.

### Состав

- `identity` — `bundleId`, `topologyId`, `twinId`, источник;
- `models[]`:
  - `id`, `candidateId`, `status: "draft"`;
  - `proof: "structural-only"`, `equations: "not-built"`;
  - `members[]`, `atlasNodeIds[]`, `requirementIds[]`;
  - `mr`, `modelable`, `ports`;
  - `drafts[]` — текстовые заготовки из кандидата, не bank;
- `interfaces[]`, `edges[]`, `hierarchy[]`, `portfolio[]`, `groups[]`;
- `standaloneModels[]`, `unmodeled[]`, `conflicts[]`, `gaps[]`, `plan`;
- `provenance`, `digest`, `summary`.

### Инварианты

1. Каждая модель имеет `status: "draft"` и `equations: "not-built"`.
2. `drafts[]` — только черновики; bundle не выдаёт их за уравнения.
3. Трассировка к Атласу и требованиям ТЗ сохраняется.
4. Группы — разбиение; модель не может быть в двух группах.
5. `blocked`/`conflict` группы остаются видимыми, но не становятся «готовой моделью».
6. `validate()` запрещает модель с `proof !== "structural-only"` или `equations !== "not-built"`.
7. Дайджест не включает производный `summary`.

### API

- `BasisBundle.build(basket, opts)`;
- `BasisBundle.validate(bundle)`;
- `BasisBundle.summary(bundle)`;
- `BasisBundle.toMarkdown(bundle)`;
- `BasisExport.exportBundle` / `exportBundleMarkdown`;
- `BasisExport.exportTopology` / `exportTopologyMarkdown`.

### UI

Вкладка «Топология» показывает модели, интерфейсы, группы, пробелы и план, а также экспорт топологии и bundle. Это ещё не импорт в Стенд: Стенд получит bundle отдельным слоем.

## 4d. Приём bundle в Стенде

Модуль: `assets/application/stand-bundle.js`.

Стенд читает `u3ve.model.bundle/1.0` и показывает карту моделей, а не один bank.

### API

- `StandBundle.parse(text)` — JSON → проверенный bundle;
- `StandBundle.ingest(bundle)` — проверка через `BasisBundle.validate`;
- `StandBundle.read()` / `save()` / `clear()` — localStorage `u3ve.stand.bundle`;
- `StandBundle.summary(bundle)`;
- `StandBundle.models(bundle)` / `model()` / `group()` / `groupsFor()`;
- `StandBundle.draft(model, memberId)`;
- `StandBundle.solverMeta(bundle, model, draft)`.

### UI

Вкладка `Bundle` в `index.html`:

- загрузка JSON-файла;
- таблица моделей: MR, узлы, требования, черновики, группа;
- карточки групп;
- модальное окно черновика;
- отправка **одного черновика** в Solver.

### Инварианты

1. Bundle без `u3ve.model.bundle/1.0` отклоняется.
2. Стенд не строит уравнения из черновика.
3. Один черновик — один вход в Solver; модель из нескольких членов не склеивается автоматически.
4. `solverMeta` несёт `bundleId`, `topologyId`, `twinId`, `groupId`, `modelId`, `candidateId`, `memberId`, `atlasNodeIds`, `requirementIds`.
5. Handoff идёт от страницы `index` с действием `send-to-solver`; `stand-bundle` как page/action запрещён закрытым реестром.
6. Bundle сохраняется в `u3ve.stand.bundle` и переживает перезагрузку.
7. Возврат Solver идёт действием `return-to-stand`; отчёт `u3ve.solver.report/1.0` хранится в `u3ve.handoff.evidence` и переносится в `u3ve.stand.evidence`.
8. Evidence привязывается к `bundleId + modelId + memberId`, содержит вердикт и digest сертификата, но не меняет модель и не строит уравнения.
9. `BasisTwin` индексирует evidence по экземпляру и отдаёт `u3ve.firm.twin.evidence/1.0`; это индекс, а не повышение MR.
10. `u3ve.model.assembly/1.0` собирает только `coupled` группу; `blocked` и `conflict` запрещены, одинаковые символы с разными единицами блокируются, `autoMerge:false`.

## 5. `u3ve.firm.twin/1.0`

Модуль: `assets/basis/basis-twin.js`.

Двойник связывает четыре контракта и EPRP в один версионированный объект.

### Состав

- `identity`:
  - `id`, `title`, `org`;
  - `sourceBasis`: id, revision, status, digest, sealedAt;
  - `generatedAt`.
- `context` — контекст предприятия;
- `eprp`:
  - schema, digest;
  - selection;
  - assertions, evidence, relations.
- `basis`:
  - `general`: schema, digest, summary;
  - `weights`: schema, digest, summary;
  - `aggregate`: schema, digest, nature, summary;
  - `composition`: schema, digest, summary.
- `instances[]`:
  - id, nodeId, title, statement, status, MR;
  - `global` — OPE-позиция;
  - `reality` — EPRP reality-position;
  - `selected` — `u3ve.eprp.selected-position/1.0`;
  - `weights` — вектор весов.
- `positions`:
  - количество global/reality;
  - счётчики selected;
  - `rows`.
- `composition` — полный контракт композиции;
- `readiness` — EPRP readiness;
- `digest`.

### Инварианты

- двойник не мутирует корзину;
- общая позиция не подменяется выбранной;
- `basis.general/weights/composition` обязательны;
- каждый экземпляр имеет `global` и `selected`;
- `digest` пересчитывается по каноническому JSON без самого `digest`.

### API

- `BasisTwin.build(basket, {now, registry, policy, general, weights, aggregate, composition})`;
- `BasisTwin.validate(twin)`;
- `BasisTwin.summary(twin)`;
- `BasisTwin.toMarkdown(twin)`.

## 6. UI и экспорт

- `basis.html` загружает модули в порядке:
  `core → general → weights → units → … → aggregate → discovery → composition → twin → ui`.
- Вкладка «Реальность → Двойник» показывает:
  - общий базис;
  - взвешенный базис;
  - позиции в выбранном базисе;
  - композицию.
- Агрегат показывает веса без свёртки.
- Экспорт:
  - `exportGeneral`;
  - `exportWeights`;
  - `exportComposition` / `exportCompositionMarkdown`;
  - `exportTwin` / `exportTwinMarkdown`;
  - `sendTwinToAtlas` — ключ `u3ve.atlas.twin` и `atlas.html?twin=1`;
  - `exportCandidates` / `exportCandidatesMarkdown` — `u3ve.model.candidate/1.0`.
- Атлас принимает `u3ve.firm.twin/1.0` через `AtlasPortfolio.validateTwin` / `acceptTwin` и показывает панель двойника, не меняя узлы.

## 7. Приёмка

- `node tests/test_basis.mjs` — не менее 84 проверок;
- `node tools/basis-check.js` — 189 статических проверок + runtime;
- `bash tools/gates.sh --fast` — все гейты;
- пакет и `dist/` пересобраны, `deploy-fresh-check.py` проходит.

## 8. Границы

- Композиция — структурный кандидат, не доказательство совместности.
- Веса не сворачиваются; потребитель обязан выбрать ось и политику.
- Выбранная позиция — вычисляемая view, не замена `instance.positioning`.
- Двойник — view над корзиной, не новая корзина и не мутация Атласа.

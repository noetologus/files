# EPRP 1.0 · M0 — архитектурный аудит и проект реализации

**Дата:** 2027-01-02  
**База:** `feat/dabazis-basket-v1`, коммит `f5651c4`  
**Статус:** M0 завершён, реализация M1–M7 **не начиналась**  
**Связанные документы:** `TZ_EPRP_V1.md`, `TZ_BASIS_BASKET_V1.md`, `TZ_BASIS_AGGREGATE_V1.md`

---

## 1. Главный вывод

EPRP — не новое приложение и не замена корзины. Это **следующий онтологический слой** над уже работающей корзиной:

```
Атлас (тип)
  → экземпляр проблемы (предприятие)
    → утверждение о проявлении (реальность)
      → доказательство
        → типизированная связь
          → индивидуальная проблемная реальность
            → мульти-линзовое позиционирование
              → индивидуальный базис ансамбля
                → фронтир обнаружения
                  → готовность к математизации
                    → handoff в Mathorizer / U3VE
```

Текущий код уже содержит примерно **60–70 % необходимого фундамента**: канонические узлы, экземпляры, восемь независимых осей, соседей, гейты, OPE-позиционирование, агрегат, левый/правый базис, кластеры, матроид, пучок, эмерджентность, MR-1…MR-3, портфель и приёмную сторону Атласа.

Но текущий код **не содержит** главного для EPRP:

- контекста предприятия;
- утверждений о фактическом проявлении;
- общей доказательной базы (кроме solver-evidence);
- типизированных отношений;
- разделения Global / Reality / Ensemble Position;
- мульти-линзового анализа;
- индивидуального базиса ансамбля;
- фронтира обнаружения;
- вектора готовности к математизации;
- handoff-контракта EPRP.

Поэтому правильная стратегия — **расширять существующие контракты**, а не строить параллельную систему.

---

## 2. Фактическая архитектура

### 2.1. Порядок загрузки `basis.html`

Фактический порядок (строки 209–227):

1. `assets/theme.js`
2. `assets/domain/fnv1a.js`
3. `assets/domain/canonical-json.js`
4. `assets/domain/handoff.js`
5. `assets/adapters/storage-local.js`
6. `assets/adapters/transfer-local.js`
7. `assets/solver/solver-handoff.js`
8. `ope_engine_v03.js`
9. `assets/basis/registry-data.js`
10. `assets/basis/catalog-data.js`
11. `assets/basis/fallback-nodes.js`
12. `assets/basis/basis-core.js`
13. `assets/basis/basis-ope.js`
14. `assets/basis/basis-atlas.js`
15. `assets/basis/basis-store.js`
16. `assets/basis/basis-export.js`
17. `assets/basis/basis-aggregate.js`
18. `assets/basis/basis-demo.js`
19. `assets/basis/basis-ui.js`

Важно: `basis-export.js` загружается **до** `basis-aggregate.js`. Это работает только потому, что `BasisExport` обращается к `U.BasisAggregate` в момент вызова, а не при загрузке. Новые EPRP-модули должны вставать **после** `basis-core`/`basis-ope` и **до** `basis-export`/`basis-ui`, если экспорт будет вызывать их синхронно.

### 2.2. Поток данных

```
BasisCatalogData (gzip+base64)
  → BasisAtlas.load/decode
    → nodes[]
      → BasisCore.newInstance
        → BasisOPE.positionNode
          → OPE.fromAtlasNode + OPE.position
            → instance.record
            → instance.positioning (compact)
              → BasisAggregate.analyze
                → left/right/structure/emergence
                  → BasisExport
                    → atlas.portfolio/1.0
                    → atlas.html intake
```

### 2.3. Владение контрактами

| Контракт | Владелец | Фактическое состояние |
|---|---|---|
| `u3ve.basis/1.0` | `basis-core.js` | корзина, policy, instances, edges, requirements, rejections, audit, digest |
| `u3ve.basis.instance/1.0` | `basis-core.js` | canonical, scores, ports, record, positioning, gates, neighbours, evidence |
| `u3ve.basis.evidence/1.0` | `basis-core.js` | **только solver-evidence** с сертификатом и digest |
| `u3ve.basis.brief/1.0` | `basis-core.js` | бриф экземпляра |
| `u3ve.basis.aggregate/1.0` | `basis-aggregate.js` | левый/правый базис, структура, эмерджентность |
| `atlas.portfolio/1.0` | `basis-core.js` + `basis-export.js` | портфель в Атлас |
| `u3ve.solver.report/1.0` | `basis-core.js` | вход solver-evidence |
| `u3ve.solver.certificate/1.0` | `basis-core.js` / solver | сертификат |

### 2.4. Хранение, digest, seal

- `basis-store.js`: `localStorage`, ключ `u3ve.basis.v1`, legacy `u3ve.basis.v0` и `u3ve.basis.pending`, лимит **4 MiB**.
- `basis-core.js`: `contentForDigest()` удаляет `digest`, `status`, `sealedAt`, `updatedAt`, `audit`; всё остальное входит в digest.
- `sealBasket()`: проверяет гейты, ставит `status:"sealed"`, увеличивает `revision`, пишет digest.
- `migrate()`: для `raw.schema === C.SCHEMA` **возвращает объект без изменений** (строка 866).
- `validateShape()`: проверяет только базовые массивы и поля экземпляра; новые поля не валидируются.

### 2.5. UI

- 6 верхних разделов: каталог, корзина, базис, реестры, агрегат, отклонения.
- 9 вкладок инспектора: сводка, запись, позиция, соответствия, соседи, порты, гейты, трассировка, история.
- `aggData()` кэширует агрегат по ключу:
  `basket.id | basket.updatedAt | instances.length | basket.digest`.
- `save-summary` меняет `owner`, `comment`, `status`, `outOfScope`, `modelable`, но **не обновляет** `basket.updatedAt` и не очищает digest.
- `setScore`, `setNeighbourDecision`, `setGapDecision`, `setContradictionDecision`, `linkRequirement` обновляют экземпляр, но не корзину.

---

## 3. Что уже реализовано и переиспользуется

| Блок EPRP | Что уже есть | Решение |
|---|---|---|
| Universal ontology | `prb`, `ufkb` (70 теорий), `patterns` (27) | использовать как есть |
| Canonical node | `BasisAtlas`, `instance.canonical` | не менять |
| Individual instance | `newInstance`, 8 осей, ports, requirements | расширять, не заменять |
| Reality assertion | **нет** | новый слой `basket.eprp.assertions[]` |
| Evidence | только solver-evidence | новый общий слой `basket.eprp.evidence[]`, не ломая solver-evidence |
| Typed relations | `basket.edges[]` без типа | новый `basket.eprp.relations[]`, старые edges — `SIMILAR_TO`/structural |
| Global position | `instance.positioning` (OPE compact) | сохранить как global |
| Reality position | **нет** | вычислять из assertions |
| Ensemble position | **нет** | вычислять из relations + aggregate |
| Multi-lens | **нет** | новый `basis-positioning.js` |
| Ensemble engine | `BasisAggregate.analyze` | расширить, не дублировать |
| Individual basis | **нет** | новый `basis-discovery.js` |
| Discovery frontier | **нет** | новый `basis-discovery.js` |
| Theory applicability | OPE `alignment.theories` + hard checks | использовать OPE, не дублировать |
| Model readiness | MR-1…MR-3 | добавить вектор, MR сохранить |
| Handoff | `exportBrief`, `solverText` | добавить `u3ve.eprp.handoff/1.0`, старые не ломать |
| Atlas intake | `atlas.portfolio/1.0` | сохранить; EPRP-экспорт отдельный |

---

## 4. Жёсткие находки

### F1. `migrate()` не мигрирует корзины той же схемы

`basis-core.js:866`:

```js
if (raw.schema === C.SCHEMA) return ok({ basket: raw, warnings: [] });
```

Если просто добавить `basket.eprp` в `migrate()`, старые корзины `u3ve.basis/1.0` этого не получат. Нельзя полагаться на `migrate()` для новых полей.

**Решение:** `basket.eprp` — **опциональный** блок. `C.eprpOf(basket)` возвращает пустой дефолт, не мутируя корзину. Первая EPRP-мутация вызывает `C.ensureEprp(basket, now)`, который создаёт блок, обновляет `updatedAt`/`editSeq`, очищает draft-digest и пишет audit. Старые корзины загружаются без изменений и без ложного digest-конфликта.

### F2. Неизвестное превращается в ноль

`basis-aggregate.js`:

- `dimsCovered()`: `(m.dims[d] || 0) >= 0.3` (строка 93);
- `aggregateDims()`: `m.dims[d] || 0` (строка 328);
- `covers()`: `(m.dims[d] || 0) >= 0.3` (строка 354);
- `contributors`: `(m.dims[d] || 0) >= 0.3` (строка 368).

Это нарушает инвариант «unknown ≠ zero» и искажает покрытие, эмерджентность и правый базис.

**Решение:** ввести tri-state `0 | 1 | unknown`:
- `dimState(m,d) = "known"` только если `d in m.dims` и значение finite;
- `unknown` не участвует в `max/mean` как 0;
- `covered` = `known && value >= 0.3`;
- `coverage` возвращает `{covered, partial, unknown}`;
- `coverageGain` считается только по known-перекрытию, unknown выносится отдельно.

### F3. Кэш агрегата не инвалидируется

`basis-ui.js:439`:

```js
var key = id | updatedAt | instances.length | digest;
```

Не входят: `edges`, `requirements`, `rejections`, `atlasPortfolio`, `eprp.assertions`, `eprp.relations`, `eprp.evidence`, `eprp.context`.

Плюс `save-summary`, `linkRequirement`, `setGapDecision`, `setContradictionDecision` не обновляют `updatedAt`.

**Решение:** единый `C.touch(basket, now)` для всех мутаций:
- `updatedAt = now`;
- `editSeq = (editSeq || 0) + 1`;
- `digest = ""` для draft (sealed — `E-SEALED`);
- audit.
Кэш: `id | updatedAt | editSeq | instances.length | digest | eprp.digestOfSources`.

### F4. `updatedAt` корзины не меняется при большинстве правок

`setScore` обновляет `inst.updatedAt`, но не `basket.updatedAt`; `setNeighbourDecision`, `setGapDecision`, `setContradictionDecision`, `linkRequirement`, `addRequirement` — тоже.

**Решение:** см. F3; все мутаторы вызывают `touch()`; UI `save-summary` вызывает `C.touch`.

### F5. Заявление о Galois connection не доказано

`basis-aggregate.js:correspondence()` определяет:

```js
F(S) = теории, все requires которых лежат в S
G(T) = объединение requires теорий T
```

Затем называет это `adjunction` и пишет `F ⊣ G`.

Контрпример: `S = {D1, X2}`. `F(S) = {L.TYPE}` (требует D1). `G(F(S)) = {D1}`. `X2` не входит. Условие `S ⊆ G(F(S))` не выполняется, значит это не галуа-сопряжение, а **оператор замыкания требований**.

**Решение:** переименовать в `requirementClosure`, `closureOperator`, `fixedPoints`; не писать `F ⊣ G`. Если в будущем нужно настоящее Galois connection — задать её на формальной решётке и доказать оба неравенства. Тест `Galois adjunction has a closed left/right pair` сейчас проверяет только наличие массивов и не ловит ошибку; заменить на тест свойств замыкания (`extensive`, `monotone`, `idempotent`).

### F6. `feedback` из Betti-1 не является обратной связью

`basis-aggregate.js:314`:

```js
if (simp.betti[1] > 0) { out.feedback = true; ... }
```

Треугольник из similarity-рёбер даёт `Betti1 > 0`, но не доказывает причинную петлю.

**Решение:**
- переименовать в `structuralCycles` / `cycleRank`;
- `feedback` оставить только для типизированных `FEEDBACK_TO`/`CAUSES` с evidence;
- в `aggregateFeatures` явно указывать `provenance:"structural"` и `status:"hypothesis"` для эвристик.

### F7. `interventions` и `causality` — эвристики без статуса

`basis-aggregate.js:310–311`: наличие теорий `CONTROL|DECISION|OPT|MULTI` даёт `interventions:true`; наличие feature `causal_claims/causality` даёт `causality:true`.

**Решение:** поля получают `status:"hypothesis"` и `provenance:"heuristic"`; типизированные отношения и evidence могут повысить статус.

### F8. Два разных смысла evidence

- `u3ve.basis.evidence/1.0` — только solver-evidence с сертификатом.
- EPRP ТЗ вводит `u3ve.problem.evidence/1.0` для документов, измерений, интервью.

Если добавить второй слой в `instance.evidence`, старые гейты `G-EVID` начнут считать документы «доказательством модели».

**Решение:** не менять `instance.evidence` и `G-EVID`. Новый общий слой — `basket.eprp.evidence[]` со схемой `u3ve.eprp.evidence/1.0`. Solver-evidence остаётся отдельным и по-прежнему питает `G-EVID`/MR-3.

### F9. `activeInstances()` смешивает подтверждённое, кандидатов и отложенное

`basis-core.js:442`, `basis-aggregate.js:52`, `basis-ui.js:71` включают `in-basket`, `candidate`, `deferred`.

Это допустимо для старой корзины, но EPRP не может считать все три категории «подтверждённым ансамблем».

**Решение:** не менять `activeInstances()`; ввести `eprp.selection`:
- `statuses` по умолчанию `["in-basket"]`;
- `includeCandidate`, `includeDeferred` — явные флаги;
- `selection.selected[]`, `excluded[]` с причинами;
- `confirmed`, `partial`, `hypothesis`, `disputed`, `unknown` — отдельные классы.

### F10. `instance.positioning` смешивает глобальную позицию и будущую реальность

Сейчас `instance.positioning` — компактный OPE-отчёт: `signature`, `alignment`, `ddd`, `questions`. Это **глобальная** позиция относительно PRB/UFKB. EPRP ТЗ хочет ещё Reality и Ensemble Position.

**Решение:** не добавлять поля в `instance.positioning`. Хранить:
- `instance.positioning` — global (как есть);
- `basket.eprp.assertions[]` — reality source;
- `basket.eprp.relations[]` — ensemble source;
- вычисляемые `global/reality/ensemble` — в runtime-объекте `positions`, не в корзине.

### F11. `basket.edges[]` не типизированы

Сейчас `edges` — произвольные `{from,to,type,note,resolved}`; агрегатор их почти не использует, кроме `conflicts`. Нет направления, силы, уверенности, evidence, статуса.

**Решение:** `basket.eprp.relations[]` с закрытым набором типов. Старые `edges` читаются как `SIMILAR_TO`/`structural`, не как причинность.

### F12. Лимит 4 MiB и размер positioning

Факт: демо-корзина из 3 экземпляров — **358 545 B**; `positioning` одного экземпляра — **97–102 KB**; `record` — 5–6 KB. 4 MiB хватит примерно на 30 экземпляров без assertions/evidence.

**Решение:**
- EPRP хранит только source-данные, не вычисленные lenses/ensemble/discovery/readiness;
- `positioning` не расширять;
- ввести `E-EPRP-BUDGET` и предупреждение при 75 % лимита;
- в M7 — компактная проекция `positioning` (top theories/patterns/questions) с обратной совместимостью, если тесты подтвердят.

### F13. `validateShape()` не валидирует новые поля

Если добавить `eprp` без валидации, можно сохранить противоречивые assertions/relations и потом не отличить их от фактов.

**Решение:** `validateEprp()` с закрытыми enum, обязательными полями, проверкой ссылок (`instanceId`, `evidenceRefs`, `contextRefs`) и запретом неизвестных `mode/status`.

### F14. `seal`/`digest` и новые поля

`contentForDigest()` включает всё, кроме служебных полей. Если `eprp` содержит вычисленные `generatedAt`, digest будет «плавать».

**Решение:** в `basket.eprp` только source; вычисленные объекты не сохраняются. `eprp` входит в digest, если присутствует. `editSeq` — служебное поле, исключить из digest.

### F15. UI нельзя перегружать десятью разделами

ТЗ предлагает 10 представлений. Текущий UI уже имеет 6 разделов и 9 вкладок. Добавление 10 верхних вкладок ухудшит UX.

**Решение:** один новый верхний раздел **«Реальность»** с подвкладками:
`Контекст · Утверждения · Доказательства · Связи · Линзы · Ансамбль · Обнаружение · Готовность`.
В инспекторе — 2 новые вкладки: «Реальность» и «Ансамбль».

### F16. `u3ve.model.handoff/1.0` конфликтует с существующими конвертами

В проекте уже есть `u3ve.handoff/2.0`, `u3ve.solver.report/1.0`, `u3ve.basis.brief/1.0`. Новый `u3ve.model.handoff/1.0` не должен притворяться существующим конвертом.

**Решение:** `u3ve.eprp.handoff/1.0`; старые экспорты сохраняются; мост в Mathorizer/Solver — отдельный adapter.

---

## 5. Принятые проектные решения

| ID | Решение | Причина |
|---|---|---|
| D1 | Расширять `basis.html`, не создавать второе приложение | сохранить UX, тесты, Атлас-контур |
| D2 | Новые схемы — `u3ve.eprp.*` | не ломать `u3ve.basis.*` и solver-evidence |
| D3 | `basket.eprp` — опциональный source-блок | старые корзины без миграции и без digest-конфликта |
| D4 | `basket.eprp = {schema, context, assertions, evidence, relations, selection, notes}` | единый source-of-truth |
| D5 | `instance.positioning` остаётся global OPE | не смешивать global/reality/ensemble |
| D6 | Reality/ensemble positions вычисляются, не хранятся | digest, размер, свежесть |
| D7 | `instance.evidence` остаётся solver-evidence | не ломать `G-EVID`/MR-3 |
| D8 | `basket.edges` читаются как structural `SIMILAR_TO` | обратная совместимость |
| D9 | `activeInstances()` не менять; добавить `selection` | старые гейты и тесты |
| D10 | `Galois` → `requirementClosure` | математическая честность |
| D11 | `feedback` → `structuralCycles`; causal feedback только по relations | не выдавать треугольник за петлю |
| D12 | Новый верхний раздел «Реальность» + подвкладки | не перегружать UI |
| D13 | `u3ve.eprp.handoff/1.0` | отдельный контракт, не подмена старых |
| D14 | M1–M7 только после подтверждения M0 | требование ТЗ |

---

## 6. Карта изменений по файлам

### `assets/basis/basis-core.js`

Добавить:
- константы `EPRP_SCHEMA`, `CONTEXT_SCHEMA`, `ASSERTION_SCHEMA`, `EPRP_EVIDENCE_SCHEMA`, `RELATION_SCHEMA`, `POSITION_SCHEMA`, `LENS_SCHEMA`, `ENSEMBLE_SCHEMA`, `DISCOVERY_SCHEMA`, `READINESS_SCHEMA`, `HANDOFF_SCHEMA`;
- `C.eprpOf(basket)` — безопасный дефолт без мутации;
- `C.ensureEprp(basket, now)` — создаёт блок, `touch`;
- `C.touch(basket, now)` — `updatedAt`, `editSeq`, `digest=""` для draft;
- `C.validateEprp(basket)` — схемы/enum/ссылки;
- `C.eprpDigestOfSources(basket)` — стабильный digest source-блока;
- `C.selectEnsemble(basket, policy)` — selection без изменения `activeInstances`;
- `C.exportEprpHandoff(basket, computed)` — контракт handoff;
- миграцию `migrate()` не использовать для `eprp`; для v0 — добавить пустой блок только если digest отсутствует.

Не менять:
- `C.AXES`, `C.STATES`, `C.NEIGHBOUR_STATES`, `C.PORT_DIRECTIONS`;
- `C.evaluateInstance`, `C.evaluateBasket`, `C.sealBasket`, `C.exportPortfolio`, `C.importPortfolio`, `C.exportBrief`, `C.solverText`, `C.evidenceFromReport`, `C.applyEvidence`;
- `activeInstances()`.

### `assets/basis/basis-positioning.js` (новый)

Чистый домен, без DOM/clock/storage/network:
- `context` create/validate;
- `assertion` create/validate; presence algebra;
- `evidence` create/validate;
- `relation` create/validate;
- `positions.global(instance, opePosition)`;
- `positions.reality(instance, assertions, evidence)`;
- `positions.ensemble(instance, relations, aggregate)`;
- `lenses.ontological/dialectical/systemic/temporal/causal/epistemic/formal/engineering`;
- `why`/provenance для каждого вывода.

### `assets/basis/basis-discovery.js` (новый)

Чистый домен:
- `selection` + `ensemble` (совместно с aggregate);
- `individualBasis` (candidate/heuristic/formally_validated/task_specific);
- `discovery` (12 источников кандидатов);
- `readiness` (10 измерений + MR mapping);
- `handoff` (сборка `u3ve.eprp.handoff/1.0`);
- `rightBasis` (UFKB → формальные аппараты, статусы, блокировки).

### `assets/basis/basis-aggregate.js`

- исправить unknown→0 (F2);
- переименовать `feedback`/`adjunction` (F5/F6);
- добавить `ensembleSelection` и `individualBasis` как расширение API;
- добавить `provenance`/`status` для эвристик;
- сохранить `analyze`, `summary`, `toMarkdown`, `G.SCHEMA` для старых тестов;
- не дублировать OPE-проверки теорий.

### `assets/basis/basis-ope.js`

- не менять `positionNode/applyToInstance/positionInstance/compact`;
- добавить `globalPosition(instance)` — извлечение global-поля без копирования всего positioning;
- `compact` не расширять.

### `assets/basis/basis-store.js`

- сохранить ключ, лимит, legacy;
- `load` — принимать `eprp` опционально;
- `save` — предупреждать о 75 % лимита, `E-EPRP-BUDGET` при превышении;
- не менять формат старых корзин.

### `assets/basis/basis-export.js`

Добавить:
- `exportReality(basket)`;
- `exportEnsembleBasis(basket)`;
- `exportDiscovery(basket)`;
- `exportReadiness(basket)`;
- `exportEprpHandoff(basket)`;
- `exportLenses(basket)`.

Сохранить:
- `exportBasket`, `exportPortfolio`, `exportAggregate`, `exportAggregateMarkdown`, `sendToAtlas`, `importFromAtlas`, `exportBrief`, `exportMarkdown`, `sendToSolver`, `importEvidenceText`, `importLocalEvidence`.

### `assets/basis/basis-ui.js`

- новый вид `view-reality` и nav `data-view="reality"`;
- подвкладки: context/assertions/evidence/relations/lenses/ensemble/discovery/readiness;
- 2 новые вкладки инспектора: reality/ensemble;
- `aggData`/`eprpData` cache key по `editSeq` + `eprpDigestOfSources`;
- `save-summary` и все мутации — `C.touch`;
- не менять существующие вкладки и сценарии.

### `basis.html`

- nav: `07 Реальность`;
- view container;
- script order: `basis-positioning.js`, `basis-discovery.js` после `basis-aggregate.js`? Фактически:
  `core → ope → atlas → store → positioning → discovery → aggregate → export → demo → ui`.
  Но `aggregate` использует positioning? Если да — positioning до aggregate. `export` использует все — после. `ui` последний.
- не ломать CSP.

### `tools/basis-check.js`

- добавить новые файлы в static checks;
- заменить проверку `adjunction` на `requirementClosure`;
- добавить проверки `u3ve.eprp.*`, `unknown ≠ 0`, `no single score`, `typed relations`;
- runtime suite — новый `tests/test_eprp.mjs` или расширение `test_basis.mjs`.

### `tests/`

- `tests/test_eprp.mjs` — unit/contract;
- `tests/test_eprp_scenarios.mjs` — A–F;
- `tools/eprp-e2e.py` — браузерный сценарий;
- `tools/gates.sh` — добавить `eprp-e2e` в `E2E_GATES`;
- `package.json` — `test:eprp`.

---

## 7. План тестов (минимум)

### Core / миграция
1. старая корзина без `eprp` загружается;
2. `eprpOf` не мутирует;
3. `ensureEprp` создаёт блок и `editSeq`;
4. sealed-корзина запрещает EPRP-мутацию;
5. digest без `eprp` не меняется;
6. digest с `eprp` проверяется;
7. неизвестные поля сохраняются;
8. `validateEprp` ловит битые ссылки.

### Context
9. минимальный контекст;
10. несколько departments/processes/assets;
11. контекст без обязательных полей;
12. ссылка assertion на несуществующий context.

### Assertions / presence
13. crisp;
14. extent + denominator;
15. probability;
16. fuzzy;
17. interval;
18. unknown;
19. contradictory;
20. несколько утверждений одного instance;
21. несколько контекстов;
22. запрет `value:0` для unknown;
23. запрет смешивания probability/extent в одном поле;
24. confidence ≠ presence.

### Evidence
25. документ;
26. измерение;
27. интервью;
28. один источник для нескольких assertions;
29. подтверждение/опровержение;
30. низкая reliability;
31. solver-evidence не попадает в общий слой.

### Relations
32. directed/undirected;
33. `SIMILAR_TO` ≠ `CAUSES`;
34. `CAUSES` без evidence → hypothesis;
35. `FEEDBACK_TO` только типизированный;
36. provenance;
37. старая `edges` → structural.

### Selection / positions
38. selection по статусам;
39. candidate не подтверждён;
40. global не зависит от корзины;
41. reality зависит от assertions;
42. ensemble зависит от relations;
43. unknown не 0;
44. partial 10 %;
45. contradictory не усредняется.

### Lenses
46. ontological;
47. dialectical;
48. systemic;
49. temporal;
50. causal;
51. epistemic;
52. formal;
53. engineering;
54. каждый lens объясняет вывод.

### Ensemble / basis
55. coverage `{covered, partial, unknown}`;
56. centrality;
57. constraints;
58. individual basis candidate;
59. heuristic vs formally validated;
60. right basis apparatuses;
61. blocking precondition.

### Discovery / readiness / handoff
62. uncovered PRB;
63. missing relation;
64. missing parameter;
65. contradiction candidate;
66. priority explainable;
67. readiness vector;
68. MR mapping;
69. handoff preserves provenance;
70. handoff includes unknowns/contradictions.

### Сценарии A–F
- A: узлы без фактических данных не подтверждены;
- B: одна проблема в нескольких подразделениях с разным охватом;
- C: два источника противоречат, противоречие сохранено;
- D: структурная связь не выдана за причинность;
- E: система нашла кандидата вне корзины и объяснила;
- F: handoff содержит контекст, утверждения, источники, отношения, unknowns.

---

## 8. Что нельзя делать

1. Не переписывать `basis-core`/`basis-aggregate` с нуля.
2. Не создавать второй каталог/реестр/граф.
3. Не добавлять 10 верхних вкладок.
4. Не использовать `u3ve.problem.evidence/1.0`; только `u3ve.eprp.evidence/1.0`.
5. Не менять `instance.evidence` и `G-EVID`.
6. Не менять `activeInstances()`.
7. Не выдавать `requirementClosure` за Galois connection.
8. Не выдавать Betti-1 за причинную обратную связь.
9. Не заменять unknown на 0.
10. Не усреднять противоречия.
11. Не выдавать hypothesis за observed.
12. Не заявлять `formally_validated` без доказательства.
13. Не хранить вычисленные lenses/ensemble/discovery в корзине.
14. Не ломать старые экспорты и тесты.
15. Не начинать M1–M7 без подтверждения M0.

---

## 9. Открытые вопросы к заказчику

1. **Контекст предприятия:** достаточно ли `departments/processes/assets/locations/operatingModes`, или нужны `products`, `contracts`, `regulations`, `sites`?
2. **Порог частичного присутствия:** 10 % — это extent, probability или fuzzy? Нужен ли единый порог для отбора в ансамбль?
3. **Selection:** включать ли `candidate`/`deferred` в ансамбль по умолчанию? Предлагаю `in-basket` only, остальные — явно.
4. **Evidence:** нужны ли вложения/файлы, или достаточно URI/ref/description?
5. **Storage:** оставляем 4 MiB или повышаем до 8 MiB? Предлагаю 4 MiB + budget warning, без повышения.
6. **Языки:** RU/EN/NL для всех новых строк?
7. **Right basis:** какие аппараты считать приоритетными (LP/MILP, ODE/DAE, graph, Bayesian, fuzzy, ABM)?
8. **Digital twin:** нужен ли отдельный `twin`-объект или достаточно `readiness` + `handoff`?
9. **Atlas:** должен ли EPRP-базис возвращаться в Атлас как новый тип портфеля, или только `atlas.portfolio/1.0`?
10. **Seal:** должен ли EPRP-блок входить в seal digest? Предлагаю да, source-данные — да, вычисленные — нет.

---

## 10. M0 gate

M0 считается завершённым, когда:

- [x] исходники прочитаны;
- [x] фактические контракты зафиксированы;
- [x] зависимости и порядок загрузки проверены;
- [x] digest/migration/store/cache проверены;
- [x] найдены несовместимости;
- [x] составлена карта изменений;
- [x] составлен план тестов;
- [x] написано внутреннее ТЗ `TZ_EPRP_V1.md`.

**Дальше — стоп. M1–M7 не начинаются без отдельного подтверждения.**

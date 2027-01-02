# ТЗ · EPRP 1.0 — Enterprise Problem Reality Positioning

**Версия:** 1.0 (M0 design)  
**Дата:** 2027-01-02  
**База:** `dabazis-work-v1.3.0`, коммит `f5651c4`  
**Статус:** проект; реализация M1–M7 — только после подтверждения M0  
**Связанные документы:** `audits/08_EPRP_M0_AUDIT.md`, `TZ_BASIS_BASKET_V1.md`, `TZ_BASIS_AGGREGATE_V1.md`

---

## 0. Указание агенту

1. Сначала M0: аудит и проект. M0 уже выполнен в `audits/08_EPRP_M0_AUDIT.md`.
2. Не начинать M1–M7 без отдельного подтверждения.
3. Не переписывать работающие модули.
4. Не создавать параллельные каталоги, реестры, графы, хранилища.
5. Любое новое поле имеет семантику, владельца, валидацию и тест.
6. Любой вывод имеет provenance: `observed`, `reported`, `inferred`, `hypothesized`, `disputed`, `unknown`, `rejected`, `verified`.
7. Не выдавать гипотезу за факт, сходство за причинность, unknown за ноль, противоречие за среднее.

---

## 1. Назначение

### 1.1. Главный тезис

Корзина нужна не для анализа уже известных узлов и не для доказательства «базисности» их набора. Корзина нужна для того, чтобы предприятие **максимально полно, чётко и однозначно спозиционировало свой индивидуальный проблемный ансамбль**:

- в **общем базисе проблем** (PRB / UFKB / patterns);
- в **базисе выбранного ансамбля** (локальные координаты, роли, связи, ограничения);
- в **правом базисе аппаратов формализации** (какие теории и математические структуры реально применимы);
- в **пространстве своей реальности** (где, когда, в каком масштабе, с какой достоверностью проявляется проблема).

### 1.2. Что является продуктом

Не «список проблем» и не «агрегат ради агрегата», а:

```
индивидуальная проблемная реальность
  = контекст предприятия
  + экземпляры проблем
  + утверждения о проявлении
  + доказательства
  + типизированные отношения
  + неопределённости и противоречия
  + мульти-линзовое позиционирование
  + индивидуальный базис ансамбля
  + фронтир обнаружения
  + вектор готовности
  + handoff к математизации
```

### 1.3. Целевая траектория

```
Атлас → корзина → реальность → ансамбль → базис → аппараты формализации
  → модель → валидация → прототип → цифровой двойник
```

EPRP отвечает за участок **Атлас → реальность → ансамбль → базис → handoff**. Моделирование, Солвер, Стенд и прототип — следующие контуры, но handoff должен быть совместим с ними.

### 1.4. Не-цели

- не заменять Атлас;
- не заменять Солвер и Стенд;
- не строить корпоративную ERP;
- не строить LLM-оракула;
- не выдавать автоматические «диагнозы» без основания;
- не считать выбранные узлы полным описанием проблем предприятия.

---

## 2. Онтологические уровни

```
L0  Universal Problem Ontology   PRB D1…D8, X1, X2; UFKB 70 теорий; 27 паттернов
L1  Canonical Problem Node       узел Атласа; тип, паспорт, блок, слой
L2  Individual Problem Instance  проблема конкретного предприятия
L3  Reality Assertion            как проблема проявляется: где, когда, сколько
L4  Evidence                     измерение, документ, интервью, расчёт, модель
L5  Typed Relation               DEPENDS_ON, CAUSES, CONSTRAINS, FEEDBACK_TO…
L6  Enterprise Problem Reality   basket.eprp: контекст + L2–L5
L7  Multi-Lens Position          восемь ракурсов одной реальности
L8  Individual Ensemble Basis    компактный базис ансамбля + правый базис
L9  Discovery Frontier           чего не хватает, что возможно, что противоречит
L10 Model Readiness              вектор готовности к математизации
L11 Handoff                      u3ve.eprp.handoff/1.0
```

### 2.1. Инварианты разделения

1. Канонический узел не мутируется.
2. Экземпляр — не узел; он ссылается на узел и хранит снимок паспорта.
3. Утверждение — не экземпляр; один экземпляр может иметь много утверждений.
4. Доказательство — не утверждение; одно доказательство может поддерживать много утверждений.
5. Связь — не атрибут; она имеет тип, направление, статус и provenance.
6. Global Position не зависит от состава корзины.
7. Reality Position зависит от утверждений и контекста.
8. Ensemble Position зависит от состава ансамбля и типизированных связей.
9. Базис — не «топ важных проблем»; это компактная объяснительная система.
10. Handoff — не модель; это постановка, а не решение.

---

## 3. Корневой контракт `u3ve.eprp/1.0`

Новый source-блок хранится в корзине:

```json
{
  "schema": "u3ve.basis/1.0",
  "id": "basis-eh3-2027",
  "eprp": {
    "schema": "u3ve.eprp/1.0",
    "context": {},
    "assertions": [],
    "evidence": [],
    "relations": [],
    "selection": {},
    "notes": ""
  }
}
```

Правила:

- `eprp` **опционален**; старые корзины без него валидны;
- `C.eprpOf(basket)` возвращает пустой дефолт, **не мутируя** корзину;
- первая EPRP-мутация вызывает `C.ensureEprp(basket, now)`;
- `basket.eprp` содержит **только source-данные**;
- вычисленные `positions`, `lenses`, `ensemble`, `discovery`, `readiness`, `handoff` **не сохраняются** в корзине;
- `basket.eprp` входит в `basket.digest`, если присутствует;
- `editSeq` — служебное поле, исключается из digest.

---

## 4. EnterpriseContext

### 4.1. Схема `u3ve.eprp.context/1.0`

```json
{
  "schema": "u3ve.eprp.context/1.0",
  "id": "ctx_eh3",
  "enterprise": {
    "id": "eh3",
    "name": "Energy Holland 3",
    "industry": "energy",
    "description": ""
  },
  "scope": {
    "departments": [],
    "processes": [],
    "assets": [],
    "locations": [],
    "operatingModes": []
  },
  "objectives": [],
  "constraints": [],
  "timeContext": {
    "from": null,
    "to": null,
    "referenceDate": null
  },
  "metadata": {
    "createdAt": null,
    "updatedAt": null,
    "author": null
  }
}
```

### 4.2. Требования

- `id` обязателен и уникален в корзине;
- `enterprise.name` обязателен;
- `scope` может быть пустым на первом шаге;
- элементы `scope` имеют `{id, label, kind?, note?}`;
- `objectives` — `{id, text, owner?, priority?}`;
- `constraints` — `{id, text, kind: "physical"|"normative"|"resource"|"decision", note?}`;
- `timeContext` — ISO-даты или `null`;
- контекст расширяется, но не заменяет PRB.

### 4.3. Контекстные ссылки

`contextRef` в утверждении:

```json
{
  "department": "dept_grid",
  "process": "proc_connection",
  "asset": "asset_substation_12",
  "location": "loc_rotterdam",
  "operatingMode": "mode_winter_peak",
  "scope": "enterprise"
}
```

Правила:

- минимум один ref или `scope:"enterprise"`;
- каждый ref должен существовать в `context.scope`, если контекст задан;
- `scope:"enterprise"` допустим, но не заменяет конкретику, если она известна.

---

## 5. RealityAssertion

### 5.1. Схема `u3ve.eprp.assertion/1.0`

```json
{
  "schema": "u3ve.eprp.assertion/1.0",
  "id": "assert_...",
  "instanceId": "pi-001",
  "contextRef": {
    "department": null,
    "process": null,
    "asset": null,
    "location": null,
    "operatingMode": null,
    "scope": "enterprise"
  },
  "statement": "Потери гибкости наблюдаются в зимнем пике.",
  "manifestation": {
    "mode": "extent",
    "value": 0.1,
    "lower": null,
    "upper": null,
    "unit": "share",
    "denominator": "available_flexibility",
    "scale": "ratio",
    "universe": null
  },
  "epistemic": {
    "status": "observed",
    "confidence": 0.7,
    "sourceCount": 1,
    "contradictionStatus": "none"
  },
  "time": {
    "from": null,
    "to": null,
    "observedAt": null,
    "horizon": null
  },
  "evidenceRefs": [],
  "tags": [],
  "metadata": {
    "createdAt": null,
    "updatedAt": null,
    "author": null
  }
}
```

### 5.2. Обязательные поля

- `id`, `schema`, `instanceId`, `statement`, `manifestation.mode`;
- `epistemic.status`;
- `metadata.createdAt`.

### 5.3. Запреты

- `instanceId` должен существовать;
- `statement` не пустой;
- `manifestation.mode` — только из закрытого набора;
- `unknown` не может иметь `value:0`;
- `probability` не может иметь `denominator` как extent;
- `extent` требует `denominator`;
- `interval` требует `lower <= upper`;
- `contradictory` требует `claims[]`;
- `confidence` — не presence;
- `status:"verified"` только при наличии evidence с `verified:true` и digest.

---

## 6. Presence algebra

### 6.1. Режимы

| Mode | Смысл | Обязательные поля | Запрет |
|---|---|---|---|
| `crisp` | есть/нет | `value: 0|1` | не использовать для «неизвестно» |
| `extent` | охват/масштаб | `value`, `denominator` | без denominator |
| `probability` | вероятность | `value` 0…1, `time.horizon` | путать с extent |
| `fuzzy` | нечёткая принадлежность | `value` 0…1, `universe` | выдавать за вероятность |
| `interval` | интервал | `lower`, `upper` | `lower > upper` |
| `unknown` | неизвестно | `reason` | `value:0` |
| `contradictory` | противоречиво | `claims[]` | автоусреднение |

### 6.2. Примеры

```json
{ "mode": "extent", "value": 0.1, "denominator": "fleet", "unit": "share" }
{ "mode": "probability", "value": 0.1, "time": { "horizon": "year" } }
{ "mode": "fuzzy", "value": 0.7, "universe": "problem_state" }
{ "mode": "interval", "lower": 0.1, "upper": 0.2, "unit": "share" }
{ "mode": "unknown", "reason": "no measurements" }
{ "mode": "contradictory", "claims": [
  { "value": 0.1, "source": "meter_A" },
  { "value": 0.2, "source": "meter_B" }
] }
```

### 6.3. Правила агрегации

- нельзя складывать `extent` и `probability`;
- нельзя заменять `interval` серединой без явного решения;
- `unknown` не равен 0 и не участвует в средних как 0;
- `contradictory` сохраняется; допускается `resolution` только как отдельное решение с автором и основанием;
- `confidence` агрегируется как min/max/range, а не как среднее, если источники разнородны;
- `epistemic.status` не повышается автоматически; `verified` — только evidence.

### 6.4. Reality Position

```json
{
  "schema": "u3ve.eprp.position/1.0",
  "instanceId": "pi-001",
  "global": { "source": "ope", "dims": {}, "features": {}, "theories": [], "patterns": [] },
  "reality": {
    "byMode": {
      "extent": [{ "value": 0.1, "denominator": "fleet", "assertionId": "assert_1" }],
      "unknown": [{ "reason": "no measurements", "assertionId": "assert_2" }]
    },
    "coverage": { "covered": [], "partial": [], "unknown": [] },
    "evidence": { "count": 1, "verified": 0, "reliability": [0.6, 0.9] },
    "contradictions": [],
    "status": "observed",
    "confidence": { "min": 0.6, "max": 0.9 }
  },
  "ensemble": {
    "degree": 2,
    "centrality": 0.5,
    "role": "constraint",
    "neighbors": [],
    "constraints": [],
    "feedback": [],
    "localCoordinates": {}
  },
  "provenance": {
    "assertions": [],
    "evidence": [],
    "relations": [],
    "rules": []
  }
}
```

`global`, `reality`, `ensemble` — три разных поля; запрещено сливать в `instance.positioning`.

---

## 7. Evidence

### 7.1. Схема `u3ve.eprp.evidence/1.0`

```json
{
  "schema": "u3ve.eprp.evidence/1.0",
  "id": "ev_...",
  "kind": "measurement",
  "source": {
    "title": "",
    "uri": null,
    "documentRef": null,
    "issuer": null
  },
  "description": "",
  "observedAt": null,
  "reliability": null,
  "relevance": null,
  "supports": [],
  "contradicts": [],
  "digest": null,
  "verified": false,
  "metadata": {
    "createdAt": null,
    "author": null
  }
}
```

### 7.2. Типы

`measurement`, `document`, `expert`, `interview`, `statistics`, `event_log`, `calculation`, `model`, `hypothesis`, `external`.

### 7.3. Правила

- `reliability` и `relevance` — 0…1 или `null`;
- `supports`/`contradicts` ссылаются на assertion IDs;
- `verified:true` только при `digest` и проверяемом источнике;
- solver-evidence **не** попадает сюда; оно остаётся в `instance.evidence`;
- `hypothesis` не поддерживает `verified`.

---

## 8. TypedRelation

### 8.1. Схема `u3ve.eprp.relation/1.0`

```json
{
  "schema": "u3ve.eprp.relation/1.0",
  "id": "rel_...",
  "type": "DEPENDS_ON",
  "sourceId": "pi-001",
  "targetId": "pi-002",
  "direction": "directed",
  "strength": null,
  "confidence": null,
  "contextRefs": [],
  "evidenceRefs": [],
  "epistemicStatus": "hypothesized",
  "mechanism": "",
  "metadata": {
    "createdAt": null,
    "author": null
  }
}
```

### 8.2. Типы

`SIMILAR_TO`, `CO_OCCURS`, `SHARES_CONTEXT`, `DEPENDS_ON`, `CONSTRAINS`, `AMPLIFIES`, `MITIGATES`, `CAUSES`, `FEEDBACK_TO`, `CONFLICTS_WITH`, `PART_OF`, `PRECEDES`, `REALIZES`.

### 8.3. Семантика

| Тип | Направление | Причинность | Мин. условие |
|---|---|---|---|
| `SIMILAR_TO` | undirected | нет | сходство признаков |
| `CO_OCCURS` | undirected | нет | совместное проявление |
| `SHARES_CONTEXT` | undirected | нет | общий contextRef |
| `DEPENDS_ON` | directed | нет | зависимость |
| `CONSTRAINS` | directed | нет | ограничение |
| `AMPLIFIES` | directed | гипотеза | механизм/evidence |
| `MITIGATES` | directed | гипотеза | механизм/evidence |
| `CAUSES` | directed | да/гипотеза | mechanism или evidence; иначе `hypothesized` |
| `FEEDBACK_TO` | directed | да/гипотеза | цикл + mechanism/evidence |
| `CONFLICTS_WITH` | undirected | нет | конфликт требований/целей |
| `PART_OF` | directed | нет | мереология |
| `PRECEDES` | directed | нет | время |
| `REALIZES` | directed | нет | функция/проявление |

### 8.4. Совместимость

- старые `basket.edges[]` читаются как `SIMILAR_TO` с `provenance:"structural"`;
- `type:"conflicts"` старых edges → `CONFLICTS_WITH`, но `epistemicStatus:"reported"`, не `verified`;
- `FEEDBACK_TO` не выводится из Betti-1;
- `CAUSES` без mechanism/evidence → `hypothesized`, не `verified`.

---

## 9. Selection

### 9.1. Политика

```json
{
  "schema": "u3ve.eprp.selection/1.0",
  "statuses": ["in-basket"],
  "includeCandidate": false,
  "includeDeferred": false,
  "includeHypotheses": false,
  "requireReality": false,
  "minConfidence": null,
  "contextScope": []
}
```

### 9.2. Результат

```json
{
  "selected": ["pi-001"],
  "excluded": [{ "instanceId": "pi-002", "reason": "candidate" }],
  "classes": {
    "confirmed": [],
    "partial": [],
    "probable": [],
    "hypothesis": [],
    "disputed": [],
    "unknown": [],
    "deferred": [],
    "rejected": []
  }
}
```

Правила:

- `activeInstances()` не меняется;
- selection — отдельная функция;
- `candidate` не считается подтверждённым;
- `deferred` не исчезает, а попадает в `excluded` с причиной;
- `rejected` сохраняется, но не входит в расчёт.

---

## 10. Multi-Lens

Каждый lens возвращает:

```json
{
  "schema": "u3ve.eprp.lens/1.0",
  "id": "causal",
  "status": "partial",
  "findings": [],
  "rules": [],
  "evidenceRefs": [],
  "gaps": [],
  "hypotheses": [],
  "recommendations": [],
  "provenance": {}
}
```

### 10.1. Ontological

- покрытие PRB D1…D8/X1/X2;
- корректность отнесения к классам;
- смешение уровней абстракции;
- отсутствующие категории;
- `unknown` отдельно.

### 10.2. Dialectical

- противоречия требований/целей/ограничений;
- конфликт локальной и общей оптимизации;
- противоположные тенденции;
- несовместимые цели;
- не сводить к парам тегов.

### 10.3. Systemic

- структура и иерархия;
- центральность и узкие места;
- контуры управления;
- системные ограничения;
- эмерджентные признаки;
- `structuralCycles` ≠ causal feedback.

### 10.4. Temporal

- классы времени;
- интервалы, задержки, циклы, сезонность;
- переходные процессы;
- изменение presence во времени;
- unknown time.

### 10.5. Causal

- `CAUSES`, `AMPLIFIES`, `MITIGATES`, `FEEDBACK_TO`;
- механизм;
- статус hypothesis/verified;
- причинные цепочки;
- не выводить причинность из сходства.

### 10.6. Epistemic

- evidence coverage;
- reliability/relevance;
- unknown;
- contradictions;
- weak sources;
- unsupported assertions.

### 10.7. Formal

- применимость теорий;
- предпосылки;
- масштаб;
- данные;
- переменные;
- ограничения;
- единицы;
- проверяемость;
- `rightBasis`.

### 10.8. Engineering

- вмешательство;
- технические ограничения;
- доступность данных;
- измеримость;
- управляемость;
- прототип;
- валидация.

---

## 11. Ensemble Engine

### 11.1. Вход

- context;
- selected instances;
- assertions;
- evidence;
- relations;
- global positions;
- aggregate;
- requirements;
- registry.

### 11.2. Выход

```json
{
  "schema": "u3ve.eprp.ensemble/1.0",
  "selection": {},
  "members": [],
  "coverage": {
    "context": { "covered": [], "partial": [], "unknown": [] },
    "prb": { "covered": [], "partial": [], "unknown": [] },
    "ufkb": { "reachable": [], "blocked": [], "emergent": [] }
  },
  "structure": {
    "graph": {},
    "components": [],
    "centrality": {},
    "constraints": [],
    "cycles": [],
    "causalFeedback": []
  },
  "dominance": {
    "blocks": {},
    "families": {},
    "patterns": {}
  },
  "emergent": {
    "theories": [],
    "patterns": [],
    "features": [],
    "provenance": []
  },
  "unknowns": [],
  "contradictions": [],
  "recommendations": []
}
```

### 11.3. Покрытие

Для каждого target (context object или PRB dimension):

- `covered` — known и presence ≥ threshold;
- `partial` — known и 0 < presence < threshold;
- `unknown` — нет утверждений или `mode:"unknown"`;
- `contradictory` — есть конфликт;
- `not_applicable` — явно исключено.

Порог по умолчанию: `0.3` для extent/fuzzy, `0.5` для probability; настраивается policy.

### 11.4. Центральность

Детерминированно:

- `degree` — число типизированных связей;
- `constraintDegree` — число `CONSTRAINS`;
- `causalDegree` — число `CAUSES`/`FEEDBACK_TO`;
- `betweenness` — только если граф ≤ 200 узлов, иначе `null`;
- tie-break по `id`.

### 11.5. Ограничения

- `CONSTRAINS` собираются в таблицу;
- конфликтующие пределы не усредняются;
- `CONFLICTS_WITH` сохраняется;
- `unknown` предел не равен отсутствию ограничения.

### 11.6. Эмерджентность

- теория достижима, если все `requires` покрыты;
- эмерджентна, если ни один участник не покрывает все `requires`, а объединение — покрывает;
- `status:"emergent"` — гипотеза, не доказательство;
- `provenance` — какие участники дали какие dimensions.

---

## 12. Individual Ensemble Basis

### 12.1. Определение

`IndividualEnsembleBasis` — компактная система элементов, которая объясняет существенные характеристики проблемной реальности предприятия и достаточна для выбранной формальной задачи.

### 12.2. Два базиса

- **GlobalBasis** — покрытие PRB/UFKB; не зависит от состава корзины.
- **LocalBasis** — компактный набор экземпляров/утверждений/связей, объясняющий контекст и выбранную задачу.

### 12.3. Статусы

- `candidate` — найден эвристикой, не доказан;
- `heuristic` — устойчивый эвристический набор;
- `formally_validated` — есть доказательство (например, матроид/точное покрытие);
- `task_specific` — достаточен для конкретной задачи, не универсален.

Запрещено называть `candidate` «доказанным базисом».

### 12.4. Критерии

- покрытие контекста;
- объяснительная достаточность;
- структурная независимость;
- отсутствие избыточности;
- сохранение существенных отношений;
- достаточность для формальной задачи;
- устойчивость к изменению данных.

### 12.5. Алгоритм (M4)

1. Построить targets: context objects + PRB dimensions + theory requirements.
2. Для каждого instance вычислить coverage vector.
3. Greedy set cover: выбрать instance с максимальным приростом покрытия; tie-break по `id`.
4. Повторять до покрытия targets или до отсутствия прироста.
5. Вычислить redundancy: элементы, удаление которых не меняет coverage.
6. Вычислить `status`: `candidate`/`heuristic`; `formally_validated` только при доказательстве.
7. Для каждого элемента — `why`: какие targets покрывает, какие связи сохраняет.
8. `rightBasis`: теории/аппараты, достижимые на покрытии; `blocking` — невыполненные предпосылки.
9. `taskSpecific`: если задан target formalism (LP/MILP/ODE/…), проверить его requirements.

### 12.6. Right basis

```json
{
  "schema": "u3ve.eprp.right-basis/1.0",
  "apparatus": [
    {
      "id": "O.LP",
      "family": "O",
      "name": "Линейное программирование",
      "theoryRefs": ["O.LP"],
      "requires": ["D2", "D6", "D7"],
      "status": "conditionally_applicable",
      "blocking": [],
      "missing": ["D2:measures"],
      "evidenceRefs": [],
      "action": "Добавить измеримые переменные и ограничения."
    }
  ],
  "selectedTask": null,
  "provenance": {}
}
```

---

## 13. Discovery Frontier

### 13.1. Источники

1. непокрытые категории PRB;
2. необъяснённые утверждения;
3. неучтённые контексты;
4. недостающие отношения;
5. невыполненные предпосылки теорий;
6. отсутствующие параметры;
7. неизмеряемые переменные;
8. неизвестные ограничения;
9. временные режимы;
10. противоречия;
11. пробелы evidence;
12. возможные системные последствия.

### 13.2. Кандидат

```json
{
  "schema": "u3ve.eprp.discovery/1.0",
  "id": "disc_...",
  "type": "missing_relation",
  "title": "",
  "description": "",
  "basisRefs": [],
  "evidenceRefs": [],
  "hypothesis": true,
  "confidence": null,
  "priority": null,
  "status": "candidate",
  "suggestedAction": "",
  "why": {
    "rule": "uncovered_prb",
    "inputs": [],
    "calculation": ""
  }
}
```

### 13.3. Приоритет

Прозрачная формула:

```
priority = 2*blocking + 1.5*centrality + 1*coverageGap + 1*uncertainty + 0.5*costInverse
```

Допустимы иные веса, но формула должна быть в `why.calculation`; никакой «магии».

### 13.4. Запреты

- кандидат не факт;
- кандидат не добавляется в корзину автоматически;
- кандидат не влияет на MR без явного решения;
- LLM не является источником кандидата.

---

## 14. Theory Applicability

### 14.1. Статусы

- `applicable`;
- `conditionally_applicable`;
- `candidate`;
- `insufficient_data`;
- `assumption_violation`;
- `incompatible`;
- `rejected`.

### 14.2. Проверки

- required features;
- hard preconditions;
- scale;
- data;
- variables;
- constraints;
- units;
- verifiability;
- task fit.

### 14.3. Блокировки

Критическое нарушение предпосылки нельзя компенсировать высоким средним баллом. `hard` fail → `assumption_violation` или `incompatible`.

### 14.4. Источник истины

- per-instance: OPE `alignment.theories` (не дублировать);
- ensemble: aggregate reachability + OPE hard checks;
- right basis: mapping UFKB → apparatus + task requirements.

---

## 15. Model Readiness

### 15.1. Вектор

```json
{
  "schema": "u3ve.eprp.readiness/1.0",
  "dimensions": {
    "problem_definition": { "status": "ready", "reasons": [], "missing": [], "refs": [], "action": "" },
    "boundary_context": { "status": "partial", "reasons": [], "missing": [], "refs": [], "action": "" },
    "variables": { "status": "partial", "reasons": [], "missing": [], "refs": [], "action": "" },
    "parameters": { "status": "blocked", "reasons": [], "missing": [], "refs": [], "action": "" },
    "data": { "status": "partial", "reasons": [], "missing": [], "refs": [], "action": "" },
    "dynamics": { "status": "unknown", "reasons": [], "missing": [], "refs": [], "action": "" },
    "constraints": { "status": "partial", "reasons": [], "missing": [], "refs": [], "action": "" },
    "theory_applicability": { "status": "partial", "reasons": [], "missing": [], "refs": [], "action": "" },
    "model_construction": { "status": "blocked", "reasons": [], "missing": [], "refs": [], "action": "" },
    "validation": { "status": "blocked", "reasons": [], "missing": [], "refs": [], "action": "" }
  },
  "mr": "MR-2",
  "aggregate": null,
  "provenance": {}
}
```

### 15.2. Статусы

`ready`, `partial`, `blocked`, `unknown`.

### 15.3. Правила

- не использовать один общий score;
- `aggregate` — только вспомогательный, не заменяет вектор;
- MR-1…MR-3 сохраняются;
- новый вектор не понижает/повышает MR автоматически;
- каждое измерение имеет `missing` и `action`.

---

## 16. Handoff

### 16.1. Схема `u3ve.eprp.handoff/1.0`

```json
{
  "schema": "u3ve.eprp.handoff/1.0",
  "context": {},
  "selection": {},
  "problemInstances": [],
  "assertions": [],
  "evidence": [],
  "relations": [],
  "positions": {
    "global": {},
    "reality": {},
    "ensemble": {}
  },
  "ensembleBasis": {},
  "rightBasis": {},
  "theoryCandidates": [],
  "constraints": [],
  "variables": [],
  "parameters": [],
  "unknowns": [],
  "contradictions": [],
  "lenses": {},
  "discovery": {},
  "readiness": {},
  "provenance": {
    "sourceBasketId": "",
    "sourceRevision": null,
    "sourceDigest": "",
    "generatedAt": ""
  }
}
```

### 16.2. Правила

- handoff не содержит модель, а содержит постановку;
- каждый элемент имеет provenance;
- unknowns/contradictions обязательны;
- старые `exportBrief`/`solverText` не ломаются;
- внешняя интеграция — отдельный adapter, не в домене.

---

## 17. Миграция и обратная совместимость

### 17.1. Старые корзины

- `u3ve.basis/1.0` без `eprp` валиден;
- `eprpOf` не мутирует;
- `ensureEprp` создаёт блок только при первой EPRP-мутации;
- старые `edges` читаются как structural;
- старый `instance.positioning` остаётся global;
- старый `instance.evidence` остаётся solver-evidence;
- старые экспорты и тесты проходят.

### 17.2. Digest и seal

- `eprp` входит в digest, если присутствует;
- `editSeq` исключён из digest;
- `touch` очищает draft-digest;
- sealed-корзина запрещает EPRP-мутации;
- `unseal` требует причину;
- `validateShape` принимает `eprp` опционально.

### 17.3. Storage

- ключ `u3ve.basis.v1` сохраняется;
- лимит 4 MiB сохраняется;
- предупреждение при 75 %;
- `E-EPRP-BUDGET` при превышении;
- вычисленные объекты не сохраняются.

---

## 18. UI

### 18.1. Верхний уровень

Добавить **один** раздел:

```
07 · Реальность
```

Не добавлять 10 верхних вкладок.

### 18.2. Подвкладки

```
Контекст · Утверждения · Доказательства · Связи · Линзы · Ансамбль · Обнаружение · Готовность
```

### 18.3. Инспектор

Добавить 2 вкладки:

- `Реальность` — presence по режимам, evidence, contradictions, unknown;
- `Ансамбль` — роль, связи, ограничения, local coordinates.

### 18.4. Обязательные показы

- что известно;
- что подтверждено;
- что предполагается;
- что противоречиво;
- что неизвестно;
- что найдено дополнительно;
- почему сделан вывод.

### 18.5. Запреты

- не показывать один «итоговый балл»;
- не скрывать unknown;
- не показывать hypothesis как observed;
- не перегружать экран таблицами 70 теорий (только top + фильтр).

---

## 19. Детерминизм и производительность

- домен без DOM, clock, storage, network;
- `now` инжектируется;
- сортировка по `id`/`localeCompare`;
- стабильный JSON;
- никакого `eval`;
- никакого LLM в домене;
- O(n²) только для n ≤ 200; иначе — разреженные структуры;
- кэш по `editSeq` + `eprpDigestOfSources`;
- вычисления lenses/ensemble/discovery — ленивые.

---

## 20. Ошибки

| Код | Смысл |
|---|---|
| `E-EPRP-SCHEMA` | неверная схема/версия |
| `E-EPRP-SEALED` | sealed-корзина |
| `E-EPRP-CTX` | контекст |
| `E-EPRP-ASSERT` | утверждение |
| `E-EPRP-PRESENCE` | режим/значение presence |
| `E-EPRP-EVID` | доказательство |
| `E-EPRP-REL` | отношение |
| `E-EPRP-SELECT` | выборка |
| `E-EPRP-POS` | позиция |
| `E-EPRP-LENS` | линза |
| `E-EPRP-ENS` | ансамбль |
| `E-EPRP-BASIS` | базис |
| `E-EPRP-DISC` | discovery |
| `E-EPRP-READY` | readiness |
| `E-EPRP-HANDOFF` | handoff |
| `E-EPRP-BUDGET` | превышен бюджет |

Существующие `E-SCORE-*`, `E-SEALED`, `E-STORE`, `E-SCHEMA`, `E-DIGEST` сохраняются.

---

## 21. Тесты

### 21.1. Обязательные группы

1. Core/migration — 8.
2. Context — 4.
3. Assertions/presence — 12.
4. Evidence — 7.
5. Relations — 6.
6. Selection/positions — 8.
7. Lenses — 9.
8. Ensemble — 8.
9. Individual basis — 7.
10. Discovery — 7.
11. Theory applicability — 6.
12. Readiness — 5.
13. Handoff — 4.
14. UI/e2e — 6.
15. Сценарии A–F — 6.

Итого ≥ 100 проверок.

### 21.2. Сценарии

- **A:** узлы без фактических данных не подтверждены.
- **B:** одна проблема в нескольких подразделениях с разным охватом.
- **C:** два источника противоречат; противоречие сохранено.
- **D:** структурная связь не выдана за причинность.
- **E:** найден кандидат вне корзины; объяснено, почему.
- **F:** handoff содержит контекст, утверждения, источники, отношения, unknowns, contradictions.

### 21.3. Запреты в тестах

- не мокать handoff-контракт;
- не использовать `sleep`;
- не зависеть от текущей даты;
- не проверять только «нет exception»;
- проверять семантику: unknown ≠ 0, similarity ≠ causation, hypothesis ≠ fact.

---

## 22. Этапы

### M0 — аудит и проект

- [x] исходники;
- [x] контракты;
- [x] зависимости;
- [x] digest/migration/store/cache;
- [x] карта изменений;
- [x] тесты;
- [x] это ТЗ.

**Стоп. Ждём подтверждения.**

### M1 — Reality Data Foundation

Файлы:
- `basis-core.js`: `eprpOf`, `ensureEprp`, `touch`, `validateEprp`, `eprpDigestOfSources`;
- `basis-positioning.js`: context/assertion/evidence/relation;
- `basis-store.js`: бюджет;
- `basis.html`: script order;
- `basis-ui.js`: подвкладки context/assertions/evidence/relations.

Приёмка:
- старые корзины грузятся;
- `eprp` опционален;
- presence modes;
- unknown ≠ 0;
- evidence не влияет на `G-EVID`;
- тесты 1–31.

### M2 — Typed Relations

Файлы:
- `basis-positioning.js`: relations;
- `basis-aggregate.js`: чтение relations, structural edges;
- `basis-ui.js`: связи.

Приёмка:
- 13 типов;
- directed/undirected;
- `CAUSES` без evidence — hypothesis;
- старые edges — structural;
- тесты 32–37.

### M3 — Positioning Engine

Файлы:
- `basis-positioning.js`: global/reality/ensemble;
- `basis-ope.js`: `globalPosition`;
- `basis-ui.js`: inspector reality/ensemble.

Приёмка:
- global не зависит от корзины;
- reality зависит от assertions;
- ensemble зависит от relations;
- нет слияния в `instance.positioning`;
- тесты 38–45.

### M4 — Problem Ensemble Engine

Файлы:
- `basis-aggregate.js`: unknown semantics, selection, coverage, centrality;
- `basis-discovery.js`: individual basis;
- `basis-ui.js`: ensemble view.

Приёмка:
- coverage `{covered, partial, unknown}`;
- individual basis `candidate`/`heuristic`;
- right basis;
- нет `formally_validated` без доказательства;
- тесты 46–61.

### M5 — Discovery Frontier

Файлы:
- `basis-discovery.js`: discovery;
- `basis-ui.js`: discovery view.

Приёмка:
- 12 источников;
- `why`;
- priority;
- кандидат не факт;
- тесты 62–66.

### M6 — Formal Basis & Readiness

Файлы:
- `basis-discovery.js`: right basis/readiness;
- `basis-ui.js`: readiness view.

Приёмка:
- 10 измерений;
- MR не ломается;
- hard precondition blocking;
- тесты 67–69.

### M7 — UI, Export & Integration

Файлы:
- `basis-export.js`: 6 новых экспортов;
- `basis-ui.js`: финальный UI;
- `basis.html`: nav;
- `tools/basis-check.js`, `tests/test_eprp.mjs`, `tools/eprp-e2e.py`, `tools/gates.sh`, `package.json`.

Приёмка:
- handoff;
- e2e;
- старые экспорты;
- полный gate;
- тест 70 + сценарии A–F.

---

## 23. Критерии приёмки EPRP 1.0

1. Старая корзина работает.
2. Старые данные загружаются без потерь.
3. Узел не считается автоматически подтверждённой проблемой.
4. Несколько утверждений на один экземпляр.
5. Контекст проявления.
6. Unknown не превращается в 0.
7. Probability/extent/fuzzy не смешиваются.
8. Противоречия не усредняются.
9. Сходство не выдаётся за причинность.
10. Global Position не зависит от ансамбля.
11. Ensemble Position учитывает связи предприятия.
12. Multi-Lens работает на общей модели.
13. Discovery объясняет кандидатов.
14. Гипотезы не выдаются за факты.
15. Теории проверяются по предпосылкам.
16. Individual Basis не выдаётся за доказанный без доказательства.
17. Readiness — вектор, не один балл.
18. Handoff пригоден для математизации.
19. Выводы имеют provenance.
20. Старые экспорты и агрегатор сохранены.

---

## 24. Открытые решения

1. Состав `EnterpriseContext`.
2. Порог partial presence.
3. Политика selection.
4. Формат evidence (URI/ref/attachment).
5. Лимит storage.
6. Языки.
7. Приоритетные аппараты формализации.
8. Нужен ли отдельный `twin`-объект.
9. Возврат EPRP в Атлас.
10. Включение `eprp` в seal digest.

Ответы на эти вопросы фиксируются в `audits/08_EPRP_M0_AUDIT.md` до M1.

---

## 25. Главный итог

EPRP должен не «классифицировать известные проблемы», а **реконструировать проблемную реальность предприятия** и получить из неё:

- корректный индивидуальный базис;
- правый базис аппаратов формализации;
- объяснимый фронтир неизвестного;
- готовность к математизации;
- handoff, из которого можно строить модель, прототип и цифровой двойник.

Корзина при этом остаётся корзиной. Но она перестаёт быть списком. Она становится **онтологической площадкой позиционирования индивидуального ансамбля**.

---

## 26. Статус реализации (2027-01-02)

Реализовано в `assets/basis/` и `assets/atlas/atlas-portfolio.js`:

- EPRP-схемы и `eprpOf`, контекст, утверждения, evidence, типизированные
  связи, presence-алгебра, selection и восемь линз;
- `basis-discovery.js`: ансамбль, локальный базис, правый базис,
  готовность и фронтир;
- `u3ve.eprp.handoff/1.0`, экспорт в файл/Markdown и передача в Атлас;
- обратный импорт EPRP из файла и из `u3ve.atlas.eprp`; решения по фронтиру
  (`accepted/deferred/requested/rejected`) с причиной и аудитом;
- приём EPRP в Атласе, панель «Принятая реальность» и строгая валидация;
- `basis-store.js` принимает порт `get/set`, а не только сырой
  `localStorage`; повреждённый digest отвергается;
- `basis-units.js` разбирает только явные единицы и точные символы;
  единицы попадают в запись до `OPE.position`, без выдуманных значений;
- гейт `node tools/basis-check.js`: 127 статические проверки + runtime;
- `tests/test_eprp.mjs`: 28 проверок; `tests/test_basis.mjs`: 64 проверки.

Не реализовано и требует отдельного решения: серверный backend,
Magic Link, загрузка файлов evidence, EN/NL-переводы, парсер единиц
и полный browser E2E (Playwright в окружении отсутствует).

# ТЗ: Problem Ontology Engineering Environment (POEE)

Версия: 0.1 · v26.0 · офлайн-прототип
Основание: `ГПТКорзина.docx`, ADR-016 (план остатков), ADR-018 (граф и тензор),
`atlas.emd.energy` (универсальный базис), U3VE handoff / solver / gates.

## 1. Назначение

POEE превращает реальность предприятия в формализованную инженерную модель:

```text
проблемное пространство → портфель проблем → ансамбль → математизация →
архитектура → ТЗ → прототип → промышленная программа
```

Система не начинает с пожеланий заказчика. Она начинает с реконструкции его
проблемной структуры и только затем спрашивает, какое ПО и какие модели нужны.

### 1.1. Что уже реализовано в этом релизе

| Контур | Статус | Артефакт |
|---|---|---|
| Универсальный базис (срез) | реализовано | `data/atlas/problem-slice.json` |
| Паспорт узла | реализовано | `problem.html`, `assets/problem/ui.js` |
| Онтологическое сопоставление | реализовано | `assets/problem/alignment.js` |
| Экземпляр предприятия (EPP) | реализовано | `assets/problem/ontology.js` |
| Портфель как типизированный граф | реализовано | `assets/problem/portfolio.js` |
| PES: ранжирование, структура, сценарии | реализовано | `assets/problem/ensemble.js` |
| Разреженный тензор как проекция | реализовано | `Ensemble.tensor` |
| Engineering gates | реализовано | `assets/problem/gates.js` |
| Трассируемость | реализовано (базовая) | `Gates.traceability` |
| AI-ассистент | реализовано (офлайн-контракт) | `assets/problem/ai.js` |
| CLI и офлайн-тесты | реализовано | `tools/poee.js`, `tools/poee-check.js` |
| Авторизация, многопользовательская БД, pgvector | не входит в v0.1 | следующий контур |

## 2. Термины

- **Problem Ontology** — универсальный базис проблем (Atlas). Не редактируется предприятием.
- **Enterprise Problem Portfolio (EPP)** — портфель проблем предприятия; самостоятельный
  цифровой объект, а не «избранное».
- **Enterprise Problem Instance** — экземпляр проблемы предприятия, связанный с одним или
  несколькими каноническими узлами.
- **Problem Ontology Alignment Engine (POAE)** — сопоставление, позиционирование,
  адаптация, валидация и интеграция в портфель.
- **Problem Ensemble Engine (PES)** — структурный анализ, взвешивание, межслойный анализ,
  конфликты/пробелы, сценарии.
- **Progressive Ontological Discovery (POD)** — последовательное расширение портфеля через
  смежные узлы с отдельной процедурой оценки.
- **Mathematical Readiness (MR)** — зрелость математизации: `MR-0` не оценена,
  `MR-1` структурная, `MR-2` формализованная, `MR-3` валидированная.
- **Engineering Gate** — критерий перехода между стадиями; `pass`, `conditional`, `blocked`.

## 3. Архитектура

### 3.1. Четыре контура

```text
┌──────────────────────────────────────────────────────────────┐
│ 1. Problem Ontology (canonical)                              │
│    immutable tree + weighted affinity links                  │
└───────────────────────────────┬──────────────────────────────┘
                                │ alignment (many-to-many)
┌───────────────────────────────▼──────────────────────────────┐
│ 2. Enterprise Problem Portfolio (instance layer)             │
│    typed directed multigraph + evidence + decisions          │
└───────────────────────────────┬──────────────────────────────┘
                                │ derived projections
┌───────────────────────────────▼──────────────────────────────┐
│ 3. PES / mathematical representation                         │
│    sparse tensor, matrices, rankings, scenarios              │
└───────────────────────────────┬──────────────────────────────┘
                                │ gates + traceability
┌───────────────────────────────▼──────────────────────────────┐
│ 4. Engineering output                                        │
│    models → architecture → requirements → prototype          │
└──────────────────────────────────────────────────────────────┘
```

### 3.2. Главное решение: граф — истина, тензор — проекция

Корзина — **связный типизированный ориентированный мультиграф**. Он хранит смысл:
тип связи, вес, уверенность, происхождение, статус, доказательство, решение инженера.
Тензор `P[i,j,k]` — **разреженная вычислительная проекция** графа, которая строится по
запросу и не хранится как источник истины. Причина: ячейка тензора не может нести
происхождение и основание; ноль в матрице неотличим от «не исследовано».

Слои (physical, technological, information, organizational, economic, regulatory, social,
risk, meta) — свойство экземпляра (`layer`, `layers[]`). Связь может пересекать слои; это
нормальная и полезная ситуация, а не ошибка. Межслойная матрица `problem × layer` строится
функцией `Ensemble.layerIncidence()` и используется для анализа покрытия.

### 3.3. Почему не dense-тензор сразу

- 61 010 канонических узлов и 233 876 связей; плотный тензор бессмысленно велик.
- Большинство связей не подтверждено; нужен статус, а не число.
- Сценарии и решения меняют граф; пересборка разреженного COO дешевле, чем миграция
  плотной структуры.
- Разреженный COO с `i,j,k,v` прозрачен и проверяем: каждое `v` выводится из конкретной
  записи `r-*`.

## 4. Модель данных

### 4.1. Канонический слой: `u3ve.problem-atlas/1.0`

```json
{
  "schema": "u3ve.problem-atlas/1.0",
  "source": {"url": "https://atlas.emd.energy/", "title": "..."},
  "roots": ["ROOT"],
  "nodes": [{
    "id": "Nd45c672e58",
    "title": "Прогноз нагрузки домохозяйства",
    "kind": "problem",
    "layer": "physical",
    "criticality": 4,
    "trl": 4,
    "depth": 5,
    "parent": "N12a3f67f1a",
    "path": ["...", "Прогнозирование", "Методы прогноза", "..."],
    "tags": ["прогноз", "нагрузка"],
    "problem": "...",
    "inputs": ["..."],
    "outputs": ["..."],
    "constraints": ["..."],
    "failureModes": ["..."],
    "metrics": ["..."],
    "state": "open",
    "math": {"summary": "...", "items": 3, "titles": ["..."]},
    "evidence": [{"kind": "reference", "title": "...", "url": "..."}]
  }],
  "links": [{"source": "...", "target": "...", "kind": "tags+text", "weight": 0.62}]
}
```

`kind` ∈ `root|block|domain|section|problem`; `state` ∈ `solved|solving|open|unknown`.
`links[].kind` — навигационное свидетельство, не причинное утверждение.

### 4.2. Слой предприятия: `u3ve.problem-portfolio/1.0`

```json
{
  "schema": "u3ve.problem-portfolio/1.0",
  "id": "pf-...",
  "title": "...",
  "enterprise": "...",
  "ontology": {"atlasId": "atlas.emd.energy", "version": "1.0", "source": "..."},
  "instances": [{
    "id": "ep-...",
    "title": "...",
    "statement": "...",
    "scope": "распределительная сеть Utrecht, LV",
    "deviation": "у нас нет синхронизированных PMU",
    "profile": {
      "similarity": 0.7,
      "applicability": 8, "importance": 6, "impact": 7,
      "urgency": 6, "frequency": 7, "confidence": 5, "coverage": 4
    },
    "layer": "information",
    "layers": ["information", "technological"],
    "status": "proposed|confirmed|rejected|deferred|needs-evidence",
    "mathReadiness": "MR-0|MR-1|MR-2|MR-3",
    "mathNeeds": {"variables": ["V"], "data": ["PMU"], "models": ["LinDistFlow"]},
    "evidence": [{"kind": "incident", "title": "...", "url": "...", "strength": 0.7}],
    "canonicalNodeIds": ["Nd45c672e58"],
    "origin": "engineer|ai|import|example",
    "createdAt": "...", "updatedAt": "...", "version": 1
  }],
  "alignments": [{
    "id": "al-...",
    "instanceId": "ep-...",
    "canonicalNodeId": "Nd45c672e58",
    "similarity": 0.7,
    "status": "proposed|confirmed|rejected",
    "method": "engineer|cli-align|neighbor|ai",
    "rationale": "...",
    "deviation": "...",
    "diagnostics": []
  }],
  "relations": [{
    "id": "r-...", "source": "ep-...", "target": "ep-...",
    "type": "CAUSES", "weight": 0.8, "confidence": 0.7,
    "status": "proposed|confirmed|rejected", "origin": "engineer|ai|import|example|engine",
    "evidence": [], "rationale": "...", "version": 1
  }],
  "decisions": [{"action": "reject", "instanceId": "...", "canonicalNodeId": "...", "reason": "...", "by": "engineer"}],
  "trace": {"models": [], "requirements": [], "components": [], "tests": [], "scenarios": []},
  "journal": []
}
```

Инварианты:

1. `canonicalNodeId` обязан существовать в атласе.
2. `similarity` ∈ `[0,1]`; остальные оси ∈ `[0,10]`.
3. `similarity` не входит в локальный приоритет.
4. Экземпляр без канонического узла не может быть `confirmed`.
5. Отклонённый экземпляр не участвует в ранжировании и не предлагается снова.
6. Связь без `origin`/`status` не принимается.
7. `confirmed` связь без доказательства — предупреждение `P-18`, не молчаливое доверие.
8. Дубликат «канонический узел + тот же scope» — предупреждение `P-19`.

## 5. Онтологическое сопоставление (POAE)

### 5.1. Вход

Свободный текст или структурированные поля: объект, симптом, причина, процесс,
последствие, условия, масштаб.

### 5.2. Признаки

- заголовок узла, тело (problem/tags/inputs/outputs/constraints/failure/metrics/math),
  теги, входы-выходы, путь;
- прозрачный словарь концептов (`@observability`, `@forecast`, `@congestion`,
  `@flexibility`, `@dataquality`, `@constraint`, `@uncertainty`, `@storage`, `@connection`);
- лёгкий стеммер для русских окончаний и английских плюралей;
- IDF по корпусу узлов.

### 5.3. Оценка

Для каждого поля:

```text
field = 0.65 · coverage + 0.35 · weightedOverlap
coverage = |Q ∩ D| / min(|Q|, |D|)
```

Итог:

```text
text   = Σ w_f · field_f
score  = 0.72 · text + 0.28 · facets
```

`facets` сопоставляет симптом с телом узла, последствие — с выходами/отказами,
условия — с ограничениями, масштаб — с тегами/путём. Веса по умолчанию:
`title .30`, `body .25`, `tags .15`, `io .12`, `path .08`, `concept .05`, `kind .05`.
Порог `accept = 0.45`, `review = 0.25`, `ambiguityGap = 0.07`.

Оценка — не вероятность. Компоненты всегда показываются рядом с итогом.

### 5.4. Позиционирование

Результат содержит:

- лучший узел, альтернативы, компоненты оценки;
- родителя, предков, братьев, детей, глубину;
- диагностики `A-01…A-09`;
- решение `accept|review|new-node`;
- при `new-node` — ближайшие родительские разделы для обоснованного нового узла.

### 5.5. Диагностики

| Код | Смысл |
|---|---|
| A-01 | нет кандидата / слишком слабое совпадение |
| A-02 | два кандидата слишком близки |
| A-03 | выбран контейнер, а не проблемный узел |
| A-04 | узел уже используется другим экземпляром |
| A-05 | возможна путаница причина/следствие |
| A-06 | у узла нет доказательства или модели |
| A-07 | у узла не заданы входы/выходы |
| A-09 | информационный узел выбран для не-информационной проблемы |

## 6. Портфель и связи

### 6.1. Типы связей

| Семейство | Типы |
|---|---|
| taxonomy | `IS_A`, `HAS_SUBTYPE`, `PART_OF`, `HAS_PART` |
| causal | `CAUSES`, `CAUSED_BY`, `AMPLIFIES`, `AMPLIFIED_BY`, `MITIGATES`, `MITIGATED_BY` |
| dependency | `DEPENDS_ON`, `REQUIRED_BY`, `REQUIRES`, `REQUIRED_FOR` |
| constraint | `CONSTRAINS`, `CONSTRAINED_BY`, `CONFLICTS_WITH` |
| evidence | `MEASURED_BY`, `MEASURES`, `EVIDENCED_BY`, `EVIDENCES` |
| solution | `ADDRESSES`, `ADDRESSED_BY`, `SOLVED_BY`, `SOLVES` |
| affinity | `ASSOCIATED_WITH` |

Направление влияния для приоритета:

- `CAUSES`, `AMPLIFIES`, `CONSTRAINS` — source → target;
- `DEPENDS_ON`, `REQUIRES` — target → source (если A зависит от B, B влияет на A);
- `MITIGATES` — отрицательный вклад;
- `CONFLICTS_WITH` — двусторонний отрицательный сигнал.

### 6.2. Progressive Ontological Discovery

`Alignment.neighbors()` предлагает смежные узлы по:

- иерархии (родитель, брат, ребёнок);
- связям атласа (weighted affinity);
- типизированным связям портфеля;
- семантике;
- критичности;
- потенциальному пробелу (данные/метрики/доказательства);
- новизне (не дублировать уже выбранное);
- неисследованности.

Каждый смежный узел проходит отдельную процедуру: `добавить`, `отклонить`, `отложить`,
`запросить сведения`. Отклонение сохраняется с причиной, чтобы не предлагать снова.

## 7. Problem Ensemble Engine (PES)

### 7.1. Локальный приоритет

```text
L_i = 0.25·I_i + 0.20·D_i + 0.20·U_i + 0.15·F_i + 0.20·A_i
```

`I` — значимость, `D` — тяжесть последствий, `U` — срочность, `F` — частота,
`A` — применимость/масштаб. Все оси 0…10. Веса настраиваемые и нормируются.

### 7.2. Системный приоритет

```text
P_i = L_i + λ · Σ_j W_ji · L_j
W_ji = weight(relation j→i) · confidence · statusFactor
statusFactor = 1 (confirmed), 0.55 (proposed), 0 (rejected)
λ = 0.35 по умолчанию
```

Дополнительно:

- `cascade` — несколько итераций распространения;
- `centrality` — PageRank по матрице влияния;
- `leverage` — сумма влияния на другие;
- `eliminationEffect` — оценка эффекта устранения;
- `band` — диапазон места при возмущении весов и оценок.

### 7.3. Структурный анализ

- кластеры (union-find по структурным связям);
- хабы (степень);
- изолированные проблемы;
- общие причины (out-degree ≥ 2);
- причинные циклы;
- противоречия (`CONFLICTS_WITH`);
- плотность;
- покрытие слоёв.

### 7.4. Сценарии

```text
solve P_k  →  L_k = 0;  P_i -= w_ki · L_k · effect
```

`effect = 0.5` по умолчанию. Сценарий — преобразование графа, не прогноз. Он обязан
печатать допущения. `MITIGATES` не считается «решённой проблемой».

### 7.5. Тензорные проекции

```text
T[i,j,k] = weight(relation from i to j of type k)
shape = (N_problems, N_problems, N_relation_types)
```

- `slice(T, type)` — nonzeros выбранного типа;
- `matricize(T, type)` — N×N матрица;
- `layerIncidence(pf)` — N×L матрица слоёв;
- все проекции пересобираются из графа.

## 8. Engineering Gates

| Gate | Переход | Блокирует, если |
|---|---|---|
| G-ATLAS-PORTFOLIO | Atlas → Portfolio | ошибки схемы; нет confirmed; нет доказательства; нет подтверждённого alignment |
| G-PORTFOLIO-ENSEMBLE | Portfolio → Ensemble | критическое неразрешённое противоречие |
| G-ENSEMBLE-MATH | Ensemble → Math | ключевая проблема MR-0; MR-1 без переменных; MR-2+ без данных |
| G-MATH-INTEGRATION | Math → Integration | модель без единиц/горизонта; MR-2+ без интегрированной модели |
| G-INTEGRATION-ARCHITECTURE | Integration → Architecture | компонент без требования; confirmed проблема без требования |
| G-ARCHITECTURE-SPEC | Architecture → ТЗ | требование без критериев приёмки/происхождения; проблема без требования |
| G-SPEC-PROTOTYPE | ТЗ → Prototype | компонент без теста; тест не пройден |

`conditional` — разрешённая предварительная работа с явно названными гипотезами и
неизвестными. `blocked` — нельзя. `pass` — evidence достаточно.

## 9. Трассируемость

Обязательная цепочка:

```text
Atlas Node → Enterprise Problem → Relation → Mathematical Model →
Requirement → Software Component → Test → Scenario
```

Записи:

- `trace.models[]`: `{id, problemIds, schema, units, time, interfaces, status}`;
- `trace.requirements[]`: `{id, problemIds, title, statement, acceptance[], status, origin}`;
- `trace.components[]`: `{id, requirementIds, title, status}`;
- `trace.tests[]`: `{id, requirementIds, componentIds, status, evidence}`;
- `trace.scenarios[]`: `{id, problemIds, testIds, status}`.

Диагностики `T-01…T-08`: требование без проблемы, компонент без требования, тест без
требования, confirmed проблема без требования, требование без критериев приёмки,
компонент без теста, MR-2+ без модели, модель без единиц/горизонта.

`Gates.skeleton()` создаёт **черновик** требования с `status:"draft"` и пустыми
`acceptance`; gate `G-ARCHITECTURE-SPEC` не пропустит его, пока инженер не подтвердит
формулировку и критерии.

## 10. AI Ontology Assistant

Контракт:

- `propose(input) → proposal` c `status:"proposed"`, `origin:"ai"`, `caveat`;
- предложения: вопросы, недостающие фасеты, гипотезы, relation proposals;
- **никогда** не подтверждает, не меняет профиль, не отклоняет, не проходит gate;
- офлайн-адаптер детерминирован; внешний LLM-адаптер может быть внедрён хостом;
- все предложения сохраняются с `origin` и `status` и требуют решения инженера.

## 11. Интерфейс

`problem.html` — рабочая среда из четырёх областей:

1. **Atlas Explorer** — дерево, поиск, результаты с компонентами оценки.
2. **Node Passport** — паспорт, входы/выходы/ограничения/метрики/модель/источники,
   сопоставление, профиль предприятия, AI-ассистент.
3. **Problem Portfolio** — список, граф, лаборатория; KPI; решения по экземплярам;
   редактор типизированных связей (тип, вес, статус, обоснование) и тензорная сводка.
4. **Engineering Lab** — ранжирование, структура, gates, пробелы, трассируемость,
   экспорт.

Режимы портфеля:

- **табличный** — сравнение, редактирование, паспорта;
- **графический** — кластеры, причинные цепочки, межслойные связи;
- **матричный** — следующий контур (`problem × подразделение`, `problem × процесс`).

## 12. CLI

```bash
node tools/poee.js search  --atlas data/atlas/problem-slice.json --query "..."
node tools/poee.js init    --atlas ... --out pf.json --title "..." --enterprise "..."
node tools/poee.js add     --portfolio pf.json --atlas ... --query "..." --importance 6 --confirm
node tools/poee.js relate  --portfolio pf.json --from ep-... --to ep-... --type CAUSES --weight 0.8
node tools/poee.js neighbors --portfolio pf.json --atlas ... --instance ep-...
node tools/poee.js rank    --portfolio pf.json
node tools/poee.js gates   --portfolio pf.json --atlas ...
node tools/poee.js report  --portfolio pf.json --atlas ... --out report.md
node tools/poee.js export  --portfolio pf.json --atlas ... --out artifact.json
node tools/poee.js brief   --portfolio pf.json --atlas ... --instance ep-...
```

Демо: `node tools/poee.js demo --atlas data/atlas/problem-slice.json --out data/atlas/problem-demo-portfolio.json`.

## 13. Офлайн, хранение, безопасность

- Страница работает из статического релиза; сеть не требуется.
- `localStorage` ключ `u3ve.problem.portfolio.v1`; порт хранится через
  `U.LocalStoragePort`.
- Никакого `eval`, `new Function`, внешних CDN, скрытых запросов.
- CSP страницы: `default-src 'self'`, без `unsafe-eval`.
- Артефакты содержат `source`, `atlasId`, `version`, `digest` (FNV-1a / CanonicalJSON).
- Экспорт не содержит секретов; импорт валидируется до замены портфеля.

## 14. Тесты и гейты

`node tools/poee-check.js` — 63 проверки на синтетическом атласе:

- стеммер и концепты;
- валидация атласа, иерархия;
- alignment, exact match, отказ `new-node`, диагностики;
- many-to-many, duplicate warning;
- профиль и разделение осей;
- типизированные связи, запрет неизвестного типа;
- локальный/системный приоритет, направление `DEPENDS_ON`;
- структура, циклы, тензор, матрица, слои;
- сценарий;
- gates, трассируемость, skeleton;
- детерминированный digest;
- AI не подтверждает;
- отклонённый узел не предлагается;
- демо-срез валиден и не подменяет корпус.

Гейт зарегистрирован в `tools/gates.sh` как `poee`.
Полный: `bash tools/gates.sh --fast` (браузерные гейты требуют Playwright).

## 15. Бизнес-модель: Problem-to-Prototype

1. Предприятие проходит диагностику и формирует портфель.
2. При достижении готовности (gates + ТЗ + критерии приёмки) компания бесплатно
   выкатывает **ограниченный прототип** ключевого функционала.
3. Прототип — не бесплатная промышленная разработка. Границы:
   - ограниченный функционал и объём;
   - права на универсальные математизаторы, движки и библиотеки определены отдельно;
   - промышленная эксплуатация — отдельное соглашение, безопасность, производительность,
     интеграции, ответственность.
4. Предприятие получает: профиль проблем, связи, ранжированный портфель, модели,
   архитектуру, ТЗ, работающий прототип.
5. Компания получает: понимание проблем, спецификацию, доказательную базу, снижение
   неопределённости, демонстрацию результата, обоснованную оценку внедрения.

## 16. Ограничения v0.1

- Срез атласа — 286 узлов, не весь Atlas; полный импорт требует отдельного конвейера.
- Нет авторизации, многопользовательской БД, pgvector, серверного API.
- AI-ассистент офлайн-правиловой; внешний LLM не подключён.
- Нет плотного тензора и обученных моделей; только разреженные проекции.
- Нет автоматической генерации промышленного ТЗ; есть черновик требований и Markdown-отчёт.
- Нет матричного режима `problem × подразделение`.
- Семантика русская/английская, ограниченный словарь концептов; это не LLM-эмбеддинг.

## 17. Критерии приёмки v0.1

1. Инженер, не участвовавший в создании атласа, может найти узел, прочитать паспорт,
   уточнить его под предприятие и добавить экземпляр.
2. Один экземпляр может быть связан с несколькими узлами; один узел — с несколькими
   экземплярами.
3. Сходство, значимость, тяжесть, срочность, частота, уверенность и полнота — разные оси.
4. Портфель хранит типизированные связи с происхождением и статусом.
5. Ранжирование воспроизводимо; `band` показывает неустойчивость.
6. Тензор пересобирается из графа и совпадает с `slice`/`matricize`.
7. Семь gates возвращают `pass|conditional|blocked` с причинами.
8. Трассируемость показывает цепочку проблема → требование → компонент → тест.
9. AI не может подтвердить утверждение; отклонённые узлы не предлагаются снова.
10. `node tools/poee-check.js` и `bash tools/gates.sh --fast` проходят.

## 18. Следующие шаги

- P0.2: матричный режим, сценарные прогоны в UI, импорт полного Atlas.
- P1: серверный API, PostgreSQL/JSONB, pgvector, авторизация, рабочие пространства.
- P1: мост к Mathorizer / Solver: `u3ve.problem-brief/1.0` и `u3ve.model-request/1.0`.
- P2: Problem Model Integration Engine (общие переменные, единицы, горизонты, интерфейсы).
- P2: генератор ТЗ с требованиями и критериями приёмки, трассируемыми до проблем.
- P3: Universal Model Compiler и промышленная архитектура.

## 19. Приложение: демо-срез

`data/atlas/problem-slice.json`:

- 286 узлов: 244 problem, 25 section, 13 domain, 3 block, 1 root;
- 929 навигационных связей;
- 244 проблемы, 3 solved, 275 open, 8 unknown;
- слои: technological 180, regulatory 48, organizational 30, physical 18, information 6, meta 4;
- источник: `https://atlas.emd.energy/`.

`data/atlas/problem-demo-portfolio.json` — 3 экземпляра, 2 предложенные связи.

Демо не является данными предприятия. Оно показывает механизм, а не выдаёт пример за
результат.

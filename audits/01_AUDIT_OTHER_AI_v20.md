# Аудит версии U3VE, собранной другой нейросетью

**Объект:** архив `u3ve-model-stand-v20` (по факту гибрид `v20.1` + документы `TZ_V21` + `Deriver 1.1`).
**Источник:** Google Drive, файл `1StxyTI2fDqSonKHbTrVfyNYQ_vSODzFG`.
**Дата аудита:** 2026-12-11.
**Режим:** статический и исполняемый аудит распакованного дерева, без доверия к README и без изменения исходников.

---

## 1. Краткий вердикт

Это сильная **исследовательская** ветка, но не готовый релиз.

| Аспект | Оценка | Комментарий |
|---|---:|---|
| Онтология и постановка задачи | 9/10 | Deriver, архетипы, value-bank и параметрическая карта — это настоящий слой моделей, а не косметика |
| Инженерная зрелость | 6/10 | Много кода и гейтов, но релизные гейты красные, часть сборщиков не запускается |
| Воспроизводимость | 4/10 | Ключевые инструменты требуют отсутствующий `/root/projects/france` и отсутствующий `work/harness.js` |
| Полнота данных | 5/10 | 85 архетипов и 272 серии есть, но привязок 3, решаемых архетипов 1, решённых 0 |
| Документация | 6/10 | Сильные тексты, но версии и цифры расходятся между README, `TZ_V21` и артефактами |
| Безопасность | 8/10 | `eval`/`new Function`/сеть не найдены; 27 предупреждений вокруг `innerHTML` |
| Релизная готовность | 3/10 | `audit-static`, `ui-binding`, `package` падают; `problem` не работает без внешнего корпуса |

**Главный вывод:** в этой версии есть три вещи, которых нет в нашей текущей v21:

1. **Deriver** — вывод соотношений из самих данных, с сертификатами `dof=0`, дубликатами и горизонтами.
2. **Archetype registry** — 85 наборов формул из 1010 узлов, привязка данных к архетипу, а не к узлу.
3. **Series-time / series-index binding + unit provenance** в компиляторе постановок.

Но эту ветку нельзя просто «взять и выпустить»: её релизный контур не сходится, а заявленные цифры местами не совпадают с артефактами.

---

## 2. Метод аудита

Что реально выполнялось:

```bash
# распаковка
python3 -m zipfile -e <drive-file> audit_other/

# инвентаризация
diff file-lists ours other
wc -l assets/**/*.js
grep FRANCE_ROOT /root/projects
node --check ...

# гейты
bash tools/gates.sh --fast
node tools/audit-static.js
node tools/ui-binding-check.js
node tools/problem-check.js
node tools/deriver-check.js
node tools/archetype-check.js
python3 tools/package.py --check

# проверка сборщиков
node tools/build-math-defects.js
node tools/build-param-map.js
node tools/build-archetypes.js --check
node tools/decide-archetypes.js
```

Браузерные Playwright-гейты не запускались: в окружении нет Python с Playwright. Это ограничение зафиксировано, а не замаскировано.

---

## 3. Что представляет собой архив

### 3.1. Размер и состав

| Показатель | Значение |
|---|---:|
| Файлов в архиве | 377 |
| Размер загруженного zip | 14 046 624 байт (≈13.4 MiB) |
| JS-файлов | 160 |
| JS-строк | 56 538 |
| Markdown-документов в корне | 76 |
| Node-гейтов | 31 |
| Python-гейтов | 4 |
| E2E-скриптов | 7 |
| `*-check.js` | 27 |
| Версия в UI | `v20.1` |
| Версия в документах | `TZ_V21`, `Deriver 1.1`, `MATHESIS-FRANCE-V21` |
| Версия в README | архив `v14`, хотя код уже v20.1 |

Это уже первый дефект: **единой версии нет**. В одном дереве одновременно живут `v14`, `v20.1`, `v21`, `Deriver 1.1` и кэш-метка `?v=162`.

### 3.2. Новые по сравнению с нашей v21 файлы

Только в этой версии:

```text
ARCHETYPES-FR.md
DECISIONS-FR.md
MATHESIS-FRANCE-V21.md
TZ_V21.md
assets/atlas/deriver-bank.js
assets/synth/deriver-ui.js
assets/synth/deriver.js
data/atlas/archetype-bindings.json
data/atlas/archetypes.json
data/atlas/corpus-fr.js
data/atlas/corpus-fr.json
data/atlas/corpus-nl.js
data/atlas/corpus-nl.json
data/atlas/decisions.json
data/atlas/math-defects.json
data/atlas/param-map.json
data/atlas/value-bank.json
data/fixtures/README-snap.md
data/fixtures/fr-index-sets.snap.json
data/fixtures/fr-value-bank.snap.json
tools/archetype-check.js
tools/axis-probes.js
tools/build-archetypes.js
tools/build-atlas-corpus.py
tools/build-deriver-bank.py
tools/build-math-defects.js
tools/build-param-map.js
tools/decide-archetypes.js
tools/deriver-check.js
tools/rank-archetypes.js
tools/watch_children.sh
tools/watch_unifier.sh
```

Это не косметические файлы. Это отдельный слой: **архетипы → привязки → value-bank → deriver → param-map → решения**.

### 3.3. Чего в этой версии нет из нашей v21

Кратко, подробная матрица — во втором файле:

- финального патча Mathesis: санитизация идентификаторов, слияние balance + influences, `gain_* = 1` для MW/MW, `@data`-привязки `obs_*`, русской лемматизации;
- sealed handoff/transfer, импорта/экспорта bank envelope, `handoff-registry.json`;
- потокового импорта больших файлов;
- обработки bounds в `graph.js` (это регрессия, см. §6.3);
- `Apply discovered equation` в UI;
- диагностики operating point и fallback на solver при `needs-inversion`;
- `tests/run.js` с 72 проверками.

---

## 4. Функциональный аудит

### 4.1. Deriver — сильнейшая часть версии

`assets/synth/deriver.js` — 631 строка, `Deriver 1.1`. Идея: не формула ищет числа по имени, а **данные предъявляют соотношение**.

Проверено на коммитнутом `data/atlas/value-bank.json`:

| Показатель | Значение |
|---|---:|
| Датасетов | 23 |
| Серий | 272 |
| Точек | 27 507 |
| Сертифицированных identities | 1 |
| Taxonomy bridges | 19 |
| Прямых bridges | 17 |
| Rollup bridges | 2 |
| Дубликатов рядов | 2 |
| Fitted relations | 0 |
| Near misses | 14 |
| Untestable pairs | 44 960 |
| Untestable classes | 3 |
| Горизонтов | 23 |
| Пар горизонтов | 133 |

Пример настоящей находки:

```text
TOTAL = Σ(BIOMASS + FOSSIL_GAS + ... + WIND_ONSHORE)
21 наблюдение, max |Δ| = 0, dof = 0
```

Это не подгонка: коэффициенты все равны 1, свободных коэффициентов нет.

Сильные стороны:

- **Явная граница:** findings не подставляются в постановку, только показываются и копируются.
- **Дубликаты — дефект данных, а не закон:** `Italy == Switzerland` не выдаётся за тождество.
- **Горизонты называются числом:** если у consumption 1488 часов, а у generation 21 и пересечения нет, это печатается как причина, а не как «0 находок».
- **Кросс-датасетная подгонка запрещена:** разрешено только точное тождество; fitted — только внутри датасета и при `n >= 10*dof`.
- **Размерность важнее числа:** `МВт ≠ МВт·ч`; `unit_conflict` не прячется.
- **UI-панель `From data`** есть на `index.html`, `synthesis.html`, `mathesis.html`; она показывает relations, bridges, near misses, duplicates, horizons и copy JSON.

Ограничения:

- `seriesMap` в Deriver читает `points`, `values` или `data` как массив объектов; «голые» кривые payload в форме `years[] + values[]` он сам не разворачивает. Для `value-bank` это не проблема (там `points`), но для живого `payload.series` — ограничение.
- `stampOf` использует `Date.parse`; для ISO без часового пояса результат зависит от локальной зоны машины. Для текущего банка с offset это не проявилось, но детерминизм ядра здесь не абсолютный.
- 44 960 untestable pairs — это не «шум», а измерение: большая часть пар не имеет общего окна. Это честно, но означает, что слой пока чаще объясняет, почему нельзя, чем даёт новое уравнение.

### 4.2. Archetype registry — правильная онтология, но мало привязок

`data/atlas/archetypes.json` (244 KiB) собран из France payload:

| Показатель | Значение |
|---|---:|
| Узлов всего | 1 810 |
| Узлов с математикой | 1 010 |
| Формул | 2 943 |
| Уникальных архетипов | 85 |
| Максимальное повторение | ×78 |
| Архетипов, разделённых узлами | 60 |
| Групп с расходящимся summary | 32 |
| Архетипов с name overlap | 0 |
| Всего открытых символов | 864 |
| Объявленных привязок | 3 |
| Недействительных привязок | 0 |
| Архетипов с привязками | 2 |
| Архетипов, решаемых из данных | 1 |
| Узлов за решаемым архетипом | 78 |

Проверка целостности вручную:

```text
archetypes = 85
sum(nodes) = 1010
unique(node_ids) = 1010
nodes_with_math = 1010
formulas_total = 2943
max_reuse = 78
```

Это сходится. Ключевая ценность: **модель — это набор формул, а узел — экземпляр модели**. Привязка к 85 архетипам вместо 1810 узлов — правильный масштаб.

Но зрелость слоя низкая:

- привязок **3**, а не 85;
- решаемых архетипов **1** (A60, 78 узлов), а не 85;
- `decisions.json` говорит: **0 решённых**;
- A60: `CV_c` закрыт на 12 из 15 элементов, `sigma_ast_g` — частичная оценка, а не решение;
- `DECISIONS-FR.md` честно пишет «полностью решаемых 0».

То есть слой **спроектирован** лучше, чем **наполнен**. Это не провал: это измеренный долг. Но маркетинговое утверждение «атлас решается из данных» пока неверно.

Дополнительно:

- `archetype-check.js` (16 проверок) проверяет полноту, сжатие, отсутствие name-overlap, свежесть артефактов, но **свежесть пропускается**, если нет `/root/projects/france/data/payload/payload.json`. В чистом окружении гейт печатает `ARCHETYPE CHECK SKIPPED` и всё равно PASS — это слепое пятно.
- `build-archetypes.js --check` в нашем прогоне: `ARCHETYPE CHECK SKIPPED · нет банка /root/projects/france/...`. Значит «артефакты свежи» в этом окружении не доказано.

### 4.3. Value bank

`data/atlas/value-bank.json`:

| Показатель | Значение |
|---|---:|
| Схема | `u3ve.valuebank/1.0` |
| Датасетов | 23 |
| Серий | 272 |
| Точек | 27 507 |
| Размер JSON | 886 122 байт |
| Единицы | `МВт` 219, `°C` 26, `км/ч` 13, `МВт·ч` 10, пусто 4 |
| Границы | `read-only: findings not applied (ADR-016 / INV-1)` |

Это хороший воспроизводимый снимок. Но он **не является** банком значений постановок: это наблюдения, а `param-map` показывает, что 86 имён постановок не имеют прямого соответствия.

### 4.4. Param map — предложения, не связывание

`data/atlas/param-map.json`:

| Показатель | Значение |
|---|---:|
| Schema | `u3ve.param-map/0.1` |
| Status | `proposals-only — ничего не применено` |
| Недостающих имён | 86 |
| Имён с кандидатом | 12 |
| Форм, которые можно разблокировать | 2 340 (заявлено) |
| `forms_total` | `null` |
| Применено | 0 |

Сильные стороны:

- кандидаты подбираются по **размерности и наличию формы-потребителя**, а не по похожести строк;
- `strength: weak/none` показывает, что это гипотеза;
- ничего не подставляется автоматически.

Слабые стороны:

- `forms_total: null` — сводка неполная;
- 12 кандидатов из 86 — это не мост, а начало моста;
- `forms_unlockable: 2340` выглядит как обещание, но не проверено на решении;
- в документах `TZ_V21` фигурирует 270 форм, в `math-defects` — 311, в param-map — `null`. Единой базы счёта нет.

### 4.5. Math defects — правильный класс дефекта, но артефакт неполный

`data/atlas/math-defects.json` (521 байт):

```json
{
  "corpus": "fr",
  "forms": 311,
  "solved": 0,
  "by_class": {
    "decision-unbound": 44,
    "missing-value": 267
  },
  "fixable_by_binder": 44,
  "names_to_declare": 2,
  "node_samples": ["N2G03", "N2G04", "..."]
}
```

Что хорошо:

- разделены **дефект постановки** (`decision-unbound`) и **дефект данных** (`missing-value`);
- 44 формы названы чинимыми одной правкой binder;
- 2 имени к объявлению — конкретная работа, а не «нужны данные».

Что плохо:

- в JSON нет `list` форм, хотя `harvest()` его собирает; записывается только сводка;
- нельзя проверить по артефакту, какие именно 44 формы и какие `declared_elsewhere` имена;
- `TZ_V21` говорит о 270 формах, артефакт — о 311; это разные снимки/итерации, но версия не зафиксирована;
- `build-math-defects.js` **не запускается** в поставке: требует `work/harness.js`, которого нет в архиве (см. §6.1).

### 4.6. Decisions

`data/atlas/decisions.json`:

| Показатель | Значение |
|---|---:|
| Архетипов в реестре | 85 |
| С семейными привязками | 1 |
| С binding-only | 1 |
| Решённых архетипов | 0 |
| Узлов покрыто | 78 |
| Узлов решено | 0 |
| Строк всего | 2 |
| Строк решено | 0 |
| Unresolved | 2 |

`DECISIONS-FR.md` показывает A60 `CV_c`: 12/15 значений, `sigma_ast_g` — оценка. Это честно, но это **не** решение системы. Слой находится в состоянии «механизм есть, деклараций нет».

### 4.7. Problem compiler — здесь есть реальные новые функции

В `assets/synth/problem.js` (4 155 строк) по сравнению с нашей v21 добавлены:

1. **`series-time`** — привязка ряда к члену семейства по объявленной оси времени; finer-ряд (15 минут) связывается по часу, а не по позиции.
2. **`series-index`** — позиционная привязка, только при равенстве длины семейства и ряда.
3. **Отказы вместо усечения:** `series-ambiguous`, `series-gap`, `series-hole`, `series-length`.
4. **Чтение «голых» кривых** `years[] + values[]` из payload, а не только `points`.
5. **Нормализация времени** `YYYY-MM-DDTHH` без `Date`, с epoch ms/s, ISO и offset.
6. **`declared_elsewhere`** — если binder объявил `u_t`, а строки говорят `u_ch/u_dis`, отказ называет имена, которые надо объявить.
7. **`units_unknown` и `bound[].unit`** — каждое связывание несёт единицу источника; число без единицы видно отдельно.
8. **Имена множеств не считаются величинами:** `\mathcal S` не попадает в параметры.
9. **Nested sum fix в `assets/expr.js`:** вложенный сумматор по той же оси больше не теряет ряд и не даёт 0 вместо разброса.

Это существенные функциональные улучшения. Они подтверждены гейтом `problem-check`: 58 проверок прошли, включая §6.6a–j. Три падения — из-за отсутствующего внешнего корпуса, не из-за логики (см. §6.2).

### 4.8. Unify

`assets/synth/unify.js` (1 352 строки) добавлены:

- `times` в `bindValues`;
- `units` рядом со скалярами;
- обработка `overflow` для строк, а не только форм;
- `unaccounted_rows`/`unaccounted_forms` с именами, чтобы падение coverage было ремонтопригодным;
- `units_unknown` в отчёте.

Это правильные исправления, но они работают только вместе с новым `problem.js`; по отдельности их нельзя переносить.

### 4.9. UI

Новое:

- кнопка **`From data`** на `index.html`, `synthesis.html`, `mathesis.html`;
- модальная панель Deriver: scope, run, copy findings, relations, bridges, near misses, duplicates, horizons;
- ссылка **`Archetypes`** в `synthesis.html` на `ARCHETYPES-FR.md`.

Чего нет:

- отдельной панели архетипов (реестр есть как JSON/MD, но не как рабочий экран);
- импорта/экспорта bank envelope, transfer journal, `Send bank back` — это наши функции;
- `Apply discovered equation` — это наша функция;
- больших файлов через streaming — это наша функция.

---

## 5. Качество кода и архитектуры

### 5.1. Сильные стороны

- Чёткое разделение: `Deriver` — только findings, `Problem` — компиляция/связывание, `Unify` — система, `DeriverUI` — только рендер. Гейт `deriver-check` проверяет, что панель не содержит собственного решателя/МНК/`eval`.
- Детерминизм: нет `Math.random`, `crypto`, сети, `fetch`, `eval`, `new Function`.
- Много проверок на семантику, а не на «зелёный цвет»: `dof=0`, `name_overlap=0`, `unit_conflict`, `declared_elsewhere`.
- Артефакты имеют `--check` и schema.

### 5.2. Слабые стороны

| Проблема | Факт | Риск |
|---|---|---|
| Монолитный `problem.js` | 4 155 строк / 241 KiB | Высокая цена изменения, конфликты, сложно ревьюить |
| Generated `deriver-bank.js` | 865 KiB / 26 строк | Одна строка на сотни килобайт; diff нечитаем, код-ревью невозможно |
| `corpus-nl.json` | 3,0 MiB | Не загружается страницами, но лежит в архиве; раздувает поставку |
| Payload страниц | index 4,10 MB, synthesis 2,87 MB, mathesis 1,73 MB скриптов | Тяжёлый первый рендер, особенно на mathesis |
| `Date.parse` в Deriver | зависит от локальной зоны для ISO без offset | Потенциальная недетерминированность |
| Нет `tests/run.js` | 31 gate, но нет единого test runner | Регрессии ловятся гейтами, но не unit-тестами |
| `archetype-check` skip | без FR-корпуса freshness не проверяется | Гейт зелёный на потенциально устаревшем артефакте |

---

## 6. Дефекты и блокеры

### 6.1. Сборщики не запускаются в поставке

`tools/build-math-defects.js` и `tools/build-param-map.js` требуют:

```js
const { boot } = require(path.join(ROOT, "work/harness.js"));
```

Файла `work/harness.js` в архиве нет. Проверено:

```text
Error: Cannot find module '.../work/harness.js'
```

Следствие: артефакты `math-defects.json` и `param-map.json` нельзя пересобрать из поставки. Это **P0** для воспроизводимости.

### 6.2. Внешний корпус `/root/projects/france`

`problem-check` падает 3 раза:

- `FR payload absent: /root/projects/france/data/payload/payload.json`;
- `EACCES: permission denied, open ...payload.json`;
- `N2G03: ...` — тот же внешний корпус.

`decide-archetypes.js` падает:

```text
DECIDE FAILED: EACCES: permission denied, scandir '/root/projects/france/data/bank/datasets'
```

`build-archetypes.js --check` печатает `SKIPPED`, но `archetype-check` всё равно PASS.

Это не обязательно дефект логики, но это дефект **поставки**: чистый архив не воспроизводит свои же данные и не проходит свой же `problem`-гейт.

### 6.3. Регрессия `graph.js`: bounds снова считаются уравнениями

В нашей v21 `graph.js` явно исключает `constraint/inequality` из структурной матрицы:

```js
var isBound = e.kind === "constraint" || e.kind === "inequality" || e.op === "<=" || e.op === ">=";
var eqs = allRelations.filter(e => !isBound(e));
var bounds = allRelations.filter(isBound);
```

В этой версии этой логики нет: constraints попадают в `eqs`. Это видно в diff и подтверждается падением `ui-binding`:

```text
FAIL stats/delta read the diagnosis the same way panel 02 does:
{"unknowns":34,"missing":20,"equations":30,"verdict":"underdetermined","rank":7,...}
[34,7,30] !== [30,5,28]
```

То есть это **не просто устаревший baseline**, а реальная регрессия: bounded model снова выглядит overdetermined/underdetermined не так, как должен. `graph-check` при этом проходит (48 проверок), значит гейт не поймал регрессию, а поймал `ui-binding`.

### 6.4. `audit-static` — AGENTS.md сломан

`AGENTS.md` содержит одну строку:

```text
/root/projects/universal/AGENTS.md
```

Это не память репозитория, а абсолютный путь. `audit-static` валится с high-confidence:

```text
[FAIL] docs.agents · AGENTS.md — AGENTS.md is an absolute path, not repository memory
```

Следствие: агенту, открывшему этот архив, не передаётся контекст репозитория; а release-gate не проходит.

### 6.5. `package` — манифест устарел

`python3 tools/package.py --check`:

```text
[FAIL] assets-manifest.json is stale: +0 -113 ~0
[FAIL]   - assets/app.js
[FAIL]   - assets/atlas/atlas-data.js
...
PACKAGE CHECK FAILED · 8 problem(s)
```

Манифест содержит 113 модулей, а дерево — больше. Standalone-артефакты при этом «fresh», но пакет не сходится. Это **P0** для выпуска.

### 6.6. `ui-binding` — baseline и/или регрессия

Кроме §6.3, тест сам говорит:

```text
FAIL stats/delta ... N2G03 baseline moved
```

Даже если baseline обновить, нужно сначала объяснить, почему `unknowns/rank/equations` изменились. Иначе это не починка, а подгонка теста под дефект.

### 6.7. Версии и цифры расходятся

| Источник | Версия/цифра |
|---|---|
| `index.html`, `assets/app.js` | `v20.1` |
| `TZ_V21.md` | `v21` |
| `Deriver` | `1.1` |
| `README` packaging | архив `v14` |
| cache query | `?v=162` |
| `TZ_V21` bridges | 5 |
| `archetypes.json` bridges | 19 |
| `TZ_V21` forms | 270 |
| `math-defects.json` forms | 311 |
| `param-map.forms_total` | `null` |

Это не «мелкий косметический шум»: по этим числам принимаются решения о готовности.

### 6.8. `math-defects` не содержит списка форм

`build-math-defects.js` собирает `list` форм, но пишет в JSON только агрегаты. Для T21.1 («реестр дефектов по каждой форме») артефакт недостаточен. Нужно либо писать `list`, либо явно назвать артефакт «summary».

### 6.9. `param-map` неполный

`forms_total: null`, 12 кандидатов из 86, `forms_unlockable: 2340` не проверено на фактическом решении. Это proposal, а не мост. В отчёте это надо называть так же, как в коде.

---

## 7. Безопасность

`node tools/security-check.js`:

```text
SECURITY CHECK PASSED · 27 reviewable warning(s)
```

Что проверено:

- нет `eval`/`new Function`;
- нет `fetch`/`XMLHttpRequest` в ядре;
- нет `Math.random`/`crypto`;
- CSP-проверки;
- postMessage origin warnings.

Что осталось:

- 27 предупреждений `innerHTML` без очевидного escaper; в `deriver-ui.js` вызовы используют `esc()` и шаблоны, но статический анализ не может это доказать;
- `AGENTS.md` — не security, но delivery;
- `audit-static` отдельно предупреждает о 4 `innerHTML` в `app.js`, 7 в `nexus/ui.js`, 2 в `synth/ui.js`, 1 в `deriver-ui.js`.

Критичных RCE/сетевых утечек не найдено.

---

## 8. Соответствие заявленным требованиям

| Требование | Статус | Доказательство |
|---|---|---|
| Банк формул из разрозненных фрагментов | ✅ | 2 943 формулы → 85 архетипов |
| Банк переменных и значений | ✅ | 214 символов в `value-bank` (по TZ), 272 серии в снимке |
| Локальный движок сборки системы | ✅ | `unify 13`, `kernel 31` |
| «Все уравнения решаются» | ⚠️ | механизм есть, `decisions.solved = 0` |
| Соотношения из данных | ✅ | 1 identity + 19 bridges, 0 fitted |
| Привязка атласа к данным | ⚠️ | 3 bindings, 1 decidable archetype, 78 nodes |
| Вердикт «решаемо из данных» | ❌ | `decisions.nodes_solved = 0` |
| Математизация как метрика | ⚠️ | реестр есть, UI-панели архетипов нет |
| Единый банк FR/NL | ⚠️ | `corpus-fr`/`corpus-nl` есть, но NL 3 MiB и не в UI |
| Публикация | ❌ | package/ui-binding/audit-static красные |

---

## 9. Оценка по направлениям

| Направление | Оценка | Почему |
|---|---:|---|
| Онтология | 9/10 | Deriver + archetype + value-bank — реальный сдвиг |
| Математическая честность | 9/10 | `dof=0`, `unit_conflict`, `untestable`, `duplicates` |
| Полнота данных | 5/10 | 3/85 привязок, 0 решённых |
| Компилятор постановок | 8/10 | series-time/index, units, `declared_elsewhere` |
| UI | 6/10 | Deriver-панель есть; архетипов и handoff нет |
| Тесты | 6/10 | 31 gate, но нет unit-runner; 4 gate fail |
| Воспроизводимость | 3/10 | нет `work/harness.js`, внешний FR-корпус |
| Релиз | 3/10 | manifest, AGENTS, ui-binding, package |
| Документация | 5/10 | сильные тексты, но версии/цифры расходятся |

**Итог:** 6,5/10 как исследовательский прототип; 3/10 как релизный кандидат.

---

## 10. Что делать по приоритетам

### P0 — без этого нельзя выпускать

1. Починить `AGENTS.md`: положить реальный текст, а не абсолютный путь.
2. Пересобрать `assets-manifest.json` и `tools/package.py`; добиться `PACKAGE CHECK PASSED`.
3. Починить `ui-binding`: вернуть bounds-логику в `graph.js` (или обновить baseline только после объяснения).
4. Добавить `work/harness.js` в поставку или переписать `build-math-defects.js`/`build-param-map.js` на локальный harness.
5. Сделать `problem-check` самодостаточным: положить FR-фикстуру или явно skip с кодом, а не падать.

### P1 — довести слой до продукта

6. Заполнить `archetype-bindings.json` до 85 записей; обновить `decisions` и `decidable`.
7. Записать в `math-defects.json` полный `list`, а не только summary.
8. Довести `param-map` до `forms_total`, проверить `forms_unlockable` на решении.
9. Привести версии к одной: UI, docs, cache, README.
10. Обновить `TZ_V21`/`ARCHETYPES-FR`: 5 vs 19 bridges, 270 vs 311 forms.

### P2 — качество

11. Разбить `problem.js` на модули (reader, bind, series, units, integrity).
12. Вынести `deriver-bank` в загружаемый JSON/чанки; не грузить 865 KiB на каждую страницу.
13. Добавить unit-тесты на `series-time`, `series-index`, `units_unknown`, `duplicates`, `horizons`.
14. Убрать `Date.parse` из детерминированного ядра или явно фиксировать UTC.
15. Добавить UI архетипов (A60/A09, bindings, decidable, horizons).

---

## Приложение A. Ключевые факты

```text
Архив: 377 files, 14,046,624 bytes
JS: 160 files, 56,538 lines
Node gates: 31
Python gates: 4
E2E: 7 scripts
Deriver: 631 lines, 20 checks
Archetype: 16 checks
Problem: 4,155 lines, 58 passed / 3 failed
UI-binding: 1 fail
Audit-static: 1 fail
Package: 8 problems
Security: 27 warnings, 0 critical
```

```text
Archetypes: 85 / 1010 nodes / 2943 formulas
Bindings: 3, invalid 0, decidable archetypes 1, nodes 78
Bridges: 19 (17 direct + 2 rollup), near misses 14
Identities: 1, fitted 0, duplicates 2
Untestable: 44,960 pairs, 3 classes
Value bank: 23 datasets / 272 series / 27,507 points
Math defects: 311 forms, 44 decision-unbound, 267 missing, 0 solved
Param map: 86 missing names, 12 candidates, 2340 unlockable, forms_total null
```

---

## Приложение B. Ограничения аудита

- Браузерные E2E не запускались: нет Playwright. Это не значит, что UI сломан; это значит, что визуальные проверки не подтверждены.
- Внешний France-корпус отсутствовал; поэтому часть проверок `problem`/`decide` не выполнена. Это ограничение среды, но одновременно и дефект поставки.
- Аудит не менял код; все выводы воспроизводимы командами из §2.

# Анализ файлов и изменений v6

Дата: 2026-12-12. Анализ выполнен по фактическому коду, а не по документации.
Проверялись все активные HTML/JS/CSS-файлы, тесты, сборка и точки интеграции.

## 1. Карта активных файлов

| Слой | Файлы | Роль | Изменения v6 |
|---|---|---|---|
| Точки входа | `index.html`, `atlas.html`, `universal-demo.html`, `integration-demo.html` | стенд, Atlas-дерево, universal host, bridge host | `index.html`: locale selector, focus button, basis card, collapse buttons, Atlas tab, v6 scripts |
| Контроллер | `assets/app.js` | state, выбор модели/узла, панели, вкладки, сообщения | locale, focus, card state, atlas selection, basis, grid, `tabAtlas`, v6 payload |
| Стили | `assets/style.css` | тёмная тема, сетка, карточки, responsive | focus layout, sticky inspector, compact mode, readability, node source, basis, atlas table |
| Локализация | `assets/i18n.js` | EN/RU/NL словари и `data-i18n` | новый файл |
| Модели | `assets/models/catalog.js` | 44 модели, реестр, `register/replace` | `normalize()`, infer family, partial params/data/sim |
| Модели | `assets/models/energy.js`, `nodes.js`, `presentation.js` | доменные sim-модели, узлы, Atlas-презентация | без изменений контракта |
| Математика | `assets/expr.js`, `assets/engine/*.js` | AST, analysis, planner, runtime, validation | `runtime-sim.js` — базис, grid, meta; `runtime2.js` — data basis |
| Рендер | `assets/render/*.js` | Three.js, holo, 2D, charts | новый `axis-basis.js`; `app.js` применяет его к generic scene |
| Atlas | `assets/atlas/atlas-data.js`, `atlas-import.js`, `atlas.js` | дерево и адаптер | 47 узлов; новый `atlas-import.js` |
| Интеграция | `assets/integration/u3ve-bridge.js`, `u3ve-universal.js`, `u3ve-embed.js` | SDK и universal config | v6, locale/basis/grid/focus/ui/atlas methods |
| Данные | `assets/data/entsoe.js`, `server/entsoe-proxy.py` | ENTSO-E | без изменений |
| Тесты | `tools/*.js`, `tools/e2e.py`, `tools/ui-audit.py`, `tools/gates.sh` | проверки | новые modular/lint/ui-audit/gates; e2e расширен |
| Сборка | `tools/build-standalone.py`, `build-embed.py`, `package.py` | однофайловая сборка, SDK, архивы | v6, новые файлы в package |
| Legacy | `legacy/firm-stand/*` | исторический прототип | не участвует в сборке и тестах |

## 2. Поток данных

```
URL / config / host message
        ↓
State (nodeId, modelId, treeNode, locale, sim.basis, sim.grid, ui)
        ↓
U.Catalog.normalize → U.Analysis.analyze → U.Runtime.compute
        ↓                         ↓
scene / views / indicators   AxisBasis (sim/data/generic)
        ↓
Holo3D / Scene3D / Canvas2D / charts / panels
        ↓
statePayload → host (u3ve:state)
```

Ключевая граница сохранена: математика не знает о DOM, рендер не знает о
моделях. Новые функции не нарушают эту границу.

## 3. Что проверено по файлам

### `assets/app.js`

* `State` расширен, но старые поля (`surfaceParam`, `motion`, `sweep`)
  сохранены для совместимости.
* `selectNode()` очищает Atlas-контекст; `selectAtlasNode()` задаёт
  `treeNode`, `context`, `presentation`, базовый узел и модель.
* `renderNodes()` теперь строит `NODE SOURCE` из `U.Nodes` + `U.AtlasImport`.
* `renderBasisPanel()` вызывается после `compute()` и при смене языка.
* `compute()` применяет `AxisBasis.permuteScene()` только к generic x/y/z
  сценам; sim/data уже строят поверхность в нужном базисе.
* `setLocale()` обновляет статические `data-i18n` и динамические панели.
* `toggleFocus()` и `applyCardState()` не трогают данные модели.
* `statePayload()` расширен, но не удаляет старые поля.

### `assets/engine/runtime-sim.js`

* `buildHolo()` больше не выбирает ось Y «как получится»: базис приходит из
  `AxisBasis.normalize()`.
* Поддержаны `time × param`, `param × param`, `time × time` (заменяется на
  param), произвольный output.
* `nx/ny` из `simState.grid`; `chart` ограничивает длину линий.
* `holoMeta` содержит `basis`, `xDim/yDim/zDim`, `surfaceParam`, `output`,
  `deforms`, `baseline`.
* Baseline ghost строится только если изменён не-осевой параметр.
* `meta.grid` показывает фактическое `nx × ny`.

### `assets/engine/runtime2.js`

* `families.data` строит поверхность `x × series × value` или
  `series × x × value`.
* `scene.basis` и `scene.axes` отражают выбранный базис.
* Линейный вид не меняется: 2D-график всегда `x` по горизонтали.

### `assets/render/axis-basis.js`

* `info()` описывает доступные измерения для sim/data/generic.
* `normalize()` гарантирует валидный и уникальный базис.
* `permuteScene()` переставляет вершины, нормали, линии, точки, стрелки,
  bounds и подписи для generic-сцен.

### `assets/models/catalog.js`

* `normalize()` — идемпотентная функция; `register()` всегда её вызывает.
* `inferFamily()` сначала учитывает `sim`, затем `data`, затем выражения.
* Частичная sim-модель получает `series`, `stacked`, `radar`.
* Частичная data-модель из массива строк/чисел получает `x` и `series`.
* Встроенные 44 модели проходят smoke без изменений.

### `assets/atlas/atlas-data.js` и `atlas-import.js`

* 47 узлов, 18 дополнительных площадок, 4 partial-узла.
* `atlas-import.js` не импортирует Atlas-код в ядро; это тонкий адаптер.
* Fallback: `defaultModelId` → доступные `modelIds` → `U.Nodes.byId[modelNode].defaultModel`.
* `stats()` даёт прозрачную картину: total / withModel / partial / modelLess.

### `assets/i18n.js`

* Словари плоские, ключи совпадают; `lint.js` проверяет паритет.
* `apply()` обрабатывает `data-i18n`, `data-i18n-placeholder`,
  `data-i18n-aria`, `data-i18n-title`.
* Неизвестный ключ возвращает сам ключ, неизвестный язык — `en`.

### `assets/style.css`

* v6-блок добавлен в конец, старые правила не удалены.
* `body.stage-focus` скрывает chrome и фиксирует сцену/инспектор.
* `.inspector` получил sticky + собственный скролл.
* `.card.collapsed`, `.params-first`, `body.sim-compact` — новые состояния.
* Типографика увеличена точечно, без изменения структуры сетки.

### Интеграция

* `u3ve-bridge.js` v6: URL `locale`, новые методы, custom element attrs.
* `u3ve-universal.js` v6: `locale` в `mount`, версия 6.0.
* `u3ve-embed.js` пересобран, размер ~29 КБ.
* `u3ve-standalone.html` пересобран, ~1.15 МБ.

## 4. Совместимость

| Контракт | Статус |
|---|---|
| `?node=&model=` | сохранён |
| `?treeNode=&context=` | сохранён |
| `surfaceParam` | сохранён как alias; основной контракт — `basis` |
| `motion` | сохранён; добавлен `basis` |
| `u3ve:setParam` / `setParams` | оба работают (setParam был добавлен в v4) |
| `u3ve:ready` version 5.0 | заменён на 6.0; schema 6.0 |
| `statePayload.plan` | сохранён |
| `U.Catalog.register` | принимает полный и частичный ModelSpec |
| `U.Nodes` | остаётся 4 базовых узла; Atlas не добавляется в `U.Nodes` |

## 5. Найденные ограничения

1. `axis-basis` для generic-сцен переставляет координаты, но не меняет
   математический смысл цвета/нормалей за пределами перестановки.
2. `data`-поверхность требует ≥ 2 серий и одинаковой длины; иначе остаётся
   2D-вид — это осознанное поведение.
3. `sim`-модель без параметров не строит holo-поверхность; остаются 2D-виды.
4. Atlas-узлы без модели получают fallback, а не «пустой экран»; это
   продуктовое решение, а не дефект.
5. Переводы покрывают интерфейс, но не названия моделей/узлов и не тексты
   анализа/плана, которые генерируются на английском.

## 6. Вывод

Изменения локальны для продуктового слоя: каталог, состояние, панели,
Atlas-адаптер, i18n, тесты. Математическое ядро и рендер не переписаны.
Риск регрессии снижен тем, что старые поля и URL-контракты сохранены, а все
прежние проверки продолжают проходить.

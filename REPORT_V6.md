# Отчёт о доработке U3VE v6

Дата: 2026-12-12. Репозиторий: `u3ve-model-stand-v3`. Итог: все заявленные
доработки реализованы, старые контракты сохранены, все гейты проходят.

## 1. Коротко

| Замечание | Что сделано | Проверка |
|---|---|---|
| «Полноэкранный 3D-график» | режим `body.stage-focus`: сцена на весь экран, правая колонка управления остаётся; `F`/`⛶`, выход `Escape` | e2e: сцена > 800×800, панель SIMULATION видна, Escape выходит |
| «Скроллинг параметров» | `inspector` sticky + собственный скролл; карточки сворачиваются; `PARAMETERS` можно поднять наверх; при прокрутке включается `sim-compact` | e2e + ui-audit |
| «Выбор осей 3D» | новый `axis-basis.js`: X/Y/Z из времени, параметров, серий, выходов; для generic — перестановка x/y/z | sim-check, e2e, ручная проверка |
| «Модели в разном виде» | `U.Catalog.normalize()`: formula-only, params-массив, data-массив, partial sim | `tools/modular-check.js` |
| «Больше узлов Atlas» | 47 узлов, 18 площадок, 4 partial; селектор `NODE SOURCE`, вкладка `Atlas nodes`, fallback модели | e2e: 47 строк, выбор узла, Open |
| «Переводы заранее» | `assets/i18n.js` EN/RU/NL + `?locale=`, config, topbar, postMessage, localStorage | lint + e2e |
| «Протестируй кнопки» | `tools/ui-audit.py`: 66 контролов, 0 page errors | UI AUDIT PASSED |
| «Линтеры и гейты» | `tools/lint.js`, `tools/gates.sh`, новые проверки в package | LINT PASSED, ALL GATES PASSED |

## 2. Что добавлено

### Новые файлы

* `assets/i18n.js` — словари EN/RU/NL и применение `data-i18n*`.
* `assets/render/axis-basis.js` — контракт базиса и перестановка generic-сцен.
* `assets/atlas/atlas-import.js` — адаптер Atlas → модели, путь, статистика.
* `tools/modular-check.js` — контракт частичных моделей.
* `tools/lint.js` — структурный линтер без npm.
* `tools/ui-audit.py` — клик-аудит контролов.
* `tools/gates.sh` — единый прогон.
* `TZ_V6.md`, `ANALYSIS_V6.md`, `REPORT_V6.md`, `INTEGRATION_EH3.md`,
  `UI_AUDIT_V6.md`, `LINT_GATES_V6.md`.

### Изменённые файлы

* `index.html` — кнопка фокуса, locale selector, `3D BASIS`, collapse-кнопки,
  вкладка `Atlas nodes`, `NODE SOURCE`, v6 script tags.
* `assets/app.js` — `setLocale`, `toggleFocus`, `renderBasisPanel`,
  `renderNodes`, `selectAtlasNode`, `tabAtlas`, `applyCardState`, `applyStart`,
  `syncSimControls`, `holoTuneHTML`, `simTargetsHTML`, grid, v6 payload,
  сообщения `setLocale`/`setBasis`/`setGrid`/`setFocus`/`setUi`/`setAtlasNode`.
* `assets/style.css` — focus, sticky inspector, compact, читаемая типографика,
  node source, basis, Atlas table, collapsed cards.
* `assets/models/catalog.js` — `normalize()`, infer family, partial sim/data,
  `register()`/`replace()`.
* `assets/engine/runtime-sim.js` — базис, grid, output, meta, baseline.
* `assets/engine/runtime2.js` — базис data-поверхности.
* `assets/atlas/atlas-data.js` — 47 узлов, 18 площадок.
* `assets/integration/u3ve-bridge.js` — v6, новые методы и locale URL.
* `assets/integration/u3ve-universal.js` — v6, locale в mount.
* `assets/integration/u3ve-embed.js` — пересобран.
* `u3ve-standalone.html` — пересобран.
* `universal.config.json` — locale, start.basis, start.grid.
* `README.md`, `UNIVERSAL.md`, `AGENTS.md` — v6.
* `tools/smoke.js`, `sim-check.js`, `universal-check.js`, `e2e.py`,
  `package.py` — новые проверки и файлы.

## 3. Результаты тестов

Финальный прогон `bash tools/gates.sh`:

```
LINT PASSED · syntax, JSON, HTML refs, CSS, i18n, versions, code execution
SUMMARY ok 44 warn 0 fail 0 total 44
ALL CHECKS PASSED
SIM CHECK PASSED · 6 sim models
UNIVERSAL CHECK PASSED · 15 checks
MODULAR CHECK PASSED · partial specs + atlas adapter
E2E PASSED: v6 focus, basis, grid, locale, Atlas, bridge and universal config
UI AUDIT PASSED · 66 controls exercised, 0 page errors
ALL GATES PASSED
```

Что именно проверяет каждый инструмент — в `LINT_GATES_V6.md`.

### Браузерные сценарии

* `#node=energy&model=sim-energy-day` — sim, 8 видов, цели, Play/Step/Reset.
* Фокус: `body.stage-focus`, сцена > 800×800, панель SIMULATION видна,
  `Escape` выходит.
* Базис: X=`param:solarCap`, Y=не X, Z=output; подписи и `holoMeta` совпадают.
* Сетка: `nx=15` → 15×`ny` вершин.
* Locale: RU «Матрица поддержки», NL «Supportmatrix», EN «Support matrix».
* Atlas: 47 строк, `nl-zeeland-hydrogen`, `Open` для `nl-utrecht-grid`.
* Collapse/params-first/scroll-compact.
* `integration-demo.html`: bridge ready/state.
* `<u3ve-stand>`: ready + setMotion.
* `universal-demo.html`: бренд, тема, данные, скрытые фичи, смена сцен.
* `?locale=nl` и `?treeNode=nl-zeeland-hydrogen` — проверены вручную.

## 4. Что осталось ограничением

1. Переводы покрывают интерфейс, но не названия моделей/узлов и не
   сгенерированные тексты анализа/плана (они на английском).
2. `data`-поверхность требует ≥ 2 серий одинаковой длины; иначе остаётся
   линейный вид.
3. `sim` без параметров не строит holo-поверхность; остаются 2D-виды.
4. Generic-базис — это перестановка координат, а не смена математической
   модели; цвет/нормали сохраняются.
5. Atlas-узлы без модели получают fallback и статус `partial`; для продакшена
   лучше задать `defaultModel`.
6. Визуальной регрессии пикселей и тестов Safari/Firefox нет.

## 5. Как запустить

```bash
python3 -m http.server 8000
# http://localhost:8000/index.html?locale=nl#node=energy&model=sim-energy-day
# http://localhost:8000/atlas.html
# http://localhost:8000/universal-demo.html
```

Проверки:

```bash
bash tools/gates.sh          # всё
bash tools/gates.sh --fast   # без Chromium
```

## 6. Внедрение

Краткий план — в `INTEGRATION_EH3.md`: статический `/u3ve/`, iframe или SDK,
CSP, кэш, Atlas-узлы, данные, locale, фокус, откат. Для `energyholland3.progs.store`
рекомендуется `u3ve-standalone.html` + `U3VE.Universal.mount()` с
`origin: location.origin`.

## 7. Артефакты

Сборка:

```
u3ve-model-stand-v6.zip      1.34 MiB, 102 файла
u3ve-model-stand-v6.tar.gz   1.29 MiB
```

Контрольные суммы — в `SHA256SUMS` рядом с архивами. Архив распакован в
`/tmp` и повторно прошёл `gates.sh --fast` и `e2e.py`.

# UI-аудит v6 — клики по контролам

Дата: 2026-12-12. Инструмент: `python3 tools/ui-audit.py` (Chromium через
Playwright). Аудит открывает `#node=energy&model=sim-energy-day`, затем
последовательно кликает видимые контролы. После каждого клика проверяется
наличие `pageerror`; модальные окна закрываются `Escape`; скачивания
отменяются.

## Результат

```
UI AUDIT PASSED · 66 controls exercised, 0 page errors
```

Проверены не «все DOM-кнопки», а все пользовательские сценарии, которые
реально видны в рабочем состоянии. Скрытые кнопки (например, экспорт при
`features.export=false`) пропускаются осознанно.

## Что именно нажималось

| Группа | Контролы | Результат |
|---|---|---|
| Topbar | Support matrix, Architecture, Compose model | модальные окна открываются/закрываются |
| Stage | surface, wire, auto, reset camera, focus on/off | режимы и камера переключаются |
| Tabs | Analysis, Plan, Spec, Validation, Dependencies, Experiments, Atlas | все панели открываются |
| Base nodes | Mobility, Heat, Lab, Energy | модели и параметры пересобираются |
| Model picker | `sim-energy-day` | модель выбирается |
| Simulation | Play, Pause, Step, Reset, All, None, Invert, solarCap, windCap, surface axis, baseline | значения и цели меняются |
| Hologram | grid density, grid opacity, surface alpha | сцена перерисовывается |
| Grid | nx, ny, chart | число вершин и точек меняется |
| 3D basis | X, Y, Z, reset | оси и подписи меняются |
| Locale | RU, NL, EN | интерфейс переводится без перезагрузки |
| Atlas | node source, Atlas tab, Open node | узел и контекст применяются |
| Inspector | collapse/expand sim, controls, indicators, plan; params-first on/off | карточки сворачиваются и меняются местами |
| Workspace | Save experiment, Export scene, Reset | эксперимент сохраняется, файл скачивается, модель сбрасывается |
| Catalog | search, filters sim/math/all, favorite | поиск, фильтры и избранное работают |

## Отдельно проверенные сценарии

* Фокус: сцена > 800×800 при viewport 1440×960, панель симуляции видна,
  `Escape` выходит.
* Прокрутка: при `scrollTop = 360` появляется `body.sim-compact`.
* Параметры: `PARAMETERS` можно поднять над `SIMULATION`; карточки
  сворачиваются.
* Atlas: 47 строк, выбор `nl-zeeland-hydrogen`, `Open` для
  `nl-utrecht-grid`.
* Языки: RU «Матрица поддержки», NL «Supportmatrix», EN «Support matrix».

## Что не является дефектом

* Кнопки, скрытые фича-флагами universal config, не кликаются.
* Кнопки внутри модального окна Compose проверяются отдельно в e2e, а не в
  общем аудите, потому что форма зависит от выбранного семейства.
* Скачивание файла в headless-браузере отменяется; проверяется отсутствие
  ошибки, а не содержимое файла.

## Повторный запуск

```bash
python3 tools/ui-audit.py
# или весь набор:
bash tools/gates.sh
```

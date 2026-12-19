# REPORT v12 — что сделано и как проверено

## 1. Коротко

v12 добавляет **Synthesis Studio**: банк формул/данных → система → решение → проекции → модель в основном стенде.

Это не «ещё одна тема» и не косметика. Добавлено 15-е семейство каталога, новый решатель, новая страница и новый тип графика. Старые 44 модели не сломаны; их стало 45 вместе с `synth-energy-demo`.

## 2. Что появилось

### 2.1 Банк уравнений

`assets/synth/bank.js`:

- разбор строк `x in [min,max]`, `a = 2`, `z = ...`, `constraint ...`;
- комментарии, пустые строки, BOM;
- роли символов: independent/output/parameter/constant/unknown;
- диапазоны, значения, единицы;
- диагностика с номерами строк;
- лимиты: 1200 строк, 160 уравнений, 240 символов;
- защита от `__proto__`/`prototype`/`constructor`;
- `projections` — матрица пар, ориентаций, выходов и видов.

### 2.2 Решатель

`assets/synth/solver.js`:

- явный топологический расчёт;
- неявная квадратная система;
- демпфированный Ньютон;
- численный якобиан;
- ограничения-неравенства как фильтр;
- остаток, итерации, число сбоев;
- warm start от предыдущей точки сетки.

### 2.3 Runtime-адаптер

`assets/synth/synth.js`:

- `resolve()` — анализ + решение;
- `sample()` — сетка, сцена, виды, статистика;
- `toModel()` — ModelSpec с `family:"synthesis"`;
- `openInStand()` — pending-конверт;
- `interp()` — линейная интерполяция datasets;
- виды: `surface3d`, `heatmap`, `contour`, `line`, `parallel`;
- holes вместо нулей при расхождении.

### 2.4 Страница

`synthesis.html` + `assets/synth/ui.js` + `assets/synth/synth.css`:

- редактор банка и пресеты;
- выбор осей/выхода/вида/разрешения;
- 3D-сцена;
- SVG-график;
- таблицы символов и уравнений;
- диагностика;
- кнопка «Open in main stand».

### 2.5 Основной стенд

- `assets/engine/analysis.js` — `synthesis` family, outputs, dependencies, assumptions;
- `assets/engine/planner.js` — план для `synthesis`;
- `assets/engine/validation.js` — проверка сходимости;
- `assets/models/catalog.js` — 15-е семейство;
- `assets/render/charts.js` — `parallel`;
- `assets/render/chart-basis.js` — описание `parallel`;
- `assets/app.js` — pending-модель, `parallel` в `TYPE_MAP`, версия 12;
- `index.html` — ссылка и скрипты, версия 12.

### 2.6 Пресеты

`assets/synth/presets.js`:

- `algebra` — явная линейная система;
- `nonlinear` — окружность + прямая;
- `five` — пять переменных и полная матрица проекций;
- `fragments` — разрозненные формулы;
- `energy` — Atlas-банк;
- `installDemo()` — `synth-energy-demo` в каталоге.

## 3. Проверки

### 3.1 Контрактные

```text
node tools/lint.js                 LINT PASSED
node tools/smoke.js                SUMMARY ok 45 warn 0 fail 0
node tools/sim-check.js            SIM CHECK PASSED · 6 sim models
node tools/universal-check.js      UNIVERSAL CHECK PASSED · 15 checks
node tools/modular-check.js        MODULAR CHECK PASSED
node tools/ingest-check.js         INGEST CHECK PASSED · 14 formats
node tools/data-check.js           DATA CHECK PASSED · 23 checks
node tools/synthesis-check.js      SYNTHESIS CHECK PASSED · 14 checks
```

### 3.2 Браузерные

```text
python3 tools/e2e.py               E2E PASSED
python3 tools/synthesis-e2e.py     SYNTHESIS E2E PASSED
python3 tools/ui-audit.py          UI AUDIT PASSED · 66 controls
python3 tools/ui-theme-audit.py    UI THEME AUDIT PASSED · 10 themes
```

`tools/synthesis-e2e.py` проверяет:

- страница открывается без page errors;
- canvas имеет размер;
- пресет `algebra` решается;
- пресет `five` показывает `10 pairs`;
- вид `parallel` содержит `<polyline>`;
- произвольный банк парсится и решается;
- кнопка «Open in main stand» открывает `index.html`;
- основной стенд видит `family:"synthesis"` и непустую сцену.

### 3.3 Ручной сценарий

```text
index.html#node=lab&model=synth-energy-demo
→ title: Synthesis · Rotterdam energy bank
→ family: synthesis
→ outputs: demand, solar, wind, gas, price, co2, reserve_share
→ views: heatmap, contour, line, parallel
→ scene: 1296 vertices
→ validation: pass
```

## 4. Ограничения

- Нелинейная система решается локально; выбирается одна ветвь.
- Нет размерностной алгебры: `unit` — метаданные.
- Ограничения фильтруют точки, но не решают оптимизацию.
- Нет ОДУ/УЧП в банке.
- Нет экспорта в Modelica/SBML/CellML.
- Нет нескольких корней/continuation.
- Интерполяция данных — первый ряд, без пропусков и экстраполяции.
- Страница студии пока на английском.
- 64×64 нелинейная сетка может быть медленной; UI по умолчанию 36×36.

Это не «скрытые баги», а явные границы v12. Они перечислены в `AUDIT_V12.md` и `FANTASY_REGISTRY_V12.md`.

## 5. Файлы

Новые:

```text
synthesis.html
assets/synth/bank.js
assets/synth/solver.js
assets/synth/synth.js
assets/synth/presets.js
assets/synth/ui.js
assets/synth/synth.css
tools/synthesis-check.js
tools/synthesis-e2e.py
AUDIT_V12.md
TZ_V12.md
REPORT_V12.md
FANTASY_REGISTRY_V12.md
RESEARCH_V12.md
```

Изменённые:

```text
index.html
assets/app.js
assets/engine/analysis.js
assets/engine/planner.js
assets/engine/validation.js
assets/models/catalog.js
assets/render/charts.js
assets/render/chart-basis.js
assets/integration/*.js
assets/data/*.js
assets/i18n.js
atlas.html
integration-demo.html
universal-demo.html
data-demo.html
tools/lint.js
tools/smoke.js
tools/gates.sh
tools/package.py
```

## 6. Как запустить

```bash
cd /workspace/project/u3ve-model-stand-v3
python3 -m http.server 8000
# http://127.0.0.1:8000/synthesis.html
# http://127.0.0.1:8000/index.html#node=lab&model=synth-energy-demo
```

Быстрые ворота:

```bash
node tools/lint.js && node tools/smoke.js && node tools/synthesis-check.js
```

Полные ворота:

```bash
bash tools/gates.sh
```

## 7. Пакет

`tools/package.py` теперь собирает `u3ve-model-stand-v12.zip` / `.tar.gz` и включает:

- все страницы, включая `synthesis.html`;
- `assets/synth/*`;
- `AUDIT_V12.md`, `TZ_V12.md`, `REPORT_V12.md`, `FANTASY_REGISTRY_V12.md`, `RESEARCH_V12.md`;
- `tools/synthesis-check.js`, `tools/synthesis-e2e.py`;
- standalone/embed, если они собраны.

Перед упаковкой выполните:

```bash
python3 tools/build-standalone.py
python3 tools/build-embed.py
python3 tools/package.py
```

## 8. Итог

v12 — это не «добавить ещё один график». Это сделать первый честный шаг к стенду, который умеет собирать модель из фрагментов и показывать не только результат, но и цену результата: остаток, итерации, дырки, ограничения и границы применимости.

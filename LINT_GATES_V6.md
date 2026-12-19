# Линтеры и гейты v6

Дата: 2026-12-12. Все проверки не требуют npm и работают на Node.js 18+ и
Python 3.10+. Браузерные проверки используют Playwright/Chromium.

## 1. Быстрый прогон

```bash
bash tools/gates.sh          # всё, включая Chromium
bash tools/gates.sh --fast   # без e2e и UI-аудита
```

## 2. Что запускается

| Команда | Что проверяет | Ожидаемый результат |
|---|---|---|
| `node tools/lint.js` | синтаксис всех JS, JSON, локальные ссылки HTML, баланс CSS, паритет i18n, версии 6.0, отсутствие `eval/new Function` | `LINT PASSED` |
| `node tools/smoke.js` | 45 встроенных моделей, 4 узла, Atlas ≥ 45, контракты | `45 ok, 0 fail` |
| `node tools/sim-check.js` | 6 sim-моделей, деформация, baseline, базис, grid | `SIM CHECK PASSED · 6 sim models` |
| `node tools/universal-check.js` | CSV/JSON/rows/series/URL адаптеры, `prepare`, locale/basis/grid | `15 checks` |
| `node tools/modular-check.js` | частичные ModelSpec, params-массив, data-массив, partial sim, Atlas fallback | `MODULAR CHECK PASSED` |
| `python3 tools/e2e.py` | каталог, sim, surface axis, baseline, focus, basis, locale, Atlas, collapse, universal host, bridge, custom element | `E2E PASSED` |
| `python3 tools/ui-audit.py` | 66 видимых контролов, 0 page errors | `UI AUDIT PASSED` |

## 3. Линтер: подробности

`tools/lint.js`:

1. `node --check` для `assets/**/*.js`, `tools/**/*.js`, корневых `*.js`.
2. `JSON.parse` для `universal.config.json`, `manifest.json`.
3. Все `src`/`href` в HTML указывают на существующие локальные файлы
   (внешние URL, `data:`, `about:`, `#` пропускаются).
4. Баланс `{`/`}` в `assets/style.css`.
5. Словари EN/RU/NL имеют одинаковый набор ключей; все `data-i18n*` в
   `index.html` существуют.
6. Версии: `index.html` v6.0, `app.js` ready v6.0, bridge 6.0,
   universal 6.0, package v6.
7. В активном коде нет `eval(` и `new Function(`.

Линтер намеренно не проверяет форматирование и не является заменой
ESLint/Prettier: в проекте нет npm-зависимостей, а `node --check` ловит
синтаксические ошибки, которые чаще всего ломают статический стенд.

## 4. Гейты в CI

Пример GitHub Actions:

```yaml
name: u3ve
on: [push, pull_request]
jobs:
  gates:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - run: pip install playwright && playwright install --with-deps chromium
      - run: bash tools/gates.sh
```

Для окружений без браузера используйте `bash tools/gates.sh --fast`; это
всё равно проверяет математику, адаптеры, частичные модели, i18n и версии.

## 5. Что гейты не покрывают

* Визуальную регрессию пикселей (нет snapshot-эталонов).
* Safari/Firefox (e2e запускает Chromium; CSS/JS написаны ES5-совместимо).
* Реальные ENTSO-E ответы (используется demo/фикстуры).
* Нагрузку 81×41 на слабых устройствах (есть верхние границы, но нет
  профилирования в CI).

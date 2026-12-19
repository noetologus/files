# REPORT v11 — доступность, мобильный каталог, данные и безопасность

Дата: 2026-12-12  
Версия: `11.0`  
Статус: реализовано и проверено.

---

## 1. Итог

v11 закрывает края v10, не меняя математическое ядро и каноническую схему
`u3ve.dataset/1.0`:

* **Доступность**: focus trap для обеих модалок, возврат фокуса, ARIA-вкладки
  с клавиатурой, доступные имена canvas/charts/toast, skip-link,
  `:focus-visible`, reduced-motion.
* **Мобильный каталог**: вместо горизонтальной ленты с обрезанными карточками —
  вертикальный список; на 390 px элемент 344 px вместо 35 px.
* **Данные**: парсер тысяч/валют/бухгалтерских отрицательных чисел, больше
  форматов дат и единиц, единая ось для смешанного x, RFC4180 CSV с защитой от
  formula injection, `DataCore.validate`, schema.org JSON-LD.
* **Безопасность**: CSP на пяти публичных страницах; ENTSO-E прокси по
  умолчанию слушает loopback, не отдаёт CORS без настройки, ограничивает
  ответ/кэш/query и отправляет security headers.
* **Согласованность**: динамические счётчики, v11 во всех версиях, 23
  data-контракта, UI-аудит с modal focus/tabs/mobile.

Проверка axe-core WCAG 2.1 AA: **0 нарушений** на `index`, `atlas`,
`data-demo`, `integration-demo`, `universal-demo`, standalone и обеих
модалках.

---

## 2. Что изменено

### 2.1 Доступность

| Файл | Изменение |
|---|---|
| `assets/ui/a11y.js` | новый dependency-free focus trap |
| `index.html` | skip-link, `aria-hidden`, ARIA tabs, canvas label, toast live, `tabindex` для scrollable modal body, favicon |
| `assets/app.js` | trap/release, Arrow/Home/End для вкладок, `aria-pressed` для auto/focus, labels для параметров и cursor |
| `assets/ui/data-panel.js` | trap для data modal, ARIA tabs, labels, localized close |
| `assets/ui/catalog.js` | убраны невалидные `role=tree/treeitem`; каталог стал навигацией с корректными кнопками и `aria-expanded` |
| `assets/style.css` | skip-link, focus-visible, mobile catalog, reduced-motion |

### 2.2 Данные

| Файл | Изменение |
|---|---|
| `assets/data/core.js` | `num`/`isNum`, `parseTime`, CSV quoting + formula neutralization, `validate`, `toJSONLD`, shallow window clone |
| `assets/data/ontology.js` | даты с однозначными месяцами/днями, единицы `Pa/kVA/m³/s/t/h/ppm/rpm` и aliases |
| `assets/ui/data-panel.js` | validation tags, JSON-LD button, BOM CSV, stream status, file limits, relative stream paths |
| `assets/app.js` | `normalizeDataset` валидирует canonical dataset и отклоняет structural errors |

### 2.3 Безопасность

| Файл | Изменение |
|---|---|
| `server/entsoe-proxy.py` | `HOST=127.0.0.1`, CORS unset by default, `MAX_BYTES`, `CACHE_MAX`, query limit, security headers, safe error text |
| `index.html`, `atlas.html`, `data-demo.html`, `integration-demo.html`, `universal-demo.html` | CSP meta |
| `tools/lint.js` | проверка CSP и `a11y.js` |

### 2.4 Версия и документация

* `11.0` в UI, `u3ve:ready`, bridge, universal, package, data-demo, demos.
* Новые `AUDIT_V11.md`, `TZ_V11.md`, `REPORT_V11.md`.
* Обновлены `README.md`, `AGENTS.md`, `ARCHITECTURE.md`, `QUALITY_GATES.md`,
  `DATA_INTEGRATION.md`, `ENTSOE.md`.

---

## 3. Проверки

| Gate | Команда | Результат |
|---|---|---|
| Lint | `node tools/lint.js` | PASSED |
| Models | `node tools/smoke.js` | 44 ok, 0 warn, 0 fail |
| Simulation | `node tools/sim-check.js` | 6 sim models |
| Universal | `node tools/universal-check.js` | 15 checks |
| Modular | `node tools/modular-check.js` | PASSED |
| Ingestion | `node tools/ingest-check.js` | 14 formats |
| Data | `node tools/data-check.js` | **23 checks** |
| E2E | `python3 tools/e2e.py` | PASSED |
| Ingestion E2E | `python3 tools/ingest-e2e.py` | PASSED |
| Data E2E | `python3 tools/data-e2e.py` | PASSED |
| Themes | `python3 tools/ui-theme-audit.py` | 10 themes, 0 fail |
| UI audit | `python3 tools/ui-audit.py` | 66 controls, 0 page errors, modal focus, tabs, mobile |
| Page scan | Playwright, 6 pages | 0 page errors, 0 console errors, 0 CSP violations |
| Axe WCAG 2.1 AA | axe-core 4.10, 7 surfaces | 0 violations |
| Proxy | `curl /health` | loopback, no CORS default, `nosniff`/`no-referrer`/`DENY` |

### Мобильные измерения

| Метрика | v10 | v11 |
|---|---|---|
| `#catalog.scrollWidth / clientWidth` | 701 / 390 | 390 / 390 |
| `.catalog-item` width | ~35 px | 344 px |
| Прокрутка | горизонтальная, обрезка | вертикальная, читаемая |
| Topbar height | 291 px | 255 px |

---

## 4. Что осталось

Backlog P2 перечислен в `TZ_V11.md §6` и `AUDIT_V11.md §3`:

* lazy i18n и Three.js;
* Worker для больших CSV;
* виртуализация каталога;
* `inert` фона модалок;
* target-origin для `postMessage`;
* локальные шрифты;
* preview/mapping/unit override;
* PNG/SVG экспорт;
* DCAT, PWA, сравнение датасетов, алерты;
* Firefox/WebKit CI, visual regression, performance budget.

Эти пункты не выдаются за реализованные.

---

## 5. Поставка

Артефакты:

* `u3ve-model-stand-v11.zip`
* `u3ve-model-stand-v11.tar.gz`
* `u3ve-standalone.html`

Контрольные суммы — в `SHA256SUMS`.

В архивах нет `.git`, `node_modules`, `__pycache__`, `.pyc`, `.DS_Store`.
`source-docs` включены как provenance.

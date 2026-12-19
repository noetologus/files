# ТЗ v11 — доступность, мобильный каталог, данные и безопасность

Версия: **11.0**  
Статус: реализовано в `u3ve-model-stand-v11`  
Область: статический стенд U3VE, data fabric, Atlas, ENTSO-E прокси,
host-интеграция, тесты и документация.

---

## 0. Задача

Довести v10 до состояния, в котором продукт можно отдавать пользователю без
оговорок «это работает только на desktop», «CSV иногда ломается» и «прокси
надо не забыть закрыть». Не менять математическое ядро, каноническую схему
`u3ve.dataset/1.0` и визуальный язык; закрыть края:

1. доступность и клавиатура;
2. мобильный каталог;
3. корректность чисел, дат, единиц и CSV;
4. валидация canonical dataset и JSON-LD;
5. CSP и безопасные дефолты ENTSO-E прокси;
6. регрессионные тесты на всё перечисленное.

ТЗ сознательно разделено на **реализованный P0/P1** и **backlog P2**, чтобы
не выдавать список пожеланий за выполненную работу.

---

## 1. Функциональные требования

### 1.1 Доступность (A11Y)

**A11Y-REQ-01. Focus trap.**  
Любая модалка (`#modal`, `#data-modal`) при открытии:

* сохраняет `document.activeElement`;
* перемещает фокус внутрь;
* удерживает Tab/Shift+Tab в пределах модалки;
* закрывается по Escape;
* возвращает фокус на элемент, который её открыл.

**Приёмка:** `tools/ui-audit.py` проверяет support modal и data modal; Tab не
покидает `#modal`, после Escape `activeElement.id === "btn-support"` /
`"btn-data"`.

**A11Y-REQ-02. Роли вкладок.**  
Вкладки рабочей области и data panel имеют:

* `role="tablist"`, `role="tab"`, `role="tabpanel"`;
* `aria-selected` и `tabindex` синхронны активной вкладке;
* ArrowLeft/ArrowRight/Home/End перемещают фокус и выбирают вкладку.

**A11Y-REQ-03. Доступные имена.**  
`#scene3d` имеет `role="img"` и `aria-label`; `#toast` — `role="status"` и
`aria-live="polite"`; SVG-графики имеют `role="img"`, `aria-label`, `<title>`.

**A11Y-REQ-04. Skip-link и focus-visible.**  
Первый Tab показывает «Skip to model catalog»; все интерактивные элементы
имеют видимый `:focus-visible`.

**A11Y-REQ-05. Reduced motion.**  
CSS отключает анимации/переходы при `prefers-reduced-motion: reduce`.
Авто-вращение 3D — backlog (см. §6).

**A11Y-REQ-06. Мобильный каталог.**  
На ширине ≤ 900 px каталог:

* не имеет горизонтального overflow;
* элементы не уже 120 px;
* прокручивается вертикально;
* заголовки/семейства не обрезаются.

**Приёмка:** при 390×844 `scrollWidth - clientWidth ≤ 2`, item width ≥ 120,
`scrollHeight > clientHeight` допустим.

### 1.2 Числа, даты, единицы

**DATA-REQ-01. Number parser.**  
`DataCore.num` и `isNum` обязаны понимать:

| Вход | Ожидание |
|---|---|
| `1,234` | 1234 |
| `1 234,5` (decimal comma) | 1234.5 |
| `$1,234.50` | 1234.5 |
| `(1,234)` | -1234 |
| `50%` | 50 |
| `1.234,56` | 1234.56 |
| `n/a`, `null`, `—` | NaN / false |

**DATA-REQ-02. Date parser.**  
Поддержать `YYYY-MM-DD`, `YYYY/MM/DD`, `YYYY.MM.DD`, `DD.MM.YYYY`,
`DD-MM-YYYY`, `DD/MM/YYYY`, с временем `HH:MM[:SS]` и без. Однозначные
месяцы/дни дополняются нулём.

**DATA-REQ-03. Units.**  
Добавить и нормализовать: `m³`, `L`, `mL`, `m³/s`, `L/s`, `Pa`, `kPa`,
`MPa`, `bar`, `mbar`, `kg/s`, `t/h`, `N`, `kN`, `MJ`, `kJ`, `GJ`, `rpm`,
`rad/s`, `ppm`, `ppb`, `dB`, `mm`, `cm`, `m`, `km`, `VA`, `kVA`, `mA`,
`mV`, `USD`, `GBP`. Заголовки `pressure_kpa`, `flow_t_h`, `load_mw`,
`flow_m3_h` распознаются.

**DATA-REQ-04. Mixed x.**  
Если x содержит и числа, и строки, вся ось — индекс `0..n-1`; нельзя
смешивать числовые значения и индексы.

**DATA-REQ-05. CSV export.**  
`toCSV` обязан:

* заключать в кавычки поля с `,`, `"`, `\r`, `\n`;
* удваивать кавычки;
* нейтрализовать строки, начинающиеся с `= + - @`, апострофом;
* не трогать отрицательные числа;
* поддерживать `opts.bom` для Excel;
* использовать CRLF.

**DATA-REQ-06. Validation.**  
`DataCore.validate(ds)` возвращает:

```js
{
  ok: boolean,
  errors:   [{ code, path, message }],
  warnings: [{ code, path, message }],
  quality:  { ... }
}
```

Проверки: наличие series, непустые points, конечный x, конечный v, порядок,
дубликаты x, границы времени, quality < 50.

`App.normalizeDataset` вызывает валидатор и отклоняет датасет с ошибками.
Data panel показывает errors/warnings тегами.

**DATA-REQ-07. JSON-LD.**  
`DataCore.toJSONLD(ds)` возвращает schema.org Dataset:

* `@context`, `@type`;
* `name`, `description`, `identifier`;
* `temporalCoverage`;
* `variableMeasured[]` с `unitText`;
* `creator`, `license`, `url`;
* `u3ve:schema`, `u3ve:quality`, `u3ve:points`;
* `distribution` при наличии URL.

UI: кнопка `JSON-LD` в data panel.

**DATA-REQ-08. File limits.**  
UI: не более 10 файлов, каждый ≤ 50 МБ; ошибка показывается в строке файла.
Host API: лимит — backlog.

### 1.3 Безопасность

**SEC-REQ-01. CSP.**  
Все публичные страницы (`index`, `atlas`, `data-demo`, `integration-demo`,
`universal-demo`) содержат meta CSP:

```
default-src 'self';
script-src 'self' 'unsafe-inline';
style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
font-src 'self' https://fonts.gstatic.com data:;
img-src 'self' data: blob:;
connect-src 'self' https: http: ws: wss:;
frame-src 'self';
worker-src 'self' blob:;
object-src 'none';
base-uri 'self';
form-action 'self'
```

`tools/lint.js` проверяет наличие CSP.

**SEC-REQ-02. ENTSO-E proxy defaults.**  
* `HOST` default `127.0.0.1`;
* `ALLOW_ORIGIN` default unset → CORS-заголовок не отправляется;
* `ALLOW_ORIGIN=*` — только для локальной разработки;
* `MAX_BYTES` default 8 MiB;
* `CACHE_MAX` default 128;
* query ≤ 2048 символов;
* ответы содержат `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`;
* ошибки upstream → 502 без утечки ключа.

**SEC-REQ-03. DOM.**  
Параллельная загрузка файлов не использует `innerHTML +=`; строки
добавляются через `appendChild`, все пользовательские строки проходят `esc`.

**SEC-REQ-04. CSP-совместимость.**  
Проверить, что Three.js, bridge, iframe и data panel не используют
`eval`/`new Function`; CSP не должна давать console errors.

### 1.4 UI и данные

**UI-REQ-01. Динамические счётчики.**  
`#catalog-status`, `#stat-models`, `#stat-families`, `#rail-count`
обновляются из каталога; в HTML не остаётся захардкоженных `13 used`/`14`.

**UI-REQ-02. Stream status.**  
Data panel показывает `transport · state · count`, обновляется по событию
`status`, не только после Connect.

**UI-REQ-03. URL validation.**  
URL data source — только `http(s)`; stream — `ws(s)`, `http(s)` или
same-origin path. Иначе понятная ошибка.

**UI-REQ-04. JSON-LD/CSV/Data Package.**  
Экспорт доступен только при наличии датасета; кнопки disabled до загрузки.

---

## 2. Нефункциональные требования

| ID | Требование | Метрика |
|---|---|---|
| NFR-01 | Все quality gates | 12/12 PASS |
| NFR-02 | Мобильный каталог | нет horizontal overflow, item ≥ 120 px |
| NFR-03 | Focus trap | Tab не выходит, Escape возвращает фокус |
| NFR-04 | CSP | 0 console CSP violations в Chromium |
| NFR-05 | CSV | RFC4180 + formula neutralization |
| NFR-06 | Data validation | canonical errors не доходят до chart |
| NFR-07 | Прокси | loopback, no CORS by default, 8 MiB cap |
| NFR-08 | Регрессии | новые проверки в lint/ui-audit/data-check |
| NFR-09 | Документация | AUDIT/TZ/REPORT v11 + README/AGENTS |
| NFR-10 | Поставка | zip/tar.gz/standalone + SHA256 |

---

## 3. Контракты

### 3.1 `DataCore.validate`

```js
DataCore.validate(dataset) -> {
  ok: boolean,
  errors: Finding[],
  warnings: Finding[],
  quality: QualityReport
}
```

### 3.2 `DataCore.toJSONLD`

```js
DataCore.toJSONLD(dataset) -> {
  "@context": "https://schema.org",
  "@type": "Dataset",
  name, description, identifier,
  temporalCoverage?,
  variableMeasured: [{ "@type": "PropertyValue", name, unitText? }],
  creator?, license?, url?,
  "u3ve:schema", "u3ve:quality", "u3ve:points",
  distribution?
}
```

### 3.3 `A11y`

```js
U3VE.A11y.trap(modal, { onClose, initial })
U3VE.A11y.release(modal)
U3VE.A11y.focusables(root)
```

### 3.4 Proxy env

```text
HOST=127.0.0.1
PORT=8787
ALLOW_ORIGIN=            # empty = no CORS
CACHE_SECONDS=600
MAX_BYTES=8388608
CACHE_MAX=128
ENTSOE_API_KEY=...
```

---

## 4. Пользовательские сценарии

### S1. Мобильный выбор модели

1. Открыть `index.html` на 390×844.
2. Каталог показывает читаемые карточки.
3. Прокрутить вертикально.
4. Выбрать модель.

**Приёмка:** нет горизонтального скролла; название не обрезано; выбор
обновляет stage.

### S2. Клавиатурная модалка

1. Tab до `Data`.
2. Enter.
3. Tab несколько раз.
4. Escape.

**Приёмка:** фокус внутри; Escape закрывает; фокус на `Data`.

### S3. Финансовый CSV

```csv
date;load_kw;price
10.12.2026;1 234,5;€ 45,20
```

**Приёмка:** дата распознана, `load=1234.5`, `price=45.2`, quality не падает
из-за парсинга.

### S4. CSV с формулой

Заголовок `=cmd` → экспорт не исполняется в Excel, значение начинается с
апострофа.

### S5. Битый canonical dataset

`{schema:"u3ve.dataset/1.0", series:[]}` → `u3ve:error`, chart не строится,
сообщение содержит причину.

### S6. JSON-LD

Загрузить датасет → `JSON-LD` → файл содержит `Dataset`, units, quality.

### S7. ENTSO-E proxy

Запуск без env → `/health` только на `127.0.0.1`, без CORS; с
`ALLOW_ORIGIN=https://atlas.example` → CORS только для этого origin.

---

## 5. План тестов

| Уровень | Инструмент | Что проверяет |
|---|---|---|
| Синтаксис | `tools/lint.js` | JS parse, HTML refs, CSS braces, i18n parity, версии, CSP, a11y script |
| Математика | `tools/smoke.js` | 44 модели |
| Симуляция | `tools/sim-check.js` | surface deformation |
| Универсальность | `tools/universal-check.js` | custom config |
| Модульность | `tools/modular-check.js` | partial specs |
| Ingestion | `tools/ingest-check.js` | 14 форматов |
| Данные | `tools/data-check.js` | числа, даты, единицы, CSV, validation, JSON-LD |
| Браузер | `tools/e2e.py` | темы, фокус, basis, locale, Atlas, bridge |
| Ingestion E2E | `tools/ingest-e2e.py` | LaTeX/DOCX/CSV + bridge |
| Data E2E | `tools/data-e2e.py` | upload, units, quality, axes, Atlas, live |
| UI | `tools/ui-audit.py` | 66 контролов, modal focus, tabs, mobile catalog |
| Темы | `tools/ui-theme-audit.py` | 10 тем, contrast, type floor |
| Прокси | manual/curl | headers, CORS default, health |
| WCAG | axe-core 4.10 (audit only) | 0 нарушений на 5 страницах, standalone и модалках |

**Обязательный минимум перед поставкой:**

```bash
node tools/lint.js
node tools/smoke.js
node tools/sim-check.js
node tools/universal-check.js
node tools/modular-check.js
node tools/ingest-check.js
node tools/data-check.js
python3 tools/e2e.py
python3 tools/ingest-e2e.py
python3 tools/data-e2e.py
python3 tools/ui-theme-audit.py
python3 tools/ui-audit.py
```

---

## 6. Backlog P2 (не входит в v11)

1. **Lazy i18n**: загружать `i18n-data.js` по locale, не блокировать первый
   рендер. Требуется fallback-словарь и повторный render.
2. **Lazy Three.js**: динамическая загрузка `three.min.js` перед первым 3D.
3. **Worker для CSV/JSON**: парсинг > 5 МБ вне main thread.
4. **Виртуализация каталога**: рендер только видимых групп.
5. **`inert` фона модалок**.
6. **`postMessage` target-origin по умолчанию** и миграция bridge.
7. **Локальные шрифты** вместо Google Fonts.
8. **Табличный preview** первых N строк.
9. **Unit override UI** и column mapping.
10. **Drill-down качества** с координатами проблемных точек.
11. **PNG/SVG экспорт** графика.
12. **DCAT/JSON-LD каталог**.
13. **PWA/offline**.
14. **Сравнение двух датасетов**.
15. **Алерты/аномалии**.
16. **Firefox/WebKit CI**.
17. **Visual regression**.
18. **Performance budget**.
19. **Плагинный API**.
20. **Централизованная версия** и release script.

---

## 7. Карта изменений v11

| Файл | Действие |
|---|---|
| `assets/ui/a11y.js` | новый focus trap |
| `assets/app.js` | ARIA вкладок, focus trap, validation, версия |
| `assets/ui/data-panel.js` | ARIA, validation, JSON-LD, stream status, file limits |
| `assets/data/core.js` | number parser, CSV quoting, validation, JSON-LD, window clone |
| `assets/data/ontology.js` | даты, единицы, aliases |
| `assets/render/charts.js` | SVG title/aria, safe colors, compact fmt |
| `assets/style.css` | skip-link, focus-visible, mobile catalog, reduced motion |
| `index.html` | CSP, ARIA, skip-link, counts, favicon |
| `atlas.html`, `data-demo.html`, `integration-demo.html`, `universal-demo.html` | CSP, favicon, версия |
| `server/entsoe-proxy.py` | host, CORS, limits, headers |
| `tools/lint.js` | CSP/a11y/version checks |
| `tools/data-check.js` | 23 проверки |
| `tools/ui-audit.py` | modal focus, tabs, mobile |
| `tools/package.py` | v11 |
| `AUDIT_V11.md`, `TZ_V11.md`, `REPORT_V11.md` | документация |
| `README.md`, `AGENTS.md`, `ARCHITECTURE.md`, `QUALITY_GATES.md`, `DATA_INTEGRATION.md`, `ENTSOE.md` | обновление |

---

## 8. Критерии приёмки

1. Все 12 gates PASS.
2. `data-check` ≥ 23 проверки.
3. `ui-audit` проверяет modal focus, data tabs и mobile catalog.
4. CSP есть на 5 страницах, lint это проверяет.
5. Прокси не слушает сеть по умолчанию и не отдаёт CORS без настройки.
6. CSV с запятой/кавычкой/формулой корректен.
7. `1,234`, `$1,234.50`, `(1,234)`, `1.234,56` парсятся.
8. `DataCore.validate` отклоняет пустую canonical series.
9. JSON-LD экспортируется из UI.
10. На 390 px каталог читаем и вертикально прокручивается.
11. Версия 11.0 согласована в UI, `u3ve:ready`, bridge, universal, package.
12. Документация не обещает нереализованное; backlog отделён.

---

## 9. Риски и смягчение

| Риск | Вероятность | Смягчение |
|---|---|---|
| CSP ломает inline-сценарии | средняя | проверка console errors на 5 страницах |
| Focus trap конфликтует с document Escape | низкая | capture-handler + stopPropagation |
| CSV CRLF ломает старые тесты | низкая | data-e2e заново |
| `m`/`t` единицы дают ложные срабатывания | средняя | только tail-токены после `_`, `-`, `.` |
| CORS default ломает Atlas на другом порту | средняя | документировать `ALLOW_ORIGIN` |
| Валидация отклоняет валидные host-данные | низкая | errors только structural; warnings не блокируют |
| Мобильный CSS конфликтует с embed | низкая | media query ≤900, embed проверен e2e |

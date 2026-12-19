# AUDIT v11 — полный аудит стенда U3VE

Дата: 2026-12-12  
База аудита: `u3ve-model-stand-v3`, версия 10.0  
Статус: аудит завершён, решения P0/P1 реализованы в v11.0  
Метод: чтение кода, инвентаризация файлов, headless-прогон математики,
Playwright-проверки Chromium (desktop 1440×960, mobile 390×844), проверка
заголовков прокси, сравнение документации с кодом.

---

## 0. Краткий итог

Стенд остаётся технически сильным: 44 модели, 14 объявленных семейств
(13 встроенных + import-only `data`), отсутствие `eval`, широкий набор
видов, 3D/голограмма, Atlas, host bridge и data fabric. Математическое ядро
и рендер не требуют переписывания.

Главные проблемы v10 были не в математике, а в **краях продукта**:

1. **Доступность**: модальные окна не удерживали фокус, вкладки не имели
   ARIA-состояний, canvas не имел доступного имени, toast не был live-region.
2. **Мобильный каталог**: на 390 px каталог был горизонтальной лентой с
   шириной контента 701 px, элементы сжимались до 35 px и обрезались по
   высоте. Это не косметика — модель нельзя было прочитать и выбрать.
3. **Данные**: экспорт CSV не экранировал кавычки/запятые, не защищал от
   formula injection; парсер чисел не понимал `1,234`, `$1,234.50`,
   `(1,234)`; не было валидатора canonical dataset и JSON-LD-экспорта.
4. **Безопасность**: ENTSO-E прокси по умолчанию слушал `0.0.0.0` и отдавал
   `Access-Control-Allow-Origin: *`; не было CSP и лимита размера ответа.
5. **Согласованность**: счётчики `13 used`, `14 families` были захардкожены;
   версии и документация расходились.

В v11 исправлены все пункты, которые можно было закрыть без изменения
математического контракта. Остальные идеи сведены в реестр ниже с явным
статусом `backlog`, `accepted limitation` или `fixed`.

---

## 1. Что проверено

| Проверка | Результат |
|---|---|
| `node tools/lint.js` | PASSED |
| `node tools/smoke.js` | 44 ok, 0 warn, 0 fail |
| `node tools/sim-check.js` | 6 sim-моделей, деформация поверхности |
| `node tools/universal-check.js` | 15 проверок |
| `node tools/modular-check.js` | partial specs + atlas adapter |
| `node tools/ingest-check.js` | 14 форматов |
| `node tools/data-check.js` | 23 проверки (было 15) |
| `python3 tools/e2e.py` | PASSED |
| `python3 tools/ingest-e2e.py` | PASSED |
| `python3 tools/data-e2e.py` | PASSED |
| `python3 tools/ui-theme-audit.py` | 10 тем, 0 fail |
| `python3 tools/ui-audit.py` | 66 контролов, modal focus, tabs, mobile catalog |
| CSP на 5 публичных страницах | нет нарушений в Chromium |
| Прокси `/health` | loopback bind, security headers, CORS выключен по умолчанию |
| axe-core WCAG 2.1 AA (index, atlas, data-demo, integration-demo, universal-demo, standalone, support/data modals) | 0 нарушений |

---

## 2. Реестр находок

Статусы:

* `fixed` — исправлено в v11 и покрыто проверкой.
* `mitigated` — риск снижен, но остаётся архитектурное ограничение.
* `backlog` — осознанно вынесено за пределы v11.
* `accepted` — ограничение продукта, которое нельзя «исправить картинкой».

### 2.1 Доступность и UX

| ID | Находка | Доказательство | Влияние | Статус v11 |
|---|---|---|---|---|
| A11Y-01 | Модальные окна не удерживали Tab | Tab уходил в фон; в data modal фокус оставался на close | Клавиатурный пользователь терял контекст | `fixed`: `assets/ui/a11y.js`, focus trap |
| A11Y-02 | Escape не возвращал фокус на кнопку-открыватель | После закрытия activeElement = body | Потеря позиции в длинной странице | `fixed`: `A11y.release`, проверка в `ui-audit.py` |
| A11Y-03 | Вкладки не имели `role=tab`, `aria-selected`, `tabindex` | В HTML только `class="active"` | Скринридер не понимал состояние | `fixed`: роли + стрелки/Home/End |
| A11Y-04 | Canvas не имел доступного имени | `<canvas id="scene3d">` без label | 3D-сцена безымянна | `fixed`: `role=img`, `aria-label`, fallback text |
| A11Y-05 | Toast не был live-region | `<div id="toast">` | Ошибки не озвучивались | `fixed`: `role=status`, `aria-live=polite` |
| A11Y-06 | Не было skip-link | Фокус начинался с бренда | Много Tab до каталога | `fixed`: skip-link в `index.html` |
| A11Y-07 | Мобильный каталог был сломан | 390 px: `scrollWidth=701`, item width 35 px, height 91 при контенте 277 | Модели не читались | `fixed`: вертикальный scroll, item 344 px |
| A11Y-08 | Слабый focus-visible | Часть кнопок/полей без явного outline | Потеря фокуса на тёмных темах | `fixed`: единый `:focus-visible` |
| A11Y-09 | Нет reduced-motion | Авто-вращение 3D и CSS-анимации | Дискомфорт при вестибулярных расстройствах | `fixed`: CSS + auto-rotate выключен при reduced motion |
| A11Y-10 | Фон под модалкой не `inert` | Фокус удерживается, но скринридер видит фон | Неполная изоляция | `backlog` |
| A11Y-11 | У SVG-графиков только общее имя | `<title>` = title/yLabel | Нет табличного эквивалента данных | `mitigated` |
| A11Y-12 | Часть aria-label/ошибок на английском | `Close`, `Skip to model catalog`, ошибки data panel | Неполная локализация | `backlog` |
| A11Y-13 | Нет forced-colors/high-contrast режима | 10 тем, но не Windows HC | Ограничение доступности | `backlog` |
| A11Y-14 | Нет клавиатурной навигации по data tabs до v11 | Только click | Недоступно с клавиатуры | `fixed`: Arrow/Home/End |
| A11Y-15 | Нет теста на mobile layout | Только desktop E2E | Регрессия не ловилась | `fixed`: mobile-проверка в `ui-audit.py` |

### 2.2 Данные, единицы и интероперабельность

| ID | Находка | Доказательство | Влияние | Статус v11 |
|---|---|---|---|---|
| DATA-01 | `toCSV` не экранировал `,`, `"`, newline | `row.join(",")` | Битый CSV при метках с запятой | `fixed`: RFC4180 quoting |
| DATA-02 | CSV formula injection | Заголовок `=cmd` попадал в файл как формула | Риск выполнения в Excel | `fixed`: apostrophe-prefix для строк |
| DATA-03 | `1,234` не считалось числом | Старый `NUM_RE` | Тысячи терялись/обрезались | `fixed`: parser thousands |
| DATA-04 | `$1,234.50`, `(1,234)`, `50%` не парсились | `Number()` | Финансовые/отчётные CSV ломались | `fixed` |
| DATA-05 | Смешанный x `[1,"a",3]` давал `[1,1,3]` | `isNum ? num : i` | Дубликаты/неверная ось | `fixed`: единый index-axis |
| DATA-06 | Только `YYYY-MM-DD`, `DD.MM.YYYY` | `parseTime` | `YYYY/MM/DD`, `DD-MM-YYYY` не читались | `fixed` |
| DATA-07 | Не хватало единиц `Pa`, `kVA`, `m³/s`, `t/h`, `ppm`, `rpm` | `UNITS` | Единицы не распознавались | `fixed` |
| DATA-08 | `m3` и `m³` были разными ключами | `UNITS["m3"]` | Несогласованная нормализация | `fixed`: alias-only |
| DATA-09 | Не было валидатора canonical dataset | `normalizeDataset` не проверял | Битые данные доходили до chart | `fixed`: `DataCore.validate` |
| DATA-10 | Не было JSON-LD экспорта | Только CSV/Data Package/JSON | Нет schema.org интероперабельности | `fixed`: `toJSONLD` + UI |
| DATA-11 | Excel serial dates не поддерживаются | `parseTime(45000)` = NaN | Excel-выгрузки без дат | `backlog` |
| DATA-12 | Нет настраиваемой интерпретации `MM/DD/YYYY` | EU-first | Американские CSV неоднозначны | `backlog` |
| DATA-13 | Лимит 50 МБ только в UI | `DataCore.fromAny` не ограничивает | Host API может прислать гигантский объект | `mitigated` |
| DATA-14 | Quality gaps считаются по median step | Нерегулярные ряды дают ложные gaps | Шум в качестве | `backlog` |
| DATA-15 | Нет миграции схем `u3ve.dataset/*` | Только `1.0` | Старые датасеты придётся конвертировать вручную | `backlog` |
| DATA-16 | `toCSV` выравнивает серии по индексу | Разные длины/частоты | Возможен сдвиг x | `backlog` |
| DATA-17 | Нет дедупликации/кэша датасетов | Каждая загрузка новый id | Память растёт | `backlog` |
| DATA-18 | JSON-LD не полный DCAT | Только schema.org Dataset | Нет каталоговой иерархии | `backlog` |
| DATA-19 | Нет Parquet/Arrow | Только текст/JSON | Большие данные неэффективны | `backlog` |
| DATA-20 | Нет серверной агрегации | Всё в браузере | 1M+ точек ограничены памятью | `accepted` |

### 2.3 Безопасность и приватность

| ID | Находка | Доказательство | Влияние | Статус v11 |
|---|---|---|---|---|
| SEC-01 | Прокси слушал `0.0.0.0` | `ThreadingHTTPServer(("0.0.0.0", port))` | Доступ из сети | `fixed`: `HOST=127.0.0.1` |
| SEC-02 | CORS по умолчанию `*` | `ALLOW_ORIGIN default *` | Любой сайт читал API | `fixed`: unset = no CORS |
| SEC-03 | Нет лимита ответа upstream | `response.read()` | Memory/DoS | `fixed`: `MAX_BYTES` |
| SEC-04 | Кэш без ограничения | `CACHE[cache_key] = ...` | Рост памяти | `fixed`: `CACHE_MAX` |
| SEC-05 | Нет security headers | Только CORS | MIME sniffing/frame | `fixed`: `nosniff`, `no-referrer`, `DENY` |
| SEC-06 | Нет лимита query | `parse_qsl` без ограничения | Мусорные запросы | `fixed`: 2048 chars |
| SEC-07 | Нет CSP | Публичные страницы | XSS-поверхность | `fixed`: CSP meta на 5 страницах |
| SEC-08 | `innerHTML +=` в файловом списке | Параллельные FileReader | Гонка/DOM перезапись | `fixed`: appendChild |
| SEC-09 | `postMessage` default `*` | `State.origin = "*"` | Данные уходят любому parent | `backlog`: нужен контракт bridge |
| SEC-10 | Нет rate limit прокси | ThreadingHTTPServer | Локальный флуд | `backlog` |
| SEC-11 | API-ключ ENTSO-E только в env | Нет в JS | Утечки нет | `pass` |
| SEC-12 | Google Fonts — внешний запрос | `fonts.googleapis.com` | Приватность/офлайн | `backlog`: локальные шрифты |
| SEC-13 | CSP требует `unsafe-inline` | Инлайн-скрипты страниц | Ослабление CSP | `backlog`: nonce-сборка |
| SEC-14 | Нет SRI для внешних ресурсов | Внешних JS нет | Риск низкий | `accepted` |

### 2.4 Производительность и масштаб

| ID | Находка | Доказательство | Влияние | Статус v11 |
|---|---|---|---|---|
| PERF-01 | `windowDataset` делал deep clone через JSON | `JSON.parse(JSON.stringify(ds))` | 2× память и время | `fixed`: shallow clone |
| PERF-02 | i18n-data 536 КБ + i18n 400 КБ | Размер файлов | Медленный первый рендер | `backlog`: lazy locales |
| PERF-03 | three.js 656 КБ блокирует загрузку | `<script>` до app | TTI | `backlog`: defer/lazy |
| PERF-04 | 3D RAF не учитывает reduced-motion | `auto=true` | Батарея/доступность | `fixed`: auto-rotate off under reduced motion |
| PERF-05 | Каталог без виртуализации | Все DOM-строки | 1000 моделей = тяжёлый DOM | `backlog` |
| PERF-06 | 50 МБ файл парсится в main thread | FileReader + parse | UI freeze | `backlog`: Worker |
| PERF-07 | Нет бюджета производительности в CI | Нет замеров | Регрессии | `backlog` |
| PERF-08 | Нет минификации/бандла | 1.7 МБ JS | Лишний трафик | `backlog` |
| PERF-09 | Нет `content-visibility` для длинных карточек | — | Скролл больших страниц | `backlog` |
| PERF-10 | Нет ленивой загрузки графиков вне viewport | — | Лишние вычисления | `backlog` |

### 2.5 Архитектура и сопровождаемость

| ID | Находка | Доказательство | Влияние | Статус v11 |
|---|---|---|---|---|
| ARCH-01 | Дубли `esc()` в `app`, `atlas`, `charts`, `data-panel` | Поиск функций | Рассинхронизация escaping | `backlog` |
| ARCH-02 | `app.js` монолитен | ~1700 строк | Трудно менять UI | `backlog` |
| ARCH-03 | `composer.js` строит HTML строками | inline strings | Нет шаблонного тестирования | `backlog` |
| ARCH-04 | Глобальный namespace `U3VE.*` | Все модули | Нет явных зависимостей | `accepted` для static stand |
| ARCH-05 | Захардкоженные счётчики `13 used`, `14` | HTML | Рассинхронизация | `fixed`: ids + dynamic update |
| ARCH-06 | Версии размазаны по файлам | `10.0` в 10+ местах | Дрейф версий | `mitigated`: lint проверяет |
| ARCH-07 | Нет централизованного `VERSION` | Константы в модулях | Ошибки при релизе | `backlog` |
| ARCH-08 | Нет типизированных контрактов | JS без JSDoc/TS | Ошибки интеграции | `backlog` |
| ARCH-09 | Нет плагинного API | Только встроенные модули | Расширение требует форка | `backlog` |
| ARCH-10 | Нет dependency graph в runtime | `DEPENDENCY_GRAPH.md` вручную | Дрейф | `backlog` |
| ARCH-11 | ODE-интегратор fixed-step RK4 без adaptive/stiffness | `assets/engine/analysis.js` | Жёсткие системы и оценка ошибки ограничены | `accepted` для prototype scope |

### 2.6 Продукт и функции

| ID | Находка | Влияние | Статус v11 |
|---|---|---|---|
| PROD-01 | Нет просмотра/валидации датасета в UI | Пользователь не видел structural errors | `fixed`: validation tags |
| PROD-02 | Нет JSON-LD | Нет публикации в каталоги | `fixed` |
| PROD-03 | Мобильный каталог нечитаем | Потеря мобильных пользователей | `fixed` |
| PROD-04 | Нет табличного preview данных | Нельзя проверить строки | `backlog` |
| PROD-05 | Нет выбора/переопределения единиц | Нельзя привести к своей единице | `backlog` |
| PROD-06 | Нет UI маппинга колонок | Сложные CSV требуют угадывания | `backlog` |
| PROD-07 | Нет drill-down качества | Пользователь видит score, не причины | `backlog` |
| PROD-08 | Нет PNG/SVG экспорта графика | Нельзя вставить в отчёт | `backlog` |
| PROD-09 | Нет share-link с датасетом | Данные не воспроизводимы по ссылке | `backlog` |
| PROD-10 | Нет PWA/offline кэша | Standalone есть, но без install | `backlog` |
| PROD-11 | Нет CORS-прокси для произвольных URL | Браузер блокирует источники | `backlog` |
| PROD-12 | Нет алертов/аномалий на потоке | Только quality score | `backlog` |
| PROD-13 | Нет пресетов единиц по домену | Ручная работа | `backlog` |
| PROD-14 | Нет сравнения двух датасетов | Только один активный | `backlog` |
| PROD-15 | Нет `u3ve:setDataWindow` UI | Только host API | `backlog` |

### 2.7 Тесты, CI и документация

| ID | Находка | Влияние | Статус v11 |
|---|---|---|---|
| TEST-01 | Нет a11y-регрессии | Ломается незаметно | `fixed`: `ui-audit.py` |
| TEST-02 | Data-check 15 проверок | Мало краёв | `fixed`: 23 |
| TEST-03 | Нет mobile-проверки | Каталог сломался | `fixed` |
| TEST-04 | Нет проверки CSP в lint | CSP можно потерять | `fixed` |
| TEST-05 | Playwright не в зависимостях | E2E skip | `mitigated`: документировано |
| TEST-06 | Нет Firefox/WebKit CI | Только Chromium | `backlog` |
| TEST-07 | Нет visual regression | Сдвиги UI | `backlog` |
| TEST-08 | Нет fuzz/parsers | Экзотические CSV | `backlog` |
| TEST-09 | Нет pytest для прокси | Проверка вручную | `backlog` |
| TEST-10 | Нет performance budget | Регрессии скорости | `backlog` |
| DOC-01 | Документация говорила v10/13 used | Дрейф | `fixed`: v11, audits |
| DOC-02 | Не было AUDIT/TZ v11 | Нет плана | `fixed`: этот файл + `TZ_V11.md` |
| DOC-03 | Нет отчёта о хешах | Непроверяемая поставка | `fixed`: `REPORT_V11.md` |

---

## 3. Приоритизация

### P0 — исправлено в v11

* мобильный каталог;
* focus trap, Escape, возврат фокуса;
* ARIA вкладок, canvas, toast, skip-link;
* CSV quoting + formula injection;
* числа с тысячами/валютой/скобками;
* смешанный x;
* валидатор canonical dataset;
* CSP;
* loopback bind и CORS прокси;
* лимиты ответа/кэша/query;
* JSON-LD;
* динамические счётчики;
* тесты на всё перечисленное.

### P1 — следующие кандидаты

* lazy-load i18n и three.js;
* Worker для больших CSV;
* виртуализация каталога;
* `inert` для фона модалок;
* `postMessage` target-origin по умолчанию;
* локальные шрифты;
* табличный preview данных;
* unit override UI;
* drill-down качества;
* PNG/SVG экспорт.

### P2 — продуктовое развитие

* Arrow/Parquet;
* серверная агрегация;
* PWA;
* сравнение датасетов;
* алерты/аномалии;
* плагинный API;
* CI на Firefox/WebKit;
* visual regression;
* performance budget;
* публикация JSON-LD/DCAT.

---

## 4. Что сознательно не исправлялось

1. **One-file static architecture.** Переход на сборщик/TS дал бы типы и
   тряску дерева, но сломал бы главное преимущество поставки: открыть
   `index.html` без сборки. Это осознанный `accepted`.
2. **Глобальный `U3VE.*`.** Для статического стенда и host SDK это удобно;
   переход на ESM — отдельный проект.
3. **Полный DCAT/JSON-LD.** v11 даёт schema.org Dataset; полноценный
   каталог с иерархией — следующий шаг.
4. **Excel serial dates.** Нельзя угадывать, число — это дата или значение;
   нужен явный флаг/колонка.
5. **Автоматическое определение `MM/DD` vs `DD/MM`.** Опасно молча
   переставлять месяцы и дни; требуется настройка пользователя.

---

## 5. Критерии «продукт стал лучше»

v11 считается успешным, если одновременно выполнено:

* все 12 quality gates проходят;
* на 390 px каталог не имеет горизонтального overflow, элемент ≥ 120 px;
* Tab не выходит из открытой модалки, Escape возвращает фокус;
* `1,234`, `$1,234.50`, `(1,234)`, `1.234,56` парсятся ожидаемо;
* CSV с запятой/кавычкой в заголовке открывается как одна колонка;
* `=cmd` в заголовке не становится формулой;
* canonical dataset с пустой серией отклоняется с понятной ошибкой;
* JSON-LD содержит `@type=Dataset`, `variableMeasured`, `u3ve:schema`;
* axe-core WCAG 2.1 AA не находит нарушений на публичных страницах и в модалках;
* CSP присутствует на всех публичных страницах;
* прокси по умолчанию не доступен из сети и не отдаёт CORS без настройки.

Все критерии проверены в v11.

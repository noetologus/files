# Отчёт по браузерному аудиту U3VE v29

Дата: 2026-12-19. Ветка `feat/v28-tz111`, версия 29.0.0.
Основание: `audits/07_TZ_BROWSER_V29.md`.
Артефакты: `artifacts/browser/g1…g5`, `artifacts/browser/s1`, логи гейтов и
тестов. Каждое число ниже получено командой из раздела «Воспроизведение».

## 1. Что проверялось

Пятнадцать поставляемых страниц: `index.html`, `synthesis.html`,
`mathesis.html`, `nexus.html`, `solver.html`, `atlas.html`, три демо и шесть
автономных сборок (`u3ve-*-standalone.html`). Обход нажимает каждый видимый
элемент управления, записывает эффект (DOM/текст/хранилище/диалог/переход),
ошибки консоли, ошибки страницы, скачивания и неудавшиеся запросы. Отдельный
проход выполняется после подготовки страницы (разбор банка, запуск решателя),
потому что часть панелей существует только в этом состоянии.

## 2. Итог

| Проверка | Результат |
|---|---|
| Обход интерфейса, 15 страниц + подготовленный проход | **960 действий: 948 OK, 9 NOOP, 3 ERROR, 0 BLOCKED** |
| `tools/ui-journeys.py` | **13 проверок пройдено, 0 провалено** |
| `bash tools/gates.sh` (полный, с браузерными гейтами) | **ALL GATES PASSED**, e2e: run 11, skipped 0, failed 0, 340 с |
| `pytest tests/test_acceptance.py tests/test_v25_engine.py` | **66 passed**, 786.53 с |
| `node tests/run.js` (гейт `v21-tests`) | 114 passed, 0 failed |
| `node tools/lint.js` | LINT PASSED |
| `node tools/audit-static.js` | STATIC AUDIT PASSED, 66 предупреждений |
| `node tools/security-check.js` | SECURITY CHECK PASSED, 30 предупреждений |

Разбивка обхода:

| Группа | Страницы | Действий | OK | NOOP | ERROR |
|---|---|---|---|---|---|
| g1 | index, u3ve-standalone | 86 | 85 | 1 | 0 |
| g2 | synthesis, u3ve-synthesis-standalone | 248 | 248 | 0 | 0 |
| g3 | solver, u3ve-solver-standalone, u3ve-solver-plus-standalone | 123 | 117 | 6 | 0 |
| g4 | mathesis ×2, nexus ×2, atlas | 214 | 212 | 0 | 2 |
| g5 | data-demo, universal-demo, integration-demo | 24 | 24 | 0 | 0 |
| s1 | подготовленный проход: mathesis, synthesis, solver, nexus | 265 | 262 | 2 | 1 |

Девять NOOP — это `<select>` с единственной опцией (`Sweep variable`,
`Output variable` в решателе, переключатель осей `y x z` на стенде): менять
нечего, дефекта нет. Три ERROR — одна и та же явная команда
`DEEP PARSE · SERVER`, которая обращается к отсутствующему бэкенду
(`/api/health` → 404); см. §5.

## 3. Найденные и исправленные дефекты

### D1. Версия продукта в провенансе (P2)

Было: `handoff.js` писал `appVersion: "28.0.0"`, `solver-core.js` — `"28.0.0"` и
`"v28"`, `mathesis.js` — `"27.0"` при отказе, `s2m_atlas/core/handoff.py` —
`27.0.0`, описание `package.json` — `U3VE v28`.
Стало: единственный источник в браузере — `assets/version.js`
(`U3VE.VERSION.text` / `.full`), в Python — `version.json` через
`handoff.package_version()`; при отсутствии источника пишется `"unknown"`.
`tools/set_version.py` теперь переписывает и `assets/version.js`, поэтому
следующий выпуск не разойдётся снова.

Проверка: `python3 tools/set_version.py 29 --check` → `VERSION CHECK PASSED`;
конверт переноса несёт `appVersion 29.0.0`.

### D2. Копирование в буфер обмена (P2)

Было: три места вызывали `navigator.clipboard.writeText()` напрямую. Без
разрешения на буфер промис отклоняется: `COPY RESULT` в решателе давал
непойманный отказ, `synthesis` не показывал ничего, `index` писал «copied» при
неудаче.
Стало: адаптер `assets/adapters/clipboard.js` (`U3VE.copyText`) возвращает
`Promise<boolean>`, переходит на `document.execCommand("copy")`, а кнопки
сообщают фактический результат.

### D3. Отказ V22 больше не вылетает в консоль (P1, найден обходом)

Было: на `synthesis.html` кнопка `SAVE RESULT JSON` при архетипе без агрегатной
привязки давала **непойманную ошибку страницы** `archetype A09 has no aggregate
binding`: `U.V22UI.run()` показывал причину в панели и затем пробрасывал
исключение обработчику клика, который его не ловил.
Стало: `run()` возвращает `null`, панель остаётся единственным отчётом,
`save()`, `loadIntoBank()`, `openStand()` и `ensureResult()` проверяют
результат, обработчик `#v22-save` получил ту же защиту, что и соседние.
Проверка: обход `synthesis.html` и `u3ve-synthesis-standalone.html` —
248 действий, 0 ERROR (было 2).

### D4. OCR-группа тысяч теряла старший разряд (P1, найден pytest)

Было: фикстура `F-08` («Мощьность 1 2O0 кВт, КИУМ 0,42.») давала мощность
**200** вместо **1200**: шаблон числа требовал три *цифры* после пробела,
поэтому «1 2O0» распадалось на «1» и «2O0».
Стало: группа тысяч допускает OCR-буквы (`1 2O0` → 1200), при этом «850 2»
по-прежнему два числа, «1450 об/мин» не теряет «о», «1 200 000» читается
целиком.
Проверка: `pytest tests/test_acceptance.py::test_f08_ocr_and_decimal_comma` —
passed; весь набор — 66 passed.

### D5. Устаревший тест интервалов (P2, раскрыт честно)

`test_range_is_interval_not_endpoint` (v26) требовал `value is None` и
`interval == (5, 10)` для «Мощность от 5 до 10 кВт.». Коммит `242f2db` (v29.6)
**намеренно** изменил контракт: «от A до B» даёт два чтения, а не объект-
интервал; тест не обновили, и набор был красным с v29.6.
Решение: тест переименован в `test_range_names_two_readings` и проверяет
действующий контракт (два значения 5 и 10, единица kW, `interval is None`).
Движок не откатывался; причина зафиксирована комментарием в тесте. Это
единственное изменение теста за сессию, и оно раскрыто здесь, а не спрятано.

### D6. Гейт молча пропускал все браузерные проверки (P1, доверие к выпуску)

Было: `tools/gate-lib.sh::pick_python` искал интерпретатор только в
`$U3VE_PYTHON`, `/root/projects/universal/.venv` и `python3`. В этом окружении
Playwright стоит в `/workspace/.venv`, поэтому **11 браузерных гейтов
пропускались**, а сводка печатала `ALL GATES PASSED`. Первый полный прогон
после исправления сразу показал реальный отказ `theme-consistency`.
Стало: поиск включает активное окружение (`$VIRTUAL_ENV`) и `.venv` вверх по
дереву от корня репозитория; при неудаче печатается список проверенных путей.
Проверка: `bash tools/gates.sh` → `e2e: run 11, skipped 0, failed 0`,
`ALL GATES PASSED`.

### D7. Однопоточный тестовый сервер вешал браузерные гейты (P2)

Было: десять инструментов (`e2e`, `deep-e2e`, `data-e2e`, `ingest-e2e`,
`nexus-e2e`, `synthesis-e2e`, `scroll-e2e`, `theme-consistency`, `ui-audit`,
`ui-theme-audit`) поднимали `socketserver.TCPServer` — по одному соединению за
раз. Браузер открывает шесть параллельных соединений, сервер застревал на
первом простаивающем, `Page.goto(..., wait_until="networkidle")` падал по
таймауту 30 с. Именно так упал `theme-consistency` на `universal-demo.html`,
хотя страница исправна.
Стало: `ThreadingMixIn` + `daemon_threads` + `allow_reuse_address` во всех
десяти.
Проверка: `python3 tools/theme-consistency.py` → `THEME CONSISTENCY PASSED ·
14 pages`.

### D8. Инструмент обхода давал ложные вердикты (P3)

Первые прогоны показывали `53 BLOCKED`, `2 ERROR` и десятки `NOOP` на
исправных страницах. Причины и исправления:

| Причина | Исправление |
|---|---|
| `nth(i)` уезжал после перерисовки панели | идентичность по структурному пути `tag#id:nth-of-type(n)`, контрол находится заново перед каждым действием |
| смена языка меняла подписи и обнуляла ключи | ключ не содержит текста |
| снимок страницы вместо обхода | рабочий список с повторным перечислением после каждого действия |
| внутренняя ссылка уводила обход на другую страницу | переход фиксируется, обход возвращается |
| `scroll-behavior:smooth` мешал клику | внедряется `scroll-behavior:auto`, контекст с `reduced_motion="reduce"` |
| пропуск-ссылка уезжает вниз за 0,18 с | ожидание 260 мс, нажатие `Enter`, сброс точки старта `Tab` через фокус на `body` |
| исчезнувший контрол считался дефектом | `GONE` не тратит бюджет и не попадает в вывод |

После исправлений: **0 BLOCKED** на всех пятнадцати страницах.

## 4. Что осталось неизменным

- 66 предупреждений `audit-static` и 30 `security-check` — прежние, не новые;
  крупные файлы (`assets/synth/problem.js` 241 KiB, `v22-data.js` 1037 KiB)
  остаются осознанным компромиссом.
- `L8`/`L9` по-прежнему требуют калибровочных данных: текстовый конвейер
  останавливается на `L7` и сообщает об отсутствующих артефактах.

## 5. Ожидаемое поведение, не являющееся дефектом

- **`DEEP PARSE · SERVER` → 404 `/api/health`.** Статические страницы не имеют
  бэкенда. Запрос выполняется только по явному нажатию (ленивый опрос, один
  раз на сессию) и попадает в консоль как 404 — это цена честной проверки
  доступности. На загрузке страницы запросов нет.
- **`<select>` с одной опцией** (`Sweep variable`, `Output variable`, оси `y x z`)
  не меняет состояние: менять нечего.
- **Пропуск-ссылки** скрыты за верхней границей и появляются по фокусу — так
  задумано; проверяются с клавиатуры, а не мышью.

## 6. Воспроизведение

```bash
bash tools/gates.sh                     # полный набор, 56 гейтов, ~340 с
python3 -m pytest -q tests/test_acceptance.py tests/test_v25_engine.py   # ~790 с
python3 tools/ui-journeys.py            # 13 проверок
python3 tools/ui-crawl.py --out artifacts/browser/g1 --pages index.html u3ve-standalone.html
python3 tools/ui-crawl.py --out artifacts/browser/g2 --pages synthesis.html u3ve-synthesis-standalone.html
python3 tools/ui-crawl.py --out artifacts/browser/g3 --pages solver.html u3ve-solver-standalone.html u3ve-solver-plus-standalone.html
python3 tools/ui-crawl.py --out artifacts/browser/g4 --pages mathesis.html u3ve-mathesis-standalone.html nexus.html u3ve-nexus-standalone.html atlas.html
python3 tools/ui-crawl.py --out artifacts/browser/g5 --pages data-demo.html universal-demo.html integration-demo.html
python3 tools/ui-crawl.py --out artifacts/browser/s1 --setup --pages mathesis.html synthesis.html solver.html nexus.html
python3 tools/set_version.py 29 --check
```

## 7. Поставка

- Автономные сборки пересобраны после правки `v22-ui.js`: `index` 3427.3 KiB,
  `synthesis` 3734.2, `mathesis` 1910.0, `nexus` 1559.4, `solver` 968.3,
  `solver-plus` 6562.8.
- `assets-manifest.json` — 148 модулей.
- `dist.zip` — 259 файлов; `dist/` — 252 файла, 178 sha256.
- Архивы: `u3ve-model-stand-v29.zip` (997 файлов) и `u3ve-solver-plus-v29.zip`.

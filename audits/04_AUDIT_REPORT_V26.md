# AUDIT_V26 — независимый аудит U3VE / Mathesis

Дата: 2026-12-18. Объект: `master`, commit `aeab46a`, версия 25.0.
Метод: E1 исходники, E2 контрактные тесты, E3 Chromium, E4 состязательные
зонды, E5 сборка/упаковка. Числа ниже — вывод команд, а не пересказ отчётов.

## 1. Исходная точка

Полный `bash tools/gates.sh` до аудита был зелёным: 11 браузерных гейтов,
0 skipped, 0 failed; `node tests/run.js` — 109/0; `pytest tests/unit` — 101/0.
Это важный факт: найденные ниже дефекты **не ловились** существующим набором.

## 2. Находки

| ID | Уровень | Находка | Доказательство | Статус |
|---|---|---|---|---|
| A26-01 | P1 | Bridge принимал `"*"` как origin, если не мог вывести origin iframe; сообщение от чужого окна применялось | E4: `_origin() === "*"`, `foreign_state_accepted={"pwned":true}` | исправлено |
| A26-02 | P1 | Stand в standalone-режиме имел `State.origin="*"`; проверка `e.source` пропускалась при `parent===self`, поэтому команды принимались от любого окна | E1: `assets/app.js:44`, `:1682`, `:1815` | исправлено |
| A26-03 | P1 | Atlas принимал сообщение с пустым `e.origin` (`if (e.origin && ...)`) | E1: `assets/atlas/atlas.js:376` | исправлено |
| A26-04 | P2 | `u3ve-embed.js` был собран из bridge v24.0, тогда как исходник v25.0; проверка была `note_gate` | E5: `build-embed.py --check` → STALE; `VERSION` 24.0 vs 25.0 | исправлено |
| A26-05 | P2 | В поставке лежала вторая копия Python-пакета `s2m_atlas/build/lib` (66 файлов, 372 KiB) | E5: `find s2m_atlas/build -type f | wc -l` → 66 | удалено |
| A26-06 | P2 | Security-check давал 58 предупреждений, из них 26 — ложные из-за построчного анализа; `SEC-ORIGIN` был только WARN | E2: `node tools/security-check.js` | исправлено |
| A26-07 | P2 | JS handoff принимал `tier:"Z"` и `origin.page:"evil"`; наборы `ACTIONS` в JS и Python расходились | E4: `seal evil page: true`, `tier Z: ACCEPTED`; E1: списки действий | исправлено |
| A26-08 | P3 | Код `H-13` в Python означал и «identity mismatch», и «legacy key migrated» | E1: `s2m_atlas/core/handoff.py:44`, `:301` | исправлено, введён H-15 |
| A26-09 | Info | 3 S2M-гейта (coverage, mutation, golden corpus) остаются skipped: нет входных корпусов/раннера | E2: `s2m_atlas gates` | открыто, честно |

## 3. Ключевые доказательства

### A26-01. Bridge: wildcard вместо fail-closed

До:

```text
origin_without_src= *
foreign_state_accepted= {"pwned":true}
```

Причина: `_origin()` возвращал `"*"`, если у iframe не было `src` или
`location`; `_onMessage` принимал любой origin при `origin === "*"`.
После: `origin_without_src= null`, `foreign_state_accepted= null`.
Исходник: `assets/integration/u3ve-bridge.js` — `normalizeOrigin()`,
`_origin()`, `_onMessage()`, `_post()`.

### A26-02. Stand: команды от любого окна

`State.origin` инициализировался как `"*"`, а listener делал проверку источника
только при `window.parent !== window`. В обычной вкладке `parent === self`,
поэтому `postMessage` от любого окна с `u3ve:setLocale`/`u3ve:applyConfig`
применялся. После: `safeOrigin()` не пропускает `"*"`/`"null"`; listener
требует `window.parent !== window`, `e.source === window.parent` и точный
`e.origin`; `postToHost` не отправляет без конкретного origin.

### A26-03. Atlas: пустой origin

`if (e.origin && e.origin !== location.origin) return;` пропускал `e.origin=""`.
После: `if (e.origin !== location.origin) return;` и обязательный
`e.source === frame.contentWindow`.

### A26-04. Embed: устаревший bundle

`u3ve-embed.js` содержал `var VERSION = "24.0"`, bridge — `25.0`.
`build-embed.py --check` возвращал 3, но гейт был `note_gate`.
После: bundle пересобран (127 688 B), проверка стала `py_gate`.

### A26-05. Дубликат Python-пакета

`git rm -r s2m_atlas/build`; `.gitignore` дополнен `s2m_atlas/build/`.
Поставка уменьшилась: stand 872 → 806 файлов, solver-plus 881 → 815.
Это не косметика: в архиве больше нет второй, потенциально устаревшей копии
кода, которую можно случайно импортировать.

### A26-07. Контракт handoff

До: `seal("bank", ..., {origin:{page:"evil"}})` → `ok:true`;
`tier:"Z"` → принимался. Наборы действий:

- JS: `send-bank`, `send-bank-node`, `send-bank-back`, `open-in-stand`,
  `export-file`, `import-file`, `export-url`, `import-url`, `copy-bank`,
  `send-to-solver`, `return-to-mathesis`;
- Python: те же плюс `import-task`, `export-mir`, `import-mir`,
  `export-evidence`, `import-evidence`, `journal`, `send-task`, но без
  `return-to-mathesis`.

После: JS получил `PAGES`, `TIERS` и полный union действий; Python получил
`return-to-mathesis`. `seal` и `validate` проверяют page/action/tier.
Добавлены тесты: неизвестная страница/действие/tier, отсутствующий origin.

## 4. Что работает хорошо

- Математическое ядро и solver-сертификаты: 37 проверок, независимый `verify`.
- Synthesis/Mathesis: 77 и 21 проверка, реальные сценарии, не только DOM.
- Runtime: 11 браузерных гейтов, мобильные режимы, no-JS, повреждённое storage.
- Упаковка: manifest с SHA-256, deploy freshness, standalone freshness.
- Честные отказы: `problem` и `index-sets` сообщают skipped, а не выдают
  отсутствующие корпуса за успех.

## 5. Оценка после исправлений

| Направление | До | После | Комментарий |
|---|---:|---:|---|
| Безопасность встраивания | 6.0 | 9.0 | origin fail-closed, embed свежий, SEC-ORIGIN — блокирующий |
| Контракты handoff | 7.0 | 9.0 | page/action/tier, union действий, H-15 |
| Воспроизводимость поставки | 7.0 | 9.0 | embed в гейте, дубликат удалён |
| Runtime и UX | 9.0 | 9.0 | регрессий не найдено полным прогоном |
| Тестовая наблюдаемость | 7.5 | 8.5 | +5 bridge-тестов, +1 handoff-тест, меньше шума |
| Документация | 7.5 | 8.5 | этот отчёт + ТЗ + отчёт о выполнении |

Итог: **7.3 → 8.9 / 10** без заявления о полноценном pentest.

## 6. Честная неготовность

1. Нет полноценного mutation/coverage-гейта для Python: 3 S2M-проверки
   пропущены, потому что нет корпусов и раннера.
2. Нет теста на утечку данных через `postMessage` в реальном cross-origin
   host; проверены fail-closed и штатный same-origin канал.
3. `assets/synth/v22-data.js` — 1 MiB одной строкой; это осознанная цена
   офлайн-данных, но она остаётся риском для памяти мобильных браузеров.
4. CSP есть у поставляемых страниц, но `legacy/firm-stand/index.html`
   остаётся без CSP; legacy не входит в основной продукт.
5. Аудит не заменяет внешний pentest и проверку браузерных 0-day.

## 7. Ссылки

- ТЗ на аудит: `audits/03_AUDIT_TZ_V26.md`
- ТЗ на исправления: `audits/05_REMEDIATION_TZ_V26.md`
- Отчёт о выполнении: `audits/06_REMEDIATION_REPORT_V26.md`

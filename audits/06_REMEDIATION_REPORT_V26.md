# REMEDIATION_V26 — отчёт о выполнении

Основание: `audits/05_REMEDIATION_TZ_V26.md`.
Дата: 2026-12-18. Ветка: `master`, база: `aeab46a`.

## 1. Что изменено

### R1. Origin fail-closed

| Файл | Изменение |
|---|---|
| `assets/integration/u3ve-bridge.js` | `normalizeOrigin()`; `_origin()` не возвращает `"*"`; `_onMessage()` требует точный `e.source` и `e.origin`; `_post()` не отправляет без origin |
| `assets/app.js` | `State.origin` по умолчанию `""`; `safeOrigin()`; listener требует `parent !== self`, `e.source === parent`, точный `e.origin`; `postToHost()` fail-closed |
| `assets/atlas/atlas.js` | `e.origin === location.origin`; обязательный `e.source === frame.contentWindow` |
| `assets/integration/u3ve-embed.js` | пересобран из нового bridge (127 688 B) |

### R2. Поставка

- `tools/gates.sh`: `build-embed.py --check` переведён из `note_gate` в `py_gate`.
- `s2m_atlas/build/` удалён из git (66 файлов) и добавлен в `.gitignore`.
- `tools/security-check.js`: `SEC-ORIGIN` теперь `FAIL`; `innerHTML` проверяется
  по всему statement. Предупреждений: **58 → 28**, из них 0 `SEC-ORIGIN`.

### R3. Handoff

- JS: `PAGES`, `TIERS`, union `ACTIONS`, проверка page/action/tier в `seal` и
  `validate`.
- Python: добавлен `return-to-mathesis`; `H-13` — identity mismatch,
  `H-15` — legacy migration.
- `registry.json`, `s2m_atlas/registry.json`, `errors.py`, `eval/generate.py`
  синхронизированы.

### R4. Тесты

- `tools/universal-check.js`: +4 проверки bridge (fail-closed, чужой origin,
  точный origin, исходящий targetOrigin). Всего 20.
- `tests/run.js`: +1 handoff-тест (unknown page/action/tier, missing origin);
  диапазон сообщений H-01..H-15. Всего 110.
- `pytest`: 101 passed.

## 2. Фактические результаты

```text
node tests/run.js                 110 passed, 0 failed
node tools/universal-check.js     UNIVERSAL CHECK PASSED · 20 checks
python3 -m pytest -q tests/unit   101 passed
node tools/security-check.js      SECURITY CHECK PASSED · 28 warnings
python3 tools/build-embed.py --check  [OK] 127688 bytes
python3 tools/package.py --check  PASSED · 145 modules, 5 artifacts fresh
bash tools/gates.sh --fast        ALL GATES PASSED
bash tools/gates.sh               ALL GATES PASSED · 11/11 browser, 0 failed
```

Архивы:

```text
u3ve-model-stand-v25.zip     806 files, testzip OK, s2m_atlas/build = 0
u3ve-solver-plus-v25.zip     815 files, testzip OK, s2m_atlas/build = 0
```

SHA-256 опубликованы в `releases/SHA256SUMS`; проверка `sha256sum -c` — OK.

## 3. Что осталось открытым

1. S2M mutation/coverage/golden corpus — 3 проверки skipped: нет корпусов.
2. Нет внешнего cross-origin pentest; проверен fail-closed и same-origin канал.
3. `assets/synth/v22-data.js` — большой однострочный файл, риск памяти.
4. `legacy/firm-stand/index.html` без CSP (legacy, вне основного продукта).

## 4. Ссылки

Публичные артефакты (сервер на 12000/12001):

- https://work-1-gityclbxvwvvspaf.prod-runtime.all-hands.dev/u3ve-model-stand-v25.zip
- https://work-1-gityclbxvwvvspaf.prod-runtime.all-hands.dev/u3ve-solver-plus-v25.zip
- https://work-2-gityclbxvwvvspaf.prod-runtime.all-hands.dev/u3ve-model-stand-v25.zip
- https://work-2-gityclbxvwvvspaf.prod-runtime.all-hands.dev/u3ve-solver-plus-v25.zip
- https://work-2-gityclbxvwvvspaf.prod-runtime.all-hands.dev/u3ve-mathesis-standalone.html
- https://work-2-gityclbxvwvvspaf.prod-runtime.all-hands.dev/u3ve-synthesis-standalone.html
- https://work-2-gityclbxvwvvspaf.prod-runtime.all-hands.dev/u3ve-standalone.html
- https://work-2-gityclbxvwvvspaf.prod-runtime.all-hands.dev/u3ve-solver-plus-standalone.html

## 5. Итог

P1 закрыты: bridge, stand и atlas больше не принимают команды от чужого окна.
P2 закрыты: embed свежий и обязателен в гейте, дубликат пакета удалён,
контракт handoff синхронизирован. P3 H-13/H-15 исправлен.
Продукт собран, упакован и проверен полным браузерным прогоном.

## 6. Приёмка ТЗ Mathesis v21

| Пункт | Реализация | Проверка |
|---|---|---|
| 1.1 диапазон только листовым входам | `assets/mathesis/equations.js`: `definedTargets`; `range:false` для output | `mathesis-check` 58, 59, 74; loop bank без `solution.conflict` |
| 2.1 существительное вместо прилагательного | `assets/mathesis/lexicon.js`: `STOP`, `PRONOUN`, `NOUN_SUFFIX`, `isAdjective`, `isNoun` | `mathesis-check` 60, 65, 73; `test_adjectives_are_not_variable_names` |
| 2.1 без самоссылок | `lexicon.js`: `lexicon.self-reference` для одного корня | `mathesis-check` 66, 67; `tests/run.js` self-reference |
| 3.1 без угаданных единиц | `assets/understanding/c4_quant.js`: нет единицы → `"1"` | `mathesis-check` 70, 71, 72, 75; `test_units_are_not_guessed_for_abstract_terms` |

Итог: `MATHESIS CHECK PASSED · 77 checks, 0 failed`; `pytest` 101 passed.

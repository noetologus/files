# PLAN — портирование data-layer из внешней версии в v21

**Ветка:** `feat/port-data-layer-other`
**База:** `ca2c0dc16bab90bc67d8b494a3b440f553cc6335` (`baseline: v21 before data-layer port`)
**Внешний источник:** `audit_other/u3ve-model-stand-v20` (гибрид `v20.1 + TZ_V21 + Deriver 1.1`)
**Принцип:** портировать только data-layer; не заменять v21; не трогать UI, деплой и Mathesis-патч; каждый компонент — с адаптером, риском и гейтом.

---

## 1. Baseline

| Проверка | Baseline |
|---|---|
| `git status` | рабочее дерево без коммитов; все файлы v21 в индексе |
| `git rev-parse HEAD` | `HEAD` отсутствовал; создан baseline-коммит `ca2c0dc` |
| `bash tools/gates.sh --fast` | `ALL GATES PASSED` (0 failed, browser skipped by `--fast`) |
| `node tests/run.js` | `72 passed, 0 failed` |
| `audit-static` | PASS, 30 warnings |
| `ui-binding` | PASS, 15 checks |
| `package` | PASS, 134 JS modules, 4 artifacts fresh |
| `problem` | PASS, 48 checks, 3 skipped (external FR/NL corpus absent) |
| `graph` | PASS, 47 checks, bounds excluded from structural rows |
| `Makefile` | в дереве отсутствует; эквивалент — `bash tools/gates.sh --fast` |

Baseline outputs сохранены в `.porting_baseline/` и перенесены в `PORTING_REPORT.md`.

---

## 2. Компоненты и решения

| Компонент | Source | Target | Адаптер | Риск | Гейт | Статус |
|---|---|---|---|---|---|---|
| Deriver core | `audit_other/.../assets/synth/deriver.js` | `assets/synth/deriver.js` | Загружается на `synthesis.html` после `problem.js`; Node-тесты через `tests/run.js`; без UI | `Date.parse` в `stampOf`; ES5; 631 строка | `v21-tests` (Deriver suite), `audit-static`, `package` | ✅ ported |
| Value bank | `audit_other/.../data/atlas/value-bank.json` | `data/atlas/value-bank.json` | Read-only JSON; source path scrubbed to `external/france/... (snapshot; not shipped)` | 886 KiB data; 23/272/27507 counts | `v21-tests` value-bank suite | ✅ ported |
| Archetype registry | `audit_other/.../data/atlas/archetypes.json` | `data/atlas/archetypes.json` | Read-only scaffolding; `scaffolding: true`; no decisions invented | 85/1010/2943; 3 bindings; 1 decidable/78 nodes; 32 divergent summaries | `v21-tests` archetype suite | ✅ ported as scaffolding |
| Archetype bindings | `audit_other/.../data/atlas/archetype-bindings.json` | `data/atlas/archetype-bindings.json` | Human declarations preserved byte-for-byte except no path rewrite needed | only 3 bindings; not a completed layer | `v21-tests` binding/decisions suite | ✅ ported |
| Decisions | `audit_other/.../data/atlas/decisions.json` | `data/atlas/decisions.json` | Read-only; asserts `0 solved`, `0 nodes decided` | must not be presented as solved | `v21-tests` decisions suite | ✅ ported |
| Param map | `audit_other/.../data/atlas/param-map.json` | `data/atlas/param-map.json` | Proposals-only; no application | `forms_total: null`; 12/86 candidates; 2340 unlockable unverified | `v21-tests` param-map suite | ✅ ported |
| Math defects | `audit_other/.../data/atlas/math-defects.json` | `data/atlas/math-defects.json` | Summary artifact; no fabricated list | 311 forms / 44 decision-unbound / 267 missing / 0 solved | `v21-tests` math-defects suite | ✅ ported |
| Series-time / series-index | `audit_other/.../assets/synth/problem.js` | `assets/synth/problem.js` | `opts.times` / `opts.units`; raw `years[]+values[]`; `series-ambiguous/gap/length`; `declared_elsewhere` | 253 added lines; target remains v21 base + additions | `v21-tests` series suite, `problem`, `unify` | ✅ ported |
| Unit provenance | `audit_other/.../assets/synth/problem.js` + `unify.js` | `assets/synth/problem.js`, `assets/synth/unify.js` | `bound[].unit`, `report.units_unknown`, `units` in unify | unit-blind TeX remains; visibility only | `v21-tests` unit suite | ✅ ported |
| Nested sum fix | `audit_other/.../assets/expr.js` | `assets/expr.js` | Same-axis nested summation carries `__seriesOf` | core evaluator change; covered by existing symbolic/expr tests | `v21-tests`, `symbolic`, `kernel` | ✅ ported |

---

## 3. Что отклонено и почему

| Компонент | Причина |
|---|---|
| `assets/synth/deriver-ui.js` | UI; запрещено ТЗ; слой данных не требует панели |
| `assets/atlas/deriver-bank.js` | 865 KiB generated UI carrier; без UI не нужен; value-bank JSON достаточно |
| `data/atlas/corpus-fr.json`, `corpus-nl.json` | 3 MiB NL corpus; не входит в перечень; не грузится страницами |
| `tools/archetype-check.js`, `tools/deriver-check.js` | Зависят от внешнего FR-corpus и `work/harness.js`; в чистом дереве не воспроизводятся; их проверки заменены локальным `v21-tests` suite |
| `tools/build-math-defects.js`, `tools/build-param-map.js` | Требуют отсутствующий `work/harness.js`; артефакты приняты как read-only snapshot |
| `tools/decide-archetypes.js` | Требует внешний FR corpus; не запускается; decisions приняты как scaffold с `0 solved` |
| `assets/synth/graph.js` внешней версии | Содержит регрессию bounds (constraints считаются structural rows); оставлен v21 `graph.js` |
| `assets/mathesis/*` внешней версии | Старше v21; потеряли бы финальный патч Mathesis |
| `assets/synth/ui.js` внешней версии | Нет v21 handoff/transfer; не трогаем UI |
| `assets-manifest.json` внешней версии | Устарел на 113 модулей; не портируем |
| `AGENTS.md` внешней версии | 34 байта с абсолютным путём; не портируем |
| `data/fixtures/*` внешней версии | Не нужны; target уже имеет свои fixtures |
| `u3ve-model-stand-v3` / v4 TZ | Другой, более старый контур; не относится к data-layer v21 |

---

## 4. Порядок работ

1. Baseline commit + branch.
2. Deriver core + value-bank + data adapter.
3. Archetype registry/bindings/decisions (scaffolding).
4. Param map + math defects.
5. Series-time/index + unit provenance + nested sum.
6. Regression tests in `tests/run.js` (each ported component covered).
7. Rebuild manifest/standalone artifacts; run gates.
8. `PLAN.md` + `PORTING_REPORT.md`; final `git diff --stat` / `git log`.

---

## 5. Критерии готовности

- `bash tools/gates.sh --fast` → `ALL GATES PASSED`;
- `audit-static`, `ui-binding`, `package`, `problem` — PASS;
- `node tests/run.js` ≥ 72 (фактически 85);
- no regressions vs baseline;
- no absolute paths in ported data (test);
- `graph.js` bounds fix preserved;
- no skipped/disabled gates introduced (baseline `problem` has 3 external-corpus skips; see report).

---


# V22 — новый сквозной сценарий в основном продукте

**Сценарий:** открыть `synthesis.html`, выбрать архетип `A60`, узел `G45G_FR_solar`, нажать **Synthesize archetype** и увидеть на экране 13 CV-рядов, unit provenance (`МВт`, unknown 0) и Deriver identity `TOTAL = Σ parts` с `certified: identity`, `residual 0`.

| Компонент | Source | Target | Как встроен в основной продукт | Риск | Гейт | Статус |
|---|---|---|---|---|---|---|
| UI panel | `synthesis.html` | та же страница | Статическая секция `#v22-panel`: archetype select, node select, кнопки Synthesize/Save | только A60 имеет aggregate binding | browser `synthesis-e2e.py` | ✅ |
| UI controller | `assets/synth/v22-ui.js` | тот же | Заполняет 85 архетипов, 78 узлов A60, вызывает `U.V22.build`, рендерит отчёт и таблицу | данные должны быть загружены | `test_v22_new_feature`, browser | ✅ |
| Core | `assets/synth/v22-archetype-synth.js` | тот же | Загружается страницей после Deriver; CLI — только вторичная обёртка | Deriver обязателен | `test_v22_new_feature` | ✅ |
| Embedded data | `assets/synth/v22-data.js` | тот же | Снимок `archetypes + bindings + value-bank`, загружается страницей; standalone получает его inline | 1.1 MiB | package / standalone | ✅ |
| Data-layer use | `data/atlas/*`, `assets/synth/deriver.js` | те же | A60 + `rte-fr-actual-generation-per-type` + family-sum identity + units | binding только A60 | assertions | ✅ |
| Scenario test | `tests/test_v22_new_feature.js` | тот же | Проверяет HTML-панель, скрипты, UI-вызов core и сборку A60; входит в `tests/run.js` | падает на v21 | `test_v22_new_feature` | ✅ |
| Browser path | `tools/synthesis-e2e.py` | тот же | Реальный клик `#v22-run` на `synthesis.html`, проверка DOM и 13 строк таблицы | нужен Chromium | browser gate | ✅ |

**Fail-to-pass:** `tests/test_v22_new_feature.js` на `ca2c0dc` падает (`synthesis.html is missing id="v22-panel"`), на v22 проходит.
**CLI:** `tools/v22-archetype-synth.js` оставлен только как smoke-обёртка; доказательством готовности служит UI-путь и browser E2E.

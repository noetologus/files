# PORTING_REPORT — data-layer из внешней версии в U3VE v21

**Ветка:** `feat/port-data-layer-other`
**Baseline commit:** `ca2c0dc16bab90bc67d8b494a3b440f553cc6335` (`baseline: v21 before data-layer port`)
**Final HEAD:** tip of `feat/port-data-layer-other` (`git rev-parse HEAD`)
**Внешний источник:** `audit_other/u3ve-model-stand-v20` (v20.1 + TZ_V21 + Deriver 1.1)
**Принцип:** только data-layer; v21 не заменялся; UI/деплой/Mathesis-патч не переписывались.

---

## 1. Baseline (до изменений)

`Makefile` в дереве отсутствует. Его эквивалент — `bash tools/gates.sh --fast`; это и использовалось.

| Команда / гейт | Baseline |
|---|---|
| `git status` | 376 файлов v21 в индексе; незакоммиченных коммитов нет |
| `git rev-parse HEAD` | `fatal: ambiguous argument 'HEAD'` — коммитов не было |
| `bash tools/gates.sh --fast` | **ALL GATES PASSED**, 0 failed, browser: 9 skipped by `--fast`, 40 s |
| `node tests/run.js` | **72 passed, 0 failed** |
| `audit-static` | **PASS**, 30 warnings |
| `ui-binding` | **PASS**, 15 checks |
| `package` | **PASS**, 134 JS modules, 4 artifacts fresh |
| `problem` | **PASS**, 48 checks, 3 skipped (external FR/NL corpus absent) |
| `graph` | **PASS**, 47 checks, 0 failed |
| `deploy-site.py --check` | PASS (baseline deploy tree) |

Baseline output files: `.porting_baseline/git.txt`, `gates.txt`, `tests.txt`.

---

## 2. Что портировано

| Компонент | Source | Target | Адаптация | Риск | Гейт | Статус |
|---|---|---|---|---|---|---|
| Deriver core | `audit_other/u3ve-model-stand-v20/assets/synth/deriver.js` | `assets/synth/deriver.js` | ES5 core; подключён на `synthesis.html` после `problem.js`; UI не добавлялся | `Date.parse` в `stampOf`; 631 строка | `v21-tests` (Deriver suite), `audit-static`, `package` | ✅ ported |
| Value bank | `audit_other/.../data/atlas/value-bank.json` | `data/atlas/value-bank.json` | read-only JSON; source-path заменён на `external/france/... (snapshot; not shipped)` | 886 KiB; 23 datasets / 272 series / 27 507 points | `v21-tests` value-bank suite | ✅ ported |
| Archetype registry | `audit_other/.../data/atlas/archetypes.json` | `data/atlas/archetypes.json` | `scaffolding: true`; решения не выдумывались | 85 archetypes / 1010 nodes / 2943 formulas; 32 divergent summaries | `v21-tests` archetype suite | ✅ ported as scaffolding |
| Archetype bindings | `audit_other/.../data/atlas/archetype-bindings.json` | `data/atlas/archetype-bindings.json` | human declarations preserved | 3 bindings, 0 invalid | `v21-tests` binding suite | ✅ ported |
| Decisions | `audit_other/.../data/atlas/decisions.json` | `data/atlas/decisions.json` | read-only scaffold | 0 archetypes decided / 0 nodes / 0 rows solved | `v21-tests` decisions suite | ✅ ported |
| Param map | `audit_other/.../data/atlas/param-map.json` | `data/atlas/param-map.json` | proposals-only; `forms_total: null` | 86 missing names; 12 mappable; 2340 unlockable unverified | `v21-tests` param-map suite | ✅ ported |
| Math defects | `audit_other/.../data/atlas/math-defects.json` | `data/atlas/math-defects.json` | summary artifact, no fabricated rows | 311 forms / 44 decision-unbound / 267 missing / 0 solved | `v21-tests` math-defects suite | ✅ ported |
| Series-time / series-index | `audit_other/.../assets/synth/problem.js` | `assets/synth/problem.js` | `opts.times`, `opts.units`, raw `years[]+values[]`, `series-ambiguous/gap/length`, `declared_elsewhere` | 295-line delta; v21 base preserved | `v21-tests` series suite, `problem`, `unify` | ✅ ported |
| Unit provenance | `audit_other/.../assets/synth/problem.js` + `unify.js` | `assets/synth/problem.js`, `assets/synth/unify.js` | `bound[].unit`, `report.units_unknown`, `units` in unify | TeX units still absent; visibility only | `v21-tests` unit suite | ✅ ported |
| Nested sum fix | `audit_other/.../assets/expr.js` | `assets/expr.js` | same-axis nested summation carries `__seriesOf` | core evaluator change; covered by existing symbolic/kernel tests | `v21-tests`, `symbolic`, `kernel` | ✅ ported |

---

## 3. Отклонено (и почему)

| Компонент | Причина |
|---|---|
| `assets/synth/deriver-ui.js` | UI; запрещено ТЗ; data-layer не требует панели |
| `assets/atlas/deriver-bank.js` | 865 KiB generated carrier for UI; value-bank JSON достаточно |
| `data/atlas/corpus-fr.json`, `corpus-nl.json` | 3 MiB corpus; не входит в перечень; страницами не загружается |
| `tools/archetype-check.js`, `tools/deriver-check.js` | Зависят от внешнего FR-corpus и `work/harness.js`; в чистом дереве не воспроизводятся; заменены локальными проверками в `tests/run.js` |
| `tools/build-math-defects.js`, `tools/build-param-map.js` | Требуют отсутствующий `work/harness.js`; артефакты приняты как snapshot |
| `tools/decide-archetypes.js` | Требует внешний corpus; decisions приняты как scaffold с `0 solved` |
| `assets/synth/graph.js` внешней версии | Регрессия `bounds` (constraints считаются structural rows); оставлен v21 `graph.js` |
| `assets/mathesis/*` внешней версии | Старше v21; потеряли бы финальный Mathesis-патч |
| `assets/synth/ui.js` внешней версии | Нет v21 handoff/transfer; UI не трогали |
| `assets-manifest.json` внешней версии | Устарел на 113 модулей |
| `AGENTS.md` внешней версии | 34 байта с абсолютным путём; не портировали |
| `data/fixtures/*` внешней версии | Не нужны; в v21 свои fixtures |

---

## 4. Финальные проверки

| Команда / гейт | Final |
|---|---|
| `bash tools/gates.sh --fast` | **ALL GATES PASSED**, 0 failed, 45 s |
| `node tests/run.js` | **85 passed, 0 failed** (+13 к baseline 72) |
| `audit-static` | **STATIC AUDIT PASSED**, 30 warnings (baseline 30) |
| `ui-binding` | **UI-BINDING CHECK PASSED**, 15 checks |
| `package` | **PACKAGE CHECK PASSED**, 135 JS modules, 4 artifacts fresh |
| `problem` | **PROBLEM CHECK PASSED**, 48 checks, 3 skipped (external corpus) |
| `graph` | **GRAPH CHECK PASSED**, 47 checks, 0 failed |
| `deploy-site.py --dest /tmp/u3ve-deploy` | `DEPLOY BUILD OK — 209 файлов, 14.88 MiB, 160 sha256` |
| `deploy-site.py --check /tmp/u3ve-deploy` | **DEPLOY CHECK PASSED** |
| `git status` (tracked) | clean; untracked только входные аудиты/архивы |

### 4.1. Регрессии, которые проверены отдельно

- `graph.js`: bounds не считаются structural equations. `GRAPH CHECK PASSED · 47 checks`; тест `a bound is not a structural equation` в `tests/run.js` зелёный.
- Mathesis handoff/transfer: `mathesis` 57/57, `synthesis` 18, `kernel` 31 — без изменений.
- Deploy: сборка и проверка ссылок прошли; в текущем `deploy/nginx-math-stand.conf` отдельного маршрута `/x/` нет, поэтому проверялся весь deploy-tree и локальные ссылки (`DEPLOY CHECK PASSED`).
- UI: `ui-binding` 15/15, `ui-theme-audit` в browser-наборе не запускался из-за `--fast`; UI-код не менялся.

### 4.2. Абсолютные пути

- В портированных `data/atlas/*.json` и `assets/synth/deriver.js` нет абсолютных путей; это отдельный тест `ported data files contain no absolute source paths`.
- В старом дереве v21 остаются исторические упоминания внешнего corpus в `tools/*-check.js` и документации; они не используются новым data-layer и не добавлялись этим портом.

### 4.3. Skipped / disabled

- Browser gates: 9 skipped **только** потому, что финальная команда — `bash tools/gates.sh --fast` (как требует ТЗ).
- `problem`: 3 internal skips — внешний FR/NL corpus недоступен в окружении (каталог отсутствует/не читается). Это baseline-поведение, не ослабление гейта. Полный прогон этих трёх проверок невозможен без самого corpus; локальный fixture не подменяет 1810-node FR payload.
- Ни один node-gate не отключён, не помечен `xfail` и не ослаблен.

---

## 5. Git

### `git log --oneline ca2c0dc..HEAD`

```
HEAD docs: add data-layer porting report
f7c0875 chore: preserve pre-existing v21 working-tree changes
d5fb8a5 build: refresh manifest and standalone artifacts after data-layer port
61569ec test(data-layer): cover Deriver, atlas snapshots and series binding
7a01427 feat(synth): port series-time/index binding and unit provenance
3fe5d5e feat(data-layer): port Deriver, value-bank and atlas snapshots
```

### `git diff --stat ca2c0dc..HEAD`

```
 42 files changed, 132363 insertions(+), 505 deletions(-)
```

Ключевые файлы: `assets/synth/deriver.js` (+631), `assets/synth/problem.js` (+295/-?),
`assets/synth/unify.js` (+49), `assets/expr.js` (+40), `data/atlas/*` (+127k lines),
`tests/run.js` (+357), `synthesis.html` (adapter script), `assets-manifest.json`,
4 standalone artifacts, package zip/tar.

---

## 6. Вывод

Data-layer внешней версии портирован в v21 без замены продукта и без UI-фич:
Deriver, value-bank, 85-архетипный scaffolding, 3 human bindings, 0 выдуманных решений,
param-map, math-defects, series-time/index binding и unit provenance.
Финальный `bash tools/gates.sh --fast` — **ALL GATES PASSED**; `tests/run.js` — **85/85**.
Единственное ограничение — 3 baseline-skip в `problem`, вызванные отсутствием внешнего
FR/NL corpus; они не добавлены и не отключены этим портом.

---

# V22 — новый пользовательский путь в основном продукте

**Ветка:** `feat/v22-new-feature`
**База:** `5a90237` (tip `feat/port-data-layer-other`)
**Сценарий:** открыть `synthesis.html`, выбрать архетип `A60`, узел `G45G_FR_solar`, нажать **Synthesize archetype**; на экране появляются 13 CV-рядов, unit provenance (`МВт`, unknown 0) и Deriver identity `TOTAL = Σ parts` (`certified: identity`, `residual 0`).

## V22 baseline

| Проверка | Baseline |
|---|---|
| `git status` | tracked clean; ветка `feat/v22-new-feature` от `5a90237` |
| `bash tools/gates.sh --fast` | `ALL GATES PASSED`, 0 failed, 45 s |
| `node tests/run.js` | 85 passed, 0 failed |
| `audit-static` / `ui-binding` / `package` / `problem` | PASS / PASS / PASS / PASS (48 checks, 3 external skips) |

## V22 implementation

| Компонент | Source | Target | Как встроен в основной продукт | Риск | Гейт | Статус |
|---|---|---|---|---|---|---|
| UI panel | `synthesis.html` | та же страница | Секция `#v22-panel`: `#v22-archetype`, `#v22-node`, `#v22-run`, `#v22-save`, `#v22-report`, `#v22-series` | только A60 имеет aggregate binding | browser `synthesis-e2e.py` | ✅ |
| UI controller | `assets/synth/v22-ui.js` | тот же | Заполняет 85 архетипов и 78 узлов A60, вызывает `U.V22.build`, рендерит DOM | требует `U.V22Data` | `test_v22_new_feature`, browser | ✅ |
| Core | `assets/synth/v22-archetype-synth.js` | тот же | Загружается страницей после Deriver; CLI — вторичная обёртка | Deriver обязателен | `test_v22_new_feature` | ✅ |
| Embedded data | `assets/synth/v22-data.js` | тот же | Снимок archetypes/bindings/value-bank; страница и standalone получают его inline | 1.1 MiB | package / standalone | ✅ |
| Data-layer use | `data/atlas/*`, `assets/synth/deriver.js` | те же | A60 + RTE per-type + family-sum identity + units | binding scope A60 only | assertions | ✅ |
| Scenario test | `tests/test_v22_new_feature.js` | тот же | Проверяет HTML-панель, скрипты, UI-вызов core, A60 build и negative cases без binding/bank | fails on v21 | `test_v22_new_feature` | ✅ |
| Browser path | `tools/synthesis-e2e.py` | тот же | Реальный select + click `#v22-run` на `synthesis.html`, проверка DOM и 13 строк таблицы | нужен Chromium | browser gate | ✅ |

## Fail-to-pass evidence

```text
# v21 worktree ca2c0dc
$ node tests/test_v22_new_feature.js
test_v22_new_feature FAIL · synthesis.html is missing id="v22-panel"
rc=1

# v22 branch
$ node tests/test_v22_new_feature.js
test_v22_new_feature PASS · main product synthesis.html · A60 · G45G_FR_solar · 13 series · 12 equations · identity=1
rc=0
```

## Browser evidence (main product)

`tools/synthesis-e2e.py` открывает `synthesis.html`, выбирает `A60` и `G45G_FR_solar`, кликает `#v22-run` и проверяет DOM:

```text
STATUS: ok · 13 series · 12 equations
REPORT: Unit provenance · rte-fr-actual-generation-per-type · expected МВт · series МВт · unknown 0
Deriver identity · TOTAL=... · certified: identity · residual 0
ROWS: 13
SYNTHESIS E2E PASSED
```

Скриншот: `v22-synthesis.png` (в корне рабочей копии).

## V22 final

| Проверка | Final |
|---|---|
| `bash tools/gates.sh --fast` | **ALL GATES PASSED**, 0 failed, 45 s |
| `node tests/run.js` | **86 passed, 0 failed** |
| `audit-static` | PASS, 30 warnings (same as baseline) |
| `ui-binding` | PASS, 15 checks |
| `package` | PASS, **138 JS modules**, 4 artifacts fresh |
| `problem` | PASS, 48 checks, 3 external-corpus skips (baseline) |
| `graph` | PASS, 47 checks |
| `tools/synthesis-e2e.py` | **SYNTHESIS E2E PASSED** |
| deploy build/check | PASS |

Ограничение: 3 baseline-skip в `problem` остаются из-за отсутствия внешнего FR/NL corpus;
это не ослабление и не отключение. Browser-гейты в `--fast` пропущены по определению режима;
v22 browser E2E запускался отдельно и прошёл.

## V22 git

### `git log --oneline ca2c0dc..HEAD`

```text
0fa8afc docs(v22): report main-product scenario and browser evidence
0e16d94 feat(v22): wire archetype synthesis into synthesis.html
db5e696 docs(v22): refresh final git stat
1c6a731 docs(v22): add final git evidence
21923cd docs(v22): document end-to-end scenario and evidence
765fd9c feat(v22): add runnable demo
fa91205 test(v22): add fail-to-pass archetype synthesis acceptance
9319f7e feat(v22): add archetype synthesis API
5a90237 docs: record final gate timing
33a8ea3 docs: pin porting report to branch tip
ccbb295 docs: add data-layer porting report
f7c0875 chore: preserve pre-existing v21 working-tree changes
d5fb8a5 build: refresh manifest and standalone artifacts after data-layer port
61569ec test(data-layer): cover Deriver, atlas snapshots and series binding
7a01427 feat(synth): port series-time/index binding and unit provenance
3fe5d5e feat(data-layer): port Deriver, value-bank and atlas snapshots
```

### `git diff --stat ca2c0dc..HEAD`

```text
 52 files changed, 133402 insertions(+), 505 deletions(-)
```

V22 основной путь добавляет `synthesis.html` panel, `assets/synth/v22-{data,archetype-synth,ui}.js`,
`tests/test_v22_new_feature.js`, `tools/v22-archetype-synth.js` (secondary), browser assertions in
`tools/synthesis-e2e.py`, plus `REPORT.md`, `DEMO.md`, `PLAN.md`, screenshot and refreshed artifacts.

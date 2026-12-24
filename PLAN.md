# U3VE v31 «CONSTRUCTOR» — план и состояние

Нормативный документ: ТЗ v31 (2026-12-22). Этот файл — единственное место, где
хранится фактическое состояние: после сброса песочницы работа продолжается
отсюда и от последнего тега.

## Восстановление (после сброса песочницы)

```bash
git clone https://github.com/noetologus/files.git && cd files
git checkout fix/v29.7-llm-connector
cat PLAN.md && cat artifacts/gates-report.json
python3 -m pip install playwright && python3 -m playwright install chromium
bash tools/gates.sh
```

Тег каждого вехи: `v31-m1`, `v31-m2`, … Релиз — только при `STRICT=1` и
`failed=0, skipped=0`.

## M1 — оболочка, Nexus-вкладка, переносимые дефекты (ГОТОВО)

| Пункт | Что сделано | Доказательство |
|---|---|---|
| §1 C1 | `MAX_CHILDREN = 8`, `CAP-CHILDREN` | `node tools/aggregate-check.js` → 16/16 |
| §1 C2 | acorn вендорен в `tools/vendor/acorn.js`, резолвер `tools/lib/acorn.js` | `arch-deps`, `arch-cycles`, `complexity` без node_modules |
| §1 C4 | `version.json.release` = `v30`, `set_version.py` метёт поле | `node tools/version-parity.js` → 8/8 |
| §1 C5 | `tools/build-manifest.py`, `tools/coverage-gate.js` | `--check` PASS; `artifacts/coverage.json` |
| §2.1 | вкладки X-RAY / Nexus Editor / Quality Analyzer / Gates & History, общее состояние проекта | `tools/tab-integrity.js` 13/13 + `workbench-e2e` |
| §2.2 | все вкладки читают `journal.materialize`, пишут через `appendOp` | `tools/ssot-check.js` 9/9 |
| §2.3 | `assets/nexus-embed.js` — mountable API `U.NexusEditor.mount/setModel/setReadOnly/destroy` | `tools/adapter-contract.js` 17/17 |
| §2.4 | `op:"presentation"` в журнале, вне `stateHash` | `tests/test_v31_constructor.mjs` |
| §3.2 | editEvent → ровно один journal-op (6 видов) | `adapter-contract`, `op-coverage` 21/21 |
| §3.3 | типизированные порты: DOMAIN-MISMATCH, CONNECTION-NO-BUS, UNIT-CONFLICT, дубли | unit-тест + adapter-contract |
| §3.4 | правка на Layer 0 создаёт слой «Topology edits» | `assets/shell.js::editableLayer` |
| §4.2 | `assets/quality.js`: RW-01/02/03/05/06, RF-01/RF-03, ST-01/02/03 | unit-тест, детерминизм проверен |
| §4.4 | apply-flow: sandbox → ops → новый слой `Q-<code>` → re-materialize | unit-тест `apply-removes-finding` |
| §0.3 | `tools/checkpoint-gate.sh` (clean + pushed) | запускать после каждого эпика |

## M2 — merge/conflicts, rewiring агрегата, refine связей (НЕ НАЧАТО)

- CF-01…CF-04: панель разрешения конфликтов cherry-pick с diff и стратегиями
  (`keep-both-namespace` / `override-with-evidence` / `refuse`), новый код
  `MERGE-CONFLICT`; молчаливое затирание запрещено тестом.
- Rewiring в Aggregate-вкладке: переключение interface-порта ребёнка на другую
  родительскую шину через `remove`+`add` в активном слое.
- Refine связи `line L0→L2` с evidence и авто-fallback при выключении слоя.
- Gate: расширить `aggregate-check` сценариями rewiring; `tests/test_v31_merge.mjs`.

## M3 — LLM-контракт и per-module соединения (НЕ НАЧАТО)

- `u3ve.quality-task/1.0` / `u3ve.quality/1.0`, schema-валидация, `parseJson`,
  evidence-gate (`locateQuote`), monotone check, budget guard.
- `tools/llm-contract-lint.js` (DATA-04): ключ не в envelope, ops проходят гейты.
- Вкладка LLM Connections: профили per-module (`mathesis` / `workbench` /
  `solver` / `nexus`), `profileId` в handoff вместо ключа, Qwen relay.

## M4 — линтеры, «прокликать всё», анти-потеря, деплой (НЕ НАЧАТО)

- `tools/dead-node-crawl.py`: клик по каждому интерактиву на каждой странице и
  вкладке, артефакт `artifacts/ui-crawl.json`, FAIL при dead-button/console/404.
- `dead-button.js`, `error-handling.js`, `pipeline-check.js`.
- Write-ahead журнал в IndexedDB + auto-commit + backup + remote sync.
- Версия 31.0.0, пересборка standalone/dist, `deploy-check --live`, live-probe,
  тег `v31` и релиз с архивами.

## Известные границы M1

- Вкладки Aggregate и LLM пока живут в модальном окне (Aggregate) и не вынесены
  в отдельные вкладки; LLM-соединения остаются в `mathesis/llm-ui.js`.
- `dead-node-crawl` не написан: браузерное покрытие сейчас даёт `workbench-e2e`
  (вкладки, Nexus, качество) и `ui-audit`.
- `quality.js` не использует LLM: только детерминированные правила.

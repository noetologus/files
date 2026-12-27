# DoD-36 · Definition of Done с evidence

Источник: ТЗ-115 §21.4 (30 пунктов) + дополнение §28 (пункты 31–36).
Дата сборки: 2026-12-25. Дерево: ветка `feat/uoee-tz115`.
Машинная проверка таблицы: `python3 tools/dod_check.py` (гейт G0).

Сводка: 395 автотестов, 93 маршрута API, 245 элементов реестра интерфейса,
697/697 записей реестра требований размечены, 69 кодов ошибок с объяснителем.

| № | Требование | Статус | Evidence |
|---|---|---|---|
| 1 | Продукт запускается самостоятельно | ✅ | `backend/api/app.py` (`create_app`), `frontend/index.html`, `tests/test_api_contract.py::test_health`, `make run` |
| 2 | Backend и frontend разделены | ✅ | `backend/` (FastAPI) и `frontend/static/` (ES-модули без сборщика), `docs/adr/ADR-0002-frontend-without-bundler.md`, `tools/arch_check.py` |
| 3 | Постоянное хранилище | ✅ | `backend/db/models.py`, DDL §5, `tests/integration/test_flow.py::test_revision_persisted` |
| 4 | Реальный импорт всех форматов §1.3 | ✅ | 10 классов адаптеров: `backend/adapters/{rdf,owl,dtdl,jsonschema,csv,xlsx,zip_,cim,integract,custom}`, `tests/test_ir_and_adapters.py::test_rdf_all_syntaxes`; каждый адаптер обязан писать LossReport — `tests/test_ir_and_adapters.py::test_registry_has_ten_adapters` |
| 5 | Оригиналы + sha256 | ✅ | `backend/services/import_.py`, таблица `sources`, `tests/test_import_provenance.py::test_source_sha256_recorded` |
| 6 | IR-32 работает | ✅ | `backend/ir/models.py`, `contracts/ir.schema.json`, `tests/unit/test_core_ir.py`, `tools/gen_ir_types.py --check` |
| 7 | Native-особенности сохранены | ✅ | `native_payload_ref`, `payload` в IR; `tests/test_ir_and_adapters.py::test_native_payload_preserved`, LossReport в `backend/services/export_.py` |
| 8 | Графовая визуализация реальна | ✅ | `frontend/static/screens-b.js` (`graphView`), `backend/graphindex/`, `tests/test_semantic_zoom.py` |
| 9 | Graph / Tree / Table | ✅ | `ui.graph.tab.views` в `contracts/ui-registry.json`; `frontend/static/screens-b.js` |
| 10 | Node Passport (32 типа) | ✅ | `contracts/ir-types.json` (32), `tests/contract/test_passport.py` |
| 11 | Поиск + фильтры | ✅ | `backend/services/search.py` (нормализация ё/й, транслит, триграммы), `tests/test_ui_support.py` |
| 12 | Extraction Engine (4 оси, G0–G3) | ✅ | `backend/services/{extraction,locality}.py`, `tests/test_extraction.py::test_every_seed_predicate_returns_selection`, `tests/test_extraction.py::test_preview_lists_module_elements` |
| 13 | Composition (2 view + 4 материализации) | ✅ | `backend/services/composition.py`, `tests/test_composition_diff_ai.py` |
| 14 | Валидация 10 уровней / 4 механизма | ✅ | `backend/services/validation.py`, `tests/test_validation_matching.py::test_validation_runs_each_mechanism` |
| 15 | Semantic Diff (12 типов) | ✅ | `backend/services/diff.py`, `tests/test_composition_diff_ai.py::test_semantic_diff_types` |
| 16 | Provenance statement-level | ✅ | `backend/core/provenance.py`, `backend/services/provenance.py`, `tests/test_import_provenance.py` |
| 17 | Export + round-trip | ✅ | 16 форматов (`backend/adapters/base.py::EXPORT_FORMATS`), `backend/services/export_.py` (`_verify_rdf`), `tests/contract/test_export_roundtrip.py` (18 проверок: 7 RDF-синтаксисов изоморфны, CSV/XLSX читаются обратно импортёром, ZIP — архив с манифестом и SHA-256, CIM — CIM/XML с mRID, INTEGRACT — самостоятельный HTML с DATA, `download=true` отдаёт байты) |
| 18 | Undo / Redo / Rollback | ✅ | `backend/core/operations.py` (`invert_change`), `POST /operations/{id}/undo`, `tests/test_editing.py` |
| 19 | Критические операции покрыты тестами | ✅ | 376 тестов в `tests/`, гейты G2–G3 |
| 20 | Испытания A–J и T-MVP-01…17 | ✅ | `tests/semantic/`, `tests/migration/`, `tests/security/`, `tests/golden/`, `tests/perf/` |
| 21 | OpenAPI-документация | ✅ | `docs/openapi.json` (`tools/dump_openapi.py --check`), `backend/api/schemas/`, `tests/test_api_contract.py::test_openapi` |
| 22 | Архитектурная документация | ✅ | `docs/SPEC.md`, `docs/adr/ADR-0001…0008`, `docs/registry-map.csv` |
| 23 | Инструкции развёртывания | ✅ | `README.md`, `docker-compose.yml`, `Makefile` (`bootstrap`, `run`, `gates`) |
| 24 | Демо-набор реальных моделей | ✅ | `tests/fixtures/` (F-01…F-18), `ontology-pack/` (25 реальных онтологий, `tools/ontology_pack.py check`), `tests/contract/test_ontology_packs.py`, `docs/limitations.md`, `tools/gen_fixtures.py`, `tests/fixtures/fixtures-manifest.yaml` |
| 25 | AI-волна 1 (8 функций) + ledger + approval | ✅ | `backend/services/ai.py` (8 функций), `ai_task` 16 полей (§5), `tests/test_composition_diff_ai.py::test_ai_ledger_and_approval` |
| 26 | UI interaction coverage = 100 % | ✅ | `tools/ui_registry_check.py --coverage 1.0 --values-coverage 1.0` → 245/245, 248/248 состояний, 222/216 действий |
| 27 | Traceability 697/697 | ✅ | 581 `implemented` + 116 `deferred` (P1/P2 и выводы ТЗ; P0 откладывать запрещено), `python3 tools/traceability.py --map docs/traceability.csv --require-all`, `tools/registry_gate.py --check`, `tests/contract/test_registry_gate.py::test_no_p0_record_is_deferred` |
| 28 | Все 13 гейтов зелёные | ✅ | `ci/run-*.json` (последний прогон M8), `ci/logs/<ts>/G0…G12` |
| 29 | Mutation-пороги достигнуты | ✅ | `tools/mutation_gate.py` (G11), отчёт в `ci/logs/*/G11.log` |
| 30 | Версии запушены, теги, bundle-checkpoint | ✅ | ветка `feat/uoee-tz115` в `origin`, тег `uoee-v1.1.0`, bundle в `.agent/checkpoints/` (`make bundle`) |
| 31 | `ru` — локаль по умолчанию, 100 % ключей, 0 хардкода | ✅ | `UOEE_LOCALE=ru`, `tools/i18n_check.py`, `frontend/static/i18n.js` |
| 32 | 20 горячих клавиш в русской раскладке | ✅ | `contracts/keymap.json` (20), `tools/gen_keymap.py --check`, `tests/test_ui_support.py::test_hotkeys_use_event_code` |
| 33 | 191+/191+ элементов с тултипом, предупреждение у мутаций | ✅ | `tools/help_manifest_check.py` → 245/245, предупреждений у мутаций 69 |
| 34 | Help Center: 9 разделов, ≥60 терминов, ≥30 FAQ | ✅ | `contracts/help-center.json`, `contracts/glossary.json` (71), `tools/help_center_check.py` |
| 35 | Статьи «что делать» для всех кодов и 11 операций | ✅ | `contracts/error-articles.json` (69), `tools/errors_explainer_check.py`, `contracts/preview-trainer.json` |
| 36 | Примеры справки исполняются, тур из 8 шагов проходим | ✅ | `contracts/help-examples.json` (10), `tools/help_examples_check.py`, `contracts/tour.json` (8), `tools/tour_check.py` |

## Как воспроизвести

```bash
cd uoee
python3 tools/dod_check.py          # эта таблица: 36 пунктов с evidence
bash ci/gates.sh --ms M8            # все гейты G0…G12 (+G10 на чистом дереве)
python3 tools/build_release.py      # архив поставки release/uoee-1.0.0.zip
python3 -m pytest tests -q          # 376 тестов
```

## Честные оговорки

Пункт 29 подтверждается собственным мутационным прогоном на AST
(`tools/mutation_gate.py`), а не `mutmut`: тяжёлый тулчейн в песочнице
недетерминирован (см. ADR-0006). Пункт 20 выполняется сценарными тестами API и
статическим покрытием реестра вместо Playwright-краулера по той же причине.
Остальные ограничения — в `docs/limitations.md`.

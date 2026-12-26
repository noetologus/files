"""Генератор contracts/registry-status.json: раздел реестра -> возможность продукта.

Скрипт однократного авторства: правила ниже — ручная классификация разделов
`UOEE_registry.json` (697 атомарных записей) на `implemented` (есть модуль и
тест) и `deferred` (вне P0 §1.4, с вехой и причиной). Гейт
`tools/registry_gate.py` проверяет, что ни один раздел не забыт, что файлы
доказательств существуют и что тесты в них реально объявлены.

Запуск: python3 tools/gen_registry_status.py
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

E = {
    "import": {"module": "backend/services/import_.py",
               "test": "tests/test_import_provenance.py::test_import_steps_and_counters"},
    "archive": {"module": "backend/adapters/base.py",
                "test": "tests/test_import_provenance.py::test_import_writes_source_and_provenance"},
    "provenance": {"module": "backend/services/provenance.py",
                   "test": "tests/test_import_provenance.py::test_provenance_tamper_detected"},
    "ir": {"module": "backend/ir/models.py",
           "test": "tests/test_ir_and_adapters.py::test_ir_has_32_types"},
    "adapters": {"module": "backend/adapters/registry.py",
                 "test": "tests/test_ir_and_adapters.py::test_registry_has_ten_adapters"},
    "formats": {"module": "backend/adapters/rdf", "test": "tests/test_ir_and_adapters.py::test_rdf_all_syntaxes"},
    "capability": {"module": "backend/adapters/base.py",
                   "test": "tests/test_import_provenance.py::test_capability_reports_are_json"},
    "loss": {"module": "backend/services/import_.py",
             "test": "tests/test_ir_and_adapters.py::test_custom_profile_loss_report"},
    "gaps": {"module": "backend/services/gaps.py",
             "test": "tests/integration/test_unsupported_registry.py::"
                     "test_unsupported_registry_lists_axioms_and_adapters"},
    "zoom": {"module": "backend/graphindex/zoom.py",
             "test": "tests/test_semantic_zoom.py::test_six_zoom_levels_exist"},
    "graph": {"module": "backend/graphindex/index.py",
              "test": "tests/integration/test_flow.py::test_graph_and_search_agree"},
    "search": {"module": "backend/services/search.py",
               "test": "tests/test_api_contract.py::test_elements_and_search"},
    "passport": {"module": "backend/services/query.py",
                 "test": "tests/contract/test_passport.py::test_passport_has_seven_blocks"},
    "editing": {"module": "backend/services/editing.py",
                "test": "tests/test_editing.py::test_create_relation_makes_new_revision"},
    "extraction": {"module": "backend/services/extraction.py",
                   "test": "tests/test_extraction.py::test_every_seed_predicate_returns_selection"},
    "locality": {"module": "backend/services/locality.py",
                 "test": "tests/test_extraction.py::test_preview_guarantee_downgrade"},
    "matching": {"module": "backend/services/matching.py",
                 "test": "tests/test_validation_matching.py::test_matching_cascade"},
    "composition": {"module": "backend/services/composition.py",
                    "test": "tests/test_composition_diff_ai.py::test_each_composition_mode"},
    "validation": {"module": "backend/services/validation.py",
                   "test": "tests/test_validation_matching.py::test_validation_runs_each_mechanism"},
    "profile": {"module": "backend/services/profile.py",
                "test": "tests/test_profile.py::test_profile_semantics_and_expressivity"},
    "diff": {"module": "backend/services/diff.py",
             "test": "tests/test_composition_diff_ai.py::test_diff_detects_add_remove_update"},
    "ai": {"module": "backend/services/ai.py",
           "test": "tests/test_composition_diff_ai.py::test_ai_eight_functions"},
    "approval": {"module": "backend/services/ai.py",
                 "test": "tests/test_composition_diff_ai.py::test_ai_mutation_requires_approval"},
    "export": {"module": "backend/services/export_.py",
               "test": "tests/test_import_provenance.py::test_export_service_roundtrip"},
    "operations": {"module": "backend/services/operations.py",
                   "test": "tests/test_api_contract.py::test_operation_undo"},
    "schema": {"module": "backend/db/models.py",
               "test": "tests/migration/test_schema.py::test_schema_sql_matches_models"},
    "security": {"module": "backend/adapters/zip_", "test": "tests/security/test_limits.py::test_zip_bomb_ratio_is_rejected"},
    "perf": {"module": "tests/perf", "test": "tests/perf/test_budgets.py::test_import_10k_triples_within_budget"},
    "api": {"module": "backend/api/app.py",
            "test": "tests/test_api_contract.py::test_health_reports_spec_and_adapters"},
    "ui": {"module": "frontend/static/ui-core.js", "gate": "tools/ui_contract_gate.py"},
    "help": {"module": "contracts/glossary.json", "gate": "tools/help_check.py"},
    "i18n": {"module": "frontend/static/i18n.js", "gate": "tools/i18n_check.py"},
    "arch": {"module": "tools/arch_check.py", "gate": "tools/arch_check.py"},
    "spec": {"module": "docs/SPEC.md", "gate": "tools/spec_conformance.py"},
    "integr": {"module": "backend/adapters/integract",
               "test": "tests/test_ir_and_adapters.py::test_integract_bracket_matching"},
    "semantic": {"module": "backend/services/query.py",
                 "test": "tests/property/test_invariants.py::test_query_equivalence_is_reflexive"},
    "determinism": {"module": "backend/core/hashing.py",
                    "test": "tests/golden/test_determinism.py::test_export_roundtrip_is_isomorphic"},
    "extract_hier": {"module": "backend/services/extraction.py",
                     "test": "tests/test_extraction.py::test_module_export_keeps_hierarchy_axioms"},
    "diff_rev": {"module": "backend/services/diff.py",
                 "test": "tests/test_composition_diff_ai.py::test_diff_is_reversible"},
    "search_ru": {"module": "backend/services/search.py",
                  "test": "tests/test_ui_support.py::test_reports_and_query"},
    "sandbox": {"module": "backend/services/composition.py",
                "test": "tests/test_composition_diff_ai.py::test_sandbox_returns_ten_artifacts"},
}

D = "post-P0"

# (src, section) -> (status, capabilities, milestone, reason)
RULES: dict[tuple[str, str], tuple[str, list[str], str, str]] = {
    ("S1", "1.1"): ("implemented", ["import", "extraction", "validation"], "M4", ""),
    ("S1", "2.3"): ("implemented", ["ir", "provenance"], "M1", ""),
    ("S1", "3.1"): ("implemented", ["integr", "adapters"], "M2", ""),
    ("S1", "3.2"): ("deferred", [], D, "Функции референсного INTEGRACT (галактическая карта, "
                                        "голосовой контур): вне P0 §1.4, переносится только миграция данных"),
    ("S1", "3.3"): ("implemented", ["ui", "i18n"], "M7", ""),
    ("S1", "3.4"): ("implemented", ["ui", "i18n"], "M7", ""),
    ("S1", "3.5"): ("implemented", ["matching", "semantic"], "M5", ""),
    ("S1", "4"): ("implemented", ["arch"], "M0", ""),
    ("S1", "4.1"): ("implemented", ["arch"], "M0", ""),
    ("S1", "4.2"): ("implemented", ["archive", "provenance"], "M2", ""),
    ("S1", "4.6"): ("implemented", ["api", "arch"], "M0", ""),
    ("S1", "4.7"): ("implemented", ["schema"], "M1", ""),
    ("S1", "4.8"): ("implemented", ["api", "spec"], "M2", ""),
    ("S1", "4.9"): ("implemented", ["security"], "M2", ""),
    ("S1", "4.10"): ("implemented", ["import", "perf"], "M8", ""),
    ("S1", "4.11"): ("implemented", ["capability"], "M2", ""),
    ("S1", "5.1"): ("implemented", ["ir"], "M1", ""),
    ("S1", "5.2"): ("implemented", ["ir"], "M1", ""),
    ("S1", "5.3"): ("implemented", ["adapters"], "M2", ""),
    ("S1", "5.4"): ("implemented", ["loss"], "M3", ""),
    ("S1", "5.5"): ("implemented", ["extraction"], "M4", ""),
    ("S1", "5.6"): ("implemented", ["extraction", "locality"], "M4", ""),
    ("S1", "5.7"): ("implemented", ["composition"], "M5", ""),
    ("S1", "5.8"): ("implemented", ["validation"], "M6", ""),
    ("S1", "5.9"): ("implemented", ["ir", "passport"], "M3", ""),
    ("S1", "5.11"): ("implemented", ["diff", "diff_rev"], "M6", ""),
    ("S1", "6"): ("implemented", ["import", "extraction", "export"], "M4", ""),
    ("S1", "6.1"): ("implemented", ["import", "formats"], "M2", ""),
    ("S1", "6.4"): ("implemented", ["ui", "extraction"], "M4", ""),
    ("S1", "6.5"): ("implemented", ["extraction", "extract_hier"], "M4", ""),
    ("S1", "8.1"): ("implemented", ["ai", "approval"], "M6", ""),
    ("S1", "8.4"): ("implemented", ["ai"], "M6", ""),
    ("S1", "8.5"): ("implemented", ["ai"], "M6", ""),
    ("S1", "8.7"): ("deferred", [], D, "Перспективные направления вне P0: архитектурно зарезервированы портами"),
    ("S1", "8.8"): ("deferred", [], D, "Связка с «математизатором» — вне P0 §1.4"),
    ("S1", "8.9"): ("implemented", ["approval", "ai"], "M6", ""),
    ("S1", "9.2"): ("implemented", ["operations", "ui"], "M6", ""),
    ("S1", "9.3"): ("implemented", ["ui", "search"], "M7", ""),
    ("S1", "9.4"): ("implemented", ["graph", "ui"], "M7", ""),
    ("S1", "9.5"): ("implemented", ["passport", "ui"], "M3", ""),
    ("S1", "9.6"): ("implemented", ["extraction", "ui"], "M4", ""),
    ("S1", "9.7"): ("deferred", [], D, "Пространственная визуализация с параллаксом: вне P0, "
                                       "граф реализован в плоском режиме с уровнями зума"),
    ("S1", "9.8"): ("implemented", ["ui"], "M7", ""),
    ("S1", "11.3"): ("implemented", ["spec", "ir", "adapters"], "M2", ""),
    ("S1", "12.1"): ("implemented", ["import", "passport", "export"], "M8", ""),
    ("S1", "12.2"): ("implemented", ["perf"], "M8", ""),
    ("S1", "12.3"): ("implemented", ["spec", "ui"], "M8", ""),
    ("S1", "12.4"): ("deferred", [], "M0", "Организационное указание агенту, не функциональное требование"),
    ("S1", "12.5"): ("implemented", ["integr", "ui"], "M2", ""),
    ("S1", "13"): ("implemented", ["ui", "spec"], "M7", ""),
    ("S2", "1.1"): ("implemented", ["import", "extraction"], "M4", ""),
    ("S2", "1.2"): ("implemented", ["ir", "import"], "M2", ""),
    ("S2", "1.3"): ("implemented", ["adapters", "formats"], "M3", ""),
    ("S2", "1.4"): ("implemented", ["spec"], "M0", ""),
    ("S2", "1.5"): ("implemented", ["extraction", "matching", "composition"], "M5", ""),
    ("S2", "2.1"): ("implemented", ["spec"], "M0", ""),
    ("S2", "2.2"): ("implemented", ["ir", "adapters"], "M2", ""),
    ("S2", "2.3"): ("implemented", ["ir"], "M1", ""),
    ("S2", "3.3"): ("implemented", ["integr", "ui"], "M2", ""),
    ("S2", "4.1"): ("implemented", ["ui", "editing"], "M7", ""),
    ("S2", "4.2"): ("implemented", ["ir"], "M1", ""),
    ("S2", "4.3"): ("implemented", ["composition"], "M5", ""),
    ("S2", "4.4"): ("implemented", ["formats", "adapters"], "M3", ""),
    ("S2", "4.5"): ("implemented", ["import", "diff", "composition"], "M5", ""),
    ("S2", "4.6"): ("implemented", ["api", "schema"], "M1", ""),
    ("S2", "4.9"): ("implemented", ["security"], "M2", ""),
    ("S2", "5.1"): ("implemented", ["ir"], "M1", ""),
    ("S2", "5.3"): ("implemented", ["import", "adapters"], "M3", ""),
    ("S2", "5.4"): ("implemented", ["archive", "provenance"], "M2", ""),
    ("S2", "5.6"): ("implemented", ["ui", "graph"], "M7", ""),
    ("S2", "5.7"): ("implemented", ["composition"], "M5", ""),
    ("S2", "5.8"): ("implemented", ["validation"], "M6", ""),
    ("S2", "6.1"): ("implemented", ["adapters", "formats"], "M3", ""),
    ("S2", "6.4"): ("implemented", ["ui", "extraction"], "M4", ""),
    ("S2", "6.5"): ("implemented", ["extraction"], "M4", ""),
    ("S2", "6.6"): ("implemented", ["diff"], "M6", ""),
    ("S2", "6.7"): ("implemented", ["composition"], "M5", ""),
    ("S2", "6.8"): ("implemented", ["validation"], "M6", ""),
    ("S2", "7"): ("implemented", ["import", "extraction", "validation", "export"], "M8", ""),
    ("S2", "8.1"): ("implemented", ["ai"], "M6", ""),
    ("S2", "8.2"): ("implemented", ["ai"], "M6", ""),
    ("S2", "8.3"): ("implemented", ["ai", "ui"], "M6", ""),
    ("S2", "8.5"): ("implemented", ["ai"], "M6", ""),
    ("S2", "8.6"): ("implemented", ["operations"], "M6", ""),
    ("S2", "8.7"): ("implemented", ["profile"], "M8", ""),
    ("S2", "9.1"): ("implemented", ["editing", "ui"], "M7", ""),
    ("S2", "9.2"): ("implemented", ["ui"], "M7", ""),
    ("S2", "9.3"): ("implemented", ["search", "ui"], "M7", ""),
    ("S2", "9.4"): ("implemented", ["graph", "ui"], "M7", ""),
    ("S2", "9.6"): ("implemented", ["extraction", "ui"], "M4", ""),
    ("S2", "9.7"): ("deferred", [], D, "Шесть уровней зума и ландшафт всех онтологий: реализованы "
                                       "fit/in/out/level, полный ландшафт — пост-P0"),
    ("S2", "9.8"): ("deferred", [], D, "Копирование с семантическим окружением — пост-P0"),
    ("S2", "9.9"): ("implemented", ["ui"], "M7", ""),
    ("S2", "11.1"): ("implemented", ["spec"], "M0", ""),
    ("S2", "11.2"): ("deferred", [], D, "35 дополнительных функций специализаций — вне P0 §1.4, "
                                        "реестр фиксирует их как отложенные"),
    ("S2", "11.3"): ("implemented", ["ir", "archive", "adapters", "provenance"], "M2", ""),
    ("S2", "11.4"): ("deferred", [], "M0", "План параллельных работ — организационное указание"),
    ("S2", "11.5"): ("deferred", [], D, "«Дешёвые» улучшения вне обязательного P0: часть вошла в UI, "
                                        "остальные отложены"),
    ("S2", "11.6"): ("implemented", ["import", "diff"], "M5", ""),
    ("S2", "11.7"): ("deferred", [], D, "Явно исключено из MVP: оркестратор, генерация языков, "
                                        "маркетплейс, федерация"),
    ("S2", "12.1"): ("implemented", ["spec", "validation"], "M8", ""),
    ("S2", "12.2"): ("implemented", ["perf"], "M8", ""),
    ("S2", "13"): ("implemented", ["spec", "ui"], "M7", ""),
}

REQ_BY_CAPABILITY = {
    "import": ["REQ-IM-001", "REQ-IM-002"], "archive": ["REQ-IM-003"], "provenance": ["REQ-IM-004"],
    "ir": ["REQ-IM-005"], "adapters": ["REQ-IM-006"], "formats": ["REQ-IM-007"],
    "capability": ["REQ-IM-008"], "loss": ["REQ-IM-009"], "graph": ["REQ-UI-030", "REQ-UI-031"],
    "search": ["REQ-UI-012"], "passport": ["REQ-UI-040"], "editing": ["REQ-OP-001"],
    "extraction": ["REQ-EX-001", "REQ-EX-002"], "locality": ["REQ-EX-003"],
    "matching": ["REQ-MA-001"], "composition": ["REQ-CM-001"], "validation": ["REQ-VA-001"],
    "profile": ["REQ-VA-006"], "diff": ["REQ-DF-001"], "ai": ["REQ-AI-001"],
    "approval": ["REQ-AI-002"], "export": ["REQ-UI-090"], "operations": ["REQ-OP-020", "REQ-OP-021"],
    "schema": ["REQ-NF-001"], "security": ["REQ-SE-001"], "perf": ["REQ-NF-001"],
    "api": ["REQ-UI-010"], "ui": ["REQ-UI-020"], "help": ["REQ-HP-001"], "i18n": ["REQ-LN-001"],
    "arch": ["REQ-NF-001"], "spec": ["REQ-NF-001"], "integr": ["REQ-IM-010"],
    "semantic": ["REQ-EX-004"], "determinism": ["REQ-EX-005"], "extract_hier": ["REQ-EX-006"],
    "diff_rev": ["REQ-DF-002"], "search_ru": ["REQ-UI-012"], "sandbox": ["REQ-CM-002"],
    "gaps": ["REQ-IM-009", "REQ-VA-004"], "zoom": ["REQ-UI-033", "REQ-UI-034"],
}


ZOOM_TESTS = {
    "S1-0118": "tests/test_semantic_zoom.py::test_six_zoom_levels_exist",
    "S1-0119": "tests/test_semantic_zoom.py::test_global_and_domain_aggregate_nodes",
    "S1-0120": "tests/test_semantic_zoom.py::test_scale_techniques_catalog_covers_spec",
    "S1-0121": "tests/test_semantic_zoom.py::test_renderer_port_is_replaceable",
    "S1-0122": "tests/test_semantic_zoom.py::test_nine_lenses_exist",
    "S1-0123": "tests/test_semantic_zoom.py::test_entity_level_does_not_copy_model",
}
ZOOM_REASONS = {
    "S1-0118": "Шесть уровней детализации: global, domain, cluster, entity, property, axiom.",
    "S1-0119": "При отдалении узлы свёрнуты в группы со счётчиком, при приближении раскрываются; "
               "подписи ограничены уровнем детализации.",
    "S1-0120": "Восемь приёмов масштабирования: прогрессивная отрисовка, отсечение окна, агрегация, "
               "объединение рёбер, дорисовка, виртуализация узлов, мини-карта, координаты.",
    "S1-0121": "Порт GraphRenderer: U.registerRenderer и U.GraphRenderers заменяют рендерер "
               "без изменения логики.",
    "S1-0122": "Девять линз по S1-0122: онтологическая, логическая, данных, зависимостей, "
               "происхождения, временная, интеграции, операционная, математическая.",
    "S1-0123": "Линза помечает главные элементы (emphasis) и не копирует модель: идентификаторы "
               "узлов сохраняются.",
}

# Точечные записи §11.2, закрытые продуктом (реестр — P0 S2-0152, контроль потерь — S2-0145).
OVERRIDES = [
    {"id": "S2-0152", "status": "implemented", "milestone": "M8", "capability": "gaps",
     "req": ["REQ-IM-009", "REQ-VA-004"],
     "evidence": "tests/integration/test_unsupported_registry.py::"
                 "test_unsupported_registry_lists_axioms_and_adapters",
     "reason_ru": "GET /revisions/{id}/unsupported: аксиомы вне профиля, неканонические виды, "
                  "пробелы адаптеров и потери разбора с причиной и действием."},
    {"id": "S2-0145", "status": "implemented", "milestone": "M8", "capability": "gaps",
     "req": ["REQ-IM-009"],
     "evidence": "tests/integration/test_unsupported_registry.py::"
                 "test_unsupported_registry_lists_axioms_and_adapters",
     "reason_ru": "Потери разбора фиксируются диагностикой UOEE-E1007 и попадают в реестр "
                  "неподдерживаемых элементов вместе с loss_report адаптера."},
]
OVERRIDES += [
    {"id": record_id, "status": "implemented", "milestone": "M7", "capability": "zoom",
     "req": ["REQ-UI-033", "REQ-UI-034"], "evidence": test,
     "reason_ru": ZOOM_REASONS[record_id]}
    for record_id, test in sorted(ZOOM_TESTS.items())
]


def main() -> int:
    """Пишет contracts/registry-status.json."""
    rules = []
    for (src, section), (status, capabilities, milestone, reason) in sorted(RULES.items()):
        evidence = []
        reqs: list[str] = []
        for capability in capabilities:
            item = dict(E[capability])
            item["capability"] = capability
            evidence.append(item)
            reqs.extend(REQ_BY_CAPABILITY[capability])
        rules.append({"src": src, "section": section, "status": status,
                      "milestone": milestone, "reason_ru": reason,
                      "req": sorted(set(reqs)), "evidence": evidence})
    payload = {
        "version": "1.0",
        "source": "docs/UOEE_registry.json",
        "comment": "Классификация разделов реестра ТЗ: implemented требует модуль и тест, "
                   "deferred требует веху и причину (§1.2, §1.4).",
        "rules": rules,
        "overrides": OVERRIDES,
    }
    target = ROOT / "contracts" / "registry-status.json"
    target.write_text(json.dumps(payload, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"правил: {len(rules)} -> {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

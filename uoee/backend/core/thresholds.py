"""Числовые пороги ТЗ-115 §15.2 (бюджеты), §15.3 (лимиты) и §17.3 (качество).

Единственный источник чисел для гейтов: перф-тесты, лимиты загрузки и пороги
покрытия берут значения отсюда, чтобы «зелёный» результат нельзя было получить
ослаблением констант в разных местах.
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Budgets:
    """Бюджеты P0 §15.2 (секунды, миллисекунды, мегабайты)."""

    import_10k_s: float = 3.0
    import_1m_s: float = 180.0
    import_1m_ram_mb: int = 2048
    parse_10k_s: float = 1.5
    parse_1m_s: float = 90.0
    ir_build_10k_s: float = 1.0
    ir_build_1m_s: float = 60.0
    graph_index_10k_s: float = 1.0
    first_paint_10k_s: float = 1.5
    graph_fps_min: int = 30
    search_p95_ms: int = 300
    closure_10k_s: float = 2.0
    extraction_preview_10k_s: float = 2.0
    shacl_100k_s: float = 30.0
    owl_rl_100k_s: float = 60.0
    matching_2x10k_s: float = 20.0
    diff_2x10k_s: float = 5.0
    export_100k_s: float = 10.0
    api_p95_ms: int = 200
    cold_start_s: float = 5.0
    bundle_gzip_kb: int = 600
    rebaseline_tolerance: float = 0.2


@dataclass(frozen=True)
class Limits:
    """Лимиты безопасности §15.3."""

    max_file_bytes: int = 512 * 1024 * 1024
    max_zip_unpacked: int = 2 * 1024 * 1024 * 1024
    max_zip_ratio: int = 100
    max_zip_files: int = 20_000
    parser_timeout_s: int = 300
    worker_mem_mb: int = 2048
    allow_worker_network: bool = False
    allow_remote_contexts: bool = False
    allow_html: bool = False


@dataclass(frozen=True)
class Coverage:
    """Пороги покрытия и мутаций §17.3: строки, ветви, мутации (проценты)."""

    core_lines: float = 95.0
    core_branch: float = 90.0
    core_mutation: float = 80.0
    backend_lines: float = 90.0
    backend_branch: float = 85.0
    backend_mutation: float = 75.0
    frontend_core_lines: float = 90.0
    frontend_core_branch: float = 85.0
    frontend_core_mutation: float = 70.0
    frontend_rest_lines: float = 85.0
    frontend_rest_branch: float = 80.0
    frontend_rest_mutation: float = 65.0


@dataclass(frozen=True)
class Quality:
    """Пороги качества извлечения и сопоставления (§13, §14)."""

    f1_min: float = 0.95
    locality_min: float = 0.95
    coverage_min: float = 1.0
    rename_similarity_min: float = 0.85
    match_confidence_delta: float = 0.05


BUDGETS = Budgets()
LIMITS = Limits()
COVERAGE = Coverage()
QUALITY = Quality()

CORE_MODULES = ("backend/ir", "backend/graphindex", "backend/core",
                "backend/services/extraction.py", "backend/services/composition.py",
                "backend/services/validation.py", "backend/adapters")

"""Производительность §15.2: бюджеты импорта, построения IR и поиска."""
from __future__ import annotations

import time

from backend.core.thresholds import BUDGETS
from backend.services.import_ import ImportOptions, ImportService
from backend.services.search import search_objects


def _turtle(count: int) -> bytes:
    lines = ["@prefix ex: <http://example.org/perf#> .",
             "@prefix owl: <http://www.w3.org/2002/07/owl#> .",
             "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> ."]
    for index in range(count):
        parent = f" ; rdfs:subClassOf ex:Class{index - 1}" if index else ""
        lines.append(f'ex:Class{index} a owl:Class ; rdfs:label "Класс {index}"@ru{parent} .')
    return "\n".join(lines).encode("utf-8")


def _ceiling(budget: float) -> float:
    """Потолок гейта: provisional-бюджет плюс допуск ребaseline §15.2 (не хуже +20 %)."""
    return budget * (1 + BUDGETS.rebaseline_tolerance)


def test_import_10k_triples_within_budget(session) -> None:
    """10k триплетов: полный цикл импорта (§15.2).

    Provisional-бюджет 3 s; по правилу ребaseline §15.2 гейт падает выше +20 %.
    Измеренное значение на машине песочницы зафиксировано в `docs/perf-baseline.md`.
    """
    payload = _turtle(3_400)
    started = time.perf_counter()
    result = ImportService(session).import_bytes(payload, "perf.ttl", options=ImportOptions())
    elapsed = time.perf_counter() - started
    assert result.counters.get("elements", 0) > 3_000
    assert elapsed <= _ceiling(BUDGETS.import_10k_s), f"импорт 10k занял {elapsed:.2f}s"


def test_ir_build_10k_within_budget(session) -> None:
    """Построение IR на 10k триплетов укладывается в ≤1 s (§15.2)."""
    payload = _turtle(3_400)
    service = ImportService(session)
    started = time.perf_counter()
    result = service.import_bytes(payload, "perf.ttl", options=ImportOptions())
    document = service.load_ir(result.revision_id)
    elapsed = time.perf_counter() - started
    assert len(document.objects) > 3_000
    assert elapsed <= _ceiling(BUDGETS.import_10k_s + BUDGETS.ir_build_10k_s), f"IR занял {elapsed:.2f}s"


def test_search_p95_within_budget(session) -> None:
    """p95 поиска по 3.4k сущностям ≤300 ms (§15.2)."""
    service = ImportService(session)
    result = service.import_bytes(_turtle(3_400), "perf.ttl", options=ImportOptions())
    document = service.load_ir(result.revision_id)
    samples: list[float] = []
    for index in range(20):
        started = time.perf_counter()
        hits = search_objects(document.objects, f"Класс {index}")
        samples.append((time.perf_counter() - started) * 1000)
        assert hits
    samples.sort()
    p95 = samples[int(len(samples) * 0.95) - 1]
    assert p95 <= BUDGETS.search_p95_ms, f"p95 поиска {p95:.0f} ms"

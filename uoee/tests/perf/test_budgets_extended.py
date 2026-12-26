"""Бюджеты §15.2 вне импорта: индекс, замыкание, diff, matching, экспорт, API, старт, бандл."""
from __future__ import annotations

import gzip
import os
import subprocess
import sys
import time
from pathlib import Path

from backend.adapters.rdf.export import export_document
from backend.core.identity import uuid5_stable
from backend.core.thresholds import BUDGETS
from backend.graphindex.index import GraphIndex
from backend.ir.models import IRDocument, make_edge, make_object, payload_class
from backend.services.diff import DiffService
from backend.services.matching import MatchingService

STATIC = Path(__file__).resolve().parents[2] / "frontend"


def _document(count: int, *, prefix: str = "perf", shift: int = 0) -> IRDocument:
    """Синтетическая модель: `count` классов с цепочкой наследования."""
    objects = []
    edges = []
    for index in range(count):
        uid = uuid5_stable(f"{prefix}:Class{index + shift}")
        objects.append(make_object(
            canonical_type="Class",
            native_id=f"http://example.org/{prefix}#Class{index + shift}",
            native_type="Class",
            semantic_profile="owl2.dl",
            payload=payload_class(f"http://example.org/{prefix}#Class{index + shift}"),
            source_model_id=uuid5_stable(f"{prefix}:model"),
            source_revision_id=uuid5_stable(f"{prefix}:rev"),
            provenance_ref=uid,
            preferred_label=f"Класс {index + shift}",
            internal_uid=uid,
        ))
        if index:
            edges.append(make_edge(
                kind="hierarchy", src_uid=uid, dst_uid=objects[index - 1].internal_uid,
                native_predicate="rdfs:subClassOf", interpretation="subclass",
                provenance_ref=uid,
            ))
    return IRDocument(revision_id=uuid5_stable(f"{prefix}:rev"), objects=objects, edges=edges)


def _ceiling(budget: float) -> float:
    """Потолок гейта: provisional-бюджет плюс допуск ребaseline §15.2."""
    return budget * (1 + BUDGETS.rebaseline_tolerance)


def test_graph_index_and_closure_within_budget() -> None:
    """Индекс 10k триплетов ≤1 s, замыкание зависимостей ≤2 s (§15.2)."""
    document = _document(3_400)
    started = time.perf_counter()
    index = GraphIndex(document)
    index_s = time.perf_counter() - started
    started = time.perf_counter()
    closure = index.ancestors(document.objects[-1].internal_uid)
    closure_s = time.perf_counter() - started
    assert len(closure) == len(document.objects) - 1
    assert index_s <= _ceiling(BUDGETS.graph_index_10k_s), f"индекс {index_s:.2f}s"
    assert closure_s <= _ceiling(BUDGETS.closure_10k_s), f"замыкание {closure_s:.2f}s"


def test_diff_two_models_within_budget() -> None:
    """Diff двух моделей по 10k триплетов ≤5 s (§15.2)."""
    source = _document(3_400, prefix="left")
    target = _document(3_400, prefix="left", shift=5)
    started = time.perf_counter()
    result = DiffService().compute(source, target)
    elapsed = time.perf_counter() - started
    assert result["summary"]
    assert elapsed <= _ceiling(BUDGETS.diff_2x10k_s), f"diff {elapsed:.2f}s"


def test_matching_two_models_within_budget() -> None:
    """Сопоставление двух моделей по 10k триплетов ≤20 s (§15.2)."""
    source = _document(3_400, prefix="left")
    target = _document(3_400, prefix="left", shift=5)
    started = time.perf_counter()
    result = MatchingService().run(source, target)
    elapsed = time.perf_counter() - started
    assert "candidates" in result
    assert elapsed <= _ceiling(BUDGETS.matching_2x10k_s), f"matching {elapsed:.2f}s"


def test_export_100k_within_budget() -> None:
    """Экспорт модели на 100k триплетов ≤10 s (§15.2)."""
    document = _document(50_000)
    started = time.perf_counter()
    artifact = export_document(document, "rdf.turtle")
    elapsed = time.perf_counter() - started
    assert "owl:Class" in artifact.content
    assert elapsed <= _ceiling(BUDGETS.export_100k_s), f"экспорт {elapsed:.2f}s"


def test_api_p95_within_budget(client) -> None:
    """p95 ответов API ≤200 ms (§15.2)."""
    calls = (
        lambda: client.get("/api/v1/health"),
        lambda: client.get("/api/v1/revisions"),
        lambda: client.get("/api/v1/catalog"),
    )
    samples: list[float] = []
    for _ in range(10):
        for call in calls:
            started = time.perf_counter()
            response = call()
            samples.append((time.perf_counter() - started) * 1000)
            assert response.status_code < 500
    samples.sort()
    p95 = samples[int(len(samples) * 0.95) - 1]
    assert p95 <= BUDGETS.api_p95_ms, f"p95 API {p95:.0f} ms"


def test_cold_start_within_budget() -> None:
    """Холодный старт приложения ≤5 s (§15.2)."""
    root = Path(__file__).resolve().parents[2]
    env = {**os.environ, "PYTHONPATH": str(root)}
    started = time.perf_counter()
    completed = subprocess.run([sys.executable, "-c", "import backend.api.app"], cwd=root,
                               env=env, capture_output=True, check=False)
    elapsed = time.perf_counter() - started
    assert completed.returncode == 0, completed.stderr.decode("utf-8", "replace")[-500:]
    assert elapsed <= _ceiling(BUDGETS.cold_start_s), f"старт {elapsed:.2f}s"


def test_frontend_bundle_gzip_within_budget() -> None:
    """Сжатый бандл фронтенда ≤600 KB (§15.2)."""
    payload = bytearray()
    for path in sorted(STATIC.glob("static/*.js")):
        payload += path.read_bytes()
    index = STATIC / "index.html"
    if index.exists():
        payload += index.read_bytes()
    size_kb = len(gzip.compress(bytes(payload))) / 1024
    assert size_kb <= BUDGETS.bundle_gzip_kb, f"бандл {size_kb:.0f} KB"

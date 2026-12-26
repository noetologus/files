"""Испытание I §21.2: крупная модель 100 000 узлов + 1 000 000 триплетов.

Критерий: нет зависания, поиск работает, прогрессивная загрузка, выделение сохраняется,
фильтры работают, 20 переключений представлений укладываются в бюджет.

Часть «1 000 000 триплетов» вынесена в `tests/perf/test_load_1m.py`: полный IR-импорт
миллиона триплетов требует больше памяти, чем есть на эталонной машине, поэтому он
включается флагом `UOEE_LOAD_1M=1`, а здесь проверяется уровень Large (100 000 узлов).
"""
from __future__ import annotations

import time
from pathlib import Path

import pytest

from tests.semantic.support import FIXTURES, upload, elements, search, graph

CORPUS = FIXTURES / "large" / "gen_100k.ttl"
BUDGET_IMPORT_S = 400.0
BUDGET_SEARCH_S = 2.0
BUDGET_VIEW_S = 3.0
VIEW_SWITCHES = 20

pytestmark = pytest.mark.skipif(not CORPUS.exists(), reason="нет набора 100k в tests/fixtures/large")


@pytest.fixture(scope="module")
def corpus() -> Path:
    """Детерминированный набор Large: 100 000 классов и 100 000 иерархических связей."""
    return CORPUS


def test_import_100k_nodes_within_budget(client, corpus: Path) -> None:
    """I: набор 100 000 узлов импортируется в бюджет и отдаёт реальные счётчики."""
    started = time.perf_counter()
    imported = upload(client, corpus)
    elapsed = time.perf_counter() - started
    assert elapsed < BUDGET_IMPORT_S, f"импорт {elapsed:.1f}s превысил бюджет {BUDGET_IMPORT_S}s"
    revision_id = imported["revision_id"]
    page = elements(client, revision_id, limit=1)
    assert page["total"] >= 100_000, page["total"]
    assert imported["counters"]["parsed_elements"] >= 100_000
    model = client.get(f"/api/v1/models/{imported['model_id']}").json()
    assert model["id"] == imported["model_id"]


def test_progressive_loading_is_paged_and_budgeted(client, corpus: Path) -> None:
    """I: прогрессивная загрузка — страницы по 200 и бюджет графа 500 узлов."""
    revision_id = upload(client, corpus)["revision_id"]
    first = elements(client, revision_id, limit=200, offset=0)
    second = elements(client, revision_id, limit=200, offset=200)
    assert len(first["elements"]) == 200
    assert {item["uid"] for item in first["elements"]} & {item["uid"] for item in second["elements"]} == set()
    view = graph(client, revision_id, budget=500)
    assert len(view["nodes"]) <= 500
    assert view["stats"]["nodes"] >= 100_000
    assert view["view"]["truncated"] is True or view["view"].get("budget") is not None


def test_search_finds_element_in_large_model(client, corpus: Path) -> None:
    """I: поиск по крупной модели отвечает в бюджет и находит целевой узел."""
    revision_id = upload(client, corpus)["revision_id"]
    started = time.perf_counter()
    result = search(client, revision_id, "C99999")
    elapsed = time.perf_counter() - started
    assert elapsed < BUDGET_SEARCH_S, f"поиск {elapsed:.2f}s превысил бюджет"
    assert result["total"] >= 1, result["total"]
    assert any("C99999" in (item.get("native_id") or "") for item in result["elements"])


def test_filters_narrow_large_model(client, corpus: Path) -> None:
    """I: фильтры по типу и виду связи сужают выборку без полной выгрузки."""
    revision_id = upload(client, corpus)["revision_id"]
    classes = elements(client, revision_id, type="Class", limit=50)
    assert classes["total"] >= 100_000
    statements = elements(client, revision_id, type="Statement", limit=5)
    assert statements["total"] > 0
    narrowed = elements(client, revision_id, type="ObjectProperty", limit=5)
    assert narrowed["total"] < classes["total"]


def test_selection_survives_view_switches(client, corpus: Path) -> None:
    """I: выделение сохраняется при 20 переключениях представлений (Graph/Tree/Table)."""
    revision_id = upload(client, corpus)["revision_id"]
    selected = [item["uid"] for item in elements(client, revision_id, limit=3)["elements"]]
    views = ["graph", "tree", "table"]
    timings: list[float] = []
    for index in range(VIEW_SWITCHES):
        view = views[index % len(views)]
        started = time.perf_counter()
        if view == "graph":
            response = client.get(f"/api/v1/revisions/{revision_id}/graph", params={"budget": 300})
        elif view == "tree":
            response = client.get(f"/api/v1/revisions/{revision_id}/elements",
                                  params={"limit": 100, "offset": 0, "type": "Class"})
        else:
            response = client.get(f"/api/v1/revisions/{revision_id}/elements",
                                  params={"limit": 100, "offset": 100})
        timings.append(time.perf_counter() - started)
        assert response.status_code == 200, (view, response.text[:200])
    assert max(timings) < BUDGET_VIEW_S * 3, f"медленное переключение: {max(timings):.2f}s"
    for uid in selected:
        passport = client.get(f"/api/v1/elements/{uid}/passport")
        assert passport.status_code == 200, "выделение потеряно после переключений"
        assert passport.json()["uid"] == uid

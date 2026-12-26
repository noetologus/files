"""T-MVP-06 · Граф (MVP C · Explore, §21.2).

Критерий приёмки MVP: можно исследовать крупную модель.
"""
from __future__ import annotations

from tests.semantic.support import FIXTURES, elements, graph, search, upload

LARGE = FIXTURES / "large"


def test_large_graph_is_explorable(client) -> None:
    """Бюджет графа, зум/линза, страницы и поиск по крупной модели."""
    imported = upload(client, LARGE / "F-12_wide_graph.ttl")
    revision_id = imported["revision_id"]
    view = graph(client, revision_id, budget=200)
    assert view["nodes"] and len(view["nodes"]) <= 200
    assert view["stats"]["objects"] >= len(view["nodes"])
    zoomed = graph(client, revision_id, budget=50, zoom="cluster", lens="ontological")
    assert len(zoomed["nodes"]) <= 50
    assert len(elements(client, revision_id, limit=25, offset=25)["elements"]) == 25
    assert search(client, revision_id, "W1")["results"]

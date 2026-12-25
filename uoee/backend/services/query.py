"""Контрольные запросы и эквивалентность запросов (§10.4)."""
from __future__ import annotations

from typing import Any

from rdflib import Graph

from backend.adapters.rdf.export import typed_triples
from backend.core.hashing import canonical_json
from backend.ir.models import IRDocument


def document_to_graph(doc: IRDocument) -> Graph:
    """Строит RDF-граф из IR: утверждения приоритетны, иначе — типизированные объекты."""
    graph = Graph()
    statements = [obj for obj in doc.objects if obj.canonical_type == "Statement"]
    if statements:
        text = "\n".join(f"{o.payload['s']} {o.payload['p']} {o.payload['o']} ." for o in statements)
        graph.parse(data=text, format="nt")
        return graph
    for s, p, o in typed_triples(doc):
        graph.add((s, p, o))
    return graph


def run_query(graph: Graph, body: str) -> dict[str, Any]:
    """Выполняет SPARQL ASK/SELECT; тело-шаблон оборачивается в SELECT."""
    text = (body or "").strip()
    if not text:
        raise ValueError("пустой SPARQL-запрос")
    if text.split(None, 1)[0].upper() not in ("SELECT", "ASK", "CONSTRUCT", "DESCRIBE", "PREFIX", "BASE"):
        text = f"SELECT * WHERE {{ {text} }}"
    result = graph.query(text)
    if result.type == "ASK":
        return {"kind": "ask", "value": bool(result.askAnswer)}
    rows = []
    for row in result:
        rows.append({str(var): (str(row[var]) if row[var] is not None else None) for var in result.vars})
    rows.sort(key=lambda item: canonical_json(item))
    return {"kind": "select", "rows": rows, "count": len(rows)}


def query_equivalence(source: IRDocument, target: IRDocument, queries: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Сравнивает ответы контрольных запросов на исходной и целевой ревизиях."""
    source_graph = document_to_graph(source)
    target_graph = document_to_graph(target)
    results: list[dict[str, Any]] = []
    for query in queries:
        query_id = str(query.get("id") or query.get("label") or "q")
        body = str(query.get("body") or "")
        try:
            left = run_query(source_graph, body)
            right = run_query(target_graph, body)
        except Exception as exc:  # noqa: BLE001 - запрос может быть невалиден
            results.append({"query_id": query_id, "equal": False, "left": None, "right": None,
                            "diff_sample": str(exc)[:200], "reason": "ошибка выполнения запроса"})
            continue
        equal = canonical_json(left) == canonical_json(right)
        results.append({
            "query_id": query_id, "equal": equal,
            "left_size": left.get("count", 1), "right_size": right.get("count", 1),
            "diff_sample": "" if equal else canonical_json({"left": left, "right": right})[:400],
            "reason": "" if equal else "ответы различаются",
        })
    return results

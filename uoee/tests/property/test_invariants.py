"""Свойства §17.2: инварианты, которые обязаны держаться на любых данных."""
from __future__ import annotations

import random
import string

from backend.adapters.rdf.export import typed_triples
from backend.db.session import reset_db, session_scope
from backend.services.query import document_to_graph, query_equivalence, run_query
from backend.services.composition import CompositionService
from backend.services.diff import DiffService
from backend.services.import_ import ImportOptions, ImportService


def _ontology(seed: int) -> str:
    rnd = random.Random(seed)
    lines = [f"@prefix ex: <http://example.org/prop{seed}#> .",
             "@prefix owl: <http://www.w3.org/2002/07/owl#> .",
             "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> ."]
    count = rnd.randint(3, 8)
    for index in range(count):
        name = "".join(rnd.choice(string.ascii_lowercase) for _ in range(4)).capitalize() + str(index)
        parent = f" ; rdfs:subClassOf ex:C{rnd.randrange(count)}" if rnd.random() > 0.4 else ""
        lines.append(f'ex:C{index} a owl:Class ; rdfs:label "{name}"@ru{parent} .')
    return "\n".join(lines)


def _import(session, text: str):
    service = ImportService(session)
    result = service.import_bytes(text.encode("utf-8"), "prop.ttl", options=ImportOptions())
    return result, service.load_ir(result.revision_id)


def test_diff_of_document_with_itself_is_empty() -> None:
    """diff(A, A) = ∅ (свойство §17.2)."""
    reset_db()
    with session_scope() as session:
        _, document = _import(session, _ontology(1))
        report = DiffService().compute(document, document)
        summary = report.get("summary", report)
        assert summary.get("added", 0) == 0
        assert summary.get("removed", 0) == 0
        assert summary.get("changed", 0) == 0


def test_union_is_idempotent_and_commutative() -> None:
    """Объединение моделей идемпотентно и не зависит от порядка."""
    reset_db()
    with session_scope() as session:
        _, left = _import(session, _ontology(2))
        _, right = _import(session, _ontology(3))
        service = CompositionService()
        first = service.compose([left, right], mode="union")
        second = service.compose([right, left], mode="union")
        twice = service.compose([left, left], mode="union")
        assert len(first["document"].objects) == len(second["document"].objects)
        assert first["document"].content_hash == second["document"].content_hash
        assert len(twice["document"].objects) == len(left.objects)


def test_typed_triples_are_unique() -> None:
    """Экспорт типизированных триплетов не содержит дублей."""
    reset_db()
    with session_scope() as session:
        _, document = _import(session, _ontology(4))
        triples = list(typed_triples(document))
        assert len(triples) == len(set(triples))
        assert triples


def test_query_ask_and_select_agree() -> None:
    """ASK и SELECT по одному шаблону дают согласованный ответ."""
    reset_db()
    with session_scope() as session:
        _, document = _import(session, _ontology(5))
        graph = document_to_graph(document)
        ask = run_query(graph, "ASK { ?s a <http://www.w3.org/2002/07/owl#Class> }")
        select = run_query(graph, "SELECT ?s WHERE { ?s a <http://www.w3.org/2002/07/owl#Class> }")
        classes = [obj for obj in document.objects if obj.canonical_type == "Class"]
        assert ask["value"] is True
        assert select["count"] == len(classes)


def test_query_equivalence_is_reflexive() -> None:
    """Эквивалентность запросов на одной и той же модели истинна."""
    reset_db()
    with session_scope() as session:
        _, document = _import(session, _ontology(7))
        pairs = query_equivalence(document, document, [
            {"id": "CQ-1", "body": "ASK { ?s a <http://www.w3.org/2002/07/owl#Class> }"},
        ])
        assert pairs and all(pair["equal"] for pair in pairs)


def test_import_twice_keeps_object_count() -> None:
    """Повторный импорт того же текста не размножает объекты."""
    reset_db()
    text = _ontology(6)
    with session_scope() as session:
        _, first = _import(session, text)
        _, second = _import(session, text)
        assert len(first.objects) == len(second.objects)
        assert first.content_hash == second.content_hash

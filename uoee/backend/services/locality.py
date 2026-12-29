"""⊥-локальность (§8.2): консервативный модуль для OWL-подмножества."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

BOTTOM = "urn:uoee:semantics:bottom"
TOP = "urn:uoee:semantics:top"
BUILTIN_PREFIXES = (
    "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
    "http://www.w3.org/2000/01/rdf-schema#",
    "http://www.w3.org/2002/07/owl#",
    "http://www.w3.org/2001/XMLSchema#",
)
TOP_SYMBOLS = {"http://www.w3.org/2002/07/owl#Thing", "http://www.w3.org/2000/01/rdf-schema#Resource", TOP}

SUPPORTED_AXIOMS = frozenset({
    "SubClassOf", "EquivalentClasses", "DisjointClasses", "DisjointUnion", "SubObjectPropertyOf",
    "EquivalentObjectProperties", "DisjointObjectProperties", "InverseObjectProperties",
    "ObjectPropertyDomain", "ObjectPropertyRange", "SubDataPropertyOf", "DataPropertyDomain",
    "DataPropertyRange", "FunctionalObjectProperty", "InverseFunctionalObjectProperty",
    "TransitiveObjectProperty", "SymmetricObjectProperty", "AsymmetricObjectProperty",
    "ReflexiveObjectProperty", "IrreflexiveObjectProperty", "ClassAssertion", "ObjectPropertyAssertion",
    "DataPropertyAssertion", "NegativeObjectPropertyAssertion", "NegativeDataPropertyAssertion",
    "DatatypeDefinition", "Declaration",
})


@dataclass(frozen=True)
class AxiomView:
    """Аксиома для проверки локальности."""

    uid: str
    axiom_type: str
    terms: tuple[str, ...]
    serialization: str = ""


def is_builtin(symbol: str) -> bool:
    """Символ из встроенных словарей RDF/RDFS/OWL/XSD."""
    return symbol.startswith(BUILTIN_PREFIXES) or symbol in (BOTTOM, TOP)


def normalize(symbol: str, sigma: set[str]) -> str:
    """Заменяет символ вне сигнатуры на ⊥ (или ⊤ для известных верхних символов)."""
    if symbol in TOP_SYMBOLS:
        return TOP
    if symbol in sigma or is_builtin(symbol):
        return symbol
    return BOTTOM


def is_bot_local(axiom: AxiomView, sigma: set[str]) -> bool:
    """Синтаксическая проверка тавтологичности после подстановки ⊥."""
    if axiom.axiom_type not in SUPPORTED_AXIOMS:
        return False
    terms = [normalize(term, sigma) for term in axiom.terms]
    kind = axiom.axiom_type
    if kind == "Declaration":
        return True
    if not terms:
        return False
    if kind == "SubClassOf":
        return len(terms) >= 2 and (terms[0] == BOTTOM or terms[1] == TOP)
    if kind in ("EquivalentClasses", "EquivalentObjectProperties"):
        return len(set(terms)) == 1
    if kind in ("DisjointClasses", "DisjointObjectProperties", "DisjointUnion"):
        return BOTTOM in terms
    if kind in ("SubObjectPropertyOf", "SubDataPropertyOf"):
        return len(terms) >= 2 and (terms[0] == BOTTOM or terms[1] == TOP)
    if kind in ("ObjectPropertyDomain", "DataPropertyDomain", "ObjectPropertyRange", "DataPropertyRange"):
        return len(terms) >= 2 and (terms[0] == BOTTOM or terms[1] == TOP)
    if kind == "InverseObjectProperties":
        return len(terms) >= 2 and terms[0] == BOTTOM and terms[1] == BOTTOM
    if kind in ("FunctionalObjectProperty", "InverseFunctionalObjectProperty", "TransitiveObjectProperty",
                "SymmetricObjectProperty", "AsymmetricObjectProperty", "ReflexiveObjectProperty",
                "IrreflexiveObjectProperty"):
        return terms[0] == BOTTOM
    if kind == "ClassAssertion":
        return terms[0] == BOTTOM
    if kind in ("ObjectPropertyAssertion", "DataPropertyAssertion", "NegativeObjectPropertyAssertion",
                "NegativeDataPropertyAssertion"):
        return terms[0] == BOTTOM
    if kind == "DatatypeDefinition":
        return terms[0] == BOTTOM
    return False


def locality_module(axioms: Iterable[AxiomView], sigma: set[str]) -> tuple[list[AxiomView], list[AxiomView]]:
    """Итеративно строит модуль: возвращает (модуль, отброшенные локальные аксиомы)."""
    ordered = sorted(axioms, key=lambda a: (a.axiom_type, a.serialization, a.uid))
    module: list[AxiomView] = []
    changed = True
    while changed:
        changed = False
        current_sigma = set(sigma)
        for axiom in module:
            current_sigma.update(axiom.terms)
        for axiom in ordered:
            if axiom in module:
                continue
            if not is_bot_local(axiom, current_sigma):
                module.append(axiom)
                current_sigma.update(axiom.terms)
                changed = True
    excluded = [axiom for axiom in ordered if axiom not in module]
    return module, excluded


def unsupported_axioms(axioms: Iterable[AxiomView]) -> list[AxiomView]:
    """Аксиомы вне поддерживаемого подмножества (основание для downgrade G2→G1)."""
    return [axiom for axiom in axioms if axiom.axiom_type not in SUPPORTED_AXIOMS]

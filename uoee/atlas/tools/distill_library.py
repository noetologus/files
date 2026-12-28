"""Дистилляция библиотеки онтологий в офлайн-бандл для статической сборки.

Читает `../ontology-pack/catalog.json` и файлы онтологий, оставляет то, что нужно
конструктору: вид термина, метки ru/en, определение, домен, диапазон, иерархию,
дизъюнкции, inverse. Полные файлы остаются в библиотеке серверной редакции.

    python3 tools/distill_library.py            # собрать data/library.json
    python3 tools/distill_library.py --check    # свежесть бандла
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

from rdflib import RDF, RDFS, OWL, SKOS, Graph, URIRef

ROOT = Path(__file__).resolve().parents[1]
PACK_ROOT = ROOT.parent / "ontology-pack"
DATA = ROOT / "data"
OUT = DATA / "library.json"
SHA = DATA / "library.sha256"

MAX_TERMS = 4000
MAX_COMMENT = 400

KIND_BY_TYPE = (
    (OWL.Class, "class"),
    (RDFS.Class, "class"),
    (SKOS.ConceptScheme, "class"),
    (OWL.ObjectProperty, "objectProperty"),
    (OWL.DatatypeProperty, "datatypeProperty"),
    (OWL.AnnotationProperty, "annotationProperty"),
    (RDF.Property, "objectProperty"),
    (OWL.NamedIndividual, "individual"),
    (RDFS.Datatype, "datatype"),
)
LANG_PREF = ("ru", "en")


def _loc(graph: Graph, term: URIRef, *predicates) -> dict[str, str]:
    """Локализованные значения: сначала ru, потом en, потом любой язык."""
    values: dict[str, str] = {}
    for predicate in predicates:
        for lit in graph.objects(term, predicate):
            lang = (getattr(lit, "language", None) or "und").lower()
            text = str(lit).strip()
            if text and lang not in values:
                values[lang] = text
    out: dict[str, str] = {}
    for lang in LANG_PREF:
        if lang in values:
            out[lang] = values[lang]
    if not out:
        for lang in sorted(values):
            out[lang] = values[lang]
            break
    return out


def _iris(graph: Graph, term: URIRef, *predicates) -> list[str]:
    seen: list[str] = []
    for predicate in predicates:
        for obj in graph.objects(term, predicate):
            if isinstance(obj, URIRef) and str(obj) not in seen:
                seen.append(str(obj))
    return seen


def _kind(graph: Graph, term: URIRef) -> str | None:
    types = set(graph.objects(term, RDF.type))
    for rdf_type, kind in KIND_BY_TYPE:
        if rdf_type in types:
            return kind
    return None


def _prefixes(graph: Graph) -> dict[str, str]:
    prefixes: dict[str, str] = {}
    for prefix, iri in graph.namespaces():
        name = str(prefix)
        if name and not name.startswith("ns") and name not in prefixes:
            prefixes[name] = str(iri)
    return dict(sorted(prefixes.items()))


def distill_pack(pack: dict) -> dict | None:
    path = PACK_ROOT / "data" / pack["filename"]
    if not path.is_file():
        return None
    graph = Graph()
    graph.parse(path, format="xml" if pack["format"] == "rdfxml" else "turtle")

    terms: list[dict] = []
    declared = {s for s in set(graph.subjects()) if isinstance(s, URIRef)}
    for subject in sorted(declared, key=str):
        kind = _kind(graph, subject)
        if not kind:
            # QUDT и подобные описывают единицы как индивидов своих же классов.
            types = [t for t in graph.objects(subject, RDF.type) if isinstance(t, URIRef)]
            kind = "individual" if types else None
        if not kind:
            continue
        label = _loc(graph, subject, RDFS.label, SKOS.prefLabel, SKOS.altLabel)
        comment = _loc(graph, subject, RDFS.comment, SKOS.definition, URIRef(
            "http://purl.org/dc/terms/description"))
        if not label and kind != "class" and not comment:
            continue
        entry: dict = {"i": str(subject), "k": kind}
        if label:
            entry["l"] = label
        if comment:
            text = next(iter(comment.values()))
            entry["c"] = text[:MAX_COMMENT]
        for key, predicates in (
            ("d", (RDFS.domain,)),
            ("r", (RDFS.range,)),
            ("s", (RDFS.subClassOf, RDFS.subPropertyOf)),
            ("x", (OWL.disjointWith,)),
            ("inv", (OWL.inverseOf,)),
        ):
            values = _iris(graph, subject, *predicates)
            if values:
                entry[key if key != "inv" else "v"] = values if key != "inv" else values[0]
        terms.append(entry)
        if len(terms) >= MAX_TERMS:
            break

    terms.sort(key=lambda item: (item["k"], item["i"]))
    return {
        "id": pack["id"],
        "title": pack["title"],
        "domain": pack["domain"],
        "summary": pack["summary"],
        "licence": pack["licence"],
        "licence_url": pack["licence_url"],
        "homepage": pack["homepage"],
        "tier": pack["tier"],
        "ns": _prefixes(graph),
        "terms": terms,
    }


def build() -> dict:
    catalog = json.loads((PACK_ROOT / "catalog.json").read_text(encoding="utf-8"))
    packs = [pack for pack in catalog["packs"] if pack["tier"] == "seed"]
    distilled = [result for result in (distill_pack(pack) for pack in packs) if result]
    if len(distilled) < 20:
        raise SystemExit(f"ожидалось 20 seed-пакетов, получено {len(distilled)}")
    bundle = {
        "schema": "uoee.library/2.0",
        "source": "ontology-pack",
        "packs": distilled,
        "terms": sum(len(pack["terms"]) for pack in distilled),
    }
    return bundle


def serialized(bundle: dict) -> str:
    return json.dumps(bundle, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    text = serialized(build())
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
    if args.check:
        if not OUT.is_file():
            print("нет data/library.json — запустите без --check")
            return 1
        current = hashlib.sha256(OUT.read_text(encoding="utf-8").encode("utf-8")).hexdigest()
        if current != digest:
            print("бандл библиотеки устарел: пересоберите tools/distill_library.py")
            return 1
        print(f"бандл библиотеки свежий: {digest[:12]}")
        return 0

    DATA.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding="utf-8")
    SHA.write_text(digest + "\n", encoding="utf-8")
    bundle = json.loads(text)
    print(f"пакетов: {len(bundle['packs'])}, терминов: {bundle['terms']}, "
          f"размер: {len(text) / 1e6:.2f} МБ, sha256: {digest[:12]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

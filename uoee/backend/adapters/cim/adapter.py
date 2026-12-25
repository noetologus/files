"""Профиль CIM (IEC 61970): RDF-адаптер с честным профилем и mRID-идентификацией."""
from __future__ import annotations

from typing import Any

from backend.adapters.base import AdapterSpec
from backend.adapters.rdf.adapter import RdfAdapter
from backend.core.errors import err
from backend.ports.adapter import DetectResult, SourceRef

CIM_NAMESPACES = ("http://iec.ch/TC57/", "http://cim", "http://www.entsoe.eu/")


class CimAdapter(RdfAdapter):
    """CIM: подмножество IEC 61970 (Substation, PowerTransformer, ConductingEquipment, mRID)."""

    spec = AdapterSpec(
        id="cim", version="1.0.0", formats=["cim.iec61970"], standard_versions=["IEC 61970-301"],
        supported=["Class", "Individual", "ObjectProperty", "DataProperty", "Statement", "Axiom", "mRID"],
        partial=["CIM profiles beyond subset"], unsupported=["CIM XML full model exchange"],
        completeness=0.85, reverse_export="full", reasoning_profile="owl2.rl",
    )

    def detect_format(self, src: SourceRef) -> DetectResult:
        """Определяет CIM по пространствам имён."""
        base = super().detect_format(src)
        text = self.text(src)[:20000]
        if not any(namespace in text for namespace in CIM_NAMESPACES):
            raise err("UOEE-E1001", format_id=src.filename)
        return DetectResult(format_id="cim.iec61970", format_version="IEC 61970-301",
                            confidence=0.99, model_kind="information_model",
                            evidence=["найдены пространства имён CIM"] + base.evidence)

    def _model_kind(self, format_id: str, sample: str) -> str:
        return "information_model"

    def _load_graph(self, src: SourceRef, format_id: str):
        """CIM бывает в RDF/XML и Turtle: синтаксис выбирается по содержимому."""
        from rdflib import Graph

        text = self.text(src)[:4096].lstrip()
        rdf_format = "xml" if text.startswith(("<?xml", "<rdf:RDF", "<rdf:rdf")) else "turtle"
        graph = Graph()
        try:
            graph.parse(data=self.read_source(src), format=rdf_format, publicID=src.uri)
        except Exception as exc:  # noqa: BLE001
            raise err("UOEE-E1002", line=1, detail=str(exc)[:300]) from exc
        return graph

    def export_native(self, ir_revision: str, target_format: str):
        """Экспорт CIM: turtle по умолчанию, RDF/XML по запросу."""
        from backend.adapters.rdf.export import export_document

        fmt = "rdf.xml" if target_format in ("cim.iec61970", "rdf.xml", "owl.rdfxml") and \
            str(target_format).endswith(".xml") else "rdf.turtle"
        return export_document(self.ir_document(ir_revision), fmt)

    def extract_metadata(self, src: SourceRef) -> dict[str, Any]:
        """Метаданные CIM: профиль и mRID-покрытие."""
        fmt = self.detect_format(src)
        graph = self._load_graph(src, fmt.format_id)
        from rdflib import URIRef

        mrid_predicate = URIRef("http://iec.ch/TC57/1999/rdf-schema-extensions-19990926#mRID")
        mrids = sum(1 for _s, _p, _o in graph.triples((None, mrid_predicate, None)))
        return {"format_id": "cim.iec61970", "profile": "cim.iec61970", "mrid_count": mrids,
                "triples": len(graph), "sha256": src.sha256}

"""Профиль CIM (IEC 61970): RDF-адаптер с честным профилем и mRID-идентификацией."""
from __future__ import annotations

import hashlib
from typing import Any

from backend.adapters.base import AdapterSpec
from backend.adapters.rdf.adapter import RdfAdapter
from backend.core.errors import err
from backend.ports.adapter import DetectResult, SourceRef

CIM_NAMESPACES = ("http://iec.ch/TC57/", "http://cim", "http://www.entsoe.eu/")
# Подмножество IEC 61970-301, которое продукт объявляет поддержанным.
CIM_CLASSES = {
    "Substation", "VoltageLevel", "Bay", "PowerTransformer", "PowerTransformerEnd",
    "ConductingEquipment", "Breaker", "Disconnector", "ACLineSegment", "EnergyConsumer",
    "GeneratingUnit", "SynchronousMachine", "Terminal", "ConnectivityNode", "BaseVoltage",
    "IdentifiedObject", "Equipment", "EquipmentContainer", "Measurement", "Analog",
}


def cim_class(obj: Any) -> str | None:
    """Класс CIM для объекта IR: по типу, подписи и локальному имени идентификатора."""
    candidates = [obj.payload.get("local_name"), obj.native_type, obj.canonical_type,
                  obj.preferred_label, local_part(obj)]
    for candidate in candidates:
        if not candidate:
            continue
        text = str(candidate).strip()
        if text in CIM_CLASSES:
            return text
        for name in CIM_CLASSES:
            if text.lower() == name.lower():
                return name
    return None


def local_part(obj: Any) -> str:
    """Последний сегмент идентификатора: `#PowerTransformer` → `PowerTransformer`."""
    native_id = str(obj.native_id or "")
    for separator in ("#", "/", ":"):
        if separator in native_id:
            native_id = native_id.rsplit(separator, 1)[-1]
    return native_id.strip("<>")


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
        """Экспорт CIM/XML: пространство CIM100, mRID и имя IdentifiedObject."""
        from rdflib import Graph, Literal, URIRef
        from rdflib.namespace import Namespace, RDF

        from backend.adapters.rdf.export import document_graph
        from backend.core.hashing import canonical_rdf_digest
        from backend.ports.adapter import ExportArtifact

        doc = self.ir_document(ir_revision)
        graph = document_graph(doc)
        cim = Namespace("http://iec.ch/TC57/CIM100#")
        graph.bind("cim", cim)
        for obj in doc.objects:
            iri = URIRef(obj.payload.get("iri") or obj.native_id)
            if not str(iri).startswith(("http://", "https://", "urn:")):
                continue
            class_name = cim_class(obj)
            if class_name:
                graph.add((iri, RDF.type, cim[class_name]))
            if obj.preferred_label:
                graph.add((iri, cim["IdentifiedObject.name"], Literal(obj.preferred_label)))
            if obj.native_id and "/" not in obj.native_id and len(obj.native_id) >= 8:
                graph.add((iri, cim["IdentifiedObject.mRID"], Literal(obj.native_id)))
        content = graph.serialize(format="xml")
        if isinstance(content, bytes):
            content = content.decode("utf-8")
        return ExportArtifact(format_id="cim.iec61970", filename="export.cim.xml", content=content,
                              sha256=hashlib.sha256(content.encode("utf-8")).hexdigest(),
                              media_type="application/xml",
                              digest=canonical_rdf_digest(graph) if len(graph) else None)

    def loss_report(self, native_ref: str, ir_revision: str):
        """Потери CIM: элементы вне подмножества IEC 61970 переносятся как расширения."""
        from backend.ports.adapter import LossItem, LossReport

        doc = self.ir_document(ir_revision)
        outside = [obj for obj in doc.objects if cim_class(obj) is None]
        items = [LossItem(category="cim_profile", detail=f"{obj.native_id}: нет класса в подмножестве CIM",
                          criticality="low") for obj in outside[:20]]
        return LossReport(adapter_id=self.id, native_ref=native_ref, ir_revision=ir_revision,
                          lossless=not items, items=items,
                          summary={"objects": len(doc.objects), "outside_subset": len(outside)})

    def extract_metadata(self, src: SourceRef) -> dict[str, Any]:
        """Метаданные CIM: профиль и mRID-покрытие."""
        fmt = self.detect_format(src)
        graph = self._load_graph(src, fmt.format_id)
        from rdflib import URIRef

        mrid_predicate = URIRef("http://iec.ch/TC57/1999/rdf-schema-extensions-19990926#mRID")
        mrids = sum(1 for _s, _p, _o in graph.triples((None, mrid_predicate, None)))
        return {"format_id": "cim.iec61970", "profile": "cim.iec61970", "mrid_count": mrids,
                "triples": len(graph), "sha256": src.sha256}

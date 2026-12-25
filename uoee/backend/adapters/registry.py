"""Реестр адаптеров: детекция формата по уверенности, детерминированный порядок."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from backend.adapters.base import AdapterContext, BaseAdapter
from backend.adapters.cim.adapter import CimAdapter
from backend.adapters.documents import CustomProfileAdapter, DtdlAdapter, JsonSchemaAdapter
from backend.adapters.integract.adapter import IntegractAdapter
from backend.adapters.owl.functional import OwlFunctionalAdapter
from backend.adapters.rdf.adapter import RdfAdapter
from backend.adapters.tabular import CsvAdapter, XlsxAdapter
from backend.adapters.zip_.adapter import ZipAdapter
from backend.core.errors import UoeeError, err
from backend.ports.adapter import DetectResult, SourceRef

ADAPTER_CLASSES = (
    RdfAdapter,
    OwlFunctionalAdapter,
    DtdlAdapter,
    JsonSchemaAdapter,
    CustomProfileAdapter,
    CsvAdapter,
    XlsxAdapter,
    ZipAdapter,
    CimAdapter,
    IntegractAdapter,
)


@dataclass
class Candidate:
    """Кандидат на разбор источника."""

    adapter: BaseAdapter
    detect: DetectResult

    def to_dict(self) -> dict[str, Any]:
        """Сериализация кандидата для API."""
        return {"adapter_id": self.adapter.id, "format_id": self.detect.format_id,
                "confidence": round(self.detect.confidence, 3), "model_kind": self.detect.model_kind,
                "evidence": self.detect.evidence}


class AdapterRegistry:
    """Все адаптеры, ранжирование и разрешение неоднозначности."""

    def __init__(self, ctx: AdapterContext) -> None:
        self.ctx = ctx
        self._adapters: list[BaseAdapter] = [cls(ctx) for cls in ADAPTER_CLASSES]

    def bind_ir_loader(self, loader: Any) -> AdapterRegistry:
        """Подключает загрузчик IR к контексту адаптеров (экспорт/валидация)."""
        self.ctx.ir_loader = loader
        return self

    def adapters(self) -> list[BaseAdapter]:
        """Все зарегистрированные адаптеры."""
        return list(self._adapters)

    def by_id(self, adapter_id: str) -> BaseAdapter:
        """Адаптер по идентификатору."""
        for adapter in self._adapters:
            if adapter.id == adapter_id:
                return adapter
        raise err("UOEE-E1001", format_id=adapter_id)

    def detect(self, src: SourceRef) -> list[Candidate]:
        """Все кандидаты, отсортированные по уверенности (детерминированно)."""
        candidates: list[Candidate] = []
        for adapter in self._adapters:
            try:
                result = adapter.detect_format(src)
            except UoeeError:
                continue
            except Exception:  # noqa: BLE001 - битый источник не должен ломать детекцию
                continue
            candidates.append(Candidate(adapter=adapter, detect=result))
        candidates.sort(key=lambda c: (-c.detect.confidence, c.adapter.id))
        return candidates

    def resolve(self, src: SourceRef, declared_profile: str | None = None) -> Candidate:
        """Выбирает адаптер; при равенстве уверенности — E1007 с кандидатами."""
        candidates = self.detect(src)
        if not candidates:
            raise err("UOEE-E1001", format_id=src.filename)
        if declared_profile:
            for candidate in candidates:
                if declared_profile in (candidate.detect.format_id, candidate.adapter.id):
                    return candidate
        top = candidates[0]
        if len(candidates) > 1 and abs(candidates[1].detect.confidence - top.detect.confidence) < 1e-9:
            raise err("UOEE-E1007", candidates=[c.to_dict() for c in candidates[:3]])
        return top
